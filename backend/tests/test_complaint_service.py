import uuid

from app.models import AuditStatus, Complaint, ComplaintStatus, VerificationStatus
from app.services.complaint_service import can_close, can_transition


def _sample_complaint(**overrides) -> Complaint:
    defaults = {
        "id": uuid.uuid4(),
        "public_id": "APSC360-2026-000001",
        "citizen_id": uuid.uuid4(),
        "title": "Large pothole on MG Road",
        "description": "Deep pothole near bus stop causing traffic hazard.",
        "location": "Vijayawada, NTR District",
        "status": ComplaintStatus.submitted,
        "citizen_feedback_status": VerificationStatus.pending,
        "admin_audit_status": AuditStatus.pending,
    }
    defaults.update(overrides)
    return Complaint(**defaults)


def test_full_happy_path_transitions():
    assert can_transition(ComplaintStatus.submitted, ComplaintStatus.under_review)
    assert can_transition(ComplaintStatus.submitted, ComplaintStatus.assigned)
    assert can_transition(ComplaintStatus.under_review, ComplaintStatus.assigned)
    assert can_transition(ComplaintStatus.assigned, ComplaintStatus.in_progress)
    assert can_transition(ComplaintStatus.in_progress, ComplaintStatus.resolution_submitted)
    assert can_transition(ComplaintStatus.resolution_submitted, ComplaintStatus.closed)


def test_cannot_resolve_or_reopen_closed_or_rejected_complaint():
    assert not can_transition(ComplaintStatus.closed, ComplaintStatus.in_progress)
    assert not can_transition(ComplaintStatus.closed, ComplaintStatus.reopened)
    assert not can_transition(ComplaintStatus.rejected, ComplaintStatus.assigned)


def test_can_close_requires_both_citizen_and_admin_verification():
    c = _sample_complaint(status=ComplaintStatus.resolution_submitted)
    assert not can_close(c)

    # Admin approves first -> still cannot close until citizen responds
    c.admin_audit_status = AuditStatus.approved
    assert not can_close(c)

    # Citizen confirms -> now both checks pass
    c.citizen_feedback_status = VerificationStatus.satisfied
    assert can_close(c)


def test_unsatisfied_or_pending_citizen_blocks_closure():
    c = _sample_complaint(
        status=ComplaintStatus.resolution_submitted,
        admin_audit_status=AuditStatus.approved,
        citizen_feedback_status=VerificationStatus.unsatisfied,
    )
    assert not can_close(c)
