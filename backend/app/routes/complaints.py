from datetime import timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import (
    AIRecommendationRecord,
    AuditStatus,
    CitizenFeedbackRecord,
    Complaint,
    ComplaintHistory,
    ComplaintStatus,
    Department,
    ResolutionAuditRecord,
    Role,
    SlaRule,
    UserProfile,
    VerificationStatus,
    utc_now,
)
from app.schemas import (
    AdminReviewAction,
    AssignmentUpdate,
    AuditDecision,
    CitizenFeedback,
    ComplaintCreate,
    ComplaintHistoryItem,
    ComplaintResponse,
    OfficerStatusUpdate,
    ResolutionSubmit,
)
from app.services.ai_service import analyze_complaint
from app.services.auth_service import get_current_profile, require_roles
from app.services.complaint_service import apply_transition, can_close, record_history_event
from app.services.notification_service import queue_notification

router = APIRouter(prefix="/complaints", tags=["complaints"])


async def get_complainant_scope(
    complaint_id: UUID,
    db: AsyncSession,
    profile: UserProfile,
) -> Complaint:
    result = await db.execute(select(Complaint).where(Complaint.id == complaint_id))
    complaint = result.scalar_one_or_none()
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found")
    if profile.role == Role.citizen and complaint.citizen_id != profile.id:
        raise HTTPException(status_code=403, detail="You cannot access another citizen's complaint")
    if profile.role == Role.officer and complaint.assigned_officer_id != profile.id:
        raise HTTPException(status_code=403, detail="Complaint is outside your assignment")
    return complaint


@router.get("", response_model=list[ComplaintResponse])
async def list_complaints(
    status: ComplaintStatus | None = None,
    district_id: UUID | None = None,
    department_id: UUID | None = None,
    priority: str | None = None,
    q: str | None = Query(default=None, max_length=100),
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(get_current_profile),
):
    stmt = select(Complaint).order_by(Complaint.submitted_at.desc())
    if profile.role == Role.citizen:
        stmt = stmt.where(Complaint.citizen_id == profile.id)
    elif profile.role == Role.officer:
        stmt = stmt.where(Complaint.assigned_officer_id == profile.id)

    if status:
        stmt = stmt.where(Complaint.status == status)
    if district_id:
        stmt = stmt.where(Complaint.district_id == district_id)
    if department_id:
        stmt = stmt.where(Complaint.assigned_department_id == department_id)
    if priority:
        stmt = stmt.where(Complaint.approved_priority == priority)
    if q:
        term = f"%{q.strip()}%"
        stmt = stmt.where(or_(Complaint.public_id.ilike(term), Complaint.title.ilike(term)))

    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.post("", response_model=ComplaintResponse)
async def create_complaint(
    payload: ComplaintCreate,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(require_roles(Role.citizen)),
):
    year = utc_now().year
    sequence = await db.execute(text("SELECT nextval('complaint_public_id_seq')"))
    number = sequence.scalar_one()
    complaint = Complaint(
        public_id=f"APSC360-{year}-{number:06d}",
        citizen_id=profile.id,
        title=payload.title,
        description=payload.description,
        category_id=payload.category_id,
        district_id=payload.district_id,
        location=payload.location,
        language=payload.language,
        status=ComplaintStatus.submitted,
    )
    db.add(complaint)
    await db.flush()
    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            actor_id=profile.id,
            from_status=None,
            to_status=ComplaintStatus.submitted.value,
            action="complaint_submitted",
        )
    )
    try:
        await analyze_complaint(db, complaint)
    except Exception:
        complaint.ai_status = "unavailable"
    queue_notification(
        db,
        profile.id,
        complaint.id,
        f"Complaint {complaint.public_id} submitted successfully.",
    )
    await db.commit()
    await db.refresh(complaint)
    return complaint


@router.get("/{complaint_id}", response_model=ComplaintResponse)
async def get_complaint(
    complaint_id: UUID,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(get_current_profile),
):
    return await get_complainant_scope(complaint_id, db, profile)


@router.get("/{complaint_id}/history", response_model=list[ComplaintHistoryItem])
async def get_complaint_history(
    complaint_id: UUID,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(get_current_profile),
):
    await get_complainant_scope(complaint_id, db, profile)
    result = await db.execute(
        select(ComplaintHistory)
        .where(ComplaintHistory.complaint_id == complaint_id)
        .order_by(ComplaintHistory.created_at.asc())
    )
    return list(result.scalars().all())


