# Error analysis: policy edges, synthesizer veto, and cost/latency

Owner: Shailen. Sprint 3–4 wrap-up (SPEC.md section 18). Companion to
`docs/error-analysis/historian-provenance-time-conflict.md`.

**Scope.** Offline development pilot `experiments/dev_pilot_2026-10-29/` (63 labeled `dev`
cases, fake provider, dry_run) plus frozen policy-v1 thresholds in
`src/sekf/contracts/models.py` (`Thresholds`). These are `dev` numbers for tuning discussion,
not held-out `test` results. Live OpenRouter probes in late November 2026 hit
`ProviderUnavailable` and are out of scope for this note.

**Reproduce.**

```bash
# Offline pilot (fake roles; no network)
.venv/Scripts/python.exe experiments/run_dev_pilot.py
# Or summary already checked in:
# experiments/dev_pilot_2026-10-29/summary.json
```

## 1. Summary (dev pilot, 29 Oct 2026)

| System | n | Final-action macro-F1 | Median latency (ms) | LLM calls | Cost (USD) |
|---|---|---|---|---|---|
| direct_storage | 63 | 0.0489 | 0 | 0 | 0.0000 |
| latest_write_wins | 63 | 0.1300 | 0 | 0 | 0.0000 |
| static_rag | 63 | 0.0425 | 0 | 0 | 0.0000 |
| generic_ensemble | 63 | 0.1286 | 0 | 0 | 0.0000 |
| proposed_council | 63 | 0.4698 | 0 | 0 | 0.0000 |

Council predicted actions (offline fake Judge): ATTACH_EVIDENCE 3, KEEP_EPISODIC 21,
PROMOTE 15, QUARANTINE 9, REVISE 15. Promotion precision/recall for the council were 0.733 /
0.846; revision accuracy 0.917. Contradiction F1 (Judge `REFUTED`) was 0.0 because
`FakeJudge` never emits `REFUTED` — that is a stand-in limitation, not a policy miss.

## 2. Policy edge cases (role → action)

Policy is deterministic (`src/sekf/policy/engine.py`). Edge patterns that matter on `dev`:

| Pattern | Typical gold action | Policy / council risk |
|---|---|---|
| Supported + empty memory + strong provenance | `PROMOTE` | Baselines over-promote; council usually correct offline |
| Supported + weak provenance (reliability &lt; 0.60) | `QUARANTINE` | Synthesizer S4 veto / low provenance path; see historian ablation note |
| Supported + `SOURCE_CONFLICT` | `QUARANTINE` | Rule-based Historian may emit `TEMPORAL_UPDATE` instead (H1) and push toward `REVISE` until Judge `MIXED_EVIDENCE` or LLM Historian corrects |
| `REFUTED` above refute threshold | `REJECT` | Offline FakeJudge under-reports; live Judge required for contradiction F1 |
| `INVALID_INPUT` / low Historian confidence | `ESCALATE_FOR_REVIEW` | Safe escalation; costs human review |
| Duplicate / paraphrase same period | `ATTACH_EVIDENCE` | LWW baseline wrongly `REVISE`s; direct_storage always `PROMOTE`s |

Frozen v1 thresholds (do not tune on `test`):

| Field | Default |
|---|---|
| `support_threshold` | 0.80 |
| `refute_threshold` | 0.80 |
| `historian_confidence_threshold` | 0.70 |
| `source_reliability_threshold` | 0.60 |
| `synthesizer_veto_threshold` | 0.80 |

Optional policy-v2 (ADR 0007 / customer brief) keeps the same R1–R11 skeleton with risk-tiered
thresholds and channel priors; v1 remains the pilot baseline above.

## 3. Synthesizer veto

The Synthesizer is advisory only (SPEC.md section 10.2): it may make outcomes more
conservative (typically veto toward `QUARANTINE`), never less. Policy applies the veto when
synthesizer confidence ≥ `synthesizer_veto_threshold` (0.80). Limitation S3 in
`docs/limitations/historian-synthesizer.md`: S4 vetoes memory changes when provenance is LOW
or UNKNOWN — the "without provenance fields" ablation therefore vetoes every change when
hidden reliability is set to 0.5.

On the offline pilot, several gold `QUARANTINE` cases are exactly this veto / weak-source
path (`supported_by_weak_source`, unreliable-newer asserted chat). They are not policy bugs.

## 4. Cost and latency

Offline fake run: median council latency recorded as 0 ms, 0 LLM tokens, $0.00 — expected for
`FakeProvider` / deterministic Historian+Synthesizer. Live cost/latency must be reported per
SPEC.md section 12.3 (model, prompt version, temperature, seed, tokens, latency, cost) once a
usable provider is chosen. A November 2026 timed probe on free OpenRouter models stopped as
**NOT PROMISING** with council `error_rate=1.0` (`ProviderUnavailable`); see
`experiments/probe_expanded_100/VERDICT.txt`. Do not treat that probe as a cost baseline.

## 5. Follow-ups

| # | Task | Owner | Status |
|---|---|---|---|
| 1 | Keep thresholds frozen for first `test` scoring | Shailen | Frozen at defaults above |
| 2 | Document API / runner assumptions | Shailen | `docs/limitations/policy-api-runner.md` |
| 3 | Re-run live cost/latency after a stable paid/free model is selected | Sai Chetan / Shailen | Blocked on user model choice |
| 4 | Score final actions with provenance ablation once runner is green live | Mahalakshmi + Shailen | Pending usable live provider |
