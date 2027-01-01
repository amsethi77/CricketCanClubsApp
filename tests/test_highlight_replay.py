import unittest
from unittest.mock import patch

from app import main


class PublicMatchReplayPhotoTests(unittest.TestCase):
    def test_public_replay_photos_include_only_supported_urls_for_participants(self):
        members = {
            ("Batter", "Home"): {"picture_url": "https://example.test/batter.jpg"},
            ("Bowler", "Away"): {"picture_url": "/uploads/bowler.webp"},
            ("Fielder", "Away"): {"picture_url": "javascript:alert(1)"},
            ("Reserve", "Home"): {"picture_url": "https://example.test/reserve.jpg"},
            ("Twin", "Home"): {"picture_url": "https://example.test/home-twin.jpg"},
            ("Twin", "Away"): {"picture_url": "https://example.test/away-twin.jpg"},
        }
        match = {
            "club_name": "Home",
            "opponent": "Away",
            "lineups": {"club": ["Batter", "Reserve", "Twin"], "opponent": ["Bowler", "Twin"]},
            "scorebook": {
                "innings": [{
                    "batting_team": "Home",
                    "bowling_team": "Away",
                    "balls": [{
                        "striker": "Batter",
                        "bowler": "Bowler",
                        "fielder": "Fielder",
                        "wicket_player": "Batter",
                    }],
                }],
            },
        }

        def find_member(_store, name, team):
            return members.get((name, team))

        with patch.object(main, "_member_for_card_name", side_effect=find_member):
            photos = main._public_match_player_photos({}, match)

        self.assertEqual(photos, {
            "Home": {
                "Batter": "https://example.test/batter.jpg",
                "Reserve": "https://example.test/reserve.jpg",
                "Twin": "https://example.test/home-twin.jpg",
            },
            "Away": {
                "Bowler": "/uploads/bowler.webp",
                "Twin": "https://example.test/away-twin.jpg",
            },
        })


if __name__ == "__main__":
    unittest.main()
