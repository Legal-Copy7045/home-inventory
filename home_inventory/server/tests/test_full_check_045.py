"""Fixes from the independent full check of 0.45.0 (BUG-*, EXP-*, SEC-* in the reviewer reports)."""
from __future__ import annotations

import csv
import io

import pytest

from tests.conftest import Env

# ---------------------------------------------------------------------------
# BUG-001 / EXP-001: read-only users don't see recorded value anywhere


def _valued(env: Env) -> dict:
    item = env.admin.item("Drill", category="Tools", purchase_price="249.99", serial_number="SN-1")
    from home_inventory_server.models import Item

    with env.state.db.SessionLocal() as db:
        it = db.get(Item, item["id"])
        it.ai_metadata = {"value_estimate": {"replacement": 300, "used_low": 90, "used_high": 120,
                                             "currency": "USD", "estimated_on": "2026-11-01"}, "summary": "a drill"}
        db.commit()
    env.admin.ok("patch", f"/api/v1/items/{item['id']}", json={"purchase_price": "199.99"})
    return item


def test_read_only_item_output_has_no_value(tmp_path):
    env = Env(tmp_path, read_only_users=["casey"])
    item = _valued(env)
    ro = env.user("u-casey", "Casey Lakeview")
    assert ro.ok("get", "/api/v1/me")["role"] == "read_only"
    listed = ro.ok("get", "/api/v1/items")["items"][0]
    assert listed["purchase_price"] is None
    detail = ro.ok("get", f"/api/v1/items/{item['id']}")
    assert detail["purchase_price"] is None
    assert "value_estimate" not in (detail["ai_metadata"] or {}) and detail["ai_metadata"]["summary"] == "a drill"
    # The price change in the history leaves out the price.
    events = ro.ok("get", "/api/v1/history")["events"]
    assert all("purchase_price" not in (e["before"] or {}) and "purchase_price" not in (e["after"] or {}) for e in events)
    assert "199.99" not in str(ro.ok("get", "/api/v1/dashboard"))
    assert "249.99" not in str(ro.ok("get", "/api/v1/warranties", params={"include_expired": True, "days": 3650}))
    # Members, administrators and the integration still see it.
    assert env.admin.ok("get", f"/api/v1/items/{item['id']}")["purchase_price"] == "199.99"
    assert env.admin.ok("get", f"/api/v1/items/{item['id']}")["ai_metadata"]["value_estimate"]["replacement"] == 300
    assert any("purchase_price" in (e["after"] or {}) for e in env.admin.ok("get", "/api/v1/history")["events"])
    assert env.integration().ok("get", "/api/v1/items")["items"][0]["purchase_price"] == "199.99"


def test_read_only_inventory_report_has_no_value(tmp_path):
    env = Env(tmp_path, read_only_users=["casey"])
    _valued(env)
    ro = env.user("u-casey", "Casey Lakeview")
    rep = ro.ok("get", "/api/v1/reports/inventory")
    assert rep["count"] == 1 and rep["values_hidden"] is True
    assert rep["total_value"] is None and rep["groups"][0]["value"] is None
    row = rep["rows"][0]
    assert row["unit_price"] is None and row["value"] is None and row["estimated_value"] is None
    body = ro.ok("get", "/api/v1/reports/inventory.csv").content.decode("utf-8-sig")
    header = next(csv.reader(io.StringIO(body)))
    assert "Price each" not in header and not any(h.startswith("Value") or h.startswith("AI estimate") for h in header)
    assert "199.99" not in body and "300" not in body
    from openpyxl import load_workbook

    wb = load_workbook(io.BytesIO(ro.ok("get", "/api/v1/reports/inventory.xlsx").content))
    cells = [str(c) for ws in wb.worksheets for row in ws.iter_rows(values_only=True) for c in row]
    assert "199.99" not in cells and 199.99 not in cells and "Price each" not in cells
    # An administrator gets the full report.
    full = env.admin.ok("get", "/api/v1/reports/inventory")
    assert full["total_value"] == "199.99" and "values_hidden" not in full
    assert "Price each" in env.admin.ok("get", "/api/v1/reports/inventory.csv").content.decode("utf-8-sig")


