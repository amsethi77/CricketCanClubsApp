"""Dec 27 2026 (Amit: "Let's do it and not hard code any value. Each league admin should setup these before he initiates
the league."). The league rules engine: settings, points table, tie-breakers, playoffs, stats, fixtures.
README "League rules, squads, playoffs and stats"."""

import itertools

from app import league_engine as e

GOOD = {
    "format": "T25", "overs": 25, "playing_xi": 11, "squad_min": 11, "squad_max": 15, "rounds": 1,
    "playoff_min_matches": 3, "award_min_innings": 2, "award_min_balls": 30, "award_min_overs": 4, "award_min_wickets": 2,
    "points_win": 4, "points_tie": 2, "points_no_result": 2, "points_loss": 0, "points_walkover_win": 4, "points_walkover_loss": -1,
    "tie_breakers": ["wins", "nrr"], "nrr_all_out_full_overs": True, "allow_eligibility_exceptions": True,
    "playoff_format": "qualifiers", "transfer_rule": "before_deadline", "transfer_deadline": "2027-06-30",
    "registration_deadline": "2027-04-30", "start_date": "2027-05-01", "end_date": "2027-08-31", "rules_text": "Pink ball.",
    "registration_open": True, "entry_fee": 150, "fee_currency": "cad", "fee_due_date": "2027-04-15", "fee_required_before_start": True,
}


def test_every_rule_is_required_nothing_defaulted():
    settings, problems = e.validate_settings({})
    assert settings == {"rules_text": ""}
    assert len(problems) >= len(e.REQUIRED_FIELDS)
    for field in e.REQUIRED_FIELDS:
        partial = {key: value for key, value in GOOD.items() if key != field}
        assert e.validate_settings(partial)[1], f"{field} missing was accepted"


def test_good_settings_kept_as_given():
    settings, problems = e.validate_settings(GOOD)
    assert problems == []
    assert settings["overs"] == 25 and settings["points_win"] == 4 and settings["points_walkover_loss"] == -1
    assert settings["tie_breakers"] == ["wins", "nrr"] and settings["transfer_deadline"] == "2027-06-30"
    assert e.validate_settings(dict(GOOD, overs="25", points_win="4"))[0]["points_win"] == 4


def test_settings_checks():
    for bad in ({"overs": 0}, {"overs": 51}, {"squad_min": 16}, {"squad_min": 9}, {"points_win": 0}, {"tie_breakers": ["wins", "wins"]},
                {"tie_breakers": ["coin_toss"]}, {"tie_breakers": []}, {"format": "T10"}, {"end_date": "2027-04-01"}, {"playoff_format": "top8"},
                {"transfer_deadline": ""}, {"start_date": "May 1"}, {"nrr_all_out_full_overs": "maybe"}, {"overs": 20.5}):
        assert e.validate_settings(dict(GOOD, **bad))[1], bad


def win(a, b, winner, sa=None, sb=None):
    return {"club_ids": [a, b], "kind": "win", "winner": winner, "sides": [sa, sb]}


def side(runs, overs, wickets=5):
    return {"runs": runs, "overs": overs, "wickets": wickets}


NAMES = {"a": "Alpha", "b": "Bravo", "c": "Charlie", "d": "Delta"}


def test_points_from_the_league_values():
    settings = e.validate_settings(GOOD)[0]
    results = [win("a", "b", "a", side(150, "25"), side(120, "25")),
               {"club_ids": ["a", "c"], "kind": "tie", "winner": None, "sides": [side(140, "25"), side(140, "25")]},
               {"club_ids": ["b", "c"], "kind": "nr", "winner": None, "sides": [side(40, "6"), None]},
               {"club_ids": ["c", "d"], "kind": "walkover", "winner": "c", "sides": [None, None]}]
    rows = {row["club_id"]: row for row in e.standings(["a", "b", "c", "d"], NAMES, results, settings)}
    assert (rows["a"]["points"], rows["b"]["points"], rows["c"]["points"], rows["d"]["points"]) == (6, 2, 8, -1)
    assert rows["c"]["walkovers"] == 1 and rows["d"]["lost"] == 1 and rows["b"]["no_result"] == 1
    # net run rate: no result and walkover left out; all out = full 25 overs
    assert rows["a"]["nrr"] == round(290 * 6 / 300 - 260 * 6 / 300, 3)
    assert rows["d"]["nrr"] is None


