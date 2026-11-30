"""Fill missing Single-judge (and optional live council) rows for the test heatmap.

Merges into frontend/public/data/test_*.json(l) and aliases. Uses the configured
OpenAI-compatible provider from .env (Groq / OpenRouter / Gemini).

Pace with SEKF_RPM (default 30 requests/min). Assumes ~SEKF_CALLS_PER_CASE LLM
calls per case (default 2 for single_judge + possible repair) when spacing cases.
Early-stops on high error rate or wall-clock budget. No commit.
"""

from __future__ import annotations

import asyncio
import json
import os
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

from live_retry import with_retries  # type: ignore[import-not-found]  # noqa: E402
from run_dev_pilot import (  # type: ignore[import-not-found]  # noqa: E402
    git_sha,
    live_configured,
    live_run_config,
    load_env,
    request_for,
    require_live_permission,
    run_council,
    run_single_judge,
    summarize,
)

from sekf.judge.llm.judge import LLMJudge  # noqa: E402
from sekf.providers.openai_compatible import OpenAICompatibleProvider  # noqa: E402

MIN_CASES = 10
MAX_ERROR_RATE = 0.5


class RequestPacer:
    """Enforce a minimum gap between case batches given RPM and expected calls/case."""

    def __init__(self, rpm: float, calls_per_case: float) -> None:
        self._interval = (60.0 / max(rpm, 1.0)) * max(calls_per_case, 1.0)
        self._next_at = 0.0

    @property
    def interval_s(self) -> float:
        return self._interval

    async def wait(self) -> None:
        now = time.perf_counter()
        delay = self._next_at - now
        if delay > 0:
            await asyncio.sleep(delay)
        self._next_at = time.perf_counter() + self._interval


def load_json_cases(root: Path) -> list[dict[str, Any]]:
    cases: list[dict[str, Any]] = []
    for path in sorted(root.rglob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if "gold" not in data or "candidate" not in data:
            continue
        data["_path"] = str(path.relative_to(ROOT)).replace("\\", "/")
        cases.append(data)
    return cases


def load_existing_per_case(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    rows: list[dict[str, Any]] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            rows.append(json.loads(line))
    return rows


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row) + "\n")


def _publish(summary: dict[str, Any], merged: list[dict[str, Any]], extra_dirs: list[Path]) -> None:
    for dest in [PUBLIC, ASIDE, *extra_dirs]:
        dest.mkdir(parents=True, exist_ok=True)
        write_json(dest / "test_summary.json", summary)
        write_jsonl(dest / "test_per_case.jsonl", merged)
        write_json(dest / "summary.json", summary)
        write_jsonl(dest / "per_case.jsonl", merged)


