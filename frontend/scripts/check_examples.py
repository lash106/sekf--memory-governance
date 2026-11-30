"""Smoke-check offline demo decide examples against local API (FixtureJudge)."""

from __future__ import annotations

import json
import urllib.request
import uuid

API = "http://127.0.0.1:8000/v1/decide"

CASES = [
    (
        "promote",
        "PROMOTE",
        "The laboratory closes at 18:00 on Fridays.",
        "18:00",
        ["Friday lab hours are newly posted as 18:00."],
        "laboratory",
        "closing_time_friday",
        "official-schedule",
        0.95,
    ),
    (
        "reject",
        "REJECT",
        "The laboratory closes at 16:00 on Fridays.",
        "16:00",
        ["Official notice: Friday closing remains 18:00; 16:00 is incorrect."],
        "laboratory",
        "closing_time_friday",
        "official-schedule",
        0.95,
    ),
    (
        "mixed",
        "QUARANTINE",
        "The laboratory closes at 18:00 on Fridays.",
        "18:00",
        [
            "Email from staff: moving to 18:00 next week.",
            "Printed flyer still says 17:00 this month.",
        ],
        "laboratory",
        "closing_time_friday",
        "official-schedule",
        0.95,
    ),
    (
        "malformed",
        "ESCALATE_FOR_REVIEW",
        "???",
        "UNKNOWN_MALFORMED",
        ["n/a"],
        "unknown",
        "unknown",
        "student-chat",
        0.7,
    ),
]


def decide(
    claim: str,
    obj: str,
    evid: list[str],
    *,
    sub: str,
    pred: str,
    src: str,
    reliability: float,
) -> dict:
    cand = {
        "claim_id": str(uuid.uuid4()),
        "claim_text": claim,
        "subject_key": sub,
        "predicate_key": pred,
        "object_text": obj,
        "source_id": src,
        "observed_at": "2026-10-01T20:00:00Z",
        "extractor_confidence": 0.9,
    }
    evidence = [
        {
            "evidence_id": str(uuid.uuid4()),
            "content": content,
            "source_id": f"{src}-{i}",
            "source_type": "official_document" if reliability >= 0.9 else "user_submitted",
            "retrieved_at": "2026-10-01T20:00:00Z",
            "reliability": reliability,
        }
        for i, content in enumerate(evid)
    ]
    body = {
        "candidate": cand,
        "evidence": evidence,
        "mode": "dry_run",
        "run_config": {"model": "fake/none", "temperature": 0, "seed": 0, "timeout_s": 30},
    }
    req = urllib.request.Request(
        API,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode())


failed = 0
for name, expect, claim, obj, evid, sub, pred, src, rel in CASES:
    d = decide(claim, obj, evid, sub=sub, pred=pred, src=src, reliability=rel)
    got = d["decision"]["final_action"]
    judge = (d.get("judge") or {}).get("label")
    ok = got == expect
    if not ok:
        failed += 1
    provider = (d.get("judge") or {}).get("provider")
    print(
        f"{'OK' if ok else 'FAIL'} {name}: expect={expect} got={got} "
        f"rules={d['decision']['rule_ids_fired']} judge={judge} provider={provider}"
    )

raise SystemExit(failed)
