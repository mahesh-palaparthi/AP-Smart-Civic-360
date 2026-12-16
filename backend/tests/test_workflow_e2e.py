import uuid
from datetime import datetime, timezone

from fastapi.testclient import TestClient

from app.database import get_db
from app.main import app
from app.models import (
    AuditStatus,
    Complaint,
    ComplaintStatus,
    Role,
    SlaRule,
    UserProfile,
    VerificationStatus,
)
from app.services.auth_service import get_current_profile


class _ScalarResult:
    def __init__(self, items):
        self._items = items

    def scalar_one(self):
        return self._items[0]

    def scalar_one_or_none(self):
        return self._items[0] if self._items else None

    def scalars(self):
        return self

    def all(self):
        return self._items


class _WorkflowSession:
    def __init__(self, officer: UserProfile):
        self.officer = officer
        self.complaints: dict[uuid.UUID, Complaint] = {}
        self.added: list[object] = []
        self._seq = 0

    async def execute(self, stmt, *_args, **_kwargs):
        sql = str(stmt)
        if "nextval" in sql:
            self._seq += 1
            return _ScalarResult([self._seq])
        if "FROM user_profiles" in sql:
            where_part = sql.split("WHERE", 1)[1] if "WHERE" in sql else ""
            if any(col in where_part for col in ("employee_code", "email", "auth_user_id")):
                return _ScalarResult([])
            return _ScalarResult([self.officer])
        if "FROM departments" in sql:
            return _ScalarResult([type("Dept", (), {"id": self.officer.department_id, "name": "Roads"})()])
        if "FROM sla_rules" in sql:
            return _ScalarResult([SlaRule(id=uuid.uuid4(), priority="High", target_hours=24, is_sample=True, active=True)])
        if "FROM complaints" in sql:
            return _ScalarResult(list(self.complaints.values()))
        return _ScalarResult([])

    def add(self, obj):
        if getattr(obj, "id", None) is None:
            obj.id = uuid.uuid4()
        now = datetime.now(timezone.utc)
        if isinstance(obj, UserProfile):
            obj.preferred_language = obj.preferred_language or "en"
            obj.created_at = obj.created_at or now
        if isinstance(obj, Complaint):
            obj.submitted_at = obj.submitted_at or now
            obj.updated_at = obj.updated_at or now
            obj.ai_status = obj.ai_status or "pending"
            obj.citizen_feedback_status = obj.citizen_feedback_status or VerificationStatus.pending
            obj.admin_audit_status = obj.admin_audit_status or AuditStatus.pending
            obj.reopen_count = obj.reopen_count or 0
            obj.is_sample = bool(obj.is_sample)
            self.complaints[obj.id] = obj
        self.added.append(obj)

    async def flush(self):
        pass

    async def commit(self):
        pass

    async def refresh(self, _obj):
        pass


def _user(role: Role, dept_id: uuid.UUID | None = None) -> UserProfile:
    return UserProfile(
        id=uuid.uuid4(),
        auth_user_id=uuid.uuid4(),
        full_name=f"User {role.value}",
        role=role,
        department_id=dept_id,
        active=True,
        created_at=datetime.now(timezone.utc),
    )


