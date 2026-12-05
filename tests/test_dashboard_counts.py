"""Dec 5 2026 (Amit: dashboard "Fixtures : 17, Played: 19, Pending: 0" and "Scorecards shows 15 for 19 matches"):
a scored fixture with its uploaded scorecard is one game; Season mode counts this season's fixtures only."""

from app import cricket_store as cs

CLUB = {"id": "club-h", "name": "Heartlake Cricket Club"}


def _fixture(fid, day, opponent, result="", status="Completed", us="", them=""):
    return {"id": fid, "club_id": "club-h", "club_name": "Heartlake Cricket Club", "date": day, "opponent": opponent,
            "status": status, "result": result, "heartlake_score": us, "opponent_score": them}


def _card(aid, day, winner, loser_first=True, match_id=""):
    teams = ["Imran XI", "Heartlake Cricket Club"] if loser_first else ["Heartlake Cricket Club", "Imran XI"]
    return {"id": aid, "status": "Approved", "archive_date": day, "match_id": match_id, "file_name": f"{aid}.jpg", "club_id": "club-h",
            "extraction_template": {"match": {"date": day, "result": f"{winner} won by 5 runs", "teams": {"team_1": teams[0], "team_2": teams[1]}},
                                   "innings": [{"inning_number": 1, "batting_team": teams[0], "bowling_team": teams[1], "batting": [{"player": {"name": "A"}, "runs": 5}]}]}}


def test_scored_fixture_and_its_uploaded_card_count_once():
    fixtures = [_fixture("f1", "2026-07-05", "Imran XI", "Heartlake Cricket Club won by 5 runs"),
                _fixture("f2", "2026-07-12", "Imran XI", "TBD", status="Scheduled")]
    same_day = _card("a1", "2026-07-05", "Heartlake Cricket Club")            # same date + same other team
    linked = _card("a2", "2026-07-05", "Heartlake Cricket Club", match_id="f1")  # linked to the fixture
    other = _card("a3", "2026-06-28", "Imran XI")                             # a game with no fixture
    record = cs.club_match_record(fixtures, [same_day, linked, other], CLUB)
    assert record["matches_played"] == 2
    assert (record["matches_won"], record["matches_lost"]) == (1, 1)
    assert record["matches_with_scorecard"] == 2  # the fixture got its card, the other game is a card


def test_scored_fixture_without_a_card_is_played_without_a_scorecard():
    fixtures = [_fixture("f1", "2026-07-05", "Imran XI", "Heartlake Cricket Club won by 5 runs")]
    record = cs.club_match_record(fixtures, [], CLUB)
    assert record["matches_played"] == 1 and record["matches_with_scorecard"] == 0


def test_season_fixture_counts_ignore_uploaded_cards():
    store = {"fixtures": [_fixture("f1", "2026-07-05", "Imran XI", "Heartlake Cricket Club won by 5 runs"),
                          _fixture("f2", "2026-07-12", "Imran XI", "TBD", status="Scheduled"),
                          _fixture("f3", "2026-07-19", "Eugene XI", "TBD", status="Scheduled")],
             "members": [], "archive_uploads": [_card("a3", "2026-06-28", "Imran XI"), _card("a4", "2026-06-21", "Heartlake Cricket Club")],
             "club": CLUB}
    summary = cs.build_summary(store)
    assert (summary["fixture_count"], summary["season_fixtures_played"], summary["season_fixtures_pending"]) == (3, 1, 2)
    assert summary["matches_played"] == 3  # the club's record still includes the uploaded games
