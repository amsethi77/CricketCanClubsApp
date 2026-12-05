"""Dec 3 2026 (Dhruvika: the AI Assistant should tell about a player "like Wikipedia ... his stats, clubs associated,
captain, highest score or wickets etc... like a story about him", with his first game, last game and recent season).
README "AI Assistant: player stories"."""

from app import main as m


def _member(mid: str, name: str, full: str = "", club: str = "club-a", aliases=None, player_id: str = "") -> dict:
    return {"id": mid, "name": name, "full_name": full, "player_id": player_id or mid, "aliases": aliases or [],
            "club_memberships": [{"club_id": club, "club_name": "Club " + club[-1].upper()}]}


STORE = {
    "clubs": [{"id": "club-a", "name": "Club A"}, {"id": "club-b", "name": "Club B"}],
    "members": [
        _member("1144", "Steve W"),
        _member("1124", "Steve Williams", "Steve Williams", club="club-b"),
        _member("1059", "Steve"),
        _member("1000", "Amit S", "Amit Sethi", aliases=["Sethi"]),
    ],
}


def test_story_questions_are_recognised():
    for question, name in [
        ("Tell me about Steve W", "Steve W"),
        ("who is Amit Sethi?", "Amit Sethi"),
        ("can you tell me more about Steve W please", "Steve W"),
        ("Amit Sethi's career", "Amit Sethi"),
        ("profile of Steve W", "Steve W"),
    ]:
        found = m._STORY_PREFIX.match(question) or m._STORY_SUFFIX.match(question)
        assert found and found.group("name").strip(" ?") == name, question


def test_exact_name_wins_and_aliases_and_ids_work():
    assert [x["id"] for x in m._story_find_members(STORE, "Steve W", "club-a")] == ["1144"]
    assert [x["id"] for x in m._story_find_members(STORE, "Sethi", "club-a")] == ["1000"]
    assert [x["id"] for x in m._story_find_members(STORE, "player 1124", "club-a")] == ["1124"]
    # "St W" fits Steve W and Steve Williams: the player of the club in focus is picked
    assert [x["id"] for x in m._story_find_members(STORE, "St W", "club-a")] == ["1144"]
    # no club in focus -> both, so the assistant asks which one
    assert sorted(x["id"] for x in m._story_find_members(STORE, "St W", "")) == ["1124", "1144"]


def test_non_player_questions_are_left_alone():
    for wanted in ("the rules of cricket", "our next match", "available on Saturday", "Saturday"):
        assert m._story_find_members(STORE, wanted, "club-a") == []


def _facts(**extra):
    first = {"id": "a-1", "date": "2025-09-20", "title": "Club A vs Eagles", "opponent": "Eagles",
             "batting": {"runs": 7, "balls": 9, "not_out": False}, "bowling": {"overs": "3", "runs": 12, "wickets": 1}}
    best = {**first, "id": "a-2", "date": "2026-09-06", "title": "Imran XI vs Club A", "opponent": "Imran XI",
            "batting": {"runs": 34, "balls": 20, "not_out": True}, "bowling": {"overs": "4", "runs": 5, "wickets": 5}}
    facts = {
        "key": "1000", "name": "Amit S", "full_name": "Amit Sethi", "role": "Batter", "batting_style": "Right-hand bat",
        "bowling_style": "Right-arm medium", "city": "Brampton", "country": "Canada", "clubs": ["Club A", "Club B"],
        "summary": {"matches": 2, "batting_innings": 2, "runs": 41, "batting_average": 41, "strike_rate": 141.38, "highest_score": 34,
                    "wickets": 6, "catches": 1, "sixes": 2, "fours": 3, "scores_50_plus": 0, "scores_100_plus": 0},
        "years": [{"season_year": "2025", "matches": 1, "runs": 7, "batting_innings": 1, "wickets": 1, "highest_score": 7},
                  {"season_year": "2026", "matches": 1, "runs": 34, "batting_innings": 1, "batting_average": 34, "wickets": 5, "highest_score": 34}],
        "club_rows": [{"club_name": "Club A", "matches": 1, "runs": 34, "wickets": 5}, {"club_name": "Club B", "matches": 1, "runs": 7, "wickets": 1}],
        # the player page's Career Milestones (public_player_profile debut / last_match)
        "debut": {"id": "a-1", "date": "2025-09-20", "date_label": "Sat 20 Sep 2025", "title": "Club A vs Eagles", "batting": {"runs": 7, "not_out": False}},
        "last_match": {"id": "a-2", "date": "2026-09-06", "date_label": "Sun 06 Sep 2026", "title": "Imran XI vs Club A", "batting": {"runs": 34, "not_out": True}},
        "matches": [first, best],
        "bowling": {"innings": 2, "overs": "7.0", "wickets": 6, "economy": 2.43},
        "bowling_years": {"2026": {"innings": 1, "wickets": 5, "best": "5/5"}},
        "run_outs": 1, "achievements": ["batter", "captain"],
        "best_bat": best, "best_bowl": best, "captain": 1, "vice_captain": 0, "keeper": 0, "man_of_match": 1,
    }
    facts.update(extra)
    return facts