@router.post("/{complaint_id}/review")
async def review_complaint(
    complaint_id: UUID,
    payload: AdminReviewAction,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(require_roles(Role.administrator)),
):
    complaint = await get_complainant_scope(complaint_id, db, profile)
    if payload.reject:
        if not payload.remarks or not payload.remarks.strip():
            raise HTTPException(status_code=422, detail="Rejection reason is required")
        complaint.rejection_reason = payload.remarks.strip()
        apply_transition(
            db,
            complaint,
            profile.id,
            ComplaintStatus.rejected,
            "complaint_rejected",
            details=complaint.rejection_reason,
        )
        queue_notification(
            db,
            complaint.citizen_id,
            complaint.id,
            f"Complaint {complaint.public_id} was rejected: {complaint.rejection_reason}",
        )
    else:
        apply_transition(
            db,
            complaint,
            profile.id,
            ComplaintStatus.under_review,
            "complaint_under_review",
            details=payload.remarks,
        )
    await db.commit()
    return {"public_id": complaint.public_id, "status": complaint.status.value}


@router.post("/{complaint_id}/assign")
async def assign_complaint(
    complaint_id: UUID,
    payload: AssignmentUpdate,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(require_roles(Role.administrator)),
):
    complaint = await get_complainant_scope(complaint_id, db, profile)
    officer_res = await db.execute(
        select(UserProfile).where(
            UserProfile.id == payload.officer_id,
            UserProfile.role == Role.officer,
            UserProfile.active.is_(True),
        )
    )
    officer = officer_res.scalar_one_or_none()
    if not officer:
        raise HTTPException(status_code=404, detail="Active officer not found")
    if officer.department_id and officer.department_id != payload.department_id:
        raise HTTPException(status_code=422, detail="Officer does not belong to the selected department")

    apply_transition(
        db,
        complaint,
        profile.id,
        ComplaintStatus.assigned,
        "complaint_assigned",
        details=payload.remarks,
    )
    complaint.assigned_department_id = payload.department_id
    complaint.assigned_officer_id = payload.officer_id
    complaint.assigned_at = utc_now()
    complaint.approved_priority = payload.approved_priority

    if payload.target_date is not None:
        complaint.target_date = payload.target_date
    else:
        sla_rules = list(
            (
                await db.execute(
                    select(SlaRule).where(
                        SlaRule.active.is_(True),
                        SlaRule.priority == payload.approved_priority,
                    )
                )
            ).scalars().all()
        )
        matched_rule = next(
            (
                r
                for r in sla_rules
                if (r.category_id is None or r.category_id == complaint.category_id)
                and (r.department_id is None or r.department_id == payload.department_id)
                and (r.district_id is None or r.district_id == complaint.district_id)
            ),
            sla_rules[0] if sla_rules else None,
        )
        if matched_rule:
            complaint.target_date = utc_now() + timedelta(hours=matched_rule.target_hours)

    # Record admin final decision on AI recommendation audit rows (FR-034)
    dept_obj = (await db.execute(select(Department).where(Department.id == payload.department_id))).scalar_one_or_none()
    ai_recs = list(
        (await db.execute(select(AIRecommendationRecord).where(AIRecommendationRecord.complaint_id == complaint.id))).scalars().all()
    )
    for rec in ai_recs:
        rec.reviewed_by = profile.id
        if rec.recommendation_type == "priority":
            rec.final_value = payload.approved_priority
        elif rec.recommendation_type == "department":
            rec.final_value = dept_obj.name if dept_obj else str(payload.department_id)
    queue_notification(
        db,
        complaint.citizen_id,
        complaint.id,
        f"Complaint {complaint.public_id} has been assigned ({payload.approved_priority} priority).",
    )
    queue_notification(
        db,
        payload.officer_id,
        complaint.id,
        f"New complaint assigned to you: {complaint.public_id} ({complaint.title}).",
    )
    await db.commit()
    return {"public_id": complaint.public_id, "status": complaint.status.value}


@router.post("/{complaint_id}/status")
async def update_officer_status(
    complaint_id: UUID,
    payload: OfficerStatusUpdate,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(require_roles(Role.officer)),
):
    complaint = await get_complainant_scope(complaint_id, db, profile)
    if payload.status not in {ComplaintStatus.in_progress, ComplaintStatus.forwarded}:
        raise HTTPException(
            status_code=422,
            detail="Officers may only update status to In Progress or Forwarded / Reassigned",
        )
    if payload.status == ComplaintStatus.forwarded and (not payload.remarks or not payload.remarks.strip()):
        raise HTTPException(status_code=422, detail="Remarks are required when requesting forwarding")

    action = "work_in_progress" if payload.status == ComplaintStatus.in_progress else "forwarding_requested"
    apply_transition(db, complaint, profile.id, payload.status, action, details=payload.remarks)
    await db.commit()
    return {"public_id": complaint.public_id, "status": complaint.status.value}


