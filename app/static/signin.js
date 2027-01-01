const { postJson, setAuthToken, setPrimaryClubId } = window.CricketClubAppPages;

const form = document.getElementById("signinForm");
const identifierInput = document.getElementById("signinIdentifier");
const passwordInput = document.getElementById("signinPassword");
const playerNameInput = document.getElementById("signinPlayerName");
const statusBanner = document.getElementById("signinStatus");

function debug(...args) {
  if (typeof console !== "undefined" && console.debug) {
    console.debug("[Signin]", ...args);
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Nov 17 2026: coming from Register - say so and fill in the mobile / email
(function welcomeFromRegister() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("registered") !== "1" || !statusBanner) return;
  if (identifierInput && params.get("id")) identifierInput.value = params.get("id");
  statusBanner.hidden = false;
  statusBanner.className = "status-banner success";
  statusBanner.textContent = "✅ You're registered. Sign in with your password to continue.";
  if (passwordInput) passwordInput.focus();
})();

// Nov 21 2026 (Amit: "When the session times out then it should take the user to signin page"): say why.
(function timedOutNotice() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("expired") !== "1" || !statusBanner) return;
  statusBanner.hidden = false;
  statusBanner.className = "status-banner warning";
  statusBanner.textContent = "You were signed out after 15 minutes without activity. Sign in again to continue where you were.";
})();

function setStatus(message, tone = "info") {
  const show = Boolean(message) && (tone === "error" || tone === "warning");
  statusBanner.hidden = !show;
  statusBanner.textContent = show ? message : "";
  statusBanner.className = `status-banner ${tone}`;
}

function finishSignin(data) {
  setAuthToken(data.token);
  setPrimaryClubId(data.user.current_club_id || data.user.primary_club_id || "");
  if (data.session) {
    window.sessionStorage.setItem("cricketClubAppSessionState", JSON.stringify(data.session));
  }
  debug("Sign-in completed.", {
    user: data.user?.display_name || data.user?.full_name || data.user?.mobile || "",
    clubId: data.user?.current_club_id || data.user?.primary_club_id || "",
  });
  // ?next=/some/page brings people back to where they were (same site only).
  const next = new URLSearchParams(window.location.search).get("next") || data.next || "";
  // Otherwise: Clubs, so people pick their club first (Amit, Oct 19). README "First page".
  window.location.href = /^\/(?![\/\\])/.test(next) ? next : "/clubs";
}

// Dec 15 2026 (Amit: OAuth2 with Google / Apple): back from Google / Apple. ?oauth_done=<one-time code> is swapped
// for the session here (the token itself is never in the address bar); ?oauth_error says what went wrong.
(function backFromGoogleOrApple() {
  const params = new URLSearchParams(window.location.search);
  const error = params.get("oauth_error");
  if (error && statusBanner) {
    statusBanner.hidden = false;
    statusBanner.className = "status-banner error";
    statusBanner.textContent = error;
  }
  const done = params.get("oauth_done");
  if (!done) return;
  try {
    window.history.replaceState(null, "", `${window.location.pathname}${params.get("next") ? `?next=${encodeURIComponent(params.get("next"))}` : ""}`);
  } catch (historyError) {
    /* ignore */
  }
  if (statusBanner) {
    statusBanner.hidden = false;
    statusBanner.className = "status-banner warning";
    statusBanner.textContent = "Signing you in…";
  }
  postJson("/api/auth/oauth/finish", { code: done })
    .then(finishSignin)
    .catch((finishError) => setStatus(finishError.message || "Sign-in didn't work. Please try again.", "error"));
})();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!passwordInput.value.trim() && !playerNameInput.value.trim()) {
    setStatus("Enter the player name linked to your account, or use your password. Mobile/email is required either way.", "warning");
    playerNameInput.focus();
    return;
  }

  try {
    debug("Sign-in submitted.", {
      hasIdentifier: Boolean(identifierInput.value.trim()),
      hasPassword: Boolean(passwordInput.value),
      hasPlayerName: Boolean(playerNameInput.value.trim()),
    });
    setStatus("Signing in...", "info");
    const data = await postJson("/api/auth/signin", {
      identifier: identifierInput.value.trim(),
      password: passwordInput.value,
      player_name: playerNameInput.value.trim(),
    });
    finishSignin(data);
  } catch (error) {
    debug("Sign-in failed.", { error: error?.message || error });
    // A mobile/email is not enough by itself; offer the linked player-name option when no credential was entered.
    const quick = document.getElementById("signinQuick");
    if (quick && !passwordInput.value && !playerNameInput.value.trim()) {
      setStatus("Enter the player name linked to your account, or use your password. Mobile/email is required either way.", "warning");
      playerNameInput.focus();
      return;
    }
    setStatus(error.message, "error");
  }
});
