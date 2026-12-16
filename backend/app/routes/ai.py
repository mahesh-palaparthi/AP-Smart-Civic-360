from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Role, UserProfile
from app.routes.complaints import get_complainant_scope
from app.schemas import AIAnalyzeRequest, AIAnalyzeResponse
from app.services.ai_service import analyze_complaint
from app.services.auth_service import require_roles

router = APIRouter(prefix="/ai", tags=["ai"])


@router.post("/analyze", response_model=AIAnalyzeResponse)
async def run_ai_analysis(
    payload: AIAnalyzeRequest,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(require_roles(Role.administrator)),
):
    """Re-run or inspect AI category, priority, and department recommendations."""
    complaint = await get_complainant_scope(payload.complaint_id, db, profile)
    result = await analyze_complaint(db, complaint)
    await db.commit()
    return AIAnalyzeResponse(
        complaint_id=complaint.id,
        category=result.category,
        priority=result.priority,
        recommended_department_id=result.department_id,
        recommended_department_name=result.department_name,
        explanation=result.explanation,
        model_version=result.model_version,
        ai_status=result.ai_status,
        similar_complaint_ids=result.similar_complaint_ids,
    )
