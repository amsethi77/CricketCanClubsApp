(function () {
function getCookieValue(name) {
  const match = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  if (!match) return "";
  return decodeURIComponent(match.slice(name.length + 1));
}

function normalizeStoredSeasonYear(value) {
  const clean = String(value || "").trim();
  return /^20\d{2}$/.test(clean) ? clean : "";
}

function getStoredSeasonYear() {
  return (
    normalizeStoredSeasonYear(window.localStorage.getItem("cricketClubAppSelectedSeasonYear")) ||
    normalizeStoredSeasonYear(getCookieValue("cricketClubAppSelectedSeasonYear"))
  );
}

function persistSelectedSeasonYear(year) {
  const clean = normalizeStoredSeasonYear(year);
  if (!clean) return;
  window.localStorage.setItem("cricketClubAppSelectedSeasonYear", clean);
  document.cookie = `cricketClubAppSelectedSeasonYear=${encodeURIComponent(clean)}; path=/; samesite=lax`;
}

function putJson(url, payload, authenticated = false) {
  const shared = window.CricketClubAppPages;
  if (!shared || typeof shared.putJson !== "function") {
    return Promise.reject(new Error("Shared request helpers are not available."));
  }
  return shared.putJson(url, payload, authenticated);
}

const SHARED_HEADER_URL = "/assets/shared_header.html?v=20261115a";
let sharedHeaderTemplate = null;
let sharedHeaderTemplateInFlight = null;

async function loadSharedHeaderTemplate() {
  if (sharedHeaderTemplate) {
    return sharedHeaderTemplate;
  }
  if (!sharedHeaderTemplateInFlight) {
    sharedHeaderTemplateInFlight = fetch(SHARED_HEADER_URL, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Failed to load shared header (${response.status})`);
        }
        return response.text();
      })
      .then((template) => {
        sharedHeaderTemplate = template;
        return template;
      })
      .finally(() => {
        sharedHeaderTemplateInFlight = null;
      });
  }
  return sharedHeaderTemplateInFlight;
}

async function renderSharedTopbar() {
  const topbar = document.querySelector(".page-topbar");
  if (!topbar) {
    return;
  }
  try {
    topbar.innerHTML = await loadSharedHeaderTemplate();
  } catch (err) {
    console.error("Failed to render shared topbar", err);
  }
}
function setupNavMoreToggle() {
  try {
    const nav = document.querySelector(".app-header .top-nav");
    const toggle = document.getElementById("navMoreToggle");
    if (!nav || !toggle) return;
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("nav-expanded");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  } catch (e) {
    console.error("setupNavMoreToggle failed", e);
  }
}
/* Mobile quick-nav toggle: inject a button into the topbar and wire open/close behavior */
function setupMobileMenuToggle() {
  try {
    const isSmall = () => window.matchMedia && window.matchMedia("(max-width:640px)").matches;
    const topbar = document.querySelector(".page-topbar");
    const quickNav = document.querySelector(".quick-nav");
    if (!topbar || !quickNav) return;

    // create toggle button if not already present
    if (!document.getElementById("mobileMenuToggle")) {
      const btn = document.createElement("button");
      btn.id = "mobileMenuToggle";
      btn.type = "button";
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-label", "Open menu");
      btn.innerHTML = '<span class="bar" aria-hidden="true"></span>';
      // insert at start of topbar-actions or at end of topbar
      const actions = topbar.querySelector(".topbar-actions");
      if (actions) actions.insertAdjacentElement("afterbegin", btn);
      else topbar.appendChild(btn);

      btn.addEventListener("click", (e) => {
        const open = quickNav.classList.toggle("open");
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          btn.setAttribute("aria-label", "Close menu");
        } else {
          btn.setAttribute("aria-label", "Open menu");
        }
      });

      // close when a link inside quickNav is clicked
      quickNav.addEventListener("click", (e) => {
        const a = e.target.closest("a");
        if (a && quickNav.classList.contains("open")) {
          quickNav.classList.remove("open");
          const toggle = document.getElementById("mobileMenuToggle");
          if (toggle) toggle.setAttribute("aria-expanded", "false");
        }
      });

      // close on outside click
      document.addEventListener("click", (e) => {
        if (!isSmall()) return;
        const open = quickNav.classList.contains("open");
        if (!open) return;
        const within = e.target.closest(".quick-nav") || e.target.closest("#mobileMenuToggle");
        if (!within) {
          quickNav.classList.remove("open");
          const toggle = document.getElementById("mobileMenuToggle");
          if (toggle) toggle.setAttribute("aria-expanded", "false");
        }
      });

      // ensure menu state updates on resize
      window.addEventListener("resize", () => {
        if (!isSmall()) {
          quickNav.classList.remove("open");
          const toggle = document.getElementById("mobileMenuToggle");
          if (toggle) toggle.setAttribute("aria-expanded", "false");
        }
      });
    }
  } catch (err) {
    console.error("mobile menu toggle setup failed", err);
  }
}

const savedChatHistory = (() => {
  try {
    return JSON.parse(window.sessionStorage.getItem("cricketClubAppChatHistory") || "[]");
  } catch {
    return [];
  }
})();

const state = {
  dashboard: null,
  viewerAuth: null,
  viewerAuthSignature: "",
  dashboardBootstrapped: false,
  isAdmin: false,
  canManageOtherAvailability: false,
  canManageLineupSelection: false,
  selectedMatchId: new URLSearchParams(window.location.search).get("match_id") || null,
  selectedMatchIdFromQuery: Boolean(new URLSearchParams(window.location.search).get("match_id")),
  selectedPlayerName: null,
  selectedAvailabilityPlayerName: null,
  selectedTeamName: null,
  selectedFocusClubId: new URLSearchParams(window.location.search).get("focus_club_id") || null,
  selectedSeasonYear: getStoredSeasonYear() || null,
  expandedLists: (() => {
    try {
      return JSON.parse(window.sessionStorage.getItem("cricketClubAppExpandedLists") || "{}");
    } catch {
      return {};
    }
  })(),
  chatHistory: Array.isArray(savedChatHistory) ? savedChatHistory : [],
  chatSessionId:
    window.sessionStorage.getItem("cricketClubAppChatSessionId") ||
    (window.crypto?.randomUUID ? window.crypto.randomUUID() : `chat-${Date.now()}`),
  scorebookAutoAdvance: false,
};

const dashboardDebugEnabled = ["localhost", "127.0.0.1", ""].includes(String(window.location.hostname || "").trim());

function dashboardDebug(...args) {
  if (dashboardDebugEnabled && typeof console !== "undefined" && console.debug) {
    console.debug("[Dashboard]", ...args);
  }
}

function dashboardError(...args) {
  if (typeof console !== "undefined" && console.error) {
    console.error("[Dashboard]", ...args);
  }
}

const USER_BADGE_ID = "userIdentityBadge";
const CLUB_BADGE_ID = "currentClubBadge";
const SESSION_STATE_KEY = "cricketClubAppSessionState";
const SESSION_TOUCH_INTERVAL_MS = 60000;
const SESSION_ACTIVITY_DEBOUNCE_MS = 1200;

let sessionTouchTimer = null;
let sessionTouchInFlight = false;
let sessionLastTouchAt = 0;
let sessionTicker = null;
let sessionTrackingStarted = false;

function formatRoleLabel(role) {
  const normalized = String(role || "").trim().replaceAll("_", " ");
  if (!normalized) return "Player";
  return normalized.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatInitials(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "CC";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("")
    .slice(0, 2);
}

function selectedMatchIdFromLocation() {
  return new URLSearchParams(window.location.search).get("match_id") || "";
}

function ensureClubBadge() {
  const topbarActions = document.querySelector(".topbar-actions");
  if (!topbarActions) {
    return null;
  }
  let badge = document.getElementById(CLUB_BADGE_ID);
  if (!badge) {
    badge = document.createElement("div");
    badge.id = CLUB_BADGE_ID;
    badge.className = "club-chip";
    badge.setAttribute("aria-live", "polite");
    topbarActions.insertAdjacentElement("afterbegin", badge);
  }
  return badge;
}

function syncClubBadge(clubName) {
  const clean = String(clubName || "").trim();
  const existing = document.getElementById(CLUB_BADGE_ID);
  if (!clean) {
    if (existing) {
      existing.hidden = true;
      existing.innerHTML = "";
    }
    return;
  }
  const badge = ensureClubBadge();
  if (!badge) return;
  badge.hidden = false;
  badge.title = clean;
  const initials = clean
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("")
    .slice(0, 2) || "CL";
  badge.innerHTML = `
    <span class="club-chip-mark" aria-hidden="true">${initials}</span>
    <span class="club-chip-copy">
      <small>Club</small>
      <strong>${initials}</strong>
      <span>${clean}</span>
    </span>
  `;
}

// Nov 14 2026 (Amit): the weather under the greeting ("Good morning -2°C ❄️ Snow · Brampton").
// Where: the device's own location when the person allows it (the browser asks once and remembers the answer;
// Amit: "Isn't there an api to identify the location?"), otherwise the club's city. The town name for a location
// comes from BigDataCloud's free reverse-geocoding (no key). The server asks Open-Meteo at most every 20 minutes
// per place; nothing shows if it can't be reached.
let heroWeatherFor = "";

function deviceLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    const done = (value) => resolve(value);
    const ask = () =>
      navigator.geolocation.getCurrentPosition(
        (position) => done({ lat: position.coords.latitude, lon: position.coords.longitude }),
        () => done(null),
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 30 * 60 * 1000 }
      );
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" })
        .then((status) => (status.state === "denied" ? done(null) : ask()))
        .catch(ask);
    } else {
      ask();
    }
  });
}

async function placeName(lat, lon) {
  try {
    const response = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
    const data = response.ok ? await response.json() : null;
    return String(data?.city || data?.locality || data?.principalSubdivision || "").trim();
  } catch (error) {
    return "";
  }
}

async function showHeroWeather(city, country) {
  const title = elements.heroGreetingTitle;
  if (!title) return;
  let line = document.getElementById("heroWeather");
  if (!line) {
    line = document.createElement("p");
    line.id = "heroWeather";
    line.className = "hero-weather";
    line.hidden = true;
    title.insertAdjacentElement("afterend", line);
  }
  const key = `${city}|${country}`;
  if (heroWeatherFor === key) return;
  heroWeatherFor = key;
  let query = `city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}`;
  const here = await deviceLocation();
  if (here) {
    const lat = here.lat.toFixed(2);
    const lon = here.lon.toFixed(2);
    query += `&lat=${lat}&lon=${lon}&place=${encodeURIComponent(await placeName(lat, lon))}`;
  }
  try {
    const response = await fetch(`/api/weather?${query}`, { headers: { Accept: "application/json" } });
    const weather = response.ok ? await response.json() : null;
    if (!weather || !weather.ok || heroWeatherFor !== key) return;
    line.textContent = `${weather.temperature}${weather.unit} ${weather.icon} ${weather.text} · ${weather.city}`;
    line.title = here ? "Current weather where you are (Open-Meteo)" : `Current weather in ${weather.city}, your club's city (Open-Meteo). Allow location to see the weather where you are.`;
    line.hidden = false;
  } catch (error) {
    // no weather line
  }
}

function syncAdminOnlyElements(user = state.viewerAuth?.user || state.dashboard?.user || null) {
  const role = String(user?.effective_role || user?.role || "").trim();
  const isAdmin = role === "superadmin";
  document.querySelectorAll("[data-admin-only]").forEach((node) => {
    const show = isAdmin || (role === "club_admin" && node.getAttribute("href") === "/admin-center");
    node.hidden = !show;
    if (show) {
      node.removeAttribute("aria-hidden");
    } else {
      node.setAttribute("aria-hidden", "true");
    }
  });
}

function syncActiveNavState() {
  const currentPath = String(window.location.pathname || "/dashboard").replace(/\/+$/, "") || "/dashboard";
  const navLinks = document.querySelectorAll(".template-nav a, .top-nav a, .bottom-app-nav-item");
  navLinks.forEach((link) => {
    const href = String(link.getAttribute("href") || "").replace(/\/+$/, "") || "/";
    const isCurrent = href === "/dashboard"
      ? currentPath === href
      : currentPath === href || currentPath.startsWith(`${href}/`);
    if (isCurrent) {
      link.setAttribute("aria-current", "page");
      if (link.classList.contains("bottom-app-nav-item")) {
        link.classList.add("is-active");
      }
    } else {
      link.removeAttribute("aria-current");
      if (link.classList.contains("bottom-app-nav-item")) {
        link.classList.remove("is-active");
      }
    }
  });
}

function ensureUserBadge() {
  const topbarActions = document.querySelector(".topbar-actions");
  if (!topbarActions) {
    return null;
  }
  let badge = document.getElementById(USER_BADGE_ID);
  if (!badge) {
    badge = document.createElement("div");
    badge.id = USER_BADGE_ID;
    badge.className = "user-chip";
    badge.setAttribute("aria-live", "polite");
    topbarActions.insertAdjacentElement("afterbegin", badge);
  }
  return badge;
}

function syncUserBadge(user) {
  if (!user) {
    const existing = document.getElementById(USER_BADGE_ID);
    if (existing) {
      existing.hidden = true;
      existing.innerHTML = "";
    }
    return;
  }
  const badge = ensureUserBadge();
  if (!badge) return;
  badge.hidden = false;
  badge.classList.remove("is-muted");
  const name = String(user.display_name || user.full_name || user.mobile || "Signed in").trim();
  const role = formatRoleLabel(user.effective_role || user.role || "player");
  const initials = formatInitials(name);
  badge.title = name;
  badge.innerHTML = `
    <span class="user-chip-mark" aria-hidden="true">${initials}</span>
    <span class="user-chip-copy">
      <small>User</small>
      <strong>${initials}</strong>
      <span>${role}</span>
    </span>
  `;
}

function currentDashboardClubName(dashboard) {
  return String(
    dashboard?.focus_club?.name ||
    dashboard?.club?.name ||
    dashboard?.viewer_profile?.primary_club_name ||
    dashboard?.user?.current_club_name ||
    dashboard?.user?.primary_club_name ||
    ""
  ).trim();
}

function safeParseSessionState() {
  try {
    return JSON.parse(window.sessionStorage.getItem(SESSION_STATE_KEY) || "null");
  } catch {
    return null;
  }
}

function saveSessionState(session) {
  if (session && typeof session === "object") {
    window.sessionStorage.setItem(SESSION_STATE_KEY, JSON.stringify(session));
  } else {
    window.sessionStorage.removeItem(SESSION_STATE_KEY);
  }
}

function formatSessionClock(isoValue) {
  if (!isoValue) return "—";
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatSessionDuration(seconds) {
  const total = Math.max(0, Number(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes) {
    return `${minutes}m${secs ? ` ${secs}s` : ""}`;
  }
  return `${secs}s`;
}

function syncSessionState(session) {
  const normalized = session && typeof session === "object" ? session : null;
  if (normalized) {
    window.sessionStorage.setItem(SESSION_STATE_KEY, JSON.stringify(normalized));
  } else {
    window.sessionStorage.removeItem(SESSION_STATE_KEY);
  }
}

async function refreshSessionState({ force = false } = {}) {
  const token = window.localStorage.getItem("cricketClubAppAuthToken") || getCookieValue("cricketClubAppAuthToken") || "";
  if (!token) {
    syncSessionState(null);
    return null;
  }
  const now = Date.now();
  if (!force && sessionLastTouchAt && now - sessionLastTouchAt < SESSION_TOUCH_INTERVAL_MS) {
    return safeParseSessionState();
  }
  if (sessionTouchInFlight) {
    return safeParseSessionState();
  }
  sessionTouchInFlight = true;
  try {
    const auth = await getJson("/api/auth/me");
    sessionLastTouchAt = Date.now();
    state.viewerAuth = auth;
    syncUserBadge(auth.user || null);
    syncSessionState(auth.session || null);
    return auth.session || null;
  } catch (error) {
    const message = String(error?.message || "").toLowerCase();
    if (message.includes("session expired") || message.includes("sign in first")) {
      // Nov 21 2026: timed out -> Sign in says why and comes back here (multipage.js signOutAfterIdle)
      if (message.includes("session expired") && window.CricketClubAppPages?.signOutAfterIdle) window.CricketClubAppPages.signOutAfterIdle();
      else signOut();
      return null;
    }
    throw error;
  } finally {
    sessionTouchInFlight = false;
  }
}

function noteSessionActivity() {
  if (!getAuthToken()) {
    return;
  }
  if (sessionTouchTimer) {
    window.clearTimeout(sessionTouchTimer);
  }
  sessionTouchTimer = window.setTimeout(() => {
    refreshSessionState().catch(() => {});
  }, SESSION_ACTIVITY_DEBOUNCE_MS);
}

function startSessionTracking() {
  if (sessionTrackingStarted) {
    return;
  }
  sessionTrackingStarted = true;
  const existingSession = safeParseSessionState();
  if (existingSession) {
    syncSessionState(existingSession);
  }
  const activityEvents = ["pointerdown", "click", "keydown", "input", "change", "submit", "touchstart"];
  activityEvents.forEach((eventName) => {
    document.addEventListener(eventName, noteSessionActivity, true);
  });
  window.addEventListener("focus", () => {
    refreshSessionState().catch(() => {});
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      refreshSessionState().catch(() => {});
    }
  });
  sessionTicker = window.setInterval(() => {
    const session = safeParseSessionState();
    if (session) {
      syncSessionState(session);
    }
  }, 30000);
  if (getAuthToken()) {
    refreshSessionState({ force: true }).catch(() => {});
  }
}

const ARCHIVE_SEASON_LABEL = "2025 Season";
const DEFAULT_LIST_LIMIT = 5;
const currentYearLabel = `${new Date().getFullYear()} Season`;

let recognition = null;
let recognitionActive = false;
let statusTimer = null;

const elements = {
  statusBanner: document.getElementById("statusBanner"),
  nextMatchLabelTitle: document.getElementById("nextMatchLabelTitle"),
  nextMatchLabel: document.getElementById("nextMatchLabel"),
  availabilityLabel: document.getElementById("availabilityLabel"),
  seasonModeLabel: document.getElementById("seasonModeLabel"),
  scorecardLabel: document.getElementById("scorecardLabel"),
  scorecardHint: document.getElementById("scorecardHint"),
  viewerPlayerSnapshotLabel: document.getElementById("viewerPlayerSnapshotLabel"),
  viewerPlayerSnapshotTitle: document.getElementById("viewerPlayerSnapshotTitle"),
  viewerPlayerSnapshotDetails: document.getElementById("viewerPlayerSnapshotDetails"),
  heroEyebrow: document.getElementById("heroEyebrow"),
  heroGreetingTitle: document.getElementById("heroGreetingTitle"),
  activeMatchSelect: document.getElementById("activeMatchSelect"),
  whatsappLink: document.getElementById("whatsappLink"),
  viewerProfileForm: document.getElementById("viewerProfileForm"),
  viewerDisplayNameInput: document.getElementById("viewerDisplayNameInput"),
  viewerMobileInput: document.getElementById("viewerMobileInput"),
  viewerEmailInput: document.getElementById("viewerEmailInput"),
  primaryClubSelect: document.getElementById("primaryClubSelect"),
  clubSearchInput: document.getElementById("clubSearchInput"),
  clubSearchResults: document.getElementById("clubSearchResults"),
  landingPlayerSearchInput: document.getElementById("landingPlayerSearchInput"),
  landingPlayerResults: document.getElementById("landingPlayerResults"),
  landingRecentScorecards: document.getElementById("landingRecentScorecards"),
  landingMatches: document.getElementById("landingMatches"),
  landingClubStats: document.getElementById("landingClubStats"),
  homeRankingsPreview: document.getElementById("homeRankingsPreview"),
  homeAvailabilityPreview: document.getElementById("homeAvailabilityPreview"),
  dashboardMatchHero: document.getElementById("dashboardMatchHero"),
  dashboardLivePreview: document.getElementById("dashboardLivePreview"),
  dashboardRecentBalls: document.getElementById("dashboardRecentBalls"),
  clubRosterLabel: document.getElementById("clubRosterLabel"),
  clubDirectory: document.getElementById("clubDirectory"),
  followedPlayers: document.getElementById("followedPlayers"),
  focusClubSummary: document.getElementById("focusClubSummary"),
  matchCenterHeading: document.getElementById("matchCenterHeading"),
  matchStatsSection: document.getElementById("matchStatsSection"),
  selectedAvailabilityTitle: document.getElementById("selectedAvailabilityTitle"),
  selectedPlayingXiTitle: document.getElementById("selectedPlayingXiTitle"),
  summaryGrid: document.getElementById("summaryGrid"),
  selectedMatchSnapshot: document.getElementById("selectedMatchSnapshot"),
  selectedScorecard: document.getElementById("selectedScorecard"),
  selectedAvailability: document.getElementById("selectedAvailability"),
  selectedPerformances: document.getElementById("selectedPerformances"),
  selectedCommentary: document.getElementById("selectedCommentary"),
  selectedPlayingXiForm: document.getElementById("selectedPlayingXiForm"),
  selectedPlayingXiAutoFillButton: document.getElementById("selectedPlayingXiAutoFillButton"),
  selectedPlayingXiSaveButton: document.getElementById("selectedPlayingXiSaveButton"),
  selectedPlayingXiCount: document.getElementById("selectedPlayingXiCount"),
  selectedWhatsAppAlerts: document.getElementById("selectedWhatsAppAlerts"),
  performancePlayerIdentity: document.getElementById("performancePlayerIdentity"),
  performancePlayerMatchHistory: document.getElementById("performancePlayerMatchHistory"),
  performancePlayerMemberships: document.getElementById("performancePlayerMemberships"),
  detailsForm: document.getElementById("detailsForm"),
  captainInput: document.getElementById("captainInput"),
  venueInput: document.getElementById("venueInput"),
  matchTypeInput: document.getElementById("matchTypeInput"),
  scheduledTimeInput: document.getElementById("scheduledTimeInput"),
  oversInput: document.getElementById("oversInput"),
  tossWinnerInput: document.getElementById("tossWinnerInput"),
  tossDecisionInput: document.getElementById("tossDecisionInput"),
  weatherInput: document.getElementById("weatherInput"),
  umpiresInput: document.getElementById("umpiresInput"),
  scorerInput: document.getElementById("scorerInput"),
  whatsappThreadInput: document.getElementById("whatsappThreadInput"),
  matchStatusInput: document.getElementById("matchStatusInput"),
  matchNotesInput: document.getElementById("matchNotesInput"),
  scoreForm: document.getElementById("scoreForm"),
  heartlakeRunsInput: document.getElementById("heartlakeRunsInput"),
  heartlakeWicketsInput: document.getElementById("heartlakeWicketsInput"),
  heartlakeOversInput: document.getElementById("heartlakeOversInput"),
  opponentRunsInput: document.getElementById("opponentRunsInput"),
  opponentWicketsInput: document.getElementById("opponentWicketsInput"),
  opponentOversInput: document.getElementById("opponentOversInput"),
  resultInput: document.getElementById("resultInput"),
  liveSummaryInput: document.getElementById("liveSummaryInput"),
  deleteIncompleteMatchButton: document.getElementById("deleteIncompleteMatchButton"),
  scorebookInningsSelect: document.getElementById("scorebookInningsSelect"),
  scorebookSetupForm: document.getElementById("scorebookSetupForm"),
  scorebookBattingTeamInput: document.getElementById("scorebookBattingTeamInput"),
  scorebookBowlingTeamInput: document.getElementById("scorebookBowlingTeamInput"),
  scorebookOversLimitInput: document.getElementById("scorebookOversLimitInput"),
  scorebookTargetRunsInput: document.getElementById("scorebookTargetRunsInput"),
  scorebookStatusInput: document.getElementById("scorebookStatusInput"),
  scorebookLiveBoard: document.getElementById("scorebookLiveBoard"),
  scorebookDeliveryAssist: document.getElementById("scorebookDeliveryAssist"),
  scorebookBatters: document.getElementById("scorebookBatters"),
  scorebookBowlers: document.getElementById("scorebookBowlers"),
  scorebookBallForm: document.getElementById("scorebookBallForm"),
  scorebookOverNumberInput: document.getElementById("scorebookOverNumberInput"),
  scorebookBallNumberInput: document.getElementById("scorebookBallNumberInput"),
  scorebookStrikerInput: document.getElementById("scorebookStrikerInput"),
  scorebookNonStrikerInput: document.getElementById("scorebookNonStrikerInput"),
  scorebookBowlerInput: document.getElementById("scorebookBowlerInput"),
  scorebookRunsBatInput: document.getElementById("scorebookRunsBatInput"),
  scorebookExtrasTypeInput: document.getElementById("scorebookExtrasTypeInput"),
  scorebookExtrasRunsInput: document.getElementById("scorebookExtrasRunsInput"),
  scorebookWicketInput: document.getElementById("scorebookWicketInput"),
  scorebookWicketTypeInput: document.getElementById("scorebookWicketTypeInput"),
  scorebookWicketPlayerInput: document.getElementById("scorebookWicketPlayerInput"),
  scorebookFielderInput: document.getElementById("scorebookFielderInput"),
  scorebookBallCommentaryInput: document.getElementById("scorebookBallCommentaryInput"),
  scorebookSaveNextButton: document.getElementById("scorebookSaveNextButton"),
  scorebookSwapButton: document.getElementById("scorebookSwapButton"),
  scorebookUndoButton: document.getElementById("scorebookUndoButton"),
  scorebookSummary: document.getElementById("scorebookSummary"),
  scorebookRecentBalls: document.getElementById("scorebookRecentBalls"),
  availabilityForm: document.getElementById("availabilityForm"),
  availabilitySaveButton: document.getElementById("availabilitySaveButton"),
  availabilityPlayerSelect: document.getElementById("availabilityPlayerSelect"),
  availabilityStatusSelect: document.getElementById("availabilityStatusSelect"),
  availabilityNoteInput: document.getElementById("availabilityNoteInput"),
  fixturesAvailabilityEditor: document.getElementById("fixturesAvailabilityEditor"),
  availabilityFixturesEditor: document.getElementById("availabilityFixturesEditor"),
  availabilityMatrix: document.getElementById("availabilityMatrix"),
  fixturesAvailabilityMatrix: document.getElementById("fixturesAvailabilityMatrix"),
  scheduleFixtureForm: document.getElementById("scheduleFixtureForm"),
  scheduleEditingFixtureId: document.getElementById("scheduleEditingFixtureId"),
  scheduleFixtureYear: document.getElementById("scheduleFixtureYear"),
  scheduleFixtureDate: document.getElementById("scheduleFixtureDate"),
  scheduleFixtureDateLabel: document.getElementById("scheduleFixtureDateLabel"),
  scheduleFixtureOpponent: document.getElementById("scheduleFixtureOpponent"),
  scheduleFixtureVenue: document.getElementById("scheduleFixtureVenue"),
  scheduleFixtureType: document.getElementById("scheduleFixtureType"),
  scheduleFixtureTime: document.getElementById("scheduleFixtureTime"),
  scheduleFixtureOvers: document.getElementById("scheduleFixtureOvers"),
  scheduleFixtureSubmitButton: document.getElementById("scheduleFixtureSubmitButton"),
  scheduleFixtureCancelButton: document.getElementById("scheduleFixtureCancelButton"),
  scheduleFixtureStatus: document.getElementById("scheduleFixtureStatus"),
  scheduleFixturesEditor: document.getElementById("scheduleFixturesEditor"),
  performanceForm: document.getElementById("performanceForm"),
  performancePlayerSelect: document.getElementById("performancePlayerSelect"),
  performanceRunsInput: document.getElementById("performanceRunsInput"),
  performanceBallsInput: document.getElementById("performanceBallsInput"),
  performanceWicketsInput: document.getElementById("performanceWicketsInput"),
  performanceCatchesInput: document.getElementById("performanceCatchesInput"),
  performanceFoursInput: document.getElementById("performanceFoursInput"),
  performanceSixesInput: document.getElementById("performanceSixesInput"),
  performanceNotesInput: document.getElementById("performanceNotesInput"),
  playerLeaderboard: document.getElementById("playerLeaderboard"),
  performancePlayerSearchInput: document.getElementById("performancePlayerSearchInput"),
  performancePlayerSearchResults: document.getElementById("performancePlayerSearchResults"),
  performanceInviteForm: document.getElementById("performanceInviteForm"),
  performanceInviteName: document.getElementById("performanceInviteName"),
  performanceInviteFullName: document.getElementById("performanceInviteFullName"),
  performanceInviteMobile: document.getElementById("performanceInviteMobile"),
  performanceInviteEmail: document.getElementById("performanceInviteEmail"),
  performanceInviteAge: document.getElementById("performanceInviteAge"),
  performanceInviteRole: document.getElementById("performanceInviteRole"),
  performanceInviteTeam: document.getElementById("performanceInviteTeam"),
  rankingYearSelect: document.getElementById("rankingYearSelect"),
  performanceTeamProfileSelect: document.getElementById("performanceTeamProfileSelect"),
  performanceTeamSummary: document.getElementById("performanceTeamSummary"),
  performanceTeamRoster: document.getElementById("performanceTeamRoster"),
  performanceTeamPlayerScores: document.getElementById("performanceTeamPlayerScores"),
  playerProfileSelect: document.getElementById("playerProfileSelect"),
  playerSearchInput: document.getElementById("playerSearchInput"),
  playerIdentity: document.getElementById("playerIdentity"),
  playerEditForm: document.getElementById("playerEditForm"),
  editPlayerName: document.getElementById("editPlayerName"),
  editPlayerFullName: document.getElementById("editPlayerFullName"),
  editPlayerGender: document.getElementById("editPlayerGender"),
  editPlayerAliases: document.getElementById("editPlayerAliases"),
  editPlayerTeamName: document.getElementById("editPlayerTeamName"),
  editPlayerTeamMemberships: document.getElementById("editPlayerTeamMemberships"),
  editPlayerAge: document.getElementById("editPlayerAge"),
  editPlayerRole: document.getElementById("editPlayerRole"),
  editPlayerBattingStyle: document.getElementById("editPlayerBattingStyle"),
  editPlayerBowlingStyle: document.getElementById("editPlayerBowlingStyle"),
  editPlayerJerseyNumber: document.getElementById("editPlayerJerseyNumber"),
  editPlayerPhone: document.getElementById("editPlayerPhone"),
  editPlayerEmail: document.getElementById("editPlayerEmail"),
  editPlayerPictureUrl: document.getElementById("editPlayerPictureUrl"),
  editPlayerNotes: document.getElementById("editPlayerNotes"),
  playerSeasonSummary: document.getElementById("playerSeasonSummary"),
  playerCareerSnapshot: document.getElementById("playerCareerSnapshot"),
  playerPendingHistory: document.getElementById("playerPendingHistory"),
  playerMatchHistory: document.getElementById("playerMatchHistory"),
  teamProfileSelect: document.getElementById("teamProfileSelect"),
  teamSummary: document.getElementById("teamSummary"),
  teamRoster: document.getElementById("teamRoster"),
  teamPlayerScores: document.getElementById("teamPlayerScores"),
  commentaryForm: document.getElementById("commentaryForm"),
  commentaryMode: document.getElementById("commentaryMode"),
  commentaryText: document.getElementById("commentaryText"),
  startVoiceCommentary: document.getElementById("startVoiceCommentary"),
  stopVoiceCommentary: document.getElementById("stopVoiceCommentary"),
  memberList: document.getElementById("memberList"),
  memberForm: document.getElementById("memberForm"),
  memberTeamSelect: document.getElementById("memberTeamSelect"),
  memberTeamMemberships: document.getElementById("memberTeamMemberships"),
  scheduleBoard: document.getElementById("scheduleBoard"),
  visitingTeams: document.getElementById("visitingTeams"),
  uploadForm: document.getElementById("uploadForm"),
  resetScoresButton: document.getElementById("resetScoresButton"),
  uploadSeason: document.getElementById("uploadSeason"),
  uploadFile: document.getElementById("uploadFile"),
  archiveSearchInput: document.getElementById("archiveSearchInput"),
  archiveDateInput: document.getElementById("archiveDateInput"),
  archiveYearSelect: document.getElementById("archiveYearSelect"),
  archiveClearFilters: document.getElementById("archiveClearFilters"),
  archiveSearchSummary: document.getElementById("archiveSearchSummary"),
  archiveImportForm: document.getElementById("archiveImportForm"),
  archiveImportSelect: document.getElementById("archiveImportSelect"),
  archiveImportText: document.getElementById("archiveImportText"),
  archiveList: document.getElementById("archiveList"),
  duplicateList: document.getElementById("duplicateList"),
  archiveScorecards: document.getElementById("archiveScorecards"),
  archiveApplyForm: document.getElementById("archiveApplyForm"),
  archiveSelect: document.getElementById("archiveSelect"),
  archiveCricketClubAppRunsInput: document.getElementById("archiveCricketClubAppRunsInput"),
  archiveCricketClubAppWicketsInput: document.getElementById("archiveCricketClubAppWicketsInput"),
  archiveCricketClubAppOversInput: document.getElementById("archiveCricketClubAppOversInput"),
  archiveOpponentRunsInput: document.getElementById("archiveOpponentRunsInput"),
  archiveOpponentWicketsInput: document.getElementById("archiveOpponentWicketsInput"),
  archiveOpponentOversInput: document.getElementById("archiveOpponentOversInput"),
  archiveResultInput: document.getElementById("archiveResultInput"),
  archiveSourceNoteInput: document.getElementById("archiveSourceNoteInput"),
  llmStatusBadge: document.getElementById("llmStatusBadge"),
  clearChatButton: document.getElementById("clearChatButton"),
  chatMessages: document.getElementById("chatMessages"),
  chatForm: document.getElementById("chatForm"),
  chatInput: document.getElementById("chatInput"),
};

if (elements.clubRosterLabel && elements.clubRosterLabel.textContent === "Loading...") {
  elements.clubRosterLabel.textContent = "0 members";
}
if (elements.scorecardLabel && elements.scorecardLabel.textContent === "Loading...") {
  elements.scorecardLabel.textContent = "0";
}

window.sessionStorage.setItem("cricketClubAppChatSessionId", state.chatSessionId);

async function getJson(url) {
  const token = window.localStorage.getItem("cricketClubAppAuthToken") || getCookieValue("cricketClubAppAuthToken") || "";
  const response = await fetch(url, {
    headers: token ? { "X-Auth-Token": token } : undefined,
  });
  const text = await response.text();
  const trimmed = text.trim();
  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  let parsed = null;
  if (trimmed && (contentType.includes("json") || trimmed.startsWith("{") || trimmed.startsWith("["))) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  if (!response.ok) {
    const message = parsed?.detail || parsed?.message || trimmed || "Request failed";
    throw new Error(message);
  }
  if (parsed !== null) return parsed;
  if (!trimmed) return {};
  throw new Error("Unexpected non-JSON response from the server.");
}

async function postJson(url, payload) {
  const token = window.localStorage.getItem("cricketClubAppAuthToken") || getCookieValue("cricketClubAppAuthToken") || "";
  const response = await fetch(url, {
    method: "POST",
    headers: token ? { "Content-Type": "application/json", "X-Auth-Token": token } : { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  const trimmed = text.trim();
  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  let parsed = null;
  if (trimmed && (contentType.includes("json") || trimmed.startsWith("{") || trimmed.startsWith("["))) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  if (!response.ok) {
    const message = parsed?.detail || parsed?.message || trimmed || "Request failed";
    throw new Error(message);
  }
  if (parsed !== null) return parsed;
  if (!trimmed) return {};
  throw new Error("Unexpected non-JSON response from the server.");
}

const LLM_BADGE_STATE = {
  CONNECTING: "connecting",
  CONNECTED: "connected",
  THINKING: "thinking",
  DISCONNECTED: "disconnected",
};

function llmBadgeStateLabel(state) {
  switch (String(state || "").trim().toLowerCase()) {
    case LLM_BADGE_STATE.CONNECTED:
      return "Online";
    case LLM_BADGE_STATE.THINKING:
      return "Thinking";
    case LLM_BADGE_STATE.CONNECTING:
      return "Connecting";
    case LLM_BADGE_STATE.DISCONNECTED:
    default:
      return "Offline";
  }
}

function setLlmStatusBadge(state, llm = {}) {
  if (!elements.llmStatusBadge) return;
  const provider = String(llm?.provider || "").trim().toLowerCase();
  const available = Boolean(llm?.available);
  const normalizedState = String(state || "").trim().toLowerCase();

  elements.llmStatusBadge.classList.remove(
    "llm-status-connecting",
    "llm-status-connected",
    "llm-status-thinking",
    "llm-status-disconnected"
  );
  elements.llmStatusBadge.classList.add(`llm-status-${normalizedState || LLM_BADGE_STATE.DISCONNECTED}`);
  elements.llmStatusBadge.innerHTML = `
    <span class="llm-status-dot" aria-hidden="true"></span>
    <span class="llm-status-text">${llmBadgeStateLabel(normalizedState)}</span>
  `;

  if (normalizedState === LLM_BADGE_STATE.CONNECTING) {
    elements.llmStatusBadge.title = "LLM connecting";
    return;
  }

  if (normalizedState === LLM_BADGE_STATE.THINKING) {
    elements.llmStatusBadge.title = "LLM responding";
    return;
  }

  if (normalizedState === LLM_BADGE_STATE.DISCONNECTED || provider !== "ollama" || !available) {
    elements.llmStatusBadge.title = "LLM disconnected";
    return;
  }

  elements.llmStatusBadge.title = "LLM connected";
}

async function refreshLlmStatusBadge() {
  if (!elements.llmStatusBadge) return;
  setLlmStatusBadge(LLM_BADGE_STATE.CONNECTING);
  try {
    const health = await getJson("/api/health");
    const llm = health?.llm || {};
    setLlmStatusBadge(llm.provider === "ollama" && llm.available ? LLM_BADGE_STATE.CONNECTED : LLM_BADGE_STATE.DISCONNECTED, llm);
  } catch {
    setLlmStatusBadge(LLM_BADGE_STATE.DISCONNECTED, { available: false });
  }
}

function setStatus(message, tone = "info") {
  if (!message) {
    elements.statusBanner.hidden = true;
    elements.statusBanner.textContent = "";
    elements.statusBanner.className = "status-banner";
    return;
  }
  elements.statusBanner.hidden = false;
  elements.statusBanner.setAttribute("role", "alert");
  elements.statusBanner.setAttribute("aria-live", "polite");
  elements.statusBanner.textContent = message;
  elements.statusBanner.className = `status-banner ${tone}`;
  window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    elements.statusBanner.hidden = true;
  }, tone === "error" ? 7000 : 5000);
  if (tone === "success" || tone === "error" || tone === "warning") {
    elements.statusBanner.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function saveExpandedLists() {
  window.sessionStorage.setItem("cricketClubAppExpandedLists", JSON.stringify(state.expandedLists || {}));
}

function isListExpanded(key) {
  return Boolean(state.expandedLists?.[key]);
}

function setListExpanded(key, expanded) {
  state.expandedLists ||= {};
  if (expanded) {
    state.expandedLists[key] = true;
  } else {
    delete state.expandedLists[key];
  }
  saveExpandedLists();
}

function renderLimitedCollection(items, { key, renderItem, emptyMessage, limit = DEFAULT_LIST_LIMIT, wrapperClass = "" }) {
  if (!items.length) {
    return emptyMessage;
  }
  const expanded = isListExpanded(key);
  const shownItems = expanded ? items : items.slice(0, limit);
  const hiddenCount = Math.max(items.length - shownItems.length, 0);
  const body = shownItems.map(renderItem).join("");
  const wrappedBody = wrapperClass ? `<div class="${wrapperClass}">${body}</div>` : body;
  const toggle =
    items.length > limit
      ? `<div class="list-actions"><button class="secondary-button list-toggle-button" type="button" data-list-toggle="${key}">${expanded ? "Show less" : `Load ${hiddenCount} more`}</button></div>`
      : "";
  return `${wrappedBody}${toggle}`;
}

function statsByPlayer() {
  return buildPlayerIndex(state.dashboard?.player_stats || state.dashboard?.all_player_stats || []);
}

function combinedStatsByPlayer() {
  return buildPlayerIndex(state.dashboard?.combined_player_stats || state.dashboard?.all_combined_player_stats || []);
}

function displayPlayerName(member) {
  if (!member) return "";
  return member.full_name || member.name || "";
}

// Links a player's name to the public profile at /players/<player id>. Plain text when the name is not a stored member.
function playerNameLink(name, { member = null, label = null } = {}) {
  const text = escapeHtml(label ?? name ?? "");
  const found = member || findMemberByName(name);
  const key = String(found?.player_id || found?.id || "").trim();
  return key ? `<a class="player-profile-link" href="/players/${encodeURIComponent(key)}">${text}</a>` : text;
}

// Dec 6 2026 (Amit: "Open profile doesn't open" under Search player, stats, and follow): the button opens the player's
// profile page (/players/<Player ID>), like his name. It used to only pick him in a profile box that isn't on that
// page, so nothing happened. A player without a Player ID keeps the old behaviour.
function openProfileButton(member) {
  const key = String(member?.player_id || member?.id || "").trim();
  return key
    ? `<a class="secondary-button" href="/players/${encodeURIComponent(key)}">Open profile</a>`
    : `<button class="secondary-button" type="button" data-player-jump="${escapeHtml(member?.name || "")}">Open profile</button>`;
}

function normalizePlayerName(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function playerNameVariants(member) {
  if (!member) return [];
  const values = [
    member.name,
    member.full_name,
    ...(member.aliases || []),
  ]
    .map((item) => normalizePlayerName(item))
    .filter(Boolean);
  return Array.from(new Set(values));
}

function playerNameMatches(candidateName, playerName) {
  const candidate = normalizePlayerName(candidateName);
  if (!candidate) return false;
  const targetMember = findMemberByName(playerName);
  if (targetMember) {
    return playerNameVariants(targetMember).includes(candidate);
  }
  return candidate === normalizePlayerName(playerName);
}

function findMemberByName(playerName) {
  const members = state.dashboard?.members || state.dashboard?.all_members || [];
  const target = normalizePlayerName(playerName);
  if (!target) return null;
  return (
    members.find((member) => playerNameVariants(member).includes(target)) ||
    members.find((member) => normalizePlayerName(member.name) === target) ||
    members.find((member) => normalizePlayerName(member.full_name) === target) ||
    null
  );
}

function findMemberById(memberId) {
  const members = state.dashboard?.members || state.dashboard?.all_members || [];
  const target = String(memberId || "").trim();
  if (!target) return null;
  return members.find((member) => String(member.id || "").trim() === target) || null;
}

function buildPlayerIndex(rows) {
  const members = state.dashboard?.members || state.dashboard?.all_members || [];
  const index = Object.create(null);
  const rowsByCanonical = new Map();
  for (const row of rows || []) {
    const rowName = normalizePlayerName(row?.player_name);
    const member = findMemberByName(rowName) || findMemberByName(row?.full_name);
    const canonicalName = member?.name || row?.player_name || "";
    if (!rowsByCanonical.has(canonicalName)) {
      rowsByCanonical.set(canonicalName, []);
    }
    rowsByCanonical.get(canonicalName).push(row);
    if (rowName) {
      index[rowName] = row;
    }
    if (normalizePlayerName(row?.full_name)) {
      index[normalizePlayerName(row.full_name)] = row;
    }
  }
  for (const member of members) {
    const canonicalName = member?.name || "";
    const variants = playerNameVariants(member);
    const matchedRow =
      rowsByCanonical.get(canonicalName)?.[0] ||
      rows.find((row) => {
        const rowName = normalizePlayerName(row?.player_name);
        return variants.includes(rowName) || variants.includes(normalizePlayerName(row?.full_name));
      }) ||
      null;
    if (!matchedRow) {
      continue;
    }
    for (const variant of variants) {
      index[variant] = matchedRow;
    }
    index[normalizePlayerName(canonicalName)] = matchedRow;
  }
  return index;
}

function focusClubName() {
  return state.dashboard?.focus_club?.name || state.dashboard?.club?.name || "Selected club";
}

function focusClubShortName() {
  return state.dashboard?.focus_club?.short_name || state.dashboard?.club?.short_name || focusClubName();
}

function clubScopedApi(path) {
  const focus = state.selectedFocusClubId || "";
  return focus ? `${path}?focus_club_id=${encodeURIComponent(focus)}` : path;
}

function isPlayerFollowed(playerName) {
  return Boolean(state.dashboard?.viewer_profile?.followed_player_names?.includes(playerName));
}

async function runAction(action, successMessage = "", label = "dashboard action") {
  dashboardDebug(`Action started: ${label}`);
  try {
    const result = await action();
    dashboardDebug(`Action completed: ${label}`, {
      hasResult: result !== null && result !== undefined,
      type: typeof result,
    });
    if (successMessage) {
      setStatus(successMessage, "success");
    }
    return result;
  } catch (error) {
    dashboardError(`Action failed: ${label}`, error);
    setStatus(error.message || "Something went wrong.", "error");
    return null;
  }
}

function currentMatch() {
  const requestedMatchId = selectedMatchIdFromLocation();
  const allFixtures = Array.isArray(state.dashboard?.all_fixtures) ? state.dashboard.all_fixtures : [];
  return (
    (requestedMatchId ? allFixtures.find((match) => match.id === requestedMatchId) : null) ||
    (requestedMatchId ? state.dashboard.fixtures.find((match) => match.id === requestedMatchId) : null) ||
    allFixtures.find((match) => match.id === state.selectedMatchId) ||
    state.dashboard.fixtures.find((match) => match.id === state.selectedMatchId) ||
    state.dashboard.upcoming_match ||
    allFixtures[0] ||
    state.dashboard.fixtures[0] || {
      id: "",
      date_label: "No club match selected",
      opponent: "No fixture",
      status: "Scheduled",
      heartlake_captain: "",
      availability: [],
      availability_statuses: {},
      availability_notes: {},
      performances: [],
      commentary: [],
      details: {
        venue: "No fixture for the selected club yet.",
        match_type: "",
        scheduled_time: "",
        overs: "",
        toss_winner: "",
        toss_decision: "",
        weather: "",
        umpires: "",
        scorer: "",
        whatsapp_thread: "",
        notes: "",
      },
      scorecard: {
        heartlake_runs: "",
        heartlake_wickets: "",
        heartlake_overs: "",
        opponent_runs: "",
        opponent_wickets: "",
        opponent_overs: "",
        result: "No fixture yet",
        live_summary: "",
      },
      scorebook: { innings: [] },
    }
  );
}

function dashboardScoringTarget(dashboard = state.dashboard || {}) {
  const requestedMatchId = selectedMatchIdFromLocation();
  const fixtures = Array.isArray(dashboard.all_fixtures) && dashboard.all_fixtures.length
    ? dashboard.all_fixtures
    : Array.isArray(dashboard.fixtures) ? dashboard.fixtures : [];
  const selectedMatch = (requestedMatchId ? fixtures.find((match) => match.id === requestedMatchId) : null) || fixtures.find((match) => match.id === state.selectedMatchId) || null;
  const selectedMatchStatus = String(selectedMatch?.status || "").trim().toLowerCase();
  if (selectedMatch && !isPastFixture(selectedMatch) && selectedMatchStatus !== "completed") {
    return selectedMatch;
  }
  const focusMatch = dashboard.upcoming_match || fixtures[0] || null;
  return focusMatch || null;
}

function syncScoringLinkTargets(dashboard = state.dashboard || {}) {
  const match = dashboardScoringTarget(dashboard);
  const focusClubId = String(state.selectedFocusClubId || dashboard.focus_club?.id || dashboard.club?.id || "").trim();
  const matchId = String(match?.id || "").trim();
  const canScore = Boolean(match && matchIsOpenForLiveScoring(match));
  const lockReason = canScore ? "" : scorebookMatchLockReason(match);
  const url = new URL("/dashboard/widgets/scoring", window.location.origin);
  if (focusClubId) {
    url.searchParams.set("focus_club_id", focusClubId);
  }
  if (matchId) {
    url.searchParams.set("match_id", matchId);
  }
  document.querySelectorAll('a[href="/dashboard/widgets/scoring"]').forEach((link) => {
    if (canScore) {
      link.href = url.pathname + (url.search ? url.search : "");
      // Navbar tabs keep their icon + "Scoring" label; only page buttons change text.
      if (!link.closest(".app-header")) link.textContent = "Open scoring";
      link.classList.remove("is-disabled");
      link.removeAttribute("aria-disabled");
      link.removeAttribute("tabindex");
      link.removeAttribute("title");
      link.onclick = null;
    } else {
      link.href = "#";
      if (!link.closest(".app-header")) link.textContent = "Scoring locked";
      link.classList.add("is-disabled");
      link.setAttribute("aria-disabled", "true");
      link.setAttribute("tabindex", "-1");
      if (lockReason) {
        link.setAttribute("title", lockReason);
      }
      link.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
      };
    }
  });
}

function matchDateValue(match) {
  const rawDate = String(match?.date || "").trim();
  if (!rawDate) {
    return "";
  }
  const parsed = new Date(rawDate);
  return Number.isNaN(parsed.getTime()) ? rawDate : parsed.toISOString().slice(0, 10);
}

function isLaterFixture(candidate, reference) {
  const candidateDate = matchDateValue(candidate);
  const referenceDate = matchDateValue(reference);
  if (!candidateDate || !referenceDate) {
    return false;
  }
  return candidateDate > referenceDate;
}

function isPastFixture(match) {
  const matchDate = matchDateValue(match);
  if (!matchDate) {
    return false;
  }
  const today = new Date();
  const localToday = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return matchDate < localToday;
}

function currentPlayer() {
  const clubMembers = state.dashboard.members || [];
  const members = clubMembers.length ? clubMembers : (state.dashboard.all_members || []);
  const viewerMemberName = getViewerMemberNameFromAuth();
  if (!state.dashboardBootstrapped && viewerMemberName) {
    const viewerMember = findMemberByName(viewerMemberName) || findMemberById(getViewerMemberIdFromAuth());
    if (viewerMember) {
      return viewerMember;
    }
  }
  return (
    findMemberByName(state.selectedPlayerName) ||
    findMemberByName(viewerMemberName) ||
    (state.dashboardBootstrapped ? clubMembers[0] || null : null) ||
    null
  );
}

function getViewerMemberNameFromAuth() {
  const explicitName = String(state.viewerAuth?.user?.viewer_member_name || "").trim();
  if (explicitName) {
    return explicitName;
  }
  const members = state.dashboard?.all_members || state.dashboard?.members || [];
  const viewerMemberId = getViewerMemberIdFromAuth();
  if (!viewerMemberId) {
    return "";
  }
  const viewerMember = members.find((member) => member.id === viewerMemberId);
  return viewerMember?.name || "";
}

function getViewerMemberIdFromAuth() {
  return String(state.viewerAuth?.user?.member_id || state.dashboard?.user?.member_id || "").trim();
}

function viewerMemberName(dashboard) {
  const explicitName = String(state.viewerAuth?.user?.viewer_member_name || dashboard?.user?.viewer_member_name || "").trim();
  if (explicitName) {
    return explicitName;
  }
  const members = dashboard.all_members || dashboard.members || [];
  const viewerMemberId = getViewerMemberIdFromAuth() || String(dashboard.user?.member_id || "").trim();
  if (!viewerMemberId) {
    return "";
  }
  const viewerMember = members.find((member) => member.id === viewerMemberId);
  return viewerMember?.name || "";
}

function currentSignedInMemberName(dashboard = state.dashboard) {
  if (!dashboard) return "";
  const explicitName = String(state.viewerAuth?.user?.viewer_member_name || dashboard?.user?.viewer_member_name || "").trim();
  if (explicitName) {
    return explicitName;
  }
  const members = dashboard.all_members || dashboard.members || [];
  const viewerMemberId = getViewerMemberIdFromAuth() || String(dashboard.user?.member_id || "").trim();
  if (viewerMemberId) {
    const matchById = members.find((member) => String(member.id || "") === String(viewerMemberId));
    if (matchById?.name) return matchById.name;
  }
  const viewerName = viewerMemberName(dashboard);
  if (viewerName) return viewerName;
  const authName = String(state.viewerAuth?.user?.display_name || dashboard.user?.display_name || "").trim();
  return authName ? authName : members[0]?.name || "";
}

function effectiveViewerRole() {
  const dashboardRole = String(state.dashboard?.user?.effective_role || state.dashboard?.user?.role || "").trim();
  if (dashboardRole) {
    return dashboardRole;
  }
  const authRole = String(state.viewerAuth?.user?.effective_role || state.viewerAuth?.user?.role || "").trim();
  return authRole;
}

function effectiveViewerPermissions() {
  const dashboardPermissions = Array.isArray(state.dashboard?.user?.permissions) ? state.dashboard.user.permissions : [];
  const authPermissions = Array.isArray(state.viewerAuth?.user?.permissions) ? state.viewerAuth.user.permissions : [];
  return [...new Set([...dashboardPermissions, ...authPermissions].map((item) => String(item || "").trim()).filter(Boolean))];
}

function effectiveViewerRoles() {
  const dashboardRoles = Array.isArray(state.dashboard?.user?.roles) ? state.dashboard.user.roles : [];
  const authRoles = Array.isArray(state.viewerAuth?.user?.roles) ? state.viewerAuth.user.roles : [];
  const roleStrings = [
    String(state.dashboard?.user?.effective_role || state.dashboard?.user?.role || "").trim(),
    String(state.viewerAuth?.user?.effective_role || state.viewerAuth?.user?.role || "").trim(),
    ...dashboardRoles,
    ...authRoles,
  ]
    .map((item) => String(item || "").trim())
    .filter(Boolean);
  return [...new Set(roleStrings)];
}

function canManageOtherAvailability() {
  const permissions = effectiveViewerPermissions();
  const roles = effectiveViewerRoles();
  return (
    permissions.includes("manage_fixtures") ||
    permissions.includes("manage_players") ||
    permissions.includes("manage_club") ||
    roles.includes("captain") ||
    roles.includes("club_admin") ||
    roles.includes("superadmin")
  );
}

function canManageLineupSelection() {
  const permissions = effectiveViewerPermissions();
  const roles = effectiveViewerRoles();
  return (
    permissions.includes("manage_fixtures") ||
    permissions.includes("manage_players") ||
    permissions.includes("manage_club") ||
    roles.includes("captain") ||
    roles.includes("club_admin") ||
    roles.includes("superadmin")
  );
}

function canManageFixtures() {
  const permissions = effectiveViewerPermissions();
  const roles = effectiveViewerRoles();
  return (
    permissions.includes("manage_fixtures") ||
    roles.includes("captain") ||
    roles.includes("club_admin") ||
    roles.includes("superadmin")
  );
}

function canEditPastFixtures() {
  const permissions = effectiveViewerPermissions();
  const roles = effectiveViewerRoles();
  return permissions.includes("manage_club") || roles.includes("club_admin") || roles.includes("superadmin");
}

function canEditMatchScorecard(match = currentMatch()) {
  if (effectiveViewerPermissions().includes("score_matches")) {
    return true;
  }
  const memberId = String(state.viewerAuth?.user?.member_id || state.dashboard?.user?.member_id || "").trim();
  if (memberId && memberId === String(match?.heartlake_captain_member_id || "").trim()) {
    return true;
  }
  const captainName = normalizePlayerName(match?.heartlake_captain || "");
  const signedInName = normalizePlayerName(
    viewerMemberName(state.dashboard) ||
    state.viewerAuth?.user?.display_name ||
    state.dashboard?.user?.display_name ||
    ""
  );
  return Boolean(captainName && captainName === signedInName);
}

function isCompletedFixture(match) {
  const status = String(match?.status || "").trim().toLowerCase();
  const results = [match?.result, match?.scorecard?.result].map((value) => String(value || "").trim().toLowerCase());
  if (
    ["complete", "completed", "finished", "final"].includes(status) ||
    results.some((result) => result && !["tbd", "to be determined", "pending", "not recorded", "in progress", "ongoing"].includes(result))
  ) {
    return true;
  }
  const innings = match?.scorebook?.innings || [];
  const completedInnings = innings.map((inning) => String(inning?.status || "").trim().toLowerCase());
  return completedInnings.length >= 2 && completedInnings.every((inningsStatus) => ["complete", "completed", "finished"].includes(inningsStatus));
}

function isPastFixture(match) {
  const dateText = String(match?.date || "").trim();
  if (!dateText) {
    return false;
  }
  const matchDay = dateText.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(matchDay)) {
    return false;
  }
  const today = new Date();
  const localToday = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return matchDay < localToday;
}

function canMutateFixture(match) {
  return isPastFixture(match) ? canEditPastFixtures() : canManageFixtures();
}

function syncFixtureManagerVisibility() {
  const visible = canManageFixtures();
  document.querySelectorAll("[data-fixture-manager-only]").forEach((node) => {
    node.hidden = !visible;
  });
  return visible;
}

function lineupStatusRank(status) {
  if (status === "available") return 0;
  if (status === "maybe") return 1;
  if (status === "unavailable") return 3;
  return 2;
}

function lineupCandidateRows(match) {
  const members = state.dashboard?.members || [];
  return members
    .map((member) => {
      const status = String(match?.availability_statuses?.[member.name] || "no response").toLowerCase();
      return {
        ...member,
        availability_status: status,
        availability_note: match?.availability_notes?.[member.name] || "",
      };
    })
    .sort((a, b) => {
      const rankA = lineupStatusRank(a.availability_status);
      const rankB = lineupStatusRank(b.availability_status);
      if (rankA !== rankB) return rankA - rankB;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
}

function selectedPlayingXiNames(match) {
  return Array.isArray(match?.selected_playing_xi) ? match.selected_playing_xi : [];
}

function isEligibleForLineup(status) {
  return status === "available" || status === "maybe";
}

function playingXiAlertText(member, match) {
  const clubName = focusClubName();
  const selectedNames = selectedPlayingXiNames(match);
  const availability = String(member.availability_status || "no response").replace("_", " ");
  return encodeURIComponent(
    `Hi ${member.name}, ${clubName} fixture reminder: ${match.date_label} vs ${match.opponent}. ` +
      `Your current availability is ${availability}. Please update the dashboard if anything changes. ` +
      `${selectedNames.length ? `Selected XI so far: ${selectedNames.join(", ")}.` : "Please confirm if you are available."}`
  );
}

function currentAvailabilityPlayerName() {
  const selfName = currentSignedInMemberName();
  if (!state.canManageOtherAvailability) {
    return selfName;
  }
  return (
    state.selectedAvailabilityPlayerName ||
    elements.availabilityPlayerSelect.value ||
    state.selectedPlayerName ||
    selfName ||
    state.dashboard?.members?.[0]?.name ||
    ""
  );
}

function updateViewerPlayerSnapshot(dashboard) {
  if (!elements.viewerPlayerSnapshotLabel || !elements.viewerPlayerSnapshotTitle || !elements.viewerPlayerSnapshotDetails) {
    return;
  }
  const summary = dashboard.summary || {};
  elements.viewerPlayerSnapshotLabel.textContent = `Club Summary`;
  elements.viewerPlayerSnapshotTitle.textContent = `Overview`;
  elements.viewerPlayerSnapshotDetails.textContent = `Total Matches Played: ${summary.matches_played || 0} · Won: ${summary.matches_won || 0} · Lost: ${summary.matches_lost || 0} · NR: ${summary.matches_nr || 0}`;
}

function currentTeam() {
  return state.dashboard.teams.find((team) => team.name === state.selectedTeamName) || state.dashboard.teams[0] || null;
}

function currentScorebookInnings() {
  const match = currentMatch();
  const inningsNumber = Number(elements.scorebookInningsSelect.value || 1);
  const innings = match.scorebook?.innings || [];
  return innings.find((item) => Number(item.inning_number) === inningsNumber) || innings[0] || null;
}

function scorebookSortedBalls(innings) {
  return [...(innings?.balls || [])].sort(
    (left, right) =>
      Number(left.over_number || 1) - Number(right.over_number || 1) ||
      Number(left.ball_number || 1) - Number(right.ball_number || 1) ||
      String(left.created_at || "").localeCompare(String(right.created_at || "")) ||
      String(left.id || "").localeCompare(String(right.id || ""))
  );
}

function scorebookNamedSlots(items) {
  return (items || [])
    .map((item) => String(item?.player_name || "").trim())
    .filter(Boolean);
}

function scorebookNextDeliveryState(innings) {
  const liveState = innings?.state || {};
  const orderedBalls = scorebookSortedBalls(innings);
  const legalBalls = orderedBalls.filter((ball) => !["wide", "no_ball", "retired_out"].includes(String(ball?.extras_type || "none").toLowerCase()));
  const nextOver = Math.floor(legalBalls.length / 6) + 1;
  const nextBall = (legalBalls.length % 6) + 1;
  const lastBall = orderedBalls[orderedBalls.length - 1] || null;
  const battingSlots = scorebookNamedSlots(innings?.batters || []);
  const bowlingSlots = scorebookNamedSlots(innings?.bowlers || []);
  const firstStriker = battingSlots[0] || "";
  const firstNonStriker = battingSlots[1] || battingSlots[0] || "";
  const firstBowler = bowlingSlots[0] || "";
  let striker = String(liveState.current_striker || firstStriker || "").trim();
  let nonStriker = String(liveState.current_non_striker || firstNonStriker || "").trim();
  let bowler = String(liveState.current_bowler || firstBowler || "").trim();
  let note = String(liveState.note || "Pick the next delivery.");
  if (lastBall) {
    const lastRunsBat = Number(lastBall.runs_bat || 0);
    const lastExtrasRuns = Number(lastBall.extras_runs || 0);
    const lastExtrasType = String(lastBall.extras_type || "none").toLowerCase();
    const lastWasLegal = !["wide", "no_ball", "retired_out"].includes(lastExtrasType);
    const lastPair = [String(lastBall.striker || "").trim(), String(lastBall.non_striker || "").trim()].filter(Boolean);
    if (lastPair.length >= 2) {
      striker = lastPair[0];
      nonStriker = lastPair[1];
    }
    const overComplete = lastWasLegal && legalBalls.length > 0 && legalBalls.length % 6 === 0;
    const runsForStrike = lastExtrasType === "bye" || lastExtrasType === "leg_bye"
      ? lastExtrasRuns
      : lastRunsBat;
    const rotateStrike = overComplete || runsForStrike % 2 === 1;
    if (rotateStrike && striker && nonStriker) {
      [striker, nonStriker] = [nonStriker, striker];
    }
    if (String(lastBall.wicket_type || "").toLowerCase() === "retired_out") {
      const out = String(lastBall.wicket_player || "").trim();
      const newBatter = String(lastBall.new_batter || "").trim();
      if (striker === out) striker = newBatter;
      if (nonStriker === out) nonStriker = newBatter;
      note = newBatter ? "Retired out recorded. Pick the next delivery." : "A batter retired out. Choose the next batter before logging a delivery.";
    } else if (lastBall.wicket && String(lastBall.wicket_type || "").toLowerCase() !== "run_out") {
      striker = "";
      note = "A wicket fell. Choose the new striker before logging the next ball.";
    } else if (!striker || !nonStriker) {
      note = "Choose the current batter pair for the next ball.";
    } else if (overComplete) {
      note = "Over complete. Pick the next bowler and confirm the new end.";
    } else if (lastExtrasType === "wide" || lastExtrasType === "no_ball") {
      note = "This delivery was an extra. The over does not advance on the legal-ball count.";
    } else if (rotateStrike) {
      note = "Strike rotated from the last delivery.";
    }
    bowler = overComplete ? "" : String(liveState.current_bowler || lastBall.bowler || firstBowler || "").trim();
  } else {
    note = "Start with two batters and the opening bowler.";
  }
  return {
    nextOver,
    nextBall,
    striker,
    nonStriker,
    bowler,
    legalBalls: legalBalls.length,
    lastBall,
    note,
  };
}

function applyScorebookDeliveryDefaults(innings, { force = false } = {}) {
  const next = scorebookNextDeliveryState(innings);
  const inputPairs = [
    [elements.scorebookOverNumberInput, next.nextOver],
    [elements.scorebookBallNumberInput, next.nextBall],
    [elements.scorebookStrikerInput, next.striker],
    [elements.scorebookNonStrikerInput, next.nonStriker],
    [elements.scorebookBowlerInput, next.bowler],
    [elements.scorebookRunsBatInput, "0"],
    [elements.scorebookExtrasTypeInput, "none"],
    [elements.scorebookExtrasRunsInput, "0"],
    [elements.scorebookWicketInput, "false"],
    [elements.scorebookWicketTypeInput, ""],
    [elements.scorebookWicketPlayerInput, ""],
    [elements.scorebookFielderInput, ""],
    [elements.scorebookBallCommentaryInput, ""],
  ];
  inputPairs.forEach(([input, value]) => {
    if (!input) return;
    if (force || !String(input.value || "").trim()) {
      input.value = String(value ?? "");
    }
  });
}

function renderScorebookDeliveryAssist(innings) {
  if (!elements.scorebookDeliveryAssist) {
    return;
  }
  const next = scorebookNextDeliveryState(innings);
  const lastBall = next.lastBall;
  const lastLabel = lastBall
    ? `${Number(lastBall.over_number || 0)}.${Number(lastBall.ball_number || 0)} · ${lastBall.striker || "Striker"} vs ${lastBall.bowler || "Bowler"}`
    : "No deliveries logged yet";
  const retiredOut = String(lastBall?.wicket_type || "").toLowerCase() === "retired_out";
  const lastOutcome = lastBall
    ? retiredOut
      ? `Retired out: ${lastBall.wicket_player || lastBall.striker || "Batter"}`
      : `${Number(lastBall.runs_bat || 0)} off the bat${Number(lastBall.extras_runs || 0) ? ` + ${Number(lastBall.extras_runs || 0)} extras` : ""}${lastBall.wicket ? ` · wicket${lastBall.wicket_player ? `: ${lastBall.wicket_player}` : ""}` : ""}`
    : "Open with the batting pair and the opening bowler.";
  const statusChips = [
    `<span class="status-pill neutral">Legal balls ${next.legalBalls}</span>`,
    `<span class="status-pill neutral">Next over ${next.nextOver}.${next.nextBall}</span>`,
  ];
  if (lastBall && ["wide", "no_ball"].includes(String(lastBall.extras_type || "none").toLowerCase())) {
    statusChips.push(`<span class="status-pill maybe">Extra ball</span>`);
  }
  if (lastBall?.wicket && !retiredOut) {
    statusChips.push(`<span class="status-pill no">Wicket</span>`);
  } else if (retiredOut) {
    statusChips.push(`<span class="status-pill maybe">Retired out</span>`);
  }
  elements.scorebookDeliveryAssist.innerHTML = `
    <article class="detail-card">
      <strong>Delivery assistant</strong>
      <p>${next.note}</p>
      <small>Last ball: ${lastLabel}</small>
      <small>Last outcome: ${lastOutcome}</small>
      <div class="scorebook-delivery-summary">${statusChips.join("")}</div>
    </article>
  `;
}

function formatBallCount(balls) {
  const total = Math.max(0, Number(balls) || 0);
  return `${Math.floor(total / 6)}.${total % 6}`;
}

function formatRate(value) {
  const numeric = Number(value || 0);
  return Number.isFinite(numeric) ? numeric.toFixed(2) : "0.00";
}

function advanceScorebookBallInputs() {
  applyScorebookDeliveryDefaults(currentScorebookInnings(), { force: true });
  elements.scorebookStrikerInput.focus();
}

function setQuickBallPreset(preset) {
  const currentRuns = String(elements.scorebookRunsBatInput.value || "0").trim();
  const currentExtras = String(elements.scorebookExtrasTypeInput.value || "none").trim();
  switch (preset) {
    case "0":
      elements.scorebookRunsBatInput.value = "0";
      elements.scorebookExtrasTypeInput.value = "none";
      elements.scorebookExtrasRunsInput.value = "0";
      elements.scorebookWicketInput.value = "false";
      break;
    case "1":
    case "2":
    case "4":
    case "6":
      elements.scorebookRunsBatInput.value = preset;
      elements.scorebookExtrasTypeInput.value = "none";
      elements.scorebookExtrasRunsInput.value = "0";
      elements.scorebookWicketInput.value = "false";
      break;
    case "3":
      elements.scorebookRunsBatInput.value = "3";
      elements.scorebookExtrasTypeInput.value = "none";
      elements.scorebookExtrasRunsInput.value = "0";
      elements.scorebookWicketInput.value = "false";
      break;
    case "wide":
      elements.scorebookRunsBatInput.value = "0";
      elements.scorebookExtrasTypeInput.value = "wide";
      elements.scorebookExtrasRunsInput.value = currentExtras === "wide" ? currentRuns || "1" : "1";
      elements.scorebookWicketInput.value = "false";
      break;
    case "no_ball":
      elements.scorebookRunsBatInput.value = "0";
      elements.scorebookExtrasTypeInput.value = "no_ball";
      elements.scorebookExtrasRunsInput.value = currentExtras === "no_ball" ? currentRuns || "1" : "1";
      elements.scorebookWicketInput.value = "false";
      break;
    case "bye":
      elements.scorebookRunsBatInput.value = "0";
      elements.scorebookExtrasTypeInput.value = "bye";
      elements.scorebookExtrasRunsInput.value = currentExtras === "bye" ? currentRuns || "1" : "1";
      elements.scorebookWicketInput.value = "false";
      break;
    case "leg_bye":
      elements.scorebookRunsBatInput.value = "0";
      elements.scorebookExtrasTypeInput.value = "leg_bye";
      elements.scorebookExtrasRunsInput.value = currentExtras === "leg_bye" ? currentRuns || "1" : "1";
      elements.scorebookWicketInput.value = "false";
      break;
    case "wicket":
      elements.scorebookRunsBatInput.value = "0";
      elements.scorebookExtrasTypeInput.value = "none";
      elements.scorebookExtrasRunsInput.value = "0";
      elements.scorebookWicketInput.value = "true";
      if (!elements.scorebookWicketTypeInput.value.trim()) {
        elements.scorebookWicketTypeInput.value = "bowled";
      }
      break;
    default:
      break;
  }
  elements.scorebookBallCommentaryInput.focus();
}

function swapScorebookStrike() {
  if (!elements.scorebookStrikerInput || !elements.scorebookNonStrikerInput) {
    return;
  }
  const striker = elements.scorebookStrikerInput.value;
  elements.scorebookStrikerInput.value = elements.scorebookNonStrikerInput.value;
  elements.scorebookNonStrikerInput.value = striker;
  setStatus("Strike swapped.", "success");
}

async function undoScorebookLastBall() {
  if (!state.selectedMatchId) {
    setStatus("No match selected.", "error");
    return;
  }
  const dashboard = await runAction(
    async () => {
      const response = await fetch(`/api/matches/${state.selectedMatchId}/scorebook/ball`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const text = await response.text();
      const contentType = String(response.headers.get("content-type") || "").toLowerCase();
      let data = null;
      if (text.trim() && (contentType.includes("json") || text.trim().startsWith("{"))) {
        try {
          data = JSON.parse(text);
        } catch {
          data = null;
        }
      }
      if (!response.ok) {
        const detail = data && typeof data === "object" ? (data.detail || data.message) : text.trim();
        throw new Error(detail || "Undo failed.");
      }
      return data || {};
    },
    "Last ball undone.",
    "undo scorebook last ball"
  );
  if (dashboard) {
    renderDashboard(dashboard);
  }
}

async function submitQuickScorebookAction(preset) {
  if (preset === "swap") {
    swapScorebookStrike();
    return;
  }
  if (preset === "undo") {
    await undoScorebookLastBall();
    return;
  }
  if (!matchIsOpenForLiveScoring(currentMatch())) {
    setStatus(scorebookMatchLockReason(currentMatch()), "warning");
    return;
  }
  setQuickBallPreset(preset);
  if (!String(elements.scorebookStrikerInput.value || "").trim() || !String(elements.scorebookBowlerInput.value || "").trim()) {
    setStatus("Pick striker and bowler from the XI first.", "error");
    return;
  }
  elements.scorebookBallForm.requestSubmit();
}

function ensureScorebookSlotInputs() {
  if (!elements.scorebookBatters.children.length) {
    elements.scorebookBatters.innerHTML = Array.from({ length: 11 }, (_, index) => {
      const slot = index + 1;
      return `<label>Batting spot ${slot}<select data-batter-slot="${slot}"><option value="">Select batter ${slot}</option></select></label>`;
    }).join("");
  }
  if (!elements.scorebookBowlers.children.length) {
    elements.scorebookBowlers.innerHTML = Array.from({ length: 11 }, (_, index) => {
      const slot = index + 1;
      return `<label>Bowling slot ${slot}<select data-bowler-slot="${slot}"><option value="">Select bowler ${slot}</option></select></label>`;
    }).join("");
  }
}

function scorebookSummary(innings) {
  const balls = innings?.balls || [];
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;
  let dotBalls = 0;
  let fours = 0;
  let sixes = 0;
  let wides = 0;
  let noBalls = 0;
  let byes = 0;
  let legByes = 0;
  const batterMap = {};
  const bowlerMap = {};
  balls.forEach((ball) => {
    const runsBat = Number(ball.runs_bat || 0);
    const extrasRuns = Number(ball.extras_runs || 0);
    const totalRuns = runsBat + extrasRuns;
    const extrasType = String(ball.extras_type || "none").toLowerCase();
    const retiredOut = String(ball.wicket_type || "").toLowerCase() === "retired_out";
    const striker = (ball.striker || "").trim();
    const bowler = (ball.bowler || "").trim();
    runs += totalRuns;
    extras += extrasRuns;
    if (runsBat === 4) {
      fours += 1;
    }
    if (runsBat === 6) {
      sixes += 1;
    }
    if (extrasType === "wide") {
      wides += extrasRuns;
    }
    if (extrasType === "no_ball") {
      noBalls += extrasRuns;
    }
    if (extrasType === "bye") {
      byes += extrasRuns;
    }
    if (extrasType === "leg_bye") {
      legByes += extrasRuns;
    }
    if (!["wide", "no_ball", "retired_out"].includes(extrasType)) {
      legalBalls += 1;
      if (totalRuns === 0) {
        dotBalls += 1;
      }
    }
    if (striker) {
      batterMap[striker] ||= { player_name: striker, runs: 0, balls: 0 };
      batterMap[striker].runs += runsBat;
      if (!["wide", "retired_out"].includes(extrasType)) {
        batterMap[striker].balls += 1;
      }
    }
    if (bowler && String(ball.wicket_type || "").toLowerCase() !== "retired_out") {
      bowlerMap[bowler] ||= { player_name: bowler, legal_balls: 0, wickets: 0, runs: 0 };
      bowlerMap[bowler].runs += totalRuns;
      if (!["wide", "no_ball", "retired_out"].includes(extrasType)) {
        bowlerMap[bowler].legal_balls += 1;
      }
      if (ball.wicket && !["run_out", "retired_hurt", "retired_out"].includes((ball.wicket_type || "").toLowerCase()) && (ball.wicket_player || "").trim()) {
        bowlerMap[bowler].wickets += 1;
      }
    }
    if (ball.wicket && !retiredOut && (ball.wicket_player || "").trim()) {
      wickets += 1;
    }
  });
  return {
    runs,
    wickets,
    extras,
    dotBalls,
    fours,
    sixes,
    wides,
    noBalls,
    byes,
    legByes,
    overs: formatBallCount(legalBalls),
    overs_balls: legalBalls,
    run_rate: legalBalls ? runs / (legalBalls / 6) : 0,
    required_run_rate: innings?.target_runs && Number(innings.target_runs) > 0
      ? (() => {
          const oversLimit = Number(innings?.overs_limit || 0);
          const totalBalls = oversLimit ? oversLimit * 6 : 0;
          const remainingBalls = Math.max(0, totalBalls - legalBalls);
          if (!remainingBalls) {
            return null;
          }
          const target = Number(innings.target_runs || 0);
          const requiredRuns = Math.max(0, target - runs + 1);
          return requiredRuns / (remainingBalls / 6);
        })()
      : null,
    target_runs: innings?.target_runs || null,
    balls: balls.slice(-6).map((ball) => ({
      ...ball,
      label: `${Number(ball.over_number || 0)}.${Number(ball.ball_number || 0)}`,
    })),
    batters: Object.values(batterMap)
      .map((item) => ({
        ...item,
        strike_rate: item.balls ? (item.runs / item.balls) * 100 : 0,
      }))
      .sort((left, right) => right.runs - left.runs || right.balls - left.balls || left.player_name.localeCompare(right.player_name)),
    bowlers: Object.values(bowlerMap)
      .map((item) => ({
        ...item,
        overs: formatBallCount(item.legal_balls),
        economy: item.legal_balls ? item.runs / (item.legal_balls / 6) : 0,
      }))
      .sort((left, right) => right.wickets - left.wickets || left.economy - right.economy || left.player_name.localeCompare(right.player_name)),
  };
}

function populateMatchSelects(fixtures) {
  if (!elements.activeMatchSelect) {
    return;
  }
  const options = fixtures
    .map((match) => `<option value="${match.id}">${match.date_label} vs ${match.opponent}</option>`)
    .join("");
  elements.activeMatchSelect.innerHTML = options || `<option value="">No matches for this club yet</option>`;
  elements.activeMatchSelect.value = state.selectedMatchId || "";
  elements.activeMatchSelect.disabled = !fixtures.length;
}

function populatePlayerSelects(members, allMembers = members) {
  const options = members
    .map((member) => {
      const aliasText = (member.aliases || []).length ? ` · ${(member.aliases || []).join(", ")}` : "";
      return `<option value="${member.name}">${member.name}${aliasText}</option>`;
    })
    .join("");
  elements.availabilityPlayerSelect.innerHTML = options;
  elements.performancePlayerSelect.innerHTML = options;
  const playerProfileMembers = members.length ? members : allMembers;
  elements.playerProfileSelect.innerHTML = playerProfileMembers
    .map((member) => {
      const label = member.full_name ? `${member.name} (${member.full_name})` : member.name;
      return `<option value="${member.name}">${label}</option>`;
    })
    .join("");
  elements.playerProfileSelect.value = state.selectedPlayerName || playerProfileMembers[0]?.name || members[0]?.name || "";
  const currentName = currentSignedInMemberName();
  const availabilityChoice = state.canManageOtherAvailability
    ? (
        (state.selectedAvailabilityPlayerName && members.some((member) => member.name === state.selectedAvailabilityPlayerName)
          ? state.selectedAvailabilityPlayerName
          : state.selectedPlayerName && members.some((member) => member.name === state.selectedPlayerName)
            ? state.selectedPlayerName
            : members[0]?.name || "")
      )
    : currentName || state.selectedPlayerName || members[0]?.name || "";
  elements.availabilityPlayerSelect.hidden = !state.canManageOtherAvailability;
  elements.availabilityPlayerSelect.disabled = !state.canManageOtherAvailability;
  elements.availabilityPlayerSelect.value = availabilityChoice;
  state.selectedAvailabilityPlayerName = availabilityChoice || state.selectedAvailabilityPlayerName || null;
  elements.performancePlayerSelect.value = availabilityChoice || members[0]?.name || "";
}

function uniqueNonEmptyStrings(values) {
  return Array.from(new Set((values || []).map((value) => String(value || "").trim()).filter(Boolean)));
}

function fillSelectOptions(select, values, placeholder, selectedValue = "") {
  if (!select) return;
  const uniqueValues = uniqueNonEmptyStrings(values);
  const options = [`<option value="">${placeholder}</option>`]
    .concat(uniqueValues.map((value) => `<option value="${value}">${value}</option>`))
    .join("");
  select.innerHTML = options;
  const desired = String(selectedValue || "").trim();
  select.value = uniqueValues.includes(desired) ? desired : "";
}

function populateScorebookPlayerSelects(match, innings) {
  const clubMembers = Array.isArray(state.dashboard?.members) ? state.dashboard.members : [];
  const selectedXi = selectedPlayingXiNames(match)
    .map((name) => String(name || "").trim())
    .filter(Boolean);
  const inningBatters = Array.isArray(innings?.batters) ? innings.batters.map((item) => item?.player_name || "") : [];
  const inningBowlers = Array.isArray(innings?.bowlers) ? innings.bowlers.map((item) => item?.player_name || "") : [];
  const clubNames = clubMembers.map((member) => member?.name || "");
  const battingPool = uniqueNonEmptyStrings([
    ...(selectedXi.length ? selectedXi : []),
    ...inningBatters,
    ...clubNames,
    state.selectedPlayerName || "",
  ]);
  const bowlingPool = uniqueNonEmptyStrings([
    ...(selectedXi.length ? selectedXi : []),
    ...inningBowlers,
    ...clubNames,
    state.selectedPlayerName || "",
  ]);
  const wicketPool = uniqueNonEmptyStrings([
    ...(selectedXi.length ? selectedXi : []),
    ...inningBatters,
    ...clubNames,
  ]);
  const fielderPool = uniqueNonEmptyStrings([
    ...(selectedXi.length ? selectedXi : []),
    ...clubNames,
  ]);
  fillSelectOptions(elements.scorebookStrikerInput, battingPool, "Select striker", elements.scorebookStrikerInput.value || innings?.state?.current_striker || "");
  fillSelectOptions(elements.scorebookNonStrikerInput, battingPool, "Select non-striker", elements.scorebookNonStrikerInput.value || innings?.state?.current_non_striker || "");
  fillSelectOptions(elements.scorebookBowlerInput, bowlingPool, "Select bowler", elements.scorebookBowlerInput.value || innings?.state?.current_bowler || "");
  fillSelectOptions(elements.scorebookWicketPlayerInput, wicketPool, "Out batter", elements.scorebookWicketPlayerInput.value || "");
  fillSelectOptions(elements.scorebookFielderInput, fielderPool, "Fielder for catches", elements.scorebookFielderInput.value || "");
  const strikerValue = elements.scorebookStrikerInput.value || innings?.state?.current_striker || "";
  const nonStrikerValue = elements.scorebookNonStrikerInput.value || innings?.state?.current_non_striker || "";
  const bowlerValue = elements.scorebookBowlerInput.value || innings?.state?.current_bowler || "";
  if (strikerValue) elements.scorebookStrikerInput.value = strikerValue;
  if (nonStrikerValue) elements.scorebookNonStrikerInput.value = nonStrikerValue;
  if (bowlerValue) elements.scorebookBowlerInput.value = bowlerValue;

  const batterSlots = Array.from(elements.scorebookBatters.querySelectorAll("[data-batter-slot]"));
  const bowlerSlots = Array.from(elements.scorebookBowlers.querySelectorAll("[data-bowler-slot]"));
  const batterSlotsByNumber = Object.fromEntries((innings?.batters || []).map((item) => [Number(item.slot_number), item.player_name || ""]));
  const bowlerSlotsByNumber = Object.fromEntries((innings?.bowlers || []).map((item) => [Number(item.slot_number), item.player_name || ""]));
  batterSlots.forEach((select) => {
    const slotNumber = Number(select.dataset.batterSlot);
    const selectedPlayer = batterSlotsByNumber[slotNumber] || selectedXi[slotNumber - 1] || "";
    fillSelectOptions(select, battingPool, select.options?.[0]?.textContent || "Select batter", selectedPlayer);
  });
  bowlerSlots.forEach((select) => {
    const slotNumber = Number(select.dataset.bowlerSlot);
    const selectedPlayer = bowlerSlotsByNumber[slotNumber] || selectedXi[slotNumber - 1] || "";
    fillSelectOptions(select, bowlingPool, select.options?.[0]?.textContent || "Select bowler", selectedPlayer);
  });
}

function populateTeamSelect(teams) {
  const options = teams
    .map((team) => `<option value="${team.name}">${team.display_name || team.name}</option>`)
    .join("");
  elements.memberTeamSelect.innerHTML = options;
  elements.editPlayerTeamName.innerHTML = options;
  elements.teamProfileSelect.innerHTML = teams
    .map((team) => `<option value="${team.name}">${team.display_name || team.name}</option>`)
    .join("");
  elements.teamProfileSelect.value = state.selectedTeamName;
  if (elements.performanceTeamProfileSelect) {
    elements.performanceTeamProfileSelect.innerHTML = options;
    elements.performanceTeamProfileSelect.value = state.selectedTeamName;
  }
  if (elements.performanceInviteTeam) {
    elements.performanceInviteTeam.innerHTML = options;
    elements.performanceInviteTeam.value = elements.teamProfileSelect.value || teams[0]?.name || "";
  }
}

function syncPlayerEditForm(player) {
  if (!player || !elements.playerEditForm) {
    return;
  }
  elements.editPlayerName.value = player.name || "";
  elements.editPlayerFullName.value = player.full_name || "";
  if (elements.editPlayerGender) {
    elements.editPlayerGender.value = player.gender || "";
  }
  elements.editPlayerAliases.value = (player.aliases || []).join(", ");
  elements.editPlayerTeamName.value = player.team_name || "Club";
  elements.editPlayerTeamMemberships.value = (player.team_memberships || [])
    .map((membership) => (typeof membership === "string" ? membership : membership.display_name || membership.team_name || ""))
    .filter(Boolean)
    .join(", ");
  elements.editPlayerAge.value = player.age || "";
  const roleSelect = elements.editPlayerRole;
  if (roleSelect) {
    const canonicalRoles = [
      { value: "player", label: "Player" },
      { value: "captain", label: "Captain" },
      { value: "club_admin", label: "Club Admin" },
    ];
    const currentRole = String(player.role || "").trim();
    const options = [...canonicalRoles];
    if (currentRole && !canonicalRoles.some((item) => item.value === currentRole)) {
      options.unshift({ value: currentRole, label: currentRole });
    }
    roleSelect.innerHTML = options
      .map((item) => `<option value="${item.value}">${item.label}</option>`)
      .join("");
    roleSelect.value = currentRole || "";
  }
  elements.editPlayerBattingStyle.value = player.batting_style || "";
  elements.editPlayerBowlingStyle.value = player.bowling_style || "";
  elements.editPlayerJerseyNumber.value = player.jersey_number || "";
  elements.editPlayerPhone.value = player.phone || "";
  elements.editPlayerEmail.value = player.email || "";
  elements.editPlayerPictureUrl.value = player.picture_url || "";
  elements.editPlayerNotes.value = player.notes || "";
}

function playerMembershipSummary(player) {
  const teamNames = [...new Set(
    (player.team_memberships || [])
      .filter((membership) => typeof membership !== "object" || (membership.team_type || "") !== "club")
      .map((membership) => (typeof membership === "string" ? membership : membership.team_name || membership.display_name || ""))
      .filter(Boolean)
  )];
  const clubMemberships = [];
  const seenClubs = new Set();
  for (const membership of player.club_memberships || []) {
    if (!membership || !membership.club_name) {
      continue;
    }
    const clubName = String(membership.club_name || "").trim();
    const clubId = String(membership.club_id || "").trim();
    const key = clubId ? `id:${clubId.toLowerCase()}` : `name:${clubName.toLowerCase()}`;
    if (seenClubs.has(key)) {
      continue;
    }
    seenClubs.add(key);
    clubMemberships.push({
      club_name: clubName,
      club_id: clubId,
      teams: [...new Set((membership.teams || []).filter(Boolean))],
    });
  }
  return { teamNames, clubMemberships };
}

function clubRankForPlayer(clubRanking, playerName, key) {
  const list = clubRanking?.[key] || [];
  return list.find((item) => playerNameMatches(item.player_name, playerName)) || null;
}

function populateArchiveSelect(uploads) {
  const options = uploads.length
    ? uploads
        .map((upload) => `<option value="${upload.id}">${upload.file_name} · ${upload.status}</option>`)
        .join("")
    : `<option value="">No uploaded scorecards yet</option>`;
  elements.archiveSelect.innerHTML = options;
  elements.archiveImportSelect.innerHTML = options;
}

function archivePlayers(upload) {
  return (upload.suggested_performances || []).map((entry) => entry.player_name).filter(Boolean);
}

function archiveDateLabel(upload) {
  return upload.archive_date || (upload.photo_taken_at || "").slice(0, 10) || "";
}

function fixtureSeasonYear(match) {
  const raw = String(match?.season_year || match?.season || match?.date || "").trim();
  const year = raw.match(/^20\d{2}/)?.[0] || "";
  return year;
}

function archiveSeasonYear(upload) {
  const raw = String(upload?.archive_year || upload?.season || upload?.archive_date || upload?.scorecard_date || upload?.created_at || "").trim();
  const year = raw.match(/^20\d{2}/)?.[0] || "";
  return year;
}

function archiveVariantLabel(upload) {
  const count = Number(upload.family_hidden_count || 0);
  if (!count) {
    return "";
  }
  return `${count} sibling file variant${count === 1 ? "" : "s"} folded into this scorecard family`;
}

function archiveReviewStatus(item) {
  const status = String(item?.status || "").trim().toLowerCase();
  if (status.includes("approved") || status.includes("applied")) {
    return "Approved";
  }
  if (status.includes("pending")) {
    return "Pending review";
  }
  if (status.includes("review")) {
    return "Pending review";
  }
  return item?.status || "Pending review";
}

function archiveFiltersActive() {
  return Boolean(
    elements.archiveSearchInput.value.trim() || elements.archiveDateInput.value || elements.archiveYearSelect.value
  );
}

function filteredArchiveUploads(uploads) {
  const query = elements.archiveSearchInput.value.trim().toLowerCase();
  const selectedDate = elements.archiveDateInput.value;
  const selectedYear = elements.archiveYearSelect.value;
  return uploads.filter((upload) => {
    const archiveDate = archiveDateLabel(upload);
    const archiveYear = archiveSeasonYear(upload) || (archiveDate ? archiveDate.slice(0, 4) : "");
    if (selectedDate && archiveDate !== selectedDate) {
      return false;
    }
    if (selectedYear && archiveYear !== selectedYear) {
      return false;
    }
    if (!query) {
      return true;
    }
    const linkedMatch = state.dashboard.fixtures.find((match) => match.id === upload.match_id);
    const haystack = [
      upload.file_name,
      upload.season,
      upload.status,
      upload.extracted_summary,
      upload.raw_extracted_text,
      upload.archive_date,
      upload.scorecard_date,
      upload.archive_date_source,
      ...(upload.family_hidden_files || []),
      linkedMatch?.date_label,
      linkedMatch?.opponent,
      ...archivePlayers(upload),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
}

function populateArchiveYearSelect(uploads) {
  const years = [...new Set(uploads.map((upload) => archiveSeasonYear(upload)).filter(Boolean))].sort().reverse();
  const options = ['<option value="">All years</option>']
    .concat(years.map((year) => `<option value="${year}">${year}</option>`))
    .join("");
  const previous = elements.archiveYearSelect.value;
  elements.archiveYearSelect.innerHTML = options;
  if (years.includes(previous)) {
    elements.archiveYearSelect.value = previous;
  }
}

function renderArchiveSearchSummary(filteredCount, totalCount) {
  if (!archiveFiltersActive()) {
    elements.archiveSearchSummary.textContent = `Archive search is ready. You can retrieve old scorecards by player, exact date, or year across ${totalCount} files.`;
    return;
  }
  elements.archiveSearchSummary.textContent = `Showing ${filteredCount} of ${totalCount} archived scorecards for the current filters.`;
}

function addMessage(role, text, meta = {}) {
  const normalizedText = normalizeChatMessageText(text);
  const div = document.createElement("div");
  div.className = `message ${role}`;
  if (role === "assistant" && meta.sourceLabel) {
    const badge = document.createElement("div");
    badge.className = `chat-source-badge ${meta.sourceProvider || "heuristic"}`;
    badge.textContent = meta.sourceLabel;
    div.appendChild(badge);
  }
  const content = document.createElement("div");
  content.className = "message-content";
  content.textContent = normalizedText;
  div.appendChild(content);
  elements.chatMessages.appendChild(div);
  elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
  state.chatHistory.push({ role, text: normalizedText, sourceLabel: meta.sourceLabel || null, sourceProvider: meta.sourceProvider || null });
  state.chatHistory = state.chatHistory.slice(-12);
  window.sessionStorage.setItem("cricketClubAppChatHistory", JSON.stringify(state.chatHistory));
}

function normalizeChatMessageText(value) {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeChatMessageText(item)).filter(Boolean).join("\n");
  }
  if (typeof value === "object") {
    const preferredKeys = ["answer", "text", "message", "content", "response", "summary"];
    for (const key of preferredKeys) {
      if (typeof value[key] === "string" && value[key].trim()) {
        return value[key];
      }
    }
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function matchIsOpenForLiveScoring(match) {
  const status = String(match?.status || "").trim().toLowerCase();
  const rawDate = String(match?.date || "").trim();
  if (!rawDate) {
    return false;
  }
  const today = new Date();
  const localToday = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const matchDate = rawDate.slice(0, 10);
  if (matchDate < localToday) {
    return false;
  }
  if (status === "completed") {
    return false;
  }
  return matchDate === localToday || status === "live" || status === "in progress";
}

function scorebookMatchLockReason(match) {
  if (matchIsOpenForLiveScoring(match)) {
    return "";
  }
  const dateLabel = match?.date_label || match?.date || "this fixture";
  const status = String(match?.status || "").trim().toLowerCase();
  const rawDate = String(match?.date || "").trim();
  const today = new Date();
  const localToday = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const matchDate = rawDate.slice(0, 10);
  if (matchDate && matchDate < localToday) {
    return `Past fixtures such as ${dateLabel} are read only. Use Archives or upload a scorecard instead.`;
  }
  if (status === "completed") {
    return `This fixture is completed. Use Archives or upload a scorecard instead.`;
  }
  return `Live scoring opens on ${dateLabel}.`;
}

function setScorebookEditable(enabled, reason = "", match = null) {
  if (!elements.scorebookBallForm) {
    return;
  }
  elements.scorebookBallForm
    .querySelectorAll("input, select, textarea, button")
    .forEach((node) => {
      if ("disabled" in node) {
        node.disabled = !enabled;
      }
    });
  elements.scorebookBallForm.classList.toggle("is-locked", !enabled);
  if (!enabled && elements.scorebookDeliveryAssist) {
    // Dec 28 2026 (Amit): no ball-by-ball editor for a match whose scorecard was uploaded
    const editLink = match && canEditMatchScorecard(match) && !match.uploaded_scorecard_url
      ? `<a class="secondary-button" href="/score?match=${encodeURIComponent(match.id)}&edit=1">Open live-style ball-by-ball editor</a>`
      : "";
    elements.scorebookDeliveryAssist.innerHTML = `
      <article class="detail-card locked-card">
        <strong>Scoring locked</strong>
        <p>${escapeHtml(reason || "Live scoring is only available on match day.")}</p>
        <small>${editLink ? "Correct saved deliveries in the authorized editor." : match?.uploaded_scorecard_url ? "This match's scorecard was uploaded - it is corrected on its scorecard page, not ball by ball." : "Ball-by-ball logging opens on the match date."}</small>
        ${editLink}${!editLink && match?.uploaded_scorecard_url ? (canEditMatchScorecard(match) && match.uploaded_scorecard_edit_url ? `<a class="secondary-button" href="${escapeHtml(match.uploaded_scorecard_edit_url)}">✏️ Edit scorecard</a>` : `<a class="secondary-button" href="${escapeHtml(match.uploaded_scorecard_url)}">View scorecard</a>`) : ""}
      </article>
    `;
  }
}

function restoreChatHistory() {
  elements.chatMessages.innerHTML = "";
  if (!state.chatHistory.length) {
    const div = document.createElement("div");
    div.className = "message assistant";
    div.textContent = "Chat only. Ask about the club, a player, or a cricket stat.";
    elements.chatMessages.appendChild(div);
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
    return;
  }
  for (const entry of state.chatHistory) {
    const div = document.createElement("div");
    div.className = `message ${entry.role}`;
    if (entry.role === "assistant" && entry.sourceLabel) {
      const badge = document.createElement("div");
      badge.className = `chat-source-badge ${entry.sourceProvider || "heuristic"}`;
      badge.textContent = entry.sourceLabel;
      div.appendChild(badge);
    }
    const content = document.createElement("div");
    content.className = "message-content";
    content.textContent = normalizeChatMessageText(entry.text);
    div.appendChild(content);
    elements.chatMessages.appendChild(div);
  }
  elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}

function resetChatConversation() {
  state.chatHistory = [];
  state.chatSessionId = window.crypto?.randomUUID ? window.crypto.randomUUID() : `chat-${Date.now()}`;
  window.sessionStorage.removeItem("cricketClubAppChatHistory");
  window.sessionStorage.setItem("cricketClubAppChatSessionId", state.chatSessionId);
  restoreChatHistory();
}

function statusBadge(status) {
  const clean = String(status || "no response").toLowerCase();
  const cls = clean === "available" ? "yes" : clean === "maybe" ? "maybe" : clean === "unavailable" ? "no" : "neutral";
  const label = clean === "no response" ? "No response" : clean;
  return `<span class="status-pill ${cls}">${label}</span>`;
}

function renderSummary(summary, archiveCount = summary.archive_file_count ?? summary.archive_count ?? 0) {
  const members = Array.isArray(state.dashboard?.members) ? state.dashboard.members.length : (summary.member_count || 0);
  const upcomingMatch = state.dashboard?.upcoming_match || {};
  const availabilityCount = Array.isArray(upcomingMatch.availability) ? upcomingMatch.availability.length : 0;
  elements.summaryGrid.innerHTML = `
    <article class="summary-card"><span>Club Summary</span><strong>Overview</strong><p>Total Matches Played: ${summary.matches_played || 0} · Won: ${summary.matches_won || 0} · Lost: ${summary.matches_lost || 0} · NR: ${summary.matches_nr || 0}<br />Uploaded Scorecards: ${archiveCount}</p></article>
    <article class="summary-card"><span>Players Availability</span><strong>${availabilityCount}/${members}</strong><p>Ready for the next match</p></article>
    <article class="summary-card"><span>Fixtures</span><strong>${summary.fixture_count}</strong></article>
    <article class="summary-card"><span>Members</span><strong>${summary.member_count}</strong></article>
    <article class="summary-card"><span>Completed</span><strong>${summary.completed_matches}</strong></article>
    <article class="summary-card"><span>Live Matches</span><strong>${summary.live_matches}</strong></article>
    <article class="summary-card"><span>Captains Needed</span><strong>${summary.matches_without_captain}</strong></article>
    <article class="summary-card"><span>Archive Uploads</span><strong>${summary.archive_count}</strong></article>
    <article class="summary-card"><span>Duplicates</span><strong>${summary.duplicate_count || 0}</strong></article>
    <article class="summary-card"><span>Batting Leader</span><strong>${summary.batting_leader || "TBD"}</strong><p>${summary.batting_leader_runs || 0} runs</p></article>
    <article class="summary-card"><span>Wicket Leader</span><strong>${summary.wicket_leader || "TBD"}</strong><p>${summary.wicket_leader_count || 0} wickets</p></article>
    <article class="summary-card"><span>Fielding Leader</span><strong>${summary.fielding_leader || "TBD"}</strong><p>${summary.fielding_leader_count || 0} catches</p></article>
  `;
}

function populatePrimaryClubSelect(clubsOrDashboard) {
  const dashboard = Array.isArray(clubsOrDashboard) ? { clubs: clubsOrDashboard } : (clubsOrDashboard || {});
  const clubs = Array.isArray(dashboard.visible_clubs)
    ? dashboard.visible_clubs
    : Array.isArray(dashboard.clubs)
      ? dashboard.clubs
      : [];
  const currentClubId = String(
    state.selectedFocusClubId ||
    dashboard.focus_club?.id ||
    dashboard.viewer_profile?.primary_club_id ||
    dashboard.club?.id ||
    state.viewerAuth?.user?.current_club_id ||
    state.viewerAuth?.user?.primary_club_id ||
    ""
  ).trim();
  const selectedClub =
    clubs.find((club) => String(club.id || "").trim() === currentClubId) ||
    dashboard.focus_club ||
    dashboard.club ||
    clubs[0] ||
    null;
  const visibleClubs = clubs.length ? clubs : (selectedClub ? [selectedClub] : []);
  elements.primaryClubSelect.innerHTML = visibleClubs
    .map((club) => `<option value="${club.id}">${club.name}</option>`)
    .join("");
  elements.primaryClubSelect.value = selectedClub?.id || "";
  elements.primaryClubSelect.disabled = visibleClubs.length <= 1;
}

function renderLandingClubStats(stats) {
  elements.landingClubStats.innerHTML = `
    <article class="summary-card"><span>Members</span><strong>${stats.member_count || 0}</strong></article>
    <article class="summary-card"><span>Teams</span><strong>${stats.team_count || 0}</strong></article>
    <article class="summary-card"><span>Fixtures</span><strong>${stats.fixture_count || 0}</strong></article>
    <article class="summary-card"><span>Archives</span><strong>${stats.archive_count || 0}</strong></article>
    <article class="summary-card"><span>Top Batter</span><strong>${stats.top_batter ? playerNameLink(stats.top_batter) : "TBD"}</strong><p>${stats.top_batter_runs || 0} runs</p></article>
  `;
}

// A fixture "has a score" when either side's runs or a real result was recorded.
function fixtureHasScore(fixture) {
  const card = fixture?.scorecard || {};
  const result = String(card.result || fixture?.result || "").trim().toLowerCase();
  return Boolean(
    String(card.heartlake_runs || fixture?.heartlake_score || "").trim() ||
      String(card.opponent_runs || fixture?.opponent_score || "").trim() ||
      (result && result !== "tbd")
  );
}

// Matchday tile: if there is no upcoming fixture, show the last match that has a score.
function renderLastMatchHero(dashboard) {
  const fixtures = Array.isArray(dashboard?.fixtures) ? dashboard.fixtures : [];
  const played = fixtures
    .filter((fixture) => (isPastFixture(fixture) || String(fixture.status || "").toLowerCase() === "completed") && fixtureHasScore(fixture))
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const last = played[0];
  const kicker = document.querySelector(".dashboard-match-panel .panel-head .section-kicker");
  const title = document.querySelector(".dashboard-match-panel .panel-head h2");
  if (kicker) kicker.textContent = "Last Match";
  if (title) title.textContent = "Latest result";
  if (!last) {
    elements.dashboardMatchHero.innerHTML = `<p class="empty-state">No upcoming fixtures and no scored matches yet. Add fixtures in Fixtures or upload a scorecard in Archives.</p>`;
    return true;
  }
  const card = last.scorecard || {};
  const clubName = focusClubName();
  const side = (runs, wickets, overs) => {
    const r = String(runs || "").trim();
    if (!r) return "--";
    const w = String(wickets || "").trim();
    return `${r}${w && w !== "10" ? `/${w}` : ""}${String(overs || "").trim() ? ` <small>(${overs} ov)</small>` : ""}`;
  };
  const result = String(card.result || last.result || "").trim();
  elements.dashboardMatchHero.innerHTML = `
    <article class="dashboard-match-card clickable-card" data-match-open="${last.id}">
      <div class="dashboard-match-copy">
        <div class="dashboard-match-kicker">
          <span class="section-kicker">Last Match</span>
          <span class="fixture-badge">${last.status || "Played"}</span>
        </div>
        <h3>${last.date_label || last.date || "Date TBD"} vs ${last.opponent || "Opponent"}</h3>
        <p>${last.details?.venue || "Venue TBD"}</p>
        <div class="dashboard-last-scores">
          <div><span>${clubName}</span><strong>${side(card.heartlake_runs || last.heartlake_score, card.heartlake_wickets, card.heartlake_overs)}</strong></div>
          <div><span>${last.opponent || "Opponent"}</span><strong>${side(card.opponent_runs || last.opponent_score, card.opponent_wickets, card.opponent_overs)}</strong></div>
        </div>
        <p class="dashboard-last-result">${result && result.toLowerCase() !== "tbd" ? result : "Result not recorded"}</p>
        <div class="hero-actions">
          <a class="secondary-button" href="/live/${encodeURIComponent(last.id)}">Open scorecard</a>
          <a class="secondary-button" href="/dashboard/widgets/schedule">Add next fixture</a>
        </div>
      </div>
    </article>
  `;
  return true;
}

// The next match that is still to be played: today or later, not completed (dated ones first, by date).
function nextScheduledFixture(fixtures) {
  return (Array.isArray(fixtures) ? fixtures : [])
    .filter((fixture) => isUpcomingFixture(fixture))
    .sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")))[0] || null;
}

function isUpcomingFixture(fixture) {
  if (!fixture) return false;
  const status = String(fixture.status || "").toLowerCase();
  return !isPastFixture(fixture) && status !== "completed" && /^\d{4}-\d{2}-\d{2}/.test(String(fixture.date || ""));
}

function renderDashboardMatchHero(match, dashboard) {
  if (!elements.dashboardMatchHero) {
    return;
  }
  // "Next Match" only ever shows a match still to be played (Amit, Oct 26: it showed an old, past game).
  // No upcoming fixture: say so, with a button to add one - no past match here.
  const kicker = document.querySelector(".dashboard-match-panel .panel-head .section-kicker");
  const title = document.querySelector(".dashboard-match-panel .panel-head h2");
  if (kicker) kicker.textContent = "Next Match";
  if (title) title.textContent = "Matchday at a glance";
  const isLive = ["live", "in progress", "scorecard in progress"].includes(String(match?.status || "").toLowerCase());
  if (!match || (!isLive && !isUpcomingFixture(match))) {
    match = nextScheduledFixture(dashboard?.fixtures);
  }
  if (!match) {
    elements.dashboardMatchHero.innerHTML = `
      <div class="empty-state">
        <p>No upcoming match scheduled.</p>
        <div class="hero-actions"><a class="secondary-button" href="/dashboard/widgets/schedule">Add a fixture</a></div>
      </div>`;
    return;
  }
  if (!match) {
    elements.dashboardMatchHero.innerHTML = `<p class="empty-state">No match selected yet.</p>`;
    return;
  }
  const clubName = focusClubName();
  const scorecard = match.scorecard || {};
  const availabilityCount = Array.isArray(match.availability) ? match.availability.length : 0;
  const topLine = scorecard.result || (match.status === "Live" ? "Match in progress" : "Match scheduled");
  elements.dashboardMatchHero.innerHTML = `
    <article class="dashboard-match-card clickable-card" data-match-open="${match.id}">
      <div class="dashboard-match-copy">
        <div class="dashboard-match-kicker">
          <span class="section-kicker">Next Match</span>
          <span class="fixture-badge">${match.status || "Scheduled"}</span>
        </div>
        <h3>${match.date_label || "Date TBD"} vs ${match.opponent || "Opponent TBD"}</h3>
        <p>${match.details?.venue || "Venue TBD"} · ${match.details?.scheduled_time || "Time TBD"}</p>
        <div class="dashboard-match-metrics">
          <span><strong>${dashboard?.summary?.fixture_count ?? dashboard?.fixtures?.length ?? 0}</strong><small>Fixtures</small></span>
          <span><strong>${dashboard?.summary?.member_count ?? dashboard?.members?.length ?? 0}</strong><small>Members</small></span>
          <span><strong>${availabilityCount}</strong><small>Available</small></span>
        </div>
        <div class="hero-actions">
          <a class="secondary-button" href="/dashboard/widgets/schedule?match_id=${encodeURIComponent(match.id)}#selectedAvailabilityTitle">Update availability</a>
          <a class="secondary-button" href="/dashboard/widgets/schedule?match_id=${encodeURIComponent(match.id)}#selectedPlayingXiTitle">Playing XI</a>
        </div>
      </div>
      <div class="dashboard-match-score">
        <p>${clubName}</p>
        <strong>${scorecard.heartlake_runs || "--"}/${scorecard.heartlake_wickets || "--"}</strong>
        <span>${scorecard.heartlake_overs || "--"} overs</span>
        <small>${topLine}</small>
      </div>
    </article>
  `;
}

function openMatchScorecard(matchId) {
  const cleanMatchId = String(matchId || "").trim();
  if (!cleanMatchId) {
    return;
  }
  state.selectedMatchId = cleanMatchId;
  window.location.assign(`/dashboard/widgets/match-center?match_id=${encodeURIComponent(cleanMatchId)}#selectedAvailabilityTitle`);
}

function openMatchAvailability(matchId) {
  const cleanMatchId = String(matchId || "").trim();
  if (!cleanMatchId) {
    return;
  }
  state.selectedMatchId = cleanMatchId;
  window.location.assign(`/dashboard/widgets/schedule?match_id=${encodeURIComponent(cleanMatchId)}#selectedAvailabilityTitle`);
}

function renderDashboardLivePreview(match) {
  if (!elements.dashboardLivePreview) {
    return;
  }
  if (!match) {
    elements.dashboardLivePreview.innerHTML = `<p class="empty-state">Live scoring will appear here once a match is selected.</p>`;
    return;
  }
  const scorecard = match.scorecard || {};
  const liveOpen = matchIsOpenForLiveScoring(match);
  const summary = [
    `${scorecard.heartlake_runs || 0}/${scorecard.heartlake_wickets || 0}`,
    `${scorecard.heartlake_overs || 0} overs`,
    scorecard.result || "TBD",
  ];
  const recentBalls = (Array.isArray(match.commentary) ? match.commentary : [])
    .slice(-6)
    .reverse()
    .map((ball, index) => {
      const runs = ball?.runs_bat ?? ball?.runs ?? ball?.bat_runs ?? 0;
      const wicket = Boolean(ball?.wicket || ball?.is_wicket || ball?.dismissal || ball?.dismissed);
      const extras = String(ball?.extras_type || ball?.extras || "").trim().toUpperCase();
      const label = wicket ? "W" : extras.includes("WIDE") ? "WD" : extras.includes("NO BALL") ? "NB" : String(runs);
      const cls = label === "W" ? "ball-chip-red" : label === "WD" ? "ball-chip-yellow" : label === "NB" ? "ball-chip-purple" : Number(label) >= 4 ? "ball-chip-blue" : "ball-chip-neutral";
      const commentary = String(ball?.commentary || ball?.text || ball?.summary || "").trim();
      return `<div class="recent-ball-chip ${cls}" title="${escapeHtml(commentary || `Ball ${index + 1}`)}">${escapeHtml(label)}</div>`;
    })
    .join("");
  const battingRows = (Array.isArray(match.performances) ? match.performances : [])
    .slice(0, 2)
    .map((item) => `
      <article class="scoreboard-batter-card">
        <div>
          <p class="scoreboard-batter-name">${escapeHtml(item.player_name || "Player")}</p>
          <p class="scoreboard-batter-detail">${escapeHtml(`${item.runs || 0} runs · ${item.balls || 0} balls`)}</p>
        </div>
        <div class="scoreboard-batter-rate">
          <span>SR</span>
          <strong>${escapeHtml(formatRate(item.strike_rate || 0))}</strong>
        </div>
      </article>
    `)
    .join("");
  const currentBowler = (Array.isArray(match.commentary) ? match.commentary : [])
    .slice()
    .reverse()
    .find((ball) => String(ball?.bowler || "").trim())?.bowler || "Bowler TBD";
  const currentBowlerFigures = (Array.isArray(match.commentary) ? match.commentary : []).length
    ? `${(match.scorecard?.overs_bowled || match.scorecard?.opponent_overs || "0.0") || "0.0"} - ${scorecard.opponent_runs || 0} - ${scorecard.opponent_wickets || 0}`
    : "3.2 - 24 - 2";
  if (elements.dashboardRecentBalls) {
    elements.dashboardRecentBalls.innerHTML = recentBalls || `<span class="recent-ball-empty">No recent balls yet.</span>`;
  }
  if (!liveOpen) {
    if (elements.dashboardLivePreview?.closest(".dashboard-live-panel")) {
      elements.dashboardLivePreview.closest(".dashboard-live-panel").classList.add("is-locked");
    }
    elements.dashboardLivePreview.innerHTML = `
      <div class="live-scoring-locked">
        Live scoring opens on match day. The selected fixture is scheduled for ${escapeHtml(match.date_label || "a future date")}.
      </div>
    `;
    if (elements.dashboardRecentBalls) {
      elements.dashboardRecentBalls.innerHTML = `<span class="recent-ball-empty">Recent balls will appear once the match goes live.</span>`;
    }
    return;
  }
  elements.dashboardLivePreview.closest(".dashboard-live-panel")?.classList.remove("is-locked");
  elements.dashboardLivePreview.innerHTML = `
    <article class="scoreboard-hero dashboard-scoreboard-hero">
      <div class="scoreboard-hero-copy">
        <p class="section-kicker">Live Scoring</p>
        <h3>${focusClubName()} vs ${match.opponent || "Opponent TBD"}</h3>
        <div class="scoreboard-scoreline">
          <strong>${summary[0]}</strong>
          <span>${summary[1]}</span>
        </div>
        <div class="scoreboard-context">
          <span class="status-pill status-${String(match.status || "scheduled").toLowerCase().replace(/\s+/g, "-")}">${match.status || "Scheduled"}</span>
          <span>${summary[2]}</span>
          <span>${match.details?.venue || "Venue TBD"}</span>
        </div>
        ${battingRows ? `<div class="scoreboard-batter-list">${battingRows}</div>` : ""}
        <div class="scoreboard-bowler-card">
          <div>
            <p class="scoreboard-batter-name">Current Bowler</p>
            <p class="scoreboard-batter-detail">${escapeHtml(currentBowler)}</p>
          </div>
          <div class="scoreboard-batter-rate">
            <span>Figures</span>
            <strong>${escapeHtml(currentBowlerFigures)}</strong>
          </div>
        </div>
      </div>
      <div class="scoreboard-metrics">
        <article class="mini-stat"><span>Opp. Score</span><strong>${scorecard.opponent_runs || "--"}/${scorecard.opponent_wickets || "--"}</strong><small>${scorecard.opponent_overs || "--"} overs</small></article>
        <article class="mini-stat"><span>Availability</span><strong>${Array.isArray(match.availability) ? match.availability.length : 0}</strong><small>Confirmed players</small></article>
        <article class="mini-stat"><span>Current Rate</span><strong>${formatRate(scorecard.run_rate || 0)}</strong><small>Club scoring rate</small></article>
        <article class="mini-stat"><span>Summary</span><strong>${scorecard.live_summary ? "Live" : "TBD"}</strong><small>${scorecard.live_summary || "No live summary yet."}</small></article>
      </div>
    </article>
    <div class="recent-ball-trail">${recentBalls || `<span class="recent-ball-empty">No recent balls yet.</span>`}</div>
  `;
}

function renderLandingRecentScorecards(items) {
  if (!elements.landingRecentScorecards) {
    return;
  }
  const scorecards = (items || []).slice(0, 4);
  elements.landingRecentScorecards.innerHTML = renderLimitedCollection(scorecards, {
    key: "landing-recent-scorecards",
    emptyMessage: `<p class="empty-state">No recent scorecards have been uploaded for this club yet.</p>`,
    renderItem: (item) => {
      const status = archiveReviewStatus(item);
      const archiveDate = archiveDateLabel(item) || item.created_at || "Date TBD";
      return `
        <article class="detail-card clickable-card" data-archive="${item.id}">
          <strong>${item.file_name}</strong>
          <p>${archiveDate}</p>
          <small>${item.season || ARCHIVE_SEASON_LABEL} · ${status}</small>
        </article>
      `;
    },
  });
}

function renderLandingMatches(items) {
  elements.landingMatches.innerHTML = renderLimitedCollection(items || [], {
    key: "landing-matches",
    emptyMessage: `<p class="empty-state">No scheduled matches yet for the focused club.</p>`,
    renderItem: (match) => `
      <article class="detail-card clickable-card" data-match="${match.id}">
        <strong>${match.date_label}</strong>
        <p>vs ${match.opponent}</p>
        <small>${match.details?.venue || "Venue TBD"} · ${match.status}</small>
      </article>
    `,
  });
}

function renderClubDirectory(cards) {
  if (!elements.clubDirectory) {
    return;
  }
  elements.clubDirectory.innerHTML = renderLimitedCollection(cards || [], {
    key: "club-directory",
    emptyMessage: `<p class="empty-state">No clubs stored yet.</p>`,
    renderItem: (club) => `
      <article class="detail-card clickable-card" data-club="${club.id}">
        <strong>${club.name}</strong>
        <p>${club.member_count} players · ${club.team_count} teams · ${club.fixture_count} fixtures</p>
        <small>${club.top_batter ? `${club.top_batter} leads with ${club.top_batter_runs} runs` : "No batting leader yet."}</small>
      </article>
    `,
  });
}

function renderFollowedPlayers(items) {
  if (!elements.followedPlayers) {
    return;
  }
  elements.followedPlayers.innerHTML = renderLimitedCollection(items || [], {
    key: "followed-players",
    emptyMessage: `<p class="empty-state">Follow players to pin their stats here.</p>`,
    renderItem: (item) => `
      <article class="detail-card clickable-card" data-player="${item.player_name}">
        <strong>${playerNameLink(item.player_name, { label: item.full_name || item.player_name })}</strong>
        <p>${item.matches || 0} matches</p>
        <small>${item.runs || 0} runs · ${item.wickets || 0} wickets · ${item.catches || 0} catches</small>
      </article>
    `,
  });
}

function renderClubSearchResults() {
  if (!elements.clubSearchInput || !elements.clubSearchResults) {
    return;
  }
  const query = elements.clubSearchInput.value.trim().toLowerCase();
  const clubs = state.dashboard?.visible_clubs || state.dashboard?.clubs || [];
  const currentClubId = currentClubIdForDashboard();
  const filtered = !query
    ? clubs.filter((club) => String(club.id || "") === String(currentClubId || "")).slice(0, 1)
    : clubs.filter((club) => {
        const haystack = `${club.name || ""} ${club.short_name || ""} ${club.city || ""}`.toLowerCase();
        return haystack.includes(query);
      });
  elements.clubSearchResults.innerHTML = renderLimitedCollection(filtered, {
    key: "club-search-results",
    emptyMessage: query
      ? `<p class="empty-state">No clubs match that search.</p>`
      : `<p class="empty-state">Current club only.</p>`,
    renderItem: (club) => `
      <article class="detail-card clickable-card ${club.id === state.selectedFocusClubId ? "active-card" : ""}" data-club="${club.id}">
        <strong>${club.name}</strong>
        <p>${club.city || "City TBD"} · ${club.season || "Season TBD"}</p>
        <small>${club.short_name || ""}</small>
      </article>
    `,
  });
}

function currentClubIdForDashboard() {
  return (
    state.selectedFocusClubId ||
    state.dashboard?.focus_club?.id ||
    state.dashboard?.viewer_profile?.primary_club_id ||
    state.viewerAuth?.user?.current_club_id ||
    state.viewerAuth?.user?.primary_club_id ||
    ""
  );
}

function renderLandingPlayerResults() {
  const query = elements.landingPlayerSearchInput.value.trim().toLowerCase();
  const statMap = combinedStatsByPlayer();
  const members = state.dashboard?.members || [];
  const filtered = !query
    ? []
    : members.filter((member) => {
        const haystack = `${member.name || ""} ${member.full_name || ""} ${(member.aliases || []).join(" ")}`.toLowerCase();
        return haystack.includes(query);
      });
  elements.landingPlayerResults.innerHTML = query
    ? renderLimitedCollection(filtered, {
        key: "landing-player-results",
        emptyMessage: `<p class="empty-state">No players match that search.</p>`,
        renderItem: (member) => {
          const stats =
            statMap[normalizePlayerName(member.name)] ||
            statMap[normalizePlayerName(member.full_name)] ||
            statMap[normalizePlayerName((member.aliases || [])[0])] ||
            statMap[member.name] ||
            { runs: 0, matches: 0, wickets: 0, catches: 0 };
          return `
            <article class="detail-card">
              <strong>${playerNameLink(member.name, { member, label: displayPlayerName(member) })}</strong>
              <p>${stats.matches || 0} matches</p>
              <small>${stats.runs || 0} runs · ${stats.wickets || 0} wickets · ${stats.catches || 0} catches</small>
              <div class="inline-actions">
                ${openProfileButton(member)}
                <button class="secondary-button" type="button" data-follow-player="${member.name}" data-following="${isPlayerFollowed(member.name) ? "false" : "true"}">${isPlayerFollowed(member.name) ? "Unfollow" : "Follow"}</button>
              </div>
            </article>
          `;
        },
      })
    : `<p class="empty-state">Search for a player to view quick stats and follow them.</p>`;
}

function renderPerformancePlayerResults() {
  if (!elements.performancePlayerSearchResults) return;
  const query = elements.performancePlayerSearchInput.value.trim().toLowerCase();
  const statMap = combinedStatsByPlayer();
  const members = state.dashboard?.members || [];
  const filtered = !query
    ? members.slice(0, 6)
    : members.filter((member) => {
        const haystack = `${member.name || ""} ${member.full_name || ""} ${(member.aliases || []).join(" ")}`.toLowerCase();
        return haystack.includes(query);
      });
  elements.performancePlayerSearchResults.innerHTML = query
    ? renderLimitedCollection(filtered, {
        key: "performance-player-results",
        emptyMessage: `<p class="empty-state">No players match that search.</p>`,
        renderItem: (member) => {
          const stats =
            statMap[normalizePlayerName(member.name)] ||
            statMap[normalizePlayerName(member.full_name)] ||
            statMap[normalizePlayerName((member.aliases || [])[0])] ||
            statMap[member.name] ||
            { runs: 0, matches: 0, wickets: 0, catches: 0 };
          return `
            <article class="detail-card">
              <strong>${playerNameLink(member.name, { member, label: displayPlayerName(member) })}</strong>
              <p>${stats.matches || 0} matches</p>
              <small>${stats.runs || 0} runs · ${stats.wickets || 0} wickets · ${stats.catches || 0} catches</small>
              <div class="inline-actions">
                ${openProfileButton(member)}
                <button class="secondary-button" type="button" data-follow-player="${member.name}" data-following="${isPlayerFollowed(member.name) ? "false" : "true"}">${isPlayerFollowed(member.name) ? "Unfollow" : "Follow"}</button>
              </div>
            </article>
          `;
        },
      })
    : `<p class="empty-state">Search for a player to view quick stats and follow them.</p>`;
}

function renderViewerProfile(dashboard) {
  const profile = dashboard.viewer_profile || {};
  const focusClub = dashboard.focus_club || dashboard.club || {};
  const previousFocusClubId = String(state.selectedFocusClubId || "").trim();
  state.selectedFocusClubId = focusClub.id || profile.primary_club_id || state.selectedFocusClubId;
  if (state.selectedFocusClubId) {
    window.sessionStorage.setItem("cricketClubAppPrimaryClubId", state.selectedFocusClubId);
  }
  elements.viewerDisplayNameInput.value = profile.display_name || "";
  elements.viewerMobileInput.value = profile.mobile || "";
  elements.viewerEmailInput.value = profile.email || "";
  document.title = `${focusClub.name || "Club"} Matchday Hub`;
  const viewerName = profile.display_name || state.viewerAuth?.user?.display_name || state.viewerAuth?.user?.full_name || "Captain";
  const clubName = focusClub.name || dashboard.club.name || "Club";
  if (elements.heroEyebrow) {
    elements.heroEyebrow.textContent = [state.selectedSeasonYear ? `Season ${state.selectedSeasonYear}` : "Season overview", clubName].filter(Boolean).join(" · ");
  }
  if (elements.heroGreetingTitle) {
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    const firstName = String(viewerName || "").trim().split(/\s+/)[0];
    elements.heroGreetingTitle.textContent = firstName && firstName !== "Captain" ? `${greeting}, ${firstName}` : greeting;
    showHeroWeather(focusClub.city || dashboard.club?.city || "", focusClub.country || dashboard.club?.country || "");
  }
  syncClubBadge(clubName);
  syncUserBadge(dashboard?.user || state.viewerAuth?.user || null);
  syncScoringLinkTargets(dashboard);
  populatePrimaryClubSelect(dashboard);
  renderLandingPlayerResults();
  renderLandingRecentScorecards(dashboard.archive_uploads || []);
  renderLandingMatches((dashboard.landing_upcoming_matches || []).filter((item) => isUpcomingFixture(item) || ["live", "in progress"].includes(String(item.status || "").toLowerCase())));
  renderLandingClubStats(dashboard.landing_club_stats || {});

  const selectedMatchExists = (dashboard.all_fixtures || dashboard.fixtures || []).some((match) => match.id === state.selectedMatchId);
  const focusClubChanged = previousFocusClubId && previousFocusClubId !== String(state.selectedFocusClubId || "").trim();
  if ((!state.selectedMatchIdFromQuery && focusClubChanged) || (!selectedMatchExists && !state.selectedMatchIdFromQuery)) {
    state.selectedMatchId = dashboard.upcoming_match?.id || dashboard.fixtures[0]?.id || state.selectedMatchId || null;
  }
}

function renderSelectedMatch(match) {
  match = { ...match, details: match.details || {}, scorecard: match.scorecard || {} };
  const clubName = focusClubName();
  elements.matchCenterHeading.textContent = `${clubName} match center`;
  const scorecardHeading = elements.selectedScorecardTitle || elements.matchStatsSection;
  if (scorecardHeading) {
    scorecardHeading.textContent = `${clubName} scorecard`;
  }
  if (elements.selectedAvailabilityTitle) {
    elements.selectedAvailabilityTitle.textContent = `${clubName} fixture availability & XI`;
  }
  elements.selectedMatchSnapshot.innerHTML = `
    <article class="snapshot-card">
      <div>
        <p class="snapshot-label">${clubName} · ${match.date_label}</p>
        <h3>${clubName} vs ${match.opponent}</h3>
        <p>${[match.details?.venue, match.details?.match_type, match.details?.scheduled_time].filter(Boolean).join(" · ") || "Details to be confirmed"}</p>
      </div>
      <div class="snapshot-side">
        <span class="fixture-badge">${match.status}</span>
        <p>Captain: ${match.heartlake_captain || "Unassigned"}</p>
      </div>
    </article>
  `;

  elements.selectedScorecard.innerHTML = `
    <article class="detail-card">
      <strong>${focusClubShortName()}</strong>
      <p>${match.scorecard.heartlake_runs || "--"}/${match.scorecard.heartlake_wickets || "--"} in ${match.scorecard.heartlake_overs || "--"} overs</p>
    </article>
    <article class="detail-card">
      <strong>${match.opponent}</strong>
      <p>${match.scorecard.opponent_runs || "--"}/${match.scorecard.opponent_wickets || "--"} in ${match.scorecard.opponent_overs || "--"} overs</p>
    </article>
    <article class="detail-card wide">
      <strong>Result</strong>
      <p>${match.scorecard.result || "TBD"}</p>
      <small>${match.scorecard.live_summary || "No live summary yet."}</small>
    </article>
  `;

  elements.selectedPerformances.innerHTML = renderLimitedCollection(match.performances || [], {
    key: `selected-performances-${match.id}`,
    emptyMessage: `<p class="empty-state">No player performances saved for this match yet.</p>`,
    renderItem: (item) => `
      <article class="detail-card">
        <strong>${playerNameLink(item.player_name)}</strong>
        <p>${item.runs} runs · ${item.wickets} wickets · ${item.catches} catches</p>
        <small>${item.notes || item.source}</small>
      </article>
    `,
  });

  const commentaryItems = (match.commentary || []).slice().reverse();
  elements.selectedCommentary.innerHTML = renderLimitedCollection(commentaryItems, {
    key: `selected-commentary-${match.id}`,
    emptyMessage: `<p class="empty-state">No commentary entries yet.</p>`,
    renderItem: (entry) => `
      <article class="detail-card">
        <strong>${entry.mode}</strong>
        <p>${entry.text}</p>
        <small>${entry.created_at}</small>
      </article>
    `,
  });
}

function renderPlayingXiSection(match) {
  if (!elements.selectedAvailability || !elements.selectedWhatsAppAlerts || !elements.selectedPlayingXiCount) {
    return;
  }

  const canManageLineup = canManageLineupSelection();
  const fixtureLocked = isPastFixture(match);
  const canEditLineup = canManageLineup && !fixtureLocked;
  const candidates = lineupCandidateRows(match);
  const selectedNames = new Set(selectedPlayingXiNames(match));
  const selectedCount = selectedNames.size;
  const section = elements.selectedAvailability.closest("[data-fixture-manager-only], [data-lineup-panel], [data-live-only]");

  if (section) {
    section.hidden = false;
    section.classList.toggle("live-locked", fixtureLocked);
    section.dataset.liveMode = fixtureLocked ? "historical" : "live";
  }

  const candidateCards = candidates.length
    ? candidates
        .map((member) => {
          const canSelect = isEligibleForLineup(member.availability_status);
          const checked = selectedNames.has(member.name);
          const statusText = member.availability_status === "available"
            ? "Available"
            : member.availability_status === "maybe"
              ? "Maybe"
              : member.availability_status === "unavailable"
                ? "Unavailable"
                : "No response";
          const chipClass = member.availability_status === "available"
            ? "yes"
            : member.availability_status === "maybe"
              ? "maybe"
              : member.availability_status === "unavailable"
                ? "no"
                : "neutral";
          return `
            <label class="detail-card lineup-card ${checked ? "selected-card" : ""} ${canSelect ? "" : "muted-card"}">
              <input
                type="checkbox"
                name="playing_xi"
                value="${member.name}"
                data-lineup-eligible="${canSelect ? "true" : "false"}"
                ${checked ? "checked" : ""}
                ${canEditLineup && canSelect ? "" : "disabled"}
              />
              <div>
                <strong>${member.name}</strong>
                <p><span class="status-pill ${chipClass}">${statusText}</span>${member.phone ? ` · ${member.phone}` : ""}</p>
                <small>${member.availability_note || (canSelect ? "Eligible for selection" : "Not eligible for selection yet")}</small>
              </div>
            </label>
          `;
        })
        .join("")
    : `<p class="empty-state">No club players found for this fixture.</p>`;

  elements.selectedAvailability.innerHTML = candidateCards;
  elements.selectedPlayingXiCount.textContent = `${selectedCount}/11 selected`;

  if (elements.selectedPlayingXiAutoFillButton) {
    elements.selectedPlayingXiAutoFillButton.disabled = !canEditLineup;
  }
  if (elements.selectedPlayingXiSaveButton) {
    elements.selectedPlayingXiSaveButton.disabled = !canEditLineup;
  }

  const alertCards = candidates
    .filter((member) => member.phone)
    .map((member) => {
      const text = playingXiAlertText(member, match);
      return `
        <article class="detail-card">
          <strong>${member.name}</strong>
          <p>${member.phone}</p>
          <small>${member.availability_status === "available" ? "Available" : member.availability_status === "maybe" ? "Maybe" : "Awaiting response"}</small>
          <div class="inline-actions">
            <a class="secondary-button" href="https://wa.me/${member.phone}?text=${text}" target="_blank" rel="noreferrer">Open WhatsApp</a>
          </div>
        </article>
      `;
    })
    .join("");

  elements.selectedWhatsAppAlerts.innerHTML = alertCards
    || `<p class="empty-state">No player phone numbers are stored yet for this club.</p>`;
}

function renderFormValues(match) {
  match = { ...match, details: match.details || {}, scorecard: match.scorecard || {} };
  const clubShort = focusClubShortName();
  elements.captainInput.placeholder = `${clubShort} captain`;
  elements.heartlakeRunsInput.placeholder = `${clubShort} runs`;
  elements.heartlakeWicketsInput.placeholder = `${clubShort} wickets`;
  elements.heartlakeOversInput.placeholder = `${clubShort} overs`;
  elements.archiveCricketClubAppRunsInput.placeholder = `${clubShort} runs`;
  elements.archiveCricketClubAppWicketsInput.placeholder = `${clubShort} wickets`;
  elements.archiveCricketClubAppOversInput.placeholder = `${clubShort} overs`;
  elements.captainInput.value = match.heartlake_captain || "";
  elements.venueInput.value = match.details?.venue || "";
  elements.matchTypeInput.value = match.details.match_type || "";
  elements.scheduledTimeInput.value = match.details.scheduled_time || "";
  elements.oversInput.value = match.details.overs || "";
  elements.tossWinnerInput.value = match.details.toss_winner || "";
  elements.tossDecisionInput.value = match.details.toss_decision || "";
  elements.weatherInput.value = match.details.weather || "";
  elements.umpiresInput.value = match.details.umpires || "";
  elements.scorerInput.value = match.details.scorer || "";
  elements.whatsappThreadInput.value = match.details.whatsapp_thread || "";
  // saved_status: what is saved (status on the page follows the 1st ball / both innings - README "Live, upcoming and finished matches")
  elements.matchStatusInput.value = match.saved_status || match.status || "Scheduled";
  elements.matchNotesInput.value = match.details.notes || "";
  elements.heartlakeRunsInput.value = match.scorecard.heartlake_runs || "";
  elements.heartlakeWicketsInput.value = match.scorecard.heartlake_wickets || "";
  elements.heartlakeOversInput.value = match.scorecard.heartlake_overs || "";
  elements.opponentRunsInput.value = match.scorecard.opponent_runs || "";
  elements.opponentWicketsInput.value = match.scorecard.opponent_wickets || "";
  elements.opponentOversInput.value = match.scorecard.opponent_overs || "";
  elements.resultInput.value = match.scorecard.result || "";
  elements.liveSummaryInput.value = match.scorecard.live_summary || "";
  if (elements.deleteIncompleteMatchButton) {
    elements.deleteIncompleteMatchButton.hidden = !canEditMatchScorecard(match) || isCompletedFixture(match);
  }
  applyPastMatchLock(match);
}

// Past matches allow authorized scorecard and delivery corrections; other match actions remain locked.
function applyPastMatchLock(match) {
  const locked = isPastFixture(match);
  // Dec 28 2026 (Amit: "It should take to edit page for uploaded scorecards. Please be consistent"): a match whose
  // scorecard was uploaded is corrected on that scorecard's own edit page only - these old forms are locked for it.
  const uploaded = Boolean(match?.uploaded_scorecard_url);
  const scorecardLocked = (locked && !canEditMatchScorecard(match)) || uploaded;
  // the ball-by-ball console (live board, set-up + ball entry, "offline recovery") is not for an uploaded match either
  document.querySelectorAll(".scorebook-shell, #scorebookLiveBoard").forEach((shell) => {
    shell.style.display = uploaded ? "none" : "";
  });
  [
    [elements.scoreForm, scorecardLocked],
    [elements.performanceForm, locked || uploaded],
    [elements.commentaryForm, locked],
  ].filter(([form]) => form).forEach(([form, shouldLock]) => {
    form.querySelectorAll("input, select, textarea, button").forEach((control) => {
      if (shouldLock) {
        if (!control.dataset.pastLocked) control.dataset.pastLocked = control.disabled ? "keep" : "1";
        control.disabled = true;
      } else if (control.dataset.pastLocked) {
        if (control.dataset.pastLocked === "1") control.disabled = false;
        delete control.dataset.pastLocked;
      }
    });
    // Dec 28 2026: for an uploaded match only the note and its Edit scorecard button show - the old boxes are hidden
    const hideForUpload = uploaded && form !== elements.commentaryForm;
    Array.from(form.children).forEach((child) => {
      if (child.classList.contains("past-lock-note")) return;
      // style.display (not .hidden): buttons' own display rule would win over the hidden attribute
      if (hideForUpload && !child.dataset.uploadHidden) {
        child.dataset.uploadHidden = child.style.display || "-";
        child.style.display = "none";
      } else if (!hideForUpload && child.dataset.uploadHidden) {
        child.style.display = child.dataset.uploadHidden === "-" ? "" : child.dataset.uploadHidden;
        delete child.dataset.uploadHidden;
      }
    });
    let note = form.querySelector(".past-lock-note");
    if (shouldLock) {
      if (!note) {
        note = document.createElement("p");
        note.className = "mode-note past-lock-note";
        form.prepend(note);
      }
      if (uploaded && form === elements.scoreForm) {
        // the Edit button only for people who may edit it; everyone else gets View scorecard
        const canFix = canEditMatchScorecard(match) && match.uploaded_scorecard_edit_url;
        note.innerHTML = canFix
          ? `This match's scorecard was uploaded, so it is corrected on its scorecard page (not here, and not ball by ball). <a class="secondary-button" href="${escapeHtml(match.uploaded_scorecard_edit_url)}">✏️ Edit scorecard</a>`
          : `This match's scorecard was uploaded. <a class="secondary-button" href="${escapeHtml(match.uploaded_scorecard_url)}">View scorecard</a>`;
        note.style.gridColumn = "1 / -1";
      } else if (uploaded && form === elements.performanceForm) {
        note.style.gridColumn = "1 / -1";
        note.textContent = "The player figures come from the uploaded scorecard.";
      } else {
        note.style.gridColumn = "";
        note.textContent = form === elements.scoreForm
          ? "This match has been played. Authorized scorers can correct the summary or open the live-style ball-by-ball editor."
          : "This match has been played, so this form is locked.";
      }
    } else if (!shouldLock && note) {
      note.remove();
    }
  });
}

function renderScorebook(match) {
  ensureScorebookSlotInputs();
  const inningsList = match.scorebook?.innings || [];
  const inningsNumber = Number(elements.scorebookInningsSelect.value || 1);
  const innings =
    inningsList.find((item) => Number(item.inning_number) === inningsNumber) ||
    inningsList[0] || {
      inning_number: inningsNumber,
      batting_team: focusClubShortName() || "Club",
      bowling_team: match.opponent || "Opponent",
      overs_limit: Number(match.details?.overs || 20),
      status: "Not started",
      target_runs: null,
      batters: [],
      bowlers: [],
      balls: [],
    };

  populateScorebookPlayerSelects(match, innings);
  applyScorebookDeliveryDefaults(innings, { force: false });
  renderScorebookDeliveryAssist(innings);
  setScorebookEditable(matchIsOpenForLiveScoring(match), scorebookMatchLockReason(match), match);

  elements.scorebookBattingTeamInput.value = innings.batting_team || "";
  elements.scorebookBowlingTeamInput.value = innings.bowling_team || "";
  elements.scorebookOversLimitInput.value = innings.overs_limit || Number(match.details?.overs || 20);
  elements.scorebookTargetRunsInput.value = innings.target_runs || "";
  elements.scorebookStatusInput.value = innings.status || "Not started";

  const batterMap = Object.fromEntries((innings.batters || []).map((item) => [Number(item.slot_number), item.player_name || ""]));
  const bowlerMap = Object.fromEntries((innings.bowlers || []).map((item) => [Number(item.slot_number), item.player_name || ""]));
  elements.scorebookBatters.querySelectorAll("[data-batter-slot]").forEach((input) => {
    input.value = batterMap[Number(input.dataset.batterSlot)] || "";
  });
  elements.scorebookBowlers.querySelectorAll("[data-bowler-slot]").forEach((input) => {
    input.value = bowlerMap[Number(input.dataset.bowlerSlot)] || "";
  });

  const summary = scorebookSummary(innings);
  const targetLabel = summary.target_runs ? `Target ${summary.target_runs}` : "Chasing N/A";
  const requiredRateLabel = summary.required_run_rate !== null ? `Req RR ${formatRate(summary.required_run_rate)}` : "Req RR --";
  const recentBallPills = summary.balls.length
    ? summary.balls
        .map((ball) => {
          const extrasType = String(ball.extras_type || "none").replace(/_/g, " ");
          const retiredOut = String(ball.wicket_type || "").toLowerCase() === "retired_out";
          const extrasLabel = !retiredOut && ball.extras_type && ball.extras_type !== "none" ? ` + ${ball.extras_runs} ${extrasType}` : "";
          const wicketLabel = retiredOut ? " RO" : ball.wicket ? " W" : "";
          const totalRuns = Number(ball.runs_bat || 0) + Number(ball.extras_runs || 0);
          return `
            <span class="scorebook-recent-pill">
              <strong>${totalRuns}${wicketLabel}</strong>
              <small>${ball.label}</small>
              <em>${ball.runs_bat}r${extrasLabel}</em>
            </span>
          `;
        })
        .join("")
    : `<span class="scorebook-recent-pill empty">No recent balls</span>`;
  const battingLeaders = summary.batters.length
    ? summary.batters
        .slice(0, 2)
        .map(
          (item, index) => `
            <article class="scorebook-person-card ${index === 0 ? "strike" : ""}">
              <div class="scorebook-person-copy">
                <h4>${playerNameLink(item.player_name)}</h4>
                <p>${index === 0 ? "On strike" : "Non-striker"} · ${item.balls} balls</p>
              </div>
              <strong>${item.runs}</strong>
            </article>
          `,
        )
        .join("")
    : `<article class="scorebook-person-card empty"><div class="scorebook-person-copy"><h4>Batting pair</h4><p>Select the playing XI to begin</p></div><strong>--</strong></article>`;
  const bowlingLeaders = summary.bowlers.length
    ? summary.bowlers
        .slice(0, 1)
        .map(
          (item) => `
            <article class="scorebook-person-card bowl">
              <div class="scorebook-person-copy">
                <h4>${playerNameLink(item.player_name)}</h4>
                <p>${item.overs} overs · ${item.wickets} wickets</p>
              </div>
              <strong>${item.runs}/${item.wickets}</strong>
            </article>
          `,
        )
        .join("")
    : `<article class="scorebook-person-card empty"><div class="scorebook-person-copy"><h4>Opening bowler</h4><p>Pick the first bowler from the XI</p></div><strong>--</strong></article>`;
  if (elements.scorebookLiveBoard) {
    elements.scorebookLiveBoard.innerHTML = `
      <article class="scorebook-scoreboard">
        <div class="scorebook-scoreboard-top">
          <div class="scorebook-live-badge">
            <span class="pulse-dot"></span>
            <span>LIVE</span>
          </div>
          <div class="scorebook-status-pill status-${String(innings.status || "not_started").toLowerCase().replace(/\s+/g, "-")}">${innings.status || "Not started"}</div>
        </div>

        <div class="scorebook-scoreboard-main">
          <div class="scorebook-team-block">
            <div class="scorebook-team-mark">${String((innings.batting_team || "Batting").slice(0, 2)).toUpperCase()}</div>
            <div class="scorebook-team-copy">
              <p class="scorebook-team-label">Batting</p>
              <h3>${innings.batting_team || "Batting team"}</h3>
            </div>
            <div class="scorebook-score-wrap">
              <strong>${summary.runs}<span>/${summary.wickets}</span></strong>
              <small>${summary.overs} overs</small>
            </div>
          </div>

          <div class="scorebook-match-situation">
            <p class="section-kicker">Match situation</p>
            <h4>${targetLabel}</h4>
            <strong>${summary.required_run_rate !== null ? `Need ${Math.max(0, Number(summary.target_runs || 0) - summary.runs + 1)} from ${Math.max(0, Number(innings.overs_limit || 0) * 6 - summary.overs_balls)} balls` : `RR ${formatRate(summary.run_rate)}`}</strong>
            <div class="scorebook-situation-meta">
              <span>RR ${formatRate(summary.run_rate)}</span>
              <span>${requiredRateLabel}</span>
              <span>${Math.max(0, 10 - summary.wickets)} wkts left</span>
            </div>
          </div>

          <div class="scorebook-team-block right">
            <div class="scorebook-team-mark opponent">${String((innings.bowling_team || "Bowling").slice(0, 2)).toUpperCase()}</div>
            <div class="scorebook-team-copy">
              <p class="scorebook-team-label">Bowling</p>
              <h3>${innings.bowling_team || "Bowling team"}</h3>
            </div>
            <div class="scorebook-score-wrap muted">
              <strong>${summary.extras}</strong>
              <small>Extras</small>
            </div>
          </div>
        </div>

        <div class="scorebook-scoreboard-row">
          <div class="scorebook-recent-wrap">
            <div class="scorebook-row-head">
              <span>Recent balls</span>
              <span>${summary.overs_balls} legal</span>
            </div>
            <div class="scorebook-recent-strip">${recentBallPills}</div>
          </div>
          <div class="scorebook-mini-grid">
            <article class="scorebook-mini-card">
              <span>Boundaries</span>
              <strong>${summary.fours + summary.sixes}</strong>
              <small>${summary.fours} fours · ${summary.sixes} sixes</small>
            </article>
            <article class="scorebook-mini-card">
              <span>Dots</span>
              <strong>${summary.dotBalls}</strong>
              <small>${summary.byes} byes · ${summary.legByes} leg byes</small>
            </article>
          </div>
        </div>
      </article>
    `;
  }

  const battingCards = `
    <div class="scorebook-person-list">
      ${battingLeaders}
    </div>
  `;
  const bowlingCards = `
    <div class="scorebook-person-list">
      ${bowlingLeaders}
    </div>
  `;
  const recentBalls = (innings.balls || []).length
    ? innings.balls
        .slice()
        .reverse()
        .slice(0, 12)
        .map((ball) => {
          const retiredOut = String(ball.wicket_type || "").toLowerCase() === "retired_out";
          const extrasLabel =
            !retiredOut && ball.extras_type && ball.extras_type !== "none" ? ` + ${ball.extras_runs} ${String(ball.extras_type).replace("_", " ")}` : "";
          const wicketLabel = retiredOut
            ? ` · Retired out: ${ball.wicket_player || ""}`
            : ball.wicket
              ? ` · Wicket${ball.wicket_player ? `: ${ball.wicket_player}` : ""}${ball.fielder ? ` · Fielder: ${ball.fielder}` : ""}`
              : "";
          return `
            <article class="history-card scorebook-ball">
              <strong>${ball.over_number}.${ball.ball_number}</strong>
              <div>
                <p>${ball.striker || "Striker"} vs ${ball.bowler || "Bowler"} · ${ball.runs_bat} run(s)${extrasLabel}${wicketLabel}</p>
                <small>${ball.commentary || "No extra commentary for this ball."}</small>
              </div>
            </article>
          `;
        })
        .join("")
    : `<p class="empty-state">No deliveries logged for this innings yet.</p>`;
  elements.scorebookSummary.innerHTML = `
    <section class="scorebook-summary-panel">
      <div class="panel-head compact-head">
        <div>
          <p class="section-kicker">Batters</p>
          <h3>Two batters on the crease</h3>
        </div>
      </div>
      ${battingCards}
    </section>
    <section class="scorebook-summary-panel">
      <div class="panel-head compact-head">
        <div>
          <p class="section-kicker">Bowlers</p>
          <h3>Opening bowler and support</h3>
        </div>
      </div>
      ${bowlingCards}
    </section>
  `;
  if (elements.scorebookRecentBalls) {
    elements.scorebookRecentBalls.innerHTML = `
      <section class="scorebook-summary-panel wide">
        <div class="panel-head compact-head">
          <div>
            <p class="section-kicker">Commentary</p>
            <h3>Recent balls and notes</h3>
          </div>
        </div>
        <div class="player-history">${recentBalls}</div>
      </section>
    `;
  }
}

function renderMembers(members) {
  const statMap = combinedStatsByPlayer();
  const pendingMap = Object.fromEntries((state.dashboard.player_pending_stats || []).map((item) => [item.player_name, item]));
  elements.memberList.innerHTML = renderLimitedCollection(members, {
    key: "member-list",
    emptyMessage: `<p class="empty-state">No team members yet.</p>`,
    renderItem: (member) => {
      const avatar = member.picture_url
        ? `<img class="avatar-image" src="${member.picture_url}" alt="${member.name}" />`
        : `<div class="avatar-fallback">${member.picture}</div>`;
      const displayName = member.full_name ? `${member.name} (${member.full_name})` : member.name;
      const aliases = (member.aliases || []).length ? `<small>Aliases: ${(member.aliases || []).join(", ")}</small>` : "";
      const stats = statMap[member.name] || { runs: 0, wickets: 0, catches: 0, matches: 0 };
      const pending =
        pendingMap[member.name] ||
        pendingMap[member.full_name] ||
        pendingMap[(member.aliases || [])[0]] ||
        { runs: 0, matches: 0 };
      const storedRuns = Number(stats.runs || 0) + Number(pending.runs || 0);
      return `
        <article class="member-card clickable-card" data-player="${member.name}">
          ${avatar}
          <div>
            <h3>${playerNameLink(member.name, { member, label: displayName })}</h3>
            <p>${member.role}${member.jersey_number ? ` · Jersey ${member.jersey_number}` : ""}</p>
            <p>${member.batting_style || "Batting style TBD"} / ${member.bowling_style || "Bowling style TBD"}</p>
            <p class="member-stats">${storedRuns} stored runs · ${stats.wickets} wickets · ${stats.matches} applied matches</p>
            <small>${pending.runs ? `${stats.runs} confirmed + ${pending.runs} reviewed historical archive runs` : `${stats.runs} confirmed runs`}</small>
            <small>${member.phone || ""} ${member.email ? "· " + member.email : ""}</small>
            ${aliases}
            <small>${member.notes || ""}</small>
          </div>
        </article>
      `;
    },
  });
}

function renderSchedule(fixtures) {
  // Past games are not "upcoming": they are hidden here (results live on Scorecards). README: "Past matches are locked".
  const upcomingFixtures = (Array.isArray(fixtures) ? fixtures : []).filter((match) => !isPastFixture(match));
  elements.scheduleBoard.innerHTML = renderLimitedCollection(upcomingFixtures, {
    key: "schedule-board",
    emptyMessage: `<p class="empty-state">No upcoming fixtures. Past results are on <a href="/scorecards">Scorecards</a>.</p>`,
    renderItem: (match) => `
      <article class="schedule-card clickable-card ${match.id === state.selectedMatchId ? "active-card" : ""}" data-match="${match.id}">
        <strong>${match.date_label}</strong>
        <p>vs ${match.opponent}</p>
        <p>${match.status} · ${(match.availability || []).length} available</p>
        <p>${match.heartlake_score || "--"} / ${match.opponent_score || "--"}</p>
        <div class="inline-actions">
          <a class="secondary-button" href="/player-availability?fixture_id=${encodeURIComponent(match.id)}">Open availability</a>
        </div>
      </article>
    `,
  });
}

function scheduleFixtureTodayIso() {
  return new Date().toISOString().slice(0, 10);
}

function resetScheduleFixtureEditor() {
  if (elements.scheduleEditingFixtureId) {
    elements.scheduleEditingFixtureId.value = "";
  }
  if (elements.scheduleFixtureSubmitButton) {
    elements.scheduleFixtureSubmitButton.textContent = "Add fixture";
  }
  if (elements.scheduleFixtureCancelButton) {
    elements.scheduleFixtureCancelButton.hidden = true;
  }
  if (elements.scheduleFixtureStatus) {
    elements.scheduleFixtureStatus.hidden = true;
    elements.scheduleFixtureStatus.textContent = "";
  }
}

function fillScheduleFixtureEditor(fixture) {
  if (!fixture) return;
  if (elements.scheduleEditingFixtureId) {
    elements.scheduleEditingFixtureId.value = fixture.id || "";
  }
  if (elements.scheduleFixtureYear) {
    elements.scheduleFixtureYear.value = String(fixture.season_year || fixture.date?.slice(0, 4) || new Date().getFullYear());
  }
  if (elements.scheduleFixtureDate) {
    elements.scheduleFixtureDate.value = fixture.date || "";
  }
  if (elements.scheduleFixtureDateLabel) {
    elements.scheduleFixtureDateLabel.value = fixture.date_label || "";
  }
  if (elements.scheduleFixtureOpponent) {
    elements.scheduleFixtureOpponent.value = fixture.opponent || "";
  }
  if (elements.scheduleFixtureVenue) {
    elements.scheduleFixtureVenue.value = fixture.details?.venue || "";
  }
  if (elements.scheduleFixtureType) {
    elements.scheduleFixtureType.value = fixture.details?.match_type || "";
  }
  if (elements.scheduleFixtureTime) {
    elements.scheduleFixtureTime.value = fixture.details?.scheduled_time || "";
  }
  if (elements.scheduleFixtureOvers) {
    elements.scheduleFixtureOvers.value = fixture.details?.overs || "";
  }
  if (elements.scheduleFixtureSubmitButton) {
    elements.scheduleFixtureSubmitButton.textContent = "Update fixture";
  }
  if (elements.scheduleFixtureCancelButton) {
    elements.scheduleFixtureCancelButton.hidden = false;
  }
}

function renderScheduleFixtureEditor(fixtures) {
  const target = elements.scheduleFixturesEditor;
  if (!target) return;
  if (!canManageFixtures()) {
    target.hidden = true;
    target.innerHTML = "";
    return;
  }
  target.hidden = false;
  if (elements.scheduleFixtureYear && !elements.scheduleFixtureYear.value) {
    elements.scheduleFixtureYear.value = String(new Date().getFullYear());
  }
  const allFixtures = Array.isArray(fixtures) ? [...fixtures] : [];
  allFixtures.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  // Upcoming fixtures first; past ones are folded away (they can't be scored or marked any more).
  const sortedFixtures = allFixtures.filter((fixture) => !isPastFixture(fixture));
  const pastFixtures = allFixtures.filter((fixture) => isPastFixture(fixture)).reverse();
  const fixtureCard = (fixture) => {
          const locked = isPastFixture(fixture);
          const editable = canMutateFixture(fixture);
          const canDelete = canManageFixtures() && !isCompletedFixture(fixture);
          return `
            <article class="detail-card">
              <strong>${fixture.date_label || fixture.date || "Fixture"}</strong>
              <p>${fixture.opponent || "Opponent"} · ${fixture.details?.venue || "Venue TBD"} · ${fixture.details?.scheduled_time || "Time TBD"}</p>
              <small>${fixture.season || `${fixture.season_year || ""} Season`} · ${fixture.status || "Scheduled"}${locked ? " · Past fixture" : ""}</small>
              <div class="inline-actions">
                <button class="secondary-button" type="button" data-schedule-fixture-edit="${fixture.id}" ${editable ? "" : "disabled"}>${editable ? "Edit" : "Locked"}</button>
                <button class="secondary-button" type="button" data-schedule-fixture-delete="${fixture.id}" ${canDelete ? "" : "disabled"}>${canDelete ? "Delete incomplete game" : "Completed game"}</button>
              </div>
              ${locked && !canEditPastFixtures() ? `<small>Past fixtures are read-only unless you are a club-admin or superadmin.</small>` : ""}
            </article>
          `;
  };
  const upcomingHtml = sortedFixtures.length
    ? sortedFixtures.map(fixtureCard).join("")
    : `<p class="empty-state">No upcoming fixtures. Add one above${pastFixtures.length ? " or ask AI Assistant: “Add a match vs … on Saturday at 10am”" : ""}.</p>`;
  const pastHtml = pastFixtures.length
    ? `<details class="past-fixtures-fold"><summary>Past fixtures (${pastFixtures.length}) · scores and availability are locked</summary>${pastFixtures.map(fixtureCard).join("")}</details>`
    : "";
  target.innerHTML = upcomingHtml + pastHtml;
}

function renderVisitingTeams(teams) {
  elements.visitingTeams.innerHTML = renderLimitedCollection(teams, {
    key: "visiting-teams",
    emptyMessage: `<p class="empty-state">No visiting teams yet.</p>`,
    renderItem: (team) => `
      <article class="visiting-card">
        <strong>${team.name}</strong>
        <p>${team.fixture_count} fixtures</p>
        <small>Next: ${team.next_date}</small>
      </article>
    `,
  });
}

function renderAvailabilityMatrix(board, fixtures) {
  const targets = [elements.availabilityMatrix, elements.fixturesAvailabilityMatrix].filter(Boolean);
  if (!targets.length) {
    return;
  }
  if (!state.canManageOtherAvailability) {
    targets.forEach((target) => {
      target.hidden = true;
      target.innerHTML = "";
    });
    return;
  }
  const match = currentMatch();
  const selectedFixtureId = match?.id || state.selectedMatchId || fixtures?.[0]?.id || "";
  const selectedFixture = (Array.isArray(fixtures) ? fixtures : []).find((item) => item.id === selectedFixtureId) || match;
  const selectedClubId = state.selectedFocusClubId || state.dashboard?.focus_club?.id || state.dashboard?.club?.id || "";
  const isLocked = selectedFixture ? isPastFixture(selectedFixture) : false;
  const editable = selectedFixture ? !isLocked && canManageFixtures() : false;
  const selectedBoard = Array.isArray(board)
    ? board
        .map((row) => {
          const selectedStatus = (row.by_match || []).find((item) => item.match_id === selectedFixtureId) || null;
          return {
            player_name: row.player_name,
            status: selectedStatus?.status || "no response",
            note: selectedStatus?.note || "",
          };
        })
        .filter((row) => row.player_name)
    : [];
  const rows = selectedBoard
    .map((row) => `
      <tr>
        <th>${escapeHtml(row.player_name)}</th>
        <td>${statusBadge(row.status)}</td>
        <td>${escapeHtml(row.note || "")}</td>
      </tr>
    `)
    .join("");
  const matrixHtml = `
    <div class="detail-card selected-fixture-card">
      <div class="panel-head compact-head">
        <div>
          <p class="section-kicker">Selected fixture availability</p>
          <h3>${escapeHtml(selectedFixture?.date_label || "Fixture")}${selectedFixture?.opponent ? ` vs ${escapeHtml(selectedFixture.opponent)}` : ""}</h3>
          <p class="lede">${selectedFixture?.details?.venue || "Venue TBD"} · ${selectedFixture?.details?.scheduled_time || "Time TBD"}</p>
        </div>
        <div class="toolbar-actions">
          <span class="fixture-badge">${selectedFixture?.status || "Scheduled"}</span>
          ${isLocked ? `<span class="fixture-badge">Past match · locked</span>` : ""}
        </div>
      </div>
      <table class="matrix-table">
        <thead>
          <tr><th>Player</th><th>Status</th><th>Note</th></tr>
        </thead>
        <tbody>${rows || `<tr><td colspan="3"><p class="empty-state">No availability has been set for this fixture yet.</p></td></tr>`}</tbody>
      </table>
      ${isLocked ? `<p class="mode-note">This match has been played. Availability and scores for past matches can't be changed.</p>` : ""}
    </div>
  `;
  targets.forEach((target) => {
    target.hidden = false;
    target.innerHTML = matrixHtml;
  });
}

function renderAvailabilityFixtureEditor(fixtures) {
  const targets = [elements.availabilityFixturesEditor, elements.fixturesAvailabilityEditor].filter(Boolean);
  if (!targets.length) {
    return;
  }
  const activeClubId = state.selectedFocusClubId || state.dashboard?.focus_club?.id || state.dashboard?.club?.id || "";
  const scopedFixtures = (activeClubId ? fixtures.filter((match) => (match.club_id || "") === activeClubId) : fixtures).filter(
    (match) => !isPastFixture(match)
  );
  const playerName = currentAvailabilityPlayerName();
  const cards = scopedFixtures.length
    ? scopedFixtures
        .map((fixture) => {
          const currentStatus = fixture.availability_statuses?.[playerName] || "no response";
          const currentNote = fixture.availability_notes?.[playerName] || "";
          return `
            <article class="detail-card" data-fixture-availability-card="${fixture.id}">
              <strong>${fixture.date_label} vs ${fixture.opponent}</strong>
              <p>${fixture.details?.venue || "Venue TBD"} · ${fixture.details?.scheduled_time || "Time TBD"}</p>
              <small>${state.canManageOtherAvailability ? (playerName ? `For ${playerName}` : "Choose a player above first") : `For ${playerName || "you"}`}</small>
              <small>Current status: ${currentStatus}${currentNote ? ` · ${currentNote}` : ""}</small>
              <form class="inline-actions" data-fixture-availability-form="${fixture.id}">
                <select name="status">
                  <option value="available" ${currentStatus === "available" ? "selected" : ""}>Available</option>
                  <option value="maybe" ${currentStatus === "maybe" ? "selected" : ""}>Maybe</option>
                  <option value="unavailable" ${currentStatus === "unavailable" ? "selected" : ""}>Unavailable</option>
                </select>
                <input type="text" name="note" value="${currentNote}" placeholder="Optional note" />
                <button class="secondary-button" type="submit">Save availability</button>
              </form>
            </article>
          `;
        })
        .join("")
    : `<p class="empty-state">No upcoming fixtures to mark availability for.</p>`;
  targets.forEach((target) => {
    target.innerHTML = cards;
  });
}

function formatMetric(value, decimals = 2) {
  const numeric = Number(value || 0);
  return Number.isFinite(numeric) ? numeric.toFixed(decimals).replace(/\.00$/, "") : "0";
}

function normalizeSeasonYear(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  const match = text.match(/(20\d{2})/);
  return match ? match[1] : text;
}

function populateRankingYearSelect(dashboard) {
  const years = [...new Set((dashboard.season_years || dashboard.ranking_years || [])
    .map((year) => normalizeSeasonYear(year))
    .filter(Boolean))]
    .sort((left, right) => Number(right) - Number(left));
  const currentYear = String(new Date().getFullYear());
  const selectedYearFromState = normalizeStoredSeasonYear(state.selectedSeasonYear || "");
  const defaultYear =
    years.includes(currentYear)
      ? currentYear
      : normalizeStoredSeasonYear(dashboard.selected_season_year || dashboard.default_season_year || dashboard.default_ranking_year || "") || years[0] || currentYear;
  const selectedYear = selectedYearFromState || normalizeStoredSeasonYear(dashboard.selected_season_year || "");
  if (!selectedYear || !years.includes(selectedYear)) {
    state.selectedSeasonYear = defaultYear;
  } else {
    state.selectedSeasonYear = selectedYear;
  }
  const normalizedYears = [...new Set([
    state.selectedSeasonYear,
    ...years,
  ]
    .map((year) => normalizeSeasonYear(year))
    .filter(Boolean))].sort((left, right) => Number(right) - Number(left));
  elements.rankingYearSelect.innerHTML = normalizedYears
    .map((year) => `<option value="${year}">${year}</option>`)
    .join("");
  elements.rankingYearSelect.value = state.selectedSeasonYear || "";
}

// Each ranking card shows only the stats of its own category (batting, bowling or fielding).
function rankingStatsHtml(item, category) {
  if (category === "bowling") {
    return `<p>Bowling: ${item.wickets} wickets · ${formatMetric(item.wickets_per_match)} per match</p>`;
  }
  if (category === "fielding") {
    return `<p>Fielding: ${item.catches} catches · ${formatMetric(item.catches_per_match)} per match</p>`;
  }
  return `
    <p>Batting: ${item.matches} matches · ${item.runs} runs · Avg ${formatMetric(item.batting_average)} · SR ${formatMetric(item.strike_rate)}</p>
    <small>${item.balls ? `${item.balls} balls faced` : "Strike rate waiting for ball data"}</small>
  `;
}

function renderRankingSection(title, rows, renderer, emptyMessage) {
  const content = renderLimitedCollection(rows, {
    key: `ranking-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    emptyMessage: `<p class="empty-state">${emptyMessage}</p>`,
    wrapperClass: "leaderboard ranking-grid",
    renderItem: renderer,
  });
  return `
    <section class="ranking-section">
      <div class="panel-head compact-head">
        <div>
          <p class="section-kicker">Ranking</p>
          <h3>${title}</h3>
        </div>
      </div>
      ${content}
    </section>
  `;
}

function renderLeaderboard() {
  const selectedYear = state.selectedSeasonYear || state.dashboard.selected_season_year || state.dashboard.default_season_year || "";
  const battingRows = state.dashboard.batting_rankings || [];
  const bowlingRows = state.dashboard.bowling_rankings || [];
  const fieldingRows = state.dashboard.fielding_rankings || [];

  const battingSection = renderRankingSection(
    selectedYear ? `Batting Rankings · ${selectedYear}` : "Batting Rankings",
    battingRows,
    (item) => {
      return `
        <article class="leader-card clickable-card" data-player="${item.player_name}">
            <strong>#${item.rank} ${playerNameLink(item.player_name)}</strong>
            ${rankingStatsHtml(item, "batting")}
          </article>
      `;
    },
    selectedYear ? `No batting rankings yet for ${selectedYear}.` : "No batting rankings yet. Add or apply player batting scores first."
  );

  const bowlingSection = renderRankingSection(
    selectedYear ? `Bowling Rankings · ${selectedYear}` : "Bowling Rankings",
    bowlingRows,
    (item) => `
      <article class="leader-card clickable-card" data-player="${item.player_name}">
        <strong>#${item.rank} ${playerNameLink(item.player_name)}</strong>
        ${rankingStatsHtml(item, "bowling")}
      </article>
    `,
    selectedYear ? `No bowling rankings yet for ${selectedYear}.` : "No bowling rankings yet. Add wicket data from matches or applied archives first."
  );

  const fieldingSection = renderRankingSection(
    selectedYear ? `Fielding Rankings · ${selectedYear}` : "Fielding Rankings",
    fieldingRows,
    (item) => `
      <article class="leader-card clickable-card" data-player="${item.player_name}">
        <strong>#${item.rank} ${playerNameLink(item.player_name)}</strong>
        ${rankingStatsHtml(item, "fielding")}
      </article>
    `,
    selectedYear ? `No fielding rankings yet for ${selectedYear}.` : "No fielding rankings yet. Add catches to player performances first."
  );

  elements.playerLeaderboard.innerHTML = `${battingSection}${bowlingSection}${fieldingSection}`;
}

function renderPreviewCards(rows, emptyMessage, formatter) {
  if (!rows.length) {
    return `<div class="rankings-preview-empty">${emptyMessage}</div>`;
  }
  return rows
    .map((item, index) => formatter(item, index))
    .join("");
}

function renderHomeRankingsPreview() {
  if (!elements.homeRankingsPreview) {
    return;
  }
  const battingRows = (state.dashboard?.batting_rankings || []).slice(0, 3);
  const bowlingRows = (state.dashboard?.bowling_rankings || []).slice(0, 3);
  const fieldingRows = (state.dashboard?.fielding_rankings || []).slice(0, 3);
  elements.homeRankingsPreview.innerHTML = `
    <article class="summary-card rankings-preview-card">
      <span>🏏 Batting</span>
      <div class="rankings-preview-list">
        ${renderPreviewCards(battingRows, "No batting rankings yet.", (item) => `
          <div class="rankings-preview-item">
            <strong>${item.rank === 1 ? '<span class="preview-trophy" title="Top Batter" aria-label="Top Batter">🏆</span>' : ""}#${item.rank} ${playerNameLink(item.player_name)}</strong>
            ${rankingStatsHtml(item, "batting")}
          </div>
      `)}
      </div>
    </article>
    <article class="summary-card rankings-preview-card">
      <span>🔴 Bowling</span>
      <div class="rankings-preview-list">
        ${renderPreviewCards(bowlingRows, "No bowling rankings yet.", (item) => `
          <div class="rankings-preview-item">
            <strong>${item.rank === 1 ? '<span class="preview-trophy" title="Top Bowler" aria-label="Top Bowler">🏆</span>' : ""}#${item.rank} ${playerNameLink(item.player_name)}</strong>
            ${rankingStatsHtml(item, "bowling")}
          </div>
      `)}
      </div>
    </article>
    <article class="summary-card rankings-preview-card">
      <span>🧢 Fielding</span>
      <div class="rankings-preview-list">
        ${renderPreviewCards(fieldingRows, "No fielding rankings yet.", (item) => `
          <div class="rankings-preview-item">
            <strong>${item.rank === 1 ? '<span class="preview-trophy" title="Top Fielder" aria-label="Top Fielder">🏆</span>' : ""}#${item.rank} ${playerNameLink(item.player_name)}</strong>
            ${rankingStatsHtml(item, "fielding")}
          </div>
      `)}
      </div>
    </article>
  `;
}

function viewerIsMemberOfSelectedClub(dashboard = state.dashboard || {}) {
  const selectedClubId = String(state.selectedFocusClubId || dashboard?.focus_club?.id || dashboard?.club?.id || "").trim();
  const viewerClubIds = new Set([
    state.viewerAuth?.user?.current_club_id,
    state.viewerAuth?.user?.primary_club_id,
    dashboard?.viewer_profile?.primary_club_id,
  ].map((value) => String(value || "").trim()).filter(Boolean));
  return !selectedClubId || viewerClubIds.has(selectedClubId);
}

function renderHomeAvailabilityPreview() {
  if (!elements.homeAvailabilityPreview) {
    return;
  }
  const match = currentMatch() || state.dashboard?.upcoming_match || {};
  const memberCount = Array.isArray(state.dashboard?.members) ? state.dashboard.members.length : 0;
  const statuses = Object.values(match.availability_statuses || {}).map((value) => String(value || "").toLowerCase());
  const available = statuses.filter((status) => status === "available").length;
  const maybe = statuses.filter((status) => status === "maybe").length;
  const unavailable = statuses.filter((status) => status === "unavailable").length;
  const responded = available + maybe + unavailable;
  const noResponse = Math.max(0, memberCount - responded);
  elements.homeAvailabilityPreview.innerHTML = `
    <article class="summary-card rankings-preview-card">
      <span>Available for ${match.date_label || "next match"}</span>
      <strong>${available}/${memberCount || responded}</strong>
      <p>Players marked available before the match date</p>
    </article>
    <article class="summary-card rankings-preview-card">
      <span>Maybe</span>
      <strong>${maybe}</strong>
      <p>Players who are uncertain or pending</p>
    </article>
    <article class="summary-card rankings-preview-card">
      <span>Unavailable / No response</span>
      <strong>${unavailable + noResponse}</strong>
      <p>Players not ready for selection yet</p>
    </article>
  `;
}

function currentViewerProfilePayload(selectedSeasonYear = state.selectedSeasonYear || "") {
  return {
    display_name: elements.viewerDisplayNameInput.value.trim() || state.dashboard?.viewer_profile?.display_name || "",
    mobile: elements.viewerMobileInput.value.trim() || state.dashboard?.viewer_profile?.mobile || "",
    email: elements.viewerEmailInput.value.trim() || state.dashboard?.viewer_profile?.email || "",
    primary_club_id: elements.primaryClubSelect.value || state.dashboard?.viewer_profile?.primary_club_id || "",
    selected_season_year: selectedSeasonYear || state.dashboard?.selected_season_year || "",
  };
}

function setLiveSeasonMode(isLiveSeason, selectedYear) {
  dashboardDebug("Live season mode updated.", {
    isLiveSeason,
    selectedYear: selectedYear || "",
  });
  const lockedMessage = `Viewing ${selectedYear} season. Live scheduling, scoring, availability, and commentary are disabled for historical seasons.`;
  const activeMessage = `Viewing ${selectedYear} season. Live scheduling, scoring, availability, and commentary are enabled.`;
  document.querySelectorAll("[data-live-only]").forEach((section) => {
    section.hidden = !isLiveSeason;
    section.classList.toggle("live-locked", !isLiveSeason);
    section.dataset.liveMode = isLiveSeason ? "live" : "historical";
    const controls = section.querySelectorAll("input, select, textarea, button");
    controls.forEach((control) => {
      if (isLiveSeason) {
        control.disabled = false;
      } else if (!control.closest(".archive-toolbar") && !control.closest(".archive-list") && !control.closest(".archive-scorecards")) {
        control.disabled = true;
      }
    });
    let note = section.querySelector(".mode-note");
    if (!note) {
      note = document.createElement("p");
      note.className = "mode-note";
      section.querySelector(".panel-head")?.insertAdjacentElement("afterend", note);
    }
    note.textContent = isLiveSeason ? activeMessage : lockedMessage;
  });
}

function getArchiveOpponentName(archive, focusClubName) {
  const directOpponent = String(archive.draft_scorecard?.opponent || archive.opponent || "").trim();
  if (directOpponent) {
    return directOpponent;
  }

  const liveSummary = String(archive.draft_scorecard?.live_summary || archive.extracted_summary || archive.raw_extracted_text || "").trim();
  const match = /Batting team:\s*([^|]+)\|[^|]*\|?\s*Bowling team:\s*([^|]+)/i.exec(liveSummary);
  if (match) {
    const battingTeam = match[1].trim();
    const bowlingTeam = match[2].trim();
    const focus = String(focusClubName || "").trim();
    if (focus && battingTeam.toLowerCase() === focus.toLowerCase()) return bowlingTeam;
    if (focus && bowlingTeam.toLowerCase() === focus.toLowerCase()) return battingTeam;
    return bowlingTeam || battingTeam;
  }

  const filename = String(archive.file_name || "").trim();
  const fileMatch = /_(.+?)_vs_(.+?)(?:_|\.json|$)/i.exec(filename);
  if (fileMatch) {
    const teamA = fileMatch[1].replace(/[-_]/g, " ").trim();
    const teamB = fileMatch[2].replace(/[-_]/g, " ").trim();
    const focus = String(focusClubName || "").trim().toLowerCase();
    if (focus && teamA.toLowerCase().includes(focus)) return teamB;
    if (focus && teamB.toLowerCase().includes(focus)) return teamA;
    return teamB || teamA;
  }

  const clubName = String(archive.club_name || "").trim();
  if (clubName) {
    return clubName;
  }
  return "last match";
}

function getHistoricalSeasonSummary(dashboard) {
  const archives = Array.isArray(dashboard.archive_uploads) ? dashboard.archive_uploads : [];
  const archiveCount = archives.length;
  const latestArchive = archives
    .filter((archive) => archive.archive_date || archive.scorecard_date || archive.created_at)
    .sort((a, b) => {
      const aDate = new Date(a.archive_date || a.scorecard_date || a.created_at || "");
      const bDate = new Date(b.archive_date || b.scorecard_date || b.created_at || "");
      return bDate - aDate;
    })[0];
  if (!latestArchive) {
    return {
      headline: archiveCount ? `Historical season · ${archiveCount} archive${archiveCount === 1 ? "" : "s"}` : "Historical season view",
      details: archiveCount ? `${archiveCount} archived scorecard${archiveCount === 1 ? "" : "s"}` : "No archived match scorecards found for this season.",
    };
  }
  const focusClubName = dashboard.focus_club?.name || dashboard.club?.name || "";
  const opponent = getArchiveOpponentName(latestArchive, focusClubName);
  const result =
    latestArchive.draft_scorecard?.result ||
    latestArchive.extracted_summary ||
    latestArchive.draft_scorecard?.live_summary ||
    latestArchive.status ||
    "";
  const reducedResult = String(result).split("\n")[0].trim();
  return {
    headline: opponent ? `Last Match: vs ${opponent}` : "Last Match",
    details: reducedResult || `${archiveCount} archived scorecard${archiveCount === 1 ? "" : "s"}`,
  };
}

function getPlayerAvailabilitySummary(playerName) {
  return state.dashboard.availability_board.find((row) => playerNameMatches(row.player_name, playerName));
}

function getPlayerSeasonProfile(playerName) {
  const members = state.dashboard.members || state.dashboard.all_members || [];
  const player = findMemberByName(playerName);
  const selectedYear = String(state.selectedSeasonYear || state.dashboard?.selected_season_year || state.dashboard?.default_season_year || "").trim();
  const combinedRecords = state.dashboard.combined_player_stats || state.dashboard.all_combined_player_stats || [];
  const combinedRecord =
    combinedRecords.find((item) => playerNameMatches(item.player_name, playerName)) ||
    combinedRecords.find((item) => playerNameMatches(item.full_name, playerName)) ||
    {
      batting_average: 0,
      strike_rate: 0,
      batting_innings: 0,
      outs: 0,
    };
  const membershipSummary = playerMembershipSummary(player || {});
  const clubIdSet = new Set((membershipSummary.clubMemberships || []).map((club) => club.club_id).filter(Boolean));
  const clubNameSet = new Set((membershipSummary.clubMemberships || []).map((club) => club.club_name).filter(Boolean));
  const pendingRecords = selectedYear ? (state.dashboard.player_pending_stats || []) : (state.dashboard.all_player_pending_stats || []);
  const pending =
    pendingRecords.find((item) => playerNameMatches(item.player_name, playerName)) ||
    pendingRecords.find((item) => playerNameMatches(item.full_name, playerName)) ||
    {
    player_name: playerName,
    runs: 0,
    wickets: 0,
    catches: 0,
    matches: 0,
    sources: [],
    };
  const allFixtures = state.dashboard.all_fixtures || state.dashboard.fixtures || [];
  const seasonFixtures = selectedYear ? allFixtures.filter((match) => fixtureSeasonYear(match) === selectedYear) : allFixtures;
  const relevantFixtures = membershipSummary.clubMemberships.length
    ? seasonFixtures.filter((match) => {
        const matchClubId = match.club_id || match.details?.club_id || "";
        const matchClubName = match.club_name || match.details?.club_name || "";
        return (matchClubId && clubIdSet.has(matchClubId)) || (matchClubName && clubNameSet.has(matchClubName));
      })
    : seasonFixtures;
  const appearances = [];
  let runs = 0;
  let balls = 0;
  let wickets = 0;
  let catches = 0;
  let fours = 0;
  let sixes = 0;
  let matchesAvailable = 0;
  let matchesMaybe = 0;
  let matchesUnavailable = 0;
  let matchesNoResponse = 0;
  const fixtureSortValue = (value) => {
    const parsed = Date.parse(value || "");
    return Number.isFinite(parsed) ? parsed : 0;
  };

  relevantFixtures.forEach((match) => {
    const entries = (match.performances || []).filter((item) => playerNameMatches(item.player_name, playerName));
    const availabilityStatus = match.availability_statuses?.[playerName] || "no response";
    if (availabilityStatus === "available") {
      matchesAvailable += 1;
    } else if (availabilityStatus === "maybe") {
      matchesMaybe += 1;
    } else if (availabilityStatus === "unavailable") {
      matchesUnavailable += 1;
    } else {
      matchesNoResponse += 1;
    }
    const totals = entries.reduce(
      (acc, item) => {
        acc.runs += Number(item.runs || 0);
        acc.balls += Number(item.balls || 0);
        acc.wickets += Number(item.wickets || 0);
        acc.catches += Number(item.catches || 0);
        acc.fours += Number(item.fours || 0);
        acc.sixes += Number(item.sixes || 0);
        return acc;
      },
      { runs: 0, balls: 0, wickets: 0, catches: 0, fours: 0, sixes: 0 }
    );
    runs += totals.runs;
    balls += totals.balls;
    wickets += totals.wickets;
    catches += totals.catches;
    fours += totals.fours;
    sixes += totals.sixes;
    appearances.push({
      matchId: match.id,
      player_name: player.name,
      clubName: match.club_name || match.details?.club_name || state.dashboard.focus_club?.name || state.dashboard.club?.name || "Club",
      date: match.date || "",
      dateLabel: match.date_label,
      dateSort: fixtureSortValue(match.date),
      opponent: match.opponent,
      status: match.status,
      result: match.scorecard.result || match.result || "TBD",
      availability: availabilityStatus,
      played: entries.length > 0,
      ...totals,
      notes: entries.map((item) => item.notes).filter(Boolean).join(" · "),
    });
  });
  appearances.sort((a, b) => b.dateSort - a.dateSort || b.matchId.localeCompare(a.matchId));
  const playedAppearances = appearances.filter((item) => item.played);
  const upcomingGames = appearances
    .filter((item) => String(item.status || "").toLowerCase() === "scheduled" && item.dateSort >= fixtureSortValue(new Date().toISOString().slice(0, 10)))
    .slice()
    .sort((a, b) => a.dateSort - b.dateSort || a.matchId.localeCompare(b.matchId))
    .slice(0, 5);
  const lastGame = playedAppearances[0] || null;
  const seasonRuns = Number(combinedRecord.runs || runs || 0);
  const seasonBalls = Number(combinedRecord.balls || balls || 0);
  const seasonWickets = Number(combinedRecord.wickets || wickets || 0);
  const seasonCatches = Number(combinedRecord.catches || catches || 0);
  const seasonFours = Number(combinedRecord.fours || fours || 0);
  const seasonSixes = Number(combinedRecord.sixes || sixes || 0);
  const seasonMatches = Number(combinedRecord.matches || appearances.length || 0);
  const seasonBattingInnings = Number(combinedRecord.batting_innings || appearances.length || 0);

  const clubRankings = membershipSummary.clubMemberships.map((club) => {
    const rankingBundle = state.dashboard.club_rankings?.[club.club_name] || {};
    return {
      club_name: club.club_name,
      teams: club.teams || [],
      batting: clubRankForPlayer(rankingBundle, playerName, "batting_rankings"),
      bowling: clubRankForPlayer(rankingBundle, playerName, "bowling_rankings"),
      fielding: clubRankForPlayer(rankingBundle, playerName, "fielding_rankings"),
    };
  });
  const availability = {
    matches_available: matchesAvailable,
    matches_maybe: matchesMaybe,
    matches_unavailable: matchesUnavailable,
    matches_no_response: matchesNoResponse,
    matches_total: relevantFixtures.length,
  };

  return {
    player,
    availability,
    memberships: membershipSummary,
    clubRankings,
    pending,
    appearances,
    upcomingGames,
    lastGame,
    totals: {
      runs: seasonRuns,
      balls: seasonBalls,
      wickets: seasonWickets,
      catches: seasonCatches,
      fours: seasonFours,
      sixes: seasonSixes,
      innings: seasonBattingInnings,
      battingAverage: formatMetric(combinedRecord.batting_average || 0),
      strikeRate: formatMetric(combinedRecord.strike_rate || 0),
      storedRuns: seasonRuns,
      storedMatches: seasonMatches,
      matchesAvailable,
      matchesMaybe,
      matchesUnavailable,
      matchesNoResponse,
    },
  };
}

function renderPlayerProfile() {
  const player = currentPlayer();
  if (!player) {
    return;
  }
  syncPlayerEditForm(player);
  const profile = getPlayerSeasonProfile(player.name);
  const displayName = player.full_name ? `${player.name} (${player.full_name})` : player.name;
  const availability = profile.availability;
  const clubsLabel = profile.memberships.clubMemberships.length
    ? profile.memberships.clubMemberships.map((club) => club.club_name).join(", ")
    : "No club memberships stored";
  const teamsLabel = profile.memberships.teamNames.length
    ? profile.memberships.teamNames.join(", ")
    : player.team_name || "No teams stored";
  const clubRankingCards = profile.clubRankings.length
    ? profile.clubRankings
        .map((club) => {
          const battingLabel = club.batting ? `#${club.batting.rank} batting` : "No batting rank yet";
          const bowlingLabel = club.bowling ? `#${club.bowling.rank} bowling` : "No bowling rank yet";
          const fieldingLabel = club.fielding ? `#${club.fielding.rank} fielding` : "No fielding rank yet";
          return `
            <article class="summary-card">
              <span>${club.club_name}</span>
              <strong>${battingLabel}</strong>
              <p>${bowlingLabel} · ${fieldingLabel}</p>
              <small>${(club.teams || []).join(", ") || "No teams mapped"}</small>
            </article>
          `;
        })
        .join("")
    : `<article class="summary-card"><span>Club Rankings</span><strong>No club memberships yet</strong><p>Add team memberships from one or more clubs to see club-specific rankings here.</p></article>`;

  elements.playerIdentity.innerHTML = `
    <article class="player-hero">
      <div class="player-hero-main">
        <div class="avatar-fallback profile-avatar">${player.picture}</div>
        <div>
          <h3>${playerNameLink(player.name, { member: player, label: displayName })}</h3> · ${player.age || "TBD"} years</p>
          <p>${player.batting_style || "Batting style TBD"} / ${player.bowling_style || "Bowling style TBD"}</p>
          <small>Role: ${player.role || "Player"}</small>
          <small>Mobile: ${player.phone || "No mobile stored"}</small>
          <small>Email: ${player.email || "No email stored"}</small>
          <small>Clubs: ${clubsLabel}</small>
          <small>Teams: ${teamsLabel}</small>
          ${(player.aliases || []).length ? `<small>Aliases: ${(player.aliases || []).join(", ")}</small>` : ""}
          <small>${player.notes || "No extra profile notes yet."}</small>
        </div>
      </div>
      <div class="player-hero-meta">
        <span class="fixture-badge">${availability ? availability.matches_available : 0} available matches</span>
        <button class="secondary-button" type="button" data-follow-player="${player.name}" data-following="${isPlayerFollowed(player.name) ? "false" : "true"}">${isPlayerFollowed(player.name) ? "Unfollow player" : "Follow player"}</button>
      </div>
    </article>
  `;

  elements.playerSeasonSummary.innerHTML = `
    ${clubRankingCards}
    <article class="summary-card"><span>Clubs</span><strong>${profile.memberships.clubMemberships.length}</strong><p>${profile.memberships.clubMemberships.length ? "All linked clubs are included below" : "No club memberships stored"}</p></article>
    <article class="summary-card"><span>Stored Runs</span><strong>${profile.totals.storedRuns}</strong><p>${profile.appearances.filter((item) => item.played).length} played fixtures · ${profile.pending.sources.length} reviewed archive scorecards</p></article>
    <article class="summary-card"><span>Confirmed Runs</span><strong>${profile.totals.runs}</strong></article>
    <article class="summary-card"><span>Batting Average</span><strong>${profile.totals.battingAverage}</strong></article>
    <article class="summary-card"><span>Balls</span><strong>${profile.totals.balls}</strong></article>
    <article class="summary-card"><span>Strike Rate</span><strong>${profile.totals.strikeRate}</strong></article>
    <article class="summary-card"><span>Confirmed Wickets</span><strong>${profile.totals.wickets}</strong></article>
    <article class="summary-card"><span>Confirmed Catches</span><strong>${profile.totals.catches}</strong></article>
    <article class="summary-card"><span>Boundaries</span><strong>${profile.totals.fours}x4 · ${profile.totals.sixes}x6</strong></article>
    <article class="summary-card"><span>Scored Matches</span><strong>${profile.totals.innings}</strong></article>
    <article class="summary-card"><span>Historical Archive Runs</span><strong>${profile.pending.sources.length}</strong><p>${profile.pending.runs || 0} runs from reviewed archive scorecards</p></article>
    <article class="summary-card"><span>Availability</span><strong>${availability ? `${availability.matches_available} yes / ${availability.matches_unavailable} no / ${availability.matches_no_response || 0} no response` : "n/a"}</strong></article>
  `;

  const lastGameLabel = profile.lastGame
    ? `${profile.lastGame.clubName} · ${profile.lastGame.dateLabel} vs ${profile.lastGame.opponent}`
    : "No played fixtures stored yet";
  const lastGameDetails = profile.lastGame
    ? `${profile.lastGame.runs} runs · ${profile.lastGame.wickets} wickets · ${profile.lastGame.catches} catches · ${profile.lastGame.result}`
    : "This will populate once the player appears in a saved match.";
  const playedAppearances = (profile.appearances || []).filter((item) => item.played);
  elements.playerCareerSnapshot.innerHTML = `
    <article class="summary-card"><span>Last Game</span><strong>${lastGameLabel}</strong><p>${lastGameDetails}</p></article>
    <article class="summary-card"><span>Involvement</span><strong>${playedAppearances.length} played fixtures</strong><p>${profile.totals.runs} runs · ${profile.totals.wickets} wickets · ${profile.totals.catches} catches across ${profile.memberships.clubMemberships.length} clubs</p></article>
  `;

  elements.playerPendingHistory.innerHTML = renderLimitedCollection(profile.pending.sources || [], {
    key: `player-pending-${player.name}`,
    emptyMessage: `<p class="empty-state">No reviewed historical archive scores are stored for ${displayName} right now.</p>`,
    renderItem: (item) => `
      <article class="history-card pending-card">
        <div>
          <strong>${item.file_name}</strong>
          <p>${item.runs} runs${item.balls ? ` off ${item.balls}` : ""} · ${item.wickets} wickets · ${item.catches} catches</p>
          <small>${item.notes || "OCR suggested score from archive"}</small>
        </div>
        <div class="history-side">
          <span class="status-pill maybe">${item.confidence || "low"}</span>
          <small>Stored as reviewed historical archive data</small>
        </div>
      </article>
    `,
  });

  const seenArchiveKeys = new Set();
  const archiveHistoryRows = [];
  for (const archive of (state.dashboard.all_archive_uploads || state.dashboard.archive_uploads || []))
    {
      const archiveKey = [
        archive?.family_key || "",
        archive?.id || "",
        archive?.archive_id || "",
        archive?.file_hash || "",
        archive?.archive_date || archive?.date || "",
        archive?.club_id || "",
        archive?.club_name || "",
      ]
        .map((value) => String(value || "").trim().toLowerCase())
        .filter(Boolean)
        .join("|");
      if (archiveKey && seenArchiveKeys.has(archiveKey)) {
        continue;
      }
      if (archiveKey) {
        seenArchiveKeys.add(archiveKey);
      }
      const archiveDate = String(archive.archive_date || archive.scorecard_date || archive.photo_taken_at || archive.date || "");
      const archiveDateLabel = archiveDate || "Unknown date";
      const archiveStatus = String(archive.status || "").trim().toLowerCase();
      if (archiveStatus.startsWith("pending")) {
        continue;
      }
      const archiveRowsByKey = new Map();
      const pushArchiveRow = (item, fallbackNotes = "") => {
        if (!playerNameMatches(item.player_name, player.name)) {
          return;
        }
        const row = {
          dateLabel: archiveDateLabel,
          date: archiveDate,
          dateSort: Date.parse(archiveDate || "") || 0,
          source: "archive",
          clubName: archive.club_name || focusClubName() || "Club",
          opponent:
            archive.match?.teams?.team_2 ||
            archive.opponent ||
            archive.draft_scorecard?.opponent ||
            "TBD",
          runs: Number(item.runs || 0),
          balls: Number(item.balls || 0),
          wickets: Number(item.wickets || 0),
          catches: Number(item.catches || 0),
          player_name: String(item.player_name || "").trim().toLowerCase(),
          result: archive.validation?.expected_result || archive.draft_scorecard?.result || archive.status || "Archive review",
          availability: "reviewed",
          notes: item.notes || fallbackNotes || archive.status || "Reviewed archive scorecard",
        };
        const rowKey = [
          row.date,
          row.clubName,
          row.opponent,
          row.player_name,
        ]
          .map((value) => String(value || "").trim().toLowerCase())
          .join("|");
        if (!archiveRowsByKey.has(rowKey)) {
          archiveRowsByKey.set(rowKey, row);
        }
      };
      const suggestedRows = (archive.suggested_performances || []).filter((item) =>
        playerNameMatches(item?.player_name || "", player.name)
      );
      if (suggestedRows.length) {
        for (const item of suggestedRows) {
          pushArchiveRow(item, archive.status || "Reviewed archive scorecard");
        }
      } else {
        const templateRows = (() => {
          try {
            const template = archive.review_template_json ? JSON.parse(archive.review_template_json) : null;
            const innings = Array.isArray(template?.innings) ? template.innings : [];
            return innings.flatMap((inning) => {
              const batting = Array.isArray(inning?.batting) ? inning.batting : [];
              return batting
                .filter((item) => playerNameMatches(item?.player?.name || item?.player_name || "", player.name))
                .map((item) => ({
                  player_name: item?.player?.name || item?.player_name || "",
                  runs: Number(item?.runs || 0),
                  balls: Number(item?.balls || 0),
                  wickets: Number(item?.wickets || 0),
                  catches: Number(item?.catches || 0),
                  notes: "Verified archive scorecard",
                }));
            });
          } catch (err) {
            return [];
          }
        })();
        for (const item of templateRows) {
          pushArchiveRow(item, archive.status || "Verified archive scorecard");
        }
      }
      archiveHistoryRows.push(...archiveRowsByKey.values());
    }
  archiveHistoryRows.sort(
    (a, b) => (b.dateSort || Date.parse(b.date || "") || 0) - (a.dateSort || Date.parse(a.date || "") || 0)
  );
  elements.playerMatchHistory.innerHTML = renderLimitedCollection(archiveHistoryRows, {
    key: `player-history-${player.name}`,
    emptyMessage: `<p class="empty-state">No reviewed archive scorecards found yet for ${displayName}.</p>`,
    renderItem: (item) => `
      <article class="history-card">
        <div>
          <strong>${item.dateLabel || item.date || "--"} · ${item.clubName || "--"} vs ${item.opponent || "--"}</strong>
          <p>${item.runs ?? 0} runs off ${item.balls ?? 0} · ${item.wickets ?? 0} wickets · ${item.catches ?? 0} catches</p>
          <small>${item.result || item.notes || item.status || ""}</small>
        </div>
        <div class="history-side">
          <span class="status-pill neutral">reviewed</span>
          <small>${item.notes || item.status || ""}</small>
        </div>
      </article>
    `,
  });

  const combinedPerformanceRows = archiveHistoryRows.length
    ? archiveHistoryRows
        .map((item) => `
            <tr>
              <td>${item.dateLabel || item.date || "--"}</td>
              <td>${item.source || "--"}</td>
              <td>${item.clubName || "--"}</td>
              <td>${item.opponent || "--"}</td>
              <td>${item.runs ?? 0}</td>
              <td>${item.balls ?? 0}</td>
              <td>${item.wickets ?? 0}</td>
              <td>${item.catches ?? 0}</td>
              <td>
                <div class="table-cell-stack">
                  <span class="status-pill neutral">reviewed</span>
                  <small>${item.result || item.notes || item.status || ""}</small>
                </div>
              </td>
            </tr>
          `)
        .join("")
    : `<tr><td colspan="9"><p class="empty-state">No reviewed archive scorecards found yet for ${displayName}.</p></td></tr>`;

  if (elements.performancePlayerIdentity) {
    elements.performancePlayerIdentity.innerHTML = elements.playerIdentity?.innerHTML || "";
  }
  if (elements.performancePlayerMatchHistory) {
    elements.performancePlayerMatchHistory.innerHTML = combinedPerformanceRows;
  }
  if (elements.performancePlayerMemberships) {
    elements.performancePlayerMemberships.innerHTML = elements.playerMemberships?.innerHTML || "";
  }
}

function renderArchive(uploads) {
  const filtered = filteredArchiveUploads(uploads);
  renderArchiveSearchSummary(filtered.length, uploads.length);
  elements.archiveList.innerHTML = renderLimitedCollection(filtered, {
    key: `archive-list-${elements.archiveSearchInput.value.trim()}-${elements.archiveDateInput.value}-${elements.archiveYearSelect.value}`,
    emptyMessage: `<p class="empty-state">${uploads.length ? "No archive scorecards match the current date, year, or player filters." : "No uploaded scorecard images yet."}</p>`,
    renderItem: (item) => `
      <article class="archive-card">
        <div>
          <strong>${item.file_name}</strong>
          <p>Status: ${archiveReviewStatus(item)}</p>
          <small>${item.season || ARCHIVE_SEASON_LABEL} · ${item.created_at}</small>
        </div>
        ${item.preview_url ? `<a class="inline-link" href="${item.preview_url}" target="_blank" rel="noreferrer">Open image</a>` : ""}
      </article>
    `,
  });
}

function archiveReviewPayload(item) {
  const draft = item.draft_scorecard || {};
  const suggested = item.suggested_performances || [];
  const heartlakeRuns = Number(draft.heartlake_runs || 0);
  const heartlakeWickets = Number(draft.heartlake_wickets || 0);
  const heartlakeOvers = draft.heartlake_overs ? Number(draft.heartlake_overs) : null;
  const extrasMatch = (draft.live_summary || item.extracted_summary || "").match(/Extras:\s*(\d+)/i);
  const extrasTotal = extrasMatch ? Number(extrasMatch[1]) : null;
  return {
    match: {
      format: "limited_overs",
      teams: {
        batting: focusClubShortName(),
        bowling: state.dashboard.fixtures.find((match) => match.id === item.match_id)?.opponent || "Opponent",
      },
      innings: [
        {
          inning_number: 1,
          batting_team: focusClubShortName(),
          total_runs: heartlakeRuns || null,
          wickets: Number.isFinite(heartlakeWickets) ? heartlakeWickets : null,
          overs: heartlakeOvers,
          extras: {
            byes: null,
            wides: null,
            leg_byes: null,
            no_balls: null,
            penalty: null,
            total: extrasTotal,
          },
          batting: suggested.map((entry) => ({
            name: entry.player_name,
            runs: Number(entry.runs || 0),
            balls: entry.balls ? Number(entry.balls) : null,
            fours: Number(entry.fours || 0),
            sixes: Number(entry.sixes || 0),
            dismissal: {
              type: null,
              bowler: null,
            },
            notes: entry.notes || "",
            confidence: entry.confidence || "",
          })),
          did_not_bat: [],
          fall_of_wickets: [],
        },
      ],
    },
  };
}

function archiveReviewTable(item) {
  const suggested = item.suggested_performances || [];
  if (!suggested.length) {
    return `<p class="empty-state">No batting rows extracted yet for review.</p>`;
  }
  return `
    <div class="review-table-wrap">
      <table class="review-table">
        <thead>
          <tr>
            <th>Player</th>
            <th>Runs</th>
            <th>Balls</th>
            <th>Source</th>
          </tr>
        </thead>
        <tbody>
          ${suggested
            .map(
              (entry) => `
                <tr>
                  <td>${playerNameLink(entry.player_name)}</td>
                  <td>${entry.runs || 0}</td>
                  <td>${entry.balls || "--"}</td>
                  <td>${entry.confidence || entry.source || "review"}</td>
                </tr>
              `
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderDuplicates(duplicates) {
  elements.duplicateList.innerHTML = renderLimitedCollection(duplicates, {
    key: "duplicate-list",
    emptyMessage: `<p class="empty-state">No duplicate scorecards waiting for manual review.</p>`,
    renderItem: (item) => `
      <article class="archive-card">
        <div>
          <strong>${item.duplicate_file_name}</strong>
          <p>${item.reason}. Original: ${item.original_file_name}</p>
          <small>${item.status} · ${item.created_at}</small>
        </div>
        <div class="review-links">
          ${item.original_review_url ? `<a class="inline-link" href="${item.original_review_url}" target="_blank" rel="noreferrer">Open original</a>` : ""}
          ${item.duplicate_review_url ? `<a class="inline-link" href="${item.duplicate_review_url}" target="_blank" rel="noreferrer">Open duplicate</a>` : ""}
        </div>
      </article>
    `,
  });
}

function renderArchiveScorecards(uploads) {
  const filtered = filteredArchiveUploads(uploads);
  elements.archiveScorecards.innerHTML = renderLimitedCollection(filtered, {
    key: `archive-scorecards-${elements.archiveSearchInput.value.trim()}-${elements.archiveDateInput.value}-${elements.archiveYearSelect.value}`,
    emptyMessage: `<p class="empty-state">${uploads.length ? "No extracted scorecards match the current archive filters." : "No extracted scorecards are available yet."}</p>`,
    renderItem: (item) => {
          return `
            <article class="scorecard-card">
              <div class="scorecard-head">
                <div>
                  <strong>${item.file_name}</strong>
                  <p>${item.file_name} · ${item.season || ARCHIVE_SEASON_LABEL}</p>
                  <small>Archive date: ${archiveDateLabel(item) || "Unknown"}</small>
                </div>
                <span class="status-pill ${archiveReviewStatus(item) === "Approved" ? "yes" : "maybe"}">${archiveReviewStatus(item)}</span>
              </div>
              <p class="scorecard-result">${archiveReviewStatus(item) === "Approved" ? "Stored in the database" : "Waiting for admin review"}</p>
              <div class="scorecard-notes">
                <small>${item.created_at}</small>
              </div>
            </article>
          `;
        },
  });
}

function dashboardArchiveUploads(dashboard = state.dashboard) {
  if (!dashboard) {
    return [];
  }
  return dashboard.archive_uploads || [];
}

function loadArchiveIntoEditor(archiveId) {
  dashboardDebug("Loading archive into editor.", { archiveId: archiveId || "" });
  const upload = dashboardArchiveUploads().find((item) => item.id === archiveId);
  if (!upload) {
    dashboardDebug("Archive not found for editor load.", { archiveId: archiveId || "" });
    return;
  }
  elements.archiveSelect.value = archiveId;
  elements.archiveImportSelect.value = archiveId;
  syncArchiveDraft();
  if (upload.match_id && state.dashboard.fixtures.some((match) => match.id === upload.match_id)) {
    state.selectedMatchId = upload.match_id;
    renderDashboard(state.dashboard);
    elements.archiveSelect.value = archiveId;
    elements.archiveImportSelect.value = archiveId;
    syncArchiveDraft();
  }
  elements.archiveApplyForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderTeamPageInto(targets = {}) {
  const teamSummaryEl = targets.teamSummary || elements.teamSummary;
  const teamRosterEl = targets.teamRoster || elements.teamRoster;
  const teamPlayerScoresEl = targets.teamPlayerScores || elements.teamPlayerScores;
  const team = currentTeam();
  if (!team) {
    return;
  }
  const clubName = focusClubName();
  const clubRankingBundle = state.dashboard.club_rankings?.[clubName] || {};
  const rosterRows = clubRankingBundle.player_stats || [];
  const playerMap = new Map((state.dashboard.members || []).map((member) => [member.name, member]));
  const roster = rosterRows.map((item) => playerMap.get(item.player_name) || {
    name: item.player_name,
    full_name: "",
    picture: item.player_name ? item.player_name.slice(0, 2).toUpperCase() : "PL",
    role: "Player",
    age: "",
    jersey_number: "",
    batting_style: "",
    bowling_style: "",
    notes: "",
    team_name: clubName,
  });
  const scoreRows = rosterRows;
  const pendingMap = Object.fromEntries((state.dashboard.player_pending_stats || []).map((item) => [item.player_name, item]));
  const fixtureInfo = state.dashboard.visiting_teams.find((item) => item.name === team.name);

  if (teamSummaryEl) {
    teamSummaryEl.innerHTML = `
    <article class="summary-card"><span>Team</span><strong>${team.display_name || team.name}</strong></article>
    <article class="summary-card"><span>Roster Size</span><strong>${roster.length}</strong></article>
    <article class="summary-card"><span>Fixtures</span><strong>${team.name === clubName ? state.dashboard.summary.fixture_count : fixtureInfo?.fixture_count || 0}</strong></article>
    <article class="summary-card"><span>Top Scorer</span><strong>${scoreRows[0]?.player_name ? '<span class="preview-trophy" title="Top Batter" aria-label="Top Batter">🏆</span>' : ""}${scoreRows[0]?.player_name || "TBD"}</strong><p>${scoreRows[0]?.runs || 0} runs</p></article>
  `;
  }
  if (teamRosterEl) {
    teamRosterEl.innerHTML = renderLimitedCollection(roster, {
    key: `team-roster-${team.name}`,
    emptyMessage: `<p class="empty-state">No players are stored for ${team.display_name || team.name} yet.</p>`,
    renderItem: (member) => {
          const displayName = member.full_name ? `${member.name} (${member.full_name})` : member.name;
          const stats =
            state.dashboard.combined_player_stats.find((item) => playerNameMatches(item.player_name, member.name)) ||
            state.dashboard.combined_player_stats.find((item) => playerNameMatches(item.full_name, member.name)) || {
            runs: 0,
            wickets: 0,
            catches: 0,
            matches: 0,
          };
          const pending =
            pendingMap[member.name] ||
            pendingMap[member.full_name] ||
            pendingMap[(member.aliases || [])[0]] ||
            { runs: 0, matches: 0 };
          const confirmedRuns = Number(stats.runs || 0);
          const archiveRuns = Number(pending.runs || 0);
          return `
            <article class="member-card clickable-card" data-player="${member.name}">
              ${member.picture_url ? `<img class="avatar-image" src="${member.picture_url}" alt="${member.name}" />` : `<div class="avatar-fallback">${member.picture}</div>`}
              <div>
                <h3>${playerNameLink(member.name, { member, label: displayName })}</h3>
                <p>${member.role}</p>
                <p class="member-stats">${confirmedRuns} confirmed runs · ${stats.wickets} wickets · ${stats.matches} applied matches</p>
                <small>${archiveRuns ? `${confirmedRuns} confirmed + ${archiveRuns} reviewed historical archive runs` : `${confirmedRuns} confirmed runs`}</small>
                <small>${member.notes || "No profile notes yet."}</small>
              </div>
            </article>
          `;
        },
  });
  }
  if (teamPlayerScoresEl) {
    teamPlayerScoresEl.innerHTML = renderLimitedCollection(scoreRows, {
    key: `team-scores-${team.name}`,
    emptyMessage: `<p class="empty-state">No player score entries are stored yet for ${team.display_name || team.name}.</p>`,
    renderItem: (item) => {
            const pending = pendingMap[item.player_name] || { runs: 0, matches: 0 };
            const confirmedRuns = Number(item.runs || 0);
            const archiveRuns = Number(pending.runs || 0);
            return `
              <article class="leader-card clickable-card" data-player="${item.player_name}">
                <strong>${playerNameLink(item.player_name)}</strong>
                <p>${item.matches} applied matches</p>
                <p>${confirmedRuns} confirmed runs · ${item.wickets} wickets · ${item.catches} catches</p>
                <small>${archiveRuns ? `${confirmedRuns} confirmed + ${archiveRuns} reviewed historical archive runs` : `${confirmedRuns} confirmed runs`}</small>
              </article>
            `;
          },
  });
  }
}

function renderTeamPage() {
  renderTeamPageInto();
}

function renderPerformanceTeamPage() {
  renderTeamPageInto({
    teamSummary: elements.performanceTeamSummary,
    teamRoster: elements.performanceTeamRoster,
    teamPlayerScores: elements.performanceTeamPlayerScores,
  });
}

function syncArchiveDraft() {
  const uploadId = elements.archiveSelect.value;
  const upload = dashboardArchiveUploads().find((item) => item.id === uploadId);
  if (!upload) return;
  const draft = upload.draft_scorecard || {};
  elements.archiveCricketClubAppRunsInput.value = draft.heartlake_runs || "";
  elements.archiveCricketClubAppWicketsInput.value = draft.heartlake_wickets || "";
  elements.archiveCricketClubAppOversInput.value = draft.heartlake_overs || "";
  elements.archiveOpponentRunsInput.value = draft.opponent_runs || "";
  elements.archiveOpponentWicketsInput.value = draft.opponent_wickets || "";
  elements.archiveOpponentOversInput.value = draft.opponent_overs || "";
  elements.archiveResultInput.value = draft.result || "";
  if (!elements.archiveSourceNoteInput.value) {
    elements.archiveSourceNoteInput.value = `Recovered from archive OCR for ${upload.file_name}`;
  }
  elements.archiveImportSelect.value = uploadId;
}

function updateWhatsappLink(match) {
  if (!elements.whatsappLink || !state.dashboard?.club) {
    return;
  }
  const selectedLineup = selectedPlayingXiNames(match);
  const text = encodeURIComponent(
    `${state.dashboard.focus_club?.name || state.dashboard.club?.name || "Club"} update: ${match.date_label} vs ${match.opponent}. Status: ${match.status}. Available players: ${(match.availability || []).join(", ") || "none yet"}.` +
      (selectedLineup.length ? ` Selected XI: ${selectedLineup.join(", ")}.` : "") +
      " Please update availability in the dashboard."
  );
  elements.whatsappLink.href = `https://wa.me/${state.dashboard.club.whatsapp_number}?text=${text}`;
}

function renderDashboard(dashboard) {
  dashboardDebug("Rendering dashboard.", {
    focusClub: dashboard?.focus_club?.name || dashboard?.club?.name || "",
    members: Array.isArray(dashboard?.members) ? dashboard.members.length : 0,
    fixtures: Array.isArray(dashboard?.fixtures) ? dashboard.fixtures.length : 0,
    archives: Array.isArray(dashboard?.archive_uploads) ? dashboard.archive_uploads.length : 0,
  });
  if (dashboard && dashboard.upcoming_match && !dashboard.upcoming_match.id) {
    dashboard.upcoming_match = null; // a club with no fixtures sends {}: treat it as "no upcoming match"
  }
  state.dashboard = dashboard;
  syncUserBadge(dashboard?.user || state.viewerAuth?.user || null);
  syncAdminOnlyElements(dashboard?.user || state.viewerAuth?.user || null);
  const roles = effectiveViewerRoles();
  const role = effectiveViewerRole();
  state.isAdmin = roles.includes("superadmin") || role === "superadmin";
  state.canManageOtherAvailability = canManageOtherAvailability();
  state.canManageLineupSelection = canManageLineupSelection();
  syncFixtureManagerVisibility();
  if (elements.uploadForm) elements.uploadForm.hidden = !state.isAdmin;
  if (elements.resetScoresButton) elements.resetScoresButton.hidden = !state.isAdmin;
  if (elements.archiveImportForm) elements.archiveImportForm.hidden = !state.isAdmin;
  if (elements.archiveApplyForm) elements.archiveApplyForm.hidden = !state.isAdmin;
  state.selectedFocusClubId = state.selectedFocusClubId || dashboard.focus_club?.id || dashboard.viewer_profile?.primary_club_id || "";
  if (state.selectedFocusClubId) {
    window.sessionStorage.setItem("cricketClubAppPrimaryClubId", state.selectedFocusClubId);
  }
  const currentYear = String(new Date().getFullYear());
  const activeWidget = String(document.body?.dataset?.dashboardWidget || "overview");
  const dashboardHeroPanel = document.querySelector(".dashboard-hero-panel");
  if (dashboardHeroPanel) {
    dashboardHeroPanel.hidden = activeWidget !== "overview";
  }
  const dashboardSelectedYear = normalizeStoredSeasonYear(
    dashboard.selected_season_year || dashboard.default_season_year || dashboard.default_ranking_year || ""
  );
  const storedSelectedYear = normalizeStoredSeasonYear(state.selectedSeasonYear || getStoredSeasonYear());
  state.selectedSeasonYear = activeWidget === "archive"
    ? (storedSelectedYear || dashboardSelectedYear || currentYear)
    : activeWidget === "performance"
      ? (dashboardSelectedYear || currentYear)
      : currentYear;
  persistSelectedSeasonYear(state.selectedSeasonYear);
  const normalizedSelectedYear = normalizeSeasonYear(state.selectedSeasonYear || currentYear);
  const isLiveSeason = normalizedSelectedYear === currentYear;
  setLiveSeasonMode(isLiveSeason, state.selectedSeasonYear || currentYear);
  syncClubBadge(currentDashboardClubName(dashboard));
  const memberNameForViewer = getViewerMemberNameFromAuth() || viewerMemberName(dashboard);
  const viewerPlayerName = memberNameForViewer || dashboard.members[0]?.name || null;
  const selectedPlayerStillMatchesViewer =
    normalizePlayerName(state.selectedPlayerName || "") === normalizePlayerName(viewerPlayerName || "");
  if (
    !state.dashboardBootstrapped ||
    !state.selectedPlayerName ||
    !dashboard.members.some((member) => member.name === state.selectedPlayerName) ||
    !selectedPlayerStillMatchesViewer
  ) {
    state.selectedPlayerName = viewerPlayerName;
  }
  const availabilityPlayerStillMatchesViewer =
    normalizePlayerName(state.selectedAvailabilityPlayerName || "") === normalizePlayerName(viewerPlayerName || "");
  if (
    !state.dashboardBootstrapped ||
    !state.selectedAvailabilityPlayerName ||
    !dashboard.members.some((member) => member.name === state.selectedAvailabilityPlayerName) ||
    !availabilityPlayerStillMatchesViewer
  ) {
    state.selectedAvailabilityPlayerName = state.canManageOtherAvailability
      ? (state.selectedPlayerName || viewerPlayerName)
      : (viewerPlayerName || state.selectedPlayerName || dashboard.members[0]?.name || null);
  }
  if (!state.canManageOtherAvailability) {
    state.selectedAvailabilityPlayerName = viewerPlayerName || state.selectedPlayerName || dashboard.members[0]?.name || null;
  }
  if (!state.selectedTeamName || !dashboard.teams.some((team) => team.name === state.selectedTeamName)) {
    state.selectedTeamName = dashboard.teams[0]?.name || null;
  }
  populateRankingYearSelect(dashboard);
  const shouldRenderMatchCenter = ["overview", "schedule", "match-center", "scoring", "commentary"].includes(activeWidget);
  const shouldRenderScheduleWorkflow = ["overview", "schedule", "match-center", "scoring", "commentary"].includes(activeWidget);

  if (shouldRenderMatchCenter) {
    const selectedMatch = state.selectedMatchId
      ? dashboard.fixtures.find((match) => match.id === state.selectedMatchId)
      : null;
    const selectedMatchIsValid = Boolean(selectedMatch);
    const preferredMatch = dashboard.upcoming_match || null;
    const selectedMatchIsPast = Boolean(selectedMatch && isPastFixture(selectedMatch));
    const canReviewPastScorecard = selectedMatchIsPast && canEditMatchScorecard(selectedMatch);
    const selectedMatchIsCompleted = isCompletedFixture(selectedMatch);
    const shouldPreferDashboardMatch =
      preferredMatch?.id &&
      (
        !selectedMatchIsValid ||
        ((selectedMatchIsPast || selectedMatchIsCompleted) && !canReviewPastScorecard) ||
        (!canReviewPastScorecard && selectedMatch && preferredMatch.id !== selectedMatch.id && isLaterFixture(preferredMatch, selectedMatch))
      );
    if (shouldPreferDashboardMatch) {
      state.selectedMatchId = dashboard.upcoming_match.id;
    }
    const match = currentMatch();
    renderSelectedMatch(match);
    renderDashboardMatchHero(match, dashboard);
    renderDashboardLivePreview(match);
    renderPlayingXiSection(match);
    renderFormValues(match);
    renderScorebook(match);
    updateWhatsappLink(match);
  }
  syncScoringLinkTargets(dashboard);

  if (activeWidget === "overview") {
    const landingNextMatch =
      (dashboard.landing_upcoming_matches || []).find((item) => isUpcomingFixture(item)) ||
      nextScheduledFixture(dashboard.fixtures) ||
      {};
    const selectedYear = state.selectedSeasonYear || currentYear;
    const totalFixtures = dashboard.summary?.fixture_count ?? (dashboard.fixtures || []).length;
    // Dec 5 2026 (Amit: "Fixtures : 17, Played: 19, Pending: 0"): Season mode counts this season's fixtures only;
    // Played used to add every uploaded scorecard (and a scored match with its uploaded card twice).
    const playedMatches = dashboard.summary?.season_fixtures_played ?? dashboard.summary?.matches_played ?? 0;
    const pendingMatches = dashboard.summary?.season_fixtures_pending ?? Math.max(0, totalFixtures - playedMatches);
    const upcomingAvailability = Array.isArray(landingNextMatch.availability) ? landingNextMatch.availability.length : 0;
    const totalPlayers = (dashboard.members || []).length;
    const visibleArchiveUploads = dashboardArchiveUploads(dashboard);
    if (elements.clubRosterLabel) {
      elements.clubRosterLabel.textContent = `${totalPlayers} members`;
    }
    if (elements.availabilityLabel) {
      elements.availabilityLabel.textContent = totalPlayers
        ? `${upcomingAvailability}/${totalPlayers} available`
        : `${upcomingAvailability} available`;
    }
    if (isLiveSeason) {
      if (elements.nextMatchLabelTitle) {
        elements.nextMatchLabelTitle.textContent = "Next Match";
      }
      if (elements.nextMatchLabel) {
        elements.nextMatchLabel.textContent = landingNextMatch.date_label
          ? `${landingNextMatch.date_label} vs ${landingNextMatch.opponent}`
          : "No upcoming match";
      }
      if (elements.seasonModeLabel) {
        elements.seasonModeLabel.textContent = `Fixtures : ${totalFixtures}, Played: ${playedMatches}, Pending: ${pendingMatches}`;
      }
    } else {
      if (elements.nextMatchLabelTitle) {
        elements.nextMatchLabelTitle.textContent = "Last Match";
      }
      const historicalSummary = getHistoricalSeasonSummary(dashboard);
      if (elements.nextMatchLabel) {
        elements.nextMatchLabel.textContent = historicalSummary.headline;
      }
      if (elements.seasonModeLabel) {
        elements.seasonModeLabel.textContent = historicalSummary.details;
      }
    }
    if (elements.scorecardLabel) {
      // Dec 5 2026 (Amit: "Scorecards shows 15 for 19 matches"): the matches played that have a scorecard (an
      // uploaded card or a live-scored scorebook), out of the matches played (a game counted once)
      const withCard = dashboard.summary?.matches_with_scorecard;
      const played = Number(dashboard.summary?.matches_played ?? 0);
      if (withCard !== undefined && withCard !== null) {
        elements.scorecardLabel.textContent = String(withCard);
        if (elements.scorecardHint) {
          const missing = Math.max(0, played - Number(withCard));
          elements.scorecardHint.textContent = played
            ? `of ${played} match${played === 1 ? "" : "es"} played${missing ? ` · ${missing} without a scorecard` : ""}`
            : "";
        }
      } else {
        elements.scorecardLabel.textContent = String(
          dashboard.summary?.archive_file_count ?? dashboard.summary?.archive_count ?? visibleArchiveUploads.length ?? 0
        );
      }
    }
    elements.uploadSeason.value = elements.uploadSeason.value || ARCHIVE_SEASON_LABEL;
    renderViewerProfile(dashboard);
    updateViewerPlayerSnapshot(dashboard);
    populateMatchSelects(dashboard.fixtures);
    populatePlayerSelects(dashboard.members, dashboard.all_members || dashboard.members || []);
    if (!state.canManageOtherAvailability && elements.availabilityPlayerSelect) {
      elements.availabilityPlayerSelect.hidden = true;
      elements.availabilityPlayerSelect.disabled = true;
      elements.availabilityPlayerSelect.value = currentSignedInMemberName(dashboard) || dashboard.members[0]?.name || "";
    }
    populateTeamSelect(dashboard.teams || []);
    populateArchiveSelect(visibleArchiveUploads);
    populateArchiveYearSelect(visibleArchiveUploads);
    if (!elements.archiveSourceNoteInput.value) {
      elements.archiveSourceNoteInput.value = "Offline scorecard sync";
    }
    renderSummary(dashboard.summary, visibleArchiveUploads.length);
    renderSchedule(dashboard.fixtures);
    renderScheduleFixtureEditor(dashboard.fixtures);
    renderVisitingTeams(dashboard.visiting_teams);
    renderAvailabilityMatrix(dashboard.availability_board, dashboard.fixtures);
    renderHomeRankingsPreview();
    if (elements.homeRankingsPreview) {
      const showPlayerProfile = viewerIsMemberOfSelectedClub(dashboard) || state.isAdmin;
      const playerProfileButton = elements.homeRankingsPreview.closest(".panel")?.querySelector('a[href="/profile"], a[href="/player-profile"]');
      if (playerProfileButton) {
        playerProfileButton.hidden = !showPlayerProfile;
      }
    }
    if (elements.homeAvailabilityPreview) {
      const availabilityButton = elements.homeAvailabilityPreview.closest(".panel")?.querySelector('a[href="/player-availability"]');
      if (availabilityButton) {
        availabilityButton.hidden = false;
      }
    }
    if (elements.summaryGrid) {
      const fixtureEditorButton = document.querySelector('a[href="/season-setup"]');
      if (fixtureEditorButton) {
        fixtureEditorButton.hidden = !canManageFixtures();
      }
    }
    renderHomeAvailabilityPreview();
    renderAvailabilityFixtureEditor(dashboard.fixtures);
    renderArchive(visibleArchiveUploads);
    renderLandingRecentScorecards(visibleArchiveUploads);
    renderDuplicates(dashboard.duplicate_uploads || []);
    renderArchiveScorecards(visibleArchiveUploads);
    syncArchiveDraft();
    renderMembers(dashboard.members);
    renderLeaderboard();
    renderPerformancePlayerResults();
    renderPerformanceTeamPage();
    renderPlayerProfile();
    renderTeamPage();
  } else if (shouldRenderScheduleWorkflow) {
    populateMatchSelects(dashboard.fixtures);
    renderSchedule(dashboard.fixtures);
    renderScheduleFixtureEditor(dashboard.fixtures);
    renderVisitingTeams(dashboard.visiting_teams);
    renderAvailabilityMatrix(dashboard.availability_board, dashboard.fixtures);
    renderMembers(dashboard.members);
    renderLeaderboard();
    renderPerformancePlayerResults();
    renderPerformanceTeamPage();
    renderPlayerProfile();
    renderTeamPage();
  } else if (activeWidget === "archive") {
    const visibleArchiveUploads = dashboardArchiveUploads(dashboard);
    populateArchiveSelect(visibleArchiveUploads);
    populateArchiveYearSelect(visibleArchiveUploads);
    if (!elements.archiveSourceNoteInput.value) {
      elements.archiveSourceNoteInput.value = "Offline scorecard sync";
    }
    renderArchive(visibleArchiveUploads);
    renderLandingRecentScorecards(visibleArchiveUploads);
    renderDuplicates(dashboard.duplicate_uploads || []);
    renderArchiveScorecards(visibleArchiveUploads);
    syncArchiveDraft();
  } else if (activeWidget === "performance" || activeWidget === "player-profile") {
    populatePlayerSelects(dashboard.members, dashboard.all_members || dashboard.members || []);
    renderPlayerProfile();
    renderTeamPage();
    renderLeaderboard();
    renderPerformancePlayerResults();
    renderPerformanceTeamPage();
  } else {
    renderPlayerProfile();
    renderTeamPage();
    renderLeaderboard();
    renderPerformancePlayerResults();
    renderPerformanceTeamPage();
  }
}

async function loadDashboard({ showCached = true } = {}) {
  dashboardDebug("Loading dashboard for selected club.", {
    selectedClubId: state.selectedFocusClubId || "",
    selectedSeasonYear: state.selectedSeasonYear || "",
  });
  try {
    state.viewerAuth = await window.CricketClubAppPages.authMe();
    const nextViewerSignature = [
      state.viewerAuth?.user?.member_id || "",
      state.viewerAuth?.user?.viewer_member_name || "",
      state.viewerAuth?.user?.current_club_id || state.viewerAuth?.user?.primary_club_id || "",
    ].join("|");
    if (state.viewerAuthSignature && state.viewerAuthSignature !== nextViewerSignature) {
      state.selectedPlayerName = null;
      state.selectedAvailabilityPlayerName = null;
      state.selectedTeamName = null;
      state.dashboardBootstrapped = false;
    }
    state.viewerAuthSignature = nextViewerSignature;
    dashboardDebug("Signed in user loaded.", {
      hasUser: Boolean(state.viewerAuth?.user),
      role: state.viewerAuth?.user?.effective_role || state.viewerAuth?.user?.role || "",
    });
    syncUserBadge(state.viewerAuth?.user || state.dashboard?.user || null);
    syncClubBadge(
      state.viewerAuth?.user?.current_club_name ||
      state.viewerAuth?.user?.primary_club_name ||
      ""
    );
    syncAdminOnlyElements(state.viewerAuth?.user || null);
    window.CricketClubAppPages?.renderSharedBottomNav?.(state.viewerAuth?.user || null);
  } catch {
    state.viewerAuth = null;
    dashboardDebug("Signed in user could not be loaded yet.");
    syncClubBadge("");
    syncAdminOnlyElements(null);
  }
  if (!state.dashboardBootstrapped) {
    const sessionClubId = String(
      state.viewerAuth?.user?.current_club_id ||
      state.viewerAuth?.user?.primary_club_id ||
      ""
    ).trim();
    if (!state.selectedFocusClubId && sessionClubId) {
      state.selectedFocusClubId = sessionClubId;
      dashboardDebug("Initial club resolved from signed-in session.", {
        selectedClubId: sessionClubId,
        role: state.viewerAuth?.user?.effective_role || state.viewerAuth?.user?.role || "",
      });
    }
    if (!normalizeStoredSeasonYear(state.selectedSeasonYear)) {
      state.selectedSeasonYear = normalizeStoredSeasonYear(getStoredSeasonYear()) || "";
    }
  }
  const queryParams = new URLSearchParams();
  if (state.selectedFocusClubId) {
    queryParams.set("focus_club_id", state.selectedFocusClubId);
  }
  const currentYear = String(new Date().getFullYear());
  const seasonYear = String(state.selectedSeasonYear || currentYear).trim();
  if (seasonYear) {
    const statsPage = document.body?.dataset?.dashboardWidget === "performance";
    queryParams.set("selected_season_year", statsPage && seasonYear === currentYear ? "auto" : seasonYear);
  }
  const query = queryParams.toString() ? `?${queryParams.toString()}` : "";
  const applyDashboard = (dashboard) => {
  if (dashboard) {
    dashboardDebug("Dashboard loaded.", {
      focusClub: dashboard.focus_club?.name || dashboard.club?.name || "",
      members: Array.isArray(dashboard.members) ? dashboard.members.length : 0,
      fixtures: Array.isArray(dashboard.fixtures) ? dashboard.fixtures.length : 0,
      archives: Array.isArray(dashboard.archive_uploads) ? dashboard.archive_uploads.length : 0,
    });
    try {
      if (!state.dashboardBootstrapped) {
        const viewerMemberId = String(
          state.viewerAuth?.user?.member_id ||
          dashboard?.user?.member_id ||
          ""
        ).trim();
        const viewerMemberName = String(
          state.viewerAuth?.user?.viewer_member_name ||
          dashboard?.user?.viewer_member_name ||
          ""
        ).trim();
        if (viewerMemberName) {
          state.selectedPlayerName = viewerMemberName;
          state.selectedAvailabilityPlayerName = viewerMemberName;
        }
        const viewerMember =
          (viewerMemberId && (dashboard.all_members || dashboard.members || []).find((member) => String(member.id || "") === viewerMemberId)) ||
          (viewerMemberName && (dashboard.all_members || dashboard.members || []).find((member) => normalizePlayerName(member.name) === normalizePlayerName(viewerMemberName))) ||
          null;
        if (viewerMember?.name) {
          state.selectedPlayerName = viewerMember.name;
          state.selectedAvailabilityPlayerName = viewerMember.name;
        }
      }
      renderDashboard(dashboard);
      void refreshLlmStatusBadge();
      state.dashboardBootstrapped = true;
    } catch (error) {
      dashboardError("Dashboard render failed.", error);
      setStatus(error.message || "Dashboard could not load.", "error");
    }
  }
  };
  // The Home dashboard is drawn from the last copy at once, then refreshed (multipage.js cachedPageLoad).
  await window.CricketClubAppPages.cachedPageLoad(
    `dashboard${query}`,
    () => runAction(() => getJson(`/api/dashboard${query}`), "", "load dashboard"),
    applyDashboard,
    { showCached }
  );
}

if (elements.activeMatchSelect) {
  elements.activeMatchSelect.addEventListener("change", () => {
    dashboardDebug("Active match changed.", { matchId: elements.activeMatchSelect.value || "" });
    state.selectedMatchId = elements.activeMatchSelect.value;
    renderDashboard(state.dashboard);
  });
}

elements.playerProfileSelect.addEventListener("change", () => {
  dashboardDebug("Player profile changed.", { playerName: elements.playerProfileSelect.value || "" });
  state.selectedPlayerName = elements.playerProfileSelect.value;
  renderDashboard(state.dashboard);
});

elements.teamProfileSelect.addEventListener("change", () => {
  dashboardDebug("Team profile changed.", { teamName: elements.teamProfileSelect.value || "" });
  state.selectedTeamName = elements.teamProfileSelect.value;
  renderDashboard(state.dashboard);
});

if (elements.performanceTeamProfileSelect) {
  elements.performanceTeamProfileSelect.addEventListener("change", () => {
    dashboardDebug("Performance team profile changed.", { teamName: elements.performanceTeamProfileSelect.value || "" });
    state.selectedTeamName = elements.performanceTeamProfileSelect.value;
    renderDashboard(state.dashboard);
  });
}

elements.rankingYearSelect.addEventListener("change", async () => {
  const selectedYear = elements.rankingYearSelect.value || "";
  dashboardDebug("Ranking year changed.", { selectedSeasonYear: selectedYear });
  state.selectedSeasonYear = selectedYear;
  if (selectedYear) {
    persistSelectedSeasonYear(selectedYear);
  }
  if (elements.rankingYearSelect) {
    elements.rankingYearSelect.value = selectedYear;
  }
  setStatus(`Switching to ${selectedYear} season...`, "info");
  try {
    const dashboard = await runAction(
      () => postJson("/api/viewer-profile", currentViewerProfilePayload(selectedYear)),
      `Viewing ${selectedYear} season.`,
      "update ranking year"
    );
    if (dashboard) {
      renderDashboard(dashboard);
    }
  } catch (error) {
    dashboardError("Season switch failed.", error);
    setStatus(error.message || "Something went wrong.", "error");
  }
});

elements.playerSearchInput.addEventListener("input", () => {
  const query = elements.playerSearchInput.value.trim().toLowerCase();
  if (!query) {
    return;
  }
  const match = state.dashboard.members.find((member) => {
    const full = member.full_name || "";
    const aliases = (member.aliases || []).join(" ").toLowerCase();
    return member.name.toLowerCase().includes(query) || full.toLowerCase().includes(query) || aliases.includes(query);
  });
  if (!match) {
    return;
  }
  state.selectedPlayerName = match.name;
  renderDashboard(state.dashboard);
});

elements.viewerProfileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dashboardDebug("Viewer profile form submitted.", {
    primaryClubId: elements.primaryClubSelect.value || "",
    selectedSeasonYear: state.selectedSeasonYear || "",
  });
  const payload = currentViewerProfilePayload(state.selectedSeasonYear);
  const dashboard = await runAction(
    () => postJson("/api/viewer-profile", payload),
    "Primary club and local profile saved.",
    "save viewer profile"
  );
  if (dashboard) {
    renderDashboard(dashboard);
  }
});

elements.primaryClubSelect.addEventListener("change", async () => {
  const selectedOption = elements.primaryClubSelect.selectedOptions?.[0];
  dashboardDebug("Selected club changed.", {
    clubId: elements.primaryClubSelect.value || "",
    clubLabel: selectedOption?.textContent || "",
  });
  const payload = currentViewerProfilePayload(state.selectedSeasonYear);
  const dashboard = await runAction(
    () => postJson("/api/viewer-profile", payload),
    "Primary club updated.",
    "change primary club"
  );
  if (dashboard) {
    dashboardDebug("Selected club saved.", {
      clubId: dashboard?.viewer_profile?.primary_club_id || "",
      clubName: dashboard?.focus_club?.name || dashboard?.club?.name || "",
    });
    renderDashboard(dashboard);
  }
});

if (elements.clubSearchInput) {
  elements.clubSearchInput.addEventListener("input", () => {
    renderClubSearchResults();
  });
}

elements.landingPlayerSearchInput.addEventListener("input", () => {
  renderLandingPlayerResults();
});

if (elements.performancePlayerSearchInput) {
  elements.performancePlayerSearchInput.addEventListener("input", () => {
    renderPerformancePlayerResults();
  });
}

elements.detailsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dashboardDebug("Match details form submitted.", { matchId: state.selectedMatchId || "" });
  const payload = {
    heartlake_captain: elements.captainInput.value,
    venue: elements.venueInput.value,
    match_type: elements.matchTypeInput.value,
    scheduled_time: elements.scheduledTimeInput.value,
    overs: elements.oversInput.value,
    toss_winner: elements.tossWinnerInput.value,
    toss_decision: elements.tossDecisionInput.value,
    weather: elements.weatherInput.value,
    umpires: elements.umpiresInput.value,
    scorer: elements.scorerInput.value,
    whatsapp_thread: elements.whatsappThreadInput.value,
    notes: elements.matchNotesInput.value,
    status: elements.matchStatusInput.value,
  };
  const dashboard = await runAction(
    () => postJson(`/api/matches/${state.selectedMatchId}/details`, payload),
    "Match setup saved.",
    "save match details"
  );
  if (dashboard) renderDashboard(dashboard);
});

elements.scoreForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dashboardDebug("Scorecard form submitted.", { matchId: state.selectedMatchId || "" });
  const payload = {
    heartlake_runs: elements.heartlakeRunsInput.value,
    heartlake_wickets: elements.heartlakeWicketsInput.value,
    heartlake_overs: elements.heartlakeOversInput.value,
    opponent_runs: elements.opponentRunsInput.value,
    opponent_wickets: elements.opponentWicketsInput.value,
    opponent_overs: elements.opponentOversInput.value,
    result: elements.resultInput.value,
    live_summary: elements.liveSummaryInput.value,
  };
  if (!isPastFixture(currentMatch())) {
    payload.status = elements.matchStatusInput.value;
  }
  const dashboard = await runAction(
    () => postJson(`/api/matches/${state.selectedMatchId}/scorecard`, payload),
    "Online scorecard updated.",
    "save live scorecard"
  );
  if (dashboard) renderDashboard(dashboard);
});

elements.deleteIncompleteMatchButton?.addEventListener("click", async () => {
  const match = currentMatch();
  if (!match?.id || !canEditMatchScorecard(match) || isCompletedFixture(match)) {
    setStatus("Only the match captain, club admins, and superadmins can delete incomplete games.", "warning");
    return;
  }
  const clubId = String(match.club_id || state.selectedFocusClubId || state.dashboard?.focus_club?.id || state.dashboard?.club?.id || "");
  if (!clubId) {
    setStatus("The match's club could not be determined.", "error");
    return;
  }
  if (!window.confirm(`Delete incomplete game ${match.date_label || match.date || "selected"} vs ${match.opponent || "Opponent"}?`)) {
    return;
  }
  const deleted = await runAction(
    () => deleteJson(`/api/admin/clubs/${encodeURIComponent(clubId)}/fixtures/${encodeURIComponent(match.id)}`, true),
    "Incomplete game deleted.",
    "delete incomplete game"
  );
  if (deleted) {
    window.location.assign("/dashboard/widgets/match-center");
  }
});

elements.scorebookInningsSelect.addEventListener("change", () => {
  renderScorebook(currentMatch());
});

elements.scorebookSetupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dashboardDebug("Scorebook innings setup submitted.", {
    matchId: state.selectedMatchId || "",
    innings: elements.scorebookInningsSelect.value || "1",
  });
  const batters = Array.from(elements.scorebookBatters.querySelectorAll("[data-batter-slot]")).map((input) => input.value.trim());
  const bowlers = Array.from(elements.scorebookBowlers.querySelectorAll("[data-bowler-slot]")).map((input) => input.value.trim());
  const payload = {
    innings_number: Number(elements.scorebookInningsSelect.value || 1),
    batting_team: elements.scorebookBattingTeamInput.value.trim(),
    bowling_team: elements.scorebookBowlingTeamInput.value.trim(),
    overs_limit: Number(elements.scorebookOversLimitInput.value || 20),
    target_runs: elements.scorebookTargetRunsInput.value ? Number(elements.scorebookTargetRunsInput.value) : null,
    status: elements.scorebookStatusInput.value,
    batters,
    bowlers,
  };
  const dashboard = await runAction(
    () => postJson(`/api/matches/${state.selectedMatchId}/scorebook/setup`, payload),
    "Innings scorebook saved.",
    "save scorebook setup"
  );
  if (dashboard) {
    renderDashboard(dashboard);
  }
});

elements.scorebookBallForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const match = currentMatch();
  if (!matchIsOpenForLiveScoring(match)) {
    setStatus(scorebookMatchLockReason(match), "warning");
    return;
  }
  const shouldAdvance = state.scorebookAutoAdvance;
  state.scorebookAutoAdvance = false;
  dashboardDebug("Scorebook ball submitted.", {
    matchId: state.selectedMatchId || "",
    innings: elements.scorebookInningsSelect.value || "1",
    over: elements.scorebookOverNumberInput.value || "",
    ball: elements.scorebookBallNumberInput.value || "",
  });
  const payload = {
    innings_number: Number(elements.scorebookInningsSelect.value || 1),
    over_number: Number(elements.scorebookOverNumberInput.value || 1),
    ball_number: Number(elements.scorebookBallNumberInput.value || 1),
    striker: elements.scorebookStrikerInput.value.trim(),
    non_striker: elements.scorebookNonStrikerInput.value.trim(),
    bowler: elements.scorebookBowlerInput.value.trim(),
    runs_bat: Number(elements.scorebookRunsBatInput.value || 0),
    extras_type: elements.scorebookExtrasTypeInput.value,
    extras_runs: Number(elements.scorebookExtrasRunsInput.value || 0),
    wicket: elements.scorebookWicketInput.value === "true",
    wicket_type: elements.scorebookWicketTypeInput.value.trim(),
    wicket_player: elements.scorebookWicketPlayerInput.value.trim(),
    fielder: elements.scorebookFielderInput.value.trim(),
    commentary: elements.scorebookBallCommentaryInput.value.trim(),
  };
  const dashboard = await runAction(
    () => postJson(`/api/matches/${state.selectedMatchId}/scorebook/ball`, payload),
    "Delivery logged.",
    "save scorebook ball"
  );
  if (dashboard) {
    renderDashboard(dashboard);
    if (shouldAdvance) {
      applyScorebookDeliveryDefaults(currentScorebookInnings(), { force: true });
      elements.scorebookStrikerInput.focus();
    } else {
      elements.scorebookBallForm.reset();
      applyScorebookDeliveryDefaults(currentScorebookInnings(), { force: true });
    }
  }
});

