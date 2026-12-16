from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import Complaint, ComplaintStatus, Department, District, Role, UserProfile, utc_now
from app.schemas import AdminUserUpdate, OfficerCreate, UserProfileResponse
from app.services.auth_service import require_roles

router = APIRouter(tags=["admin-and-reports"])

_PENDING_STATUSES = {
    ComplaintStatus.submitted,
    ComplaintStatus.under_review,
    ComplaintStatus.assigned,
    ComplaintStatus.reopened,
}
_IN_PROGRESS_STATUSES = {
    ComplaintStatus.in_progress,
    ComplaintStatus.forwarded,
    ComplaintStatus.resolution_submitted,
}


@router.get("/admin/users", response_model=list[UserProfileResponse])
async def list_users(
    role: Role | None = None,
    department_id: UUID | None = None,
    active: bool | None = None,
    db: AsyncSession = Depends(get_db),
    _: UserProfile = Depends(require_roles(Role.administrator)),
):
    stmt = select(UserProfile).order_by(UserProfile.created_at.desc())
    if role:
        stmt = stmt.where(UserProfile.role == role)
    if department_id:
        stmt = stmt.where(UserProfile.department_id == department_id)
    if active is not None:
        stmt = stmt.where(UserProfile.active.is_(active))
    rows = (await db.execute(stmt)).scalars().all()
    return list(rows)


@router.post("/admin/officers", response_model=UserProfileResponse, status_code=201)
async def create_officer(
    payload: OfficerCreate,
    db: AsyncSession = Depends(get_db),
    _: UserProfile = Depends(require_roles(Role.administrator)),
):
    if payload.role == Role.citizen:
        raise HTTPException(status_code=422, detail="Use citizen registration for citizen accounts")
    if payload.role == Role.officer and not payload.department_id:
        raise HTTPException(status_code=422, detail="Department is required for officer accounts")

    existing = (
        await db.execute(select(UserProfile).where(UserProfile.employee_code == payload.employee_code))
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="Employee code already exists")

    if payload.email:
        existing_email = (
            await db.execute(select(UserProfile).where(UserProfile.email == payload.email))
        ).scalar_one_or_none()
        if existing_email:
            raise HTTPException(
                status_code=409,
                detail="Email already belongs to another user. Each officer/administrator must have a unique 1-to-1 account.",
            )

    if payload.department_id:
        dept = (await db.execute(select(Department).where(Department.id == payload.department_id))).scalar_one_or_none()
        if not dept:
            raise HTTPException(status_code=404, detail="Department not found")

    auth_uid = payload.auth_user_id
    if payload.password:
        if not payload.email:
            raise HTTPException(status_code=422, detail="Email is required when setting a login password")
        if settings.supabase_service_role_key and settings.supabase_url:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    f"{settings.supabase_url}/auth/v1/admin/users",
                    headers={
                        "Authorization": f"Bearer {settings.supabase_service_role_key}",
                        "apikey": settings.supabase_service_role_key,
                        "Content-Type": "application/json",
                    },
                    json={"email": payload.email, "password": payload.password, "email_confirm": True},
                )
            if resp.status_code in {409, 422}:
                raise HTTPException(
                    status_code=409,
                    detail="An authentication account with this email already exists. Accounts cannot be merged.",
                )
            if resp.status_code not in {200, 201}:
                raise HTTPException(status_code=502, detail="Failed to provision login credentials")
            auth_uid = UUID(resp.json()["id"])

    resolved_auth_uid = auth_uid or uuid4()
    duplicate_auth = (
        await db.execute(select(UserProfile).where(UserProfile.auth_user_id == resolved_auth_uid))
    ).scalar_one_or_none()
    if duplicate_auth:
        raise HTTPException(status_code=409, detail="Auth user is already linked to another profile")

    officer = UserProfile(
        auth_user_id=resolved_auth_uid,
        full_name=payload.full_name,
        email=payload.email,
        mobile_number=payload.mobile_number,
        employee_code=payload.employee_code,
        role=payload.role,
        department_id=payload.department_id if payload.role == Role.officer else None,
        district_id=payload.district_id,
        preferred_language="en",
        active=True,
    )
    db.add(officer)
    await db.commit()
    await db.refresh(officer)
    return officer


