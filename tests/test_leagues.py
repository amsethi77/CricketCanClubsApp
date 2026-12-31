"""Dec 27 2026 (Amit: "we need to test the league or series as well"). Points table of a league / series. Points
come from the league's own rules (here: win 2, tie or no result 1, loss 0, tie-breakers wins then net run rate) (all out = full overs; only games with both innings' runs and overs;
no-result games left out). The same game as a fixture and a scorecard counts once. README "Leagues and series"."""

from app import main as m

STORE = {"clubs": [
    {"id": "club-a", "name": "Heartlake Cricket Club", "short_name": "Heartlake"},
    {"id": "club-b", "name": "Coca Cola XI", "short_name": "Coca Cola XI"},
    {"id": "club-c", "name": "Toronto Strikers", "short_name": "Toronto Strikers"},
    {"id": "club-d", "name": "Oakville Tigers", "short_name": "Oakville Tigers"},
], "fixtures": [], "archive_uploads": []}

A, B, C, D = "Heartlake Cricket Club", "Coca Cola XI", "Toronto Strikers", "Oakville Tigers"


def side(runs, overs, wickets):
    return {"runs": runs, "overs": overs, "wickets": wickets}


INFOS = {
    # A beat B: 150/5 (20) v 120/9 (20)
    "a:1": {"kind": "scorecard", "id": "1", "published": True, "fixture_id": "f1", "date": "2026-06-01", "teams": [A, B],
            "outcome": ("win", A), "sides": {A: side(150, "20", 5), B: side(120, "20", 9)}, "overs_limit": "20", "url": "/scorecards/1"},
    # the same game as a fixture (linked by fixture id) -> counted once
    "f:f1": {"kind": "fixture", "id": "f1", "published": True, "fixture_id": "f1", "date": "2026-06-01", "teams": [A, B],
             "outcome": ("win", A), "sides": {A: side(150, "20", 5), B: side(120, "20", 9)}, "overs_limit": "20", "url": "/live/f1"},
    # A tied C: 140/6 (20) v 140/8 (20)
    "a:2": {"kind": "scorecard", "id": "2", "published": True, "fixture_id": "", "date": "2026-06-08", "teams": [A, C],
            "outcome": ("tie", ""), "sides": {A: side(140, "20", 6), C: side(140, "20", 8)}, "overs_limit": "20", "url": "/scorecards/2"},
    # the same game again as an unlinked fixture (same date + teams) -> counted once
    "f:f2": {"kind": "fixture", "id": "f2", "published": True, "fixture_id": "f2", "date": "2026-06-08", "teams": [C, A],
             "outcome": ("tie", ""), "sides": {}, "overs_limit": "20", "url": "/live/f2"},
    # B v C no result -> 1 point each, not in net run rate
    "f:f3": {"kind": "fixture", "id": "f3", "published": True, "fixture_id": "f3", "date": "2026-06-15", "teams": [B, C],
             "outcome": ("nr", ""), "sides": {B: side(60, "8", 2)}, "overs_limit": "20", "url": "/live/f3"},
    # C beat A: A all out 98/10 in 15.2 overs (counts as 20 overs), C 99/3 in 12 overs
    "a:4": {"kind": "scorecard", "id": "4", "published": True, "fixture_id": "", "date": "2026-06-22", "teams": [A, C],
            "outcome": ("win", C), "sides": {A: side(98, "15.2", 10), C: side(99, "12", 3)}, "overs_limit": "20", "url": "/scorecards/4"},
    # waiting for approval -> listed, not counted
    "a:5": {"kind": "scorecard", "id": "5", "published": False, "fixture_id": "", "date": "2026-06-29", "teams": [A, B],
            "outcome": ("win", B), "sides": {}, "overs_limit": "20", "url": "/scorecards/5"},
    # no result in yet -> listed, not counted
    "f:f6": {"kind": "fixture", "id": "f6", "published": True, "fixture_id": "f6", "date": "2026-07-06", "teams": [B, C],
             "outcome": None, "sides": {}, "overs_limit": "20", "url": "/live/f6"},
    # cross-group: D (group B) beat A (group A), one innings only -> points yes, net run rate no
    "f:f7": {"kind": "fixture", "id": "f7", "published": True, "fixture_id": "f7", "date": "2026-07-13", "teams": [D, A],
             "outcome": ("win", D), "sides": {D: side(170, "20", 4)}, "overs_limit": "20", "url": "/live/f7"},
}

