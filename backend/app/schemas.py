from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.models import AuditStatus, ComplaintStatus, Role


def _strip_required(value: str) -> str:
    return value.strip()


class ComplaintCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=10, max_length=5000)
    category_id: UUID | None = None
    district_id: UUID | None = None
    location: str = Field(min_length=3, max_length=500)
    language: str = Field(default="en", pattern="^(en|te)$")

    @field_validator("title", "description", "location", mode="before")
    @classmethod
    def strip_text(cls, v):
        return v.strip() if isinstance(v, str) else v


class ComplaintHistoryItem(BaseModel):
    id: UUID
    from_status: str | None
    to_status: str
    action: str
    details: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


class ComplaintResponse(BaseModel):
    id: UUID
    public_id: str
    title: str
    description: str
    category_id: UUID | None
    district_id: UUID | None
    location: str
    language: str
    status: ComplaintStatus
    ai_category: str | None
    ai_priority: str | None
    ai_explanation: str | None
    ai_status: str
    approved_priority: str | None
    recommended_department_id: UUID | None
    assigned_department_id: UUID | None
    assigned_officer_id: UUID | None
    assigned_at: datetime | None
    target_date: datetime | None
    submitted_at: datetime
    updated_at: datetime
    resolution_submitted_at: datetime | None
    resolution_remarks: str | None
    citizen_feedback_status: str
    admin_audit_status: str
    reopen_count: int
    rejection_reason: str | None
    is_sample: bool
    closed_at: datetime | None

    model_config = {"from_attributes": True}


class AdminReviewAction(BaseModel):
    reject: bool = False
    remarks: str | None = Field(default=None, max_length=3000)


class AssignmentUpdate(BaseModel):
    department_id: UUID
    officer_id: UUID
    approved_priority: str = Field(pattern="^(Low|Medium|High|Critical)$")
    target_date: datetime | None = None
    remarks: str | None = Field(default=None, max_length=3000)


class OfficerStatusUpdate(BaseModel):
    status: ComplaintStatus
    remarks: str | None = Field(default=None, max_length=3000)


class ResolutionSubmit(BaseModel):
    remarks: str = Field(min_length=10, max_length=3000)

    @field_validator("remarks", mode="before")
    @classmethod
    def strip_remarks(cls, v):
        return v.strip() if isinstance(v, str) else v


class CitizenFeedback(BaseModel):
    satisfactory: bool
    remarks: str | None = Field(default=None, max_length=3000)


class AuditDecision(BaseModel):
    outcome: AuditStatus = AuditStatus.approved
    remarks: str | None = Field(default=None, max_length=3000)


class UserProfileResponse(BaseModel):
    id: UUID
    auth_user_id: UUID
    full_name: str
    email: str | None
    mobile_number: str | None
    employee_code: str | None
    role: Role
    department_id: UUID | None
    district_id: UUID | None
    preferred_language: str
    active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class CitizenProfileCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    email: str | None = Field(default=None, max_length=320)
    mobile_number: str | None = Field(default=None, max_length=20)
    preferred_language: str = Field(default="en", pattern="^(en|te)$")


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=200)
    mobile_number: str | None = Field(default=None, max_length=20)
    preferred_language: str | None = Field(default=None, pattern="^(en|te)$")


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=2, max_length=320)
    password: str = Field(min_length=6, max_length=200)


class OfficerCreate(BaseModel):
    auth_user_id: UUID | None = None
    full_name: str = Field(min_length=2, max_length=200)
    email: str | None = Field(default=None, max_length=320)
    mobile_number: str | None = Field(default=None, max_length=20)
    employee_code: str = Field(min_length=2, max_length=50)
    role: Role = Role.officer
    department_id: UUID | None = None
    district_id: UUID | None = None
    password: str | None = Field(default=None, min_length=6, max_length=200)

    @field_validator("full_name", "email", "mobile_number", "employee_code", mode="before")
    @classmethod
    def strip_staff_fields(cls, v):
        return v.strip() if isinstance(v, str) else v


class AdminUserUpdate(BaseModel):
    active: bool | None = None
    department_id: UUID | None = None
    district_id: UUID | None = None


class DistrictResponse(BaseModel):
    id: UUID
    name: str
    region_details: str | None
    is_sample: bool
    active: bool

    model_config = {"from_attributes": True}


class DepartmentCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=1000)


class DepartmentResponse(BaseModel):
    id: UUID
    name: str
    description: str | None
    active: bool

    model_config = {"from_attributes": True}


class CategoryResponse(BaseModel):
    id: UUID
    name: str
    name_te: str | None
    department_id: UUID | None
    active: bool

    model_config = {"from_attributes": True}


class SlaRuleResponse(BaseModel):
    id: UUID
    category_id: UUID | None
    department_id: UUID | None
    district_id: UUID | None
    priority: str
    target_hours: int
    is_sample: bool
    active: bool

    model_config = {"from_attributes": True}


class AttachmentResponse(BaseModel):
    id: UUID
    complaint_id: UUID
    uploader_id: UUID
    kind: str
    content_type: str
    size_bytes: int
    created_at: datetime
    download_url: str


class AIAnalyzeRequest(BaseModel):
    complaint_id: UUID


class AIAnalyzeResponse(BaseModel):
    complaint_id: UUID
    category: str
    priority: str
    recommended_department_id: UUID | None
    recommended_department_name: str | None
    explanation: str
    model_version: str
    ai_status: str
    similar_complaint_ids: list[str]


class NotificationResponse(BaseModel):
    id: UUID
    complaint_id: UUID | None
    message: str
    read_status: bool
    created_at: datetime

    model_config = {"from_attributes": True}
