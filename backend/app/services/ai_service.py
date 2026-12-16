import json
import re
from dataclasses import dataclass
from uuid import UUID

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import AIRecommendationRecord, Category, Complaint, ComplaintStatus, Department, District


@dataclass
class AIAnalysisResult:
    category: str
    priority: str
    department_id: UUID | None
    department_name: str | None
    explanation: str
    model_version: str
    ai_status: str
    similar_complaint_ids: list[str]


_CATEGORY_KEYWORDS: list[tuple[str, str, tuple[str, ...]]] = [
    ("Roads & Potholes", "Municipal Roads & Engineering", ("pothole", "road", "highway", "bridge", "footpath", "రోడ్డు", "గుంత")),
    ("Water Supply", "Water Supply & Municipal Water", ("water", "pipe", "leak", "tap", "borewell", "drinking", "నీరు", "పైపు")),
    ("Drainage & Sewerage", "Sanitation & Drainage", ("drain", "sewer", "gutter", "overflow", "flood", "కాలువ", "మురుగు")),
    ("Sanitation & Waste", "Sanitation & Drainage", ("garbage", "waste", "trash", "dump", "clean", "చెత్త", "శుభ్రత")),
    ("Streetlights & Power", "Electricity & Street Lighting", ("streetlight", "light", "pole", "wire", "power", "electric", "విద్యుత్", "లైట్")),
    ("Public Health & Mosquitoes", "Public Health & Sanitation", ("mosquito", "dengue", "malaria", "clinic", "health", "దోమలు", "ఆరోగ్యం")),
]

_CRITICAL_KEYWORDS = ("accident", "collapsed", "live wire", "electrocution", "hospital", "school", "flooding", "ప్రమాదం", "కరెంట్")
_HIGH_KEYWORDS = ("urgent", "severe", "blocked", "overflowing", "days", "main road", "broken", "అత్యవసరం", "తీవ్ర")
_LOW_KEYWORDS = ("minor", "small", "request", "paint", "trim", "చిన్న")


def _rule_based_analyze(
    title: str,
    description: str,
    location: str,
    departments: list[Department],
    categories: list[Category],
) -> tuple[str, str, UUID | None, str | None, str]:
    text_blob = f"{title} {description} {location}".lower()

    matched_cat = "General Civic Issue"
    matched_dept_hint = "General Municipal Administration"
    for cat_name, dept_hint, keywords in _CATEGORY_KEYWORDS:
        if any(kw in text_blob for kw in keywords):
            matched_cat = cat_name
            matched_dept_hint = dept_hint
            break

    # Match against live DB categories/departments when available
    dept_obj = next((d for d in departments if matched_dept_hint.lower() in d.name.lower() or d.name.lower() in matched_dept_hint.lower()), None)
    if not dept_obj:
        cat_obj = next((c for c in categories if matched_cat.lower() in c.name.lower()), None)
        if cat_obj and cat_obj.department_id:
            dept_obj = next((d for d in departments if d.id == cat_obj.department_id), None)
    if not dept_obj and departments:
        dept_obj = departments[0]

    if any(kw in text_blob for kw in _CRITICAL_KEYWORDS):
        priority = "Critical"
        reason = "Detected high-safety/emergency indicators in complaint text."
    elif any(kw in text_blob for kw in _HIGH_KEYWORDS):
        priority = "High"
        reason = "Detected urgency or major service disruption keywords."
    elif any(kw in text_blob for kw in _LOW_KEYWORDS):
        priority = "Low"
        reason = "Detected low-urgency indicators."
    else:
        priority = "Medium"
        reason = "Standard civic issue priority based on text indicators."

    explanation = f"Rule-based recommendation ({matched_cat}): {reason} Suggested for administrator review."
    return matched_cat, priority, (dept_obj.id if dept_obj else None), (dept_obj.name if dept_obj else matched_dept_hint), explanation


