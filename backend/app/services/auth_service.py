from uuid import UUID

import httpx
from fastapi import Depends, Header, HTTPException, status
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import Role, UserProfile


async def _decode_supabase_token(token: str) -> dict:
    options = {"verify_aud": False}
    if settings.supabase_jwt_secret:
        return jwt.decode(token, settings.supabase_jwt_secret, algorithms=["HS256"], options=options)

    if not settings.supabase_jwks_url:
        raise HTTPException(status_code=500, detail="Supabase JWT verification is not configured")

    async with httpx.AsyncClient(timeout=5) as client:
        response = await client.get(settings.supabase_jwks_url)
        response.raise_for_status()
        jwks = response.json()

    unverified = jwt.get_unverified_header(token)
    key = next((item for item in jwks["keys"] if item["kid"] == unverified.get("kid")), None)
    if not key:
        raise HTTPException(status_code=401, detail="Invalid authentication token")
    return jwt.decode(token, key, algorithms=[unverified["alg"]], options=options)


async def get_current_profile(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> UserProfile:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    token = authorization.removeprefix("Bearer ").strip()
    try:
        claims = await _decode_supabase_token(token)
    except (JWTError, httpx.HTTPError):
        raise HTTPException(status_code=401, detail="Invalid or expired authentication token")

    auth_user_id = claims.get("sub")
    if not auth_user_id:
        raise HTTPException(status_code=401, detail="Invalid authentication token")

    result = await db.execute(
        select(UserProfile).where(UserProfile.auth_user_id == UUID(auth_user_id))
    )
    profile = result.scalar_one_or_none()
    if not profile or not profile.active:
        raise HTTPException(status_code=403, detail="Account is inactive or not provisioned")
    return profile


def require_roles(*roles: Role):
    async def dependency(profile: UserProfile = Depends(get_current_profile)) -> UserProfile:
        if profile.role not in roles:
            raise HTTPException(status_code=403, detail="Insufficient role permissions")
        return profile

    return dependency
