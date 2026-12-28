"""The GitHub Actions set-up keeps to the project standard (STANDARD.md sections 1 and 2): minutes are limited."""
from __future__ import annotations

import os
import re
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
WF = ROOT / ".github/workflows"
STANDARDS = "suspicious-goose/project-standards/.github/workflows/"


def load(name: str) -> dict:
    d = yaml.safe_load((WF / name).read_text())
    d["on"] = d.pop(True, d.get("on"))  # YAML reads a bare `on:` as True
    return d


@pytest.mark.parametrize("path", sorted(WF.glob("*.y*ml")), ids=lambda p: p.name)
def test_actions_pinned_by_commit_with_version_comment(path):
    for line in path.read_text().splitlines():
        m = re.search(r"uses:\s*(\S+)", line)
        if m and not m.group(1).startswith("./"):
            assert re.search(r"@[0-9a-f]{40}\s+#\s*\S+", line), f"{path.name}: not pinned by commit: {line.strip()}"


def test_reusable_workflows_from_one_standards_tag():
    shas = set()
    for path in WF.glob("*.y*ml"):
        for m in re.finditer(rf"{re.escape(STANDARDS)}\S+@([0-9a-f]{{40}})\s+#\s*(v\S+)", path.read_text()):
            shas.add(m.groups())
    assert len(shas) == 1, shas


@pytest.mark.parametrize("path", sorted(WF.glob("*.y*ml")), ids=lambda p: p.name)
def test_least_permissions_and_timeouts(path):
    wf = load(path.name)
    assert wf.get("permissions") == {"contents": "read"}, path.name
    for name, job in wf["jobs"].items():
        if "uses" not in job:  # a reusable workflow sets its own timeouts
            assert job.get("timeout-minutes"), f"{path.name}: {name} has no timeout"


def test_ci_triggers_and_concurrency():
    wf = load("ci.yml")
    assert set(wf["on"]) == {"pull_request", "push", "schedule", "workflow_dispatch"}
    assert wf["on"]["push"] == {"branches": ["main"]}
    assert wf["on"]["pull_request"]["types"] == ["opened", "synchronize", "reopened", "ready_for_review"]
    assert wf["on"]["schedule"] == [{"cron": "17 2 * * 0"}]  # home-inventory's Sunday slot
    assert "pull_request" in wf["concurrency"]["cancel-in-progress"]  # a release on main is never cancelled


def test_drafts_run_nothing_and_everything_hangs_off_changes():
    jobs = load("ci.yml")["jobs"]
    assert "draft" in jobs["changes"]["if"] and "draft" in jobs["ci-result"]["if"]
    for name, job in jobs.items():
        if name not in ("changes", "ci-result"):
            needs = job["needs"] if isinstance(job["needs"], list) else [job["needs"]]
            assert "changes" in needs, name


def test_ci_result_gates_every_job():
    jobs = load("ci.yml")["jobs"]
    gate = jobs["ci-result"]
    assert set(gate["needs"]) == set(jobs) - {"ci-result"}
    assert gate["if"].startswith("always()")


def test_push_to_main_runs_only_privacy_and_the_release():
    jobs = load("ci.yml")["jobs"]
    on_push = {n for n, j in jobs.items() if "github.event_name != 'push'" not in j.get("if", "")
               and "outputs." not in j.get("if", "")}
    assert on_push == {"changes", "privacy-denylist", "ci-result"}
    assert jobs["release"]["if"] == "needs.changes.outputs.release == 'true'"
    assert jobs["images"]["if"] == "needs.release.outputs.created == 'true'"
    assert "privacy-denylist" in jobs["release"]["needs"]


def test_slow_jobs_are_gated_on_their_group():
    jobs = load("ci.yml")["jobs"]
    groups = yaml.safe_load((ROOT / ".github/changes.yaml").read_text())["groups"]
    gated = {"backend": "server", "frontend": "frontend", "integration": "app", "hassfest": "integration",
             "hacs": "integration", "standalone-build": "image", "app-build": "image"}
    for job, group in gated.items():
        assert group in groups
        assert jobs[job]["if"] == f"needs.changes.outputs.{group} == 'true'", job
        assert jobs["changes"]["outputs"][group]