def test_read_only_claim_pack_worth_fixing_and_value_sort(tmp_path):
    env = Env(tmp_path, read_only_users=["casey"])
    item = _valued(env)
    env.admin.item("Anvil", category="Tools", purchase_price="999.00")
    ro = env.user("u-casey", "Casey Lakeview")
    assert ro.get(f"/api/v1/items/{item['id']}/claim-pack.zip").status_code == 403
    assert ro.get(f"/api/v1/items/{item['id']}/worth-fixing", params={"repair_cost": "50"}).status_code == 403
    assert env.admin.get(f"/api/v1/items/{item['id']}/claim-pack.zip").status_code == 200
    # Sorting by value would reveal the order of values: read-only gets name order.
    names = [i["name"] for i in ro.ok("get", "/api/v1/items", params={"sort": "value"})["items"]]
    assert names == ["Anvil", "Drill"]
    by_value = [i["name"] for i in env.admin.ok("get", "/api/v1/items", params={"sort": "value"})["items"]]
    assert by_value == ["Anvil", "Drill"]
    env.admin.ok("patch", f"/api/v1/items/{item['id']}", json={"purchase_price": "5000"})
    assert [i["name"] for i in env.admin.ok("get", "/api/v1/items", params={"sort": "value"})["items"]] == ["Drill", "Anvil"]
    assert [i["name"] for i in ro.ok("get", "/api/v1/items", params={"sort": "value"})["items"]] == ["Anvil", "Drill"]
    ids = ro.ok("get", "/api/v1/items/ids", params={"sort": "value"})["ids"]
    assert ids == [i["id"] for i in ro.ok("get", "/api/v1/items", params={"sort": "name"})["items"]]


# ---------------------------------------------------------------------------
# BUG-002: a stored username (maybe a display name from the old integration)
# never counts on its own; BUG-003: set_user_role uses resolve_actor's rule


def _api_user(env: Env, ha_id: str, **headers):
    return env.integration(**{"X-Remote-User-Id": ha_id, **headers})


def test_stored_username_does_not_match_without_this_requests_username(env):
    """Container/Core, no Home Assistant access: only this request's username counts."""
    env.settings.admin_users.append("morgan")
    # As a pre-0.45.0 integration did: a display name the person chose, sent as the username.
    old = _api_user(env, "u-alex", **{"X-Remote-User-Name": "morgan"})
    assert old.ok("get", "/api/v1/me")["role"] == "admin"
    # The 0.45.0 integration sends no username for this account: the stored "morgan" doesn't count.
    assert _api_user(env, "u-alex").ok("get", "/api/v1/me")["role"] == "member"