async def _call_gemini(
    title: str,
    description: str,
    location: str,
    district_name: str | None,
    language: str,
    departments: list[Department],
    categories: list[Category],
) -> dict | None:
    if not settings.gemini_api_key:
        return None

    dept_names = [d.name for d in departments] or ["Municipal Roads & Engineering", "Water Supply & Municipal Water", "Sanitation & Drainage", "Electricity & Street Lighting"]
    cat_names = [c.name for c in categories] or [item[0] for item in _CATEGORY_KEYWORDS]

    prompt = (
        "You are an AI assistant for AP Smart Civic 360 (Andhra Pradesh civic grievance platform). "
        "Analyze the citizen complaint (which may be in English, Telugu, or transliterated Telugu) and return strict JSON ONLY with keys: "
        '"category" (choose best from allowed categories), '
        '"priority" (exactly one of: "Low", "Medium", "High", "Critical"), '
        '"department" (choose best from allowed departments considering issue and location), '
        '"explanation" (1-2 concise sentences in English explaining why, for administrator review).\n'
        f"Allowed categories: {json.dumps(cat_names)}\n"
        f"Allowed departments: {json.dumps(dept_names)}\n"
        f"Language: {language}\n"
        f"District: {district_name or 'Unspecified'}\n"
        f"Location: {location}\n"
        f"Title: {title}\n"
        f"Description: {description}"
    )

    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        },
    }
    models_to_try = list(dict.fromkeys([settings.gemini_model, "gemini-3.1-flash-lite", "gemini-flash-lite-latest"]))
    for model_name in models_to_try:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(url, params={"key": settings.gemini_api_key}, json=payload)
                resp.raise_for_status()
                data = resp.json()
            raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(raw_text)
            if parsed.get("priority") in {"Low", "Medium", "High", "Critical"}:
                return parsed
        except Exception:
            continue
    return None


async def _find_similar_complaints(db: AsyncSession, complaint: Complaint) -> list[str]:
    if not complaint.district_id:
        return []
    tokens = {w for w in re.findall(r"[a-zA-Z0-9\u0C00-\u0C7F]{4,}", complaint.title.lower())}
    if not tokens:
        return []
    stmt = (
        select(Complaint)
        .where(
            Complaint.id != complaint.id,
            Complaint.district_id == complaint.district_id,
            Complaint.status.notin_([ComplaintStatus.closed, ComplaintStatus.rejected]),
        )
        .order_by(Complaint.submitted_at.desc())
        .limit(25)
    )
    rows = list((await db.execute(stmt)).scalars().all())
    matches: list[str] = []
    for row in rows:
        row_tokens = set(re.findall(r"[a-zA-Z0-9\u0C00-\u0C7F]{4,}", row.title.lower()))
        if len(tokens & row_tokens) >= 2:
            matches.append(row.public_id)
        if len(matches) >= 3:
            break
    return matches


async def analyze_complaint(db: AsyncSession, complaint: Complaint) -> AIAnalysisResult:
    """Generate non-binding AI category, priority, and department recommendations with safe fallback."""
    departments = list((await db.execute(select(Department).where(Department.active.is_(True)))).scalars().all())
    categories = list((await db.execute(select(Category).where(Category.active.is_(True)))).scalars().all())

    district_name = None
    if complaint.district_id:
        dist = (await db.execute(select(District).where(District.id == complaint.district_id))).scalar_one_or_none()
        district_name = dist.name if dist else None

    gemini_result = await _call_gemini(
        complaint.title,
        complaint.description,
        complaint.location,
        district_name,
        complaint.language,
        departments,
        categories,
    )

    if gemini_result:
        category = str(gemini_result.get("category") or "General Civic Issue")[:100]
        priority = str(gemini_result.get("priority"))
        dept_name_raw = str(gemini_result.get("department") or "")
        dept_obj = next((d for d in departments if d.name.lower() == dept_name_raw.lower()), None)
        if not dept_obj:
            dept_obj = next((d for d in departments if dept_name_raw.lower() in d.name.lower()), None)
        explanation = str(gemini_result.get("explanation") or "AI recommendation generated for administrator review.")
        model_version = settings.gemini_model
        ai_status = "completed"
        dept_id = dept_obj.id if dept_obj else (departments[0].id if departments else None)
        dept_name = dept_obj.name if dept_obj else (dept_name_raw or None)
    else:
        category, priority, dept_id, dept_name, explanation = _rule_based_analyze(
            complaint.title, complaint.description, complaint.location, departments, categories
        )
        model_version = "rules-fallback-v1"
        ai_status = "fallback" if not settings.gemini_api_key else "unavailable_fallback"

    similar_ids = await _find_similar_complaints(db, complaint)
    if similar_ids:
        explanation = f"{explanation} Possible similar active complaints: {', '.join(similar_ids)}."

    complaint.ai_category = category
    complaint.ai_priority = priority
    complaint.ai_explanation = explanation
    complaint.ai_status = ai_status
    complaint.recommended_department_id = dept_id

    for rec_type, val in (
        ("category", category),
        ("priority", priority),
        ("department", dept_name or str(dept_id or "unassigned")),
    ):
        db.add(
            AIRecommendationRecord(
                complaint_id=complaint.id,
                recommendation_type=rec_type,
                recommended_value=val[:200],
                explanation=explanation,
                model_version=model_version,
            )
        )

    return AIAnalysisResult(
        category=category,
        priority=priority,
        department_id=dept_id,
        department_name=dept_name,
        explanation=explanation,
        model_version=model_version,
        ai_status=ai_status,
        similar_complaint_ids=similar_ids,
    )
