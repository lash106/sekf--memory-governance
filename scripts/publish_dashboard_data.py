"""Publish local experiment artifacts into frontend/public/data for the dashboard.

Sources:
  - experiments/dev_pilot_2026-10-29 (dev offline)
  - datasets/test regenerated offline with FakeJudge (test)
  - experiments/probe_expanded_100 (live probe, may be not promising)
  - experiments/agreement_2026-11-29 (kappa slice)

Also mirrors into _local_aside/2026-11-29/dashboard/. Does not commit.
"""

from __future__ import annotations

import asyncio
import json
import re
import shutil
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
EXPERIMENTS = ROOT / "experiments"
PUBLIC = ROOT / "frontend" / "public" / "data"
ASIDE = ROOT / "_local_aside" / "2026-11-29" / "dashboard"
DEV_PILOT = EXPERIMENTS / "dev_pilot_2026-10-29"
LIVE_PROBE = EXPERIMENTS / "probe_expanded_100"
OFFLINE_TEST_SUMMARY = EXPERIMENTS / "offline_test_2026-11-29" / "summary.json"
AGREEMENT_REPORT = EXPERIMENTS / "agreement_2026-11-29" / "report.txt"
TEST_DIR = ROOT / "datasets" / "test"
DEV_DIR = ROOT / "datasets" / "dev"

# Allow importing experiments/run_dev_pilot helpers.
sys.path.insert(0, str(EXPERIMENTS))

from run_dev_pilot import (  # type: ignore[import-not-found]  # noqa: E402
    fake_run_config,
    git_sha,
    request_for,
    run_council,
    run_ensemble,
    run_storage,
    summarize,
)

from sekf.baselines import DirectStorageBaseline, LatestWriteWinsBaseline, StaticRagBaseline  # noqa: E402
from sekf.judge.fake import FakeJudge  # noqa: E402


