import base64
import json
import uuid
from datetime import datetime, timezone

from fastapi.testclient import TestClient

from app.database import get_db
from app.main import app
from app.models import AuditStatus, Complaint, ComplaintStatus, Role, UserProfile, VerificationStatus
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
        full_name=f"Security Test {role.value}",
        role=role,
        active=True,
        created_at=datetime.now(timezone.utc),
    )


def _make_complaint(citizen_id: uuid.UUID, officer_id: uuid.UUID | None = None) -> Complaint:
    return Complaint(
        id=uuid.uuid4(),
        public_id="APSC360-2026-000777",
        citizen_id=citizen_id,
        assigned_officer_id=officer_id,
        title="Broken streetlight",
        description="Streetlight out near school gate.",
        location="Guntur",
        status=ComplaintStatus.assigned,
        citizen_feedback_status=VerificationStatus.pending,
        admin_audit_status=AuditStatus.pending,
    )


def test_security_headers_present():
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"


def test_alg_none_jwt_rejected_with_401():
    header = base64.urlsafe_b64encode(json.dumps({"alg": "none", "typ": "JWT"}).encode()).decode().rstrip("=")
    payload = base64.urlsafe_b64encode(json.dumps({"sub": str(uuid.uuid4())}).encode()).decode().rstrip("=")
    token = f"{header}.{payload}."
    client = TestClient(app)
    res = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401


def test_malformed_jwt_rejected_with_401():
    client = TestClient(app)
    res = client.get("/complaints", headers={"Authorization": "Bearer not-a-jwt"})
    assert res.status_code == 401


def test_spoofed_image_magic_bytes_rejected():
    citizen = _profile(Role.citizen)
    complaint = _make_complaint(citizen_id=citizen.id)

    async def _db():
        yield _FakeAsyncSession(complaint)

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_current_profile] = lambda: citizen
    try:
        client = TestClient(app)
        res = client.post(
            f"/complaints/{complaint.id}/attachments",
            data={"kind": "before"},
            files={"file": ("evil.png", b"<script>alert(1)</script>", "image/png")},
        )
        assert res.status_code == 422
        assert "format" in res.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()


def test_whitespace_only_complaint_rejected():
    citizen = _profile(Role.citizen)
    app.dependency_overrides[get_current_profile] = lambda: citizen
    try:
        client = TestClient(app)
        res = client.post(
            "/complaints",
            json={
                "title": "   ",
                "description": "          ",
                "location": "   ",
                "language": "en",
            },
        )
        assert res.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_officer_cannot_access_unassigned_complaint_or_citizen_feedback():
    citizen_id = uuid.uuid4()
    other_officer = _profile(Role.officer)
    assigned_officer = _profile(Role.officer)
    complaint = _make_complaint(citizen_id=citizen_id, officer_id=assigned_officer.id)

    async def _db():
        yield _FakeAsyncSession(complaint)

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_current_profile] = lambda: other_officer
    try:
        client = TestClient(app)
        assert client.get(f"/complaints/{complaint.id}").status_code == 403
        assert client.post(
            f"/complaints/{complaint.id}/feedback",
            json={"satisfactory": True, "remarks": "Attempted bypass"},
        ).status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_citizen_cannot_upload_after_photo_or_submit_resolution():
    citizen = _profile(Role.citizen)
    complaint = _make_complaint(citizen_id=citizen.id)

    async def _db():
        yield _FakeAsyncSession(complaint)

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_current_profile] = lambda: citizen
    try:
        client = TestClient(app)
        valid_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
        res_upload = client.post(
            f"/complaints/{complaint.id}/attachments",
            data={"kind": "after"},
            files={"file": ("after.png", valid_png, "image/png")},
        )
        assert res_upload.status_code == 403

        res_resolve = client.post(
            f"/complaints/{complaint.id}/resolution",
            json={"remarks": "Citizen trying to close own ticket without officer"},
        )
        assert res_resolve.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_admin_create_staff_prevents_citizen_role_and_email_merge():
    admin = _profile(Role.administrator)
    existing_officer = _profile(Role.officer)
    existing_officer.email = "officer.roads@apcivic360.local"

    class _DupEmailDb:
        async def execute(self, stmt, *_args, **_kwargs):
            sql = str(stmt)
            where_part = sql.split("WHERE", 1)[1] if "WHERE" in sql else ""
            if "employee_code" in where_part:
                return _FakeScalarResult(None)
            return _FakeScalarResult(existing_officer)

    app.dependency_overrides[get_current_profile] = lambda: admin
    try:
        client = TestClient(app)
        res_citizen = client.post(
            "/admin/officers",
            json={
                "full_name": "Bad Role",
                "employee_code": "CIT-001",
                "role": "citizen",
                "email": "cit@example.com",
            },
        )
        assert res_citizen.status_code == 422

        async def _db():
            yield _DupEmailDb()

        app.dependency_overrides[get_db] = _db
        res_dup = client.post(
            "/admin/officers",
            json={
                "full_name": "Merged Account Attempt",
                "employee_code": "OFF-NEW-99",
                "role": "officer",
                "email": "officer.roads@apcivic360.local",
                "department_id": str(uuid.uuid4()),
            },
        )
        assert res_dup.status_code == 409
    finally:
        app.dependency_overrides.clear()
