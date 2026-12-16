from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Category, Department, District, Role, SlaRule, UserProfile
from app.schemas import (
    CategoryResponse,
    DepartmentCreate,
    DepartmentResponse,
    DistrictResponse,
    SlaRuleResponse,
)
from app.services.auth_service import get_current_profile, require_roles

router = APIRouter(tags=["reference"])


@router.get("/districts", response_model=list[DistrictResponse])
async def list_districts(
    db: AsyncSession = Depends(get_db),
    _: UserProfile = Depends(get_current_profile),
):
    rows = (await db.execute(select(District).where(District.active.is_(True)).order_by(District.name))).scalars().all()
    return list(rows)


@router.get("/departments", response_model=list[DepartmentResponse])
async def list_departments(
    db: AsyncSession = Depends(get_db),
    _: UserProfile = Depends(get_current_profile),
):
    rows = (await db.execute(select(Department).where(Department.active.is_(True)).order_by(Department.name))).scalars().all()
    return list(rows)


@router.post("/departments", response_model=DepartmentResponse, status_code=201)
async def create_department(
    payload: DepartmentCreate,
    db: AsyncSession = Depends(get_db),
    _: UserProfile = Depends(require_roles(Role.administrator)),
):
    exists = (await db.execute(select(Department).where(Department.name == payload.name))).scalar_one_or_none()
    if exists:
        raise HTTPException(status_code=409, detail="Department already exists")
    dept = Department(name=payload.name, description=payload.description)
    db.add(dept)
    await db.commit()
    await db.refresh(dept)
    return dept


@router.get("/categories", response_model=list[CategoryResponse])
async def list_categories(
    db: AsyncSession = Depends(get_db),
    _: UserProfile = Depends(get_current_profile),
):
    rows = (await db.execute(select(Category).where(Category.active.is_(True)).order_by(Category.name))).scalars().all()
    return list(rows)


@router.get("/sla-rules", response_model=list[SlaRuleResponse])
async def list_sla_rules(
    db: AsyncSession = Depends(get_db),
    _: UserProfile = Depends(get_current_profile),
):
    rows = (await db.execute(select(SlaRule).where(SlaRule.active.is_(True)))).scalars().all()
    return list(rows)
