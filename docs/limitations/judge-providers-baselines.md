# Known limitations: Judge, providers, and Sai Chetan baselines (pointer)

Owner: Sai Chetan. Sprint 4 freeze cross-link (SPEC.md section 18).

Full freeze text, prompt hashes, and owned-module limitations live in:

- [`docs/sai_chetan/part1-module-freeze.md`](../sai_chetan/part1-module-freeze.md) — frozen
  Judge / single_judge prompts, FakeJudge behavior, rate-limit / cost caveats, Sprint 5 check.
- [`docs/sai_chetan/part1-remaining-dependencies.md`](../sai_chetan/part1-remaining-dependencies.md)
  — cross-module dependencies still owned elsewhere (policy thresholds, memory commit, runner).
- [`docs/sai_chetan/judge-evidence-error-analysis.md`](../sai_chetan/judge-evidence-error-analysis.md)
  — evidence / Judge label error notes on `dev`.

**Test cases.** Judge/evidence-focused held-out cases: `datasets/test/sai_chetan/`.

**Live LLM.** Free-tier OpenRouter probes in November 2026 stopped **NOT PROMISING**
(`experiments/probe_expanded_100/VERDICT.txt`). Do not retry until the user picks a model.
Offline tests stay on `FakeProvider` / `FakeJudge`.
