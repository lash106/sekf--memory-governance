# Known limitations: Policy, API, and experiment runner

Owner: Shailen. Sprint 4 freeze note (SPEC.md section 18). Applies to policy-v1 / API wiring
at the Sprint 3–4 local wrap-up; tag `v0.1.0` is intentionally not cut in this pass.

## Policy engine (`src/sekf/policy/engine.py`)

| # | Limitation | Effect | Mitigation |
|---|---|---|---|
| P1 | Thresholds are frozen constants on `Thresholds` (support/refute 0.80, historian confidence 0.70, source reliability 0.60, synthesizer veto 0.80). | Scores near cut-offs flip with small confidence changes. | Tune only on `dev`; never on frozen `test`. |
| P2 | Policy never calls an LLM; it trusts role outputs already validated. | A wrong Judge/Historian label flows into the final action. | Role error analysis + Synthesizer veto for some provenance conflicts. |
| P3 | Synthesizer may only make outcomes more conservative. | Cannot recover from an over-cautious `QUARANTINE` / `REJECT`. | Intended (SPEC.md 10.2). |
| P4 | Optional policy-v2 changes thresholds by risk tier and channel prior (ADR 0007). | Mixing v1 and v2 numbers without recording `policy` in the run config confuses comparisons. | Record policy id in every experiment summary. |

## API (`src/sekf/api/`)

| # | Limitation | Effect |
|---|---|---|
| A1 | Provider/Historian/Synthesizer selection is environment-driven (`SEKF_PROVIDER`, `SEKF_*`). Missing live keys raise typed provider errors; there is no silent model fallback. | Live demos fail closed (`ProviderUnavailable`) rather than silently using fake. |
| A2 | Memory mutations require the policy decision path; dry_run / commit modes must be explicit. | Accidental writes are avoided in pilots when `dry_run` is set. |
| A3 | Local Windows setups often lack `make`; uvicorn must be started via `.venv\Scripts\`. | Documented in `docs/REPRODUCE.md`; not an API defect. |

## Experiment runner

| # | Limitation | Effect |
|---|---|---|
| R1 | `scripts/run_offline_experiment.py` loads the **dev** split via `load_dev_cases()`; it does not automatically score `datasets/test/`. | Test-split offline scoring needs an explicit loader or a pilot script pointed at test paths. |
| R2 | Offline FakeJudge never emits `REFUTED`, so contradiction F1 stays 0. | Do not treat offline contradiction F1 as a system quality signal. |
| R3 | Live free-tier OpenRouter models frequently return HTTP 429 / empty completions → `ProviderUnavailable`, escalating the council path. | Stop unpromising probes; wait for a chosen model (see `experiments/probe_expanded_100/`). |
| R4 | Cost fields are 0 unless model-specific cost overrides are set for non-default models. | Report overrides with every live run. |

## Related docs

- Error analysis: `docs/error-analysis/policy-veto-cost.md`
- Historian / Synthesizer limitations: `docs/limitations/historian-synthesizer.md`
- Sai Chetan module freeze: `docs/sai_chetan/part1-module-freeze.md`