def test_story_starts_like_the_player_page_and_adds_the_rest():
    text = m._player_story_text(_facts())
    # Player Information (same words as the public player page) ...
    assert text.startswith("**Amit Sethi** is a cricketer based in Brampton, Canada. On scorecards he is “Amit S”. Primary role: Batter (Right-hand bat | Right-arm medium). Across his club career, he has represented **Club A**, **Club B**. Player ID 1000.")
    assert "🏆 Top Batter, Captain." in text  # the page's achievement badges
    # ... Career Milestones as on the page ...
    assert "Cricket debut: Sat 20 Sep 2025 · Club A vs Eagles (scored 7)." in text
    assert "Last match played: Sun 06 Sep 2026 · Imran XI vs Club A (scored 34*)." in text
    # ... and on top: career, best matches, captaincy, latest season, clubs, season by season
    assert "Highest score: **34*** against Imran XI, 6 Sep 2026." in text
    assert "Best bowling: **5/5** against Imran XI, 6 Sep 2026." in text
    assert "Fielding: 1 catch, 1 run out." in text
    assert "captain in 1 match" in text and "man of the match 1 time" in text
    assert "**2026 season**" in text and "That is more runs than in 2025 (7)." in text
    assert "**Clubs**" in text and "**Season by season**" in text


def test_experienced_player_wording_from_the_player_page():
    facts = _facts()
    facts["summary"] = {**facts["summary"], "matches": 30}
    assert m._player_story_text(facts).startswith("**Amit Sethi** is an experienced cricketer")


def test_highest_score_without_a_card_is_not_tied_to_the_wrong_match():
    facts = _facts()
    facts["summary"] = {**facts["summary"], "highest_score": 80}
    text = m._player_story_text(facts)
    assert "Highest score: **80**." in text


def test_ai_rewrite_may_not_invent_numbers_or_be_cut_off():
    story = m._player_story_text(_facts())
    good = "**Amit Sethi** is a club batter for Club A. He made his debut on 20 Sep 2025 and his best score is **34**, with best bowling of 5/5 in 2026."
    assert m._story_rewrite_is_safe(good, story)
    assert not m._story_rewrite_is_safe(good.replace("34", "164"), story)  # a number that isn't in the facts
    assert not m._story_rewrite_is_safe("Here is a quick summary for **Amit Sethi**:\n\n• **2026 Season:** Scored **34 runs", story)


def test_story_facts_come_from_the_player_page_data(monkeypatch):
    """Built on top of the public player page (public_player_profile), not a copy of it."""
    called = []
    page = {"player": {"name": "Steve W", "full_name": "", "player_id": "1144", "role": "", "batting_style": "", "bowling_style": "",
                       "city": "", "country": "", "clubs": ["Club A"]},
            "summary": {"matches": 2, "runs": 27, "batting_innings": 2}, "years": [], "clubs": [],
            "debut": {"id": "x", "date": "2026-07-05", "date_label": "Sun 05 Jul 2026", "title": "Club A vs Imran XI"},
            "last_match": None, "bowling": {"summary": {}, "years": []}, "fielding": {"summary": {"run_outs": 0}}, "achievements": ["fielder"]}
    monkeypatch.setattr(m, "public_player_profile", lambda key: called.append(key) or page)
    monkeypatch.setattr(m, "_public_scorecards", lambda store: [])
    facts = m._player_story_facts({"members": [], "clubs": []}, _member("1144", "Steve W"))
    assert called == ["1144"]
    assert facts["debut"]["date_label"] == "Sun 05 Jul 2026" and facts["achievements"] == ["fielder"] and facts["clubs"] == ["Club A"]
    assert "Cricket debut: Sun 05 Jul 2026 · Club A vs Imran XI." in m._player_story_text(facts)
