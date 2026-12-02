# Morning Layout Rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the kitchen panel's Morning view from three side-by-side columns into two stacked bands — chores on top (one kid per column, under a big name + current-points header), calendar/weather/reminders below.

**Architecture:** One file changes: the Morning view (lines 13–410) of `homeassistant/dashboards/kitchen.yaml`, a Home Assistant `mode: yaml` sections dashboard. The view moves to a 4-column grid; `column_span` makes the two bands. Existing cards are **moved byte-for-byte** by a one-off script (never retyped); the only new YAML is the two header cards. A pytest file pins the things that break silently.

**Tech Stack:** Home Assistant 2026.6.3 (Docker, on the Pi), `custom:button-card`, `custom:auto-entities`, Python 3 + PyYAML + pytest, yamllint, `deploy/deploy-dashboard.sh`.

**Spec:** `/Users/jdehart1/GSU Dropbox Dropbox/Jonathan DeHart/Garrett/___Code_DEV/KitchenCOM/docs/superpowers/specs/2026-10-12-morning-layout-rework-design.md` (both §7 decisions answered 2026-12-02: **current balance**; **Perspective dropped from Morning**).

**Repo root for every command:** `/Users/jdehart1/GSU Dropbox Dropbox/Jonathan DeHart/Garrett/___Code_DEV/KitchenCOM` — quote it, the path has spaces. Branch `feat/time-of-day-layouts`; run `git branch --show-current` before every commit (several sessions share this checkout).

---

## Read before starting

- **`kitchen.yaml` is contested** — it gets edited live on the Pi. On 2026-12-02 the live file and the repo copy were identical (md5 `e1e995d3c4610c3162b9268fa3caa024`, 2441 lines). The build script refuses any other input; Task 1 re-checks.
- **The chore tiles must not be "simplified".** Tap → `button.press` on `claim_button_eid`. The `claim_chore` service rejects panel taps in kiosk mode.
- **Three cards render nothing and must survive:** `custom:screensaver-card`, `custom:tod-autonav-card`, `custom:panel-tools-card`. They move into the first section.
- **No `card-mod`, no HACS, no markdown-with-inline-CSS** on the Pi — styling is `custom:button-card` only.
- **Deviation from the spec, deliberate:** spec §3 names `--kc-accent-name` for the kid's name. That variable is used nowhere in `kitchen.yaml`; the plan uses `--kc-chore-fg` (same yellow `#ffd54f`, already used by the banners being replaced) so light mode needs no new variable.
- **Layout numbers are starting points** (4-column grid, header 72px / 36px name / 40px points, calendar 6 rows, tile grid `columns: 4`). Task 4 tunes them at the panel with Garrett.
- **Deploying needs the home network** (GSU VPN off) and Garrett at the panel.

## File structure

| File | Action | Responsibility |
|---|---|---|
| `deploy/test_morning_layout.py` | Create | Structural guard for the Morning view |
| `homeassistant/dashboards/kitchen.yaml` | Modify (Morning view only) | The dashboard |
| `docs/superpowers/specs/2026-10-12-morning-layout-rework-design.md` | Modify (status line) | Record as built |
| `docs/session-state/COLD-OPEN-time-of-day-layouts.md` | Modify (§4d + START HERE ④) | Record as deployed |

The build script is a throwaway — it lives in `/tmp/kc-morning/`, is not committed, and is useless after one run (it is pinned to one input md5).

---

### Task 1: Gate — the live file is still the file this plan was written against

**Files:** none changed.

- [ ] **Step 1: Network + drift check**

```bash
cd "/Users/jdehart1/GSU Dropbox Dropbox/Jonathan DeHart/Garrett/___Code_DEV/KitchenCOM"
git branch --show-current          # expect: feat/time-of-day-layouts
git status --porcelain             # expect: empty
nc -z -G 6 192.168.1.234 22 && echo "PI UP" || echo "PI DOWN - ask Garrett to disconnect the GSU VPN"
ssh kitchencom 'md5sum /home/garrettdehart/homeassistant/dashboards/kitchen.yaml'
md5 -q homeassistant/dashboards/kitchen.yaml
```

Expected: `PI UP`, and both hashes `e1e995d3c4610c3162b9268fa3caa024`.

If the Pi's hash differs: **stop.** Someone edited the live file. Run `deploy/deploy-dashboard.sh --pull`, review `git diff -- homeassistant/dashboards/kitchen.yaml`, commit it, and re-derive the line ranges in Task 3's script before continuing.

- [ ] **Step 2: Record the baseline** (the baseline file is gitignored and stale after the 2026-12-02 move to Dropbox)

```bash
deploy/deploy-dashboard.sh --adopt
```