if (elements.scorebookSaveNextButton) {
  elements.scorebookSaveNextButton.addEventListener("click", () => {
    state.scorebookAutoAdvance = true;
    elements.scorebookBallForm.requestSubmit();
  });
}

document.querySelectorAll("[data-score-quick]").forEach((button) => {
  button.addEventListener("click", () => {
    submitQuickScorebookAction(button.dataset.scoreQuick || "");
  });
});

if (elements.scorebookSwapButton) {
  elements.scorebookSwapButton.addEventListener("click", () => {
    submitQuickScorebookAction("swap");
  });
}

if (elements.scorebookUndoButton) {
  elements.scorebookUndoButton.addEventListener("click", () => {
    submitQuickScorebookAction("undo");
  });
}

async function saveDashboardAvailability() {
  dashboardDebug("Saving availability.", {
    matchId: state.selectedMatchId || "",
    playerName: currentAvailabilityPlayerName() || "",
    status: elements.availabilityStatusSelect.value || "",
  });
  const payload = {
    player_name: currentAvailabilityPlayerName(),
    status: elements.availabilityStatusSelect.value,
    note: elements.availabilityNoteInput.value,
    club_id: state.selectedFocusClubId || currentMatch().club_id || "",
  };
  const dashboard = await runAction(
    () => postJson(`/api/matches/${state.selectedMatchId}/availability`, payload),
    "Availability updated.",
    "save dashboard availability"
  );
  if (dashboard) {
    renderDashboard(dashboard);
    elements.availabilityNoteInput.value = "";
  }
}

