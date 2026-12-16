"""Dec 10 2026 (Amit: "We need to align the look and feel just same as how it is in this video - availability, players
stats, rankings"): the rankings page has Batters / Bowlers / Fielders / Clubs / Captains tabs, each player row says his
club, and the Captains tab counts matches captained this season and wins. README "Video look"."""

from app import main as m

STORE = {
    "clubs": [
        {"id": "club-heartlake", "name": "Heartlake Cricket Club", "short_name": "Heartlake"},
        {"id": "club-coca-cola-xi", "name": "Coca Cola XI", "short_name": "Coca Cola XI"},
    ],
    "members": [
        {"id": "aneesh", "player_id": "1001", "name": "Aneesh", "primary_club_id": "club-heartlake"},
        {"id": "dikshit", "name": "Dikshit", "primary_club_id": "club-heartlake"},
        {"id": "imran", "name": "Imran", "primary_club_id": "club-coca-cola-xi"},
        {"id": "loner", "name": "Loner", "primary_club_name": "Somewhere XI"},
        {"id": "nobody", "name": "Nobody"},
    ],
}


def game(gid, date, winner, captains, outcome="win", lineup=None):
    return {
        "id": gid, "date": date, "year": date[:4], "teams": ["Heartlake Cricket Club", "Coca Cola XI"],
        "club_ids": ["club-heartlake", "club-coca-cola-xi"], "club_names": ["Heartlake Cricket Club", "Coca Cola XI"],
        "outcome": outcome, "winner": winner,
        "card": {"captains": captains, "lineup_roles": lineup or []},
    }


def by_name(store, name, team):
    return next((member for member in store["members"] if member["name"] == name), None)


def test_member_clubs_uses_short_name_and_both_keys():
    clubs = m._rankings_member_clubs(STORE)
    assert clubs["aneesh"] == "Heartlake" and clubs["1001"] == "Heartlake"
    assert clubs["imran"] == "Coca Cola XI"
    assert clubs["loner"] == "Somewhere XI"
    assert "nobody" not in clubs


def test_captains_counted_by_wins_only_picked_captains(monkeypatch):
    games = [
        game("g1", "2026-06-01", 0, [{"team": "Heartlake Cricket Club", "name": "Aneesh"}, {"team": "Coca Cola XI", "name": "Imran"}]),
        game("g2", "2026-06-08", 0, [{"team": "Heartlake Cricket Club", "name": "Aneesh"}]),
        game("g3", "2026-06-15", 1, [{"team": "Heartlake Cricket Club", "name": "Dikshit"}, {"team": "Coca Cola XI", "name": "Imran"}]),
        # the app's "usual captain" guess never counts
        game("g4", "2026-06-22", 0, [{"team": "Heartlake Cricket Club", "name": "Dikshit", "captain_auto": True}]),
        # a captain picked in the live line-up counts; the same side is counted once
        game("g5", "2026-06-29", None, [{"team": "Coca Cola XI", "name": "Imran"}], outcome="no_result",
             lineup=[{"team": "Coca Cola XI", "roles": {"captain": "Imran"}}]),
        # another season
        game("g6", "2025-06-01", 0, [{"team": "Heartlake Cricket Club", "name": "Dikshit"}]),
    ]
    monkeypatch.setattr(m, "_rag_card_games", lambda store: games)
    monkeypatch.setattr(m, "_member_for_card_name", by_name)
    rows = m._season_captain_rankings(STORE, "2026")
    assert [(row["player_name"], row["played"], row["won"], row["lost"], row["rank"]) for row in rows] == [
        ("Aneesh", 2, 2, 0, 1), ("Imran", 3, 1, 1, 2), ("Dikshit", 1, 0, 1, 3)]
    assert rows[0]["club"] == "Heartlake" and rows[0]["win_rate"] == 1.0 and rows[0]["member_id"] == "aneesh"
    assert rows[1]["win_rate"] == round(1 / 3, 3)
    # one club only
    only = m._season_captain_rankings(STORE, "2026", "club-coca-cola-xi")
    assert [row["player_name"] for row in only] == ["Imran"]
    assert m._season_captain_rankings(STORE, "2024") == []


def test_unknown_captain_name_is_skipped(monkeypatch):
    monkeypatch.setattr(m, "_rag_card_games", lambda store: [game("g1", "2026-06-01", 0, [{"team": "Heartlake Cricket Club", "name": "Ghost"}])])
    monkeypatch.setattr(m, "_member_for_card_name", by_name)
    assert m._season_captain_rankings(STORE, "2026") == []


def test_rankings_api_has_captains_and_clubs(monkeypatch):
    payload = m._season_rankings({"members": [], "member_year_stats": [], "clubs": []})
    assert payload["captains"] == []
