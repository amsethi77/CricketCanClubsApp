"""Dec 27 2026 (Amit: "we need to test the league or series as well"). Points table of a league / series: win 2, tie
or no result 1, loss 0, then net run rate (all out = full overs; only games with both innings' runs and overs;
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


def payload(monkeypatch):
    monkeypatch.setattr(m, "_league_match_info", lambda store, ref: INFOS.get(ref))
    return m._league_payload(STORE, LEAGUE)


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
    data = m._league_payload(STORE, {"id": "L-X", "name": "Empty", "season": "", "groups": [{"id": "L-X-A", "name": "A", "club_ids": []}], "match_refs": []})
    assert data["groups"][0]["standings"] == [] and data["matches"] == []
