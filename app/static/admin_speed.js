/*
 * Dec 6 2026 (Amit: "Every data page still takes 20-60 seconds to load"). Admin Center -> Speed (superadmin): every
 * request that took 2 s or more since this server last started - which pages, how often, how slow - so the slow
 * parts on Azure can be seen and fixed. Data: GET /api/admin/slow-requests. README "Speed: pages and live scores".
 */
(() => {
  const box = document.getElementById("adminSpeed");
  if (!box) return;
  const esc = (v) => String(v ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const token = () => {
    try {
      return localStorage.getItem("cricketClubAppAuthToken") || "";
    } catch (e) {
      return "";
    }
  };
  const secs = (ms) => `${(Number(ms || 0) / 1000).toFixed(1)} s`;
  const when = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? esc(iso) : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });
  };

  async function load() {
    try {
      const response = await fetch("/api/admin/slow-requests", { headers: { Accept: "application/json", "X-Auth-Token": token() }, cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || `Request failed (${response.status})`);
      const pages = data.pages || [];
      const rows = data.requests || [];
      box.innerHTML = `
        <p class="lede">Requests that took ${secs(data.threshold_ms)} or more since the app last started (${when(data.since)}). Nothing listed = no slow pages so far.</p>
        <div class="inline-actions"><button type="button" class="secondary-button" data-speed-refresh>↻ Refresh</button></div>
        ${pages.length ? `<h3>By page</h3><div class="acp-table-wrap"><table class="acp-table"><thead><tr><th>Page / API</th><th>Times</th><th>Slowest</th><th>Average</th></tr></thead><tbody>${pages
          .map((p) => `<tr><td>${esc(p.path)}</td><td>${esc(p.count)}</td><td>${secs(p.max_ms)}</td><td>${secs(p.avg_ms)}</td></tr>`)
          .join("")}</tbody></table></div>` : ""}
        ${rows.length ? `<h3>Latest</h3><div class="acp-table-wrap"><table class="acp-table"><thead><tr><th>When</th><th>Page / API</th><th>Took</th><th>Status</th></tr></thead><tbody>${rows
          .slice(0, 50)
          .map((r) => `<tr><td>${when(r.at)}</td><td>${esc(r.method)} ${esc(r.path)}</td><td>${secs(r.ms)}</td><td>${esc(r.status)}</td></tr>`)
          .join("")}</tbody></table></div>` : `<p class="empty-state">No slow requests yet ✓</p>`}`;
    } catch (e) {
      box.innerHTML = `<p class="empty-state">${esc(e.message)}</p>`;
    }
  }

  box.addEventListener("click", (event) => {
    if (event.target.closest("[data-speed-refresh]")) load();
  });
  load();
})();
