"""Dec 6 2026 (Dhruvika: "While setting the team for a live scoring, make sure that if the fixture was created and if
any players have given their availability then they should be pre-Selected and if none then show unchecked as it is
right now"). README "Line-ups ticked from availability"."""

from app import main as m

ROSTER = ["Amit S", "Checkley", "Dikshit", "Heshad", "Steve W"] + [f"P{i}" for i in range(1, 12)]


def test_available_players_are_ticked_not_maybe_or_unavailable():
    fixture = {"availability_statuses": {"Amit S": "available", "checkley": "Available", "Steve W": "maybe", "Heshad": "unavailable", "Not On Roster": "available"}}
    got = m._lineup_suggestion(fixture, ROSTER)
    assert got["names"] == ["Amit S", "Checkley"] and got["source"] == "availability"


def test_nobody_answered_nothing_ticked():
    assert m._lineup_suggestion({"availability_statuses": {}}, ROSTER)["names"] == []
    assert m._lineup_suggestion({}, ROSTER) == {"names": [], "source": "", "available_count": 0}


def test_playing_xi_wins_and_at_most_11():
    fixture = {"selected_playing_xi": ["Dikshit", "Heshad"], "availability_statuses": {"Amit S": "available"}}
    assert m._lineup_suggestion(fixture, ROSTER) == {"names": ["Dikshit", "Heshad"], "source": "playing_xi"}
    many = {"availability_statuses": {name: "available" for name in ROSTER}}
    got = m._lineup_suggestion(many, ROSTER)
    assert len(got["names"]) == 11 and got["available_count"] == len(ROSTER)
