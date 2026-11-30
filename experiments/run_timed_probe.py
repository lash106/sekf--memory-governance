"""Timed live probe: first N cases, fixed wall-clock budget, early stop if weak.

Optimized for speed vs run_dev_pilot.py:
- Council uses LLM Judge only (no single_judge in the probe)
- Storage baselines stay offline (instant)
- Fewer retries / shorter sleeps
- Stops when budget expires or metrics look unpromising

Usage:
  $env:SEKF_ALLOW_LIVE=1
  .venv\\Scripts\\python.exe experiments\\run_timed_probe.py \\
    --dataset C:\\Users\\saich\\Downloads\\sekf_expanded_dataset_1500.jsonl \\
    --limit 100 --budget-s 1200
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import statistics
import time
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from live_retry import with_retries
from run_dev_pilot import (
    ACTIONS,
    ROOT,
    _f1,
    fake_run_config,
    git_sha,
    live_configured,
    live_run_config,
    load_env,
    macro_f1,
    require_live_permission,
    run_council,
    run_storage,
)
from sekf.baselines import DirectStorageBaseline, LatestWriteWinsBaseline, StaticRagBaseline
from sekf.contracts import (
    CandidateClaim,
    DecideMode,
    DecideRequest,
    EvidenceRecord,
    ExistingClaim,
    FinalAction,
    RunConfig,
)
from sekf.judge.llm.judge import LLMJudge
from sekf.providers.openai_compatible import OpenAICompatibleProvider

# Early-stop thresholds (after MIN_CASES completed council rows).
MIN_CASES = 20
MAX_ERROR_RATE = 0.35
MIN_MACRO_F1 = 0.15


def load_jsonl_cases(path: Path, limit: int) -> list[dict[str, Any]]:
    cases: list[dict[str, Any]] = []
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            data = json.loads(line)
            if "gold" not in data or "candidate" not in data:
                continue
            data["_path"] = str(path)
            cases.append(data)
            if len(cases) >= limit:
                break
    return cases


def request_for(case: dict[str, Any], run: RunConfig) -> tuple[DecideRequest, list[ExistingClaim]]:
    memory = [ExistingClaim.model_validate(item) for item in case.get("initial_memory") or []]
    request = DecideRequest(
        candidate=CandidateClaim.model_validate(case["candidate"]),
        evidence=[EvidenceRecord.model_validate(item) for item in case.get("evidence") or []],
        mode=DecideMode.DRY_RUN,
        run_config=run,
    )
    return request, memory


def summarize_partial(rows: list[dict[str, Any]]) -> dict[str, Any]:
    if not rows:
        return {
            "n": 0,
            "final_action_macro_f1": 0.0,
            "error_rate": 1.0,
            "errors": 0,
            "predicted_actions": {},
            "median_latency_ms": 0,
            "llm_calls": 0,
        }
    gold = [r["gold_action"] for r in rows]
    pred = [r["final_action"] for r in rows]
    errors = sum(1 for r in rows if r.get("error"))
    walls = [r["wall_ms"] for r in rows]
    return {
        "n": len(rows),
        "final_action_macro_f1": round(macro_f1(gold, pred), 4),
        "error_rate": round(errors / len(rows), 4),
        "errors": errors,
        "predicted_actions": dict(Counter(pred)),
        "median_latency_ms": int(statistics.median(walls)) if walls else 0,
        "llm_calls": sum(r.get("llm_calls", 0) for r in rows),
        "tokens": sum(r.get("input_tokens", 0) + r.get("output_tokens", 0) for r in rows),
        "estimated_cost_usd": round(sum(r.get("estimated_cost_usd", 0.0) for r in rows), 6),
    }


def is_unpromising(council_rows: list[dict[str, Any]]) -> tuple[bool, str]:
    if len(council_rows) < MIN_CASES:
        return False, ""
    stats = summarize_partial(council_rows)
    if stats["error_rate"] > MAX_ERROR_RATE:
        return True, f"error_rate={stats['error_rate']} > {MAX_ERROR_RATE}"
    if stats["final_action_macro_f1"] < MIN_MACRO_F1 and stats["error_rate"] > 0.2:
        return (
            True,
            f"macro_f1={stats['final_action_macro_f1']} < {MIN_MACRO_F1} "
            f"with error_rate={stats['error_rate']}",
        )
    return False, ""


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dataset",
        type=Path,
        default=Path(r"C:\Users\saich\Downloads\sekf_expanded_dataset_1500.jsonl"),
    )
    parser.add_argument("--limit", type=int, default=100)
    parser.add_argument("--budget-s", type=int, default=1200, help="Wall-clock seconds for probe")
    parser.add_argument(
        "--out",
        type=Path,
        default=ROOT / "experiments" / "probe_expanded_100",
    )
    args = parser.parse_args()

    env_files = load_env()
    if not live_configured():
        raise SystemExit("SEKF_LLM_API_KEY required for timed live probe")
    require_live_permission()

    fake_cfg = fake_run_config()
    live_cfg = live_run_config()
    cases = load_jsonl_cases(args.dataset, args.limit)
    if not cases:
        raise SystemExit(f"no cases loaded from {args.dataset}")

    provider = OpenAICompatibleProvider.from_env()
    judge = LLMJudge(provider)

    started = time.perf_counter()
    deadline = started + args.budget_s
    stop_reason = "completed"
    council_rows: list[dict[str, Any]] = []
    storage_rows: dict[str, list[dict[str, Any]]] = {
        "direct_storage": [],
        "latest_write_wins": [],
        "static_rag": [],
    }
    per_case: list[dict[str, Any]] = []

    print(
        json.dumps(
            {
                "dataset": str(args.dataset),
                "limit": args.limit,
                "budget_s": args.budget_s,
                "n_loaded": len(cases),
                "model": live_cfg.model,
                "env_files": env_files,
            },
            indent=2,
        ),
        flush=True,
    )

    try:
        for i, case in enumerate(cases, start=1):
            if time.perf_counter() >= deadline:
                stop_reason = f"time_budget_{args.budget_s}s"
                break

            gold_action = case["gold"]["final_action"]
            gold_judge = case["gold"].get("judge_label")
            fake_req, memory = request_for(case, fake_cfg)

            # Fast offline baselines (no LLM).
            for name, cls in (
                ("direct_storage", DirectStorageBaseline),
                ("latest_write_wins", LatestWriteWinsBaseline),
                ("static_rag", StaticRagBaseline),
            ):
                result = await run_storage(cls, fake_req, memory)
                row = {
                    "system": name,
                    "case_id": case["case_id"],
                    "category": case.get("category", "unknown"),
                    "gold_action": gold_action,
                    "gold_judge": gold_judge,
                    **result,
                }
                storage_rows[name].append(row)
                per_case.append(row)

            remaining = deadline - time.perf_counter()
            if remaining <= 0:
                stop_reason = f"time_budget_{args.budget_s}s"
                break

            live_req, live_mem = request_for(case, live_cfg)
            print(f"[{i}/{len(cases)}] {case['case_id']} ({remaining:.0f}s left)", flush=True)
            council = await with_retries(
                lambda req=live_req, mem=live_mem, j=judge: run_council(req, mem, j),
                attempts=2,
                label=f"{case['case_id']} council",
            )
            crow = {
                "system": "proposed_council",
                "case_id": case["case_id"],
                "category": case.get("category", "unknown"),
                "gold_action": gold_action,
                "gold_judge": gold_judge,
                **council,
            }
            council_rows.append(crow)
            per_case.append(crow)

            weak, why = is_unpromising(council_rows)
            if weak:
                stop_reason = f"unpromising:{why}"
                print(f"EARLY STOP: {stop_reason}", flush=True)
                break

            await asyncio.sleep(0.25)
    finally:
        await provider.aclose()

    elapsed = time.perf_counter() - started
    council_summary = summarize_partial(council_rows)
    systems = {
        name: summarize_partial(rows) for name, rows in storage_rows.items()
    }
    systems["proposed_council"] = council_summary
    systems["single_judge"] = None
    systems["generic_ensemble"] = None

    promising = (
        stop_reason == "completed" or stop_reason.startswith("time_budget")
    ) and council_summary["n"] >= MIN_CASES and council_summary[
        "error_rate"
    ] <= MAX_ERROR_RATE and council_summary["final_action_macro_f1"] >= MIN_MACRO_F1

    # Soft: time budget with decent F1 still counts as provisional.
    if (
        stop_reason.startswith("time_budget")
        and council_summary["n"] >= MIN_CASES
        and council_summary["final_action_macro_f1"] >= 0.25
        and council_summary["error_rate"] <= 0.25
    ):
        promising = True

    summary = {
        "generated_at": datetime.now(UTC).isoformat(),
        "git_sha": git_sha(),
        "split": "expanded_eval_probe",
        "n_cases": council_summary["n"],
        "n_requested": args.limit,
        "dataset": str(args.dataset),
        "env_files": env_files,
        "live": True,
        "provider": os.getenv("SEKF_PROVIDER") or "openai",
        "model": live_cfg.model,
        "historian": "DeterministicHistorian",
        "synthesizer": "DeterministicSynthesizer",
        "policy": "policy-v1",
        "mode": "dry_run",
        "budget_s": args.budget_s,
        "elapsed_s": round(elapsed, 1),
        "stop_reason": stop_reason,
        "promising": promising,
        "systems": systems,
    }

    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    (out / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    with (out / "per_case.jsonl").open("w", encoding="utf-8") as handle:
        for row in per_case:
            handle.write(json.dumps(row) + "\n")
    (out / "VERDICT.txt").write_text(
        (
            f"promising={promising}\n"
            f"stop_reason={stop_reason}\n"
            f"n={council_summary['n']}\n"
            f"macro_f1={council_summary['final_action_macro_f1']}\n"
            f"error_rate={council_summary['error_rate']}\n"
            f"elapsed_s={elapsed:.1f}\n"
            f"awaiting_user_input={not promising}\n"
        ),
        encoding="utf-8",
    )
    print(json.dumps(summary, indent=2), flush=True)
    print(f"wrote {out}", flush=True)
    if not promising:
        print(
            "NOT PROMISING — probe stopped. Waiting for your input before continuing.",
            flush=True,
        )
        raise SystemExit(2)


if __name__ == "__main__":
    asyncio.run(main())