def test_changes_groups(tmp_path):
    """changes.py: a docs-only PR starts nothing slow; the frontend starts its groups; an unknown file starts all."""
    def run(*files):
        repo = tmp_path / str(len(list(tmp_path.iterdir())))
        repo.mkdir()
        env = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@users.noreply.github.com",
               "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@users.noreply.github.com"}
        sh = lambda *a: subprocess.run(a, cwd=repo, env=env, check=True, capture_output=True, text=True).stdout  # noqa: E731
        sh("git", "init", "-q")
        (repo / ".github").mkdir()
        (repo / ".github/changes.yaml").write_text((ROOT / ".github/changes.yaml").read_text())
        sh("git", "add", ".")
        sh("git", "commit", "-qm", "base")
        for f in files:
            (repo / f).parent.mkdir(parents=True, exist_ok=True)
            (repo / f).write_text("x")
        sh("git", "add", ".")
        sh("git", "commit", "-qm", "change")
        out = subprocess.run(["python3", str(ROOT / ".github/scripts/changes.py")], cwd=repo, check=True, text=True,
                             capture_output=True, env={**env, "EVENT": "pull_request", "BASE": "HEAD~1", "HEAD": "HEAD"}).stdout
        return {k for k, v in (ln.split("=") for ln in out.split()) if v == "true"}

    assert run("docs/x.md", "VERSION") == set()
    assert run("home_inventory/frontend/src/a.tsx") == {"frontend", "app", "image"}
    assert run("regression/run.py") == {"regression"}
    assert run("somewhere/new.txt") >= {"server", "frontend", "app", "integration", "image"}


def test_images_build_from_the_release_tag():
    wf = load("images.yml")
    assert set(wf["on"]) == {"workflow_call", "workflow_dispatch"}
    steps = wf["jobs"]["images"]["steps"]
    assert steps[0]["with"]["ref"] == "v${{ inputs.version }}"
    # Building can't push; only the push job may write packages.
    assert wf["jobs"]["images"]["permissions"] == {"contents": "read"}
    assert wf["jobs"]["push"]["permissions"] == {"contents": "read", "packages": "write"}
    assert {m["arch"] for m in wf["jobs"]["images"]["strategy"]["matrix"]["include"]} == {"aarch64", "amd64"}


def test_images_are_smoke_tested_before_push_and_latest_only_for_main():
    jobs = load("images.yml")["jobs"]
    steps = jobs["images"]["steps"]
    names = [st.get("name") or st.get("uses", "") for st in steps]
    build = next(i for i, st in enumerate(steps) if st.get("uses", "").startswith("docker/build-push-action"))
    assert steps[build]["with"]["push"] is False and steps[build]["with"]["load"] is True
    smoke = names.index("Smoke-test the image before it is published")
    save = names.index("Save the tested image")
    upload = next(i for i, st in enumerate(steps) if st.get("uses", "").startswith("actions/upload-artifact@"))
    assert build < smoke < save < upload, names
    assert "docker save" in steps[save]["run"]
    # Nothing in the build job pushes or logs in to the registry.
    assert not any("docker push" in (st.get("run") or "") or st.get("uses", "").startswith("docker/login-action")
                   for st in steps)
    # :latest is added only when the version asked for is VERSION on main.
    tags = steps[names.index("Image tags (latest only for the newest release)")]["run"]
    assert "ref=main" in tags and ':latest"' in tags and '[ "$main" = "$WANT" ]' in tags
    assert "latest" not in steps[build]["with"]["tags"]


def test_no_architecture_is_pushed_unless_every_build_and_the_smoke_test_passed():
    jobs = load("images.yml")["jobs"]
    push = jobs["push"]
    assert push["needs"] in ("images", ["images"]) and "if" not in push  # skipped when any architecture failed
    steps = push["steps"]
    names = [st.get("name") or st.get("uses", "") for st in steps]
    download = next(i for i, st in enumerate(steps) if st.get("uses", "").startswith("actions/download-artifact@"))
    run = steps[names.index("Push")]["run"]
    assert download < names.index("Push")
    assert "docker load" in run and "docker push --all-tags" in run
    assert "aarch64 amd64" in run  # both architectures, pushed only after both were loaded
    assert not any(st.get("uses", "").startswith(("docker/build-push-action", "actions/checkout")) for st in steps)


def test_privacy_denylist_gets_only_its_secret():
    job = load("ci.yml")["jobs"]["privacy-denylist"]
    assert job["secrets"] == {"PRIVACY_DENYLIST": "${{ secrets.PRIVACY_DENYLIST }}"}
    assert "secrets: inherit" not in (WF / "ci.yml").read_text()