def test_upgrade_marks_customer_history_and_keeps_usernames(tmp_path):
    from alembic import command
    from sqlalchemy import text

    from home_inventory_server.db import Database, alembic_config, run_migrations

    url = f"sqlite:///{tmp_path / 'old.sqlite3'}"
    db = Database(url)
    cfg = alembic_config(url)
    t = "2026-11-01 10:00:00"
    with db.engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "0018")
    with db.engine.begin() as c:
        c.execute(text("INSERT INTO users (ha_user_id, username, display_name, ha_is_admin, first_seen, last_seen) VALUES "
                       "('u-alex', 'morgan', 'Morgan', 0, :t, :t), ('integration', 'integration', 'Home Assistant', 0, :t, :t)"),
                  {"t": t})
        c.execute(text("INSERT INTO customers (id, name, created_at, updated_at) VALUES (1, 'Pat Lakeview', :t, :t)"), {"t": t})
        c.execute(text("INSERT INTO products (id, name, identification_status, created_at, updated_at) VALUES "
                       "(1, 'Pats chainsaw', 'manual', :t, :t), (2, 'Rake', 'manual', :t, :t)"), {"t": t})
        c.execute(text("INSERT INTO items (id, product_id, quantity, status, created_at, updated_at) VALUES "
                       "(1, 1, 1, 'stored', :t, :t), (2, 2, 1, 'stored', :t, :t)"), {"t": t})
        c.execute(text("INSERT INTO item_owners (item_id, customer_id, since) VALUES (1, 1, '2026-11-01')"))
        ev = "INSERT INTO history_events (ts, action, entity_type, entity_id, summary) VALUES (:t, :a, :e, :i, :s)"
        for a, e, i, summary in [
                ("created", "item", 1, "x"), ("created", "item", 2, "x"), ("updated", "product", 1, "x"),
                ("owner_set", "item", 9, "Pats hedge trimmer belongs to customer Pat Lakeview"),
                ("purged", "item", 9, "Permanently deleted Pats hedge trimmer"), ("created", "item", 9, "x"),
                ("repair_opened", "item", 10, "R-0001: Pats old mower received from Pat Lakeview"),
                ("purged", "item", 10, "Permanently deleted Pats old mower"),
                ("purged", "item", 11, "Permanently deleted Gone thing")]:
            c.execute(text(ev), {"t": t, "a": a, "e": e, "i": i, "s": summary})
        # Inventory-check entries; items 9, 10 and 11 were permanently deleted (item_id NULL).
        c.execute(text("INSERT INTO verification_sessions (id, scope_type, scope_id, scope_label, started_at) "
                       "VALUES (1, 'location', 1, 'Shed', :t)"), {"t": t})
        for item_id, name in [(1, "Pats chainsaw"), (2, "Rake"), (None, "Pats hedge trimmer"),
                              (None, "Pats old mower"), (None, "Gone thing")]:
            c.execute(text("INSERT INTO verification_entries (session_id, item_id, item_name, result, checked_at) "
                           "VALUES (1, :i, :n, 'present', :t)"), {"i": item_id, "n": name, "t": t})
    run_migrations(db.engine, None, None)
    with db.engine.connect() as c:
        users = dict(c.execute(text("SELECT ha_user_id, username FROM users")).fetchall())
        flags = {(a, e, i): bool(f) for a, e, i, f in c.execute(text(
            "SELECT action, entity_type, entity_id, customer FROM history_events"))}
        checks = {n: bool(f) for n, f in c.execute(text("SELECT item_name, customer FROM verification_entries"))}
    db.dispose()
    # A stored username no longer grants a role on its own, so it is kept.
    assert users == {"u-alex": "morgan", "integration": "integration"}
    assert flags == {("created", "item", 1): True, ("created", "item", 2): False, ("updated", "product", 1): True,
                     # Item 9 was purged, but its owner_set entry says it was customer equipment.
                     ("owner_set", "item", 9): True, ("purged", "item", 9): True, ("created", "item", 9): True,
                     ("repair_opened", "item", 10): True, ("purged", "item", 10): True,
                     ("purged", "item", 11): False}
    # FIX-003: entries for deleted items are marked when a marked entry names the item.
    assert checks == {"Pats chainsaw": True, "Rake": False, "Pats hedge trimmer": True, "Pats old mower": True,
                      "Gone thing": False}


def test_read_only_username_still_restricts_on_id_only_requests(env):
    """FIX-001: no directory; the username header once, then voice/service calls with the id only."""
    env.settings.read_only_users.append("jordan")
    jordan = _api_user(env, "u-jordan", **{"X-Remote-User-Name": "jordan"})
    assert jordan.ok("get", "/api/v1/me")["role"] == "read_only"
    assert jordan.post("/api/v1/locations", json={"name": "Attic"}).status_code == 403
    bare = _api_user(env, "u-jordan")
    me = bare.ok("get", "/api/v1/me")
    assert me["role"] == "read_only" and me["can_edit"] is False
    assert bare.post("/api/v1/locations", json={"name": "Attic"}).status_code == 403
    assert "Attic" not in str(env.admin.ok("get", "/api/v1/locations"))


def _flaky_ha_env(tmp_path, monkeypatch, users, **settings):
    """Home Assistant can be asked, and can go down (``state["down"]``)."""
    from home_inventory_server import auth as auth_mod

    state = {"down": False}

    def fake_ws(_settings, message):
        if state["down"]:
            raise RuntimeError("Home Assistant is down")
        return list(users)

    monkeypatch.setattr(auth_mod, "_ws_call", fake_ws)
    e = Env(tmp_path, supervisor_token="sup", **settings)

    def go_down():
        state["down"] = True
        e.state.admin_directory._fetched = None  # read again now

    return e, go_down


def test_stored_admin_username_does_not_make_id_only_requests_admin(env):
    """FIX-001/FIX-007, no directory: a username stored from an earlier request never grants admin."""
    env.settings.admin_users.append("morgan")
    assert _api_user(env, "u-morgan", **{"X-Remote-User-Name": "morgan"}).ok("get", "/api/v1/me")["role"] == "admin"
    bare = _api_user(env, "u-morgan")
    assert bare.ok("get", "/api/v1/me")["role"] == "member"
    assert bare.get("/api/v1/users").status_code == 403


