"""0.45.0 owner decisions: the regrouped menu (with the old one as a way back) and read-only users not seeing value."""
from tests.conftest import Env


def test_read_only_users_do_not_see_recorded_value(tmp_path):
    env = Env(tmp_path, read_only_users=["casey"])
    env.admin.item("Drill", category="Tools", purchase_price="120.00")
    ro = env.user("u-casey", "Casey Lakeview")
    dash = ro.ok("get", "/api/v1/dashboard")
    assert "total_value" not in dash["stats"] and "valued_records" not in dash["stats"]
    assert "total_value" not in ro.ok("get", "/api/v1/stats")
    # Members and administrators still see it, and so do the integration's sensors.
    assert env.admin.ok("get", "/api/v1/dashboard")["stats"]["total_value"] == 120.0
    assert env.integration().ok("get", "/api/v1/stats")["total_value"] == 120.0


def test_menu_layout_setting_defaults_to_grouped_and_can_go_back(tmp_path):
    env = Env(tmp_path)
    assert env.admin.ok("get", "/api/v1/me")["app"]["menu_layout"] == "grouped"
    env.admin.ok("patch", "/api/v1/settings", json={"menu_layout": "classic"})
    assert env.admin.ok("get", "/api/v1/me")["app"]["menu_layout"] == "classic"
    assert env.admin.ok("get", "/api/v1/settings")["menu_layout"] == "classic"
    # Anything else is refused; only an administrator can change it.
    assert env.admin.patch("/api/v1/settings", json={"menu_layout": "fancy"}).status_code == 422
    member = env.user("u-sam", "Sam Hillcrest")
    assert member.patch("/api/v1/settings", json={"menu_layout": "grouped"}).status_code == 403
