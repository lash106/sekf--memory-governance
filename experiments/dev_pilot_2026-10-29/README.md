# Live development pilot, 2026-12-01

Git commit recorded at run time: `583cba5f282893020582a31dbb97e8a63e619732`.
Split: `dev`. Cases loaded: 63. Mode: `dry_run`. Temperature: 0. Seed: 0.
Env files loaded: .env.example, .env, huggingface.env.
Live API used: yes.
Model: `openai/gpt-oss-120b`.
Provider: `openai`.
Macro-F1 averages F1 over the seven final actions that appear in the gold labels or the predictions. Promotion precision and recall use PROMOTE. Revision accuracy is the fraction of gold REVISE cases that returned REVISE. Contradiction F1 uses Judge label REFUTED as the positive class and is reported only when the system returns a Judge label.
These numbers are a development pilot. They are not a held-out test result, and prompts were not changed to improve them.

| System | n | Final-action macro-F1 | Promotion precision | Promotion recall | Revision accuracy | Contradiction F1 | Median latency (ms) | LLM calls | Tokens | Cost (USD) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| direct_storage | 63 | 0.0489 | 0.2063 | 1.0000 | 0.0000 | n/a | 0 | 0 | 0 | 0.0000 |
| latest_write_wins | 63 | 0.1300 | 0.3636 | 0.6154 | 1.0000 | n/a | 0 | 0 | 0 | 0.0000 |
| static_rag | 63 | 0.0425 | n/a | 0.0000 | 0.0000 | n/a | 0 | 0 | 0 | 0.0000 |
| single_judge | 63 | 0.7840 | 0.8571 | 0.9231 | 1.0000 | n/a | 909 | 63 | 72110 | 0.0000 |
| generic_ensemble | 63 | 0.1286 | 0.2619 | 0.8462 | 0.0000 | 0.0000 | 1 | 0 | 0 | 0.0000 |
| proposed_council | 63 | 0.8684 | 0.9286 | 1.0000 | 0.8333 | 0.7500 | 816 | 63 | 60305 | 0.0000 |

## What each row means

- direct_storage: Krishna `DirectStorageBaseline` (dry_run). Every parsed candidate is PROMOTE.
- latest_write_wins: Krishna `LatestWriteWinsBaseline` (dry_run). REVISE when the candidate is newer than the current ACTIVE claim; KEEP_EPISODIC when not newer; otherwise PROMOTE.
- static_rag: Krishna `StaticRagBaseline` (dry_run). Retrieves by lexical overlap but never writes; action is KEEP_EPISODIC.
- single_judge: live Mem0-style baseline through the OpenAI-compatible provider.
- generic_ensemble: three FakeJudge votes. No network. A live three-call panel was not run, to keep the live budget on the council and single_judge.
- proposed_council: DeterministicHistorian, LLMJudge, DeterministicSynthesizer, policy-v1, dry_run.