Expected: `baseline recorded: e1e995d3c4610c3162b9268fa3caa024`. Safe here only because Step 1 just proved live == repo.

---

### Task 2: The failing structural test

**Files:**
- Create: `deploy/test_morning_layout.py`

- [ ] **Step 1: Write the test**

```python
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
```

- [ ] **Step 2: Run it and confirm it fails for the right reasons**

Run: `python3 -m pytest deploy/test_morning_layout.py -q`

Expected: **4 failed, 2 passed.** The two that pass now are `test_invisible_cards_survive_exactly_once` and `test_other_views_are_byte_identical` (both are already true and must stay true). The four failures are the layout, the headers, the tile sections, and the dropped cards.

- [ ] **Step 3: Commit**

```bash
git branch --show-current
git add deploy/test_morning_layout.py
git commit -m "test(panel): structural guard for the Morning two-band layout"
```

---

### Task 3: Rebuild the Morning view

**Files:**
- Modify: `homeassistant/dashboards/kitchen.yaml` (Morning view, old lines 13–410)

The script keeps old lines 1–12 and 411–end untouched, and reassembles Morning from these old line ranges:

| Old lines | What | Goes to |
|---|---|---|
| 113–242 | Rowan's `auto-entities` tile grid | Section 1, under Rowan's new header |
| 47–61 | the three invisible cards + their comments | Section 1, last |
| 265–394 | Wystan's `auto-entities` tile grid | Section 2, under Wystan's new header |
| 26–46 | Today heading + calendar (`rows: 12` → `rows: 6`) | Section 3 (span 2) |
| 66–76 | Weather heading + card | Section 4 |
| 77–82 | Reminders heading + todo list | Section 5 |
| 87–112, 243–264, 395–410 | "Morning Chores" heading, the two 32px banners, Perspective | **dropped** |

- [ ] **Step 1: Write the build script**

Save as `/tmp/kc-morning/build_morning.py` (`mkdir -p /tmp/kc-morning` first):

```python
#!/usr/bin/env python3
"""One-off: rebuild the Morning view of kitchen.yaml into two stacked bands.

Usage: build_morning.py <kitchen.yaml>   (rewrites the file in place)
Refuses to run unless the input is exactly the file this was written against.
"""
import hashlib
import sys

EXPECTED_MD5 = "e1e995d3c4610c3162b9268fa3caa024"

path = sys.argv[1]
raw = open(path, "rb").read()
got = hashlib.md5(raw).hexdigest()
if got != EXPECTED_MD5:
    sys.exit(f"REFUSING: {path} is {got}, expected {EXPECTED_MD5}. "
             "The file changed since the plan was written - re-derive the line ranges.")
L = raw.decode("utf-8").splitlines(keepends=True)


def rng(a, b):
    """Lines a..b inclusive, 1-indexed, exactly as they are in the file."""
    return "".join(L[a - 1:b])


# Anchors: fail loudly if a range no longer starts where the plan says it does.
assert L[25].strip() == "- type: heading" and "heading: Today" in L[26]
assert "Renders nothing unless idle" in L[46] and "media_path: photos" in L[60]
assert "heading: Weather" in L[66] and "rows: 4" in L[75]
assert "heading: Reminders" in L[77] and "entity: todo.reminders" in L[81]
assert L[112].strip() == "- type: custom:auto-entities" and L[241].strip() == "method: none"
assert L[264].strip() == "- type: custom:auto-entities" and L[393].strip() == "method: none"
assert L[410] == "  - title: Afternoon\n"

HEAD = '''  # ==========================================================================
  # MORNING (05:00–11:00) — get out the door.
  # Two stacked bands (spec 2026-10-12): chores on top, one kid per column, each
  # under a big name + current-points header; calendar, weather and reminders
  # below. 4 grid columns: each kid spans 2; Today spans 2, Weather 1, Reminders 1.
  # ==========================================================================
  - title: Morning
    path: morning
    icon: mdi:weather-sunset-up
    type: sections
    max_columns: 4
    sections:
'''


def kid_header(kid):
    return f'''          # Name left, CURRENT point balance right (the sensor's state — what
          # they can spend; Afternoon shows lifetime earned instead). The number
          # is not assumed to be three digits. tap_action none: display only.
          - type: custom:button-card
            entity: sensor.{kid.lower()}_choreops_points
            name: {kid}
            show_icon: false
            show_state: false
            tap_action:
              action: none
            custom_fields:
              pts: >
                [[[ var v = entity.state;
                    if (v === undefined || v === null || v === 'unknown' || v === 'unavailable' || isNaN(Number(v))) v = 0;
                    return '<div style="font-size:40px;font-weight:800;line-height:1">' + Math.round(Number(v)) + '</div>'
                         + '<div style="font-size:10px;letter-spacing:1px;opacity:0.65;padding-top:2px">POINTS</div>'; ]]]
            styles:
              grid:
                - grid-template-areas: '"n pts"'
                - grid-template-columns: 1fr auto
                - align-items: center
              card:
                - height: 72px
                - padding: 0 16px
                - background: "var(--kc-surface-1, #ffffff0d)"
                - border: none
                - box-shadow: none
                - border-radius: 12px
              name:
                - justify-self: start
                - font-size: 36px
                - font-weight: 800
                - letter-spacing: 2px
                - text-transform: uppercase
                - color: "var(--kc-chore-fg, #ffd54f)"
              custom_fields:
                pts:
                  - justify-self: end
                  - text-align: right
                  - color: "var(--kc-hero-fg, #4fc3f7)"
'''


def section(comment, span, body):
    s = f"      # ---- {comment} " + "-" * max(4, 62 - len(comment)) + "\n"
    s += "      - type: grid\n"
    if span > 1:
        s += f"        column_span: {span}\n"
    return s + "        cards:\n" + body


tiles_rowan = rng(113, 242)
tiles_wystan = rng(265, 394)
assert tiles_rowan.count("claim_button_eid") == 3 and tiles_wystan.count("claim_button_eid") == 3

calendar = rng(26, 46)
assert calendar.count("rows: 12") == 1
calendar = calendar.replace("rows: 12", "rows: 6")

morning = (
    HEAD
    + section("Top band, left: Rowan", 2, kid_header("Rowan") + tiles_rowan + rng(47, 61))
    + "\n"
    + section("Top band, right: Wystan", 2, kid_header("Wystan") + tiles_wystan)
    + "\n"
    + section("Bottom band: today", 2, calendar)
    + "\n"
    + section("Bottom band: weather", 1, rng(66, 76))
    + "\n"
    + section("Bottom band: reminders", 1, rng(77, 82))
)

out = rng(1, 12) + morning + rng(411, len(L))
open(path, "w", encoding="utf-8").write(out)
print(f"rewrote {path}: {len(L)} -> {len(out.splitlines())} lines")
```

