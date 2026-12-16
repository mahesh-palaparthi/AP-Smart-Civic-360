from pathlib import Path
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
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


def _matches_image_signature(content: bytes, content_type: str) -> bool:
    """Verify file magic bytes match declared image MIME type to reject spoofed uploads."""
    if content_type == "image/jpeg":
        return len(content) >= 3 and content[:3] == b"\xff\xd8\xff"
    if content_type == "image/png":
        return len(content) >= 8 and content[:8] == b"\x89PNG\r\n\x1a\n"
    if content_type == "image/webp":
        return len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP"
    return False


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


async def _upload_to_supabase_storage(object_path: str, content: bytes, content_type: str) -> str:
    bucket = settings.supabase_storage_bucket
    url = f"{settings.supabase_url}/storage/v1/object/{bucket}/{object_path}"
    headers = {
        "Authorization": f"Bearer {settings.supabase_service_role_key}",
        "apikey": settings.supabase_service_role_key,
        "Content-Type": content_type,
        "x-upsert": "true",
    }
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(url, headers=headers, content=content)
    if resp.status_code not in {200, 201}:
        raise HTTPException(status_code=502, detail="Failed to upload attachment to cloud storage")
    return bucket


async def _download_from_supabase_storage(bucket: str, object_path: str) -> bytes:
    url = f"{settings.supabase_url}/storage/v1/object/authenticated/{bucket}/{object_path}"
    headers = {
        "Authorization": f"Bearer {settings.supabase_service_role_key}",
        "apikey": settings.supabase_service_role_key,
    }
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(url, headers=headers)
    if resp.status_code != 200:
        raise HTTPException(status_code=404, detail="Stored file not found in cloud storage")
    return resp.content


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

    content_type = file.content_type or "image/jpeg"
    if not _matches_image_signature(content, content_type):
        raise HTTPException(status_code=422, detail="File contents do not match declared image format")

    rel_path = f"{complaint.id}/{kind}/{uuid4()}{ext}"

    if settings.supabase_service_role_key:
        bucket = await _upload_to_supabase_storage(rel_path, content, content_type)
    else:
        base_dir = Path(settings.upload_dir).resolve()
        dest = (base_dir / rel_path).resolve()
        if base_dir not in dest.parents:
            raise HTTPException(status_code=400, detail="Invalid storage path")
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(content)
        bucket = "local-uploads"

    attachment = ComplaintAttachment(
        complaint_id=complaint.id,
        uploader_id=profile.id,
        kind=kind,
        storage_bucket=bucket,
        storage_path=rel_path,
        content_type=content_type,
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

    safe_headers = {"X-Content-Type-Options": "nosniff", "Content-Disposition": "inline"}
    if attachment.storage_bucket == "local-uploads":
        base_dir = Path(settings.upload_dir).resolve()
        file_path = (base_dir / attachment.storage_path).resolve()
        if base_dir not in file_path.parents or not file_path.is_file():
            raise HTTPException(status_code=404, detail="Stored file not found")
        return FileResponse(path=file_path, media_type=attachment.content_type, headers=safe_headers)

    if not settings.supabase_service_role_key:
        raise HTTPException(status_code=500, detail="Cloud storage credentials are not configured")

    data = await _download_from_supabase_storage(attachment.storage_bucket, attachment.storage_path)
    return Response(content=data, media_type=attachment.content_type, headers=safe_headers)
