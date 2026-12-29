"""Dec 28 2026 (Amit: "Edit ball by ball should not be allowed for uploaded matches. Please fix this as this would
corrupt the scorecard"). A match whose scorecard was uploaded (and that has no balls) is locked for ball by ball;
a match scored ball by ball is not, even if a photo of it was uploaded too. README "Uploaded matches: no
ball-by-ball editing"."""

import pytest
from fastapi import HTTPException

from app import main as m


def store(upload_status="Approved", balls=False, perf_source=""):
    fixture = {"id": "fx1", "club_id": "club-a", "date": "2026-06-01", "opponent": "B XI",
               "scorebook": {"innings": [{"balls": [{"runs_bat": 1}] if balls else []}]},
               "performances": [{"source": perf_source, "archive_upload_id": "up9" if perf_source else ""}] if perf_source else []}
    other = {"id": "fx2", "club_id": "club-a", "date": "2026-06-08", "opponent": "C XI", "scorebook": {"innings": []}, "performances": []}
    uploads = [{"id": "up1", "status": upload_status, "match_id": "fx1", "club_id": "club-a"}] if upload_status else []
    return {"fixtures": [fixture, other], "archive_uploads": uploads, "clubs": []}


def test_uploaded_match_is_locked():
    s = store()
    assert m._uploaded_scorecard_url(s, s["fixtures"][0]) == "/scorecards/a-up1"
    with pytest.raises(HTTPException) as err:
        m._refuse_ball_by_ball_for_uploaded(s, s["fixtures"][0])
    assert err.value.status_code == 409 and "Edit scorecard" in err.value.detail


def test_upload_waiting_for_review_also_locks():
    s = store(upload_status="Needs admin review")
    assert m._uploaded_scorecard_url(s, s["fixtures"][0])


def test_applied_to_match_also_locks():
    s = store(upload_status="")
    s["archive_uploads"] = [{"id": "up2", "status": "Approved", "applied_to_match_id": "fx1"}]
    assert m._uploaded_scorecard_url(s, s["fixtures"][0]) == "/scorecards/a-up2"


def test_performances_from_an_upload_lock():
    s = store(upload_status="", perf_source="archive-ocr")
    assert m._uploaded_scorecard_url(s, s["fixtures"][0]) == "/scorecards/a-up9"


@pytest.mark.parametrize("status", ["Rejected", "Duplicate"])
def test_rejected_or_duplicate_upload_does_not_lock(status):
    s = store(upload_status=status)
    assert m._uploaded_scorecard_url(s, s["fixtures"][0]) == ""
    m._refuse_ball_by_ball_for_uploaded(s, s["fixtures"][0])  # no error


def test_ball_by_ball_match_keeps_its_editor_even_with_a_photo():
    s = store(balls=True)
    assert m._uploaded_scorecard_url(s, s["fixtures"][0]) == ""


def test_other_match_not_locked():
    s = store()
    assert m._uploaded_scorecard_url(s, s["fixtures"][1]) == ""


def test_copy_of_fixture_checks_the_stored_one():
    """The dashboard sends copies of fixtures (without balls); the stored fixture decides."""
    s = store(balls=True)
    assert m._uploaded_scorecard_url(s, {"id": "fx1"}) == ""


def test_edit_link_is_the_uploaded_scorecards_own_edit_page():
    """Dec 28 2026 (Amit: "Edit scorecard link is taking to some old page. It should take to edit page for uploaded
    scorecards. Please be consistent"): the same page as the scorecard's own "Fix or delete this scorecard"."""
    assert m._uploaded_scorecard_edit_url("/scorecards/a-up1") == "/scorecards/up1?preview=1&edit=1"
    assert m._uploaded_scorecard_edit_url("/scorecards") == ""
    assert m._uploaded_scorecard_edit_url("") == ""
    assert m._uploaded_scorecard_edit_url_for(None, "/scorecards/a-up1") == ""  # signed out: no link