@router.post("/{complaint_id}/resolution")
async def submit_resolution(
    complaint_id: UUID,
    payload: ResolutionSubmit,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(require_roles(Role.officer)),
):
    complaint = await get_complainant_scope(complaint_id, db, profile)
    apply_transition(
        db,
        complaint,
        profile.id,
        ComplaintStatus.resolution_submitted,
        "resolution_submitted",
        details=payload.remarks,
    )
    complaint.resolution_submitted_at = utc_now()
    complaint.resolution_remarks = payload.remarks
    complaint.citizen_feedback_status = VerificationStatus.pending
    complaint.admin_audit_status = AuditStatus.pending
    queue_notification(
        db,
        complaint.citizen_id,
        complaint.id,
        f"Resolution submitted for {complaint.public_id}. Please review and share your feedback.",
    )
    await db.commit()
    return {"public_id": complaint.public_id, "status": complaint.status.value}


@router.post("/{complaint_id}/feedback")
async def submit_feedback(
    complaint_id: UUID,
    payload: CitizenFeedback,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(require_roles(Role.citizen)),
):
    complaint = await get_complainant_scope(complaint_id, db, profile)
    if complaint.status != ComplaintStatus.resolution_submitted:
        raise HTTPException(status_code=409, detail="Complaint is not awaiting feedback")

    complaint.citizen_feedback_status = (
        VerificationStatus.satisfied if payload.satisfactory else VerificationStatus.unsatisfied
    )
    db.add(
        CitizenFeedbackRecord(
            complaint_id=complaint.id,
            citizen_id=profile.id,
            satisfactory=payload.satisfactory,
            comments=payload.remarks,
            reopen_requested=not payload.satisfactory,
        )
    )

    if not payload.satisfactory:
        apply_transition(
            db,
            complaint,
            profile.id,
            ComplaintStatus.reopened,
            "citizen_reopen_requested",
            details=payload.remarks,
        )
        complaint.reopen_count += 1
        queue_notification(
            db,
            complaint.assigned_officer_id,
            complaint.id,
            f"Citizen requested reopening for {complaint.public_id}.",
        )
    elif can_close(complaint):
        apply_transition(
            db,
            complaint,
            profile.id,
            ComplaintStatus.closed,
            "citizen_feedback_satisfied_closed",
            details=payload.remarks,
        )
        complaint.closed_at = utc_now()
        queue_notification(db, complaint.citizen_id, complaint.id, f"Complaint {complaint.public_id} is now Closed.")
    else:
        record_history_event(db, complaint, profile.id, "citizen_feedback_satisfied", details=payload.remarks)

    await db.commit()
    return {
        "public_id": complaint.public_id,
        "citizen_feedback_status": complaint.citizen_feedback_status.value,
        "admin_audit_status": complaint.admin_audit_status.value,
        "status": complaint.status.value,
    }


@router.post("/{complaint_id}/audit")
async def audit_resolution(
    complaint_id: UUID,
    payload: AuditDecision,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(require_roles(Role.administrator)),
):
    complaint = await get_complainant_scope(complaint_id, db, profile)
    if complaint.status != ComplaintStatus.resolution_submitted:
        raise HTTPException(status_code=409, detail="Complaint is not awaiting administrator audit")
    if payload.outcome == AuditStatus.pending:
        raise HTTPException(status_code=422, detail="Audit outcome cannot be pending")

    complaint.admin_audit_status = payload.outcome
    db.add(
        ResolutionAuditRecord(
            complaint_id=complaint.id,
            administrator_id=profile.id,
            audit_outcome=payload.outcome,
            remarks=payload.remarks,
        )
    )

    if payload.outcome != AuditStatus.approved:
        apply_transition(
            db,
            complaint,
            profile.id,
            ComplaintStatus.reopened,
            "administrator_audit_reopened",
            details=payload.remarks,
        )
        complaint.reopen_count += 1
        queue_notification(
            db,
            complaint.assigned_officer_id,
            complaint.id,
            f"Complaint {complaint.public_id} returned by administrator audit for further action.",
        )
    elif can_close(complaint):
        apply_transition(
            db,
            complaint,
            profile.id,
            ComplaintStatus.closed,
            "administrator_audit_closed",
            details=payload.remarks,
        )
        complaint.closed_at = utc_now()
        queue_notification(db, complaint.citizen_id, complaint.id, f"Complaint {complaint.public_id} is now Closed.")
    else:
        record_history_event(db, complaint, profile.id, "administrator_audit_approved", details=payload.remarks)

    await db.commit()
    return {
        "public_id": complaint.public_id,
        "citizen_feedback_status": complaint.citizen_feedback_status.value,
        "admin_audit_status": complaint.admin_audit_status.value,
        "status": complaint.status.value,
    }