def test_all_out_rule_follows_the_setting():
    on = e.validate_settings(GOOD)[0]
    off = dict(on, nrr_all_out_full_overs=False)
    results = [win("a", "b", "b", side(98, "15.2", 10), side(99, "12", 3))]
    assert e.standings(["a", "b"], NAMES, results, on)[1]["nrr"] == round(98 * 6 / 150 - 99 * 6 / 72, 3)
    assert e.standings(["a", "b"], NAMES, results, off)[1]["nrr"] == round(98 * 6 / 92 - 99 * 6 / 72, 3)


def test_tie_breakers_in_the_league_order():
    base = e.validate_settings(GOOD)[0]
    # a and b level on points (8): a has 2 wins, b has 1 win + 2 ties... use points 4/2: a W W, b W T T
    results = [win("a", "c", "a", side(100, "25"), side(99, "25")), win("a", "d", "a", side(100, "25"), side(99, "25")),
               win("a", "e", "e", side(50, "25"), side(200, "25")),
               win("b", "c", "b", side(200, "25"), side(100, "25")),
               {"club_ids": ["b", "d"], "kind": "tie", "winner": None, "sides": [side(150, "25"), side(150, "25")]},
               {"club_ids": ["b", "e"], "kind": "tie", "winner": None, "sides": [side(150, "25"), side(150, "25")]}]
    names = dict(NAMES, e="Echo")
    by_wins = [row for row in e.standings(list(names), names, results, dict(base, tie_breakers=["wins", "nrr"])) if row["club_id"] in "ab"]
    by_nrr = [row for row in e.standings(list(names), names, results, dict(base, tie_breakers=["nrr", "wins"])) if row["club_id"] in "ab"]
    assert by_wins[0]["points"] == by_wins[1]["points"] == 8
    assert [row["club_id"] for row in by_wins] == ["a", "b"]  # a: 2 wins, b: 1 win + 2 ties
    assert [row["club_id"] for row in by_nrr] == ["b", "a"]  # b has the better run rate


def test_head_to_head_breaks_a_two_way_tie():
    settings = dict(e.validate_settings(GOOD)[0], tie_breakers=["head_to_head", "nrr"])
    results = [win("a", "b", "b", side(100, "25"), side(101, "20")), win("a", "c", "a", side(300, "25"), side(100, "25")),
               win("b", "c", "c", side(100, "25"), side(101, "25"))]
    rows = e.standings(["a", "b", "c"], NAMES, results, settings)
    level = [row for row in rows if row["points"] == 4]
    assert len(level) == 3  # all on one win -> head-to-head among three is level too -> net run rate decides
    two = [win("a", "b", "b", side(100, "25"), side(101, "20")), win("a", "c", "a", side(300, "25"), side(100, "25"))]
    rows = e.standings(["a", "b", "c"], NAMES, two, settings)
    assert [row["club_id"] for row in rows[:2]] == ["b", "a"]  # a and b on 4; b beat a