async def main() -> None:
    budget_s = int(os.getenv("SEKF_FILL_BUDGET_S") or "2400")
    do_sj = (os.getenv("SEKF_FILL_SJ") or "1").strip() == "1"
    do_council = (os.getenv("SEKF_FILL_COUNCIL") or "0").strip() == "1"
    rpm = float(os.getenv("SEKF_RPM") or "20")  # slow default
    # Judge repairs ≈ 2; council-only uses Judge LLM (historian/synth deterministic)
    default_calls = "2"
    if do_sj and do_council:
        default_calls = "4"
    elif do_council:
        default_calls = "2"
    calls_per_case = float(os.getenv("SEKF_CALLS_PER_CASE") or default_calls)

    load_env()
    if not live_configured():
        raise SystemExit("SEKF_LLM_API_KEY required")
    require_live_permission()
    if not do_sj and not do_council:
        raise SystemExit("set SEKF_FILL_SJ=1 and/or SEKF_FILL_COUNCIL=1")

    cases = load_json_cases(TEST_DIR)
    if not cases:
        raise SystemExit(f"no cases in {TEST_DIR}")

    existing = load_existing_per_case(PUBLIC / "test_per_case.jsonl")
    summary_path = PUBLIC / "test_summary.json"
    prior_summary = (
        json.loads(summary_path.read_text(encoding="utf-8")) if summary_path.is_file() else {}
    )
    sj_fill = str(prior_summary.get("single_judge_fill") or "")
    council_fill = str(prior_summary.get("council_fill") or "")
    resume_sj = sj_fill.startswith("live_")
    resume_council = council_fill.startswith("live_")

    storage_rows = [
        r
        for r in existing
        if r.get("system")
        in {"direct_storage", "latest_write_wins", "static_rag", "generic_ensemble"}
    ]
    offline_council = [r for r in existing if r.get("system") == "proposed_council"]

    prior_sj = (
        [r for r in existing if r.get("system") == "single_judge" and not r.get("error")]
        if resume_sj
        else []
    )
    prior_council = (
        [r for r in existing if r.get("system") == "proposed_council" and not r.get("error")]
        if resume_council
        else []
    )
    sj_done = {r["case_id"] for r in prior_sj}
    council_done = {r["case_id"] for r in prior_council}
    sj_rows: list[dict[str, Any]] = list(prior_sj)
    council_rows: list[dict[str, Any]] = list(prior_council)

    live_cfg = live_run_config()
    provider = OpenAICompatibleProvider.from_env()
    judge = LLMJudge(provider)
    pacer = RequestPacer(rpm, calls_per_case)
    exp_dir = EXPERIMENTS / f"live_test_groq_{datetime.now(UTC).date().isoformat()}"

    started = time.perf_counter()
    deadline = started + budget_s
    stop_reason = "completed"
    base_url = (os.getenv("SEKF_LLM_BASE_URL") or "").rstrip("/")

    print(
        json.dumps(
            {
                "n_cases": len(cases),
                "sj_already_ok": len(sj_done),
                "council_already_ok": len(council_done),
                "budget_s": budget_s,
                "model": live_cfg.model,
                "base_url": base_url,
                "fill_sj": do_sj,
                "fill_council": do_council,
                "rpm": rpm,
                "calls_per_case": calls_per_case,
                "case_interval_s": round(pacer.interval_s, 2),
                "exp_dir": str(exp_dir),
            },
            indent=2,
        ),
        flush=True,
    )

    def build_and_publish(reason: str) -> dict[str, Any]:
        use_live_council = (
            bool(council_rows)
            and (sum(1 for r in council_rows if r.get("error")) / max(len(council_rows), 1))
            <= MAX_ERROR_RATE
        )
        merged = list(storage_rows)
        if use_live_council:
            merged.extend(council_rows)
        else:
            merged.extend(offline_council)
        # Prefer live SJ; else keep whatever offline SJ was in existing
        if sj_rows:
            merged.extend(sj_rows)
        else:
            merged.extend([r for r in existing if r.get("system") == "single_judge"])

        by_system: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for row in merged:
            by_system[str(row["system"])].append(row)

        summary = dict(prior_summary) if prior_summary else {}
        summary.update(
            {
                "generated_at": datetime.now(UTC).isoformat(),
                "git_sha": git_sha(),
                "split": "test",
                "n_cases": len(
                    {r["case_id"] for r in storage_rows if r.get("system") == "direct_storage"}
                )
                or len(cases),
                "live": True,
                "provider": os.getenv("SEKF_PROVIDER") or "openai",
                "model": live_cfg.model,
                "llm_base_url": base_url,
                "historian": "DeterministicHistorian",
                "synthesizer": "DeterministicSynthesizer",
                "policy": "policy-v1",
                "mode": "dry_run",
                "fill_stop_reason": reason,
                "single_judge_n": len(sj_rows),
                "council_n": len(council_rows),
                "live_council_replaced": use_live_council,
                "rpm": rpm,
                "honest": True,
            }
        )
        if any(not r.get("error") for r in sj_rows):
            summary["single_judge_fill"] = "live_configured_provider"
        if use_live_council and any(not r.get("error") for r in council_rows):
            summary["council_fill"] = "live_configured_provider"

        systems: dict[str, Any] = {}
        for name in (
            "direct_storage",
            "latest_write_wins",
            "static_rag",
            "generic_ensemble",
            "proposed_council",
            "single_judge",
        ):
            rows = by_system.get(name) or []
            systems[name] = summarize(rows) if rows else None
        summary["systems"] = systems
        _publish(summary, merged, [exp_dir])
        return summary

    try:
        for i, case in enumerate(cases, start=1):
            need_sj = do_sj and case["case_id"] not in sj_done
            need_council = do_council and case["case_id"] not in council_done
            if not need_sj and not need_council:
                continue
            if time.perf_counter() >= deadline:
                stop_reason = f"time_budget_{budget_s}s"
                break

            gold_action = case["gold"]["final_action"]
            gold_judge = case["gold"].get("judge_label")
            req, memory = request_for(case, live_cfg)
            remaining = deadline - time.perf_counter()
            print(
                f"[{i}/{len(cases)}] {case['case_id']} "
                f"({remaining:.0f}s left, pace={pacer.interval_s:.1f}s, "
                f"sj={need_sj}, council={need_council})",
                flush=True,
            )

            if need_sj:
                await pacer.wait()
                sj = await with_retries(
                    lambda r=req, m=memory, p=provider: run_single_judge(r, m, p),
                    attempts=3,
                    label=f"{case['case_id']} single_judge",
                )
                row = {
                    "system": "single_judge",
                    "case_id": case["case_id"],
                    "category": case.get("category", "unknown"),
                    "gold_action": gold_action,
                    "gold_judge": gold_judge,
                    **sj,
                }
                sj_rows.append(row)
                if not row.get("error"):
                    sj_done.add(case["case_id"])

            if need_council:
                await pacer.wait()
                council = await with_retries(
                    lambda r=req, m=memory, j=judge: run_council(r, m, j),
                    attempts=3,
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
                if not crow.get("error"):
                    council_done.add(case["case_id"])

            # Early stop on cascading failures for whichever roles we are filling
            if do_sj and not do_council:
                fresh = [r for r in sj_rows if r["case_id"] not in {p["case_id"] for p in prior_sj}]
                if len(fresh) >= MIN_CASES:
                    err = sum(1 for r in fresh if r.get("error")) / len(fresh)
                    if err > MAX_ERROR_RATE:
                        stop_reason = f"unpromising:single_judge_error_rate={err:.2f}"
                        print(f"EARLY STOP: {stop_reason}", flush=True)
                        break
            if do_council:
                fresh_c = [
                    r
                    for r in council_rows
                    if r["case_id"] not in {p["case_id"] for p in prior_council}
                ]
                if len(fresh_c) >= MIN_CASES:
                    err = sum(1 for r in fresh_c if r.get("error")) / len(fresh_c)
                    if err > MAX_ERROR_RATE:
                        stop_reason = f"unpromising:council_error_rate={err:.2f}"
                        print(f"EARLY STOP: {stop_reason}", flush=True)
                        break

            # Checkpoint every 10 newly completed council/sj advances
            if (len(sj_done) + len(council_done)) % 10 == 0:
                build_and_publish(f"checkpoint:{stop_reason}")
    finally:
        await provider.aclose()

    summary = build_and_publish(stop_reason)
    systems = summary["systems"]
    print(
        json.dumps(
            {
                "stop_reason": stop_reason,
                "single_judge_n": len(sj_rows),
                "single_judge_errors": sum(1 for r in sj_rows if r.get("error")),
                "council_n": len(council_rows),
                "council_errors": sum(1 for r in council_rows if r.get("error")),
                "live_council_replaced": summary.get("live_council_replaced"),
                "elapsed_s": round(time.perf_counter() - started, 1),
                "macro_f1_single_judge": (systems.get("single_judge") or {}).get(
                    "final_action_macro_f1"
                ),
                "macro_f1_council": (systems.get("proposed_council") or {}).get(
                    "final_action_macro_f1"
                ),
                "published": [str(PUBLIC), str(ASIDE), str(exp_dir)],
            },
            indent=2,
        ),
        flush=True,
    )


if __name__ == "__main__":
    asyncio.run(main())
