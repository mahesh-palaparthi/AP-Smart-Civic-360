# AP Smart Civic 360

**Your Voice, Our Responsibility** — A transparent, bilingual (English & Telugu) civic grievance management platform for **Andhra Pradesh, India**, built with **React**, **FastAPI**, **Supabase (PostgreSQL + Auth)**, and **Google Gemini AI**.

---

## Project Structure

```text
SMARTCIVIC360/
├── PRD FOR SMART CIVIC.txt        # Product Requirements Document
├── SRS FOR SMART CIVIC.txt        # Software Requirements Specification
├── backend/                       # Python FastAPI backend + Alembic + pytest
│   ├── app/
│   │   ├── routes/                # auth, complaints, attachments, ai, reference, notifications, admin
│   │   ├── services/              # auth_service, complaint_service, ai_service, notification_service
│   │   ├── models.py              # SQLAlchemy ORM models (12 tables)
│   │   ├── schemas.py             # Pydantic request/response contracts
│   │   └── main.py                # FastAPI entrypoint + CORS
│   ├── alembic/                   # Database migrations
│   └── tests/                     # Unit, RBAC, and workflow E2E tests
├── frontend/                      # React + Vite frontend (English & Telugu)
│   ├── public/
│   └── src/
│       ├── pages/                 # welcome, citizen, officer, admin portals
│       ├── components/            # Layout, ApDistrictMap (26 AP districts), PhotoCompare, Timeline
│       ├── context/               # AppContext (Live Mode + Interactive Demo Mode)
│       ├── services/              # API client, Supabase client, Demo seed data
│       └── utils/                 # i18n (EN/TE), AP district tile grid
├── postman/                       # Git-native Postman v3 API test collection & environment
└── .vscode/                       # Recommended VS Code extensions and workspace settings
```

---

## Core Workflows & Safeguards

- **Three Connected Portals:** Citizen Portal, Officer Portal, and Administrator Portal.
- **Human-in-the-Loop AI:** Gemini AI (`gemini-3.1-flash-lite` with bilingual English/Telugu rule-based fallback) recommends complaint category, priority, and department; **Administrators** approve or override priority and assign officers.
- **Dual Resolution Verification:** Officer resolution submission enters **Citizen Feedback + Administrator Audit** before closure (`Closed`) or reopening (`Reopened`).
- **26 Andhra Pradesh Districts:** Interactive district map, department breakdown, SLA tracking, and before/after photo comparison.

---

## Quick Start

### 1. Backend (FastAPI)

```powershell
cd backend
copy .env.example .env
# Fill DATABASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_JWKS_URL, and optional GEMINI_API_KEY
python -m pip install -e ".[test]"
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Run backend tests:

```powershell
cd backend
python -m pytest -v
```

### 2. Frontend (React + Vite)

```powershell
cd frontend
copy .env.example .env
# Fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or use Interactive Demo Mode)
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

### 3. Postman API Regression Suite

```powershell
postman collection lint "postman/collections/AP Smart Civic 360 API" --fail-severity warning
postman environment lint "postman/environments" --fail-severity warning
```
