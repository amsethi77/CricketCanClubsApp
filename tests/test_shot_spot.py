"""Dec 31 2026 (README "Animated ground"): the optional spot a ball went to, tapped on the Score page."""

from app import cricket_store as store
from app import main as m


def test_spot_is_kept_and_limited_to_the_field():
    ball = store.normalize_scorebook_ball({"runs_bat": 4, "shot_x": "0.5", "shot_y": -2})
    assert (ball["shot_x"], ball["shot_y"]) == (0.5, -1.0)


def test_no_spot_when_half_missing_nonsense_or_a_wide():
    assert store.normalize_scorebook_ball({"shot_x": 0.5})["shot_x"] is None
    assert store.normalize_scorebook_ball({"shot_x": "nan", "shot_y": 0.2})["shot_x"] is None
    wide = store.normalize_scorebook_ball({"extras_type": "wide", "extras_runs": 1, "shot_x": 0.3, "shot_y": 0.1})
    assert wide["shot_x"] is None and wide["shot_y"] is None
    assert store.normalize_scorebook_ball({})["shot_x"] is None


def test_fixing_a_ball_keeps_its_spot_unless_taken_away():
    innings = {"balls": [{"id": "b1", "shot_x": 0.4, "shot_y": -0.2, "extras_type": "none"}]}

    class Req:
        shot_clear = False

    fixed = {"id": "b1", "shot_x": None, "shot_y": None, "extras_type": "none"}
    m._keep_shot_spot_on_fix(innings, fixed, Req())
    assert (fixed["shot_x"], fixed["shot_y"]) == (0.4, -0.2)
    Req.shot_clear = True
    cleared = {"id": "b1", "shot_x": None, "shot_y": None, "extras_type": "none"}
    m._keep_shot_spot_on_fix(innings, cleared, Req())
    assert cleared["shot_x"] is None
