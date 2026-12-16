import time
from uuid import UUID

import httpx
from fastapi import Depends, Header, HTTPException, status
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import Role, UserProfile

_ALLOWED_JWKS_ALGS = {"RS256", "ES256", "PS256"}
_JWKS_CACHE_TTL_SECONDS = 300.0
_jwks_cache: tuple[str, float, dict] | None = None


async def _fetch_jwks(force_refresh: bool = False) -> dict:
    global _jwks_cache
    now = time.monotonic()
    if (
        not force_refresh
        and _jwks_cache is not None
        and _jwks_cache[0] == settings.supabase_jwks_url
        and (now - _jwks_cache[1]) < _JWKS_CACHE_TTL_SECONDS
    ):
        return _jwks_cache[2]

    async with httpx.AsyncClient(timeout=5) as client:
        response = await client.get(settings.supabase_jwks_url)
        response.raise_for_status()
        jwks = response.json()
    _jwks_cache = (settings.supabase_jwks_url, now, jwks)
    return jwks


async def _decode_supabase_token(token: str) -> dict:
    options = {"verify_aud": False}
    if settings.supabase_jwt_secret:
        return jwt.decode(token, settings.supabase_jwt_secret, algorithms=["HS256"], options=options)

    if not settings.supabase_jwks_url:
        raise HTTPException(status_code=500, detail="Supabase JWT verification is not configured")

    unverified = jwt.get_unverified_header(token)
    alg = unverified.get("alg")
    kid = unverified.get("kid")
    if alg not in _ALLOWED_JWKS_ALGS or not kid:
        raise HTTPException(status_code=401, detail="Invalid authentication token")

    jwks = await _fetch_jwks()
    key = next((item for item in jwks.get("keys", []) if item.get("kid") == kid), None)
    if not key:
        jwks = await _fetch_jwks(force_refresh=True)
        key = next((item for item in jwks.get("keys", []) if item.get("kid") == kid), None)
    if not key:
        raise HTTPException(status_code=401, detail="Invalid authentication token")
    return jwt.decode(token, key, algorithms=[alg], options=options)


async def get_current_profile(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> UserProfile:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    token = authorization.removeprefix("Bearer ").strip()
    try:
        claims = await _decode_supabase_token(token)
    except (JWTError, httpx.HTTPError, ValueError):
        raise HTTPException(status_code=401, detail="Invalid or expired authentication token")

    auth_user_id = claims.get("sub")
    if not auth_user_id:
        raise HTTPException(status_code=401, detail="Invalid authentication token")
    try:
        user_uuid = UUID(str(auth_user_id))
    except ValueError:
        raise HTTPException(status_code=401, detail="Invalid authentication token")

    result = await db.execute(
        select(UserProfile).where(UserProfile.auth_user_id == user_uuid)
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
