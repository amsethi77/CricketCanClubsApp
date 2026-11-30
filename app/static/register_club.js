/*
 * /register-club (Nov 28 2026, Amit: "Player registration and club registration is different"): the club and its
 * admin's sign-in only. POST /api/auth/register-club, then "You're registered" and the Sign in page.
 */
(() => {
  const form = document.getElementById("rcForm");
  const status = document.getElementById("rcStatus");
  const val = (id) => (document.getElementById(id)?.value || "").trim();
  let clubs = [];

  fetch("/api/auth/options", { headers: { Accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : {}))
    .then((data) => {
      clubs = Array.isArray(data.clubs) ? data.clubs : [];
    })
    .catch(() => null);

  const toggle = document.getElementById("rcPasswordToggle");
  toggle?.addEventListener("click", () => {
    const input = document.getElementById("rcPassword");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    toggle.textContent = show ? "Hide" : "Show";
    toggle.setAttribute("aria-pressed", String(show));
  });

  function say(message) {
    status.hidden = !message;
    status.className = "status-banner error";
    status.textContent = message || "";
    if (message) status.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function registered(clubName, identifier) {
    const go = () => {
      window.location.href = `/signin?registered=1${identifier ? `&id=${encodeURIComponent(identifier)}` : ""}`;
    };
    const box = document.createElement("div");
    box.setAttribute("role", "alertdialog");
    box.setAttribute("aria-modal", "true");
    box.style.cssText = "position:fixed;inset:0;z-index:5000;display:grid;place-items:center;background:rgba(15,23,42,.45);padding:16px";
    const safe = String(clubName || "").replace(/[<>&"]/g, "");
    box.innerHTML = `
      <div style="max-width:380px;width:100%;background:#fff;border-radius:16px;padding:22px;text-align:center;box-shadow:0 20px 50px rgba(15,23,42,.3);font-family:inherit">
        <div style="font-size:40px;line-height:1">✅</div>
        <h2 style="margin:10px 0 6px;font-size:1.25rem;color:#0f172a">${safe} is registered!</h2>
        <p style="margin:0 0 16px;color:#475569">You are its club admin. Sign in with your ${identifier && identifier.includes("@") ? "email" : "mobile number"} and password to add players and fixtures.</p>
        <button type="button" class="primary-button" data-ok style="min-width:140px">OK, sign in</button>
        <p style="margin:12px 0 0;font-size:.8rem;color:#94a3b8">Taking you to Sign in in <span data-left>6</span> s…</p>
      </div>`;
    document.body.appendChild(box);
    box.querySelector("[data-ok]").addEventListener("click", go);
    let left = 6;
    const timer = setInterval(() => {
      left -= 1;
      const el = box.querySelector("[data-left]");
      if (el) el.textContent = String(left);
      if (left <= 0) {
        clearInterval(timer);
        go();
      }
    }, 1000);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const payload = {
      club_name: val("rcClubName"),
      club_short_name: val("rcShortName"),
      club_city: val("rcCity"),
      club_country: val("rcCountry"),
      home_ground: val("rcGround"),
      admin_name: val("rcAdminName"),
      mobile: val("rcMobile"),
      email: val("rcEmail"),
      password: document.getElementById("rcPassword").value,
      also_player: document.getElementById("rcAlsoPlayer").checked,
    };
    if (!payload.club_name || !payload.club_city || !payload.club_country) return say("Enter the club's name, city and country.");
    const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
    const taken = clubs.find((club) => same(club.name, payload.club_name) || same(club.short_name, payload.club_name) || (payload.club_short_name && same(club.short_name, payload.club_short_name)));
    if (taken) return say(`${taken.name} is already registered. Ask its club admin to add you, or register as a player and pick it.`);
    if (!payload.admin_name) return say("Enter your name (the club admin).");
    if (!payload.mobile && !payload.email) return say("Add a mobile number or an email - you'll use it to sign in.");
    if (payload.password.trim().length < 4) return say("The password must be at least 4 characters.");
    say("");
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = "Registering…";
    try {
      const response = await fetch("/api/auth/register-club", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "The club couldn't be registered. Try again.");
      // like player registration: the person signs in first (a session from an earlier person on this phone is cleared)
      try {
        localStorage.removeItem("cricketClubAppAuthToken");
      } catch (error) {
        /* private mode */
      }
      if (data.token) await fetch("/api/auth/signout", { method: "POST", headers: { "X-Auth-Token": data.token }, credentials: "same-origin" }).catch(() => null);
      registered(data.club?.name || payload.club_name, payload.mobile || payload.email);
    } catch (error) {
      button.disabled = false;
      button.textContent = "Register club";
      say(error.message);
    }
  });
})();