def load_json_cases(root: Path) -> list[dict[str, Any]]:
    cases: list[dict[str, Any]] = []
    for path in sorted(root.rglob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if "gold" not in data or "candidate" not in data:
            continue
        data["_path"] = str(path.relative_to(ROOT)).replace("\\", "/")
        cases.append(data)
    return cases


async def regenerate_test_pilot() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Offline FakeJudge pilot over datasets/test (council + storage + ensemble)."""

    cases = load_json_cases(TEST_DIR)
    if not cases:
        raise SystemExit(f"no cases under {TEST_DIR}")

    fake_cfg = fake_run_config()
    judge = FakeJudge()
    grouped: dict[str, list[dict[str, Any]]] = {
        "direct_storage": [],
        "latest_write_wins": [],
        "static_rag": [],
        "generic_ensemble": [],
        "proposed_council": [],
    }
    per_case: list[dict[str, Any]] = []

    for case in cases:
        gold_action = case["gold"]["final_action"]
        gold_judge = case["gold"].get("judge_label")
        req, memory = request_for(case, fake_cfg)
        runs = {
            "direct_storage": await run_storage(DirectStorageBaseline, req, memory),
            "latest_write_wins": await run_storage(LatestWriteWinsBaseline, req, memory),
            "static_rag": await run_storage(StaticRagBaseline, req, memory),
            "generic_ensemble": await run_ensemble(req, memory, judge),
            "proposed_council": await run_council(req, memory, judge),
        }
        for name, result in runs.items():
            row = {
                "system": name,
                "case_id": case["case_id"],
                "category": case.get("category", "unknown"),
                "gold_action": gold_action,
                "gold_judge": gold_judge,
                **result,
            }
            grouped[name].append(row)
            per_case.append(row)

    systems = {
        "direct_storage": summarize(grouped["direct_storage"]),
        "latest_write_wins": summarize(grouped["latest_write_wins"]),
        "static_rag": summarize(grouped["static_rag"]),
        "single_judge": None,
        "generic_ensemble": summarize(grouped["generic_ensemble"]),
        "proposed_council": summarize(grouped["proposed_council"]),
    }
    summary = {
        "generated_at": datetime.now(UTC).isoformat(),
        "git_sha": git_sha(),
        "split": "test",
        "n_cases": len(cases),
        "live": False,
        "provider": "fake",
        "model": "fake/none",
        "historian": "DeterministicHistorian",
        "synthesizer": "DeterministicSynthesizer",
        "policy": "policy-v1",
        "mode": "dry_run",
        "systems": systems,
        "source": "datasets/test FakeJudge offline regen for dashboard",
    }
    return summary, per_case


def build_coverage() -> dict[str, Any]:
    by_category: Counter[str] = Counter()
    by_annotator: Counter[str] = Counter()
    pilot_by_category: Counter[str] = Counter()
    n_dataset = 0
    n_pilot = 0

    for split_dir, count_pilot in ((DEV_DIR, False), (TEST_DIR, True)):
        if not split_dir.is_dir():
            continue
        for path in sorted(split_dir.rglob("*.json")):
            data = json.loads(path.read_text(encoding="utf-8"))
            if "gold" not in data or "candidate" not in data:
                continue
            n_dataset += 1
            cat = data.get("category") or "unknown"
            by_category[cat] += 1
            for ann in data.get("annotators") or []:
                name = ann if isinstance(ann, str) else str(ann)
                by_annotator[name] += 1
            # Owner folder as fallback annotator key
            if not data.get("annotators"):
                owner = path.parent.name
                by_annotator[owner] += 1
            if count_pilot or split_dir == TEST_DIR:
                pass
            # Count all labeled cases toward pilot categories for the selected default (test+dev)
            pilot_by_category[cat] += 1
            n_pilot += 1

    return {
        "n_cases_dataset": n_dataset,
        "n_cases_pilot": n_pilot,
        "by_category": dict(by_category.most_common()),
        "by_annotator": dict(by_annotator.most_common()),
        "pilot_by_category": dict(pilot_by_category.most_common()),
        "n_cases_dev": len(list(DEV_DIR.rglob("*.json"))) if DEV_DIR.is_dir() else 0,
        "n_cases_test": len(load_json_cases(TEST_DIR)),
    }


def _read_text(path: Path) -> str:
    raw = path.read_bytes()
    for encoding in ("utf-8-sig", "utf-16", "utf-16-le", "latin-1"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def parse_agreement(path: Path) -> dict[str, Any]:
    text = _read_text(path) if path.is_file() else ""
    n_match = re.search(r"compared\s+(\d+)\s+case", text)
    fields: list[dict[str, Any]] = []
    for line in text.splitlines():
        m = re.match(
            r"^(\S+)\s+(\d+)\s+([\d.]+)%\s+([\d.]+)\s*$",
            line.strip(),
        )
        if not m:
            continue
        fields.append(
            {
                "field": m.group(1),
                "n": int(m.group(2)),
                "agree_pct": float(m.group(3)),
                "kappa": float(m.group(4)),
            }
        )
    return {
        "n_cases": int(n_match.group(1)) if n_match else (fields[0]["n"] if fields else 0),
        "fields": fields,
        "source": "experiments/agreement_2026-11-29/report.txt",
        "min_kappa_threshold": 0.6,
        "notes": "15-case double-label slice; full test freeze still needs remaining cases.",
    }


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row) + "\n")


def copy_text(src: Path, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dest)


def publish_to(dest: Path, files: dict[str, Path | tuple[Any, str]]) -> None:
    dest.mkdir(parents=True, exist_ok=True)
    for name, payload in files.items():
        target = dest / name
        if isinstance(payload, Path):
            copy_text(payload, target)
        else:
            data, kind = payload
            if kind == "json":
                write_json(target, data)
            elif kind == "jsonl":
                write_jsonl(target, data)
            else:
                raise ValueError(kind)


async def main() -> None:
    if not DEV_PILOT.is_dir():
        raise SystemExit(f"missing {DEV_PILOT}")
    if not LIVE_PROBE.is_dir():
        raise SystemExit(f"missing {LIVE_PROBE}")

    print("regenerating offline FakeJudge pilot on datasets/test …", flush=True)
    test_summary, test_per_case = await regenerate_test_pilot()
    if OFFLINE_TEST_SUMMARY.is_file():
        test_summary["offline_eval_ref"] = str(OFFLINE_TEST_SUMMARY.relative_to(ROOT)).replace(
            "\\", "/"
        )

    live_summary = json.loads((LIVE_PROBE / "summary.json").read_text(encoding="utf-8"))
    live_rows = [
        json.loads(line)
        for line in (LIVE_PROBE / "per_case.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    coverage = build_coverage()
    agreement = parse_agreement(AGREEMENT_REPORT)

    # Ensure n_cases on test summary matches rows
    test_summary["n_cases"] = len({r["case_id"] for r in test_per_case})

    files: dict[str, Path | tuple[Any, str]] = {
        "dev_summary.json": DEV_PILOT / "summary.json",
        "dev_per_case.jsonl": DEV_PILOT / "per_case.jsonl",
        "test_summary.json": (test_summary, "json"),
        "test_per_case.jsonl": (test_per_case, "jsonl"),
        "live_summary.json": (live_summary, "json"),
        "live_per_case.jsonl": (live_rows, "jsonl"),
        "coverage.json": (coverage, "json"),
        "agreement.json": (agreement, "json"),
        # Compatibility aliases → test (new primary)
        "summary.json": (test_summary, "json"),
        "per_case.jsonl": (test_per_case, "jsonl"),
    }

    print(f"writing {PUBLIC}", flush=True)
    publish_to(PUBLIC, files)
    print(f"mirroring {ASIDE}", flush=True)
    publish_to(ASIDE, files)

    print(
        json.dumps(
            {
                "dev_n": json.loads((PUBLIC / "dev_summary.json").read_text(encoding="utf-8"))[
                    "n_cases"
                ],
                "test_n": test_summary["n_cases"],
                "live_n": live_summary.get("n_cases"),
                "live_promising": live_summary.get("promising"),
                "coverage_dataset": coverage["n_cases_dataset"],
                "agreement_n": agreement["n_cases"],
                "public": str(PUBLIC),
                "aside": str(ASIDE),
            },
            indent=2,
        ),
        flush=True,
    )


if __name__ == "__main__":
    asyncio.run(main())
