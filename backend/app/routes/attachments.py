from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import ComplaintAttachment, Role, UserProfile
from app.routes.complaints import get_complainant_scope
from app.schemas import AttachmentResponse
from app.services.auth_service import get_current_profile

router = APIRouter(prefix="/complaints/{complaint_id}/attachments", tags=["attachments"])

_ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
_MAX_BYTES = 5 * 1024 * 1024  # 5 MB
_ALLOWED_KINDS = {"before", "progress", "after"}


def _to_response(item: ComplaintAttachment) -> AttachmentResponse:
    return AttachmentResponse(
        id=item.id,
        complaint_id=item.complaint_id,
        uploader_id=item.uploader_id,
        kind=item.kind,
        content_type=item.content_type,
        size_bytes=item.size_bytes,
        created_at=item.created_at,
        download_url=f"/complaints/{item.complaint_id}/attachments/{item.id}/file",
    )


@router.get("", response_model=list[AttachmentResponse])
async def list_attachments(
    complaint_id: UUID,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(get_current_profile),
):
    await get_complainant_scope(complaint_id, db, profile)
    rows = (
        await db.execute(
            select(ComplaintAttachment)
            .where(ComplaintAttachment.complaint_id == complaint_id)
            .order_by(ComplaintAttachment.created_at.asc())
        )
    ).scalars().all()
    return [_to_response(item) for item in rows]


@router.post("", response_model=AttachmentResponse, status_code=201)
async def upload_attachment(
    complaint_id: UUID,
    kind: str = Form(...),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(get_current_profile),
):
    complaint = await get_complainant_scope(complaint_id, db, profile)
    if kind not in _ALLOWED_KINDS:
        raise HTTPException(status_code=422, detail="Attachment kind must be before, progress, or after")

    if kind == "before" and profile.role == Role.officer:
        raise HTTPException(status_code=403, detail="Officers cannot upload citizen before-photos")
    if kind in {"progress", "after"} and profile.role == Role.citizen:
        raise HTTPException(status_code=403, detail="Only assigned officers or administrators can upload work photos")

    ext = _ALLOWED_TYPES.get(file.content_type or "")
    if not ext:
        raise HTTPException(status_code=422, detail="Unsupported image format. Accepted formats: JPEG, PNG, WEBP")

    content = await file.read()
    if not content or len(content) > _MAX_BYTES:
        raise HTTPException(status_code=422, detail="File must be non-empty and at most 5 MB")

    base_dir = Path(settings.upload_dir).resolve()
    rel_path = Path(str(complaint.id)) / kind / f"{uuid4()}{ext}"
    dest = (base_dir / rel_path).resolve()
    if base_dir not in dest.parents:
        raise HTTPException(status_code=400, detail="Invalid storage path")

    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content)

    attachment = ComplaintAttachment(
        complaint_id=complaint.id,
        uploader_id=profile.id,
        kind=kind,
        storage_bucket="local-uploads",
        storage_path=rel_path.as_posix(),
        content_type=file.content_type or "image/jpeg",
        size_bytes=len(content),
    )
    db.add(attachment)
    await db.commit()
    await db.refresh(attachment)
    return _to_response(attachment)


@router.get("/{attachment_id}/file")
async def download_attachment(
    complaint_id: UUID,
    attachment_id: UUID,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(get_current_profile),
):
    await get_complainant_scope(complaint_id, db, profile)
    attachment = (
        await db.execute(
            select(ComplaintAttachment).where(
                ComplaintAttachment.id == attachment_id,
                ComplaintAttachment.complaint_id == complaint_id,
            )
        )
    ).scalar_one_or_none()
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")

    base_dir = Path(settings.upload_dir).resolve()
    file_path = (base_dir / attachment.storage_path).resolve()
    if base_dir not in file_path.parents or not file_path.is_file():
        raise HTTPException(status_code=404, detail="Stored file not found")

    return FileResponse(path=file_path, media_type=attachment.content_type)
