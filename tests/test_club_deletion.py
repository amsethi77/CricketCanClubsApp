import sqlite3
import unittest
from unittest.mock import patch

from app import main
from app.cricket_store import _member_team_memberships, member_in_club


class ClubDeletionTests(unittest.TestCase):
    def setUp(self) -> None:
        self.removed_club = {
            "id": "club-test-dummy",
            "name": "TEST Dummy Club",
            "short_name": "TEST Dummy",
            "aliases": [],
        }

    def test_unlink_clears_last_club_and_stops_counting_as_roster_member(self) -> None:
        member = {
            "id": "member-1",
            "name": "Test Player",
            "team_name": "TEST Dummy Club",
            "primary_club_id": "club-test-dummy",
            "primary_club_name": "TEST Dummy Club",
            "team_memberships": [
                {"team_name": "TEST Dummy Club", "club_id": "club-test-dummy", "club_name": "TEST Dummy Club", "is_primary": True}
            ],
            "club_memberships": [{"club_id": "club-test-dummy", "club_name": "TEST Dummy Club"}],
        }

        keep_member, removed_name = main._retarget_member_team_memberships(member, self.removed_club)

        self.assertFalse(keep_member)
        self.assertEqual(removed_name, "Test Player")
        self.assertEqual(member["primary_club_id"], "")
        self.assertEqual(member["primary_club_name"], "")
        self.assertEqual(_member_team_memberships(member), [])
        self.assertFalse(member_in_club(member, "club-test-dummy", "TEST Dummy Club"))
        blockers = main._club_blocking_deletion(
            {"members": [member], "fixtures": [], "archive_uploads": []},
            self.removed_club,
        )
        self.assertEqual(blockers["players"], 0)

    def test_unlink_preserves_other_club_and_makes_it_primary(self) -> None:
        member = {
            "id": "member-2",
            "name": "Shared Player",
            "team_name": "TEST Dummy Club",
            "primary_club_id": "club-test-dummy",
            "primary_club_name": "TEST Dummy Club",
            "team_memberships": [
                {"team_name": "TEST Dummy Club", "club_id": "club-test-dummy", "club_name": "TEST Dummy Club", "is_primary": True},
                {"team_name": "Heartlake", "club_id": "club-heartlake", "club_name": "Heartlake Cricket Club", "is_primary": False},
            ],
            "club_memberships": [
                {"club_id": "club-test-dummy", "club_name": "TEST Dummy Club"},
                {"club_id": "club-heartlake", "club_name": "Heartlake Cricket Club"},
            ],
        }

        keep_member, _ = main._retarget_member_team_memberships(member, self.removed_club)

        self.assertTrue(keep_member)
        self.assertEqual(member["primary_club_id"], "club-heartlake")
        self.assertEqual(member["primary_club_name"], "Heartlake Cricket Club")
        self.assertEqual(member["team_name"], "Heartlake")
        self.assertFalse(member_in_club(member, "club-test-dummy", "TEST Dummy Club"))
        self.assertTrue(member_in_club(member, "club-heartlake", "Heartlake Cricket Club"))

    def test_unlink_clears_legacy_primary_only_test_player(self) -> None:
        member = {
            "id": "test-player-primary-only",
            "name": "Test Player Primary Only",
            "team_name": "TEST Dummy Club",
            "primary_club_id": "club-test-dummy",
            "primary_club_name": "TEST Dummy Club",
        }

        keep_member, removed_name = main._retarget_member_team_memberships(member, self.removed_club)

        self.assertFalse(keep_member)
        self.assertEqual(removed_name, "Test Player Primary Only")
        self.assertEqual(member["primary_club_id"], "")
        self.assertFalse(member_in_club(member, "club-test-dummy", "TEST Dummy Club"))

    def test_unlink_removes_legacy_string_team_link_and_keeps_other_team(self) -> None:
        member = {
            "id": "test-player-string-links",
            "name": "Test Player String Links",
            "primary_club_id": "club-test-dummy",
            "primary_club_name": "TEST Dummy Club",
            "team_memberships": ["TEST Dummy Club", "Heartlake Cricket Club"],
        }

        keep_member, _ = main._retarget_member_team_memberships(member, self.removed_club)

        self.assertTrue(keep_member)
        self.assertEqual(member["team_memberships"], ["Heartlake Cricket Club"])
        self.assertFalse(member_in_club(member, "club-test-dummy", "TEST Dummy Club"))
        self.assertTrue(member_in_club(member, "club-heartlake", "Heartlake Cricket Club"))

    def test_club_admin_can_remove_roster_player_from_their_club(self) -> None:
        user = {"id": 8, "role": "club_admin"}
        club = dict(self.removed_club)
        member = {
            "id": "test-player-primary-only",
            "name": "Test Player Primary Only",
            "team_name": "TEST Dummy Club",
            "primary_club_id": "club-test-dummy",
            "primary_club_name": "TEST Dummy Club",
        }
        store = {"clubs": [club], "members": [member]}
        with (
            patch.object(main, "_auth_user_from_token", return_value=(user, "club-test-dummy")),
            patch.object(main, "load_store", side_effect=[store, store]),
            patch.object(main, "_club_for_people", return_value=club) as club_access,
            patch.object(main, "_require_superadmin", side_effect=AssertionError("must allow club admin")),
            patch.object(main, "_unlink_member_from_club_auth"),
            patch.object(main, "save_store"),
            patch.object(main, "_audit_event"),
            patch.object(main, "current_dashboard", return_value={}),
        ):
            result = main._delete_club_member_core("club-test-dummy", member["id"], "token", "Test Player Primary Only")

        club_access.assert_called_once_with(user, store, "club-test-dummy")
        self.assertIn("removed from TEST Dummy Club", result["message"])
        self.assertFalse(member_in_club(member, "club-test-dummy", "TEST Dummy Club"))

    def test_bulk_remove_unlinks_selected_test_players_and_keeps_records(self) -> None:
        user = {"id": 8, "role": "club_admin"}
        club = dict(self.removed_club)
        members = [
            {"id": "test-a", "name": "Test Player A", "primary_club_id": "club-test-dummy", "primary_club_name": "TEST Dummy Club"},
            {"id": "test-b", "name": "Test Player B", "primary_club_id": "club-test-dummy", "primary_club_name": "TEST Dummy Club"},
        ]
        store = {"clubs": [club], "members": members, "fixtures": [{"id": "kept-match"}]}

        class FakeConnection:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def execute(self, *_args):
                return self

            def fetchall(self):
                return []

        request = main.BulkRemoveClubMembersRequest(member_ids=["test-a", "test-b"], confirmation="TEST Dummy Club")
        with (
            patch.object(main, "_auth_user_from_token", return_value=(user, "club-test-dummy")),
            patch.object(main, "load_store", side_effect=[store, store]),
            patch.object(main, "_club_for_people", return_value=club),
            patch.object(main, "_auth_connection", side_effect=lambda: FakeConnection()),
            patch.object(main, "_club_admin_user_ids", return_value=set()),
            patch.object(main, "_unlink_member_from_club_auth"),
            patch.object(main, "save_store"),
            patch.object(main, "_audit_event"),
            patch.object(main, "current_dashboard", return_value={"members": []}),
        ):
            result = main.bulk_remove_club_members("club-test-dummy", request, "token")

        self.assertEqual(result["removed_count"], 2)
        self.assertEqual(result["removed_names"], ["Test Player A", "Test Player B"])
        self.assertEqual(store["fixtures"], [{"id": "kept-match"}])
        self.assertTrue(all(not member_in_club(member, "club-test-dummy", "TEST Dummy Club") for member in members))

    def test_club_deletion_uses_existing_default_not_first_alphabetical_club(self) -> None:
        store = {
            "clubs": [
                {"id": "club-afghan-eagles", "name": "Afghan Eagles"},
                {"id": "club-heartlake", "name": "Heartlake Cricket Club"},
            ],
            "viewer_profile": {"primary_club_id": "club-heartlake"},
            "club": {"id": "club-test-dummy"},
        }

        fallback = main._club_id_after_deletion(
            store,
            "club-test-dummy",
            store["viewer_profile"]["primary_club_id"],
            store["club"]["id"],
        )

        self.assertEqual(fallback, "club-heartlake")

    def test_deleted_club_does_not_grant_its_admin_access_to_an_unrelated_club(self) -> None:
        connection = sqlite3.connect(":memory:")
        connection.row_factory = sqlite3.Row
        try:
            connection.executescript(
                """
                CREATE TABLE app_users (id INTEGER PRIMARY KEY, role TEXT, member_id TEXT, primary_club_id TEXT);
                CREATE TABLE app_user_club_roles (user_id INTEGER, club_id TEXT, role_name TEXT, created_at TEXT);
                CREATE TABLE app_auth_sessions (user_id INTEGER, current_club_id TEXT);
                CREATE TABLE app_player_season_availability (user_id INTEGER, club_id TEXT);
                CREATE TABLE app_user_profile (id INTEGER PRIMARY KEY, primary_club_id TEXT);
                INSERT INTO app_users VALUES (1, 'club_admin', NULL, 'club-test-dummy');
                INSERT INTO app_users VALUES (2, 'club_admin', 'member-shared', 'club-test-dummy');
                INSERT INTO app_users VALUES (3, 'superadmin', NULL, 'club-heartlake');
                INSERT INTO app_users VALUES (4, 'club_admin', NULL, 'club-test-dummy');
                INSERT INTO app_users VALUES (5, 'player', NULL, 'club-heartlake');
                INSERT INTO app_user_club_roles VALUES (1, 'club-test-dummy', 'club_admin', '2026-12-02');
                INSERT INTO app_user_club_roles VALUES (2, 'club-test-dummy', 'club_admin', '2026-12-02');
                INSERT INTO app_user_club_roles VALUES (4, 'club-test-dummy', 'club_admin', '2026-12-02');
                INSERT INTO app_user_club_roles VALUES (4, 'club-coca-cola-xi', 'club_admin', '2026-12-01');
                INSERT INTO app_auth_sessions VALUES (1, 'club-test-dummy');
                INSERT INTO app_auth_sessions VALUES (2, 'club-test-dummy');
                INSERT INTO app_auth_sessions VALUES (3, 'club-test-dummy');
                INSERT INTO app_auth_sessions VALUES (4, 'club-test-dummy');
                INSERT INTO app_auth_sessions VALUES (5, 'club-test-dummy');
                INSERT INTO app_user_profile VALUES (1, 'club-heartlake');
                """
            )
            store = {
                "clubs": [
                    {"id": "club-afghan-eagles", "name": "Afghan Eagles"},
                    {"id": "club-heartlake", "name": "Heartlake Cricket Club"},
                    {"id": "club-coca-cola-xi", "name": "Coca Cola XI"},
                ],
                "members": [
                    {
                        "id": "member-shared",
                        "primary_club_id": "club-heartlake",
                        "club_memberships": [{"club_id": "club-heartlake"}],
                    }
                ],
                "viewer_profile": {"primary_club_id": "club-heartlake"},
                "club": {"id": "club-heartlake"},
            }

            with patch.object(main, "_auth_connection", return_value=connection):
                main._retarget_club_links_after_deletion("club-test-dummy", "club-heartlake", store)

            rows = {
                int(row["id"]): dict(row)
                for row in connection.execute("SELECT id, role, primary_club_id FROM app_users")
            }
            self.assertEqual(rows[1]["role"], "player")
            self.assertIsNone(rows[1]["primary_club_id"])
            self.assertIsNone(connection.execute("SELECT current_club_id FROM app_auth_sessions WHERE user_id = 1").fetchone()[0])
            self.assertEqual(rows[2]["role"], "player")
            self.assertEqual(rows[2]["primary_club_id"], "club-heartlake")
            self.assertEqual(connection.execute("SELECT current_club_id FROM app_auth_sessions WHERE user_id = 2").fetchone()[0], "club-heartlake")
            self.assertEqual(rows[3]["primary_club_id"], "club-heartlake")
            self.assertEqual(connection.execute("SELECT current_club_id FROM app_auth_sessions WHERE user_id = 3").fetchone()[0], "club-heartlake")
            self.assertEqual(rows[4]["role"], "player")
            self.assertEqual(rows[4]["primary_club_id"], "club-coca-cola-xi")
            self.assertEqual(connection.execute("SELECT current_club_id FROM app_auth_sessions WHERE user_id = 4").fetchone()[0], "club-coca-cola-xi")
            self.assertEqual(rows[5]["primary_club_id"], "club-heartlake")
            self.assertEqual(connection.execute("SELECT current_club_id FROM app_auth_sessions WHERE user_id = 5").fetchone()[0], "club-heartlake")
            self.assertEqual(connection.execute("SELECT primary_club_id FROM app_user_profile WHERE id = 1").fetchone()[0], "club-heartlake")
            self.assertEqual(
                connection.execute("SELECT club_id FROM app_user_club_roles WHERE user_id = 4").fetchone()[0],
                "club-coca-cola-xi",
            )
        finally:
            connection.close()

    def test_role_permission_sync_preserves_custom_role_permissions(self) -> None:
        connection = sqlite3.connect(":memory:")
        try:
            connection.executescript(
                """
                CREATE TABLE app_role_permissions (
                    role_name TEXT NOT NULL,
                    permission TEXT NOT NULL,
                    description TEXT,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (role_name, permission)
                );
                INSERT INTO app_role_permissions VALUES ('captain', 'custom_captain_right', 'Custom captain right', '2026-12-03');
                """
            )
            main._sync_role_permissions(connection)
            custom = connection.execute(
                "SELECT COUNT(*) FROM app_role_permissions WHERE role_name='captain' AND permission='custom_captain_right'"
            ).fetchone()[0]
            defaults = connection.execute(
                "SELECT COUNT(*) FROM app_role_permissions WHERE role_name='captain'"
            ).fetchone()[0]
            self.assertEqual(custom, 1)
            self.assertGreater(defaults, 1)
        finally:
            connection.close()

    def test_role_permission_update_persists_for_editable_role(self) -> None:
        connection = sqlite3.connect(":memory:")
        connection.row_factory = sqlite3.Row
        try:
            connection.executescript(
                """
                CREATE TABLE app_roles (
                    role_name TEXT PRIMARY KEY,
                    display_name TEXT NOT NULL,
                    description TEXT,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE app_role_permissions (
                    role_name TEXT NOT NULL,
                    permission TEXT NOT NULL,
                    description TEXT,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (role_name, permission)
                );
                INSERT INTO app_roles VALUES ('captain', 'Captain', 'Default captain role', '2026-12-03');
                INSERT INTO app_roles VALUES ('club_admin', 'Club admin', 'Default club admin role', '2026-12-03');
                INSERT INTO app_roles VALUES ('player', 'Player', 'Default player role', '2026-12-03');
                INSERT INTO app_roles VALUES ('superadmin', 'Superadmin', 'Fixed superadmin role', '2026-12-03');
                """
            )
            request = main.RolePermissionsUpdateRequest(
                permissions=["score_matches", "manage_players"]
            )
            with (
                patch.object(main, "_require_superadmin", return_value=(None, "")),
                patch.object(main, "ensure_auth_schema"),
                patch.object(main, "_auth_connection", return_value=connection),
                patch.object(main, "_audit_event"),
            ):
                result = main.update_role_permissions(
                    request,
                    role_name="captain",
                    x_auth_token="superadmin-token",
                )
            stored = {
                str(row["permission"])
                for row in connection.execute(
                    "SELECT permission FROM app_role_permissions WHERE role_name='captain'"
                ).fetchall()
            }
            self.assertEqual(stored, {"score_matches", "manage_players"})
            self.assertIn("captain", result["role"]["role_name"])
        finally:
            connection.close()


if __name__ == "__main__":
    unittest.main()
