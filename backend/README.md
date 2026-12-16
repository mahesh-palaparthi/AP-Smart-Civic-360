# Smart Civic 360 Backend

FastAPI backend foundation for AP Smart Civic 360.

## Setup

1. Copy `.env.example` to `.env`.
2. Set the Supabase Postgres connection string and JWT verification settings.
3. Install dependencies:
   ```powershell
   python -m pip install -e ".[test]"
   ```
4. Apply migrations:
   ```powershell
   python -m alembic upgrade head
   ```
5. Start the API:
   ```powershell
   python -m uvicorn app.main:app --reload
   ```

The API persists complaints to Supabase Postgres. JWT verification uses
`SUPABASE_JWT_SECRET` for legacy HS256 tokens or `SUPABASE_JWKS_URL` for
Supabase's asymmetric JWKS tokens.
