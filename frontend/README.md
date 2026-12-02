# SEKF demo dashboard

Vite + React console for Decide / Pilot Results / Coverage.

## Tester API key (do not commit)

1. Copy `../.env.example` → `../.env` (git-ignored).
2. Set **your own** key — never commit `.env`:

```env
SEKF_PROVIDER=openai
SEKF_LLM_BASE_URL=https://api.groq.com/openai/v1
SEKF_LLM_MODEL=openai/gpt-oss-120b
SEKF_LLM_API_KEY=
SEKF_ALLOW_LIVE=1
```

3. Or paste into the dashboard **Your API key** field and click **Copy .env line**, then paste into local `.env` and restart the API.
4. The browser field is `sessionStorage` only (this tab). It is **not** written into the repo or the zip.

## Run locally

```bash
# API (repo root, venv)
.venv\Scripts\uvicorn.exe sekf.api.app:create_app --factory --host 127.0.0.1 --port 8000

# Dashboard
cd frontend
npm install
npx vite --host 127.0.0.1 --port 5173
```

Open http://127.0.0.1:5173 — toggle **Dev / Test / Live probe**. Test tab includes the live Groq `datasets/test` pilot (no keys in JSON).

## Publish pilot JSON into `public/data`

```bash
.venv\Scripts\python.exe scripts\publish_dashboard_data.py
```