async function savePlayingXiSelection() {
  if (!elements.selectedAvailability) return;
  dashboardDebug("Saving playing XI.", {
    matchId: state.selectedMatchId || "",
  });
  const selectedPlayers = Array.from(elements.selectedAvailability.querySelectorAll("input[type=checkbox][name=playing_xi]:checked"))
    .map((input) => input.value.trim())
    .filter(Boolean)
    .slice(0, 11);
  const dashboard = await runAction(
    () =>
      postJson(`/api/matches/${state.selectedMatchId}/lineup`, {
        player_names: selectedPlayers,
        club_id: state.selectedFocusClubId || currentMatch().club_id || "",
      }),
    "Playing XI saved.",
    "save playing xi"
  );
  if (dashboard) {
    renderDashboard(dashboard);
  }
}

function autoFillPlayingXiSelection() {
  if (!elements.selectedAvailability) return;
  dashboardDebug("Auto-filling playing XI.", {
    matchId: state.selectedMatchId || "",
  });
  const eligible = lineupCandidateRows(currentMatch())
    .filter((member) => isEligibleForLineup(member.availability_status))
    .slice(0, 11)
    .map((member) => member.name);
  elements.selectedAvailability.querySelectorAll("input[type=checkbox][name=playing_xi]").forEach((input) => {
    input.checked = eligible.includes(input.value);
  });
  elements.selectedPlayingXiCount.textContent = `${eligible.length}/11 selected`;
}