def test_stored_admin_username_does_not_grant_admin_during_an_outage(tmp_path, monkeypatch):
    """FIX-001/FIX-007, directory configured: during an outage only the stored admin flag counts."""
    users = [{"id": "u-admin", "name": "Alex Admin", "username": "alex", "is_owner": True},
             {"id": "u-morgan", "name": "Morgan", "username": "morgan"},
             {"id": "u-jordan", "name": "Jordan", "username": "jordan"},
             {"id": "u-sam", "name": "Sam", "username": "sam", "group_ids": ["system-admin"]}]
    e, go_down = _flaky_ha_env(tmp_path, monkeypatch, users, admin_users=["morgan"], read_only_users=["jordan"])
    assert _api_user(e, "u-morgan").ok("get", "/api/v1/me")["role"] == "admin"  # Home Assistant confirms "morgan"
    assert _api_user(e, "u-jordan").ok("get", "/api/v1/me")["role"] == "read_only"
    assert _api_user(e, "u-sam").ok("get", "/api/v1/me")["role"] == "admin"  # a Home Assistant administrator
    go_down()
    assert _api_user(e, "u-morgan").ok("get", "/api/v1/me")["role"] == "member"
    # ...even when the request forwards the username.
    assert _api_user(e, "u-morgan", **{"X-Remote-User-Name": "morgan"}).ok("get", "/api/v1/me")["role"] == "member"
    # The stored username still restricts, and the stored admin flag still counts.
    jordan = _api_user(e, "u-jordan")
    assert jordan.ok("get", "/api/v1/me")["role"] == "read_only"
    assert jordan.post("/api/v1/locations", json={"name": "Attic"}).status_code == 403
    assert _api_user(e, "u-sam").ok("get", "/api/v1/me")["role"] == "admin"


def test_own_automatic_role_check_agrees_with_resolve_actor_during_an_outage(tmp_path, monkeypatch):
    """FIX-001: set_user_role's own-role check uses the same rule as resolve_actor."""
    users = [{"id": "u-admin", "name": "Alex Admin", "username": "alex", "is_owner": True},
             {"id": "u-morgan", "name": "Morgan", "username": "morgan"}]
    e, go_down = _flaky_ha_env(tmp_path, monkeypatch, users, admin_users=["morgan"])
    morgan = _api_user(e, "u-morgan")
    me = morgan.ok("get", "/api/v1/me")
    assert me["role"] == "admin"
    morgan.ok("patch", f"/api/v1/users/{me['id']}", json={"role": None})  # automatic keeps admin
    e.admin.ok("patch", f"/api/v1/users/{me['id']}", json={"role": "admin"})
    go_down()
    # During the outage "morgan" isn't confirmed: automatic would be member, so it's refused.
    assert morgan.ok("get", "/api/v1/me")["role"] == "admin"  # the override
    assert morgan.patch(f"/api/v1/users/{me['id']}", json={"role": None}).status_code == 409
    assert morgan.ok("get", "/api/v1/me")["role"] == "admin"


def test_own_automatic_role_uses_the_same_username_rule_as_resolve_actor(env):
    """API channel, no directory: Morgan, listed by username, may set their own role to automatic."""
    env.settings.admin_users.append("morgan")
    morgan = _api_user(env, "u-morgan", **{"X-Remote-User-Name": "morgan"})
    me = morgan.ok("get", "/api/v1/me")
    assert me["role"] == "admin"
    morgan.ok("patch", f"/api/v1/users/{me['id']}", json={"role": None})
    assert morgan.ok("get", "/api/v1/me")["role"] == "admin"
    # Without the username this request isn't matched, so "automatic" would drop admin: refused.
    env.admin.ok("patch", f"/api/v1/users/{me['id']}", json={"role": "admin"})
    bare = _api_user(env, "u-morgan")
    assert bare.patch(f"/api/v1/users/{me['id']}", json={"role": None}).status_code == 409


# ---------------------------------------------------------------------------
# SEC-002 / SEC-003: customer equipment stays hidden after it's permanently deleted


