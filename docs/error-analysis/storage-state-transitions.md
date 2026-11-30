# Error analysis: storage and state transitions

Owner: Krishna. Sprint 3 task (SPEC.md section 18). Reviewer context: storage baselines and
SQL claim-store transitions.

**Scope.** Labeled cases under `datasets/dev/krishna/` plus the Sprint 3–4 `datasets/test/krishna/`
state-transition set. Focus is **memory delta correctness** for final actions
`PROMOTE`, `REVISE`, `QUARANTINE`, `REJECT`, `ATTACH_EVIDENCE`, `KEEP_EPISODIC`,
`ESCALATE_FOR_REVIEW` — not Judge evidence quality. Offline only.

**Reproduce.**

```bash
.venv/Scripts/python.exe scripts/run_state_transition_eval.py
# Category allowlist:
.venv/Scripts/python.exe -m pytest tests/unit/test_dataset_categories.py -q
```

## 1. Summary

| Action exercised | Dev cases (approx.) | Test cases added (Sprint 3–4 wrap-up) | Storage check |
|---|---|---|---|
| `PROMOTE` | promote-after-quarantined / rejected, supported-new | `state-transition-promote-01`, `…-after-rejected-01` | New ACTIVE v1; prior QUARANTINED/REJECTED untouched |
| `REVISE` | revise-chain, reliable-newer | `state-transition-revise-01`, `…-revise-chain-01` | Old ACTIVE → SUPERSEDED; candidate ACTIVE |
| `QUARANTINE` | weak-source, source-conflict | `state-transition-quarantine-01`, `…-source-conflict-01` | Candidate QUARANTINED; ACTIVE unchanged |
| `REJECT` | reject-active-intact | `state-transition-reject-01` | Candidate REJECTED; ACTIVE intact |
| `ATTACH_EVIDENCE` | duplicate-exact / paraphrase | `state-transition-attach-01` | Evidence ids attached; no supersede |
| `KEEP_EPISODIC` | empty-memory episodic / hedged | `state-transition-keep-episodic-01` | No governed write |
| `ESCALATE_FOR_REVIEW` | invalid-input | `state-transition-escalate-01` | No governed write |

Baseline comparison on the offline pilot (`experiments/dev_pilot_2026-10-29/`):

| Baseline | Behavior | Macro-F1 (63 dev) |
|---|---|---|
| `direct_storage` | Always `PROMOTE` | 0.0489 |
| `latest_write_wins` | Newer → `REVISE`, else `PROMOTE` / `KEEP_EPISODIC` | 0.1300 |
| `static_rag` | Retrieve only; always `KEEP_EPISODIC` | 0.0425 |
| proposed_council | Full policy path | 0.4698 |

Baselines are useful foils: they show why a newer claim must not automatically win, and why
retrieval-without-write is not governance.

## 2. Error / confusion patterns

| Group | Pattern | Effect on storage | Status |
|---|---|---|---|
| A | Gold `KEEP_EPISODIC` / `ESCALATE` vs baseline `PROMOTE` | Direct storage writes what should stay out of long-term memory | Expected baseline failure; council should abstain |
| B | Gold `ATTACH_EVIDENCE` vs LWW `REVISE` | LWW supersedes an unchanged value | Covered by duplicate / attach cases |
| C | `QUARANTINED` / `REJECTED` priors for same key | Must not count as ACTIVE related claims for PROMOTE | Explicit promote-after-* cases |
| D | Revision chains (SUPERSEDED → ACTIVE v2 → new REVISE) | Only current ACTIVE supersedes; history retained | `revise-chain` cases |

SPEC.md section 12: these are mostly **baseline / policy comparison** differences, not store
corruption. The store never deletes claims; revision marks `SUPERSEDED`.

## 3. Remote branch audit (fetch only)

`origin/krishna/sprint-2-storage-baselines` was compared to `main` during the local wrap-up.
Additive `datasets/dev/krishna/*.json` state-transition fixtures and category registration are
already on `main`. No remote branch was deleted. No memory/baseline interface files were
cherry-picked in this pass (interfaces are frozen for other owners).

## 4. Follow-ups

| # | Task | Owner | Sprint |
|---|---|---|---|
| 1 | Keep `state_transition_*` categories in the allowlist | Shared / Krishna | Done |
| 2 | Score test-split state transitions after double-label freeze | Krishna + Shailen | 4 |
| 3 | Document storage baseline limitations | Krishna | `docs/limitations/memory-storage-baselines.md` |
