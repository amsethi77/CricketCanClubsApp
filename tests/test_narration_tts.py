import asyncio
import os
import unittest
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException, Request

from app import main, narration_tts


def narration_request(visitor_id="narration-test"):
    request = Request({
        "type": "http",
        "http_version": "1.1",
        "method": "POST",
        "scheme": "https",
        "path": "/api/public/narration/audio",
        "raw_path": b"/api/public/narration/audio",
        "query_string": b"",
        "headers": [],
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 443),
    })
    request.state.cc_visitor_id = visitor_id
    return request


class NarrationTtsTests(unittest.TestCase):
    def setUp(self):
        with main._PUBLIC_NARRATION_AUDIO_LOCK:
            main._PUBLIC_NARRATION_AUDIO_CACHE.clear()
            main._PUBLIC_NARRATION_REQUESTS.clear()

    def test_status_reports_browser_fallback_without_cloud_credentials(self):
        with patch.dict(os.environ, {"AZURE_SPEECH_KEY": "", "AZURE_SPEECH_REGION": ""}):
            status = narration_tts.status()

        self.assertFalse(status["available"])
        self.assertEqual(status["provider"], "browser")
        self.assertIn("not configured", status["reason"])

    def test_cloud_voice_selection_is_english_and_distinct_by_role(self):
        for accent in narration_tts.ACCENTS:
            for gender in ("male", "female"):
                main_voice = narration_tts.voice_for(accent, "main", gender)
                analyst_voice = narration_tts.voice_for(accent, "analyst", gender)
                self.assertTrue(main_voice.startswith(accent + "-"))
                self.assertTrue(analyst_voice.startswith(accent + "-"))
                self.assertNotEqual(main_voice, analyst_voice)

        with self.assertRaises(ValueError):
            narration_tts.voice_for("zh-CN", "main", "male")

    def test_azure_synthesis_uses_escaped_english_ssml_and_explicit_key(self):
        captured = {}

        class FakeResponse:
            content = b"audio-bytes"

            def raise_for_status(self):
                return None

        class FakeClient:
            def __init__(self, timeout):
                captured["timeout"] = timeout

            async def __aenter__(self):
                return self

            async def __aexit__(self, exc_type, exc, traceback):
                return False

            async def post(self, url, content, headers):
                captured["url"] = url
                captured["ssml"] = content.decode("utf-8")
                captured["headers"] = headers
                return FakeResponse()

        with patch.dict(os.environ, {"AZURE_SPEECH_KEY": "test-key", "AZURE_SPEECH_REGION": "canadacentral"}):
            with patch.object(narration_tts.httpx, "AsyncClient", FakeClient):
                audio = asyncio.run(narration_tts.synthesize(
                    "Four & six.",
                    accent="en-CA",
                    commentator="main",
                    gender="male",
                    rate=1.2,
                ))

        self.assertEqual(audio, b"audio-bytes")
        self.assertEqual(captured["url"], "https://canadacentral.tts.speech.microsoft.com/cognitiveservices/v1")
        self.assertIn('voice name="en-CA-LiamNeural"', captured["ssml"])
        self.assertIn("Four &amp; six.", captured["ssml"])
        self.assertIn('rate="+20%"', captured["ssml"])
        self.assertEqual(captured["headers"]["Ocp-Apim-Subscription-Key"], "test-key")

    def test_public_audio_endpoint_returns_cloud_audio_and_reuses_cache(self):
        payload = main.PublicNarrationAudioRequest(
            text="Batter takes guard.",
            commentator="main",
            accent="en-CA",
            gender="male",
            rate=1.0,
        )
        provider = AsyncMock(return_value=b"mp3-data")
        request = narration_request("narration-cache-test")

        with patch.dict(os.environ, {"AZURE_SPEECH_KEY": "test-key", "AZURE_SPEECH_REGION": "canadacentral"}):
            with patch.object(main.narration_tts, "synthesize", provider):
                first = asyncio.run(main.public_narration_audio(payload, request))
                second = asyncio.run(main.public_narration_audio(payload, request))

        self.assertEqual(first.body, b"mp3-data")
        self.assertEqual(second.body, b"mp3-data")
        self.assertEqual(first.media_type, "audio/mpeg")
        provider.assert_awaited_once()

    def test_public_audio_endpoint_refuses_when_cloud_is_not_configured(self):
        payload = main.PublicNarrationAudioRequest(
            text="A test delivery.",
            commentator="main",
            accent="en-CA",
            gender="male",
        )
        with patch.dict(os.environ, {"AZURE_SPEECH_KEY": "", "AZURE_SPEECH_REGION": ""}):
            with self.assertRaises(HTTPException) as caught:
                asyncio.run(main.public_narration_audio(payload, narration_request()))

        self.assertEqual(caught.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
