// Dark / light mode + navbar search (site_tools.js). Apply the saved theme right away to avoid a flash.
(function loadSiteTools() {
  try {
    if (localStorage.getItem("cricketClubAppTheme") === "dark") document.documentElement.setAttribute("data-theme", "dark");
  } catch (e) { /* ignore */ }
  // AI Assistant (floating chat + notifications bell) on signed-in pages. See README.md -> "AI Assistant and notifications".
  const loadMuse = () => {
    if (!document.querySelector(".page-topbar") || document.querySelector('script[src^="/assets/muse.js"]')) return;
    const museCss = document.createElement("link");
    museCss.rel = "stylesheet";
    museCss.href = "/assets/muse.css?v=20261117a";
    document.head.appendChild(museCss);
    const museJs = document.createElement("script");
    museJs.src = "/assets/muse.js?v=20261029a";
    document.head.appendChild(museJs);
    // Plans: shows an "Upgrade" pop-up when a paid feature is used. See README.md -> "Subscriptions and plans".
    const gate = document.createElement("script");
    gate.src = "/assets/plan_gate.js?v=20261030f";
    document.head.appendChild(gate);
  };
  // App tour once per account after the first sign-in (README: "Simple menu and app tour").
  const loadTour = () => {
    if (document.querySelector('script[src^="/assets/app_tour.js"]')) return;
    if (!document.querySelector(".page-topbar")) return;
    const tour = document.createElement("script");
    tour.src = "/assets/app_tour.js?v=20261030f";
    document.head.appendChild(tour);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", loadMuse);
    document.addEventListener("DOMContentLoaded", loadTour);
  } else {
    loadMuse();
    loadTour();
  }
  if (document.querySelector('script[src^="/assets/site_tools.js"]')) return;
  const script = document.createElement("script");
  script.src = "/assets/site_tools.js?v=20261204playerprofile";
  document.head.appendChild(script);
})();

