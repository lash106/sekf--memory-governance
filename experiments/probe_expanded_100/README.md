# Timed expanded-dataset probe (100-case budget)

**VERDICT: NOT PROMISING** — stopped early; awaiting user model choice. Do not retry live
OpenRouter until the user picks a model.

| Field | Value |
|---|---|
| Dataset | `C:\Users\saich\Downloads\sekf_expanded_dataset_1500.jsonl` (first 100 requested) |
| Model | `google/gemma-4-31b-it:free` via OpenRouter |
| Budget | 1200s |
| Completed | n=20 before early stop |
| Council macro-F1 | 0.0373 |
| Council error_rate | 1.0 (`ProviderUnavailable` → escalate) |
| stop_reason | `unpromising:error_rate=1.0 > 0.35` |
| elapsed_s | 109.3 |

Artifacts: `summary.json`, `per_case.jsonl`, `VERDICT.txt`.
