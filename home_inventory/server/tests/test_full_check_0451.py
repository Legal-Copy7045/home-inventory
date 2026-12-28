"""Fixes from the full check of 0.45.1."""

from __future__ import annotations

import io
import logging
import struct
import zlib

import httpx
import pytest
from PIL import Image

from tests.conftest import jpeg_bytes
from tests.test_customers import _customer, _job
from tests.test_parts import _equipment, _line, _set, _task


def _events(env, kind):
    return [m for m in env.state.bus.recent if m["type"] == kind]


def test_low_stock_never_names_customer_equipment(env):
    u = env.admin
    c = _customer(u)
    saw = u.ok("post", f"/api/v1/customers/{c['id']}/equipment", json={"name": "Pat's chainsaw"})
    u.ok("patch", f"/api/v1/items/{saw['id']}", json={"min_quantity": 2})
    assert "Pat's" not in str(_events(env, "low_stock"))
    u.item("Cable ties", quantity=1, min_quantity=5)  # household stock still says so
    assert any("Cable ties" in str(m) for m in _events(env, "low_stock"))


def test_part_of_a_lent_item_cannot_be_moved(env):
    u = env.admin
    shed = u.location("Shed")
    chairs = u.item("Chair", quantity=3)
    u.ok("post", f"/api/v1/items/{chairs['id']}/loan", json={"borrower": "Jordan"})
    r = u.post(f"/api/v1/items/{chairs['id']}/move", json={"location_id": shed["id"], "quantity": 1})
    assert r.status_code == 409 and "lent" in r.json()["detail"]
    assert len(u.ok("get", "/api/v1/items?q=Chair")["items"]) == 1


def test_merge_keeps_maintenance_parts_and_reserved_stock(env):
    u = env.admin
    mower = _equipment(u, "Mower")
    keep, other = u.item("Oil filter", quantity=1), u.item("Oil filtr", quantity=5)
    task = _task(u, mower, "Oil change", interval_days=30)
    _set(u, task, [{"product_id": other["product_id"], "quantity": 1}])
    for p in (keep, other):  # both fit the mower: one fitment is left
        u.ok("post", f"/api/v1/products/{mower['product_id']}/fitments", json={"part_product_id": p["product_id"], "role": "Oil filter"})
    job = _job(u, _customer(u))
    res = u.ok("post", f"/api/v1/repair-jobs/{job['id']}/reservations", json={"item_id": other["id"], "quantity": 2})["reservations"][0]
    u.ok("post", f"/api/v1/products/{keep['product_id']}/merge", json={"other_id": other["product_id"], "quantities": "sum"})
    assert _line(u.ok("get", "/api/v1/parts/readiness"), "Oil filter")["have"] > 0
    takes = u.ok("get", f"/api/v1/products/{mower['product_id']}/parts")["takes"]
    assert [t["role"] for t in takes if t["role"]] == ["Oil filter"]
    u.ok("post", f"/api/v1/reservations/{res['id']}/use")


@pytest.mark.parametrize("field", ["name"])
def test_an_empty_required_field_is_a_clear_refusal(env, field):
    u = env.admin
    box = u.container("Box")
    r = u.patch(f"/api/v1/containers/{box['id']}", json={field: None})
    assert r.status_code == 422 and "can't be empty" in r.json()["detail"], r.text
    assert u.ok("get", f"/api/v1/containers/{box['id']}")["name"] == "Box"


def test_uploads_are_refused_before_the_body_is_read(env):
    read = []

    def body():
        read.append(1)
        yield b"x" * 1024

    r = env.raw_api().post("/api/v1/backup/restore", content=body(), headers={"Content-Type": "multipart/form-data; boundary=x"})
    assert r.status_code == 401
    from home_inventory_server.auth import refuse_before_body
    scope = {"client": ("203.0.113.9", 1), "headers": []}
    assert refuse_before_body(env.state, "ingress", scope)[0] == 403
    ok = {"headers": [(b"authorization", f"Bearer {env.state.api_token}".encode())]}
    assert refuse_before_body(env.state, "api", ok) is None


def _huge_png():
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 60000, 60000, 8, 2, 0, 0, 0)) + chunk(b"IEND", b"")


@pytest.mark.parametrize("path", ["/api/v1/ai/identify-to-find", "/api/v1/ai/which-place"])
def test_ai_photos_take_only_the_usual_types(ai_env, path):
    tiff = io.BytesIO()
    Image.open(io.BytesIO(jpeg_bytes())).save(tiff, "TIFF")
    for data in (tiff.getvalue(), _huge_png()):
        assert ai_env.admin.post(path, files={"file": ("p", data)}).status_code == 415


def test_the_ai_key_never_reaches_the_log(caplog, monkeypatch, tmp_path):
    from home_inventory_server.ai.providers import _rejected, _unreachable
    from home_inventory_server.config import Settings

    key = "sk-made-up-key"
    with caplog.at_level(logging.WARNING):
        _rejected("openai", 401, f"bad key {key}", key)
        _unreachable("openai", httpx.LocalProtocolError(f"Illegal header value b'Bearer {key} '"))
    assert key not in caplog.text and "[key]" in caplog.text
    monkeypatch.setenv("HINV_AI_API_KEY", key + " \n")
    monkeypatch.setenv("HINV_DATA_DIR", str(tmp_path))
    load = getattr(Settings, "load", None) or getattr(Settings, "from_env", None)
    assert load().ai_api_key == key
