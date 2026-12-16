from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, status
from jose import JWTError
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import Role, UserProfile
from app.schemas import CitizenProfileCreate, LoginRequest, ProfileUpdate, UserProfileResponse
from app.services.auth_service import _decode_supabase_token, get_current_profile

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/me", response_model=UserProfileResponse)
async def get_me(profile: UserProfile = Depends(get_current_profile)):
    return profile


@router.post("/login")
async def login_with_identifier(
    payload: LoginRequest,
    db: AsyncSession = Depends(get_db),
):
    """Authenticate via email, mobile number, or Officer/Admin employee_code using Supabase Auth."""
    identifier = payload.identifier.strip()
    email = identifier
    if "@" not in identifier:
        user = (
            await db.execute(
                select(UserProfile).where(
                    or_(
                        UserProfile.employee_code == identifier,
                        UserProfile.mobile_number == identifier,
                    ),
                    UserProfile.active.is_(True),
                )
            )
        ).scalar_one_or_none()
        if not user or not user.email:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid login credentials")
        email = user.email

    if not settings.supabase_anon_key:
        raise HTTPException(status_code=500, detail="Supabase Auth key is not configured")

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(
                f"{settings.supabase_url}/auth/v1/token",
                params={"grant_type": "password"},
                headers={"apikey": settings.supabase_anon_key, "Content-Type": "application/json"},
                json={"email": email, "password": payload.password},
            )
    except httpx.HTTPError:
        raise HTTPException(status_code=503, detail="Authentication service unavailable")

    if resp.status_code != 200:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid login credentials")

    data = resp.json()
    return {
        "access_token": data.get("access_token"),
        "refresh_token": data.get("refresh_token"),
        "expires_in": data.get("expires_in"),
    }


@router.post("/profile", response_model=UserProfileResponse, status_code=status.HTTP_201_CREATED)
async def bootstrap_citizen_profile(
    payload: CitizenProfileCreate,
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Create a citizen profile for a newly registered Supabase Auth user."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    token = authorization.removeprefix("Bearer ").strip()
    try:
        claims = await _decode_supabase_token(token)
    except (JWTError, httpx.HTTPError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired authentication token")

    auth_user_id = claims.get("sub")
    if not auth_user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid authentication token")
    try:
        user_uuid = UUID(str(auth_user_id))
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid authentication token")

    existing = (
        await db.execute(select(UserProfile).where(UserProfile.auth_user_id == user_uuid))
    ).scalar_one_or_none()
    if existing:
        return existing

    profile = UserProfile(
        auth_user_id=user_uuid,
        full_name=payload.full_name,
        email=claims.get("email") or payload.email,
        mobile_number=payload.mobile_number,
        role=Role.citizen,
        preferred_language=payload.preferred_language,
    )
    db.add(profile)
    await db.commit()
    await db.refresh(profile)
    return profile


@router.patch("/me", response_model=UserProfileResponse)
async def update_me(
    payload: ProfileUpdate,
    db: AsyncSession = Depends(get_db),
    profile: UserProfile = Depends(get_current_profile),
):
    if payload.full_name is not None:
        profile.full_name = payload.full_name
    if payload.mobile_number is not None:
        profile.mobile_number = payload.mobile_number
    if payload.preferred_language is not None:
        profile.preferred_language = payload.preferred_language
    await db.commit()
    await db.refresh(profile)
    return profile
