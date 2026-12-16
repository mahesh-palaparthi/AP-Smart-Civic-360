import uuid
from datetime import datetime, timezone

from fastapi.testclient import TestClient

from app.database import get_db
from app.main import app
from app.models import Complaint, ComplaintStatus, Department, Role, UserProfile, VerificationStatus, AuditStatus
from app.services.ai_service import _rule_based_analyze
from app.services.auth_service import get_current_profile


class _FakeScalarResult:
    def __init__(self, item):
        self._item = item

    def scalar_one_or_none(self):
        return self._item


class _FakeAsyncSession:
    def __init__(self, item=None):
        self._item = item

    async def execute(self, *_args, **_kwargs):
        return _FakeScalarResult(self._item)


def _profile(role: Role, uid: uuid.UUID | None = None) -> UserProfile:
    return UserProfile(
        id=uid or uuid.uuid4(),
        auth_user_id=uuid.uuid4(),
        full_name=f"Test {role.value}",
        role=role,
        active=True,
        created_at=datetime.now(timezone.utc),
    )


def test_health_endpoint():
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_unauthenticated_requests_are_rejected():
    client = TestClient(app)
    assert client.get("/complaints").status_code == 401
    assert client.get("/auth/me").status_code == 401


def test_citizen_cannot_access_other_citizens_complaint_ac012():
    owner_id = uuid.uuid4()
    other_citizen = _profile(Role.citizen)
    complaint = Complaint(
        id=uuid.uuid4(),
        public_id="APSC360-2026-000099",
        citizen_id=owner_id,
        title="Broken streetlight",
        description="Streetlight out near school gate.",
        location="Guntur",
        status=ComplaintStatus.submitted,
        citizen_feedback_status=VerificationStatus.pending,
        admin_audit_status=AuditStatus.pending,
    )

    async def _db():
        yield _FakeAsyncSession(complaint)

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_current_profile] = lambda: other_citizen
    try:
        client = TestClient(app)
        res = client.get(f"/complaints/{complaint.id}")
        assert res.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_citizen_cannot_call_admin_assign_or_reports():
    citizen = _profile(Role.citizen)
    app.dependency_overrides[get_current_profile] = lambda: citizen
    try:
        client = TestClient(app)
        assert client.get("/reports/summary").status_code == 403
        assert client.post(
            f"/complaints/{uuid.uuid4()}/assign",
            json={
                "department_id": str(uuid.uuid4()),
                "officer_id": str(uuid.uuid4()),
                "approved_priority": "High",
            },
        ).status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_rule_based_ai_fallback_english_and_telugu():
    depts = [
        Department(id=uuid.uuid4(), name="Municipal Roads & Engineering"),
        Department(id=uuid.uuid4(), name="Water Supply & Municipal Water"),
    ]
    cat, prio, dept_id, _, _ = _rule_based_analyze(
        "Severe pothole accident near school",
        "Huge pothole causing danger for school buses.",
        "Benz Circle, Vijayawada",
        depts,
        [],
    )
    assert cat == "Roads & Potholes"
    assert prio == "Critical"
    assert dept_id == depts[0].id

    cat_te, prio_te, dept_id_te, _, _ = _rule_based_analyze(
        "నీరు లీకేజ్ సమస్య",
        "తాగునీటి పైపు పగిలింది అత్యవసరం",
        "తిరుపతి",
        depts,
        [],
    )
    assert cat_te == "Water Supply"
    assert prio_te == "High"
    assert dept_id_te == depts[1].id