window.CricketClubAppDashboard = {
  saveDashboardAvailability,
  savePlayingXiSelection,
};

if (elements.scheduleFixtureForm) {
  elements.scheduleFixtureForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!canManageFixtures()) {
      return;
    }
    const clubId = state.selectedFocusClubId || state.dashboard?.focus_club?.id || state.dashboard?.club?.id || "";
    const fixturePayload = {
      club_id: clubId,
      season_year: Number(elements.scheduleFixtureYear.value || new Date().getFullYear()),
      date: elements.scheduleFixtureDate.value,
      date_label: elements.scheduleFixtureDateLabel.value.trim(),
      opponent: elements.scheduleFixtureOpponent.value.trim(),
      venue: elements.scheduleFixtureVenue.value.trim(),
      match_type: elements.scheduleFixtureType.value.trim(),
      scheduled_time: elements.scheduleFixtureTime.value.trim(),
      overs: elements.scheduleFixtureOvers.value.trim(),
    };
    const editingFixtureId = String(elements.scheduleEditingFixtureId.value || "").trim();
    const isEditing = Boolean(editingFixtureId);
    const existingFixture = isEditing ? (state.dashboard?.fixtures || []).find((item) => item.id === editingFixtureId) : null;
    if (existingFixture && isPastFixture(existingFixture) && !canEditPastFixtures()) {
      setStatus("Past fixtures can only be edited by club-admins or superadmins.", "warning");
      return;
    }
    const dashboard = await runAction(
      () =>
        isEditing
          ? putJson(`/api/admin/clubs/${encodeURIComponent(clubId)}/fixtures/${encodeURIComponent(editingFixtureId)}`, fixturePayload, true)
          : postJson("/api/season-setup/fixtures", fixturePayload, true),
      isEditing ? "Fixture updated." : "Fixture created.",
      isEditing ? "update fixture" : "create fixture"
    );
    if (dashboard) {
      renderDashboard(dashboard);
      renderScheduleFixtureEditor(dashboard.fixtures || []);
      elements.scheduleFixtureForm.reset();
      resetScheduleFixtureEditor();
      elements.scheduleFixtureYear.value = String(new Date().getFullYear());
    }
  });
}

