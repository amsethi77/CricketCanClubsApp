"""Dec 15 2026 (Amit: "Player registration also we should do using Oauth2 - google Apple or third party credentials").
The provider side of "Continue with Google / Apple". README "Sign in with Google or Apple"."""

import base64
import json
from urllib.parse import parse_qs, urlparse

import pytest

from app import oauth_login as o


def b64(obj):
    return base64.urlsafe_b64encode(json.dumps(obj).encode()).rstrip(b"=").decode()


@pytest.fixture
def google(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "gid.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "secret")
    monkeypatch.setenv("APP_PUBLIC_URL", "https://cricketcanclubs-web.azurewebsites.net/")


def test_buttons_only_when_set_up(monkeypatch, tmp_path):
    env_file = tmp_path / ".env"
    env_file.write_text("", encoding="utf-8")
    monkeypatch.setattr(o, "ENV_FILE", env_file)
    monkeypatch.setattr(o, "_ENV_FILE_CACHE", None)
    for name in ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "APPLE_CLIENT_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"):
        monkeypatch.delenv(name, raising=False)
    assert o.enabled_providers() == {"google": False, "apple": False}
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "x")
    assert o.enabled_providers()["google"] is False  # the secret is needed too
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "y")
    assert o.enabled_providers()["google"] is True


def test_oauth_settings_load_from_local_env_with_process_environment_precedence(tmp_path, monkeypatch):
    env_file = tmp_path / ".env"
    env_file.write_text(
        "# OAuth local test\nGOOGLE_CLIENT_ID=file-client\nGOOGLE_CLIENT_SECRET='file-secret'\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(o, "ENV_FILE", env_file)
    monkeypatch.setattr(o, "_ENV_FILE_CACHE", None)
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_CLIENT_SECRET", raising=False)

    assert o.enabled_providers()["google"] is True
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "process-client")
    assert o._env("GOOGLE_CLIENT_ID") == "process-client"


def test_google_sign_in_url_uses_public_url_pkce_and_nonce(google):
    state = o.new_state()
    url = o.authorize_url("google", "http://internal/", state)
    query = parse_qs(urlparse(url).query)
    assert url.startswith(o.GOOGLE_AUTHORIZE_URL)
    assert query["redirect_uri"] == ["https://cricketcanclubs-web.azurewebsites.net/auth/oauth/google/callback"]
    assert query["scope"] == ["openid email profile"] and query["code_challenge_method"] == ["S256"]
    assert query["state"] == [state["state"]] and query["nonce"] == [state["nonce"]]
    assert query["code_challenge"][0] != state["code_verifier"]


def test_claims_checked(google):
    good = {"iss": "https://accounts.google.com", "aud": "gid.apps.googleusercontent.com", "exp": 2000, "nonce": "n1",
            "sub": "123", "email": "Player@Gmail.com", "email_verified": True, "name": "Amit  Sethi"}
    person = o.check_claims("google", good, "n1", now=1000)
    assert person == {"provider": "google", "subject": "123", "email": "player@gmail.com", "email_verified": True, "name": "Amit Sethi"}
    for bad in ({"aud": "someone-else"}, {"iss": "https://evil.example"}, {"exp": 100}, {"nonce": "other"}, {"sub": ""}):
        with pytest.raises(o.OAuthError):
            o.check_claims("google", good | bad, "n1", now=1000)
    unverified = o.check_claims("google", good | {"email_verified": False}, "n1", now=1000)
    assert unverified["email_verified"] is False


def test_apple_claims_string_true_and_audience_list(monkeypatch):
    monkeypatch.setenv("APPLE_CLIENT_ID", "net.cricketcanclubs.signin")
    claims = {"iss": "https://appleid.apple.com", "aud": ["net.cricketcanclubs.signin"], "exp": 2000, "nonce": "n", "sub": "001.abc",
              "email": "x@privaterelay.appleid.com", "email_verified": "true"}
    person = o.check_claims("apple", claims, "n", now=1000)
    assert person["email_verified"] is True and person["name"] == ""
    assert o.apple_user_name('{"name": {"firstName": "Dhruvika", "lastName": "Patel"}}') == "Dhruvika Patel"
    assert o.apple_user_name("not json") == "" and o.apple_user_name("") == ""


def test_decode_id_token():
    assert o.decode_id_token(f"{b64({'alg': 'RS256'})}.{b64({'sub': 'a'})}.sig") == {"sub": "a"}
    with pytest.raises(o.OAuthError):
        o.decode_id_token("nonsense")


def test_apple_client_secret_is_a_valid_es256_token(monkeypatch):
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature

    key = ec.generate_private_key(ec.SECP256R1())
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    monkeypatch.setenv("APPLE_PRIVATE_KEY", pem.replace("\n", "\\n"))  # as pasted into one Azure setting
    monkeypatch.setenv("APPLE_KEY_ID", "KEY123")
    monkeypatch.setenv("APPLE_TEAM_ID", "TEAM123456")
    monkeypatch.setenv("APPLE_CLIENT_ID", "net.cricketcanclubs.signin")
    token = o.apple_client_secret(now=1000)
    head, body, sig = token.split(".")
    assert o._b64url_json(head) == {"alg": "ES256", "kid": "KEY123"}
    assert o._b64url_json(body) == {"iss": "TEAM123456", "iat": 1000, "exp": 1600, "aud": "https://appleid.apple.com", "sub": "net.cricketcanclubs.signin"}
    raw = base64.urlsafe_b64decode(sig + "=" * (-len(sig) % 4))
    der = encode_dss_signature(int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big"))
    key.public_key().verify(der, f"{head}.{body}".encode(), ec.ECDSA(hashes.SHA256()))  # raises if wrong


def test_exchange_code_refused_answer(google, monkeypatch):
    class Answer:
        status_code = 400

        def json(self):
            return {}

    monkeypatch.setattr(o.httpx, "post", lambda *a, **k: Answer())
    with pytest.raises(o.OAuthError):
        o.exchange_code("google", "code", "http://x/", "verifier")
    with pytest.raises(o.OAuthError):
        o.exchange_code("google", "", "http://x/", "verifier")