@router.patch("/admin/users/{user_id}", response_model=UserProfileResponse)
async def update_user(
    user_id: UUID,
    payload: AdminUserUpdate,
    db: AsyncSession = Depends(get_db),
    _: UserProfile = Depends(require_roles(Role.administrator)),
):
    user = (await db.execute(select(UserProfile).where(UserProfile.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if payload.active is not None:
        user.active = payload.active
    if payload.department_id is not None:
        user.department_id = payload.department_id
    if payload.district_id is not None:
        user.district_id = payload.district_id
    await db.commit()
    await db.refresh(user)
    return user


@router.get("/reports/summary")
async def reports_summary(
    db: AsyncSession = Depends(get_db),
    _: UserProfile = Depends(require_roles(Role.administrator)),
):
    complaints = list((await db.execute(select(Complaint))).scalars().all())
    departments = {d.id: d.name for d in (await db.execute(select(Department))).scalars().all()}
    officers = {
        u.id: u.full_name
        for u in (await db.execute(select(UserProfile).where(UserProfile.role == Role.officer))).scalars().all()
    }

    now = utc_now()
    closed_durations_hours: list[float] = []
    delayed_count = 0
    by_priority: dict[str, int] = {"Low": 0, "Medium": 0, "High": 0, "Critical": 0, "Unassigned": 0}
    by_department: dict[str, dict[str, int]] = {}
    officer_workload: dict[str, dict[str, int]] = {}

    for c in complaints:
        prio = c.approved_priority or c.ai_priority or "Unassigned"
        by_priority[prio] = by_priority.get(prio, 0) + 1

        dept_name = departments.get(c.assigned_department_id or c.recommended_department_id, "Unassigned")
        dept_bucket = by_department.setdefault(dept_name, {"total": 0, "closed": 0, "pending": 0})
        dept_bucket["total"] += 1
        if c.status == ComplaintStatus.closed:
            dept_bucket["closed"] += 1
        elif c.status != ComplaintStatus.rejected:
            dept_bucket["pending"] += 1

        if c.assigned_officer_id:
            off_name = officers.get(c.assigned_officer_id, str(c.assigned_officer_id))
            off_bucket = officer_workload.setdefault(off_name, {"assigned": 0, "closed": 0})
            off_bucket["assigned"] += 1
            if c.status == ComplaintStatus.closed:
                off_bucket["closed"] += 1

        if c.target_date and c.status not in {ComplaintStatus.closed, ComplaintStatus.rejected} and c.target_date < now:
            delayed_count += 1
        if c.closed_at and c.submitted_at:
            closed_durations_hours.append((c.closed_at - c.submitted_at).total_seconds() / 3600.0)

    avg_hours = round(sum(closed_durations_hours) / len(closed_durations_hours), 2) if closed_durations_hours else None
    sample_count = sum(1 for c in complaints if c.is_sample)

    return {
        "total": len(complaints),
        "closed": sum(1 for c in complaints if c.status == ComplaintStatus.closed),
        "pending": sum(1 for c in complaints if c.status in _PENDING_STATUSES),
        "in_progress": sum(1 for c in complaints if c.status in _IN_PROGRESS_STATUSES),
        "rejected": sum(1 for c in complaints if c.status == ComplaintStatus.rejected),
        "high_priority": sum(1 for c in complaints if (c.approved_priority or c.ai_priority) in {"High", "Critical"}),
        "delayed": delayed_count,
        "average_resolution_hours": avg_hours,
        "by_priority": by_priority,
        "by_department": by_department,
        "officer_workload": officer_workload,
        "contains_sample_data": sample_count > 0,
        "sample_complaints_count": sample_count,
    }


@router.get("/reports/districts")
async def reports_districts(
    status: ComplaintStatus | None = None,
    priority: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _: UserProfile = Depends(require_roles(Role.administrator)),
):
    districts = list((await db.execute(select(District).where(District.active.is_(True)).order_by(District.name))).scalars().all())
    stmt = select(Complaint)
    if status:
        stmt = stmt.where(Complaint.status == status)
    if priority:
        stmt = stmt.where(Complaint.approved_priority == priority)
    complaints = list((await db.execute(stmt)).scalars().all())

    by_dist: dict[UUID, list[Complaint]] = {}
    for c in complaints:
        if c.district_id:
            by_dist.setdefault(c.district_id, []).append(c)

    items = []
    for d in districts:
        rows = by_dist.get(d.id, [])
        items.append(
            {
                "district_id": d.id,
                "district_name": d.name,
                "is_sample": d.is_sample or any(c.is_sample for c in rows),
                "total": len(rows),
                "closed": sum(1 for c in rows if c.status == ComplaintStatus.closed),
                "pending": sum(1 for c in rows if c.status in _PENDING_STATUSES),
                "in_progress": sum(1 for c in rows if c.status in _IN_PROGRESS_STATUSES),
                "high_priority": sum(1 for c in rows if (c.approved_priority or c.ai_priority) in {"High", "Critical"}),
            }
        )
    return {"label": "Sample & Demonstration District Statistics", "districts": items}
