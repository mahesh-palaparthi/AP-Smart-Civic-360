# Deploying AP Smart Civic 360 (Render + Vercel)

Follow these steps to publish a public URL you can share with friends and hackathon judges.

---

## 1. Deploy Backend (`backend/`) on Render
1. Sign in at **https://render.com** with your GitHub account.
2. Click **New + → Blueprint** (or **Web Service**) and select **`mahesh-palaparthi/AP-Smart-Civic-360`**.
3. If creating manually as a **Web Service**:
   - **Root Directory:** `backend`
   - **Build Command:** `pip install -e .`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/health`
4. Set these **Environment Variables** in Render:
   - `APP_ENV`: `production`
   - `DATABASE_URL`: `postgresql+asyncpg://postgres.yueooqpmhbfsvhtyuvbq:<DB_PASSWORD>@aws-1-ap-south-1.pooler.supabase.com:5432/postgres`
   - `SUPABASE_URL`: `https://yueooqpmhbfsvhtyuvbq.supabase.co`
   - `SUPABASE_ANON_KEY`: your Supabase `anon` / publishable key
   - `SUPABASE_SERVICE_ROLE_KEY`: from **Supabase Dashboard → Project Settings → API Keys** (`service_role` / secret key) so uploaded photos persist in the private `complaint-attachments` bucket
   - `SUPABASE_STORAGE_BUCKET`: `complaint-attachments`
   - `SUPABASE_JWKS_URL`: `https://yueooqpmhbfsvhtyuvbq.supabase.co/auth/v1/.well-known/jwks.json`
   - `GEMINI_API_KEY`: your Google AI Studio key
   - `GEMINI_MODEL`: `gemini-3.1-flash-lite`
   - `CORS_ORIGINS`: initially `http://localhost:5173` — update to your Vercel URL once Step 2 finishes (e.g. `https://ap-smart-civic-360.vercel.app`)
5. Deploy and verify `https://<your-render-service>.onrender.com/health` returns `{"status":"ok"}`.

---

## 2. Deploy Frontend (`frontend/`) on Vercel
1. Sign in at **https://vercel.com** with GitHub → **Add New → Project** → import **`mahesh-palaparthi/AP-Smart-Civic-360`**.
2. Set **Root Directory** to **`frontend`** (Framework Preset: `Vite`, Build Command: `npm run build`, Output Directory: `dist`).
3. Add **Environment Variables**:
   - `VITE_API_URL`: `https://<your-render-service>.onrender.com` *(no trailing slash)*
   - `VITE_SUPABASE_URL`: `https://yueooqpmhbfsvhtyuvbq.supabase.co`
   - `VITE_SUPABASE_ANON_KEY`: your Supabase `anon` key
4. Deploy! Copy your public Vercel URL (e.g., `https://ap-smart-civic-360.vercel.app`).

---

## 3. Final Cross-Origin & Auth Link (1 minute)
1. In **Render → Environment**, set `CORS_ORIGINS` to your exact Vercel URL (`https://ap-smart-civic-360.vercel.app`) and save/redeploy.
2. In **Supabase Dashboard → Authentication → URL Configuration**, add your Vercel URL to **Site URL** and **Redirect URLs**.
3. Open your Vercel URL and share it with your friends!