if (elements.scheduleFixtureCancelButton) {
  elements.scheduleFixtureCancelButton.addEventListener("click", () => {
    if (elements.scheduleFixtureForm) {
      elements.scheduleFixtureForm.reset();
    }
    resetScheduleFixtureEditor();
    if (elements.scheduleFixtureYear) {
      elements.scheduleFixtureYear.value = String(new Date().getFullYear());
    }
  });
}

elements.availabilityForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await saveDashboardAvailability();
});

document.addEventListener("click", async (event) => {
  const editButton = event.target.closest?.("[data-schedule-fixture-edit]");
  if (editButton) {
    const fixture = state.dashboard?.fixtures?.find((item) => item.id === editButton.dataset.scheduleFixtureEdit);
    if (!fixture) return;
    fillScheduleFixtureEditor(fixture);
    return;
  }
  const deleteButton = event.target.closest?.("[data-schedule-fixture-delete]");
  if (!deleteButton) {
    return;
  }
  if (!canManageFixtures()) {
    return;
  }
  const fixtureId = deleteButton.dataset.scheduleFixtureDelete || "";
  const clubId = state.selectedFocusClubId || state.dashboard?.focus_club?.id || state.dashboard?.club?.id || "";
  if (!fixtureId || !clubId) return;
  const fixture = state.dashboard?.fixtures?.find((item) => item.id === fixtureId);
  if (!fixture) return;
  if (isCompletedFixture(fixture)) {
    setStatus("Completed matches cannot be deleted.", "warning");
    return;
  }
  if (!window.confirm(`Delete incomplete game ${fixture.date_label || fixture.date || "selected"} vs ${fixture.opponent || "Opponent"}?`)) {
    return;
  }
  const dashboard = await runAction(
    () => deleteJson(`/api/admin/clubs/${encodeURIComponent(clubId)}/fixtures/${encodeURIComponent(fixtureId)}`, true),
    "Fixture deleted.",
    "delete fixture"
  );
  if (dashboard) {
    await loadDashboard({ showCached: false });
    if (elements.scheduleFixtureForm) {
      elements.scheduleFixtureForm.reset();
    }
    resetScheduleFixtureEditor();
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest?.("[data-fixture-availability-form]");
  if (!form) return;
  event.preventDefault();
  const playerName = currentAvailabilityPlayerName();
  if (!playerName) {
    return;
  }
  const dashboard = await runAction(
    () =>
      postJson(`/api/matches/${form.dataset.fixtureAvailabilityForm}/availability`, {
        player_name: playerName,
        status: form.elements.status.value,
        note: form.elements.note.value.trim(),
        club_id: state.selectedFocusClubId || currentMatch().club_id || "",
      }),
    "Availability updated."
  );
  if (dashboard) {
    renderDashboard(dashboard);
    if (elements.availabilityNoteInput) {
      elements.availabilityNoteInput.value = "";
    }
  }
});

if (elements.selectedPlayingXiSaveButton) {
  elements.selectedPlayingXiSaveButton.addEventListener("click", async () => {
    await savePlayingXiSelection();
  });
}

if (elements.selectedPlayingXiAutoFillButton) {
  elements.selectedPlayingXiAutoFillButton.addEventListener("click", () => {
    autoFillPlayingXiSelection();
  });
}

async function autoSaveDashboardAvailability() {
  if (!elements.availabilityStatusSelect.value) {
    return;
  }
  await saveDashboardAvailability();
}

elements.availabilityStatusSelect.addEventListener("change", autoSaveDashboardAvailability);
elements.availabilityPlayerSelect.addEventListener("change", () => {
  if (!state.canManageOtherAvailability) {
    return;
  }
  dashboardDebug("Availability player changed.", {
    playerName: elements.availabilityPlayerSelect.value || "",
  });
  state.selectedAvailabilityPlayerName = elements.availabilityPlayerSelect.value || state.selectedAvailabilityPlayerName;
  autoSaveDashboardAvailability();
});

elements.performanceForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dashboardDebug("Performance form submitted.", {
    matchId: state.selectedMatchId || "",
    playerName: elements.performancePlayerSelect.value || "",
  });
  const payload = {
    player_name: elements.performancePlayerSelect.value,
    runs: Number(elements.performanceRunsInput.value || 0),
    balls: Number(elements.performanceBallsInput.value || 0),
    wickets: Number(elements.performanceWicketsInput.value || 0),
    catches: Number(elements.performanceCatchesInput.value || 0),
    fours: Number(elements.performanceFoursInput.value || 0),
    sixes: Number(elements.performanceSixesInput.value || 0),
    notes: elements.performanceNotesInput.value,
    source: "manual",
  };
  const dashboard = await runAction(
    () => postJson(`/api/matches/${state.selectedMatchId}/performances`, payload),
    "Player performance saved.",
    "save player performance"
  );
  if (dashboard) {
    renderDashboard(dashboard);
    elements.performanceForm.reset();
  }
});

