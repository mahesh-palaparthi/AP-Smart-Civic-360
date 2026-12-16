from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Notification, UserProfile
from app.schemas import NotificationResponse
from app.services.auth_service import get_current_profile

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=list[NotificationResponse])
async def list_notifications(
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(get_current_profile),
):
    rows = (
        await db.execute(
            select(Notification)
            .where(Notification.user_id == profile.id)
            .order_by(Notification.created_at.desc())
            .limit(50)
        )
    ).scalars().all()
    return list(rows)


@router.post("/{notification_id}/read", response_model=NotificationResponse)
async def mark_notification_read(
    notification_id: UUID,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(get_current_profile),
):
    item = (
        await db.execute(
            select(Notification).where(Notification.id == notification_id, Notification.user_id == profile.id)
        )
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Notification not found")
    item.read_status = True
    await db.commit()
    await db.refresh(item)
    return item


@router.post("/read-all")
async def mark_all_read(
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(get_current_profile),
):
    await db.execute(
        update(Notification)
        .where(Notification.user_id == profile.id, Notification.read_status.is_(False))
        .values(read_status=True)
    )
    await db.commit()
    return {"status": "ok"}
