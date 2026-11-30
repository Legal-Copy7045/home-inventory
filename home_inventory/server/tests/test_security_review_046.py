"""Fixes from the security review: forwarded identity on the API port, unknown
users, your own automatic role, strict request bodies, the customer-message
purpose, the quick-photo AI limit, web-link limits and response headers."""

from __future__ import annotations

import asyncio
import typing

import httpx
import pytest
from fastapi.routing import APIRoute
from pydantic import BaseModel

from home_inventory_server import auth as auth_mod
from home_inventory_server.services import weblink
from home_inventory_server.services.weblink import LinkError
from tests.conftest import Env, jpeg_bytes
from tests.test_customers import _job

# ---------------------------------------------------------------- identity on the API port

HA_USERS = [
    {"id": "u-admin", "name": "Alex Admin", "username": "alex", "is_owner": True},
    {"id": "u-casey", "name": "Casey", "username": "casey"},
    # Jordan chose "Casey" as display name too: display names aren't unique.
    {"id": "u-jordan", "name": "Casey", "username": "jordan"},
    {"id": "u-morgan", "name": "Morgan", "username": "morgan"},
]


def _ha_env(tmp_path, monkeypatch, users=None, **settings):
    """The App can ask Home Assistant (as under the Supervisor)."""
    calls = []

    def fake_ws(_settings, message):
        calls.append(message["type"])
        if users is None:
            raise RuntimeError("Home Assistant is down")
        return list(users)

    monkeypatch.setattr(auth_mod, "_ws_call", fake_ws)
    e = Env(tmp_path, supervisor_token="sup", **settings)
    return e, calls


def _api_user(e, ha_id, **headers):
    return e.integration(**{"X-Remote-User-Id": ha_id, **headers})


def test_forwarded_username_never_grants_a_role_when_home_assistant_can_be_asked(tmp_path, monkeypatch):
    e, _ = _ha_env(tmp_path, monkeypatch, HA_USERS, admin_users=["casey"], read_only_users=["morgan"])
    # Jordan's request forwards Casey's username: still not Casey's role.
    jordan = _api_user(e, "u-jordan", **{"X-Remote-User-Name": "casey", "X-Remote-User-Display-Name": "Casey"})
    assert jordan.ok("get", "/api/v1/me")["role"] == "member"
    # ...and forwarding another name doesn't take Morgan out of read-only.
    morgan = _api_user(e, "u-morgan", **{"X-Remote-User-Name": "sam"})
    assert morgan.ok("get", "/api/v1/me")["role"] == "read_only"
    # The real Casey matches by the username Home Assistant reports.
    assert _api_user(e, "u-casey").ok("get", "/api/v1/me")["role"] == "admin"


def test_role_lists_match_by_id_when_home_assistant_reports_no_username(tmp_path, monkeypatch):
    users = [{"id": "u-admin", "name": "Alex", "is_owner": True}, {"id": "u-sam", "name": "Sam"}]
    e, _ = _ha_env(tmp_path, monkeypatch, users, admin_users=["sam"], read_only_users=["u-sam"])
    sam = _api_user(e, "u-sam", **{"X-Remote-User-Name": "sam"})
    assert sam.ok("get", "/api/v1/me")["role"] == "read_only"  # by id; the forwarded "sam" counts for nothing


def test_container_install_without_home_assistant_access_still_uses_the_forwarded_username(env):
    """Container/Core with no HINV_HA_URL: only the integration can say who it is."""
    env.settings.admin_users.append("casey")
    casey = _api_user(env, "u-casey", **{"X-Remote-User-Name": "casey"})
    assert casey.ok("get", "/api/v1/me")["role"] == "admin"


def test_unknown_user_id_is_not_an_administrator_when_home_assistant_answers(tmp_path, monkeypatch):
    e, calls = _ha_env(tmp_path, monkeypatch, HA_USERS)
    ghost = _api_user(e, "u-ghost", **{"X-Remote-User-Is-Admin": "true"})
    assert ghost.ok("get", "/api/v1/me")["role"] == "member"


def test_unknown_id_reads_the_list_again_once(tmp_path, monkeypatch):
    users = list(HA_USERS)
    e, calls = _ha_env(tmp_path, monkeypatch, users)
    d = e.state.admin_directory
    assert d.is_admin("u-admin") is True
    n = len(calls)
    assert d.is_admin("u-new") is False and len(calls) == n  # just read: no second read straight away
    users.append({"id": "u-new", "name": "Sam", "is_owner": True})
    d._fetched -= d.UNKNOWN_REFRESH + 1
    assert d.is_admin("u-new") is True and len(calls) == n + 1  # someone new: read once more
    assert d.is_admin("u-other") is False and len(calls) == n + 1