elements.commentaryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dashboardDebug("Commentary form submitted.", {
    matchId: state.selectedMatchId || "",
    mode: elements.commentaryMode.value || "",
  });
  const payload = {
    mode: elements.commentaryMode.value,
    text: elements.commentaryText.value,
  };
  const dashboard = await runAction(
    () => postJson(`/api/matches/${state.selectedMatchId}/commentary`, payload),
    "Text and voice scoring saved to the selected match.",
    "save text and voice scoring"
  );
  if (dashboard) {
    renderDashboard(dashboard);
    elements.commentaryText.value = "";
  }
});

elements.memberForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dashboardDebug("Member form submitted.", {
    clubId: state.selectedFocusClubId || state.dashboard?.club?.id || "",
  });
  const form = new FormData(elements.memberForm);
  const payload = Object.fromEntries(form.entries());
  payload.age = Number(payload.age);
  payload.club_id = state.selectedFocusClubId || state.dashboard?.club?.id || "";
  const dashboard = await runAction(() => postJson("/api/members", payload), "Player profile created.", "create player profile");
  if (dashboard) {
    renderDashboard(dashboard);
    elements.memberForm.reset();
  }
});

if (elements.performanceInviteForm) {
  elements.performanceInviteForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    dashboardDebug("Performance invite form submitted.", {
      clubId: state.selectedFocusClubId || state.dashboard?.club?.id || "",
    });
    const payload = {
      name: elements.performanceInviteName.value.trim(),
      full_name: elements.performanceInviteFullName.value.trim(),
      mobile: elements.performanceInviteMobile.value.trim(),
      email: elements.performanceInviteEmail.value.trim(),
      age: Number(elements.performanceInviteAge.value || 0),
      role: elements.performanceInviteRole.value,
      team_name: elements.performanceInviteTeam.value || "Club",
      team_memberships: elements.performanceInviteTeam.value ? [elements.performanceInviteTeam.value] : [],
      club_id: state.selectedFocusClubId || state.dashboard?.club?.id || "",
    };
    if (!payload.name || !payload.mobile || !payload.age) {
      setStatus("Enter a player name, mobile number, and age.", "error");
      return;
    }
    const dashboard = await runAction(() => postJson("/api/members", payload), "Player invited.", "invite player from performance");
    if (dashboard) {
      renderDashboard(dashboard);
      elements.performanceInviteForm.reset();
      elements.performanceInviteTeam.value = state.selectedFocusClubId ? (state.dashboard?.teams || [])[0]?.name || "" : "";
    }
  });
}

