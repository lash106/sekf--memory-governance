# Known limitations: Memory store and storage baselines

Owner: Krishna. Sprint 4 freeze note (SPEC.md section 18). Modules:
`src/sekf/memory/`, `src/sekf/baselines/direct_storage`, `latest_write_wins`, `static_rag`.

## Memory store

| # | Limitation | Effect | Mitigation |
|---|---|---|---|
| M1 | Writes are authorized only through the policy decision path; baselines that call the store in commit mode still record their own rule ids. | Comparing council vs baseline requires the same `dry_run`/`commit` mode. | Experiment runner records mode per system. |
| M2 | Claims and audit rows are never deleted; revision marks `SUPERSEDED`. | Storage grows; readers must filter by status. | Intended (AGENTS.md / SPEC). |
| M3 | Relatedness for governance uses exact `subject_key` + `predicate_key`. | Key spelling drift looks like a new claim. | Extraction consistency outside the store. |
| M4 | Idempotency is by `decision_id`. | Replaying the same decision must not double-apply. | Covered by store tests; do not invent alternate keys. |

## Storage baselines

| # | Baseline | Limitation | Effect |
|---|---|---|---|
| B1 | `direct_storage` | Always `PROMOTE`s a parsed candidate. | Zero temporal / evidence governance; useful lower bound only. |
| B2 | `latest_write_wins` | Newer observation wins regardless of source quality. | Marks `REVISE` on duplicates and weak rumors alike. |
| B3 | `static_rag` | Lexical retrieval without writes; action always `KEEP_EPISODIC`. | Never updates memory; not a governance policy. |
| B4 | All three | Do not run Judge / Historian / Synthesizer. | Contradiction F1 and role metrics are n/a. |

## Fixtures and categories

Sprint 2 state-transition cases use extra categories `state_transition_*` registered in
`tests/unit/test_dataset_categories.py` (not SPEC 13.3 evidence categories). Test-split
mirrors live under `datasets/test/krishna/`. Do not retune category names after the first
frozen test scoring without an ADR.

## Related

- Error analysis: `docs/error-analysis/storage-state-transitions.md`
- ADR: `docs/decisions/0005-memory-store-schema.md`, `docs/decisions/0006-storage-baselines.md`
