"""Additive local runner: score datasets/test with existing evaluation APIs (offline)."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

from sekf.evaluation.runner import load_dev_cases, run_dev_cases

OUT = Path(__file__).resolve().parent


def main() -> None:
    cases = load_dev_cases(Path("datasets/test"))
    print("loaded", len(cases))
    summary = asyncio.run(run_dev_cases(cases))
    (OUT / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    lines = [
        "# Offline fake experiment on datasets/test",
        "",
        "Date: 2026-11-29. FakeJudge + DeterministicHistorian/Synthesizer. dry_run. No network.",
        "Loaded via load_dev_cases(Path('datasets/test')) without changing evaluation APIs.",
        "",
        f"n_cases: {summary.get('n_cases')}",
        "",
    ]
    for row in summary.get("systems") or []:
        name = row.get("system", "?")
        if row.get("status") == "not_run":
            lines.append(f"- {name}: not run ({row.get('reason', '')})")
            print(name, "not_run")
            continue
        lines.append(f"- {name}: macro_f1={row.get('macro_f1')}, n={row.get('n')}")
        print(name, "macro_f1", row.get("macro_f1"), "n", row.get("n"))
    (OUT / "README.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("wrote", OUT)


if __name__ == "__main__":
    main()
