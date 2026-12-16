from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Notification


def queue_notification(
    db: AsyncSession,
    user_id: UUID | None,
    complaint_id: UUID | None,
    message: str,
) -> None:
    """Attach an in-app notification row to the active transaction."""
    if not user_id:
        return
    db.add(
        Notification(
            user_id=user_id,
            complaint_id=complaint_id,
            message=message,
        )
    )
