"""Fixes from the security review on the integration's side: what identity it
forwards, never following redirects, and voice answers that never name
customer equipment."""

from __future__ import annotations

from types import SimpleNamespace

import aiohttp
import pytest
from aiohttp import web
from homeassistant.auth.models import Credentials
from homeassistant.core import Context, HomeAssistant

from custom_components.home_inventory.api import (
    InventoryClient,
    InventoryError,
    user_headers,
)

from .test_integration import _setup_via_user_flow


def _user(name, *creds, is_admin=False):
    return SimpleNamespace(id="0123456789abcdef0123456789abcdef", name=name, is_admin=is_admin, credentials=list(creds))


def test_display_name_is_never_sent_as_the_username():
    # No Home Assistant login (e.g. another auth provider): no username at all.
    h = user_headers(_user("Casey"))
    assert "X-Remote-User-Name" not in h
    assert h["X-Remote-User-Display-Name"] == "Casey" and h["X-Remote-User-Id"] == "0123456789abcdef0123456789abcdef"
    other = Credentials(auth_provider_type="command_line", auth_provider_id=None, data={"username": "casey"})
    assert "X-Remote-User-Name" not in user_headers(_user("Casey", other))
    # The real username comes from the person's Home Assistant login.
    login = Credentials(auth_provider_type="homeassistant", auth_provider_id=None, data={"username": "jordan"})
    h = user_headers(_user("Casey", other, login, is_admin=True))
    assert h["X-Remote-User-Name"] == "jordan" and h["X-Remote-User-Display-Name"] == "Casey"
    assert h["X-Remote-User-Is-Admin"] == "true"
    # Voice and automations: the id only.
    assert user_headers("0123456789abcdef0123456789abcdef") == {"X-Remote-User-Id": "0123456789abcdef0123456789abcdef"}


async def test_client_never_follows_a_redirect(hass: HomeAssistant):
    followed = []

    async def redirect(_request):
        raise web.HTTPFound("/elsewhere")

    async def elsewhere(request):
        followed.append(request.headers.get("Authorization"))
        return web.json_response({"status": "ok", "version": "x"})

    app = web.Application()
    app.router.add_route("*", "/elsewhere", elsewhere)
    app.router.add_route("*", "/{tail:.*}", redirect)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    port = runner.addresses[0][1]
    try:
        async with aiohttp.ClientSession() as session:
            client = InventoryClient(session, f"http://127.0.0.1:{port}", "secret-token")
            with pytest.raises(InventoryError):
                await client.request("GET", "stats")
            with pytest.raises(InventoryError):
                await client.fetch_bytes("attachments/1/file", user="0123456789abcdef0123456789abcdef")
            with pytest.raises(InventoryError):
                await client.health()
            with pytest.raises(InventoryError):
                async for _ in client.events():
                    pass
    finally:
        await runner.cleanup()
    assert followed == []  # the token never went anywhere else


async def test_photo_view_forwards_only_the_user_id(hass: HomeAssistant, inventory_app, hass_client, hass_admin_user):
    entry = await _setup_via_user_flow(hass, inventory_app)
    client = hass.data["home_inventory"][entry.entry_id].client
    seen = []

    async def fake_fetch(path, user=None, timeout=20):
        seen.append(user)
        return b"\xff\xd8\xff", "image/jpeg"

    client.fetch_bytes = fake_fetch
    r = await (await hass_client()).get("/api/home_inventory/photo/7")
    assert r.status == 200
    assert seen == [hass_admin_user.id]  # a plain id: no name, no admin flag
    await hass.config_entries.async_unload(entry.entry_id)


def test_voice_helpers_leave_out_customer_equipment():
    from custom_components.home_inventory.intent import contents_answer, household_only

    found = [{"name": "Hedge trimmer", "owner": None},
             {"name": "Morgan's hedge trimmer", "owner": {"kind": "customer", "customer_id": 3, "name": "Morgan"}},
             {"name": "Shears"}]
    assert [i["name"] for i in household_only(found)] == ["Hedge trimmer", "Shears"]
    place = {"type": "location", "name": "Workbench", "spoken": "Workbench", "id": 1}
    speech = contents_answer(place, {"items": found})
    assert "Morgan" not in speech and "Hedge trimmer" in speech


def test_loans_answer_leaves_out_customer_equipment():
    from custom_components.home_inventory.intent import loans_answer

    owner = {"kind": "customer", "customer_id": 3, "name": "Morgan"}
    rows = [{"item": {"name": "Ladder", "owner": None}, "borrower": "Sam"},
            {"item": {"name": "Morgan's chainsaw", "owner": owner}, "borrower": "Jordan"}]
    speech = loans_answer(rows)
    assert speech.startswith("1 thing is lent out") and "Ladder to Sam" in speech
    assert "chainsaw" not in speech and "Morgan" not in speech
    assert loans_answer(rows[1:]) == "Nothing is lent out."


async def test_voice_loans_answer_never_names_customer_equipment(hass: HomeAssistant, inventory_app, hass_admin_user):
    from homeassistant.helpers import intent
    from pytest_homeassistant_custom_component.common import async_mock_service

    sent = async_mock_service(hass, "notify", "mobile_app_family_tablet")
    customer = inventory_app.ui("POST", "customers", {"name": "Morgan Hillcrest"})
    eq = inventory_app.ui("POST", f"customers/{customer['id']}/equipment", {"name": "Customer review chainsaw"})
    inventory_app.ui("POST", f"items/{eq['id']}/loan", {"borrower": "Jordan"})
    entry = await _setup_via_user_flow(hass, inventory_app)
    flow = await hass.config_entries.options.async_init(entry.entry_id)
    await hass.config_entries.options.async_configure(flow["flow_id"], {"voice_notify": "all",
                                                                        "notify_service": "notify.mobile_app_family_tablet"})
    await hass.async_block_till_done()
    resp = await intent.async_handle(hass, "conversation", "HomeInventoryOnLoan", {},
                                     context=Context(user_id=hass_admin_user.id))
    await hass.async_block_till_done()
    speech = resp.speech["plain"]["speech"]
    assert "chainsaw" not in speech and speech == "Nothing is lent out."
    assert all("chainsaw" not in str(call.data) for call in sent)
    await hass.config_entries.async_unload(entry.entry_id)


async def test_voice_answer_never_names_customer_equipment(hass: HomeAssistant, inventory_app, hass_admin_user):
    from homeassistant.helpers import intent
    from pytest_homeassistant_custom_component.common import async_mock_service

    sent = async_mock_service(hass, "notify", "mobile_app_family_tablet")
    customer = inventory_app.ui("POST", "customers", {"name": "Morgan Hillcrest"})
    inventory_app.ui("POST", f"customers/{customer['id']}/equipment", {"name": "Customer review strimmer"})
    entry = await _setup_via_user_flow(hass, inventory_app)
    flow = await hass.config_entries.options.async_init(entry.entry_id)
    await hass.config_entries.options.async_configure(flow["flow_id"], {"voice_notify": "all",
                                                                        "notify_service": "notify.mobile_app_family_tablet"})
    await hass.async_block_till_done()
    # A signed-in member could see it in the app, but a voice answer is spoken
    # aloud and may go to a shared phone: it isn't named there.
    resp = await intent.async_handle(hass, "conversation", "HomeInventoryWhereIs",
                                     {"item": {"value": "customer review strimmer"}},
                                     context=Context(user_id=hass_admin_user.id))
    await hass.async_block_till_done()
    assert resp.speech["plain"]["speech"].startswith("I couldn't find")
    assert sent == []
    await hass.config_entries.async_unload(entry.entry_id)