def _scripts_in(tmp_path, version, changelog, app_changelog):
    for name in ("check_versions.py", "release_notes.py"):
        (tmp_path / name).write_text((ROOT / ".github/scripts" / name).read_text())
    (tmp_path / "VERSION").write_text(version + "\n")
    (tmp_path / "CHANGELOG.md").write_text(changelog)
    (tmp_path / "home_inventory").mkdir()
    (tmp_path / "home_inventory/CHANGELOG.md").write_text(app_changelog)


def test_version_headings_need_the_whole_version(tmp_path):
    run = lambda *a: subprocess.run(["python3", *a], cwd=tmp_path, capture_output=True, text=True)  # noqa: E731
    _scripts_in(tmp_path, "1.2.3", "# Changelog\n\n## [1.2.30] - 2026-01-02\n\n- Later\n", "## 1.2.3\n\n- x\n")
    assert run("check_versions.py").returncode == 1  # 1.2.30's section is not 1.2.3's
    assert run("release_notes.py", "1.2.3").returncode != 0
    (tmp_path / "CHANGELOG.md").write_text("## [1.2.30] - 2026-01-02\n\n- Later\n\n## [1.2.3] - 2026-01-01\n\n- First\n- Second\n")
    assert run("check_versions.py").returncode == 0
    notes = run("release_notes.py", "1.2.3")
    assert notes.returncode == 0 and notes.stdout.strip() == "- First\n- Second"
    (tmp_path / "CHANGELOG.md").write_text("## 1.2.3\n- Only\n")
    assert run("check_versions.py").returncode == 0
    assert run("release_notes.py", "1.2.3").stdout.strip() == "- Only"


def test_container_images_in_steps_are_pinned_by_digest():
    """Third-party images run from steps (STANDARD.md 1.5); the App's own ghcr images are built here, not pulled."""
    seen = []
    for path in WF.glob("*.y*ml"):
        for m in re.finditer(r"\b((?:aquasec|ghcr\.io/(?!suspicious-goose))[\w./-]*:[\w.-]+\S*)", path.read_text()):
            seen.append(m.group(1))
            assert "@sha256:" in m.group(1), f"{path.name}: {m.group(1)} is not pinned by digest"
    assert any(s.startswith("aquasec/trivy") for s in seen)  # the check really looked at the Trivy image


def test_codeql_weekly_and_on_demand_only():
    wf = load("codeql.yml")
    assert set(wf["on"]) == {"schedule", "workflow_dispatch"}
    assert wf["on"]["schedule"] == [{"cron": "17 4 * * 0"}]


def test_no_other_workflow_runs_on_push_or_pull_request():
    for path in WF.glob("*.y*ml"):
        on = load(path.name)["on"]
        if path.name == "dependabot-automerge.yml":
            # Runs after CI and merges only once ci-result passed on that exact commit (standard 1.3.0).
            assert set(on) == {"workflow_run"} and on["workflow_run"]["workflows"] == [load("ci.yml")["name"]]
        elif path.name != "ci.yml":
            assert not {"push", "pull_request", "pull_request_target"} & set(on), path.name


def test_dependabot_weekly_on_sunday_and_grouped():
    cfg = yaml.safe_load((ROOT / ".github/dependabot.yml").read_text())
    assert {u["package-ecosystem"] for u in cfg["updates"]} == {"github-actions", "pip", "npm", "docker"}
    assert next(u for u in cfg["updates"] if u["package-ecosystem"] == "docker")["directory"] == "/home_inventory"
    for u in cfg["updates"]:
        assert u["schedule"] == {"interval": "weekly", "day": "sunday", "time": "00:30"}, u["package-ecosystem"]
        assert all(g["update-types"] == ["minor", "patch"] for g in u["groups"].values())


def test_versions_and_standard_files():
    assert subprocess.run(["python3", ".github/scripts/check_versions.py"], cwd=ROOT, capture_output=True).returncode == 0
    std = yaml.safe_load((ROOT / ".github/standard.yaml").read_text())
    assert std["standard"] == "1.4.0" and std["weekly_slot"] == "Sun 02:17"
    assert all(b["concept"] and b["what"] for b in std["beyond"])
    assert all(e["rule"] and e["reason"] for e in std["exceptions"])


def test_install_addresses_use_the_accounts_current_name():
    for f in ("README.md", "repository.yaml", "home_inventory/config.yaml", "home_inventory/build.yaml",
              "home_inventory/DOCS.md", "docs/install-container-core.md", "custom_components/home_inventory/manifest.json"):
        assert "legal-copy7045" not in (ROOT / f).read_text().lower(), f
