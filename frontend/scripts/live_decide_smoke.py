"""One dry_run decide against local API; prints action/judge/errors only (no secrets)."""

from __future__ import annotations

import json
import uuid
import urllib.request

body = {
    "candidate": {
        "claim_id": str(uuid.uuid4()),
        "claim_text": "The laboratory closes at 18:00 on Fridays.",
        "subject_key": "laboratory",
        "predicate_key": "closing_time_friday",
        "object_text": "18:00",
        "source_id": "official-schedule",
        "observed_at": "2026-10-01T20:00:00Z",
        "extractor_confidence": 0.9,
    },
    "evidence": [
        {
            "evidence_id": str(uuid.uuid4()),
            "content": "Friday lab hours are newly posted as 18:00.",
            "source_id": "official-schedule",
            "source_type": "official_document",
            "retrieved_at": "2026-10-01T20:00:00Z",
            "reliability": 0.95,
        }
    ],
    "mode": "dry_run",
    "run_config": {"temperature": 0, "seed": 0, "timeout_s": 60},
}

req = urllib.request.Request(
    "http://127.0.0.1:8000/v1/decide",
    data=json.dumps(body).encode(),
    headers={"Content-Type": "application/json"},
    method="POST",
)
with urllib.request.urlopen(req, timeout=90) as resp:
    d = json.loads(resp.read().decode())

j = d.get("judge") or {}
print("final=", d["decision"]["final_action"])
print("rules=", d["decision"]["rule_ids_fired"])
print("judge_label=", j.get("label"))
print("judge_provider=", j.get("provider"))
print("judge_model=", j.get("model"))
print("role_errors=", d.get("role_errors"))
print("cost=", d["decision"].get("cost"))
