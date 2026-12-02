# Live Groq probe (dashboard Live probe tab)

Replaces the earlier OpenRouter free-model early-stop probe (`NOT PROMISING`).

| Field | Value |
|---|---|
| Source | `experiments/live_test_groq_2026-11-30` |
| Split | `datasets/test` (60 cases) |
| Model | `openai/gpt-oss-120b` via Groq |
| single_judge macro-F1 | 0.8388 |
| proposed_council macro-F1 | 0.939 |
| Promising | yes |

Artifacts: `summary.json`, `per_case.jsonl` (also published as
`frontend/public/data/live_*.json*`).