- [ ] **Step 2: Run it**

```bash
cd "/Users/jdehart1/GSU Dropbox Dropbox/Jonathan DeHart/Garrett/___Code_DEV/KitchenCOM"
python3 /tmp/kc-morning/build_morning.py homeassistant/dashboards/kitchen.yaml
md5 -q homeassistant/dashboards/kitchen.yaml
```

Expected: `rewrote homeassistant/dashboards/kitchen.yaml: 2441 -> 2470 lines`, then md5 `776f6ea6ce1f8a5e05ba31ee00782c41`.

A `REFUSING:` or `AssertionError` means the input is not the file the plan was written against — go back to Task 1, do not edit the script's checks away.

- [ ] **Step 3: Tests and lint**

```bash
python3 -m pytest deploy/test_morning_layout.py -q     # expect: 6 passed
npm run validate:yaml                                  # expect: exit 0
git diff --stat                                        # expect: only kitchen.yaml
```

- [ ] **Step 4: Read the diff once**

```bash
git diff -- homeassistant/dashboards/kitchen.yaml | head -150
```

Check by eye: `max_columns: 4`; two `column_span: 2` kid sections each opening with a `custom:button-card` on `sensor.<kid>_choreops_points`; nothing below `  - title: Afternoon` appears in the diff.

- [ ] **Step 5: Commit**

```bash
git branch --show-current
git add homeassistant/dashboards/kitchen.yaml
git commit -m "feat(panel): Morning as two bands - kid chore columns with name + balance headers"
```

---

### Task 4: Deploy and tune at the panel — NEEDS HOME NETWORK + GARRETT AT THE PANEL

**Files:**
- Modify (only if tuning is needed): `homeassistant/dashboards/kitchen.yaml`

- [ ] **Step 1: Deploy**

```bash
cd "/Users/jdehart1/GSU Dropbox Dropbox/Jonathan DeHart/Garrett/___Code_DEV/KitchenCOM"
deploy/deploy-dashboard.sh --check     # expect: "live matches recorded baseline - repo has the newer version"
deploy/deploy-dashboard.sh             # expect: backup path, "check_config passed", "baseline updated"
```

Note the `Pi backup:` path it prints — that is the rollback file. The script also writes `docs/pi-snapshots/kitchen.yaml.live-<stamp>`; commit that with Step 4.

- [ ] **Step 2: Show it on the panel**

