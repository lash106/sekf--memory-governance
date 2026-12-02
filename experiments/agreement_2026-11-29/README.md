# Double-label agreement slice (Sprint 3–4 local wrap-up)

**Date.** 2026-11-29. **Mode.** Offline. No evaluation API changes.

**Inputs.** Fifteen cases copied from `datasets/test/{krishna,mahalakshmi,sai_chetan,shailen}/`
into:

- `datasets/agreement/annotator_a/` — primary owner labels (`pass_a_primary`)
- `datasets/agreement/annotator_b/` — Sai Chetan independent second pass against
  `datasets/ANNOTATION_GUIDE.md`

Identical candidate / evidence / initial_memory; gold fields compared with
`scripts/check_agreement.py` → `sekf.evaluation.agreement`.

## Results

```
compared 15 case(s)
field                   n   agree%   kappa
judge_label            15   100.0%    1.00
temporal_relation      15   100.0%    1.00
conflict_type          15   100.0%    1.00
final_action           15   100.0%    1.00
```

Raw transcript: `report.txt`. Min kappa threshold 0.60 — all fields clear.
Full test-split freeze still needs a second owner pass on the remaining cases before
treating `datasets/test/` as irrevocably frozen.
