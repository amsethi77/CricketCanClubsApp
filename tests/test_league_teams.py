"""Dec 31 2026 (Amit: "make sure the clubs can nominate multiple teams in different or same leagues"): a club's 2nd
team in a league has its own key and name, counts only for itself in the table, and belongs to its club everywhere.
README "League teams: several teams of one club"."""

from app import main as m

CLUBS = [
    {"id": "club-a", "name": "Heartlake Cricket Club", "short_name": "Heartlake", "aliases": ["Heartlake CC"]},
    {"id": "club-b", "name": "Coca Cola XI", "short_name": "Coca Cola XI"},
]


def test_team_club_of_a_key():
    assert m._team_club("club-a") == "club-a"
    assert m._team_club("club-a~2") == "club-a"


def test_team_clubs_give_each_team_its_name_and_only_the_first_team_the_aliases():
    league = {"groups": [{"club_ids": ["club-a", "club-a~2", "club-b"]}], "team_names": {"club-a~2": "Heartlake B"}}
    teams = m._league_team_clubs({"clubs": CLUBS}, league)
    assert teams["club-a"]["name"] == "Heartlake Cricket Club" and teams["club-a"]["aliases"] == ["Heartlake CC"]
    assert teams["club-a~2"]["name"] == "Heartlake B" and teams["club-a~2"]["short_name"] == "Heartlake B"
    assert teams["club-a~2"]["id"] == "club-a" and teams["club-a~2"]["aliases"] == []
    assert teams["club-b"]["name"] == "Coca Cola XI"


def test_points_go_to_the_right_team_of_the_club(monkeypatch):
    league = {"id": "L-T", "name": "T", "groups": [{"id": "g", "name": "A", "club_ids": ["club-a", "club-a~2", "club-b"]}],
              "team_names": {"club-a~2": "Heartlake B"}, "match_refs": ["f:1", "f:2"]}
    infos = {
        "f:1": {"ref": "f:1", "kind": "fixture", "id": "1", "published": True, "fixture_id": "1", "date": "2027-01-02", "teams": ["Heartlake B", "Coca Cola XI"],
                "outcome": ("win", "Heartlake B"), "sides": {}, "overs_limit": "20", "url": "/live/1"},
        "f:2": {"ref": "f:2", "kind": "fixture", "id": "2", "published": True, "fixture_id": "2", "date": "2027-01-09", "teams": ["Heartlake Cricket Club", "Heartlake B"],
                "outcome": ("win", "Heartlake Cricket Club"), "sides": {}, "overs_limit": "20", "url": "/live/2"},
    }
    monkeypatch.setattr(m, "_league_match_info", lambda store, ref: infos.get(ref))
    settings = {"points_win": 2, "points_tie": 1, "points_no_result": 1, "points_loss": 0, "points_walkover_win": 2, "points_walkover_loss": 0,
                "tie_breakers": ["wins"], "nrr_all_out_full_overs": True, "overs": 20}
    payload = m._league_payload({"clubs": CLUBS, "fixtures": [], "archive_uploads": []}, league,
                                {"settings": settings, "overrides": {}, "playoffs": []})
    rows = {row["club_name"]: row for row in payload["groups"][0]["standings"]}
    assert rows["Heartlake B"]["won"] == 1 and rows["Heartlake B"]["lost"] == 1
    assert rows["Heartlake Cricket Club"]["won"] == 1 and rows["Heartlake Cricket Club"]["played"] == 1
    assert rows["Coca Cola XI"]["lost"] == 1
    assert [match["club_ids"] for match in payload["matches"]] == [["club-a", "club-a~2"], ["club-a~2", "club-b"]]