The kiosk only shows Morning between 05:00 and 11:00. Outside those hours, Garrett taps the **Morning** tab (the auto-nav will move the panel back to the current time view after a few minutes of no touch — re-tap as needed). To force a reload: `ssh kitchencom 'pkill -f chromium'` (the supervisor respawns it in ~15 s).

- [ ] **Step 3: Walk the checklist with Garrett**

1. Two kid columns on top, each with **name left / points right**, readable from across the kitchen.
2. Points equal the current balances: `ssh kitchencom 'sudo docker exec -i homeassistant python3 - sensor.rowan_choreops_points sensor.wystan_choreops_points' < deploy/tools/ha-recorder-state.py`
3. Chore tiles look as before (104px, icon, name, "N pts"). **Tap one, confirm the dialog, and the tile disappears** — that proves the claim-button path survived. (Use a chore the kid has really done, or undo it from the Chores dashboard as KitchenCom.)
4. Calendar, Weather, Reminders sit in one row beneath, **with no vertical scrolling** on the 1080-px-tall panel.
5. ⚙ and 🖼 corner icons still present; leaving the panel idle still brings up photos (screensaver delay permitting).
6. Afternoon and Evening look exactly as before.

- [ ] **Step 4: Tune if needed, then redeploy**

Each knob is one value in `homeassistant/dashboards/kitchen.yaml`, Morning view. Change, re-run `python3 -m pytest deploy/test_morning_layout.py -q` and `npm run validate:yaml`, then `deploy/deploy-dashboard.sh` again.

| Symptom | Knob | Try |
|---|---|---|
| Name/points too small or too big | header `name: font-size: 36px` and the `font-size:40px` inside `custom_fields.pts` (both kids) | ±6px; raise card `height: 72px` in step |
| Name and number collide (4-digit balance) | header `letter-spacing: 2px`, name `font-size` | drop spacing to `0`, name to 30px |
| Tiles too wide and squat | tile grid `columns: 4` (both kids) | `6` |
| Bottom band runs off the screen | calendar `grid_options: rows: 6` | `5`, then `4` |
| Bottom band leaves dead space | calendar `rows: 6` / weather `rows: 4` | raise by 1–2 |
| Bands do not form (five narrow columns, or everything stacked) | view `max_columns: 4` is being capped by screen width | tell the controller — do not guess; capture `ssh kitchencom 'wlr-randr'` |

If `max_columns` or a `column_span` changes, update `test_two_bands_on_a_four_column_grid` to match in the same commit.

**Rollback at any point:** `ssh kitchencom "cp <the Pi backup path from Step 1> /home/garrettdehart/homeassistant/dashboards/kitchen.yaml"`, then `git revert` the Task 3 commit and `deploy/deploy-dashboard.sh --adopt`.

- [ ] **Step 5: Commit the tuning and the snapshot**

```bash
git branch --show-current
git add homeassistant/dashboards/kitchen.yaml deploy/test_morning_layout.py docs/pi-snapshots/
git commit -m "feat(panel): Morning layout tuned at the panel"
```

(If nothing needed tuning, commit only the snapshot: `docs: snapshot the live Pi kitchen.yaml before the Morning rework deploy`.)

---

### Task 5: Record and push

**Files:**
- Modify: `docs/superpowers/specs/2026-10-12-morning-layout-rework-design.md:5`
- Modify: `docs/session-state/COLD-OPEN-time-of-day-layouts.md` (START HERE item ④ and the `## 4d.` heading)

- [ ] **Step 1: Spec status line**

Replace line 5 with (fill in today's date):

```markdown
**Status:** BUILT + DEPLOYED <date>, verified at the panel by Garrett. Both §7 decisions answered 2026-12-02.
```

- [ ] **Step 2: Cold-open**

In the 2026-12-02 START HERE block, replace item ④ ("Next move: the Morning layout rework…") with what was deployed, the final tuned values (max_columns, header sizes, calendar rows, tile columns), the live `kitchen.yaml` md5 (`ssh kitchencom 'md5sum /home/garrettdehart/homeassistant/dashboards/kitchen.yaml'`), the Pi backup path, and anything Garrett asked for that was not done. Change the `## 4d.` heading from `DESIGNED, not implemented` to `DEPLOYED <date>`. Do not write a commit SHA for the tip or an ahead-count — point at `git log --oneline -1`.

- [ ] **Step 3: Verify, commit, push**

```bash
python3 -m pytest deploy/test_morning_layout.py -q     # expect: 6 passed
deploy/deploy-dashboard.sh --check                     # expect: "in sync - nothing to deploy"
git branch --show-current
git add docs
git commit -m "docs: Morning layout rework deployed and verified at the panel"
git push
git rev-list --left-right --count origin/feat/time-of-day-layouts...HEAD   # expect: 0	0
```