def _customer_drill(env: Env) -> dict:
    u = env.admin
    c = u.ok("post", "/api/v1/customers", json={"name": "Pat Lakeview"})
    shed = u.location("Shed")
    eq = u.ok("post", f"/api/v1/customers/{c['id']}/equipment", json={"name": "Pats secret chainsaw", "location_id": shed["id"]})
    return {"id": eq["id"], "shed": shed}


def _viewer(env: Env):
    v = env.user("u-view", "Val Viewer")
    uid = v.ok("get", "/api/v1/me")["id"]
    env.admin.ok("patch", f"/api/v1/users/{uid}", json={"role": "read_only"})
    return v


def test_customer_history_stays_hidden_after_purge(env):
    eq = _customer_drill(env)
    env.admin.ok("patch", f"/api/v1/items/{eq['id']}", json={"notes": "chain blunt"})
    v = _viewer(env)
    assert "secret" not in str(v.ok("get", "/api/v1/history", params={"limit": 200}))
    env.admin.ok("delete", f"/api/v1/items/{eq['id']}")
    env.admin.ok("delete", f"/api/v1/trash/items/{eq['id']}")
    assert "secret" not in str(v.ok("get", "/api/v1/history", params={"limit": 200}))
    assert v.ok("get", "/api/v1/history", params={"entity_type": "item", "entity_id": eq["id"]})["events"] == []
    assert "secret" not in str(env.integration().ok("get", "/api/v1/history", params={"limit": 200}))
    # The administrator still sees it all.
    assert "Permanently deleted Pats secret chainsaw" in str(env.admin.ok("get", "/api/v1/history", params={"limit": 200}))


def test_history_written_before_the_owner_was_set_is_hidden(env):
    u = env.admin
    item = u.item("Borrowed hedge trimmer")
    c = u.ok("post", "/api/v1/customers", json={"name": "Sam Hillcrest"})
    u.ok("post", f"/api/v1/items/{item['id']}/owner", json={"customer_id": c["id"], "confirm": True})
    v = _viewer(env)
    assert "hedge" not in str(v.ok("get", "/api/v1/history", params={"limit": 200}))


def test_inventory_check_hides_customer_equipment_names(env):
    eq = _customer_drill(env)
    u = env.admin
    garage = u.location("Garage")
    u.item("Wheelbarrow", location_id=garage["id"])
    s = u.ok("post", "/api/v1/verifications", json={"location_id": garage["id"]}, expected=201)
    u.ok("post", f"/api/v1/verifications/{s['id']}/found-here", json={"item_id": eq["id"], "move": False})
    assert "secret" in str(u.ok("get", f"/api/v1/verifications/{s['id']}"))
    v = _viewer(env)
    assert "secret" not in str(v.ok("get", f"/api/v1/verifications/{s['id']}"))
    u.ok("delete", f"/api/v1/items/{eq['id']}")
    u.ok("delete", f"/api/v1/trash/items/{eq['id']}")
    assert "secret" not in str(v.ok("get", f"/api/v1/verifications/{s['id']}"))
    assert "secret" not in str(v.ok("get", "/api/v1/verifications"))


def test_inventory_check_entry_of_a_deleted_household_item_stays_visible(env):
    """FIX-003: only marked entries without an item are hidden from read-only users."""
    u = env.admin
    garage, shed = u.location("Garage"), u.location("Shed")
    u.item("Wheelbarrow", location_id=garage["id"])
    ladder = u.item("Step ladder", location_id=shed["id"])
    s = u.ok("post", "/api/v1/verifications", json={"location_id": garage["id"]}, expected=201)
    u.ok("post", f"/api/v1/verifications/{s['id']}/found-here", json={"item_id": ladder["id"], "move": False})
    u.ok("delete", f"/api/v1/items/{ladder['id']}")
    u.ok("delete", f"/api/v1/trash/items/{ladder['id']}")
    v = _viewer(env)
    assert "Step ladder" in str(v.ok("get", f"/api/v1/verifications/{s['id']}"))


# ---------------------------------------------------------------------------
# SEC-001: attachments are only served inline with the types the App stores