def test_playoff_plans_and_progress():
    seeds = ["a", "b", "c", "d"]
    q = e.playoff_plan("qualifiers", seeds)
    assert [slot["stage"] for slot in q] == ["q1", "elim", "q2", "final"]
    progress = e.resolve_playoffs(q, {"q1": "b", "elim": "c"})
    by = {slot["stage"]: slot for slot in progress}
    assert by["q2"]["teams"] == ["a", "c"]  # loser of Q1 v winner of the Eliminator
    assert by["final"]["teams"] == ["b", None] and by["final"]["winner"] is None
    done = {slot["stage"]: slot for slot in e.resolve_playoffs(q, {"q1": "b", "elim": "c", "q2": "c", "final": "c"})}
    assert done["final"]["teams"] == ["b", "c"] and done["final"]["winner"] == "c"
    semis = e.playoff_plan("semis", seeds)
    assert (semis[0]["home"], semis[0]["away"], semis[1]["home"], semis[1]["away"]) == ("a", "d", "b", "c")
    assert e.playoff_plan("final", seeds) == [{"stage": "final", "home": "a", "away": "b"}]
    assert e.playoff_plan("none", seeds) == [] and e.playoff_plan("semis", ["a", "b", "c"]) == []


def test_seeds_one_and_two_groups():
    table = lambda ids: [{"club_id": i, "points": 0, "won": 0, "nrr": None} for i in ids]
    assert e.playoff_seeds([{"standings": table(["a", "b", "c", "d"])}], {}) == ["a", "b", "c", "d"]
    seeds = e.playoff_seeds([{"standings": table(["a1", "a2", "a3"])}, {"standings": table(["b1", "b2"])}], {})
    assert seeds[:4] == ["a1", "b1", "a2", "b2"]
    semis = e.playoff_plan("semis", seeds)
    assert (semis[0]["home"], semis[0]["away"], semis[1]["home"], semis[1]["away"]) == ("a1", "b2", "b1", "a2")


def test_fielders_from_how_out():
    assert e.fielders_of("c Amit S b Aneesh") == ("catch", ["Amit S"])
    assert e.fielders_of("Ct Dikshit b Kirron") == ("catch", ["Dikshit"])
    assert e.fielders_of("c & b Kirron") == ("catch", ["Kirron"])
    assert e.fielders_of("st Rohan b Raj") == ("stumping", ["Rohan"])
    assert e.fielders_of("run out (Steve / John)") == ("run_out", ["Steve", "John"])
    assert e.fielders_of("lbw b Aneesh") == ("", []) and e.fielders_of("b Aneesh") == ("", [])


def card(card_id, batting, bowling, mom=""):
    return {"id": card_id, "man_of_match_key": mom, "innings": [{"team": "Alpha", "bowling_team": "Bravo", "batting": batting, "did_not_bat": [], "bowling": bowling}]}


def test_player_stats_and_awards_with_thresholds():
    names = {"p1": "Amit", "p2": "Ravi", "p3": "Steve", "p4": "John"}
    key_for = lambda name, team: {"Steve": "p3", "John": "p4"}.get(name, "")
    cards = [
        card("m1", [{"player_key": "p1", "name": "Amit", "runs": 60, "balls": 40, "not_out": False, "dismissal": "c Steve b John"},
                    {"player_key": "p2", "name": "Ravi", "runs": 10, "balls": 5, "not_out": True, "dismissal": "not out"}],
             [{"player_key": "p4", "name": "John", "overs": "4", "runs": 20, "wickets": 2}, {"player_key": "p3", "name": "Steve", "overs": "1.3", "runs": 5, "wickets": 1}], mom="p1"),
        card("m2", [{"player_key": "p1", "name": "Amit", "runs": 104, "balls": 70, "not_out": True, "dismissal": "not out"}],
             [{"player_key": "p4", "name": "John", "overs": "3.2", "runs": 30, "wickets": 1}], mom="p1"),
    ]
    stats = e.player_stats(cards, key_for, names.get)
    assert stats["p1"]["runs"] == 164 and stats["p1"]["outs"] == 1 and stats["p1"]["batting_average"] == 164
    assert stats["p1"]["highest"] == 104 and stats["p1"]["highest_not_out"] and stats["p1"]["fifties"] == 1 and stats["p1"]["hundreds"] == 1
    assert stats["p1"]["player_of_match"] == 2 and stats["p1"]["appearances"] == 2
    assert stats["p4"]["wickets"] == 3 and stats["p4"]["bowl_balls"] == 44 and stats["p4"]["overs"] == "7.2" and stats["p4"]["best_bowling"] == "2/20"
    assert stats["p3"]["catches"] == 1 and stats["p3"]["appearances"] == 1
    settings = dict(e.validate_settings(GOOD)[0], award_min_innings=2, award_min_overs=4, award_min_wickets=2)
    boards = {board["key"]: board for board in e.leaderboards(stats, settings)}
    assert [row["key"] for row in boards["runs"]["rows"]] == ["p1", "p2"]
    assert [row["key"] for row in boards["batting_average"]["rows"]] == ["p1"]  # Ravi: one innings, never out
    assert [row["key"] for row in boards["economy"]["rows"]] == ["p4"]  # Steve bowled 1.3 overs (< 4)
    assert boards["economy"]["rule"] == "at least 4 overs"
    assert [row["key"] for row in boards["player_of_match"]["rows"]] == ["p1"]
    # Dec 28 2026: "at least 1 over / 1 wicket", not "1 overs / 1 wickets"
    one = {board["key"]: board for board in e.leaderboards(stats, dict(settings, award_min_innings=1, award_min_balls=1, award_min_overs=1, award_min_wickets=1))}
    assert one["economy"]["rule"] == "at least 1 over" and one["bowling_average"]["rule"] == "at least 1 wicket"
    assert one["strike_rate"]["rule"] == "at least 1 innings and 1 ball"


