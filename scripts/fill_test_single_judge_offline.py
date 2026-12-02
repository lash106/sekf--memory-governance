"""Fill Single-judge heatmap column offline via FakeProvider (no network).

Uses FakeJudge label → action mapping so the column is populated for the
dashboard. Summary records model=fake/deterministic and live=false for that
system's provenance. Does not pretend to be a live LLM run.
"""

from __future__ import annotations

import asyncio
import json
import sys
import time
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
EXPERIMENTS = ROOT / "experiments"
PUBLIC = ROOT / "frontend" / "public" / "data"
ASIDE = ROOT / "_local_aside" / "2026-11-29" / "dashboard"
TEST_DIR = ROOT / "datasets" / "test"

sys.path.insert(0, str(EXPERIMENTS))

from run_dev_pilot import (  # type: ignore[import-not-found]  # noqa: E402
    fake_run_config,
    git_sha,
    request_for,
    summarize,
)

from sekf.baselines.single_judge.baseline import SingleJudgeBaseline  # noqa: E402
from sekf.contracts import FinalAction, JudgeLabel, JudgeRequest  # noqa: E402
from sekf.judge.fake import FakeJudge  # noqa: E402
from sekf.memory.in_memory import InMemoryRepository  # noqa: E402
from sekf.providers import FakeProvider  # noqa: E402

LABEL_TO_ACTION = {
    JudgeLabel.SUPPORTED: FinalAction.PROMOTE,
    JudgeLabel.REFUTED: FinalAction.REJECT,
    JudgeLabel.INSUFFICIENT_EVIDENCE: FinalAction.KEEP_EPISODIC,
    JudgeLabel.MIXED_EVIDENCE: FinalAction.QUARANTINE,
    JudgeLabel.INVALID_INPUT: FinalAction.ESCALATE_FOR_REVIEW,
}


def load_json_cases(root: Path) -> list[dict[str, Any]]:
    cases: list[dict[str, Any]] = []
    for path in sorted(root.rglob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if "gold" not in data or "candidate" not in data:
            continue
        data["_path"] = str(path.relative_to(ROOT)).replace("\\", "/")
        cases.append(data)
    return cases


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    return [
        json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()
    ]


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row) + "\n")


async def run_one(case: dict[str, Any]) -> dict[str, Any]:
    cfg = fake_run_config()
    req, memory = request_for(case, cfg)
    judge = FakeJudge()
    assessment = await judge.evaluate(
        JudgeRequest(candidate=req.candidate, evidence=req.evidence, run_config=cfg)
    )
    action = LABEL_TO_ACTION.get(assessment.label, FinalAction.ESCALATE_FOR_REVIEW)

    # Prefer REVISE over PROMOTE when FakeJudge supports and an ACTIVE claim exists.
    if action is FinalAction.PROMOTE and any(
        getattr(c, "status", None) is not None and str(c.status.value) == "ACTIVE" for c in memory
    ):
        action = FinalAction.REVISE

    payload = {
        "recommended_action": action.value,
        "confidence": float(assessment.confidence),
        "rationale": f"offline FakeJudge→single_judge map ({assessment.label.value})",
    }
    provider = FakeProvider(lambda _m, _r: payload, model_name="fake/deterministic")
    baseline = SingleJudgeBaseline(provider, InMemoryRepository(memory))
    started = time.perf_counter()
    response = await baseline.decide(req)
    wall = int((time.perf_counter() - started) * 1000)
    cost = response.decision.cost
    return {
        "system": "single_judge",
        "case_id": case["case_id"],
        "category": case.get("category", "unknown"),
        "gold_action": case["gold"]["final_action"],
        "gold_judge": case["gold"].get("judge_label"),
        "final_action": response.decision.final_action.value,
        "judge_label": None,
        "wall_ms": wall,
        "llm_calls": cost.llm_calls,
        "input_tokens": cost.input_tokens,
        "output_tokens": cost.output_tokens,
        "estimated_cost_usd": cost.estimated_cost_usd,
        "rule_ids": list(response.decision.rule_ids_fired),
        "error": response.role_errors[0].error_type if response.role_errors else None,
    }


async def main() -> None:
    cases = load_json_cases(TEST_DIR)
    existing = load_jsonl(PUBLIC / "test_per_case.jsonl")
    if not existing:
        raise SystemExit("run scripts/publish_dashboard_data.py first")

    kept = [r for r in existing if r.get("system") != "single_judge"]
    print(f"filling single_judge for {len(cases)} test cases (offline FakeProvider)…", flush=True)
    sj_rows = [await run_one(case) for case in cases]
    merged = kept + sj_rows

    by_system: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in merged:
        by_system[str(row["system"])].append(row)

    summary = json.loads((PUBLIC / "test_summary.json").read_text(encoding="utf-8"))
    summary["generated_at"] = datetime.now(UTC).isoformat()
    summary["git_sha"] = git_sha()
    summary["single_judge_fill"] = "offline_fakeprovider_via_fakejudge_map"
    summary["systems"] = dict(summary.get("systems") or {})
    for name, rows in by_system.items():
        summary["systems"][name] = summarize(rows)

    for dest in (PUBLIC, ASIDE):
        write_json(dest / "test_summary.json", summary)
        write_jsonl(dest / "test_per_case.jsonl", merged)
        write_json(dest / "summary.json", summary)
        write_jsonl(dest / "per_case.jsonl", merged)

    block = summary["systems"]["single_judge"]
    print(
        json.dumps(
            {
                "single_judge_n": block["n"],
                "macro_f1": block["final_action_macro_f1"],
                "predicted_actions": block["predicted_actions"],
                "errors": block["errors"],
            },
            indent=2,
        ),
        flush=True,
    )


if __name__ == "__main__":
    asyncio.run(main())