def _backup_with_attachment(env: Env, mime: str, stored: str) -> bytes:
    import sqlite3
    import zipfile

    from tests.test_backup_security import _export, _rebuild

    archive = _export(env)
    db_path = env.settings.data_dir / "crafted.sqlite3"
    db_path.write_bytes(zipfile.ZipFile(io.BytesIO(archive)).read("inventory.sqlite3"))
    con = sqlite3.connect(db_path)
    con.execute("INSERT INTO attachments (kind, stored_path, mime_type, size_bytes, sha256, created_at) "
                "VALUES ('document', ?, ?, 10, 'x', '2026-11-01 10:00:00')", (stored, mime))
    con.commit()
    con.close()
    return _rebuild(archive, db_bytes=db_path.read_bytes(), add=[(f"media/{stored}", b"<script>alert(1)</script>")])


@pytest.mark.parametrize(("mime", "stored"), [
    ("text/html", "aa/aa0123456789abcdef0123456789abcd.pdf"),
    ("text/javascript", "aa/aa0123456789abcdef0123456789abcd.pdf"),
    ("application/pdf", "aa/evil.html"),
    ("image/svg+xml", "aa/aa0123456789abcdef0123456789abcd.jpg"),
])
def test_restore_refuses_attachments_the_app_would_not_store(env, mime, stored):
    from tests.test_backup_security import _locations, _restore

    data = _backup_with_attachment(env, mime, stored)
    env.admin.location("Garage")
    r = _restore(env, data)
    assert r.status_code == 422, r.text
    assert "Garage" in str(_locations(env))  # nothing restored


def test_restore_keeps_ordinary_attachments(env):
    from tests.test_backup_security import _restore

    att = env.admin.upload(kind="photo")
    data = _backup_with_attachment(env, "application/pdf", "bb/bb0123456789abcdef0123456789abcd.pdf")
    assert _restore(env, data).status_code == 200
    assert env.admin.get(f"/api/v1/attachments/{att['id']}/file").status_code == 200


def test_other_stored_types_are_served_as_downloads(env):
    from home_inventory_server.models import Attachment

    att = env.admin.upload(kind="photo")
    with env.state.db.SessionLocal() as db:
        db.get(Attachment, att["id"]).mime_type = "text/html"
        db.commit()
    r = env.admin.get(f"/api/v1/attachments/{att['id']}/file")
    assert r.headers["content-type"] == "application/octet-stream"
    assert r.headers["content-disposition"].startswith("attachment")
    assert r.headers["content-security-policy"] == "sandbox"
    # The App's own types are still shown inline.
    pdf = env.admin.upload(b"%PDF-1.4\n%%EOF\n", kind="document", filename="manual.pdf")
    r = env.admin.get(f"/api/v1/attachments/{pdf['id']}/file")
    assert r.headers["content-type"] == "application/pdf" and r.headers["content-disposition"].startswith("inline")


# ---------------------------------------------------------------------------
# SEC-005: short codes of a non-product symbology never become GTINs


@pytest.mark.parametrize("code", ["123456", "1234567", "12345678901"])
@pytest.mark.parametrize("fmt", ["code_128", "qr_code", "data_matrix", "code_39"])
def test_short_non_product_codes_are_not_gtins(code, fmt):
    from home_inventory_server.services import gtin

    bc = gtin.parse(code, fmt)
    assert bc.gtin14 is None and bc.symbology == "other"


@pytest.mark.parametrize("fmt", [None, "upc_a", "ean_13", "itf"])
def test_short_codes_still_read_as_products_without_a_non_product_symbology(fmt):
    from home_inventory_server.services import gtin

    assert gtin.parse("12345678901", fmt).gtin14 == "00123456789012"
    assert gtin.parse("0123456", "upc_e").gtin14 is not None


def test_code_128_serial_never_goes_online(tmp_path):
    calls = []
    e = Env(tmp_path, barcode_providers=[("fake", lambda code, timeout: calls.append(code))])
    e.admin.ok("post", "/api/v1/barcode/lookup", json={"code": "12345678901", "format": "code_128"})
    e.admin.ok("post", "/api/v1/barcode/lookup", json={"code": "123456", "format": "qr_code"})
    assert calls == []
    e.state.db.dispose()


@pytest.mark.parametrize("hint", ["manual", "unknown", "MANUAL", "rss_14", ""])
def test_typed_or_unknown_hint_counts_as_no_hint(hint):
    """FIX-004: a number typed into the scanner ("manual") is read like one with no symbology."""
    from home_inventory_server.services import gtin

    assert gtin.parse("425261", hint).gtin14 == gtin.parse("425261", None).gtin14 == "00042100005264"
    assert gtin.parse("03600029145", hint).gtin14 == "00036000291452"