def test_complete_complaint_journey_admin_first_then_citizen():
    dept_id = uuid.uuid4()
    citizen = _user(Role.citizen)
    officer = _user(Role.officer, dept_id=dept_id)
    admin = _user(Role.administrator)
    session = _WorkflowSession(officer)

    active_user = {"profile": citizen}

    async def _db():
        yield session

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_current_profile] = lambda: active_user["profile"]
    try:
        client = TestClient(app)

        # 1. Citizen submits complaint (AC-001, AC-003)
        res = client.post(
            "/complaints",
            json={
                "title": "Deep pothole near school",
                "description": "Large pothole causing danger for students and buses.",
                "location": "MG Road, Vijayawada",
                "language": "en",
            },
        )
        assert res.status_code == 200
        data = res.json()
        cid = data["id"]
        assert data["public_id"].startswith("APSC360-")
        assert data["status"] == ComplaintStatus.submitted.value
        assert data["ai_priority"] == "Critical"

        # 2. Admin reviews -> Under Review, then assigns officer (AC-004, AC-005)
        active_user["profile"] = admin
        assert client.post(f"/complaints/{cid}/review", json={"reject": False}).status_code == 200
        assign_res = client.post(
            f"/complaints/{cid}/assign",
            json={
                "department_id": str(dept_id),
                "officer_id": str(officer.id),
                "approved_priority": "High",
            },
        )
        assert assign_res.status_code == 200
        assert assign_res.json()["status"] == ComplaintStatus.assigned.value
        assert session.complaints[uuid.UUID(cid)].target_date is not None

        # 3. Officer starts work & submits resolution (AC-006, AC-007)
        active_user["profile"] = officer
        st_res = client.post(
            f"/complaints/{cid}/status",
            json={"status": "In Progress", "remarks": "Crew dispatched to site."},
        )
        assert st_res.status_code == 200
        assert st_res.json()["status"] == ComplaintStatus.in_progress.value

        res_submit = client.post(
            f"/complaints/{cid}/resolution",
            json={"remarks": "Pothole filled and compacted with asphalt."},
        )
        assert res_submit.status_code == 200
        assert res_submit.json()["status"] == ComplaintStatus.resolution_submitted.value

        # 4. Admin audits BEFORE citizen responds -> must NOT auto-close (AC-007, FR-110)
        active_user["profile"] = admin
        audit_res = client.post(
            f"/complaints/{cid}/audit",
            json={"outcome": "approved", "remarks": "After photo verified."},
        )
        assert audit_res.status_code == 200
        assert audit_res.json()["status"] == ComplaintStatus.resolution_submitted.value

        # 5. Citizen gives satisfactory feedback -> NOW transitions to Closed (AC-008, AC-011)
        active_user["profile"] = citizen
        fb_res = client.post(
            f"/complaints/{cid}/feedback",
            json={"satisfactory": True, "remarks": "Road is smooth now, thank you."},
        )
        assert fb_res.status_code == 200
        assert fb_res.json()["status"] == ComplaintStatus.closed.value
    finally:
        app.dependency_overrides.clear()


def test_unsatisfied_citizen_reopens_complaint_ac009():
    dept_id = uuid.uuid4()
    citizen = _user(Role.citizen)
    officer = _user(Role.officer, dept_id=dept_id)
    session = _WorkflowSession(officer)
    complaint = Complaint(
        id=uuid.uuid4(),
        public_id="APSC360-2026-000500",
        citizen_id=citizen.id,
        assigned_officer_id=officer.id,
        title="Leaking water valve",
        description="Water leaking continuously.",
        location="Guntur",
        status=ComplaintStatus.resolution_submitted,
        citizen_feedback_status=VerificationStatus.pending,
        admin_audit_status=AuditStatus.pending,
        reopen_count=0,
    )
    session.complaints[complaint.id] = complaint

    async def _db():
        yield session

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_current_profile] = lambda: citizen
    try:
        client = TestClient(app)
        fb = client.post(
            f"/complaints/{complaint.id}/feedback",
            json={"satisfactory": False, "remarks": "Still leaking this morning."},
        )
        assert fb.status_code == 200
        assert fb.json()["status"] == ComplaintStatus.reopened.value
        assert complaint.reopen_count == 1
    finally:
        app.dependency_overrides.clear()


def test_admin_create_officer_and_profile_update():
    dept_id = uuid.uuid4()
    admin = _user(Role.administrator)
    officer = _user(Role.officer, dept_id=dept_id)
    session = _WorkflowSession(officer)

    active = {"profile": admin}

    async def _db():
        yield session

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_current_profile] = lambda: active["profile"]
    try:
        client = TestClient(app)
        res = client.post(
            "/admin/officers",
            json={
                "full_name": "Kiran Kumar",
                "employee_code": "OFF-AP-NEW-02",
                "email": "kiran@apcivic360.local",
                "department_id": str(dept_id),
            },
        )
        assert res.status_code == 201
        assert res.json()["employee_code"] == "OFF-AP-NEW-02"

        active["profile"] = officer
        patch_res = client.patch("/auth/me", json={"preferred_language": "te", "mobile_number": "+919999988888"})
        assert patch_res.status_code == 200
        assert patch_res.json()["preferred_language"] == "te"
    finally:
        app.dependency_overrides.clear()