(function () {
const TOKEN_KEY = "cricketClubAppAuthToken";
const CLUB_KEY = "cricketClubAppPrimaryClubId";
const SESSION_KEY = "cricketClubAppSessionState";
const USER_BADGE_ID = "userIdentityBadge";
const CLUB_BADGE_ID = "currentClubBadge";
const BOTTOM_NAV_ID = "bottomAppNav";
const ASSISTANT_FAB_ID = "assistantFloatingButton";
// Inside the iPhone / Android app (README "Phone apps"): the app has its own native tabs at the bottom,
// so the website's bottom bar is hidden there. The app adds "CricketCanClubsApp" to the browser's user agent.
(() => {
  if (!/CricketCanClubsApp/.test(navigator.userAgent || "")) return;
  document.documentElement.classList.add("in-app");
  const style = document.createElement("style");
  style.textContent = ".in-app .bottom-app-nav { display: none !important; } .in-app .assistant-fab { bottom: 16px !important; }";
  document.head.appendChild(style);
})();
// Launch mode (README "Launch: everyone on Pro"): no paid plans yet. Oct 29 2026 (Dhruvika): the Plans page is
// shown again (with "free during the launch"); only "Upgrade" links and buttons stay hidden.
(() => {
  if (window.CC_PLAN_CONFIG_LOADED) return;
  window.CC_PLAN_CONFIG_LOADED = true;
  fetch("/api/public/config")
    .then((response) => (response.ok ? response.json() : null))
    .then((config) => {
      if (!config || config.subscriptions) return;
      window.CC_SUBSCRIPTIONS_OFF = true;
      const style = document.createElement("style");
      style.textContent = 'a[href^="/pricing?"], .plan-upgrade-only { display: none !important; }';
      document.head.appendChild(style);
    })
    .catch(() => {});
})();
const SHARED_HEADER_URL = "/assets/shared_header.html?v=20261115a";
const SESSION_ACTIVITY_DEBOUNCE_MS = 1200;
const SESSION_TOUCH_INTERVAL_MS = 60000;
// Soft-launch menu (README: "Simple menu and app tour"). Matches = upcoming games + availability,
// Scorecards = view + upload (Archives merged in). Clubs (pick / switch club) and Stats are in the top menu again (Amit, Oct 19). Profile / Admin live in the account menu.
const SHARED_NAV_ITEMS = [
  { href: "/dashboard", label: "Home" },
  { href: "/clubs", label: "Clubs" },
  { href: "/matches", label: "Matches" },
  { href: "/score", label: "Score" },
  { href: "/scorecards", label: "Scorecards" },
  { href: "/dashboard/widgets/performance", label: "Stats" },
  { href: "/leagues", label: "Leagues" },
  { href: "/pricing", label: "Plans" },
];
// Pages that light up a menu item other than their own address.
const NAV_ALSO = {
  "/matches": ["/player-availability", "/fixtures", "/dashboard/widgets/schedule", "/season-setup"],
  "/scorecards": ["/dashboard/widgets/archive"],
};

let sessionTouchTimer = null;
let sessionTouchInFlight = false;
let sessionLastTouchAt = 0;
let sessionMonitorStarted = false;
let sharedHeaderTemplate = null;
let sharedHeaderTemplateInFlight = null;

function getAuthToken() {
  return window.localStorage.getItem(TOKEN_KEY) || "";
}

function setAuthToken(token) {
  if (getAuthToken() !== (token || "")) clearPageCache();
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
    try {
      window.localStorage.setItem("cricketClubAppLastActivityAt", String(Date.now())); // just signed in = active
    } catch {
      /* ignore */
    }
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

// Page data cache (Nov 11 2026, Amit: Home reloads and is slow when going back and forth). The last copy of a
// page's data is kept in sessionStorage and drawn at once; the fresh copy is then loaded and drawn only if it
// changed. Cleared when the signed-in member changes, so one member's data never shows for another.
const PAGE_CACHE_PREFIX = "cricketClubAppPageCache:";

function clearPageCache() {
  Object.keys(window.sessionStorage)
    .filter((key) => key.startsWith(PAGE_CACHE_PREFIX))
    .forEach((key) => window.sessionStorage.removeItem(key));
}

async function cachedPageLoad(key, load, render, { showCached = true } = {}) {
  const storageKey = PAGE_CACHE_PREFIX + key;
  let cached = null;
  try {
    cached = JSON.parse(window.sessionStorage.getItem(storageKey) || "null");
  } catch {
    cached = null;
  }
  if (cached !== null && showCached) render(cached);
  const fresh = await load();
  if (fresh === null || fresh === undefined) return cached;
  const freshText = JSON.stringify(fresh);
  if (cached !== null && JSON.stringify(cached) === freshText) return fresh;
  try {
    window.sessionStorage.setItem(storageKey, freshText);
  } catch {
    // Storage full: the page still works, it just loads without the cached copy.
  }
  render(fresh);
  return fresh;
}

function setPrimaryClubId(clubId) {
  if (clubId) {
    window.sessionStorage.setItem(CLUB_KEY, clubId);
  } else {
    window.sessionStorage.removeItem(CLUB_KEY);
  }
}

function getPrimaryClubId() {
  return window.sessionStorage.getItem(CLUB_KEY) || "";
}

function authHeaders(extra = {}) {
  const headers = { ...extra };
  const token = getAuthToken();
  if (token) {
    headers["X-Auth-Token"] = token;
  }
  return headers;
}

async function apiJson(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  const trimmed = text.trim();
  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  let data = null;
  if (trimmed && (contentType.includes("json") || trimmed.startsWith("{") || trimmed.startsWith("["))) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const detail = data && typeof data === "object" ? (data.detail || data.message) : "";
    const error = new Error(detail || trimmed || "Request failed.");
    error.status = response.status; // Nov 23 2026: only a 401 means "signed out" (see requireAuth)
    throw error;
  }
  if (data !== null) {
    return data;
  }
  if (!trimmed) {
    return {};
  }
  throw new Error("Unexpected non-JSON response from the server.");
}

async function sharedGetJson(url, authenticated = false) {
  return apiJson(url, {
    headers: authenticated ? authHeaders() : undefined,
  });
}

async function sharedPostJson(url, payload, authenticated = false) {
  return apiJson(url, {
    method: "POST",
    headers: authenticated ? authHeaders({ "Content-Type": "application/json" }) : { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function putJson(url, payload, authenticated = false) {
  return apiJson(url, {
    method: "PUT",
    headers: authenticated ? authHeaders({ "Content-Type": "application/json" }) : { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function deleteJson(url, authenticated = false) {
  return apiJson(url, {
    method: "DELETE",
    headers: authenticated ? authHeaders() : undefined,
  });
}

async function loadSharedHeaderTemplate() {
  if (sharedHeaderTemplate) {
    return sharedHeaderTemplate;
  }
  if (sharedHeaderTemplateInFlight) {
    return sharedHeaderTemplateInFlight;
  }
  sharedHeaderTemplateInFlight = fetch(SHARED_HEADER_URL, { cache: "no-store" })
    .then((response) => {
      if (!response.ok) {
        throw new Error("Shared header could not be loaded.");
      }
      return response.text();
    })
    .then((html) => {
      sharedHeaderTemplate = html;
      sharedHeaderTemplateInFlight = null;
      return html;
    })
    .catch((error) => {
      sharedHeaderTemplateInFlight = null;
      throw error;
    });
  return sharedHeaderTemplateInFlight;
}

async function authMe() {
  syncDashboardWidgetAttribute();
  const data = await sharedGetJson("/api/auth/me", true);
  window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(data.session || null));
  renderSharedTopbar(data.user || null);
  renderSharedBottomNav(data.user || null);
  syncActiveNavState();
  syncUserBadge(data.user || null);
  syncClubBadge(data.user?.current_club_name || data.user?.primary_club_name || "");
  return data;
}

function isSignedOutError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.status === 401 || message.includes("session expired") || message.includes("sign in first");
}

function showServerBusy(text) {
  let el = document.getElementById("ccServerBusy");
  if (!text) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement("div");
    el.id = "ccServerBusy";
    el.setAttribute("role", "status");
    el.style.cssText = "position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:9999;background:#111827;color:#fff;padding:10px 16px;border-radius:12px;font:600 14px/1.3 system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.25);max-width:90vw;text-align:center";
    document.body.appendChild(el);
  }
  el.textContent = text;
}

// Nov 23 2026 (Dhruvika: "it logs off in between"; "if we try to select our club then instead going to home page it
// signs off"): any failed "who is signed in?" check used to sign the person out - also when the server was only
// slow, restarting or answered an error. Now only "signed out / timed out" (401) signs out; anything else is tried
// again (about 30 s), with a note on the page, and the person stays signed in. README "Staying signed in".
async function requireAuth() {
  const waits = [1500, 3000, 5000, 8000, 12000];
  for (let attempt = 0; ; attempt += 1) {
    try {
      const data = await authMe();
      showServerBusy("");
      return data;
    } catch (error) {
      if (isSignedOutError(error)) {
        showServerBusy("");
        if (String(error?.message || "").toLowerCase().includes("session expired")) {
          signOutAfterIdle();
        } else {
          setAuthToken("");
          window.location.href = "/signin";
        }
        return null;
      }
      if (attempt >= waits.length) {
        showServerBusy("The server isn't answering right now. You're still signed in - reload the page in a moment.");
        return null;
      }
      showServerBusy("The server is busy - trying again…");
      await new Promise((resolve) => window.setTimeout(resolve, waits[attempt]));
    }
  }
}

function signOut() {
  Promise.resolve(
    sharedPostJson("/api/auth/signout", {}, true).catch(() => null)
  ).finally(() => {
    setAuthToken("");
    setPrimaryClubId("");
    window.sessionStorage.removeItem(SESSION_KEY);
    const badge = document.getElementById(USER_BADGE_ID);
    if (badge) {
      badge.remove();
    }
    const clubBadge = document.getElementById(CLUB_BADGE_ID);
    if (clubBadge) {
      clubBadge.remove();
    }
    window.location.href = "/signin";
  });
}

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

function inferDashboardWidgetFromPath(pathname) {
  const path = String(pathname || "/dashboard").replace(/\/+$/, "") || "/dashboard";
  if (path === "/dashboard") {
    return "overview";
  }
  const widgetMatch = path.match(/^\/dashboard\/widgets\/([^/?#]+)/);
  return widgetMatch ? widgetMatch[1] : "";
}

function syncDashboardWidgetAttribute() {
  if (!document.body) {
    return;
  }
  const widget = inferDashboardWidgetFromPath(window.location.pathname || "/dashboard");
  if (widget) {
    document.body.setAttribute("data-dashboard-widget", widget);
  }
}

function syncActiveNavState() {
  const currentPath = String(window.location.pathname || "/dashboard").replace(/\/+$/, "") || "/dashboard";
  const navLinks = document.querySelectorAll(".template-nav a, .top-nav a, .bottom-app-nav-item");
  navLinks.forEach((link) => {
    const href = String(link.getAttribute("href") || "").replace(/\/+$/, "") || "/";
    const isCurrent = href === "/dashboard"
      ? currentPath === href
      : currentPath === href || currentPath.startsWith(`${href}/`) || (NAV_ALSO[href] || []).some((also) => currentPath === also);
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
  renderAccountButton();
}

function renderSharedBottomNav(user = null) {
  const shell = document.querySelector(".page-shell");
  if (!shell) {
    return null;
  }
  const currentPath = String(window.location.pathname || "/dashboard").replace(/\/+$/, "") || "/dashboard";
  const currentRole = String(user?.effective_role || user?.role || "").trim();
  const isAdmin = currentRole === "superadmin";
  let nav = document.getElementById(BOTTOM_NAV_ID);
  if (!nav) {
    nav = document.createElement("nav");
    nav.id = BOTTOM_NAV_ID;
    nav.className = "bottom-app-nav";
    shell.appendChild(nav);
  }
  const items = [
    { href: "/dashboard", label: "Home", icon: "🏠" },
    { href: "/matches", label: "Matches", icon: "📅" },
    { href: "/score", label: "Score", icon: "🎯" },
    { href: "/scorecards", label: "Scorecards", icon: "📋" },
    { href: "/pricing", label: "Plans", icon: "⭐" },
  ].filter((item) => (!item.adminOnly || isAdmin) && navAllowed(user, item.href));
  nav.innerHTML = items
    .map((item) => {
      const isCurrent = item.href === "/dashboard"
        ? currentPath === item.href
        : currentPath === item.href || currentPath.startsWith(`${item.href}/`) || (NAV_ALSO[item.href] || []).some((also) => currentPath === also);
      const activeClass = isCurrent ? " is-active" : "";
      const currentAttr = isCurrent ? ' aria-current="page"' : "";
      return `
        <a class="bottom-app-nav-item${activeClass}" href="${item.href}"${currentAttr}>
          <span aria-hidden="true">${item.icon}</span>
          <span>${item.label}</span>
        </a>
      `;
    })
    .join("");

  let fab = document.getElementById(ASSISTANT_FAB_ID);
  if (!fab) {
    fab = document.createElement("a");
    fab.id = ASSISTANT_FAB_ID;
    fab.className = "assistant-fab";
    fab.href = "/dashboard/widgets/assistant";
    fab.innerHTML = `<span aria-hidden="true">🤖</span><strong>Assistant</strong>`;
    fab.setAttribute("aria-label", "Open Assistant");
    shell.appendChild(fab);
  }
  // No floating button on the Assistant page itself.
  fab.hidden = currentPath === "/dashboard/widgets/assistant";
  if (!fab.dataset.tableGuardReady) {
    fab.dataset.tableGuardReady = "1";
    let guardFrame = 0;
    const guardAssistantAgainstTables = () => {
      if (guardFrame) return;
      guardFrame = window.requestAnimationFrame(() => {
        guardFrame = 0;
        if (currentPath === "/dashboard/widgets/assistant") return;
        const fabRect = fab.getBoundingClientRect();
        const tableSelectors = ".pm-table-wrap, .rankings-table-wrap, .rc-table-wrap, .sc-table-wrap, .table-wrap, .review-table-wrap";
        const coversTable = Array.from(document.querySelectorAll(tableSelectors)).some((table) => {
          const rect = table.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && fabRect.left < rect.right && fabRect.right > rect.left && fabRect.top < rect.bottom && fabRect.bottom > rect.top;
        });
        fab.classList.toggle("is-table-obscured", coversTable);
      });
    };
    window.addEventListener("scroll", guardAssistantAgainstTables, { passive: true });
    window.addEventListener("resize", guardAssistantAgainstTables, { passive: true });
    new MutationObserver(guardAssistantAgainstTables).observe(document.body, { childList: true, subtree: true });
    guardAssistantAgainstTables();
  }
  return nav;
}

let signedInMenuUser = null;
let signedInMoreMenuReady = false;

// Plan-based menu (README: "Plan-based menu"): everyone sees Home, Matches, Score, Scorecards and Plans
// (README: "Simple menu and app tour"); Matches opens availability for Pro, the fixture list for Free.
// Pro members (and site admins) see everything. Free users see the AI Assistant while their
// one free AI match is still open (README: "One free AI match").
const PAID_NAV = {
  "/dashboard/widgets/schedule": "fixtures",
  "/season-setup": "fixtures",
  "/player-availability": "availability",
  "/dashboard/widgets/assistant": "assistant",
};

function isPaidMember(user) {
  const role = String(user?.effective_role || user?.role || "").trim();
  return role === "superadmin" || (Boolean(user?.plan) && user.plan !== "free");
}

function navAllowed(user, href) {
  const key = PAID_NAV[String(href || "").replace(/\/+$/, "")];
  if (!key || !user || isPaidMember(user)) return true;
  if (key === "availability" && user.club_paid) return true;
  if (key === "assistant" && user.ai_trial_open) return true;
  return false;
}

function syncPlanNav(user) {
  if (!user) return;
  document.querySelectorAll(".shared-topbar-host a[href]").forEach((link) => {
    const href = link.getAttribute("href");
    if (!(href in PAID_NAV)) return;
    const allowed = navAllowed(user, href);
    link.hidden = !allowed;
    link.classList.toggle("plan-hidden", !allowed);
  });
}

// Show the Admin link only to the superadmin (the header loads after the page's
// own admin check, so it needs its own pass).
function syncHeaderAdminLinks(user) {
  const role = String(user?.effective_role || user?.role || "").trim();
  const isAdmin = role === "superadmin";
  document.querySelectorAll(".shared-topbar-host [data-admin-only]").forEach((node) => {
    // Nov 13 2026: club admins also get the Admin Center link (their club's management only)
    node.hidden = !(isAdmin || (role === "club_admin" && node.getAttribute("href") === "/admin-center"));
  });
  syncPlanNav(user);
  scheduleSignedInNavFit();
}

// "More" dropdown for the signed-in navbar (tablet / phone).
// Uses one document-level listener, so it keeps working if the header is re-rendered.
function setupSignedInMoreMenu() {
  if (signedInMoreMenuReady) return;
  signedInMoreMenuReady = true;

  let menu = null;
  let activeButton = null;

  function closeMenu() {
    if (menu) menu.remove();
    if (activeButton) activeButton.setAttribute("aria-expanded", "false");
    menu = null;
    activeButton = null;
  }

  function positionMenu() {
    if (!menu || !activeButton) return;
    const rect = activeButton.getBoundingClientRect();
    menu.style.top = `${rect.bottom + 8}px`;
    menu.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;
  }

  function openMenu(button) {
    const nav = button.closest(".top-nav");
    if (!nav) return;
    closeMenu();
    activeButton = button;
    menu = document.createElement("div");
    menu.className = "signed-in-more-menu";
    menu.setAttribute("role", "menu");

    // Laptop / tablet: the links that didn't fit in the row. Phone: every link after the first three.
    const allLinks = Array.from(nav.querySelectorAll(":scope > a")).filter((link) => !link.hidden);
    const overflowed = allLinks.filter((link) => link.classList.contains("is-overflowed") && !link.matches(".nav-account-item, .nav-fab-item"));
    const links = overflowed.length ? overflowed : allLinks.slice(3);
    links.forEach((link) => {
      const item = document.createElement("a");
      item.href = link.getAttribute("href") || "#";
      item.setAttribute("role", "menuitem");
      if (link.getAttribute("aria-current") === "page") item.setAttribute("aria-current", "page");
      const icon = link.querySelector(".nav-icon");
      const text = link.querySelector(".nav-text");
      item.innerHTML =
        `<span class="menu-icon" aria-hidden="true">${escapeHtml(icon ? icon.textContent : "")}</span>` +
        `<span>${escapeHtml(text ? text.textContent : link.textContent.trim())}</span>`;
      menu.appendChild(item);
    });

    // On phones the club / user / sign-out buttons are hidden, so add them here.
    if (window.matchMedia("(max-width: 640px)").matches) {
      const user = signedInMenuUser || {};
      const name = String(user.display_name || user.full_name || user.mobile || "Signed in").trim();
      const role = formatRoleLabel(user.effective_role || user.role || "player");
      const club = String(user.current_club_name || user.primary_club_name || "").trim();
      menu.insertAdjacentHTML(
        "beforeend",
        `<div class="menu-divider" role="separator"></div>
         <div class="menu-account">
           <strong>${escapeHtml(name)}</strong>
           <small>${escapeHtml(role)}${club ? ` · ${escapeHtml(club)}` : ""}</small>
         </div>
         <a href="/signout" role="menuitem" data-menu-signout><span class="menu-icon" aria-hidden="true">🚪</span><span>Sign out</span></a>`
      );
    }

    // Dark / light mode (the toggle button is hidden in the phone navbar)
    if (window.CCSiteTools && window.matchMedia("(max-width: 640px)").matches) {
      const label = window.CCSiteTools.themeMenuLabel();
      menu.insertAdjacentHTML(
        "beforeend",
        `<a href="#" role="menuitem" data-menu-theme><span class="menu-icon" aria-hidden="true">${label.icon}</span><span>${label.text}</span></a>`
      );
    }

    document.body.appendChild(menu);
    button.setAttribute("aria-expanded", "true");
    button.setAttribute("aria-haspopup", "menu");
    positionMenu();
  }

  // Capture phase: runs before any older click handler on the More button.
  document.addEventListener(
    "click",
    (event) => {
      const button = event.target.closest(".shared-topbar-host .nav-more-toggle");
      if (button) {
        event.preventDefault();
        event.stopPropagation();
        if (menu && activeButton === button) closeMenu();
        else openMenu(button);
        return;
      }
      if (menu && event.target.closest("[data-menu-theme]")) {
        event.preventDefault();
        closeMenu();
        if (window.CCSiteTools) window.CCSiteTools.toggleTheme();
        return;
      }
      if (menu && event.target.closest("[data-menu-signout]")) {
        event.preventDefault();
        closeMenu();
        signOut();
        return;
      }
      if (menu && !menu.contains(event.target)) closeMenu();
    },
    true
  );

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu) {
      const button = activeButton;
      closeMenu();
      if (button) button.focus();
    }
  });
  window.addEventListener("resize", closeMenu);
  window.addEventListener("scroll", positionMenu, { passive: true });
}

// ---------------------------------------------------------------------------
// Laptop / tablet navbar: show as many links as fit; only the rest go into More.
// ---------------------------------------------------------------------------
let signedInNavFitFrame = 0;

function fitSignedInNav() {
  const nav = document.querySelector(".shared-topbar-host .top-nav");
  if (!nav) return;
  // Profile / Admin live in the account menu and Assistant is the floating button,
  // so on laptop they are not part of the row.
  const links = Array.from(nav.querySelectorAll(":scope > a")).filter(
    (link) => !link.hidden && !link.matches(".nav-account-item, .nav-fab-item")
  );
  const more = nav.querySelector(".nav-more-toggle");
  links.forEach((link) => link.classList.remove("is-overflowed"));
  nav.classList.remove("has-overflow", "more-current");
  if (window.matchMedia("(max-width: 640px)").matches) return;

  const gap = parseFloat(getComputedStyle(nav).columnGap || getComputedStyle(nav).gap) || 8;
  const available = nav.clientWidth;
  const widths = links.map((link) => link.getBoundingClientRect().width);
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, links.length - 1);
  if (total <= available + 1) return;

  // Room for the More button too.
  const moreWidth = 64 + gap;
  let used = 0;
  let fits = 0;
  for (let index = 0; index < links.length; index += 1) {
    const next = used + (index ? gap : 0) + widths[index];
    if (next + moreWidth > available) break;
    used = next;
    fits += 1;
  }
  links.slice(Math.max(1, fits)).forEach((link) => link.classList.add("is-overflowed"));
  nav.classList.add("has-overflow");
  if (nav.querySelector(':scope > a.is-overflowed[aria-current="page"]')) nav.classList.add("more-current");
  if (more) more.setAttribute("aria-label", "More menu");
}

function scheduleSignedInNavFit() {
  if (signedInNavFitFrame) cancelAnimationFrame(signedInNavFitFrame);
  signedInNavFitFrame = requestAnimationFrame(() => {
    signedInNavFitFrame = 0;
    fitSignedInNav();
  });
}

window.addEventListener("resize", scheduleSignedInNavFit);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleSignedInNavFit).catch(() => {});

// ---------------------------------------------------------------------------
// Account button (laptop / tablet): one avatar that opens your name, club,
// Profile, Clubs and Sign out. Replaces the separate club / user / door icons.
// ---------------------------------------------------------------------------
let signedInAccountMenuReady = false;

function isAdminUser() {
  const role = String(signedInMenuUser?.effective_role || signedInMenuUser?.role || "").trim();
  if (role) return role === "superadmin" || role === "club_admin"; // Nov 13 2026: club admins manage their club there
  const adminLink = document.querySelector('.shared-topbar-host .top-nav a[href="/admin-center"]');
  return Boolean(adminLink && !adminLink.hidden);
}

function accountDetails() {
  const user = signedInMenuUser || {};
  const userBadge = document.getElementById(USER_BADGE_ID);
  const clubBadge = document.getElementById(CLUB_BADGE_ID);
  const name = String(user.display_name || user.full_name || userBadge?.title || user.mobile || "Signed in").trim();
  const role = user.effective_role || user.role
    ? formatRoleLabel(user.effective_role || user.role)
    : String(userBadge?.querySelector(".user-chip-copy > span")?.textContent || "").trim();
  const club = String(user.current_club_name || user.primary_club_name || clubBadge?.title || "").trim();
  return { name, role, club, initials: formatInitials(name) };
}

function renderAccountButton() {
  const actions = document.querySelector(".shared-topbar-host .topbar-actions");
  if (!actions) return;
  let button = actions.querySelector(".account-button");
  if (!button) {
    button = document.createElement("button");
    button.type = "button";
    button.className = "account-button";
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-expanded", "false");
    actions.appendChild(button);
  }
  const details = accountDetails();
  const label = `Account: ${details.name}${details.club ? `, ${details.club}` : ""}`;
  const html = `<span class="account-button-mark" aria-hidden="true">${escapeHtml(details.initials)}</span><span class="account-button-caret" aria-hidden="true">▾</span>`;
  if (button.innerHTML !== html) button.innerHTML = html;
  button.setAttribute("aria-label", label);
  button.title = label;
  setupAccountMenu();
}

function setupAccountMenu() {
  if (signedInAccountMenuReady) return;
  signedInAccountMenuReady = true;
  let menu = null;
  let button = null;

  function close() {
    if (menu) menu.remove();
    if (button) button.setAttribute("aria-expanded", "false");
    menu = null;
    button = null;
  }

  function open(trigger) {
    close();
    button = trigger;
    const details = accountDetails();
    menu = document.createElement("div");
    menu.className = "signed-in-more-menu signed-in-account-menu";
    menu.setAttribute("role", "menu");
    const path = window.location.pathname.replace(/\/+$/, "");
    const current = (href) => (path === href ? ' aria-current="page"' : "");
    menu.innerHTML = `
      <div class="menu-account menu-account-head">
        <span class="menu-account-mark" aria-hidden="true">${escapeHtml(details.initials)}</span>
        <span>
          <strong>${escapeHtml(details.name)}</strong>
          <small>${escapeHtml(details.role || "")}</small>
        </span>
      </div>
      ${details.club ? `<div class="menu-account-club"><small>Current club</small><strong>${escapeHtml(details.club)}</strong></div>` : ""}
      <div class="menu-divider" role="separator"></div>
      <a href="/profile" role="menuitem"${current("/profile")}><span class="menu-icon" aria-hidden="true">👤</span><span>My profile</span></a>
      <a href="/clubs" role="menuitem"${current("/clubs")}><span class="menu-icon" aria-hidden="true">🏏</span><span>My clubs / switch club</span></a>
      <a href="/pricing" role="menuitem"${current("/pricing")}><span class="menu-icon" aria-hidden="true">⭐</span><span>${
        signedInMenuUser && !isPaidMember(signedInMenuUser) ? "Free plan · Upgrade" : `My plan · ${escapeHtml(signedInMenuUser?.plan_name || "Plans")}`
      }</span></a>
      ${isAdminUser() ? `<a href="/admin-center" role="menuitem"${current("/admin-center")}><span class="menu-icon" aria-hidden="true">⚙️</span><span>Admin center</span></a>
      <a href="/admin/scorecards" role="menuitem"${current("/admin/scorecards")}><span class="menu-icon" aria-hidden="true">🔎</span><span>Scorecard checks</span></a>` : ""}
      <div class="menu-divider" role="separator"></div>
      <a href="/signout" role="menuitem" data-account-signout><span class="menu-icon" aria-hidden="true">🚪</span><span>Sign out</span></a>`;
    document.body.appendChild(menu);
    const rect = trigger.getBoundingClientRect();
    menu.style.top = `${rect.bottom + 8}px`;
    menu.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;
    trigger.setAttribute("aria-expanded", "true");
  }

  document.addEventListener(
    "click",
    (event) => {
      const trigger = event.target.closest(".shared-topbar-host .account-button");
      if (trigger) {
        event.preventDefault();
        event.stopPropagation();
        if (menu && button === trigger) close();
        else open(trigger);
        return;
      }
      if (menu && event.target.closest("[data-account-signout]")) {
        event.preventDefault();
        close();
        signOut();
        return;
      }
      if (menu && event.target.closest("[data-start-tour]")) {
        event.preventDefault();
        close();
        if (window.CCAppTour) window.CCAppTour.start();
        else window.location.href = "/dashboard?tour=1";
        return;
      }
      if (menu && !menu.contains(event.target)) close();
    },
    true
  );
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu) {
      const trigger = button;
      close();
      if (trigger) trigger.focus();
    }
  });
  window.addEventListener("resize", close);
  window.addEventListener("scroll", close, { passive: true });
}


async function renderSharedTopbar(user = null) {
  const topbar = document.querySelector(".page-topbar");
  if (!topbar) {
    return null;
  }
  if (topbar.dataset.sharedTopbarRendered !== "true") {
    topbar.innerHTML = await loadSharedHeaderTemplate();
    topbar.dataset.sharedTopbarRendered = "true";
    const signOutButton = document.getElementById("signOutButton");
    if (signOutButton) {
      signOutButton.addEventListener("click", signOut);
    }
  }
  // Holder styling + More menu for the signed-in navbar (see styles.css).
  topbar.classList.add("shared-topbar-host");
  setupSignedInMoreMenu();
  if (user) {
    signedInMenuUser = user;
    syncHeaderAdminLinks(user);
  }
  if (user) {
    syncUserBadge(user);
  }
  syncClubBadge(user?.current_club_name || user?.primary_club_name || "");
  if (user) {
    renderSharedBottomNav(user);
  }
  renderAccountButton();
  scheduleSignedInNavFit();
  return topbar;
}

async function touchSessionIfNeeded(force = false) {
  const token = getAuthToken();
  if (!token) {
    return null;
  }
  const now = Date.now();
  if (!force && sessionLastTouchAt && now - sessionLastTouchAt < SESSION_TOUCH_INTERVAL_MS) {
    return null;
  }
  if (sessionTouchInFlight) {
    return null;
  }
  sessionTouchInFlight = true;
  try {
    const auth = await authMe();
    sessionLastTouchAt = Date.now();
    return auth;
  } catch (error) {
    const message = String(error?.message || "").toLowerCase();
    if (message.includes("session expired") || message.includes("sign in first")) {
      // On public pages (Sign In, Register, Live...) just forget the old login quietly:
      // redirecting from here made the page reload.
      if (!document.querySelector(".page-topbar")) {
        setAuthToken("");
        return null;
      }
      if (message.includes("session expired")) {
        signOutAfterIdle(); // timed out on the server: Sign in says so and brings the person back here
        return null;
      }
      signOut();
      return null;
    }
    throw error;
  } finally {
    sessionTouchInFlight = false;
  }
}

function scheduleSessionTouch() {
  if (sessionTouchTimer) {
    window.clearTimeout(sessionTouchTimer);
  }
  sessionTouchTimer = window.setTimeout(() => {
    touchSessionIfNeeded(true).catch(() => {});
  }, SESSION_ACTIVITY_DEBOUNCE_MS);
}

// Nov 21 2026 (Amit: "When the session times out then it should take the user to signin page. Session times out
// is 15 min"): no click / tap / typing for 15 minutes on any open page of the site (all tabs share the last
// activity time) -> the sign-in is ended and the page goes to Sign in, which says why and comes back here after.
// Automatic refreshes (notifications, live scores) don't count as activity. README "Sign-in timeout".
const IDLE_ACTIVITY_KEY = "cricketClubAppLastActivityAt";
const IDLE_DEFAULT_MINUTES = 15;
let idleSignOutStarted = false;

function idleTimeoutMs() {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(SESSION_KEY) || "null");
    const minutes = Number(stored?.timeout_minutes);
    if (minutes > 0) return minutes * 60000;
  } catch {
    /* use the default */
  }
  return IDLE_DEFAULT_MINUTES * 60000;
}

function markUserActivity() {
  try {
    window.localStorage.setItem(IDLE_ACTIVITY_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

function lastUserActivity() {
  try {
    return Number(window.localStorage.getItem(IDLE_ACTIVITY_KEY) || 0);
  } catch {
    return 0;
  }
}

function signOutAfterIdle() {
  if (idleSignOutStarted) return;
  idleSignOutStarted = true;
  const here = window.location.pathname + window.location.search;
  const next = /^\/(signin|register|signout)/.test(window.location.pathname) ? "" : `&next=${encodeURIComponent(here)}`;
  Promise.resolve(sharedPostJson("/api/auth/signout", {}, true).catch(() => null)).finally(() => {
    setAuthToken("");
    window.sessionStorage.removeItem(SESSION_KEY);
    window.location.href = `/signin?expired=1${next}`;
  });
}

function checkIdleTimeout() {
  if (!getAuthToken() || idleSignOutStarted) return;
  const last = lastUserActivity();
  if (last && Date.now() - last >= idleTimeoutMs()) signOutAfterIdle();
}

function startSessionMonitor() {
  if (sessionMonitorStarted) {
    return;
  }
  sessionMonitorStarted = true;
  const activityEvents = ["click", "pointerdown", "keydown", "input", "change", "submit", "touchstart"];
  activityEvents.forEach((eventName) => {
    document.addEventListener(eventName, scheduleSessionTouch, true);
    document.addEventListener(eventName, markUserActivity, { capture: true, passive: true });
  });
  if (getAuthToken()) {
    checkIdleTimeout(); // a page opened long after the last activity (e.g. a tab left open overnight)
    if (!idleSignOutStarted) markUserActivity(); // opening a page counts as activity
  }
  window.setInterval(checkIdleTimeout, 15000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkIdleTimeout();
  });
  window.addEventListener("focus", () => {
    touchSessionIfNeeded().catch(() => {});
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      touchSessionIfNeeded().catch(() => {});
    }
  });
  window.setInterval(() => {
    if (getAuthToken()) {
      try {
        const stored = JSON.parse(window.sessionStorage.getItem(SESSION_KEY) || "null");
        if (!stored) {
          window.sessionStorage.removeItem(SESSION_KEY);
        }
      } catch {
        window.sessionStorage.removeItem(SESSION_KEY);
      }
    }
  }, 30000);
  if (getAuthToken()) {
    touchSessionIfNeeded(true).catch(() => {});
  }
}

function optionMarkup(items, valueKey, labelFn) {
  return (items || [])
    .map((item) => `<option value="${item[valueKey]}">${labelFn(item)}</option>`)
    .join("");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderSharedPageIntro() {
  const cards = document.querySelectorAll("[data-shared-page-intro]");
  cards.forEach((card) => {
    if (card.dataset.sharedPageIntroRendered === "true") {
      return;
    }
    const kicker = escapeHtml(card.dataset.pageKicker || "");
    const title = escapeHtml(card.dataset.pageTitle || "");
    const summary = escapeHtml(card.dataset.pageSummary || "");
    const note = escapeHtml(card.dataset.pageNote || "");
    const noteMarkup = note ? `<div class="detail-card intro-note"><p class="lede">${note}</p></div>` : "";
    card.innerHTML = `
      <p class="section-kicker">${kicker}</p>
      <h1>${title}</h1>
      <p class="lede">${summary}</p>
      ${noteMarkup}
    `;
    card.dataset.sharedPageIntroRendered = "true";
  });
}

async function syncAdminOnlyElements() {
  const nodes = document.querySelectorAll("[data-admin-only]");
  if (!nodes.length) {
    return;
  }
  try {
    const auth = await authMe();
    const role = String(auth?.user?.effective_role || auth?.user?.role || "").trim();
    const isAdmin = role === "superadmin";
    nodes.forEach((node) => {
      if (isAdmin || (role === "club_admin" && node.getAttribute("href") === "/admin-center")) {
        node.hidden = false;
        node.removeAttribute("aria-hidden");
      } else {
        node.remove();
      }
    });
  } catch {
    nodes.forEach((node) => {
      node.remove();
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", syncAdminOnlyElements);
} else {
  syncAdminOnlyElements();
}

void renderSharedTopbar().then(() => {
  syncActiveNavState();
});
renderSharedPageIntro();
syncActiveNavState();
startSessionMonitor();

window.CricketClubAppPages = {
  signOutAfterIdle,
  getAuthToken,
  setAuthToken,
  getPrimaryClubId,
  setPrimaryClubId,
  getJson: sharedGetJson,
  postJson: sharedPostJson,
  cachedPageLoad,
  clearPageCache,
  putJson,
  deleteJson,
  authMe,
  requireAuth,
  signOut,
  optionMarkup,
  renderSharedTopbar,
  renderSharedBottomNav,
  renderSharedPageIntro,
  syncClubBadge,
  syncAdminOnlyElements,
};

})();
