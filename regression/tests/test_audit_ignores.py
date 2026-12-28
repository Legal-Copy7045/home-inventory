"""Accepted dependency advisories: written down with a reason, unused feature, and never past their end date."""
import datetime
import subprocess
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "regression"))
from audit_ignores import flags  # noqa: E402

ENTRIES = yaml.safe_load((ROOT / "regression/accepted.yaml").read_text())["pip_audit"]


def test_an_advisory_is_ignored_through_its_end_date_only():
    day = datetime.date(2027, 1, 15)
    entry = [{"id": "CVE-1", "until": day}]
    assert flags(entry, day) == ["--ignore-vuln", "CVE-1"]
    assert flags(entry, day + datetime.timedelta(days=1)) == []


def test_every_entry_has_an_end_date_and_a_reason():
    assert all(isinstance(e["until"], datetime.date) and e["reason"].strip() for e in ENTRIES)


def test_ci_takes_its_ignores_from_the_list_only():
    ci = (ROOT / ".github/workflows/ci.yml").read_text()
    assert "python3 regression/audit_ignores.py" in ci and "--ignore-vuln" not in ci


def test_the_app_does_not_use_imagemath():
    """The reason CVE-2026-137940 is accepted: remove this test with that entry."""
    hits = [p for d in ("home_inventory/server", "custom_components") for p in (ROOT / d).rglob("*.py") if "ImageMath" in p.read_text()]
    assert hits == []


def test_the_script_runs():
    assert subprocess.run([sys.executable, "regression/audit_ignores.py"], cwd=ROOT, capture_output=True).returncode == 0