elements.playerEditForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dashboardDebug("Player edit form submitted.", {
    playerName: currentPlayer()?.name || "",
  });
  const player = currentPlayer();
  if (!player) {
    setStatus("Choose a player first.", "error");
    return;
  }
  const payload = {
    name: elements.editPlayerName.value.trim(),
    full_name: elements.editPlayerFullName.value.trim(),
    gender: elements.editPlayerGender ? elements.editPlayerGender.value : "",
    aliases: elements.editPlayerAliases.value,
    team_name: elements.editPlayerTeamName.value,
    team_memberships: elements.editPlayerTeamMemberships.value,
    age: elements.editPlayerAge.value ? Number(elements.editPlayerAge.value) : null,
    role: elements.editPlayerRole.value.trim(),
    batting_style: elements.editPlayerBattingStyle.value.trim(),
    bowling_style: elements.editPlayerBowlingStyle.value.trim(),
    jersey_number: elements.editPlayerJerseyNumber.value.trim(),
    phone: elements.editPlayerPhone.value.trim(),
    email: elements.editPlayerEmail.value.trim(),
    picture_url: elements.editPlayerPictureUrl.value.trim(),
    notes: elements.editPlayerNotes.value.trim(),
  };
  const dashboard = await runAction(
    () => postJson(`/api/members/${player.id}`, payload),
    "Player profile updated.",
    "update player profile"
  );
  if (dashboard) {
    const nextName = payload.name || player.name;
    state.selectedPlayerName = dashboard.members.find((member) => member.name === nextName)?.name || nextName;
    renderDashboard(dashboard);
  }
});

