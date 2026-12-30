"""Sign in / register with Google or Apple (OAuth 2.0 / OpenID Connect).

Dec 15 2026 (Amit: "Player registration also we should do using Oauth2 - google Apple or third party credentials";
Dhruvika: Google + Apple, and an email that already belongs to a player links to that player). README "Sign in with
Google or Apple".

This module only talks to the providers: it builds the sign-in URL, swaps the returned code for the ID token over a
direct HTTPS call to the provider, and checks the token's claims. main.py decides what to do with the person.

Settings (Azure App Service -> Configuration -> Application settings). The Google button is always on the Sign in and
Register pages; it is greyed out until its settings are filled in (Dec 21 2026, Amit). Apple is switched off for now
(PROVIDERS below):
  APP_PUBLIC_URL        https://cricketcanclubs-web.azurewebsites.net  (the address people use; redirect URLs use it)
  GOOGLE_CLIENT_ID      from Google Cloud Console -> APIs & Services -> Credentials -> OAuth client ID (Web)
  GOOGLE_CLIENT_SECRET
  APPLE_CLIENT_ID       the Services ID, e.g. net.azurewebsites.cricketcanclubs.signin
  APPLE_TEAM_ID         10 characters, from the Apple Developer account
  APPLE_KEY_ID          the key made for "Sign in with Apple"
  APPLE_PRIVATE_KEY     the .p8 file's text (newlines may be written as \\n)

The ID token is read without checking its signature. That is allowed by OpenID Connect (Core 3.1.3.7) because it comes
straight from the provider's token endpoint over HTTPS, never through the browser; issuer, audience, expiry and the
nonce are still checked.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import secrets
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import httpx

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
_ENV_FILE_CACHE: dict[str, str] | None = None

GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_ISSUERS = {"https://accounts.google.com", "accounts.google.com"}
APPLE_AUTHORIZE_URL = "https://appleid.apple.com/auth/authorize"
APPLE_TOKEN_URL = "https://appleid.apple.com/auth/token"
APPLE_ISSUER = "https://appleid.apple.com"

# Dec 21 2026 (Amit: no Apple for now): only Google is offered. The Apple code below stays ready - add "apple" back
# here (and set the APPLE_* settings) to switch it on again.
PROVIDERS = ("google",)
PROVIDER_LABELS = {"google": "Google", "apple": "Apple"}


class OAuthError(Exception):
    """Something the person can be told in plain words."""


def _env(name: str) -> str:
    global _ENV_FILE_CACHE
    if _ENV_FILE_CACHE is None:
        values: dict[str, str] = {}
        try:
            for raw_line in ENV_FILE.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip().strip('"').strip("'")
        except OSError:
            values = {}
        _ENV_FILE_CACHE = values
    return str(os.environ.get(name) or _ENV_FILE_CACHE.get(name) or "").strip()


def apple_private_key() -> str:
    return _env("APPLE_PRIVATE_KEY").replace("\\n", "\n")


def enabled_providers() -> dict[str, bool]:
    return {
        "google": bool(_env("GOOGLE_CLIENT_ID") and _env("GOOGLE_CLIENT_SECRET")),
        "apple": bool(_env("APPLE_CLIENT_ID") and _env("APPLE_TEAM_ID") and _env("APPLE_KEY_ID") and apple_private_key()),
    }


def public_base_url(fallback: str) -> str:
    """APP_PUBLIC_URL when set (Azure sits behind a proxy, so the request may say http://), else the request's own."""
    base = _env("APP_PUBLIC_URL") or str(fallback or "")
    return base.rstrip("/")


def redirect_uri(provider: str, base_url: str) -> str:
    return f"{public_base_url(base_url)}/auth/oauth/{provider}/callback"


def new_state() -> dict[str, str]:
    verifier = secrets.token_urlsafe(48)
    return {
        "state": secrets.token_urlsafe(24),
        "nonce": secrets.token_urlsafe(24),
        "code_verifier": verifier,
        "code_challenge": base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii"),
    }


def authorize_url(provider: str, base_url: str, state: dict[str, str]) -> str:
    if provider == "google":
        params = {
            "client_id": _env("GOOGLE_CLIENT_ID"),
            "redirect_uri": redirect_uri("google", base_url),
            "response_type": "code",
            "scope": "openid email profile",
            "state": state["state"],
            "nonce": state["nonce"],
            "code_challenge": state["code_challenge"],
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
        return f"{GOOGLE_AUTHORIZE_URL}?{urlencode(params)}"
    if provider == "apple":
        # Apple sends the answer back as a form POST (response_mode=form_post), which it requires when asking for
        # name / email.
        params = {
            "client_id": _env("APPLE_CLIENT_ID"),
            "redirect_uri": redirect_uri("apple", base_url),
            "response_type": "code",
            "response_mode": "form_post",
            "scope": "name email",
            "state": state["state"],
            "nonce": state["nonce"],
        }
        return f"{APPLE_AUTHORIZE_URL}?{urlencode(params)}"
    raise OAuthError("Unknown sign-in provider.")


def _b64url_json(part: str) -> dict[str, Any]:
    padded = part + "=" * (-len(part) % 4)
    return json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))


def decode_id_token(id_token: str) -> dict[str, Any]:
    parts = str(id_token or "").split(".")
    if len(parts) != 3:
        raise OAuthError("The sign-in answer was not readable. Please try again.")
    try:
        return _b64url_json(parts[1])
    except (ValueError, UnicodeDecodeError) as exc:
        raise OAuthError("The sign-in answer was not readable. Please try again.") from exc


