"""Optional Azure Speech audio for public match narration."""

from __future__ import annotations

import html
import os
import re
from typing import Any

import httpx


ACCENTS = ("en-CA", "en-US", "en-GB")
_VOICES = {
    "en-CA": {
        "male": {"main": "en-CA-LiamNeural", "analyst": "en-CA-ClaraNeural"},
        "female": {"main": "en-CA-ClaraNeural", "analyst": "en-CA-LiamNeural"},
    },
    "en-US": {
        "male": {"main": "en-US-GuyNeural", "analyst": "en-US-JennyNeural"},
        "female": {"main": "en-US-JennyNeural", "analyst": "en-US-GuyNeural"},
    },
    "en-GB": {
        "male": {"main": "en-GB-RyanNeural", "analyst": "en-GB-SoniaNeural"},
        "female": {"main": "en-GB-SoniaNeural", "analyst": "en-GB-RyanNeural"},
    },
}
_REGION_PATTERN = re.compile(r"^[a-z0-9-]{2,32}$")
_MAX_AUDIO_BYTES = 5_000_000


def _credentials() -> tuple[str, str] | None:
    key = str(os.getenv("AZURE_SPEECH_KEY") or "").strip()
    region = str(os.getenv("AZURE_SPEECH_REGION") or "").strip().lower()
    if not key or not _REGION_PATTERN.fullmatch(region):
        return None
    return key, region


def status() -> dict[str, Any]:
    configured = _credentials() is not None
    return {
        "available": configured,
        "provider": "azure_speech" if configured else "browser",
        "reason": "" if configured else "Azure Speech is not configured on this server; local English voices will be used when available.",
        "voices": _VOICES,
    }


def voice_for(accent: str, commentator: str, gender: str) -> str:
    selected_accent = str(accent or "").strip()
    selected_role = str(commentator or "").strip()
    selected_gender = str(gender or "").strip().lower()
    if selected_accent not in ACCENTS:
        raise ValueError("Choose Canadian, American or British English.")
    if selected_role not in {"main", "analyst"}:
        raise ValueError("Choose the main commentator or analyst.")
    if selected_gender not in {"male", "female"}:
        raise ValueError("The match voice category must be male or female.")
    return _VOICES[selected_accent][selected_gender][selected_role]


async def synthesize(
    text: str,
    *,
    accent: str,
    commentator: str,
    gender: str,
    rate: float,
) -> bytes:
    credentials = _credentials()
    if credentials is None:
        raise RuntimeError("Azure Speech is not configured on this server.")
    key, region = credentials
    voice = voice_for(accent, commentator, gender)
    rate_percent = round((max(0.75, min(1.25, float(rate))) - 1) * 100)
    rate_attribute = f"{rate_percent:+d}%"
    ssml = (
        '<speak version="1.0" xml:lang="'
        + accent
        + '"><voice name="'
        + voice
        + '"><prosody rate="'
        + rate_attribute
        + '">'
        + html.escape(text, quote=False)
        + "</prosody></voice></speak>"
    )
    async with httpx.AsyncClient(timeout=httpx.Timeout(12.0)) as client:
        response = await client.post(
            f"https://{region}.tts.speech.microsoft.com/cognitiveservices/v1",
            content=ssml.encode("utf-8"),
            headers={
                "Content-Type": "application/ssml+xml",
                "Ocp-Apim-Subscription-Key": key,
                "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
                "User-Agent": "CricketCanClubsApp",
            },
        )
    response.raise_for_status()
    audio = response.content
    if not audio or len(audio) > _MAX_AUDIO_BYTES:
        raise RuntimeError("Azure Speech returned an empty or oversized audio response.")
    return audio
