from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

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
    existing = (
        await db.execute(select(UserProfile).where(UserProfile.employee_code == payload.employee_code))
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="Employee code already exists")

    dept = (await db.execute(select(Department).where(Department.id == payload.department_id))).scalar_one_or_none()
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found")

    officer = UserProfile(
        auth_user_id=payload.auth_user_id or uuid4(),
        full_name=payload.full_name,
        email=payload.email,
        mobile_number=payload.mobile_number,
        employee_code=payload.employee_code,
        role=Role.officer,
        department_id=payload.department_id,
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
