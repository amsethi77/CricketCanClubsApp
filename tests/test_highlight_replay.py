import unittest
from unittest.mock import patch

from app import main


class PublicMatchReplayPhotoTests(unittest.TestCase):
    def test_public_match_lineups_include_clean_player_of_the_match_name(self):
        lineups = main._public_lineups({
            "club": ["Batter"],
            "opponent": ["Bowler"],
            "man_of_match": "  Player   of   the Match  ",
        })

        self.assertEqual(lineups["man_of_match"], "Player of the Match")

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

    def test_public_replay_voice_gender_uses_registered_player_profiles(self):
        members = {
            ("Batter", "Home"): {"gender": "Female"},
            ("Runner", "Home"): {"gender": "Female"},
            ("Bowler", "Away"): {"gender": "Female"},
            ("Fielder", "Away"): {"gender": "Male"},
        }
        match = {
            "club_name": "Home",
            "opponent": "Away",
            "match_type": "Friendly",
            "lineups": {"club": ["Batter", "Runner"], "opponent": ["Bowler", "Fielder"]},
        }

        with patch.object(main, "_member_for_card_name", side_effect=lambda _store, name, team: members.get((name, team))):
            gender = main._public_match_replay_voice_gender({}, match)

        self.assertEqual(gender, "female")

    def test_public_replay_voice_gender_uses_male_player_profiles(self):
        members = {
            ("Batter", "Home"): {"gender": "Male"},
            ("Bowler", "Away"): {"gender": "Male"},
        }
        match = {
            "club_name": "Home",
            "opponent": "Away",
            "match_type": "Friendly",
            "lineups": {"club": ["Batter"], "opponent": ["Bowler"]},
        }

        with patch.object(main, "_member_for_card_name", side_effect=lambda _store, name, team: members.get((name, team))):
            gender = main._public_match_replay_voice_gender({}, match)

        self.assertEqual(gender, "male")

    def test_public_replay_voice_gender_uses_women_match_hint_without_profiles(self):
        match = {
            "club_name": "Home Women",
            "opponent": "Away",
            "lineups": {"club": ["Batter"], "opponent": ["Bowler"]},
        }

        with patch.object(main, "_member_for_card_name", return_value=None):
            gender = main._public_match_replay_voice_gender({}, match)

        self.assertEqual(gender, "female")


if __name__ == "__main__":
    unittest.main()
