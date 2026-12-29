const { requireAuth, postJson, getJson } = window.CricketClubAppPages;

const fixturesList = document.getElementById("playerFixtures");
const statusBanner = document.getElementById("playerAvailabilityStatus");
const selectedFixtureId = new URLSearchParams(window.location.search).get("fixture_id") || "";

let payload = null;

function statusLabel(value) {
  const status = normalizeStatus(value);
  if (status === "available") return "Available";
  if (status === "maybe") return "Maybe";
  if (status === "unavailable") return "Not available";
  return "No response";
}

function normalizeStatus(value) {
  const status = String(value || "").trim().toLowerCase();
  if (status === "available" || status === "maybe" || status === "unavailable") return status;
  if (status === "not available") return "unavailable";
  return "no response";
}

function patchLocalAvailability(fixtureId, status) {
  if (!payload?.fixtures) return;
  const fixture = payload.fixtures.find((item) => String(item.id) === String(fixtureId));
  if (!fixture) return;
  fixture.availability_statuses = fixture.availability_statuses || {};
  fixture.availability_statuses[payload.member.name] = normalizeStatus(status);
}

function debug(...args) {
  if (typeof console !== "undefined" && console.debug) {
    console.debug("[Availability]", ...args);
  }
}

function setStatus(message, tone = "info") {
  const show = Boolean(message) && (tone === "error" || tone === "warning");
  statusBanner.hidden = !show;
  statusBanner.textContent = show ? message : "";
  statusBanner.className = `status-banner ${tone}`;
}

// Dec 10 2026 (Amit: "align the look and feel just same as how it is in this video - availability"): each match card
// also shows who is in, like the video - a green / amber bar, "11 in · 2 maybe · 1 out" and the first faces.
const AVATAR_COLORS = [["#2563eb", "#60a5fa"], ["#7c3aed", "#c084fc"], ["#db2777", "#fb7185"], ["#dc2626", "#f97316"], ["#0891b2", "#22d3ee"], ["#059669", "#34d399"], ["#4f46e5", "#818cf8"], ["#c026d3", "#f0abfc"]];
function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function avatarFor(name) {
  let hash = 0;
  for (const char of String(name || "player")) hash = ((hash * 31) + char.charCodeAt(0)) >>> 0;
  const [start, end] = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  const letters = String(name || "?").trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("") || "?";
  return `<span class="lk-avatar" style="--avatar-start:${start};--avatar-end:${end}" title="${escapeHtml(name)}">${escapeHtml(letters)}</span>`;
}
function teamSummary(fixture) {
  const names = Object.entries(fixture.availability_statuses || {});
  const going = names.filter(([, status]) => normalizeStatus(status) === "available").map(([name]) => name);
  const maybe = names.filter(([, status]) => normalizeStatus(status) === "maybe").length;
  const out = names.filter(([, status]) => normalizeStatus(status) === "unavailable").length;
  const total = going.length + maybe + out;
  if (!total) return "";
  const pct = (n) => `${Math.round((n / total) * 100)}%`;
  const faces = going.slice(0, 7).map(avatarFor).join("") + (going.length > 7 ? `<span class="lk-avatar lk-more">+${going.length - 7}</span>` : "");
  return `<div class="lk-team" aria-label="Team availability">
    <div class="lk-bar"><i class="in" style="width:${pct(going.length)}"></i><i class="maybe" style="width:${pct(maybe)}"></i><i class="out" style="width:${pct(out)}"></i></div>
    <div class="lk-team-count"><b>${going.length} in</b> · ${maybe} maybe · ${out} out</div>
    ${faces ? `<div class="lk-stack">${faces}</div>` : ""}
  </div>`;
}