def _truthy(value: Any) -> bool:
    return value is True or str(value).strip().lower() == "true"


def check_claims(provider: str, claims: dict[str, Any], nonce: str, now: float | None = None) -> dict[str, Any]:
    """The person behind the token: {provider, subject, email, email_verified, name}. Raises OAuthError."""
    now = time.time() if now is None else now
    if provider == "google":
        issuers, audience = GOOGLE_ISSUERS, _env("GOOGLE_CLIENT_ID")
    elif provider == "apple":
        issuers, audience = {APPLE_ISSUER}, _env("APPLE_CLIENT_ID")
    else:
        raise OAuthError("Unknown sign-in provider.")
    aud = claims.get("aud")
    audiences = aud if isinstance(aud, list) else [aud]
    if str(claims.get("iss") or "") not in issuers or audience not in audiences:
        raise OAuthError("This sign-in was not meant for CricketCanClubs. Please try again.")
    try:
        expires = float(claims.get("exp") or 0)
    except (TypeError, ValueError):
        expires = 0
    if expires < now - 60:
        raise OAuthError("The sign-in took too long. Please try again.")
    if nonce and str(claims.get("nonce") or "") != nonce:
        raise OAuthError("The sign-in could not be confirmed. Please try again.")
    subject = str(claims.get("sub") or "").strip()
    if not subject:
        raise OAuthError("The sign-in did not say who you are. Please try again.")
    email = str(claims.get("email") or "").strip().lower()
    name = " ".join(str(claims.get("name") or " ".join(filter(None, [claims.get("given_name"), claims.get("family_name")])) or "").split())
    return {
        "provider": provider,
        "subject": subject,
        "email": email,
        "email_verified": bool(email) and _truthy(claims.get("email_verified")),
        "name": name,
    }


def _es256_jwt(header: dict[str, Any], payload: dict[str, Any], private_key_pem: str) -> str:
    # cryptography is only needed for Apple, so it is imported here (Google works without it)
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature

    def b64(data: bytes) -> str:
        return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")

    signing_input = f"{b64(json.dumps(header, separators=(',', ':')).encode())}.{b64(json.dumps(payload, separators=(',', ':')).encode())}"
    key = serialization.load_pem_private_key(private_key_pem.encode("utf-8"), password=None)
    der = key.sign(signing_input.encode("ascii"), ec.ECDSA(hashes.SHA256()))
    r, s = decode_dss_signature(der)
    return f"{signing_input}.{b64(r.to_bytes(32, 'big') + s.to_bytes(32, 'big'))}"


def apple_client_secret(now: float | None = None) -> str:
    """Apple's client secret is a short-lived ES256 token signed with the "Sign in with Apple" key."""
    issued = int(time.time() if now is None else now)
    return _es256_jwt(
        {"alg": "ES256", "kid": _env("APPLE_KEY_ID")},
        {"iss": _env("APPLE_TEAM_ID"), "iat": issued, "exp": issued + 600, "aud": APPLE_ISSUER, "sub": _env("APPLE_CLIENT_ID")},
        apple_private_key(),
    )


def exchange_code(provider: str, code: str, base_url: str, code_verifier: str) -> dict[str, Any]:
    """Swap the one-time code for tokens (direct HTTPS call to the provider). Returns the ID token's claims."""
    if not code:
        raise OAuthError("The sign-in was cancelled.")
    if provider == "google":
        data = {
            "code": code,
            "client_id": _env("GOOGLE_CLIENT_ID"),
            "client_secret": _env("GOOGLE_CLIENT_SECRET"),
            "redirect_uri": redirect_uri("google", base_url),
            "grant_type": "authorization_code",
            "code_verifier": code_verifier,
        }
        url = GOOGLE_TOKEN_URL
    elif provider == "apple":
        data = {
            "code": code,
            "client_id": _env("APPLE_CLIENT_ID"),
            "client_secret": apple_client_secret(),
            "redirect_uri": redirect_uri("apple", base_url),
            "grant_type": "authorization_code",
        }
        url = APPLE_TOKEN_URL
    else:
        raise OAuthError("Unknown sign-in provider.")
    try:
        answer = httpx.post(url, data=data, headers={"Accept": "application/json"}, timeout=15)
    except httpx.HTTPError as exc:
        raise OAuthError(f"Couldn't reach {PROVIDER_LABELS[provider]}. Please try again.") from exc
    if answer.status_code != 200:
        raise OAuthError(f"{PROVIDER_LABELS[provider]} did not accept the sign-in. Please try again.")
    try:
        id_token = str(answer.json().get("id_token") or "")
    except ValueError as exc:
        raise OAuthError(f"{PROVIDER_LABELS[provider]} sent an answer we couldn't read. Please try again.") from exc
    return decode_id_token(id_token)


def apple_user_name(raw_user: str) -> str:
    """Apple sends the name only the first time, as a JSON form field: {"name": {"firstName", "lastName"}}."""
    try:
        data = json.loads(raw_user or "{}")
    except ValueError:
        return ""
    name = data.get("name") if isinstance(data, dict) else None
    if not isinstance(name, dict):
        return ""
    return " ".join(str(part).strip() for part in (name.get("firstName"), name.get("lastName")) if str(part or "").strip())
