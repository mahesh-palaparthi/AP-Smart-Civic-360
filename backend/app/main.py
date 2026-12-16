from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routes.admin import router as admin_router
from app.routes.ai import router as ai_router
from app.routes.attachments import router as attachments_router
from app.routes.auth import router as auth_router
from app.routes.complaints import router as complaints_router
from app.routes.health import router as health_router
from app.routes.notifications import router as notifications_router
from app.routes.reference import router as reference_router

is_prod = settings.app_env.lower() == "production"
app = FastAPI(
    title="AP Smart Civic 360 API",
    version="0.1.0",
    docs_url=None if is_prod else "/docs",
    redoc_url=None if is_prod else "/redoc",
    openapi_url=None if is_prod else "/openapi.json",
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(self), geolocation=(self)")
    if request.url.path != "/health":
        response.headers.setdefault("Cache-Control", "no-store")
    return response


origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(auth_router)
app.include_router(reference_router)
app.include_router(complaints_router)
app.include_router(attachments_router)
app.include_router(ai_router)
app.include_router(notifications_router)
app.include_router(admin_router)
