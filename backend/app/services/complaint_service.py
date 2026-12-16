from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuditStatus, Complaint, ComplaintHistory, ComplaintStatus, VerificationStatus

ALLOWED_TRANSITIONS: dict[ComplaintStatus, set[ComplaintStatus]] = {
    ComplaintStatus.submitted: {
        ComplaintStatus.under_review,
        ComplaintStatus.assigned,
        ComplaintStatus.rejected,
    },
    ComplaintStatus.under_review: {
        ComplaintStatus.assigned,
        ComplaintStatus.rejected,
    },
    ComplaintStatus.assigned: {
        ComplaintStatus.in_progress,
        ComplaintStatus.forwarded,
        ComplaintStatus.assigned,
    },
    ComplaintStatus.in_progress: {
        ComplaintStatus.in_progress,
        ComplaintStatus.resolution_submitted,
        ComplaintStatus.forwarded,
    },
    ComplaintStatus.forwarded: {
        ComplaintStatus.under_review,
        ComplaintStatus.assigned,
        ComplaintStatus.in_progress,
    },
    ComplaintStatus.resolution_submitted: {
        ComplaintStatus.reopened,
        ComplaintStatus.closed,
    },
    ComplaintStatus.reopened: {
        ComplaintStatus.assigned,
        ComplaintStatus.in_progress,
        ComplaintStatus.forwarded,
    },
    ComplaintStatus.rejected: set(),
    ComplaintStatus.closed: set(),
}


def can_transition(current: ComplaintStatus, target: ComplaintStatus) -> bool:
    return target in ALLOWED_TRANSITIONS.get(current, set())


def apply_transition(
    db: AsyncSession,
    complaint: Complaint,
    actor_id,
    target: ComplaintStatus,
    action: str,
    details: str | None = None,
) -> ComplaintStatus:
    """Validate a status transition, update complaint status, and append history."""
    if not can_transition(complaint.status, target):
        raise HTTPException(
            status_code=409,
            detail=f"Invalid status transition from {complaint.status.value} to {target.value}",
        )
    previous = complaint.status
    complaint.status = target
    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            actor_id=actor_id,
            from_status=previous.value,
            to_status=target.value,
            action=action,
            details=details,
        )
    )
    return previous


def record_history_event(
    db: AsyncSession,
    complaint: Complaint,
    actor_id,
    action: str,
    details: str | None = None,
) -> None:
    """Record an audit/history event without changing the complaint's status."""
    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            actor_id=actor_id,
            from_status=complaint.status.value,
            to_status=complaint.status.value,
            action=action,
            details=details,
        )
    )


def can_close(complaint: Complaint) -> bool:
    """Closure requires both citizen satisfaction (or configured non-required) and admin approval."""
    return (
        complaint.citizen_feedback_status in {VerificationStatus.satisfied, VerificationStatus.not_required}
        and complaint.admin_audit_status == AuditStatus.approved
    )
