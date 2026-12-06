/*
 * Dec 5 2026 (Amit, screenshot of the Plans page's user list: "This should be in the admin center not in the plans
 * page"). Admin Center -> Plans (superadmin only): the "Manage plans" box that was at the bottom of the Plans page,
 * moved here unchanged in what it does - Free / Pro counts, give a user a plan for N days (0 = no end date) with a
 * note, and every user's plan, how they got it, until when and uploads this month.
 * APIs (unchanged): GET /api/plans, GET /api/admin/subscriptions, POST /api/admin/subscriptions/set.
 * README "Manage plans in Admin Center".
 */
(() => {
  const box = document.getElementById("adminPlans");
  if (!box) return;
  const TOKEN_KEY = "cricketClubAppAuthToken";
  const esc = (v) =>
    String(v ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  const token = () => {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch (e) {
      return "";
    }
  };
  const fmtDate = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? String(iso).slice(0, 10) : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  };
  async function api(method, url, body) {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-Auth-Token": token() },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || `Request failed (${response.status})`);
    return data;
  }

  const state = { catalog: null, admin: null, message: "", tone: "" };

  function render() {
    const counts = state.admin?.counts || {};
    const payments = state.catalog?.stripe_enabled
      ? `Online card payments are on${state.catalog.stripe_test_mode ? " (test mode: no real money is charged)" : ""}.`
      : "Online card payments aren't switched on yet, so members can't pay for Pro themselves. You can still give anyone Pro below. To switch payments on, the person who runs the server follows \"Switching on Stripe payments\" in the app guide.";
    const rows = (state.admin?.users || [])
      .map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.role)}</td><td><strong>${esc(u.plan)}</strong></td><td>${esc(u.source)}</td><td>${esc(u.period_end ? fmtDate(u.period_end) : "")}</td><td>${esc(u.uploads_used)}</td></tr>`)
      .join("");
    box.innerHTML = `
      <p class="lede">${esc(payments)}</p>
      <div class="acp-counts">
        <span>Free <strong>${esc(counts.free ?? "–")}</strong></span>
        <span>Pro <strong>${esc(counts.pro ?? "–")}</strong></span>
      </div>
      ${state.message ? `<div class="status-banner ${state.tone === "bad" ? "error" : "success"}">${esc(state.message)}</div>` : ""}
      <form id="adminPlansForm" class="form-grid">
        <label class="profile-field"><span>User</span><input name="user" placeholder="Name, mobile, email or id" required autocomplete="off" /></label>
        <label class="profile-field"><span>Plan</span><select name="plan"><option value="pro">Pro</option><option value="free">Free</option></select></label>
        <label class="profile-field"><span>Days (0 = no end date)</span><input name="days" type="number" min="0" value="30" /></label>
        <label class="profile-field"><span>Note</span><input name="note" placeholder="e.g. paid cash at AGM" autocomplete="off" /></label>
        <div class="inline-actions profile-field-wide"><button class="primary-button" type="submit">Save plan</button></div>
      </form>
      <div class="acp-table-wrap">
        <table class="acp-table">
          <thead><tr><th>User</th><th>Role</th><th>Plan</th><th>How</th><th>Until</th><th>Uploads</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="6">${state.admin ? "No users yet." : "Loading…"}</td></tr>`}</tbody>
        </table>
      </div>`;
  }

  box.addEventListener("submit", async (event) => {
    if (event.target.id !== "adminPlansForm") return;
    event.preventDefault();
    const form = new FormData(event.target);
    const button = event.target.querySelector("button[type=submit]");
    if (button) {
      button.disabled = true;
      button.textContent = "Saving…";
    }
    try {
      const data = await api("POST", "/api/admin/subscriptions/set", {
        user: form.get("user"),
        plan: form.get("plan"),
        days: Number(form.get("days") || 0),
        note: form.get("note") || "",
      });
      state.message = data.message || "Plan saved.";
      state.tone = "good";
      state.admin = await api("GET", "/api/admin/subscriptions");
    } catch (e) {
      state.message = e.message;
      state.tone = "bad";
    }
    render();
  });

  (async () => {
    render();
    try {
      [state.catalog, state.admin] = await Promise.all([api("GET", "/api/plans").catch(() => null), api("GET", "/api/admin/subscriptions")]);
    } catch (e) {
      state.message = `Plans couldn't be loaded: ${e.message}`;
      state.tone = "bad";
    }
    render();
  })();
})();
