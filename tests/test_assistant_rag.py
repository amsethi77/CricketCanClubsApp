"""Dec 3 2026 (Dhruvika: "Which club is best performing" got "I don't have the full league table right now".
"Needs to be trained using our data. RAG should be used here"). README "AI Assistant uses the club data (RAG)"."""

from app import assistant_rag as rag
from app import main as m

DOCS = [
    {"id": "ranking:2026", "kind": "ranking", "year": "2026", "entities": ["Heartlake Cricket Club", "Imran XI"],
     "title": "Club rankings - best performing clubs, 2026 season",
     "text": "Clubs ranked by win rate:\n1. Heartlake Cricket Club: played 7, won 4, lost 3, win rate 57%\n2. Imran XI: played 2, won 1, lost 1, win rate 50%"},
    {"id": "ranking:2024", "kind": "ranking", "year": "2024", "entities": ["Police Community"],
     "title": "Club rankings - best performing clubs, 2024 season",
     "text": "Clubs ranked by win rate:\nFewer than 2 decided matches (not ranked): Police Community (played 1, won 1, lost 0)"},
    {"id": "ranking:all", "kind": "ranking", "year": "all", "entities": ["Heartlake Cricket Club", "Coca Cola XI"],
     "title": "Club rankings - best performing clubs, all seasons",
     "text": "Clubs ranked by win rate:\n1. Heartlake Cricket Club: played 8, won 5, lost 3, win rate 62%\n2. Coca Cola XI: played 2, won 1, lost 1, win rate 50%"},
    {"id": "club:hcc:2026", "kind": "club", "year": "2026", "entities": ["Heartlake Cricket Club"], "scoped": True,
     "title": "Heartlake Cricket Club - results, 2026 season", "text": "Heartlake Cricket Club: played 7, won 4, lost 3."},
    {"id": "leaders:2026", "kind": "leaders", "year": "2026", "entities": [],
     "title": "Top run scorers and wicket takers, all clubs, 2026 season", "text": "Most runs: Amit S 68; Steve W 27\nMost wickets: Amit S 13"},
    {"id": "player:amit", "kind": "player", "year": "all", "entities": ["Amit S", "Amit Sethi"], "scoped": True,
     "title": "Player Amit S (Amit Sethi)", "text": "Amit S, Player ID 1000. Seasons - 2026: 6 matches, 68 runs."},
    {"id": "match:a-1", "kind": "match", "year": "2026", "entities": ["Heartlake Cricket Club", "Imran XI"],
     "title": "Match 2026-09-06: Imran XI vs Heartlake Cricket Club", "text": "Imran XI 219/8 v Heartlake Cricket Club 125/10. Result: Imran XI won by 94 runs."},
    {"id": "fixtures:none", "kind": "fixtures", "year": "2026", "entities": [], "title": "Upcoming fixtures", "text": "No upcoming fixtures are scheduled."},
]


def ids(question: str, **kw) -> list[str]:
    return [doc["id"] for doc in rag.retrieve(question, DOCS, latest_year="2026", **kw)]


def test_best_club_question_finds_the_rankings_of_the_current_season_first():
    assert ids("Which club is best performing")[0] == "ranking:2026"


def test_a_year_in_the_question_wins():
    assert ids("which team was best in 2024")[0] == "ranking:2024"


def test_named_players_clubs_and_intents():
    assert ids("what are Amit Sethi's stats")[0] == "player:amit"
    assert ids("how is Heartlake doing")[0] == "club:hcc:2026"
    assert ids("who scored the most runs")[0] == "leaders:2026"
    assert ids("when is our next match")[0] == "fixtures:none"
    assert ids("how did we do against Imran XI")[0] == "match:a-1"


def test_one_club_facts_need_that_club_to_be_asked():
    assert "club:hcc:2026" not in ids("who scored the most runs")


def test_context_is_kept_short():
    big = [{**DOCS[0], "id": f"d{i}", "text": "x " * 2000} for i in range(10)]
    picked = rag.retrieve("best club", big, max_chars=7000)
    assert sum(len(doc["text"]) for doc in picked) <= 7000 + 4100


def test_built_in_answer_for_best_club():
    picked = rag.retrieve("Which club is best performing", DOCS, latest_year="2026")
    text = m._assistant_rag_direct_answer({}, "Which club is best performing", picked)
    assert text.startswith("**Heartlake Cricket Club** is the best performing club (2026 season): played 7, won 4")
    assert "Imran XI" in text
    overall = m._assistant_rag_direct_answer({}, "which club has the most wins overall", rag.retrieve("which club has the most wins overall", DOCS, latest_year="2026"))
    assert "(all seasons)" in overall
    thin = m._assistant_rag_direct_answer({}, "which club was best in 2024", rag.retrieve("which club was best in 2024", DOCS, latest_year="2026"))
    assert thin.startswith("In 2024 no club played 2 or more matches")
    assert m._assistant_rag_direct_answer({}, "who scored the most runs", rag.retrieve("who scored the most runs", DOCS)) == ""


def test_club_records_count_wins_losses_and_net_run_rate():
    record = m._rag_new_record("Heartlake")
    win = {"outcome": "win", "winner": 0, "overs_limit": 20, "sides": [{"runs": 150, "wickets": 5, "overs": "20"}, {"runs": 120, "wickets": 10, "overs": "18"}]}
    loss = {"outcome": "win", "winner": 1, "overs_limit": 20, "sides": [{"runs": 100, "wickets": 9, "overs": "20"}, {"runs": 101, "wickets": 2, "overs": "15"}]}
    m._rag_add_game(record, win, 0)
    m._rag_add_game(record, loss, 0)
    line = m._rag_record_line(record)
    assert line.startswith("played 2, won 1, lost 1, win rate 50%")
    # all out in 18 overs counts as 20 overs: (250/40 - 221/35) * 6
    assert record["nrr"] == round(250 * 6 / 240 - 221 * 6 / 210, 2)
    assert line.endswith("last results (oldest to latest) W L")
