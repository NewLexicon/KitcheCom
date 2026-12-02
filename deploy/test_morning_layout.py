"""Structural guard for the Morning view of kitchen.yaml (spec 2026-10-12).

YAML dashboards have no runtime tests; this pins the things that break silently:
the claim path, the invisible cards, and that the other views were not touched.
Run: python3 -m pytest deploy/test_morning_layout.py -q
"""
import hashlib
import pathlib

import yaml

KITCHEN = pathlib.Path(__file__).resolve().parents[1] / "homeassistant" / "dashboards" / "kitchen.yaml"
# sha256 of everything from the "  - title: Afternoon" line to EOF, taken from the
# live Pi file of 2026-12-02 (md5 e1e995d3...). Update deliberately, never casually.
TAIL_SHA256 = "65e9736003477583be0a5834faab8d55efa3c9ef2f25efe06a66a61ca523d5d1"
KIDS = ("rowan", "wystan")


def _morning():
    views = yaml.safe_load(KITCHEN.read_text(encoding="utf-8"))["views"]
    return next(v for v in views if v.get("path") == "morning")


def _cards(view):
    return [c for s in view["sections"] for c in s["cards"]]


def test_two_bands_on_a_four_column_grid():
    m = _morning()
    assert m["max_columns"] == 4
    assert [s.get("column_span", 1) for s in m["sections"]] == [2, 2, 2, 1, 1]


def test_each_kid_column_starts_with_a_balance_header():
    for kid, sec in zip(KIDS, _morning()["sections"][:2]):
        head = sec["cards"][0]
        assert head["type"] == "custom:button-card"
        assert head["entity"] == f"sensor.{kid}_choreops_points"
        assert head["name"].lower() == kid
        assert head["tap_action"] == {"action": "none"}
        pts = head["custom_fields"]["pts"]
        assert "entity.state" in pts                      # current balance ...
        assert "earned_all_time" not in pts               # ... not lifetime earned


def test_chore_tiles_keep_the_claim_button_path():
    for kid, sec in zip(KIDS, _morning()["sections"][:2]):
        tiles = [c for c in sec["cards"] if c["type"] == "custom:auto-entities"]
        assert len(tiles) == 1
        includes = tiles[0]["filter"]["include"]
        assert len(includes) == 3
        for inc in includes:
            assert inc["entity_id"].startswith(f"sensor.{kid}_choreops_chore_status_")
            tap = inc["options"]["tap_action"]
            assert tap["service"] == "button.press"       # NOT the claim_chore service
            assert "claim_button_eid" in tap["service_data"]["entity_id"]
            assert {"height": "104px"} in inc["options"]["styles"]["card"]


def test_invisible_cards_survive_exactly_once():
    types = [c["type"] for c in _cards(_morning())]
    for t in ("custom:screensaver-card", "custom:tod-autonav-card", "custom:panel-tools-card"):
        assert types.count(t) == 1, t


def test_support_band_cards_and_dropped_cards():
    cards = _cards(_morning())
    cal = next(c for c in cards if c["type"] == "calendar")
    assert cal["initial_view"] == "dayGridDay" and len(cal["entities"]) == 6
    assert any(c["type"] == "weather-forecast" for c in cards)
    assert any(c["type"] == "todo-list" and c["entity"] == "todo.reminders" for c in cards)
    assert not any(c.get("title") == "Perspective" for c in cards)
    assert not any(c.get("heading") == "Morning Chores" for c in cards)
    assert not any("— Morning" in str(c.get("name", "")) for c in cards)


def test_other_views_are_byte_identical():
    text = KITCHEN.read_text(encoding="utf-8")
    tail = text[text.index("  - title: Afternoon\n"):]
    assert hashlib.sha256(tail.encode("utf-8")).hexdigest() == TAIL_SHA256