elements.memberList.addEventListener("click", (event) => {
  const card = event.target.closest("[data-player]");
  if (!card) return;
  state.selectedPlayerName = card.dataset.player;
  renderDashboard(state.dashboard);
  elements.playerIdentity.scrollIntoView({ behavior: "smooth", block: "start" });
});

elements.teamRoster.addEventListener("click", (event) => {
  const card = event.target.closest("[data-player]");
  if (!card) return;
  state.selectedPlayerName = card.dataset.player;
  renderDashboard(state.dashboard);
  elements.playerIdentity.scrollIntoView({ behavior: "smooth", block: "start" });
});

elements.playerLeaderboard.addEventListener("click", (event) => {
  const card = event.target.closest("[data-player]");
  if (!card) return;
  state.selectedPlayerName = card.dataset.player;
  renderDashboard(state.dashboard);
  elements.playerIdentity.scrollIntoView({ behavior: "smooth", block: "start" });
});

elements.teamPlayerScores.addEventListener("click", (event) => {
  const card = event.target.closest("[data-player]");
  if (!card) return;
  state.selectedPlayerName = card.dataset.player;
  renderDashboard(state.dashboard);
  elements.playerIdentity.scrollIntoView({ behavior: "smooth", block: "start" });
});

elements.scheduleBoard.addEventListener("click", (event) => {
  const card = event.target.closest("[data-match]");
  if (!card) return;
  openMatchAvailability(card.dataset.match);
});

elements.landingMatches.addEventListener("click", (event) => {
  const card = event.target.closest("[data-match]");
  if (!card) return;
  openMatchAvailability(card.dataset.match);
});

if (elements.dashboardMatchHero) {
  elements.dashboardMatchHero.addEventListener("click", (event) => {
    const card = event.target.closest("[data-match-open]");
    if (!card) return;
    openMatchAvailability(card.dataset.matchOpen);
  });
}

elements.uploadForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dashboardDebug("Scorecard upload form submitted.", {
    matchId: state.selectedMatchId || "",
    clubId: state.selectedFocusClubId || "",
    fileName: elements.uploadFile.files[0]?.name || "",
    season: elements.uploadSeason.value || "",
  });
  const file = elements.uploadFile.files[0];
  if (!file) {
    setStatus("Choose a scorecard image first.", "error");
    return;
  }
  const body = new FormData();
  body.append("file", file);
  if (state.selectedMatchId) {
    body.append("match_id", state.selectedMatchId);
  }
  body.append("season", elements.uploadSeason.value);
  body.append("focus_club_id", state.selectedFocusClubId || "");
  const data = await runAction(
    async () => {
      dashboardDebug("Uploading scorecard image.", {
        fileName: file.name || "",
        clubId: state.selectedFocusClubId || "",
      });
      setStatus("Uploading scorecard image...", "info");
      const token = window.localStorage.getItem("cricketClubAppAuthToken") || getCookieValue("cricketClubAppAuthToken") || "";
      const headers = token ? { "X-Auth-Token": token } : {};
      const response = await fetch("/api/scorecards/upload", {
        method: "POST",
        headers,
        body,
      });
      const text = await response.text();
      let payload = null;
      if (text.trim()) {
        try {
          payload = JSON.parse(text);
        } catch {
          payload = { message: text };
        }
      }
      if (!response.ok) {
        throw new Error((payload && (payload.detail || payload.message)) || text.trim() || "Upload failed.");
      }
      return payload;
    },
    "",
    "upload scorecard"
  );
  if (data?.dashboard) {
    renderDashboard(data.dashboard);
    elements.uploadForm.reset();
    elements.uploadSeason.value = "";
    setStatus(data.message || "Scorecard image processed.", "success");
  }
});

for (const eventName of ["input", "change"]) {
  elements.archiveSearchInput.addEventListener(eventName, () => {
    dashboardDebug("Archive search filter changed.", {
      search: elements.archiveSearchInput.value || "",
      date: elements.archiveDateInput.value || "",
      year: elements.archiveYearSelect.value || "",
    });
    const uploads = dashboardArchiveUploads();
    renderArchive(uploads);
    renderArchiveScorecards(uploads);
  });
  elements.archiveDateInput.addEventListener(eventName, () => {
    dashboardDebug("Archive date filter changed.", {
      search: elements.archiveSearchInput.value || "",
      date: elements.archiveDateInput.value || "",
      year: elements.archiveYearSelect.value || "",
    });
    const uploads = dashboardArchiveUploads();
    renderArchive(uploads);
    renderArchiveScorecards(uploads);
  });
  elements.archiveYearSelect.addEventListener(eventName, () => {
    dashboardDebug("Archive year filter changed.", {
      search: elements.archiveSearchInput.value || "",
      date: elements.archiveDateInput.value || "",
      year: elements.archiveYearSelect.value || "",
    });
    const uploads = dashboardArchiveUploads();
    renderArchive(uploads);
    renderArchiveScorecards(uploads);
  });
}

elements.archiveClearFilters.addEventListener("click", () => {
  dashboardDebug("Archive filters cleared.");
  elements.archiveSearchInput.value = "";
  elements.archiveDateInput.value = "";
  elements.archiveYearSelect.value = "";
  const uploads = dashboardArchiveUploads();
  renderArchive(uploads);
  renderArchiveScorecards(uploads);
});

elements.resetScoresButton.addEventListener("click", async () => {
  dashboardDebug("Reset scores requested.");
  const data = await runAction(
    () => postJson("/api/archive/reset-scores", {}),
    "",
    "reset archive scores"
  );
  if (data?.dashboard) {
    renderDashboard(data.dashboard);
    setStatus(data.message, "success");
  }
});

elements.archiveSelect.addEventListener("change", syncArchiveDraft);
elements.archiveImportSelect.addEventListener("change", () => {
  const archiveId = elements.archiveImportSelect.value;
  if (!archiveId) return;
  elements.archiveSelect.value = archiveId;
  syncArchiveDraft();
});

elements.archiveImportForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dashboardDebug("Archive import form submitted.", {
    archiveId: elements.archiveImportSelect.value || "",
    textLength: elements.archiveImportText.value.trim().length,
  });
  if (!elements.archiveImportSelect.value) {
    setStatus("Choose an archive scorecard first.", "error");
    return;
  }
  const text = elements.archiveImportText.value.trim();
  if (!text) {
    setStatus("Paste the extracted scorecard text or JSON first.", "error");
    return;
  }
  const data = await runAction(
    () =>
      postJson(clubScopedApi(`/api/archive/${elements.archiveImportSelect.value}/import-extraction`), {
        text,
      }),
    "",
    "import archive extraction"
  );
  if (!data?.dashboard) return;
  renderDashboard(data.dashboard);
  elements.archiveSelect.value = elements.archiveImportSelect.value;
  syncArchiveDraft();
  setStatus(data.message, "success");
});

elements.archiveScorecards.addEventListener("click", (event) => {
  const extractButton = event.target.closest("[data-archive-extract]");
  if (extractButton) {
    dashboardDebug("Archive extract requested.", {
      archiveId: extractButton.dataset.archiveExtract || "",
    });
    runAction(
      () => postJson(clubScopedApi(`/api/archive/${extractButton.dataset.archiveExtract}/extract`), {}),
      "",
      "re-extract archive"
    ).then((data) => {
      if (!data?.dashboard) return;
      renderDashboard(data.dashboard);
      elements.archiveSelect.value = extractButton.dataset.archiveExtract;
      syncArchiveDraft();
      setStatus(data.message, "success");
    });
    return;
  }
  const reviewButton = event.target.closest("[data-archive-review-json]");
  if (reviewButton) {
    dashboardDebug("Archive review payload requested.", {
      archiveId: reviewButton.dataset.archiveReviewJson || "",
    });
    const upload = dashboardArchiveUploads().find((item) => item.id === reviewButton.dataset.archiveReviewJson);
    if (!upload) return;
    elements.archiveImportSelect.value = upload.id;
    elements.archiveSelect.value = upload.id;
    elements.archiveImportText.value = JSON.stringify(archiveReviewPayload(upload), null, 2);
    syncArchiveDraft();
    elements.archiveImportForm.scrollIntoView({ behavior: "smooth", block: "start" });
    setStatus(`Loaded ${upload.file_name} review JSON into the import box.`, "success");
    return;
  }
  const button = event.target.closest("[data-archive-load]");
  if (!button) return;
  dashboardDebug("Archive load requested.", {
    archiveId: button.dataset.archiveLoad || "",
  });
  loadArchiveIntoEditor(button.dataset.archiveLoad);
});

elements.archiveApplyForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dashboardDebug("Archive apply form submitted.", {
    archiveId: elements.archiveSelect.value || "",
    matchId: state.selectedMatchId || "",
  });
  if (!elements.archiveSelect.value) return;
  const payload = {
    match_id: state.selectedMatchId,
    heartlake_runs: elements.archiveCricketClubAppRunsInput.value,
    heartlake_wickets: elements.archiveCricketClubAppWicketsInput.value,
    heartlake_overs: elements.archiveCricketClubAppOversInput.value,
    opponent_runs: elements.archiveOpponentRunsInput.value,
    opponent_wickets: elements.archiveOpponentWicketsInput.value,
    opponent_overs: elements.archiveOpponentOversInput.value,
    result: elements.archiveResultInput.value,
    source_note: elements.archiveSourceNoteInput.value,
  };
  const dashboard = await runAction(
    () => postJson(clubScopedApi(`/api/archive/${elements.archiveSelect.value}/apply`), payload),
    "Archive scorecard applied to the selected match.",
    "apply archive to match"
  );
  if (dashboard) {
    renderDashboard(dashboard);
    elements.archiveSourceNoteInput.value = "";
  }
});

document.addEventListener("click", (event) => {
  const followButton = event.target.closest("[data-follow-player]");
  if (followButton) {
    const playerName = followButton.dataset.followPlayer;
    const following = followButton.dataset.following === "true";
    runAction(
      () => postJson("/api/viewer-profile/follow-player", { player_name: playerName, following }),
      following ? "Player followed." : "Player unfollowed."
    ).then((dashboard) => {
      if (!dashboard) return;
      renderDashboard(dashboard);
    });
    return;
  }
  const playerJump = event.target.closest("[data-player-jump]");
  if (playerJump) {
    state.selectedPlayerName = playerJump.dataset.playerJump;
    renderDashboard(state.dashboard);
    elements.playerIdentity?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const toggle = event.target.closest("[data-list-toggle]");
  if (!toggle) {
    return;
  }
  const key = toggle.dataset.listToggle;
  setListExpanded(key, !isListExpanded(key));
  if (state.dashboard) {
    renderDashboard(state.dashboard);
  }
});

elements.chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = elements.chatInput.value.trim();
  if (!question) return;
  addMessage("user", question);
  elements.chatInput.value = "";
  const history = state.chatHistory.slice(0, -1).map((entry) => ({
    role: String(entry?.role || "").trim(),
    text: normalizeChatMessageText(entry?.text),
  })).filter((entry) => entry.role && entry.text);
  setLlmStatusBadge(LLM_BADGE_STATE.THINKING);
  try {
    const data = await runAction(() =>
      postJson("/api/chat", {
        question,
        session_id: state.chatSessionId,
        history,
        focus_club_id: state.selectedFocusClubId,
      })
    );
    if (data) addMessage("assistant", data.answer, data);
  } finally {
    void refreshLlmStatusBadge();
  }
});

if (elements.clearChatButton) {
  elements.clearChatButton.addEventListener("click", async () => {
    await runAction(() => postJson("/api/llm/cache/clear", {}), "", "clear chat cache");
    resetChatConversation();
    setStatus("Chat history cleared.", "warning");
  });
}

function ensureSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    setStatus("Browser speech-to-text is not available here. You can still paste a transcript manually.", "error");
    return null;
  }
  if (recognition) {
    return recognition;
  }
  recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = "en-CA";
  recognition.onstart = () => {
    recognitionActive = true;
    elements.commentaryMode.value = "voice";
    setStatus("Mic transcription started. Speak and the transcript will appear in the scoring notes box.", "success");
  };
  recognition.onresult = (event) => {
    let transcript = "";
    for (let index = 0; index < event.results.length; index += 1) {
      transcript += event.results[index][0].transcript;
    }
    elements.commentaryText.value = transcript.trim();
    elements.commentaryMode.value = "voice";
  };
  recognition.onerror = () => {
    recognitionActive = false;
    setStatus("Mic transcription hit an error. You can retry or type the scoring notes manually.", "error");
  };
  recognition.onend = () => {
    if (recognitionActive) {
      recognitionActive = false;
      setStatus("Mic transcription stopped.", "info");
    }
  };
  return recognition;
}

elements.startVoiceCommentary.addEventListener("click", () => {
  const instance = ensureSpeechRecognition();
  if (!instance) return;
  recognitionActive = true;
  instance.start();
});

elements.stopVoiceCommentary.addEventListener("click", () => {
  if (!recognition) return;
  recognitionActive = false;
  recognition.stop();
  setStatus("Mic transcription stopped.", "info");
});

restoreChatHistory();
void renderSharedTopbar()
  .then(() => {
    syncActiveNavState();
    setupMobileMenuToggle();
  })
  .catch(() => {
    setupMobileMenuToggle();
  });
loadDashboard();
if (elements.llmStatusBadge) {
  void refreshLlmStatusBadge();
  window.setInterval(() => {
    void refreshLlmStatusBadge();
  }, 60000);
}

})();