def test_typed_short_upc_is_looked_up(tmp_path):
    """FIX-004: Scanner.tsx sends format "manual" for a typed number."""
    calls = []
    e = Env(tmp_path, barcode_providers=[("fake", lambda code, timeout: calls.append(code))])
    e.admin.ok("post", "/api/v1/barcode/lookup", json={"code": "425261", "format": "manual"})
    e.admin.ok("post", "/api/v1/barcode/lookup", json={"code": "03600029145", "format": "manual"})
    assert "0042100005264" in calls and "0036000291452" in calls
    e.state.db.dispose()


@pytest.mark.parametrize("code", ["12345670", "012345678905", "4006381333931", "10012345678902", "96385074"])
@pytest.mark.parametrize("fmt", ["code_128", "code_39", "code_93", "codabar", "qr_code", "data_matrix", "aztec",
                                 "pdf417", "pdf_417", "CODE_128"])
def test_no_length_is_a_gtin_in_a_non_product_symbology(code, fmt):
    """FIX-005: a serial number whose last digit happens to be a valid check digit stays at home."""
    from home_inventory_server.services import gtin

    assert gtin.is_valid_gs1(code)
    bc = gtin.parse(code, fmt)
    assert bc.gtin14 is None and bc.symbology == "other"
    assert gtin.parse(code, None).gtin14 is not None  # the same number, typed or from a product barcode


def test_code_128_number_with_a_valid_check_digit_never_goes_online(tmp_path):
    calls = []
    e = Env(tmp_path, barcode_providers=[("fake", lambda code, timeout: calls.append(code))])
    e.admin.ok("post", "/api/v1/barcode/lookup", json={"code": "12345670", "format": "code_128"})
    e.admin.ok("post", "/api/v1/barcode/lookup", json={"code": "4006381333931", "format": "qr_code"})
    assert calls == []
    e.state.db.dispose()


# ---------------------------------------------------------------------------
# SEC-007: every AI request counts against the person's AI limit


def test_rate_limiter_counts_a_cost_or_refuses_it_all():
    from fastapi import HTTPException

    from home_inventory_server.limits import RateLimiter

    rl = RateLimiter({"ai": (5, 60.0)})
    rl.check(1, "ai", cost=3)
    with pytest.raises(HTTPException):
        rl.check(1, "ai", cost=3)
    rl.check(1, "ai", cost=2)
    with pytest.raises(HTTPException):
        rl.check(1, "ai")
    with pytest.raises(HTTPException):
        RateLimiter({"ai": (2, 60.0)}).check(1, "ai", cost=3)


def test_checklist_pages_each_count_against_the_ai_limit(tmp_path, monkeypatch):
    from home_inventory_server.services import container_checklist as cl
    from tests.conftest import FakeProvider, jpeg_bytes

    fake = FakeProvider()
    env = Env(tmp_path, ai_provider=fake)
    env.state.rate_limiter.limits["ai"] = (2, 60.0)
    box = env.admin.container("Box", "1")
    monkeypatch.setattr(cl, "page_images", lambda data, mime: [jpeg_bytes()] * 3)
    r = env.admin.post(f"/api/v1/containers/{box['id']}/checklist/read", files={"file": ("p.pdf", b"%PDF-1.4", "application/pdf")})
    assert r.status_code == 429 and fake.calls == []


def test_link_import_ai_fallback_counts_in_the_ai_bucket(tmp_path, monkeypatch):
    from home_inventory_server.services import weblink
    from tests.conftest import FakeProvider

    page = b"<html><head><title>Garden rake</title></head><body><h1>Garden rake</h1><p>A sturdy rake.</p></body></html>"
    monkeypatch.setattr(weblink, "fetch", lambda url, max_bytes, accept: (page, "text/html", url))
    fake = FakeProvider()
    env = Env(tmp_path, ai_provider=fake)
    env.state.rate_limiter.limits["ai"] = (1, 60.0)
    fake.responses.append({"name": "Garden rake", "manufacturer": None, "model_number": None, "category": None,
                           "description": None})
    uid = env.admin.ok("get", "/api/v1/me")["id"]
    env.admin.ok("post", "/api/v1/link/import", json={"url": "https://shop.example.com/rake", "download_image": False})
    assert len(fake.calls) == 1
    assert len(env.state.rate_limiter._hits[(uid, "ai")]) == 1
    # Over the AI limit, the import still works from the page alone, without AI.
    env.admin.ok("post", "/api/v1/link/import", json={"url": "https://shop.example.com/rake", "download_image": False})
    assert len(fake.calls) == 1