def test_round_robin_everyone_meets_everyone():
    for count in (2, 3, 4, 5, 6, 7):
        teams = [f"t{i}" for i in range(count)]
        schedule = e.round_robin(teams, 1)
        pairs = [frozenset(pair) for day in schedule for pair in day]
        assert sorted(map(sorted, pairs)) == sorted(map(sorted, map(frozenset, itertools.combinations(teams, 2))))
        for day in schedule:  # nobody plays twice on a day
            playing = [team for pair in day for team in pair]
            assert len(playing) == len(set(playing))
    double = e.round_robin(["a", "b", "c", "d"], 2)
    assert len([pair for day in double for pair in day]) == 12
    homes = {pair for day in double for pair in day}
    assert ("a", "b") in homes or ("b", "a") in homes
    assert all((away, home) in homes for home, away in homes)  # home and away swap in the second round
    assert e.round_robin(["a"], 1) == []



def test_registration_and_fee_rules():
    """Dec 29 2026: registration on / off and the entry fee are the league admin's own rules - nothing is filled in."""
    settings, problems = e.validate_settings(GOOD)
    assert not problems, problems
    assert settings["registration_open"] is True and settings["entry_fee"] == 150 and settings["fee_currency"] == "CAD"
    assert settings["fee_due_date"] == "2027-04-15" and settings["fee_required_before_start"] is True
    _, problems = e.validate_settings({k: v for k, v in GOOD.items() if k not in ("entry_fee", "registration_open")})
    assert any("Entry fee" in p for p in problems) and any("ask to join" in p for p in problems)
    for bad, word in ((dict(GOOD, entry_fee=-5), "Entry fee"), (dict(GOOD, entry_fee="abc"), "Entry fee"), (dict(GOOD, fee_currency="dollars"), "currency"),
                      (dict(GOOD, fee_due_date=""), "due"), (dict(GOOD, fee_required_before_start=""), "paid before")):
        _, problems = e.validate_settings(bad)
        assert any(word in p for p in problems), (bad, problems)
    free, problems = e.validate_settings(dict(GOOD, entry_fee=0, fee_currency="", fee_due_date="", fee_required_before_start=""))
    assert not problems and free["entry_fee"] == 0 and "fee_currency" not in free  # free league: nothing else asked
    assert e.validate_settings(dict(GOOD, entry_fee="99.5"))[0]["entry_fee"] == 99.5