def test_forwarded_admin_flag_ignored_during_an_outage(tmp_path, monkeypatch):
    e, _ = _ha_env(tmp_path, monkeypatch, None)  # configured, but Home Assistant is down
    ghost = _api_user(e, "u-ghost", **{"X-Remote-User-Is-Admin": "true", "X-Remote-User-Name": "alex"})
    assert ghost.ok("get", "/api/v1/me")["role"] == "member"


# ---------------------------------------------------------------- your own role


def test_admin_cannot_set_own_role_to_automatic_when_that_drops_admin(env):
    sam = env.user("u-sam", "Sam Member")
    sam_id = sam.ok("get", "/api/v1/me")["id"]
    env.admin.ok("patch", f"/api/v1/users/{sam_id}", json={"role": "admin"})
    assert sam.ok("get", "/api/v1/me")["role"] == "admin"
    r = sam.patch(f"/api/v1/users/{sam_id}", json={"role": None})
    assert r.status_code == 409
    assert sam.ok("get", "/api/v1/me")["role"] == "admin"
    # Alex is listed in admin_users, so "automatic" still makes Alex an administrator.
    me = env.admin.ok("get", "/api/v1/me")
    env.admin.ok("patch", f"/api/v1/users/{me['id']}", json={"role": None})
    assert env.admin.ok("get", "/api/v1/me")["role"] == "admin"
    # Setting someone else's role to automatic is unaffected.
    env.admin.ok("patch", f"/api/v1/users/{sam_id}", json={"role": None})
    assert sam.ok("get", "/api/v1/me")["role"] == "member"


# ---------------------------------------------------------------- request bodies


def _models(tp, seen):
    """Pydantic models named by a type annotation, nested ones included."""
    if isinstance(tp, type) and issubclass(tp, BaseModel):
        if tp not in seen:
            seen.add(tp)
            for f in tp.model_fields.values():
                _models(f.annotation, seen)
        return
    for arg in typing.get_args(tp):
        _models(arg, seen)


def _route_body_types():
    import importlib
    import pkgutil

    import home_inventory_server.api as api_pkg

    for m in pkgutil.iter_modules(api_pkg.__path__):
        router = importlib.import_module(f"{api_pkg.__name__}.{m.name}").router
        for r in router.routes:
            if isinstance(r, APIRoute):
                for p in r.dependant.body_params:
                    yield r, p


def test_every_route_body_model_forbids_unknown_fields():
    checked = set()
    for route, param in _route_body_types():
        ann = param.field_info.annotation
        origin = typing.get_origin(ann) or ann
        assert origin is not dict and ann is not typing.Any, f"{route.path}: raw {ann} body, give it a model"
        _models(ann, checked)
    assert len(checked) > 50, "found too few request models"
    loose = sorted(m.__qualname__ for m in checked if m.model_config.get("extra") != "forbid")
    assert not loose, f"request models accepting unknown fields: {loose}"


def test_unknown_fields_are_refused(env):
    box = env.admin.container("Morgan's box")
    assert env.admin.post("/api/v1/qr/resolve", json={"text": box["qr_code"], "extra": 1}).status_code == 422
    assert env.admin.post("/api/v1/ai/identify-item", json={"attachment_id": 1, "x": 1}).status_code == 422
    assert env.admin.post("/api/v1/verifications", json={"bogus": True}).status_code == 422


# ---------------------------------------------------------------- customer-message purpose


def test_customer_message_purpose_opens_only_one_repair_job(env):
    customer = env.admin.ok("post", "/api/v1/customers", json={"name": "Morgan Lakeview", "phone": "555-0199"})
    job = _job(env.admin, customer)
    msg = env.integration(**{"X-Home-Inventory-Purpose": "customer-message"})
    assert msg.ok("get", f"/api/v1/repair-jobs/{job['id']}")["customer"]["phone"] == "555-0199"
    for path in (f"/api/v1/repair-jobs/{job['id']}/ticket.pdf", f"/api/v1/repair-jobs/{job['id']}/reservations",
                 f"/api/v1/repair-jobs/by-number/{job['number']}", "/api/v1/repair-jobs/"):
        assert msg.get(path).status_code in (403, 404, 405), path
        assert msg.get(path).status_code != 200, path


# ---------------------------------------------------------------- quick photo and the AI limit


def test_quick_photo_counts_against_the_ai_limit(ai_env):
    ai_env.state.rate_limiter.limits["ai"] = (1, 60.0)
    u = ai_env.admin
    box = u.container("Box")

    def snap():
        return u.ok("post", "/api/v1/capture", files={"file": ("p.jpg", jpeg_bytes())}, data={"container_id": str(box["id"])})

    first, second = snap(), snap()
    assert first["capture"]["ai_status"] == "queued"
    assert second["capture"]["ai_status"] == "none" and second["photo"]  # kept, just without a suggestion
    assert ai_env.state.capture_queue.qsize() == 1
    # The person's AI budget really is used up.
    assert u.post("/api/v1/ai/identify-item", json={"attachment_id": second["photo"]["id"]}).status_code == 429


