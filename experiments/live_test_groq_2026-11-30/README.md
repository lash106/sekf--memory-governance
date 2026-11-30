# Live Groq test-split run (2026-11-30)

Real OpenAI-compatible calls against Groq cloud. No FakeJudge / FakeProvider for
`single_judge` or `proposed_council`. Storage baselines remain deterministic offline.

| Field | Value |
|---|---|
| Split | `datasets/test` (60 cases) |
| Provider base | `https://api.groq.com/openai/v1` |
| Model | `openai/gpt-oss-120b` |
| Historian / Synthesizer | Deterministic (no LLM) |
| Pace | ~20 RPM effective (6s/case, 2 expected calls/case) |
| Mode | `dry_run` |

## Headline metrics

| System | n | Final-action macro-F1 | Errors |
|---|---:|---:|---:|
| single_judge (live) | 60 | 0.8388 | 0 |
| proposed_council (live Judge) | 60 | 0.939 | 0 |

Artifacts: `summary.json` / `per_case.jsonl` (also copied to
`frontend/public/data/test_*` and `_local_aside/2026-11-29/dashboard/`).

Keys are not stored in these files. Local `.env` holds `SEKF_LLM_API_KEY`.
