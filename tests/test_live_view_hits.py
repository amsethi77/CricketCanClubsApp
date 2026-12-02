import hashlib
import sqlite3
from contextlib import contextmanager
from unittest import TestCase
from unittest.mock import patch

from starlette.requests import Request

from app import main


def _request(forwarded_ip: str = "203.0.113.10") -> Request:
    return Request({
        "type": "http",
        "method": "GET",
        "path": "/api/public/match/test",
        "query_string": b"",
        "headers": [(b"x-forwarded-for", forwarded_ip.encode("ascii"))],
        "client": ("127.0.0.1", 12345),
        "scheme": "http",
        "server": ("test", 80),
    })


class LiveViewHitTests(TestCase):
    def test_remote_forwarded_ip_is_the_visitor_key(self) -> None:
        with patch.object(main, "ensure_auth_schema"):
            key = main._site_visitor_key(_request())
        expected = "ip:" + hashlib.sha256(b"203.0.113.10").hexdigest()
        self.assertEqual(key, expected)

    def test_hit_count_deduplicates_polling_for_30_minutes(self) -> None:
        connection = sqlite3.connect(":memory:")
        connection.row_factory = sqlite3.Row
        connection.execute(
            "CREATE TABLE app_live_match_viewers "
            "(match_id TEXT NOT NULL, visitor_key TEXT NOT NULL, last_seen_at TEXT NOT NULL, "
            "hit_count INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(match_id, visitor_key))"
        )

        @contextmanager
        def temp_connection():
            try:
                yield connection
                connection.commit()
            finally:
                pass

        with (
            patch.object(main, "ensure_auth_schema"),
            patch.object(main, "_auth_connection", side_effect=temp_connection),
        ):
            active, hits = main._touch_live_match_viewer("match-test", _request())
            self.assertEqual(active, 1)
            self.assertEqual(hits, 1)
            active, hits = main._touch_live_match_viewer("match-test", _request())
            self.assertEqual(active, 1)
            self.assertEqual(hits, 1)