for _ref, _info in INFOS.items():
    _info["ref"] = _ref

LEAGUE = {"id": "L-TEST1", "name": "Winter T20", "season": "2026",
          "groups": [{"id": "L-TEST1-A", "name": "A", "club_ids": ["club-a", "club-b", "club-c"]},
                     {"id": "L-TEST1-B", "name": "B", "club_ids": ["club-d"]}],
          "match_refs": list(INFOS)}


RULES = {"format": "T20", "overs": 20, "points_win": 2, "points_tie": 1, "points_no_result": 1, "points_loss": 0,
         "points_walkover_win": 2, "points_walkover_loss": 0, "tie_breakers": ["nrr"], "nrr_all_out_full_overs": True}
CONTEXT = {"settings": RULES, "overrides": {}, "playoffs": []}


def payload(monkeypatch, context=None):
    monkeypatch.setattr(m, "_league_match_info", lambda store, ref: INFOS.get(ref))
    return m._league_payload(STORE, LEAGUE, context or CONTEXT)


def table(data, group="A"):
    return {row["club_name"]: row for row in next(g for g in data["groups"] if g["name"] == group)["standings"]}


def test_points_wins_ties_no_results(monkeypatch):
    rows = table(payload(monkeypatch))
    assert (rows[A]["played"], rows[A]["won"], rows[A]["lost"], rows[A]["tied"], rows[A]["no_result"], rows[A]["points"]) == (4, 1, 2, 1, 0, 3)
    assert (rows[B]["played"], rows[B]["won"], rows[B]["lost"], rows[B]["tied"], rows[B]["no_result"], rows[B]["points"]) == (2, 0, 1, 0, 1, 1)
    assert (rows[C]["played"], rows[C]["won"], rows[C]["lost"], rows[C]["tied"], rows[C]["no_result"], rows[C]["points"]) == (3, 1, 0, 1, 1, 4)


def test_order_points_then_nrr(monkeypatch):
    data = payload(monkeypatch)
    assert [row["club_name"] for row in next(g for g in data["groups"] if g["name"] == "A")["standings"]] == [C, A, B]


def test_net_run_rate_all_out_counts_full_overs(monkeypatch):
    rows = table(payload(monkeypatch))
    # A: for 150+140+98 = 388 in 120+120+120 (all out -> 20 ov) balls; against 120+140+99 = 359 in 120+120+72
    assert rows[A]["nrr"] == round(388 * 6 / 360 - 359 * 6 / 312, 3)
    # B: only the win/loss game (no result left out)
    assert rows[B]["nrr"] == round(120 * 6 / 120 - 150 * 6 / 120, 3)
    # C: 140 in 120 + 99 in 72; against 140 in 120 + 98 in 120 (A all out)
    assert rows[C]["nrr"] == round(239 * 6 / 192 - 238 * 6 / 240, 3)


def test_same_game_counted_once_and_listed_once(monkeypatch):
    data = payload(monkeypatch)
    refs = [match["ref"] for match in data["matches"]]
    assert "f:f1" not in refs and "f:f2" not in refs  # fixtures of games that have a scorecard
    assert "a:1" in refs and "a:2" in refs


def test_pending_and_no_result_yet_listed_not_counted(monkeypatch):
    data = payload(monkeypatch)
    by_ref = {match["ref"]: match for match in data["matches"]}
    assert by_ref["a:5"]["result"] == "Scorecard waiting for approval"
    assert by_ref["f:f6"]["result"] == "Result not in yet"
    assert by_ref["a:4"]["result"] == f"{C} won" and by_ref["f:f3"]["result"] == "No result" and by_ref["a:2"]["result"] == "Tied"
    assert [match["date"] for match in data["matches"]] == sorted((match["date"] for match in data["matches"]), reverse=True)


