# Offline fake experiment on datasets/test

Date: 2026-11-29. Provider: fake (FakeJudge + deterministic Historian/Synthesizer). Mode: dry_run. No network.

n_cases: 60

| System | macro_f1 | promotion_precision | promotion_recall | revision_accuracy |
|---|---|---|---|---|
| direct_storage | 0.0541 | 0.2333 | 1.0000 | 0.0000 |
| latest_write_wins | 0.1380 | 0.3871 | 0.8571 | 1.0000 |
| static_rag | 0.0509 | 0.0000 | 0.0000 | 0.0000 |
| generic_ensemble | 0.1587 | 0.2857 | 1.0000 | 0.0000 |
| policy-v1 | 0.5596 | 0.7368 | 1.0000 | 1.0000 |
| single_judge | n/a | n/a | n/a | n/a |

Note: FakeJudge never emits REFUTED; contradiction F1 is not a live quality signal.
scripts/run_experiment.py does not exist; used evaluation.runner.load_dev_cases(Path("datasets/test")) + run_dev_cases.
