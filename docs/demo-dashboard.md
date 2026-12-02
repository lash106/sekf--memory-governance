# Demo dashboard pack (Sprint 3–4)

## What’s included

- `frontend/` — Decide / Results / Coverage UI (Dev · Test · Live probe)
- `datasets/test/` — 60 held-out cases (dev 63 + test 60 = 123)
- `docs/error-analysis/` + `docs/limitations/` — Sprint 3 owner write-ups
- `experiments/live_test_groq_2026-11-30/` — **real** Groq live single_judge + council on test
- `experiments/offline_test_2026-11-29/` — offline FakeJudge reference
- `experiments/agreement_2026-11-29/` — 15-case double-label slice (κ = 1.0)

## Your key (required for live Decide)

Do **not** use anyone else’s key. Put yours only in local `.env`:

| Variable | Example |
|---|---|
| `SEKF_LLM_API_KEY` | *(your Groq or OpenRouter key)* |
| `SEKF_LLM_BASE_URL` | `https://api.groq.com/openai/v1` |
| `SEKF_LLM_MODEL` | `openai/gpt-oss-120b` |
| `SEKF_ALLOW_LIVE` | `1` |

Dashboard header has a **Your API key** column (browser tab only) with **Copy .env line**.

## Remaining Sprint gaps (honest)

- Full second-pass double-label on all 60 test cases (15 done).
- `v0.1.0` tag / Docker smoke — not in this pack (Shailen Wave 3).
- Expanded-1500 live probe earlier failed on free OpenRouter; re-run optional with your key + `SEKF_RPM=20`.