def test_cross_group_match_counts_for_each_side_in_its_own_group(monkeypatch):
    data = payload(monkeypatch)
    other = table(data, "B")
    assert (other[D]["played"], other[D]["won"], other[D]["points"]) == (1, 1, 2)
    assert other[D]["nrr"] is None  # one innings only -> no net run rate
    assert table(data)[A]["lost"] == 2


def test_empty_league_and_group():
    data = m._league_payload(STORE, {"id": "L-X", "name": "Empty", "season": "", "groups": [{"id": "L-X-A", "name": "A", "club_ids": []}], "match_refs": []}, CONTEXT)
    assert data["groups"][0]["standings"] == [] and data["matches"] == []


def test_no_rules_yet_no_points(monkeypatch):
    data = payload(monkeypatch, {"settings": None, "overrides": {}, "playoffs": []})
    rows = table(data)
    assert data["rules_set"] is False and all(row["points"] is None and row["nrr"] is None for row in rows.values())
    assert rows[A]["won"] == 1 and rows[C]["won"] == 1


def test_league_own_points_are_used(monkeypatch):
    rules = dict(RULES, points_win=4, points_tie=2, points_no_result=2)
    rows = table(payload(monkeypatch, {"settings": rules, "overrides": {}, "playoffs": []}))
    assert (rows[A]["points"], rows[B]["points"], rows[C]["points"]) == (6, 2, 8)


def test_walkover_and_abandoned_overrides(monkeypatch):
    overrides = {"f:f6": {"kind": "walkover", "winner_club_id": "club-b"}, "a:4": {"kind": "abandoned", "winner_club_id": ""}}
    data = payload(monkeypatch, {"settings": dict(RULES, points_walkover_win=3, points_walkover_loss=-1), "overrides": overrides, "playoffs": []})
    rows = table(data)
    by_ref = {match["ref"]: match for match in data["matches"]}
    assert by_ref["f:f6"]["result"] == f"{B} won by walkover" and by_ref["a:4"]["result"] == "Abandoned (no result)"
    assert rows[B]["points"] == 1 + 3 and rows[C]["points"] == 1 + 1 + 1 - 1  # C: tie, nr, abandoned (nr), walkover loss


def test_playoff_match_not_in_table(monkeypatch):
    data = payload(monkeypatch, {"settings": RULES, "overrides": {}, "playoffs": [{"stage": "final", "match_ref": "a:4"}]})
    rows = table(data)
    assert rows[C]["won"] == 0 and rows[A]["lost"] == 1
    assert next(match for match in data["matches"] if match["ref"] == "a:4")["stage"] == "final"


def test_checklist_steps_have_keys_and_plain_wording():
    """Dec 29 2026 (Dhruvika's screenshot: "Every squad has 11-11 players"): one number when min = max, counts as
    "N of M", and every item has a key for the step-by-step setup guide. README "League registration and fees"."""
    league = {"groups": [{"club_ids": ["club-a", "club-b"]}]}
    settings = {"squad_min": 11, "squad_max": 11, "entry_fee": 150, "fee_required_before_start": True}
    context = {"settings": settings, "fees": {"club-a": {"paid": True}}, "join_requests": [{"status": "pending"}]}
    squads = {"club-a": [{"role": "captain"}] * 11}
    items = {item["key"]: item for item in m._league_checklist(league, context, squads)}
    assert set(items) == {"rules", "teams", "squads", "captains", "fees", "requests"}
    assert items["squads"]["text"] == "Every squad has 11 players (1 of 2 team(s) not yet)"
    assert items["fees"]["text"] == "Every team has paid the entry fee (1 of 2 paid)" and not items["fees"]["ok"]
    assert items["requests"]["text"] == "Answer the requests to join (1 waiting)"
    settings["squad_min"] = 2
    assert m._league_checklist(league, context, squads)[2]["text"].startswith("Every squad has 2 to 11 players")
