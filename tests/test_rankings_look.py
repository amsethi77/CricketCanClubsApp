"""Dec 10 2026 (Amit: "We need to align the look and feel just same as how it is in this video - availability, players
stats, rankings"): the rankings page has Batters / Bowlers / Fielders / Clubs / Captains tabs, each player row says his
club, and the Captains tab counts matches captained this season and wins. README "Video look"."""

from app import main as m
from starlette.requests import Request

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


def test_rankings_seasons_include_year_stats_and_current_year():
    current_year = str(m.datetime.now(m.ZoneInfo(m.APP_TIMEZONE)).year)
    years = m._ranking_season_years({
        "fixtures": [],
        "archive_uploads": [],
        "member_year_stats": [{"season_year": "2025"}, {"season_year": "2999"}],
        "club_year_stats": [{"season_year": "2024"}],
    })
    assert years == sorted({current_year, "2025", "2024"}, reverse=True)


def test_rankings_api_defaults_to_current_year_and_accepts_selected_year(monkeypatch):
    current_year = str(m.datetime.now(m.ZoneInfo(m.APP_TIMEZONE)).year)
    store = {"clubs": []}
    seasons_seen = []

    def season_rankings(_store, season):
        seasons_seen.append(season)
        return {
            "minimum_matches": 3,
            "batting": [],
            "bowling": [],
            "fielding": [],
            "captains": [],
            "captain_member_ids": [],
        }

    monkeypatch.setattr(m, "load_store", lambda: store)
    monkeypatch.setattr(m, "_ranking_season_years", lambda _store: [current_year, "2025"])
    monkeypatch.setattr(m, "_season_rankings", season_rankings)
    monkeypatch.setattr(m, "_rankings_club_leaders", lambda _store, _season: [])
    request = Request({"type": "http", "headers": []})

    default_payload = m.rankings(request, x_auth_token=None)
    selected_payload = m.rankings(request, year="2025", x_auth_token=None)

    assert default_payload["season"] == current_year
    assert selected_payload["season"] == "2025"
    assert seasons_seen == [current_year, "2025"]


def test_rankings_club_standings_are_filtered_to_selected_year(monkeypatch):
    fixtures = [
        {"id": "match-2025", "date": "2025-06-01", "won": 1, "lost": 0, "nr": 0},
        {"id": "match-2026", "date": "2026-06-01", "won": 0, "lost": 1, "nr": 0},
    ]
    club = {"id": "club-1", "name": "Heartlake Cricket Club"}
    store = {"clubs": [club], "fixtures": fixtures, "archive_uploads": []}
    monkeypatch.setattr(m, "scoped_store_for_club", lambda _store, _club: dict(_store))
    monkeypatch.setattr(m, "_club_stat_fixtures", lambda _store, _club: fixtures)
    monkeypatch.setattr(
        m,
        "build_summary",
        lambda year_store: {
            "matches_played": len(year_store["fixtures"]),
            "matches_won": sum(row["won"] for row in year_store["fixtures"]),
            "matches_lost": sum(row["lost"] for row in year_store["fixtures"]),
            "matches_nr": sum(row["nr"] for row in year_store["fixtures"]),
            "matches_decided": len(year_store["fixtures"]),
        },
    )
    monkeypatch.setattr(
        m,
        "club_recent_form",
        lambda year_fixtures, _archives, _club, limit=5: [row["id"] for row in year_fixtures[:limit]],
    )

    standings = m._rankings_club_leaders(store, "2025")

    assert len(standings) == 1
    assert standings[0]["matches_played"] == 1
    assert standings[0]["matches_won"] == 1
    assert standings[0]["matches_lost"] == 0
    assert standings[0]["recent_form"] == ["match-2025"]