# ---------------------------------------------------------------- web links


def _fake_dns(monkeypatch, ip):
    import socket

    def getaddrinfo(host, port, *a, **kw):
        family = socket.AF_INET6 if ":" in ip else socket.AF_INET
        return [(family, socket.SOCK_STREAM, 6, "", (ip, port))]

    monkeypatch.setattr(weblink.socket, "getaddrinfo", getaddrinfo)


_REAL_CLIENT = httpx.Client


def _mock_client(monkeypatch, handler):
    monkeypatch.setattr(httpx, "Client", lambda **kw: _REAL_CLIENT(transport=httpx.MockTransport(handler), **kw))


def test_local_use_nat64_is_refused(monkeypatch):
    _mock_client(monkeypatch, lambda r: httpx.Response(200, text="<html><title>Ok</title></html>"))
    # 64:ff9b:1::/48 is operator-defined: its low 32 bits (here a public address) prove nothing.
    _fake_dns(monkeypatch, "64:ff9b:1::5db8:d70e")
    with pytest.raises(LinkError, match="private"):
        weblink.fetch("https://shop.example/", 10_000, "*/*")
    # The well-known prefix is checked as the IPv4 address it carries.
    _fake_dns(monkeypatch, "64:ff9b::a00:5")  # 10.0.0.5
    with pytest.raises(LinkError, match="private"):
        weblink.fetch("https://shop.example/", 10_000, "*/*")
    _fake_dns(monkeypatch, "64:ff9b::5db8:d70e")  # 93.184.215.14
    assert b"Ok" in weblink.fetch("https://shop.example/", 10_000, "*/*")[0]


class _Clock:
    def __init__(self, step):
        self.now, self.step = 1000.0, step

    def monotonic(self):
        self.now += self.step
        return self.now


def test_whole_fetch_has_a_deadline(monkeypatch):
    _fake_dns(monkeypatch, "93.184.215.14")

    def slow_body(_request):
        return httpx.Response(200, content=iter([b"<html>", b"<title>", b"Ok", b"</title>"]))

    _mock_client(monkeypatch, slow_body)
    monkeypatch.setattr(weblink, "time", _Clock(step=weblink.TOTAL_DEADLINE / 3))  # each chunk "takes" 10 s
    with pytest.raises(LinkError, match="too long"):
        weblink.fetch("https://shop.example/", 10_000, "*/*")
    # Redirect hops count against the same deadline.
    _mock_client(monkeypatch, lambda r: httpx.Response(302, headers={"location": "https://shop.example/next"}))
    monkeypatch.setattr(weblink, "time", _Clock(step=weblink.TOTAL_DEADLINE / 3))
    with pytest.raises(LinkError, match="too long"):
        weblink.fetch("https://shop.example/", 10_000, "*/*")


# ---------------------------------------------------------------- response headers


def test_permissions_policy_allows_only_the_camera(env):
    policy = env.admin.get("/api/v1/me").headers["permissions-policy"]
    rules = dict(p.strip().split("=", 1) for p in policy.split(","))
    assert rules.pop("camera") == "(self)"
    assert {"usb", "serial", "hid", "bluetooth", "payment", "display-capture", "microphone", "geolocation"} <= set(rules)
    assert set(rules.values()) == {"()"}


def test_qr_codes_and_event_stream_are_not_stored(env):
    box = env.admin.container("Box")
    loc = env.admin.location("Hillcrest shed")
    for path in (f"/api/v1/containers/{box['id']}/qr.svg", f"/api/v1/locations/{loc['id']}/qr.svg"):
        assert env.admin.get(path).headers["cache-control"] == "no-store", path
    item = env.admin.item("Tagged ladder")
    tag = env.admin.ok("post", "/api/v1/tags", json={"target_type": "item", "target_id": item["id"]})
    assert env.admin.get(f"/api/v1/tags/{tag['id']}/qr.svg").headers["cache-control"] == "no-store"

    from starlette.requests import Request

    from home_inventory_server.api.admin import event_stream

    actor = auth_mod.Actor(user_id=1, ha_user_id="integration", name="Home Assistant", role=auth_mod.Role.member,
                           channel="api", contextless=True)
    request = Request({"type": "http", "method": "GET", "path": "/api/v1/events/stream", "headers": [],
                       "app": env.api_app, "query_string": b""})
    response = asyncio.run(event_stream(request, actor))
    assert response.headers["cache-control"] == "no-store"