# ---------------------------------------------------------------------------
# Read-only requests were ~50x slower: the privacy criteria (with their table
# aliases) were rebuilt for every query.


def test_privacy_criteria_are_built_once():
    from home_inventory_server import privacy

    assert privacy._criteria() is privacy._criteria()


def test_read_only_dashboard_is_not_much_slower_than_an_administrators(env):
    import time

    u = env.admin
    shed = u.location("Shed")
    for n in range(15):
        u.item(f"Thing {n}", location_id=shed["id"], quantity=2)
    v = _viewer(env)

    def best(client) -> float:
        times = []
        for _ in range(3):
            t = time.perf_counter()
            client.ok("get", "/api/v1/dashboard")
            times.append(time.perf_counter() - t)
        return min(times)

    admin, viewer = best(u), best(v)
    assert viewer < max(admin * 6, 0.25), (admin, viewer)


# ---------------------------------------------------------------------------
# FIX-006: what service work cost is value too


def test_read_only_service_history_has_no_costs(tmp_path):
    import pypdf

    env = Env(tmp_path, read_only_users=["casey"])
    u = env.admin
    mower = u.item("Lakeview push mower")
    u.ok("put", f"/api/v1/items/{mower['id']}/equipment", json={"preset": "lawn_mower", "current_hours": 10})
    filt = u.item("Mower air filter", quantity=3, purchase_price="12.00")
    u.ok("post", f"/api/v1/items/{mower['id']}/service-events", json={
        "title": "New air filter", "labor_cost": "30.00",
        "parts": [{"description": "Air filter", "item_id": filt["id"], "quantity": "1", "deduct_stock": True},
                  {"description": "Spark plug", "quantity": "2", "unit_cost": "4.50"}]}, expected=201)
    full = u.ok("get", f"/api/v1/items/{mower['id']}/maintenance")["history"][0]
    assert [p["unit_cost"] for p in full["parts"]] == [12.0, 4.5]
    assert full["parts_cost"] == 21.0 and full["labor_cost"] == 30.0
    assert u.ok("get", f"/api/v1/equipment/{mower['id']}")["costs"] == {"services": 1, "labor": 30.0, "parts": 21.0, "total": 51.0}
    assert u.ok("get", "/api/v1/maintenance/reports/history")["total_cost"] == 51.0

    ro = env.user("u-casey", "Casey Lakeview")
    assert ro.ok("get", "/api/v1/me")["role"] == "read_only"
    hist = ro.ok("get", f"/api/v1/items/{mower['id']}/maintenance")["history"][0]
    assert [p["unit_cost"] for p in hist["parts"]] == [None, None]
    assert hist["parts_cost"] is None and hist["labor_cost"] is None
    assert [p["description"] for p in hist["parts"]] == ["Air filter", "Spark plug"]  # the work itself is shown
    hub = ro.ok("get", f"/api/v1/equipment/{mower['id']}")
    assert hub["costs"] == {"services": 1, "labor": None, "parts": None, "total": None}
    assert all(e["parts_cost"] is None and e["labor_cost"] is None for e in hub["recent"])
    assert hub["last_completed"]["parts"][0]["unit_cost"] is None
    rep = ro.ok("get", "/api/v1/maintenance/reports/history")
    assert rep["total_cost"] is None and rep["events"][0]["parts_cost"] is None
    dash = ro.ok("get", "/api/v1/maintenance/dashboard")
    assert all(e["labor_cost"] is None and e["parts_cost"] is None for e in dash["recent"])
    for body in (hist, hub, rep, dash):
        assert "12.0" not in str(body) and "4.5" not in str(body) and "30.0" not in str(body)
    pdf = ro.ok("get", f"/api/v1/items/{mower['id']}/service-history.pdf").content
    text = "".join(page.extract_text() for page in pypdf.PdfReader(io.BytesIO(pdf)).pages)
    assert "New air filter" in text and "12.00" not in text and "12.0" not in text and "30.00" not in text
