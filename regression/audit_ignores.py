#!/usr/bin/env python3
"""Print pip-audit's --ignore-vuln flags for the advisories accepted in accepted.yaml (`pip_audit`), used by CI and
by the ci stage. An entry counts only through its `until` date: after it the audit fails again, so it gets reviewed."""
import datetime
from pathlib import Path

import yaml


def flags(entries: list[dict], today: datetime.date) -> list[str]:
    return [x for e in entries if today <= e["until"] for x in ("--ignore-vuln", e["id"])]


def current() -> list[str]:
    data = yaml.safe_load(Path(__file__).with_name("accepted.yaml").read_text()) or {}
    return flags(data.get("pip_audit", []), datetime.datetime.now(datetime.timezone.utc).date())


if __name__ == "__main__":
    print(" ".join(current()))