function renderFixtures() {
  if (!payload?.member) {
    fixturesList.innerHTML = `<p class="empty-state">This account is not linked to a player profile yet.</p>`;
    return;
  }
  // Nov 19 2026 (Dhruvika: "these fixtures should show latest on top"): newest date first (no date: at the end)
  const newestFirst = [...(payload.fixtures || [])].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(b.details?.scheduled_time || "").localeCompare(String(a.details?.scheduled_time || "")));
  fixturesList.innerHTML = newestFirst
    .map((fixture) => {
      const currentStatus = fixture.availability_statuses?.[payload.member.name] || "no response";
      const selectedStatus = normalizeStatus(currentStatus);
      const highlighted = selectedFixtureId && String(fixture.id) === String(selectedFixtureId);
      const readOnly = Boolean(fixture.availability_read_only);
      return `
        <article class="detail-card availability-card lk-avail ${highlighted ? "active-card" : ""}" data-fixture-availability="${fixture.id}">
          <strong class="lk-avail-title">${escapeHtml(fixture.date_label)} · vs ${escapeHtml(fixture.opponent)}</strong>
          <p class="lk-avail-meta">${escapeHtml(fixture.details?.scheduled_time || "Time TBD")} · ${escapeHtml(fixture.details?.venue || "Venue TBD")}</p>
          <small>${fixture.date || "Date TBD"}</small>
          <small class="availability-current-status">Current status: <span class="status-pill ${selectedStatus === "available" ? "yes" : selectedStatus === "maybe" ? "maybe" : selectedStatus === "unavailable" ? "no" : "neutral"}">${statusLabel(selectedStatus)}</span></small>
          ${readOnly ? `<small>${fixture.availability_participated ? "Participation recorded" : "Availability is closed for this match."}</small>` : `<div class="availability-slider" role="group" aria-label="Availability selection">
            <form class="inline-actions" data-fixture-form="${fixture.id}">
              <div class="availability-quick-actions">
                <button class="status-toggle available ${selectedStatus === "available" ? "is-selected" : ""}" type="button" data-set-availability="available" aria-pressed="${selectedStatus === "available"}">Available</button>
                <button class="status-toggle maybe ${selectedStatus === "maybe" ? "is-selected" : ""}" type="button" data-set-availability="maybe" aria-pressed="${selectedStatus === "maybe"}">Maybe</button>
                <button class="status-toggle unavailable ${selectedStatus === "unavailable" ? "is-selected" : ""}" type="button" data-set-availability="unavailable" aria-pressed="${selectedStatus === "unavailable"}" aria-label="Not available"><span class="lk-wide">Not available</span><span class="lk-narrow" aria-hidden="true">No</span></button>
              </div>
            </form>
          </div>`}
          ${teamSummary(fixture)}
          ${fixture.scorecard_url ? `<a class="secondary-button availability-scorecard" href="${fixture.scorecard_url}">📋 View scorecard</a>` : ""}
        </article>
      `;
    })
    .join("") || `<p class="empty-state">No fixtures are stored yet for this club.</p>`;
}

async function loadAvailability() {
  debug("Loading availability page.");
  setStatus("Loading availability...", "info");
  payload = await getJson("/api/player/availability-data", true);
  renderFixtures();
  debug("Availability page loaded.", {
    clubId: payload.club?.id || "",
    fixtures: payload.fixtures?.length || 0,
    member: payload.member?.name || "",
  });
  setStatus(`Loaded ${payload.club.name} availability.`, "success");
  if (selectedFixtureId) {
    const highlightedCard = fixturesList.querySelector(`[data-fixture-availability="${CSS.escape(selectedFixtureId)}"]`);
    highlightedCard?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

fixturesList.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-set-availability]");
  if (!button) return;
  const form = button.closest("[data-fixture-form]");
  if (!form) return;
  const previousStatus = payload?.fixtures?.find((item) => String(item.id) === String(form.dataset.fixtureForm))?.availability_statuses?.[payload?.member?.name || ""] || "no response";
  try {
    button.disabled = true;
    patchLocalAvailability(form.dataset.fixtureForm, button.dataset.setAvailability);
    renderFixtures();
    setStatus(`Selected ${statusLabel(button.dataset.setAvailability)} for this fixture. Saving...`, "info");
    debug("Saving availability.", {
      fixtureId: form.dataset.fixtureForm,
      playerName: payload?.member?.name || "",
      clubId: payload?.club?.id || "",
      status: button.dataset.setAvailability,
    });
    payload = await postJson(
      "/api/player/availability",
      {
        fixture_id: form.dataset.fixtureForm,
        status: button.dataset.setAvailability,
        club_id: payload?.club?.id || "",
      },
      true
    );
    renderFixtures();
    debug("Availability saved.", {
      fixtureId: form.dataset.fixtureForm,
      playerName: payload?.member?.name || "",
    });
    setStatus("Availability saved.", "success");
  } catch (error) {
    patchLocalAvailability(form.dataset.fixtureForm, previousStatus);
    renderFixtures();
    debug("Availability save failed.", { error: error?.message || error });
    setStatus(error.message, "error");
  } finally {
    button.disabled = false;
  }
});

requireAuth()
  .then(async (auth) => {
    if (!auth) return;
    await loadAvailability();
  })
  .catch((error) => setStatus(error.message, "error"));
