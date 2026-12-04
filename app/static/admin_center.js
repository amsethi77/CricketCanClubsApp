let requireAuth;
let getJson;
let postJson;
let putJson;
let deleteJson;
let setPrimaryClubId;
let optionMarkup;

let statusBanner;
let clubForm;
let clubSelect;
let loadClubButton;
let clubStats;
let clubDetail;
let fixtureForm;
let fixtureIdInput;
let fixtureDateLabelInput;
let fixtureDateInput;
let fixtureOpponentInput;
let fixtureVenueInput;
let fixtureTypeInput;
let fixtureTimeInput;
let fixtureOversInput;
let fixtureYearInput;
let fixtureList;
let archiveSearchInput;
let refreshButton;
let archiveQueue;
let auditRefreshButton;
let auditLog;
let roleBadge;
let trafficCard;
let trafficSummary;
let trafficPeak;
let trafficSeries;
let trafficPeriod = "daily";
let trafficData = null;
let editingAdvertisementId = null;

let payload = null;
let auth = null;
let reviewQueue = [];
let selectedClubId = "";
let pendingDelete = { key: "", expiresAt: 0 };
let pendingDeleteTimer = null;
const adminDebugEnabled = ["localhost", "127.0.0.1", ""].includes(String(window.location.hostname || "").trim());

function adminDebug(...args) {
  if (adminDebugEnabled && typeof console !== "undefined" && console.debug) {
    console.debug("[AdminCenter]", ...args);
  }
}

function adminError(...args) {
  if (typeof console !== "undefined" && console.error) {
    console.error("[AdminCenter]", ...args);
  }
}

function setActionStatus(message, tone = "info") {
  setStatus(message, tone);
}

function prettyAuditAction(action) {
  const text = String(action || "").trim();
  if (!text) return "Updated item";
  const labels = {
    "auth.register": "Registration done",
    "auth.signin": "Login done",
    "club.select": "Selected club",
    "player.create": "Player added",
    "player.update": "Player updated",
    "player.unlink": "Player unlinked",
    "club.delete": "Club deleted",
    "fixture.create": "Fixture created",
    "fixture.update": "Fixture updated",
    "fixture.delete": "Fixture deleted",
    "availability.update": "Availability updated",
    "availability.season.update": "Season availability updated",
    "player.profile.update": "Player profile updated",
    "archive.upload": "Scorecard uploaded",
    "archive.extract": "Scorecard re-extracted",
    "archive.import": "Extracted scorecard imported",
    "archive.review.save": "Reviewed JSON saved",
    "archive.approve": "Scorecard approved",
    "archive.apply": "Archive applied",
  };
  return labels[text] || text.replace(/[_\.]+/g, " ").replace(/\b\w/g, (match) => match.toUpperCase());
}

function formatAuditDetail(details) {
  if (!details || typeof details !== "object") return "";
  const pairs = Object.entries(details)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .slice(0, 4)
    .map(([key, value]) => {
      const label = key.replace(/_/g, " ");
      const text = Array.isArray(value)
        ? value.join(", ")
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value);
      return `${label}: ${text}`;
    });
  return pairs.join(" · ");
}

function formatReviewAssessment(upload) {
  const assessment = upload?.review_llm_assessment;
  if (!assessment || typeof assessment !== "object") return "";
  const bits = [];
  if (assessment.has_both_innings === true) bits.push("Both innings detected");
  if (assessment.has_both_innings === false) bits.push("Single innings only");
  const duplicateIds = Array.isArray(assessment.possible_duplicate_archive_ids)
    ? assessment.possible_duplicate_archive_ids.filter(Boolean)
    : [];
  const companionIds = Array.isArray(assessment.possible_companion_archive_ids)
    ? assessment.possible_companion_archive_ids.filter(Boolean)
    : [];
  if (duplicateIds.length) bits.push(`Possible duplicates: ${duplicateIds.join(", ")}`);
  if (companionIds.length) bits.push(`Companion archives: ${companionIds.join(", ")}`);
  if (assessment.review_notes) bits.push(String(assessment.review_notes));
  return bits.join(" · ");
}

function reviewAssessmentChips(upload) {
  const assessment = upload?.review_llm_assessment;
  if (!assessment || typeof assessment !== "object") return [];
  const chips = [];
  if (assessment.has_both_innings === true) chips.push("Both innings found");
  if (assessment.has_both_innings === false) chips.push("Single innings only");
  const duplicates = Array.isArray(assessment.possible_duplicate_archive_ids)
    ? assessment.possible_duplicate_archive_ids.filter(Boolean)
    : [];
  const companions = Array.isArray(assessment.possible_companion_archive_ids)
    ? assessment.possible_companion_archive_ids.filter(Boolean)
    : [];
  if (duplicates.length) chips.push(`Possible duplicates: ${duplicates.join(", ")}`);
  if (companions.length) chips.push(`Possible companion archives: ${companions.join(", ")}`);
  if (assessment.review_notes) chips.push(String(assessment.review_notes));
  return chips;
}

function reviewSummaryText(upload) {
  const assessment = upload?.review_llm_assessment;
  const chips = [];
  if (assessment && typeof assessment === "object") {
    if (assessment.has_both_innings === true) chips.push("Both innings detected");
    if (assessment.has_both_innings === false) chips.push("Single innings only");
    const duplicateCount = Array.isArray(assessment.possible_duplicate_archive_ids)
      ? assessment.possible_duplicate_archive_ids.filter(Boolean).length
      : 0;
    const companionCount = Array.isArray(assessment.possible_companion_archive_ids)
      ? assessment.possible_companion_archive_ids.filter(Boolean).length
      : 0;
    if (duplicateCount) chips.push(`${duplicateCount} possible duplicate${duplicateCount === 1 ? "" : "s"}`);
    if (companionCount) chips.push(`${companionCount} possible companion archive${companionCount === 1 ? "" : "s"}`);
  }
  if (!chips.length && String(upload?.review_llm_model || "").trim()) {
    chips.push("LLM reviewed and enriched the template");
  }
  return chips.join(" · ") || "Review the extracted JSON before approving.";
}

function reviewRawOutput(upload) {
  return String(upload?.review_llm_notes || "").trim();
}

function activateAdminSection(sectionName, updateHash = true) {
  const panels = [...document.querySelectorAll("[data-admin-section-panel]")];
  if (!panels.length) return;
  const available = panels.map((panel) => panel.dataset.adminSectionPanel);
  const active = available.includes(sectionName) ? sectionName : "club-maintenance";
  document.querySelectorAll("[data-admin-section]").forEach((button) => {
    const selected = button.dataset.adminSection === active;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  panels.forEach((panel) => {
    panel.hidden = panel.dataset.adminSectionPanel !== active;
  });
  if (updateHash && window.location.hash !== `#${active}`) {
    window.history.replaceState(null, "", `#${active}`);
  }
}

function bootstrapAdminCenter() {
  const pages = window.CricketClubAppPages;
  if (!pages) {
    adminDebug("Shared helpers are not ready yet. Retrying.");
    return false;
  }
  ({
    requireAuth,
    getJson,
    postJson,
    putJson,
    deleteJson,
    setPrimaryClubId,
    optionMarkup,
  } = pages);

  statusBanner = document.getElementById("adminCenterStatus");
  clubForm = document.getElementById("adminClubForm");
  clubSelect = document.getElementById("adminClubSelect");
  loadClubButton = document.getElementById("adminLoadClubButton");
  clubStats = document.getElementById("adminClubStats");
  clubDetail = document.getElementById("adminClubDetail");
  fixtureForm = document.getElementById("adminFixtureForm");
  fixtureIdInput = document.getElementById("adminFixtureId");
  fixtureDateLabelInput = document.getElementById("adminFixtureDateLabel");
  fixtureDateInput = document.getElementById("adminFixtureDate");
  fixtureOpponentInput = document.getElementById("adminFixtureOpponent");
  fixtureVenueInput = document.getElementById("adminFixtureVenue");
  fixtureTypeInput = document.getElementById("adminFixtureType");
  fixtureTimeInput = document.getElementById("adminFixtureTime");
  fixtureOversInput = document.getElementById("adminFixtureOvers");
  fixtureYearInput = document.getElementById("adminSeasonYear");
  fixtureList = document.getElementById("adminFixtureList");
  archiveSearchInput = document.getElementById("adminArchiveSearch");
  refreshButton = document.getElementById("adminRefreshButton");
  archiveQueue = document.getElementById("adminReviewQueue");
  auditRefreshButton = document.getElementById("adminAuditRefreshButton");
  auditLog = document.getElementById("adminAuditLog");
  roleBadge = document.getElementById("adminRoleBadge");
  trafficCard = document.getElementById("adminTrafficCard");
  trafficSummary = document.getElementById("adminTrafficSummary");
  trafficPeak = document.getElementById("adminTrafficPeak");
  trafficSeries = document.getElementById("adminTrafficSeries");
  adminDebug("Admin Center ready.", {
    hasClubForm: !!clubForm,
    hasClubSelect: !!clubSelect,
    hasArchiveQueue: !!archiveQueue,
    hasAuditLog: !!auditLog,
  });
  return true;
}

function setStatus(message, tone = "info") {
  if (!statusBanner) return;
  const show = Boolean(message);
  statusBanner.hidden = !show;
  statusBanner.textContent = show ? message : "";
  statusBanner.className = `status-banner ${tone}`;
}

function renderRolePermissions(data = null) {
  const box = document.getElementById("adminRolePermissions");
  if (!box) return;
  const saveButton = document.getElementById("adminRolePermissionsSave");
  if (!data) {
    box.innerHTML = `<p class="empty-state">Loading role permissions...</p>`;
    return;
  }
  const catalog = Array.isArray(data.catalog) ? data.catalog : [];
  const superadmin = data.superadmin || { role_name: "superadmin", display_name: "Superadmin", permissions: [] };
  const roles = Array.isArray(data.roles) ? data.roles : [];
  const canEdit = data.editable === true;
  if (saveButton) saveButton.disabled = !canEdit;
  const superadminPermissions = catalog.map((item) => item.permission);
  const roleColumns = [
    { role_name: "superadmin", display_name: "Superadmin", permissions: superadminPermissions, fixed: true },
    ...roles.map((role) => ({ ...role, fixed: !canEdit })),
  ];
  box.innerHTML = `
    <div class="rbac-matrix-wrap">
      <table class="rbac-matrix">
        <thead>
          <tr>
            <th scope="col">Responsibility</th>
            ${roleColumns.map((role) => `
              <th scope="col">
                <strong>${escapeHtml(role.role_name === "club_admin" ? "Club admin" : role.role_name === "captain" ? "Captain" : role.role_name === "player" ? "Player" : role.display_name || role.role_name)}</strong>
                ${role.fixed ? `<small>Fixed</small>` : `<small>Editable</small>`}
              </th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${catalog.map((item) => `
            <tr>
              <th scope="row">
                <b>${escapeHtml(item.description)}</b>
                <small>${escapeHtml(item.permission.replace(/_/g, " "))}</small>
              </th>
              ${roleColumns.map((role) => {
                const checked = role.fixed || (role.permissions || []).includes(item.permission);
                return `
                  <td data-role-permissions="${escapeHtml(role.role_name)}" data-role-fixed="${role.fixed ? "1" : "0"}">
                    <label class="rbac-check" title="${escapeHtml(item.description)}">
                      <input type="checkbox" value="${escapeHtml(item.permission)}" ${checked ? "checked" : ""} ${role.fixed ? "disabled" : ""} aria-label="${escapeHtml(role.display_name || role.role_name)}: ${escapeHtml(item.description)}" />
                      <span aria-hidden="true"></span>
                    </label>
                  </td>`;
              }).join("")}
            </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
}

async function loadRolePermissions() {
  const box = document.getElementById("adminRolePermissions");
  if (!box) return;
  try {
    const data = await getJson("/api/admin/roles/permissions", true);
    renderRolePermissions(data);
  } catch (error) {
    box.innerHTML = `<p class="empty-state">${escapeHtml(error.message || "Roles could not be loaded.")}</p>`;
  }
}

async function saveRolePermissions() {
  const cells = [...document.querySelectorAll("[data-role-permissions]")];
  const editableNames = [...new Set(cells
    .filter((cell) => cell.dataset.rolePermissions !== "superadmin" && cell.dataset.roleFixed !== "1")
    .map((cell) => cell.dataset.rolePermissions))];
  const saveButton = document.getElementById("adminRolePermissionsSave");
  let saved = 0;
  if (saveButton) {
    saveButton.disabled = true;
    saveButton.textContent = "Saving...";
  }
  setStatus("Saving RBAC - Permissions...", "warning");
  try {
    for (const roleName of editableNames) {
      const permissions = [...document.querySelectorAll(`[data-role-permissions="${roleName}"] input[type="checkbox"]:checked`)]
        .map((input) => input.value);
      await putJson(`/api/admin/roles/permissions?role_name=${encodeURIComponent(roleName)}`, { permissions }, true);
      saved += 1;
    }
    await refreshAll();
    setStatus(saved ? "RBAC - Permissions saved successfully." : "No editable roles to save.", saved ? "success" : "warning");
  } finally {
    if (saveButton) {
      saveButton.disabled = false;
      saveButton.textContent = "Save role permissions";
    }
  }
}

function renderRoleBadge() {
  if (!roleBadge) return;
  const role = String(
    auth?.user?.effective_role ||
      auth?.user?.role ||
      auth?.user?.roles?.[0] ||
      ""
  ).trim();
  const label = role ? role.replace(/_/g, " ") : "role unavailable";
  roleBadge.textContent = `Signed in as ${label}`;
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function confirmTypedDelete(message, expectedValue, button = null) {
  const expected = String(expectedValue || "").trim();
  const key = expected ? `delete:${expected.toLowerCase()}` : `delete:${String(message || "").toLowerCase()}`;
  const now = Date.now();
  if (pendingDelete.key === key && pendingDelete.expiresAt > now) {
    pendingDelete = { key: "", expiresAt: 0 };
    if (pendingDeleteTimer) {
      clearTimeout(pendingDeleteTimer);
      pendingDeleteTimer = null;
    }
    if (button) {
      button.textContent = button.dataset.originalLabel || button.textContent;
      button.classList.remove("armed-delete");
    }
    return true;
  }
  pendingDelete = { key, expiresAt: now + 5000 };
  if (pendingDeleteTimer) {
    clearTimeout(pendingDeleteTimer);
  }
  pendingDeleteTimer = window.setTimeout(() => {
    if (pendingDelete.key === key) {
      pendingDelete = { key: "", expiresAt: 0 };
      if (button) {
        button.textContent = button.dataset.originalLabel || button.textContent;
        button.classList.remove("armed-delete");
      }
      setStatus("Delete confirmation timed out.", "info");
    }
  }, 5000);
  if (button) {
    button.dataset.originalLabel = button.dataset.originalLabel || button.textContent;
    button.textContent = `Click again: ${button.dataset.originalLabel}`;
    button.classList.add("armed-delete");
  }
  setStatus(`${message} Click the same delete button again within 5 seconds to confirm.`, "warning");
  return false;
}

// Progress and result shown ON the scorecard card (the page-top banner is out of sight while you are
// scrolled down to a card). README "Re-extract uses the AI reader".
const archiveBusy = new Set();

function archiveCardNote(uploadId, message, tone = "info", atTop = false) {
  const card = archiveQueue?.querySelector(`[data-admin-upload="${uploadId}"]`);
  if (!card) return;
  let note = card.querySelector(".admin-card-note");
  if (!message) {
    note?.remove();
    return;
  }
  if (note && atTop) {
    note.remove();
    note = null;
  }
  if (!note) {
    note = document.createElement("p");
    note.className = "admin-card-note";
    note.setAttribute("role", "status");
    const row = card.querySelector('[data-action="extract"]')?.parentElement;
    if (row && !atTop) row.before(note);
    else card.prepend(note);
  }
  const colours = { warning: ["#fff7ed", "#9a3412"], success: ["#ecfdf5", "#065f46"], error: ["#fef2f2", "#991b1b"], info: ["#eff6ff", "#1e3a8a"] };
  const [bg, fg] = colours[tone] || colours.info;
  note.style.cssText = `margin:12px 0;padding:12px 14px;border-radius:12px;font-weight:700;line-height:1.4;background:${bg};color:${fg}`;
  note.textContent = message;
}

async function runArchiveAction(action, uploadId, button = null, reviewText = "") {
  // The button has both an onclick and the list's click listener: run each action only once at a time.
  const busyKey = `${uploadId}:${action}`;
  if (archiveBusy.has(busyKey)) return false;
  archiveBusy.add(busyKey);
  try {
    return await runArchiveActionOnce(action, uploadId, button, reviewText);
  } finally {
    archiveBusy.delete(busyKey);
  }
}

async function runArchiveActionOnce(action, uploadId, button = null, reviewText = "") {
  const card = archiveQueue?.querySelector(`[data-admin-upload="${uploadId}"]`);
  if (!card) {
    const error = new Error("Archive card not found.");
    adminError("Archive action failed.", error);
    setStatus(error.message, "error");
    return false;
  }
  const textarea = card.querySelector(".admin-review-text");
  let resultNote = "";
  const buttonLabel = button ? button.textContent : "";
  try {
    if (action === "extract") {
      adminDebug("Review started for archive image.", { uploadId });
      setActionStatus("Re-extracting archive...", "warning");
      if (button) {
        button.disabled = true;
        button.textContent = "Reading…";
      }
      archiveCardNote(uploadId, "⏳ Reading the scorecard… this can take up to a minute. Please keep this page open.", "warning");
      const result = await postJson(`/api/archive/${uploadId}/extract`, {}, true);
      resultNote = `✅ ${result?.message || "Scorecard re-extracted."}`;
      setStatus("Scorecard re-extracted.", "success");
    } else if (action === "save") {
      const textValue = String(reviewText || textarea?.value || "").trim();
      if (!textValue) {
        setStatus("Paste the reviewed JSON before saving.", "error");
        return false;
      }
      adminDebug("Saving reviewed JSON for archive.", { uploadId, textLength: textValue.length });
      setActionStatus("Saving reviewed JSON...", "warning");
      await postJson(`/api/admin/archive/${uploadId}/review`, { text: textValue }, true);
      resultNote = "✅ Reviewed JSON saved.";
      setStatus("Reviewed extraction saved.", "success");
    } else if (action === "approve") {
      const textValue = String(reviewText || textarea?.value || "").trim();
      if (!textValue) {
        setStatus("Paste the reviewed JSON before approving.", "error");
        return false;
      }
      adminDebug("Approving reviewed scorecard.", { uploadId, textLength: textValue.length });
      setActionStatus("Saving JSON and approving archive...", "warning");
      await postJson(`/api/admin/archive/${uploadId}/approve`, { text: textValue }, true);
      setStatus("Archive approved.", "success");
    } else if (action === "delete") {
      adminDebug("Deleting archive record.", { uploadId });
      if (!confirmTypedDelete("Delete this archive record?", uploadId, button)) return false;
      setActionStatus("Deleting archive record...", "warning");
      await deleteJson(`/api/admin/archive/${uploadId}`, true);
      setStatus("Archive deleted.", "success");
    } else {
      return false;
    }
    await refreshAll();
    if (resultNote) {
      archiveCardNote(uploadId, resultNote, "success", true);
      archiveQueue?.querySelector(`[data-admin-upload="${uploadId}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    return true;
  } catch (error) {
    adminError("Archive action failed.", error);
    setStatus(error.message, "error");
    archiveCardNote(uploadId, `⚠️ ${error.message}`, "error");
    return false;
  } finally {
    if (button && button.isConnected) {
      button.disabled = false;
      if (buttonLabel) button.textContent = buttonLabel;
    }
  }
}

function clubId() {
  return selectedClubId || clubSelect?.value || auth?.user?.current_club_id || auth?.user?.primary_club_id || "";
}

function availableClubs(dashboard = payload) {
  const merged = [];
  const seen = new Set();
  for (const source of [auth?.clubs, dashboard?.clubs]) {
    if (!Array.isArray(source)) continue;
    for (const club of source) {
      const id = String(club?.id || "").trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      merged.push(club);
    }
  }
  return merged;
}

function selectedClub() {
  const clubs = availableClubs();
  return clubs.find((club) => club.id === clubId()) || clubs[0] || null;
}

function focusedClub(dashboard = payload) {
  return dashboard?.focus_club || dashboard?.club || selectedClub() || {};
}

function renderedClubId() {
  return String(clubDetail?.querySelector("[data-admin-club]")?.dataset?.adminClub || selectedClubId || clubId() || "").trim();
}

async function deleteClubRosterItem(targetType, targetId) {
  const club = focusedClub(payload);
  const activeClubId = renderedClubId() || club.id || "";
  if (!club || !activeClubId) {
    const error = new Error("No club is currently loaded.");
    adminError("Club action blocked.", error);
    setStatus(error.message, "error");
    return;
  }
  if (targetType === "club") {
    const clubName = club.name || "this club";
    if (!confirmTypedDelete(`Delete ${clubName}? Only a club with no players and no matches can be deleted.`, clubName)) {
      return;
    }
    try {
      setActionStatus(`Deleting ${clubName}...`, "warning");
      await deleteJson(`/api/admin/clubs/${encodeURIComponent(activeClubId)}`, true);
      setStatus(`${clubName} deleted.`, "success");
      await refreshAll();
    } catch (error) {
      adminError("Club delete failed.", error);
      setStatus(error.message, "error");
    }
    return;
  }
  const member = (payload?.members || payload?.all_members || []).find((item) => String(item.id || "") === String(targetId || ""));
  const memberName = member?.name || "this player";
  if (!confirmTypedDelete(`Remove ${memberName} from ${club.name || "this club"}?`, memberName)) {
    return;
  }
  try {
    setActionStatus(`Unlinking ${memberName} from ${club.name || "the club"}...`, "warning");
    await deleteJson(`/api/admin/clubs/${encodeURIComponent(activeClubId)}/members/${encodeURIComponent(targetId)}`, true);
    setStatus(`${memberName} removed from ${club.name || "the club"}.`, "success");
    await refreshAll();
  } catch (error) {
    adminError("Member unlink failed.", error);
    setStatus(error.message, "error");
  }
}

window.CricketClubAppAdminCenterDelete = deleteClubRosterItem;

function selectedClubKeys(dashboard = payload) {
  const club = dashboard?.club || dashboard?.focus_club || selectedClub() || {};
  const clubIdValue = String(club.id || club.club_id || "").trim().toLowerCase();
  const clubNameValue = String(club.name || "").trim().toLowerCase();
  const clubShortNameValue = String(club.short_name || "").trim().toLowerCase();
  return { clubIdValue, clubNameValue, clubShortNameValue };
}

function normalizeClubList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || "").trim().toLowerCase()).filter(Boolean);
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return [];
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item || "").trim().toLowerCase()).filter(Boolean);
      }
    } catch {
      return text.split(/[,;|]/).map((item) => String(item || "").trim().toLowerCase()).filter(Boolean);
    }
  }
  return [];
}

function clubMatchesSelection(club, selected) {
  if (!club || !selected) return false;
  const clubIdValue = String(selected.id || selected.club_id || "").trim().toLowerCase();
  const clubNameValue = String(selected.name || "").trim().toLowerCase();
  const clubShortNameValue = String(selected.short_name || "").trim().toLowerCase();
  const targetId = String(club.club_id || club.id || "").trim().toLowerCase();
  const targetName = String(club.club_name || club.name || "").trim().toLowerCase();
  const targetShortName = String(club.short_name || "").trim().toLowerCase();
  return (
    (clubIdValue && targetId === clubIdValue) ||
    (clubNameValue && (targetName === clubNameValue || targetShortName === clubNameValue)) ||
    (clubShortNameValue && (targetName === clubShortNameValue || targetShortName === clubShortNameValue))
  );
}

function memberMatchesClub(member, club) {
  if (!member || !club) return false;
  if (clubMatchesSelection(member, club)) {
    return true;
  }
  const memberships = Array.isArray(member.club_memberships)
    ? member.club_memberships
    : Array.isArray(member.team_memberships)
      ? member.team_memberships
      : [];
  return memberships.some((membership) => clubMatchesSelection(membership, club));
}

function filterMembersForClub(dashboard, club) {
  const source = Array.isArray(dashboard?.all_members) && dashboard.all_members.length
    ? dashboard.all_members
    : Array.isArray(dashboard?.members)
      ? dashboard.members
      : [];
  return source.filter((member) => memberMatchesClub(member, club));
}

function fixtureMatchesClub(fixture, club) {
  if (!fixture || !club) return false;
  const clubIdValue = String(club.id || club.club_id || "").trim().toLowerCase();
  const clubNameValue = String(club.name || "").trim().toLowerCase();
  const clubShortNameValue = String(club.short_name || "").trim().toLowerCase();
  const fixtureClubId = String(fixture.club_id || "").trim().toLowerCase();
  const fixtureClubName = String(fixture.club_name || fixture.details?.club_name || "").trim().toLowerCase();
  return (
    (clubIdValue && fixtureClubId === clubIdValue) ||
    (clubNameValue && (fixtureClubName === clubNameValue || fixtureClubName === clubShortNameValue)) ||
    (clubShortNameValue && fixtureClubName === clubShortNameValue)
  );
}

function filterFixturesForClub(dashboard, club) {
  const source = Array.isArray(dashboard?.all_fixtures) && dashboard.all_fixtures.length
    ? dashboard.all_fixtures
    : Array.isArray(dashboard?.fixtures)
      ? dashboard.fixtures
      : [];
  return source.filter((fixture) => fixtureMatchesClub(fixture, club));
}

function archiveMatchesClub(upload, club) {
  if (!upload || !club) return false;
  const clubIdValue = String(club.id || club.club_id || "").trim().toLowerCase();
  const clubNameValue = String(club.name || "").trim().toLowerCase();
  const clubShortNameValue = String(club.short_name || "").trim().toLowerCase();
  const resolvedClubIds = normalizeClubList(upload.resolved_club_ids || upload.club_ids || upload.club_id || "");
  const resolvedClubNames = normalizeClubList(upload.resolved_club_names || upload.club_names || upload.club_name || "");
  return (
    (clubIdValue && resolvedClubIds.includes(clubIdValue)) ||
    (clubNameValue && (resolvedClubNames.includes(clubNameValue) || resolvedClubNames.includes(clubShortNameValue))) ||
    (clubShortNameValue && resolvedClubNames.includes(clubShortNameValue))
  );
}

function filterArchivesForClub(dashboard, club) {
  const source = Array.isArray(dashboard?.all_archive_uploads) && dashboard.all_archive_uploads.length
    ? dashboard.all_archive_uploads
    : Array.isArray(dashboard?.archive_uploads)
      ? dashboard.archive_uploads
      : [];
  return source.filter((upload) => archiveMatchesClub(upload, club));
}

function archiveBelongsToSelectedClub(upload) {
  const club = selectedClub();
  if (!club) {
    return true;
  }
  return archiveMatchesClub(upload, club);
}

function blankTemplatePlayer(didNotBat = false) {
  if (didNotBat) {
    return {
      player: { name: null, normalized_name: null, member_id: null },
      runs: null,
      dismissal: { type: "did_not_bat" },
    };
  }
  return {
    player: { name: null, normalized_name: null, member_id: null },
    runs: null,
    balls: null,
    fours: null,
    sixes: null,
    strike_rate: null,
    dismissal: { type: null, fielder: null, bowler: null },
  };
}

function blankTemplateBowler() {
  return {
    player: { name: null, normalized_name: null },
    overs: null,
    runs_conceded: null,
    wickets: null,
    economy: null,
  };
}

function reviewTemplateForUpload(upload) {
  if (upload?.extraction_template && typeof upload.extraction_template === "object") {
    return upload.extraction_template;
  }
  const draft = upload?.draft_scorecard || {};
  return {
    meta: {
      source: upload?.ocr_engine || null,
      processed_by: upload?.ocr_pipeline || null,
      confidence: upload?.confidence || null,
      status: "template",
      created_at: upload?.created_at || null,
      updated_at: upload?.ocr_processed_at || upload?.updated_at || null,
    },
    match: {
      match_id: upload?.match_id || null,
      match_type: "club",
      format: upload?.match_format || null,
      date: upload?.archive_date || upload?.scorecard_date || upload?.photo_taken_at || null,
      venue: upload?.venue || null,
      teams: {
        team_1: null,
        team_2: null,
      },
      overs_limit: upload?.overs_limit || null,
    },
    innings: [
      {
        inning_number: 1,
        batting_team: null,
        bowling_team: null,
        summary: {
          runs: draft.heartlake_runs || null,
          wickets: draft.heartlake_wickets || null,
          overs: draft.heartlake_overs || null,
          balls: upload?.inning_1_balls || null,
        },
        batting: Array.from({ length: 10 }, () => blankTemplatePlayer()).concat([blankTemplatePlayer(true)]),
        bowling: [blankTemplateBowler()],
        extras: {
          wides: null,
          no_balls: null,
          byes: null,
          leg_byes: null,
          penalties: null,
          total: null,
        },
      },
      {
        inning_number: 2,
        batting_team: null,
        bowling_team: null,
        summary: {
          runs: draft.opponent_runs || null,
          wickets: draft.opponent_wickets || null,
          overs: draft.opponent_overs || null,
          balls: upload?.inning_2_balls || null,
        },
        batting: Array.from({ length: 10 }, () => blankTemplatePlayer()).concat([blankTemplatePlayer(true)]),
        bowling: [blankTemplateBowler()],
        extras: {
          wides: null,
          no_balls: null,
          byes: null,
          leg_byes: null,
          penalties: null,
          total: null,
        },
      },
    ],
    validation: {
      inning_1_total: draft.heartlake_runs || null,
      inning_2_total: draft.opponent_runs || null,
      expected_result: draft.result || null,
      is_consistent: null,
      notes: null,
    },
  };
}

// Nov 3 2026 (Amit): the review JSON shows the Match ID (parent) and each innings ID (children), the same IDs
// as on Scorecards: match.match_code "M-XXXXXXXX", innings[n].innings_id "M-XXXXXXXX-I1" ... (Test: up to -I4).
function matchCodeForUpload(upload) {
  const clean = String(upload?.id || "").replace(/^[af]-/, "").replace(/[^0-9a-z]/gi, "").slice(0, 8).toUpperCase();
  return clean ? `M-${clean}` : "";
}

function withMatchIds(template, upload) {
  const code = matchCodeForUpload(upload);
  if (!code || !template || typeof template !== "object") return template;
  const out = { ...template, match: { match_code: code, ...(template.match || {}) } };
  out.match.match_code = code;
  const innings = Array.isArray(template.innings) ? template.innings : [];
  const numbers = innings.map((inn) => Number(inn && inn.inning_number) || 0);
  const useWritten = numbers.every((n) => n >= 1) && new Set(numbers).size === numbers.length;
  out.innings = innings.map((inn, index) => {
    const id = `${code}-I${useWritten ? numbers[index] : index + 1}`;
    return { innings_id: id, ...inn, innings_id: id };
  });
  return out;
}

function reviewTextForUpload(upload) {
  const exact = String(upload?.review_template_json || "").trim();
  if (exact) {
    try {
      return JSON.stringify(withMatchIds(JSON.parse(exact), upload), null, 2);
    } catch (error) {
      return exact;
    }
  }
  const template = reviewTemplateForUpload(upload);
  return JSON.stringify(withMatchIds(template, upload), null, 2);
}

function renderClubSelect(dashboard = payload) {
  const clubs = availableClubs(dashboard);
  adminDebug("Rendering club selector.", {
    clubCount: clubs.length,
    selectedClubId,
  });
  const current = selectedClubId || focusedClub(dashboard)?.id || clubId() || clubs[0]?.id || "";
  clubSelect.innerHTML = optionMarkup(clubs, "id", (club) => `${club.name} · ${club.season || "Season TBD"}`);
  clubSelect.value = current;
}

function renderClubStats(dashboard) {
  // Nov 21 2026 (Dhruvika: "Members shows 161 but actual players are different"): Members was the server's count of
  // every player record it had scoped to the club (not the club's roster), and Teams / Top Batter read fields the
  // server never sends (always 0 / TBD). Now Members and Teams are the same lists as Club Maintenance's roster and
  // teams, and Top Batter is the season's leading run scorer for this club.
  const summary = dashboard?.summary || {};
  const club = focusedClub(dashboard);
  const members = Array.isArray(dashboard?.members) ? dashboard.members.length : summary.member_count || 0;
  const teams = Array.isArray(dashboard?.teams) ? dashboard.teams.length : 0;
  const season = dashboard?.selected_season_year || dashboard?.default_season_year || "";
  const seasonNote = season ? `<p>${escapeHtml(season)} season</p>` : "";
  const topBatter = summary.batting_leader || summary.top_batter || "";
  const topRuns = summary.batting_leader_runs || summary.top_batter_runs || 0;
  // Nov 21 2026 (Dhruvika: "Amit CC has only 1 game and just 15 members"): every count says what it counts - the
  // season numbers and the all-seasons totals - and "Matches played" is the club's real games (each match once, the
  // same count as Stats -> Captains: wins and losses).
  clubStats.innerHTML = `
    <article class="summary-card"><span>Selected club</span><strong>${escapeHtml(club.name || "TBD")}</strong></article>
    <article class="summary-card"><span>Members</span><strong>${members}</strong><p>players on the club roster</p></article>
    <article class="summary-card"><span>Matches played</span><strong data-club-matches>…</strong><p data-club-matches-note>all seasons</p></article>
    <article class="summary-card"><span>Teams</span><strong>${teams}</strong></article>
    <article class="summary-card"><span>Fixtures</span><strong>${summary.fixture_count || 0}</strong>${seasonNote}</article>
    <article class="summary-card"><span>Uploaded scorecards</span><strong>${summary.archive_count || 0}</strong>${seasonNote}</article>
    <article class="summary-card"><span>Top Batter</span><strong>${escapeHtml(topBatter || "TBD")}</strong><p>${topBatter ? `${topRuns} runs${season ? ` in ${escapeHtml(season)}` : ""}` : `no runs yet${season ? ` in ${escapeHtml(season)}` : ""}`}</p></article>
  `;
  const clubIdForMatches = String(club.id || "");
  if (clubIdForMatches) {
    getJson(`/api/stats/captains?club_id=${encodeURIComponent(clubIdForMatches)}`, true)
      .then((data) => {
        if (String(focusedClub(payload)?.id || "") !== clubIdForMatches) return; // another club was picked meanwhile
        const totals = (data && data.totals) || {};
        const box = clubStats.querySelector("[data-club-matches]");
        const note = clubStats.querySelector("[data-club-matches-note]");
        if (box) box.textContent = String(totals.played || 0);
        if (note) note.textContent = `all seasons${totals.played ? ` · ${totals.won || 0} won, ${totals.lost || 0} lost` : ""}`;
      })
      .catch(() => {
        const box = clubStats.querySelector("[data-club-matches]");
        if (box) box.textContent = "–";
      });
  }
}

function renderClubDetail(dashboard) {
  adminDebug("Showing club details.", {
    clubId: focusedClub(dashboard)?.id || "",
    memberCount: Array.isArray(dashboard?.members) ? dashboard.members.length : 0,
  });
  const club = focusedClub(dashboard);
  const members = Array.isArray(dashboard?.members) ? dashboard.members : [];
  const teams = Array.isArray(dashboard?.teams) ? dashboard.teams : [];
  const isDisabled = club.is_disabled === true || ["1", "true", "yes", "disabled"].includes(String(club.is_disabled || "").trim().toLowerCase());
  const clubStatus = isDisabled
    ? '<p class="status-banner error">Disabled · members cannot access this club.</p>'
    : '<p class="status-banner success">Active</p>';
  const clubToggleAction = isDisabled
    ? `<form method="post" action="/api/admin/clubs/${encodeURIComponent(club.id || "")}/enable"><button class="secondary-button" type="submit">Re-enable club</button></form>`
    : `<form method="post" action="/api/admin/clubs/${encodeURIComponent(club.id || "")}/disable">
        <label class="stack-label">Type the exact club name to confirm disabling
          <input name="confirmation" type="text" placeholder="${escapeHtml(club.name || "")}" autocomplete="off" required />
        </label>
        <button class="secondary-button" type="submit">Disable club</button>
      </form>`;
  // Nov 14 2026 (Dhruvika: "improve the ui of club roster"): a compact, searchable grid of players. Each player's
  // removal form is the same as before (type the exact name, "Remove from club"); it opens from the "Remove" button.
  const initials = (name) => String(name || "?").trim().split(/\s+/).map((part) => part[0] || "").join("").slice(0, 2).toUpperCase() || "?";
  const memberCards = members.length
    ? members
        .map((member) => {
          const fullName = String(member.full_name || "").trim();
          const showFull = fullName && fullName.toLowerCase() !== String(member.name || "").trim().toLowerCase();
          const isTestPlayer = /^test(?:\s|$)/i.test(String(member.name || "")) || /^test(?:\s|$)/i.test(fullName);
          const search = [member.name, fullName, member.role, member.phone, member.team_name, member.player_id].filter(Boolean).join(" ").toLowerCase();
          return `
            <article class="detail-card admin-member-card acr-card" data-admin-member="${escapeHtml(member.id || "")}" data-club="${escapeHtml(club.id || "")}" data-search="${escapeHtml(search)}"${isTestPlayer ? ' data-test-player="true"' : ""}>
              <div class="acr-main">
                <span class="acr-avatar" aria-hidden="true">${escapeHtml(initials(member.name))}</span>
                <div class="acr-who">
                  <strong>${escapeHtml(member.name || "Player")}</strong>
                  ${showFull ? `<p>${escapeHtml(fullName)}</p>` : ""}
                  <div class="acr-tags">
                    <span class="acr-tag acr-role">${escapeHtml(member.role || "player")}</span>
                    ${member.player_id ? `<span class="acr-tag">ID ${escapeHtml(member.player_id)}</span>` : ""}
                    <span class="acr-tag${member.phone ? "" : " is-empty"}">${member.phone ? "📱 " + escapeHtml(member.phone) : "No mobile"}</span>
                    ${member.team_name ? `<span class="acr-tag">🏏 ${escapeHtml(member.team_name)}</span>` : ""}
                  </div>
                </div>
                <div class="acr-actions">
                  ${isTestPlayer ? `<label class="acr-bulk-check"><input type="checkbox" data-test-player-check aria-label="Select ${escapeHtml(member.name || "test player")} for bulk removal" /> Select</label>` : ""}
                  <button class="acr-edit-toggle" type="button" data-roster-edit aria-expanded="false">✏️ Edit</button>
                  <button class="acr-remove-toggle" type="button" data-roster-remove aria-expanded="false">Remove</button>
                </div>
              </div>
              <form class="acr-edit" data-roster-edit-form hidden></form>
              <form class="admin-delete-form acr-remove" method="post" action="/api/admin/clubs/${encodeURIComponent(club.id || "")}/members/${encodeURIComponent(member.id || "")}/delete" hidden>
                <label class="stack-label">
                  Type the exact player name to confirm removal
                  <input name="confirmation" type="text" placeholder="${escapeHtml(member.name || "")}" autocomplete="off" required />
                </label>
                <div class="acr-remove-actions">
                  <button class="danger-button" type="submit">Remove from club</button>
                  <button class="secondary-button" type="button" data-roster-cancel>Cancel</button>
                </div>
              </form>
            </article>
          `;
        })
        .join("")
    : `<p class="empty-state">No club members are linked to this club yet.</p>`;
  clubDetail.innerHTML = `
    <article class="detail-card admin-club-card" data-admin-club="${escapeHtml(club.id || "")}">
      <strong>${escapeHtml(club.name || "Selected club")}</strong>
      <p>${escapeHtml(club.short_name || "")} · ${escapeHtml(club.season || "Season TBD")}</p>
      ${clubStatus}
      <small>${members.length} players · ${teams.length} teams · ${escapeHtml(club.city || "City TBD")} · ${escapeHtml(club.country || "Country TBD")}</small>
      ${clubToggleAction}
      <form class="admin-delete-form" method="post" action="/api/admin/clubs/${encodeURIComponent(club.id || "")}/delete" data-delete-club-form>
        <p class="empty-state" data-delete-club-note hidden></p>
        <label class="stack-label">
          Type the exact club name to confirm deletion
          <input name="confirmation" type="text" placeholder="${escapeHtml(club.name || "")}" autocomplete="off" required />
        </label>
        <button class="danger-button" type="submit">Delete club</button>
      </form>
    </article>
    <article class="stack-card admin-roster-panel">
      <div class="panel-head compact-head acr-head">
        <div>
          <p class="section-kicker">Players</p>
          <h3>Club roster <span class="acr-count">${members.length}</span></h3>
        </div>
        ${members.length ? `<input class="acr-search" type="search" placeholder="Search name, mobile, team, Player ID..." aria-label="Search the club roster" data-roster-search />` : ""}
      </div>
      <div class="acr-bulk-tools" data-test-bulk-tools${members.some((member) => /^test(?:\s|$)/i.test(String(member.name || "")) || /^test(?:\s|$)/i.test(String(member.full_name || ""))) ? "" : " hidden"}>
        <p><strong data-test-player-count>${members.filter((member) => /^test(?:\s|$)/i.test(String(member.name || "")) || /^test(?:\s|$)/i.test(String(member.full_name || ""))).length}</strong> Test-named players in this club</p>
        <div class="acr-bulk-actions">
          <button class="secondary-button" type="button" data-select-test-players>Select all Test players</button>
          <button class="danger-button" type="button" data-bulk-remove-test disabled>Remove selected (0)</button>
        </div>
      </div>
      <div class="archive-list acr-grid">
        ${memberCards}
      </div>
      <p class="empty-state" data-roster-none hidden>No player matches your search.</p>
    </article>
  `;
  bindRosterControls();
  applyClubDeleteCheck(club);
}

// Club roster: search box, and each player's "Remove" button opens / closes his removal form.
function bindRosterControls() {
  const search = clubDetail.querySelector("[data-roster-search]");
  search?.addEventListener("input", () => {
    const query = search.value.trim().toLowerCase();
    let shown = 0;
    clubDetail.querySelectorAll(".acr-card").forEach((card) => {
      const match = !query || String(card.dataset.search || "").includes(query);
      card.hidden = !match;
      shown += match ? 1 : 0;
    });
    const none = clubDetail.querySelector("[data-roster-none]");
    if (none) none.hidden = shown > 0;
  });
  clubDetail.querySelectorAll(".acr-card").forEach((card) => {
    const form = card.querySelector(".acr-remove");
    const toggle = card.querySelector("[data-roster-remove]");
    const setOpen = (open) => {
      form.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      card.classList.toggle("is-removing", open);
      if (open) form.querySelector("input")?.focus();
    };
    toggle?.addEventListener("click", () => setOpen(form.hidden));
    card.querySelector("[data-roster-cancel]")?.addEventListener("click", () => setOpen(false));
    bindRosterEdit(card);
  });
  const checkboxes = [...clubDetail.querySelectorAll("[data-test-player-check]")];
  const bulkButton = clubDetail.querySelector("[data-bulk-remove-test]");
  const updateBulkButton = () => {
    const count = checkboxes.filter((checkbox) => checkbox.checked).length;
    if (bulkButton) {
      bulkButton.disabled = count === 0;
      bulkButton.textContent = `Remove selected (${count})`;
    }
  };
  checkboxes.forEach((checkbox) => checkbox.addEventListener("change", updateBulkButton));
  clubDetail.querySelector("[data-select-test-players]")?.addEventListener("click", () => {
    checkboxes.forEach((checkbox) => { checkbox.checked = true; });
    updateBulkButton();
  });
  bulkButton?.addEventListener("click", async () => {
    const selected = checkboxes
      .filter((checkbox) => checkbox.checked)
      .map((checkbox) => {
        const card = checkbox.closest(".acr-card");
        return { id: card?.dataset.adminMember || "", name: card?.querySelector(".acr-who strong")?.textContent?.trim() || "Test player" };
      })
      .filter((item) => item.id);
    if (!selected.length) return;
    const club = focusedClub(payload);
    const preview = selected.slice(0, 20).map((item) => `- ${item.name}`).join("\n");
    const more = selected.length > 20 ? `\n...and ${selected.length - 20} more` : "";
    if (!window.confirm(`Remove ${selected.length} selected players from ${club.name || "this club"}?\n\n${preview}${more}\n\nTheir player records and match history will remain.`)) return;
    const confirmation = window.prompt(`Type the exact club name to confirm removal from ${club.name || "this club"}:`);
    if (confirmation !== String(club.name || "")) {
      if (confirmation !== null) setStatus("The club name did not match. No players were removed.", "error");
      return;
    }
    try {
      bulkButton.disabled = true;
      setActionStatus(`Removing ${selected.length} players from ${club.name}...`, "warning");
      const result = await postJson(`/api/admin/clubs/${encodeURIComponent(club.id || "")}/members/bulk-remove`, { member_ids: selected.map((item) => item.id), confirmation }, true);
      setStatus(result.message || `Removed ${selected.length} players from the club roster.`, "success");
      await refreshAll();
    } catch (error) {
      adminError("Bulk roster removal failed.", error);
      setStatus(error.message || "Bulk removal failed.", "error");
      updateBulkButton();
    }
  });
}

// Nov 26 2026 (Dhruvika: "Include edit profile under admin center. Club admin for their club or superadmin for
// different clubs should edit the players profile if required"): ✏️ Edit on each roster card opens the player's
// profile form here (GET/POST /api/admin/clubs/{club}/people/members/{member}/profile; club admins have the same
// form in People & roles).
const ROSTER_EDIT_FIELDS = [
  ["name", "Name on scorecards", "text"],
  ["full_name", "Full name", "text"],
  ["aliases", "Other names / aliases (comma separated)", "text"],
  ["role", "Playing role", "role"],
  ["batting_style", "Batting style", "text"],
  ["bowling_style", "Bowling style", "text"],
  ["jersey_number", "Jersey number", "text"],
  ["gender", "Gender", "gender"],
  ["date_of_birth", "Date of birth", "date"],
  ["city", "City", "text"],
  ["country", "Country", "text"],
  ["phone", "Mobile", "tel"],
  ["email", "Email", "email"],
  ["notes", "Notes", "textarea"],
];

function bindRosterEdit(card) {
  const toggle = card.querySelector("[data-roster-edit]");
  const form = card.querySelector("[data-roster-edit-form]");
  if (!toggle || !form) return;
  const profileUrl = () => `/api/admin/clubs/${encodeURIComponent(card.dataset.club)}/people/members/${encodeURIComponent(card.dataset.adminMember)}/profile`;
  const close = () => {
    form.hidden = true;
    form.innerHTML = "";
    toggle.setAttribute("aria-expanded", "false");
    card.classList.remove("is-editing");
  };
  toggle.addEventListener("click", async () => {
    if (!form.hidden) {
      close();
      return;
    }
    form.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    card.classList.add("is-editing");
    form.innerHTML = '<p class="empty-state">Loading profile...</p>';
    let info;
    try {
      info = await getJson(profileUrl(), true);
    } catch (error) {
      form.innerHTML = `<p class="status-banner error">${escapeHtml(error.message || "Couldn't load this player.")}</p>`;
      return;
    }
    const m = info.member || {};
    const field = ([key, label, type]) => {
      const value = escapeHtml(m[key] || "");
      let input;
      if (type === "role") input = `<select name="role"><option value="">Not set</option>${(info.playing_roles || []).map((r) => `<option${r === m.role ? " selected" : ""}>${escapeHtml(r)}</option>`).join("")}</select>`;
      else if (type === "gender") input = `<select name="gender"><option value="">Not set</option>${["Male", "Female"].map((g) => `<option${g === m.gender ? " selected" : ""}>${g}</option>`).join("")}</select>`;
      else if (type === "textarea") input = `<textarea name="${key}" rows="2">${value}</textarea>`;
      else input = `<input name="${key}" type="${type}" value="${value}"${key === "name" ? " required" : ""} />`;
      return `<label class="acr-edit-field${type === "textarea" ? " is-wide" : ""}"><span>${escapeHtml(label)}</span>${input}</label>`;
    };
    form.innerHTML = `
      <div class="acr-edit-grid">${ROSTER_EDIT_FIELDS.map(field).join("")}</div>
      <p class="empty-state">Changing the name on scorecards also renames him on fixtures, availability and uploaded scorecards.</p>
      <div class="acr-remove-actions">
        <button class="primary-button" type="submit">Save profile</button>
        <button class="secondary-button" type="button" data-roster-edit-cancel>Cancel</button>
      </div>
      <p class="acr-edit-msg" role="status" data-roster-edit-msg></p>`;
    form.querySelector("[data-roster-edit-cancel]").addEventListener("click", close);
    form.querySelector('[name="name"]').focus();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const msg = form.querySelector("[data-roster-edit-msg]");
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    msg.className = "acr-edit-msg";
    msg.textContent = "Saving...";
    try {
      const result = await postJson(profileUrl(), Object.fromEntries(new FormData(form).entries()), true);
      const m = result.member || {};
      const nameEl = card.querySelector(".acr-who strong");
      if (nameEl && m.name) nameEl.textContent = m.name;
      const roleTag = card.querySelector(".acr-role");
      if (roleTag) roleTag.textContent = m.role || "player";
      card.dataset.search = [m.name, m.full_name, m.role, m.phone, m.player_id].filter(Boolean).join(" ").toLowerCase();
      msg.className = "acr-edit-msg is-success";
      msg.textContent = `✅ ${result.message || "Saved."}`;
    } catch (error) {
      msg.className = "acr-edit-msg is-error";
      msg.textContent = error.message || "Couldn't save.";
    } finally {
      button.disabled = false;
    }
  });
}

// A club with players or matches cannot be deleted: hide the delete form and say what blocks it.
async function applyClubDeleteCheck(club) {
  const form = clubDetail.querySelector("[data-delete-club-form]");
  if (!form || !club?.id) return;
  try {
    const check = await getJson(`/api/admin/clubs/${encodeURIComponent(club.id)}/delete-check`, true);
    if (check.can_delete) return;
    const note = form.querySelector("[data-delete-club-note]");
    note.textContent = `This club cannot be deleted: it still has ${check.reason}. A club can only be deleted when it has no matches and no players. Use Disable club to keep its history.`;
    note.hidden = false;
    form.querySelector("label")?.remove();
    form.querySelector("button")?.remove();
  } catch {
    // the server refuses the delete anyway; the check only improves the screen
  }
}

function populateFixtureForm(fixture = null) {
  fixtureIdInput.value = fixture?.id || "";
  fixtureDateLabelInput.value = fixture?.date_label || "";
  fixtureDateInput.value = fixture?.date || "";
  fixtureOpponentInput.value = fixture?.opponent || "";
  fixtureVenueInput.value = fixture?.details?.venue || "";
  fixtureTypeInput.value = fixture?.details?.match_type || "";
  fixtureTimeInput.value = fixture?.details?.scheduled_time || "";
  fixtureOversInput.value = fixture?.details?.overs || "";
  fixtureYearInput.value = Number(fixture?.season_year || fixture?.date?.slice?.(0, 4) || new Date().getFullYear());
}

function renderFixtures(dashboard) {
  const fixtures = dashboard?.fixtures || [];
  fixtureList.innerHTML = fixtures.length
    ? fixtures
        .map(
          (fixture) => `
            <article class="detail-card">
              <strong>${escapeHtml(fixture.date_label || fixture.date || "Fixture")}</strong>
              <p>${escapeHtml(fixture.opponent || "Opponent TBD")} · ${escapeHtml(fixture.status || "Scheduled")}</p>
              <small>${escapeHtml(fixture.season || fixture.season_year || "")} · ${escapeHtml(fixture.details?.venue || "Venue TBD")}</small>
              <small>Created by ${escapeHtml(fixture.created_by_user_id ?? "TBD")} · Created ${escapeHtml(fixture.created_at || "TBD")} · Updated ${escapeHtml(fixture.updated_at || "TBD")}</small>
              <div class="inline-actions">
                <button class="secondary-button" type="button" data-fixture-load="${fixture.id}">Edit</button>
                <button class="secondary-button" type="button" data-fixture-delete="${fixture.id}">Delete</button>
              </div>
            </article>
          `
        )
        .join("")
    : `<p class="empty-state">No fixtures created for this club yet.</p>`;
}

function renderArchives(dashboard) {
  const club = selectedClub();
  adminDebug("Showing archive queue.", {
    clubId: club?.id || focusedClub(dashboard)?.id || "",
    sourceCount: Array.isArray(dashboard?.archive_uploads) ? dashboard.archive_uploads.length : 0,
    search: String(archiveSearchInput?.value || "").trim(),
  });
  const query = String(archiveSearchInput?.value || "").trim().toLowerCase();
  const sourceUploads = Array.isArray(dashboard?.archive_uploads) ? dashboard.archive_uploads : [];
  const uploads = sourceUploads.filter((upload) => {
    if (!archiveBelongsToSelectedClub(upload)) {
      return false;
    }
    if (!query) return true;
    return [
      upload.file_name,
      upload.club_name,
      upload.season,
      upload.archive_date,
      upload.archive_year,
      upload.status,
      upload.extracted_summary,
    ].some((value) => String(value || "").toLowerCase().includes(query));
  });

  if (!uploads.length) {
    archiveQueue.innerHTML = `<p class="empty-state">No archives match this club or search.</p>`;
    return;
  }

  const groups = uploads.reduce((acc, upload) => {
    const clubKey = upload.resolved_club_id || normalizeClubList(upload.resolved_club_ids || upload.club_ids)[0] || upload.club_id || "";
    const clubName = upload.resolved_club_name || upload.club_name || normalizeClubList(upload.resolved_club_names || upload.club_names).join(" / ") || "Unassigned";
    const key = `${clubKey}::${clubName}`;
    if (!acc[key]) {
      acc[key] = { clubKey, clubName, uploads: [] };
    }
    acc[key].uploads.push(upload);
    return acc;
  }, {});

  const orderedGroups = Object.values(groups).sort((a, b) => {
    const left = String(a.clubName || "").toLowerCase();
    const right = String(b.clubName || "").toLowerCase();
    return left.localeCompare(right);
  });

  archiveQueue.innerHTML = orderedGroups
    .map(
      (group) => `
        <section class="admin-review-group">
          <div class="panel-head compact-head">
            <div>
              <p class="section-kicker">Club review queue</p>
              <h3>${escapeHtml(group.clubName || "Unassigned")} · ${group.uploads.length}</h3>
            </div>
          </div>
          <div class="archive-list">
            ${group.uploads
              .map((upload) => {
                const reviewText = reviewTextForUpload(upload);
                const reviewSummary = reviewSummaryText(upload);
                const reviewRaw = reviewRawOutput(upload);
                return `
                  <article class="detail-card" data-admin-upload="${upload.id}">
                    <strong>${escapeHtml(upload.file_name)}</strong>
                    <p>Match ID <b>${escapeHtml(matchCodeForUpload(upload))}</b></p>
                    <p>${escapeHtml(upload.club_name || upload.resolved_club_name || "Club TBD")} · ${escapeHtml(upload.season || "Season TBD")}</p>
                    <small>${escapeHtml(upload.archive_date || "Date TBD")} · ${escapeHtml(upload.status || "Pending review")}</small>
                    <p>${escapeHtml(upload.extracted_summary || "Review the extracted draft before approving.")}</p>
                    <small>${escapeHtml(upload.review_llm_model ? `LLM review: ${upload.review_llm_model}` : "LLM review pending")}</small>
                    <p class="audit-details">${escapeHtml(reviewSummary)}</p>
                    ${reviewAssessmentChips(upload).length ? `
                      <div class="audit-chip-row">
                        ${reviewAssessmentChips(upload).map((chip) => `<span class="audit-chip">${escapeHtml(chip)}</span>`).join("")}
                      </div>
                    ` : ""}
                    ${formatReviewAssessment(upload) ? `<p class="audit-details">${escapeHtml(formatReviewAssessment(upload))}</p>` : ""}
                    ${reviewRaw ? `
                      <details class="audit-raw-panel">
                        <summary>View raw LLM output</summary>
                        <pre class="audit-details">${escapeHtml(reviewRaw)}</pre>
                      </details>
                    ` : ""}
                    <div class="admin-review-workspace">
                      <section class="admin-scorecard-snapshot-panel">
                        <h4>Scorecard snapshot · Scorecards view</h4>
                        <div class="admin-scorecard-preview" data-scorecard-preview="${escapeHtml(upload.id)}">
                          <p class="empty-state">Loading scorecard snapshot…</p>
                        </div>
                      </section>
                      <form class="admin-review-form" method="post" action="/api/admin/archive/${upload.id}/review-form">
                        <label class="stack-label">
                          Reviewed extraction JSON
                          <textarea class="admin-review-text" name="text" rows="10" spellcheck="false">${escapeHtml(reviewText)}</textarea>
                        </label>
                        <div class="inline-actions">
                          <button class="secondary-button" type="submit" data-action="save">Save review</button>
                          <button class="primary-button" type="submit" data-action="approve" formaction="/api/admin/archive/${upload.id}/approve-form">Approve</button>
                        </div>
                      </form>
                      <section class="admin-original-scorecard-image" data-scorecard-original="${escapeHtml(upload.id)}">
                        <p class="empty-state">Loading original image…</p>
                      </section>
                    </div>
                    <div class="inline-actions">
                      <button class="secondary-button" type="button" data-action="extract" onclick="return window.CricketClubAppAdminCenterArchiveAction(this, 'extract');">Re-extract</button>
                      <button class="secondary-button" type="button" data-action="delete" onclick="return window.CricketClubAppAdminCenterArchiveAction(this, 'delete');">Delete</button>
                    </div>
                  </article>
                `;
              })
              .join("")}
          </div>
        </section>
      `
    )
    .join("");

  renderArchiveScorecardPreviews(uploads);
}

function renderArchiveScorecardPreviews(uploads) {
  const renderer = window.CricketClubAppScorecardRenderer;
  if (!renderer || typeof renderer.renderSnapshot !== "function") {
    adminError("Scorecard snapshot renderer is unavailable.");
    return;
  }
  for (const upload of uploads) {
    const root = archiveQueue?.querySelector(`[data-scorecard-preview="${upload.id}"]`);
    const imageRoot = archiveQueue?.querySelector(`[data-scorecard-original="${upload.id}"]`);
    if (!root) continue;
    if (!upload.scorecard_preview) {
      root.innerHTML = `<p class="empty-state">Scorecard snapshot is unavailable. Refresh the review queue.</p>`;
      adminError("Archive review item has no scorecard snapshot.", upload.id);
      continue;
    }
    renderer.renderSnapshot(upload.scorecard_preview, root);
    if (imageRoot && typeof renderer.renderOriginalImage === "function") {
      renderer.renderOriginalImage(upload.scorecard_preview, imageRoot);
    }
  }
}

function renderAuditLog(entries = []) {
  if (!auditLog) return;
  adminDebug("Rendering audit log.", {
    entryCount: Array.isArray(entries) ? entries.length : 0,
    clubId: selectedClubId || clubId() || "",
  });
  if (!Array.isArray(entries) || !entries.length) {
    auditLog.innerHTML = `<p class="empty-state">No audit entries found for this club yet.</p>`;
    return;
  }
  auditLog.innerHTML = entries
    .map((entry) => {
      const actionLabel = prettyAuditAction(entry.action);
      const details = formatAuditDetail(entry.details);
      const when = entry.created_at ? new Date(entry.created_at).toLocaleString() : "Time unavailable";
      const actor = entry.actor_display_name || entry.actor_user_id || "Unknown";
      const clubLabel = entry.club_name || entry.club_id || "Club";
      return `
        <article class="detail-card audit-entry">
          <strong>${escapeHtml(actionLabel)}</strong>
          <p>${escapeHtml(actor)} · ${escapeHtml(clubLabel)} · ${escapeHtml(when)}</p>
          <small>${escapeHtml(entry.entity_type || "item")} ${escapeHtml(entry.entity_id || "")}</small>
          ${details ? `<p class="audit-details">${escapeHtml(details)}</p>` : ""}
        </article>
      `;
    })
    .join("");
}

async function loadClubView(targetClubId = "", uploadsOverride = null) {
  adminDebug("Loading selected club.", { targetClubId, selectedClubId });
  const requestedClubId = targetClubId || clubId() || auth?.user?.current_club_id || auth?.user?.primary_club_id || "";
  payload = requestedClubId
    ? await getJson(`/api/dashboard?focus_club_id=${encodeURIComponent(requestedClubId)}`, true)
    : await getJson("/api/dashboard", true);
  const clubs = availableClubs(payload);
  const resolvedClub = clubs.find((item) => item.id === requestedClubId)
    || payload?.focus_club
    || payload?.club
    || clubs[0]
    || { id: requestedClubId, name: "Selected club" };
  const resolvedClubId = resolvedClub?.id || requestedClubId || clubs[0]?.id || "";
  if (!resolvedClubId) {
    setStatus("No club selected.", "error");
    return;
  }
  const club = resolvedClub;
  selectedClubId = club.id || resolvedClubId;
  setPrimaryClubId(club.id);
  clubSelect.value = club.id;
  if (!Array.isArray(auth?.clubs) || !auth.clubs.length) {
    auth = {
      ...auth,
      clubs: clubs,
    };
  }
  payload = {
    ...payload,
    club,
    focus_club: club,
    members: filterMembersForClub(payload, club),
    teams: (Array.isArray(payload?.teams) ? payload.teams : []).filter((team) => clubMatchesSelection(team, club)),
    fixtures: filterFixturesForClub(payload, club),
    archive_uploads: Array.isArray(uploadsOverride) ? uploadsOverride : filterArchivesForClub(payload, club),
  };
  renderClubStats(payload);
  renderClubDetail(payload);
  renderFixtures(payload);
  renderArchives(payload);
  renderClubSelect(payload);
  populateFixtureForm();
  setStatus(`Loaded ${payload.club?.name || club.name}.`, "success");
  adminDebug("Selected club loaded.", {
    clubId: payload.club?.id || "",
    fixtureCount: Array.isArray(payload.fixtures) ? payload.fixtures.length : 0,
    archiveCount: Array.isArray(payload.archive_uploads) ? payload.archive_uploads.length : 0,
  });
}

async function loadReviewQueue() {
  adminDebug("Loading archive review queue.");
  const data = await getJson("/api/admin/review-queue", true);
  reviewQueue = data?.queue || [];
  adminDebug("Archive review queue loaded.", { count: reviewQueue.length });
  return reviewQueue;
}

function renderNameClaims(claims = []) {
  const box = document.getElementById("adminNameClaims");
  if (!box) return;
  box.innerHTML = claims.length ? claims.map((claim) => `
    <article class="detail-card" data-claim-id="${Number(claim.id)}">
      <strong>${escapeHtml(claim.claimed_name)}</strong>
      <p>For <a href="/players/${encodeURIComponent(claim.member_id)}">${escapeHtml(claim.member_name || claim.member_id)}</a> · requested by ${escapeHtml(claim.requested_by || "player")} · ${escapeHtml(String(claim.created_at || "").slice(0, 10))}</p>
      <div class="toolbar-actions">
        <button class="primary-button" type="button" data-claim-decision="approve">Approve</button>
        <button class="secondary-button" type="button" data-claim-decision="reject">Reject</button>
      </div>
    </article>
  `).join("") : `<p class="empty-state">No pending name claims.</p>`;
}

async function loadNameClaims() {
  try {
    const data = await getJson("/api/admin/name-claims", true);
    renderNameClaims(data?.claims || []);
    return data?.claims || [];
  } catch (error) {
    const box = document.getElementById("adminNameClaims");
    if (box) box.innerHTML = `<p class="empty-state">Name claims could not be loaded: ${escapeHtml(error.message || "Request failed")}</p>`;
    return [];
  }
}

function renderNameMatches(groups = []) {
  const box = document.getElementById("adminNameMatches");
  if (!box) return;
  box.innerHTML = groups.length ? groups.map((group) => `
    <article class="detail-card">
      <strong>${group.match_type === "exact" ? "Same name" : `Similar names (${Math.round(Number(group.score) * 100)}%)`}</strong>
      <p class="muted">AIDuplicateEngine: ${escapeHtml(group.ai_match_percent)}% · ${escapeHtml((group.ai_reasons || []).join(" · "))}</p>
      <ul>
        ${group.members.map((member) => `
          <li><a href="/players/${encodeURIComponent(member.player_id || member.id)}">${escapeHtml(member.name)}</a> · ${escapeHtml(member.player_id || member.id)} · ${escapeHtml(member.clubs.join(", ") || "No club")}
            ${group.members[0] && member.id !== group.members[0].id ? `<span class="name-match-actions"><button type="button" class="ghost-button" data-merge-first="${escapeHtml(group.members[0].id)}" data-merge-second="${escapeHtml(member.id)}" data-merge-keep="${escapeHtml(group.members[0].id)}">Merge into ${escapeHtml(group.members[0].name)} (older)</button> <button type="button" class="ghost-button" data-merge-first="${escapeHtml(group.members[0].id)}" data-merge-second="${escapeHtml(member.id)}" data-merge-keep="${escapeHtml(member.id)}">Merge into ${escapeHtml(member.name)} (newer)</button> <button type="button" class="ghost-button" data-merge-first="${escapeHtml(group.members[0].id)}" data-merge-second="${escapeHtml(member.id)}" data-name-reject="1">Not the same player</button></span>` : ""}
          </li>
        `).join("")}
      </ul>
    </article>
  `).join("") : `<p class="empty-state">No name matches found.</p>`;
}

async function loadNameMatches() {
  try {
    const data = await getJson(`/api/admin/name-matches?_=${Date.now()}`, true);
    renderNameMatches(data?.groups || []);
    return data?.groups || [];
  } catch (error) {
    const box = document.getElementById("adminNameMatches");
    if (box) box.innerHTML = `<p class="empty-state">Name matches could not be loaded: ${escapeHtml(error.message || "Request failed")}</p>`;
    return [];
  }
}

function renderMergeRequests(requests = []) {
  const box = document.getElementById("adminMergeRequests");
  if (!box) return;
  box.innerHTML = requests.length ? requests.map((request) => `
    <article class="detail-card" data-merge-request-id="${Number(request.id)}">
      <strong>${escapeHtml(request.requester_name)} and ${escapeHtml(request.target_name)}</strong>
      <p class="lede">${escapeHtml(request.requester_player_id)} · ${escapeHtml(request.target_player_id)} · requested by ${escapeHtml(request.requested_by || "a player")} on ${escapeHtml(String(request.created_at || "").slice(0, 10))}</p>
      <button type="button" class="primary-button" data-merge-request-decision="approve">Approve merge</button>
      <button type="button" class="secondary-button" data-merge-request-decision="reject">Reject</button>
    </article>
  `).join("") : `<p class="empty-state">No merge requests waiting.</p>`;
}

async function loadMergeRequests() {
  try {
    const data = await getJson("/api/admin/merge-requests", true);
    renderMergeRequests(data?.requests || []);
    return data?.requests || [];
  } catch (error) {
    const box = document.getElementById("adminMergeRequests");
    if (box) box.innerHTML = `<p class="empty-state">Merge requests could not be loaded: ${escapeHtml(error.message || "Request failed")}</p>`;
    return [];
  }
}

async function loadAuditLog(targetClubId = "") {
  const clubFilter = String(targetClubId || selectedClubId || clubId() || auth?.user?.current_club_id || auth?.user?.primary_club_id || "").trim();
  adminDebug("Loading audit log.", { clubFilter });
  const query = clubFilter ? `?club_id=${encodeURIComponent(clubFilter)}&limit=50` : "?limit=50";
  const data = await getJson(`/api/admin/audit-log${query}`, true);
  renderAuditLog(data?.entries || []);
  adminDebug("Audit log loaded.", { count: Array.isArray(data?.entries) ? data.entries.length : 0, clubFilter });
  return data?.entries || [];
}

function renderTraffic(period = trafficPeriod) {
  if (!trafficData || !trafficSummary || !trafficSeries) return;
  trafficPeriod = period;
  const labels = { hourly: "Last 24 hours", daily: "Last 30 days", monthly: "Last 12 months", annually: "Last 5 years" };
  const totals = trafficData.totals || {};
  trafficSummary.innerHTML = Object.entries(labels).map(([key, label]) => `
    <article class="summary-card"><span>${label}</span><strong>${Number(totals[key] || 0).toLocaleString()}</strong><p>unique visitors</p></article>
  `).join("");
  const peak = trafficData.peak_time || {};
  trafficPeak.textContent = Number(peak.visitors || 0)
    ? `Peak time in the last ${Number(peak.window_days || 30)} days: ${peak.label} (${Number(peak.visitors).toLocaleString()} visitor-hours, ${trafficData.timezone || "local time"}).`
    : `No peak time recorded yet (${trafficData.timezone || "local time"}).`;
  trafficCard?.querySelectorAll("[data-traffic-period]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.trafficPeriod === period));
  });
  const rows = Array.isArray(trafficData[period]) ? trafficData[period] : [];
  trafficSeries.innerHTML = rows.length ? rows.slice().reverse().map((row) => `
    <article class="detail-card"><strong>${escapeHtml(row.label || row.bucket || "")}</strong><p>${Number(row.visitors || 0).toLocaleString()} unique visitors</p></article>
  `).join("") : `<p class="empty-state">No visitor activity recorded for this period.</p>`;
}

let advertisementEditingId = null;
let advertisementCache = [];

function adListStatus(message, tone = "info") {
  const box = document.getElementById("adminAdvertisementStatus");
  if (!box) return;
  box.hidden = !message;
  box.textContent = message || "";
  box.className = `status-banner ${tone}`;
}

function renderAdvertisements(advertisements = []) {
  const box = document.getElementById("adminAdvertisementList");
  if (!box) return;
  advertisementCache = advertisements;
  box.innerHTML = advertisements.length ? advertisements.map((ad) => `
    <article class="detail-card" data-ad-id="${escapeHtml(ad.id)}">
      <strong>${escapeHtml(ad.title || "Untitled advertisement")}</strong>
      <p class="lede">${escapeHtml(ad.placement.replace("_", " "))} · ${escapeHtml(ad.target_scope.replace("_", " "))} · ${ad.active ? "Active" : "Paused"} · C$${Number(ad.charge_cad || 0).toFixed(2)} CAD</p>
      ${ad.description ? `<p>${escapeHtml(ad.description)}</p>` : ""}
      ${ad.address ? `<small>${escapeHtml(ad.address)}</small><br />` : ""}
      ${ad.phone ? `<small>${escapeHtml(ad.phone)}</small><br />` : ""}
      ${ad.target_cities?.length ? `<small>Cities: ${escapeHtml(ad.target_cities.join(", "))}</small><br />` : ""}
      ${ad.target_regions?.length ? `<small>Regions: ${escapeHtml(ad.target_regions.join(", "))}</small><br />` : ""}
      <small>${escapeHtml(ad.starts_at)} → ${escapeHtml(ad.expires_at)}</small>
      ${ad.image_url ? `<p><a href="${escapeHtml(ad.image_url)}" target="_blank" rel="noopener">View advertisement image</a></p>` : ""}
      <div class="inline-actions">
        <button class="secondary-button" type="button" data-ad-edit="${escapeHtml(ad.id)}">Edit</button>
        <button class="secondary-button" type="button" data-ad-toggle="${escapeHtml(ad.id)}">${ad.active ? "Pause" : "Activate"}</button>
        <button class="secondary-button" type="button" data-ad-delete="${escapeHtml(ad.id)}">Delete</button>
      </div>
    </article>
  `).join("") : `<p class="empty-state">No advertisements configured yet.</p>`;
}

async function loadAdvertisements() {
  const box = document.getElementById("adminAdvertisementList");
  try {
    const data = await getJson("/api/admin/advertisements", true);
    renderAdvertisements(data.advertisements || []);
  } catch (error) {
    if (box) box.innerHTML = `<p class="empty-state">${escapeHtml(error.message || "Advertisements could not be loaded.")}</p>`;
  }
}

async function loadTraffic() {
  if (!trafficSummary) return null;
  try {
    trafficData = await getJson("/api/admin/traffic", true);
    renderTraffic(trafficPeriod);
    return trafficData;
  } catch (error) {
    trafficSummary.innerHTML = `<p class="empty-state">Visitor data could not be loaded: ${escapeHtml(error.message || "Request failed")}</p>`;
    return null;
  }
}

async function refreshAll() {
  adminDebug("Refreshing Admin Center.");
  auth = await getJson("/api/auth/me", true);
  renderRoleBadge();
  await loadRolePermissions();
  await loadAdvertisements();
  await Promise.allSettled([loadNameClaims(), loadNameMatches(), loadMergeRequests()]);
  const targetClubId = clubId() || auth?.user?.current_club_id || auth?.user?.primary_club_id || "";
  const queue = await loadReviewQueue();
  await loadClubView(targetClubId, queue);
  await loadAuditLog(targetClubId);
  await loadTraffic();
  adminDebug("Admin Center refreshed.", { targetClubId, queueCount: queue.length });
}

let adminCenterHandlersBound = false;

function resetAdvertisementEdit(form) {
  advertisementEditingId = null;
  form?.reset();
  const countries = document.getElementById("adminAdCountries");
  const cta = document.getElementById("adminAdCtaText");
  const save = document.getElementById("adminAdSave");
  const cancel = document.getElementById("adminAdCancelEdit");
  if (countries) countries.value = "Canada";
  if (cta) cta.value = "Visit Website";
  if (save) save.textContent = "Save advertisement";
  if (cancel) cancel.hidden = true;
}

function bindAdminCenterHandlers() {
  if (adminCenterHandlersBound) return;
  adminCenterHandlersBound = true;

  const sectionNav = document.querySelector(".admin-section-nav");
  sectionNav?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-admin-section]");
    if (button) activateAdminSection(button.dataset.adminSection);
  });
  sectionNav?.addEventListener("keydown", (event) => {
    const buttons = [...sectionNav.querySelectorAll("[data-admin-section]")];
    const current = buttons.indexOf(document.activeElement);
    if (current < 0 || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (current + (event.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length;
    buttons[next]?.focus();
    buttons[next]?.click();
  });
  document.getElementById("adminRolePermissionsSave")?.addEventListener("click", () => {
    saveRolePermissions().catch((error) => {
      setStatus(error.message || "Could not save role permissions.", "error");
    });
  });
  document.getElementById("adminAdvertisementForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const split = (id) => [...document.getElementById(id).value.split(",")].map((value) => value.trim()).filter(Boolean);
    const payload = {
      title: document.getElementById("adminAdTitle").value.trim(),
      image_url: document.getElementById("adminAdImageUrl").value.trim(),
      click_url: document.getElementById("adminAdClickUrl").value.trim(),
      description: document.getElementById("adminAdDescription").value.trim(),
      address: document.getElementById("adminAdAddress").value.trim(),
      phone: document.getElementById("adminAdPhone").value.trim(),
      cta_text: document.getElementById("adminAdCtaText").value.trim() || "Visit Website",
      placement: document.getElementById("adminAdPlacement").value,
      target_scope: document.getElementById("adminAdScope").value,
      target_cities: split("adminAdCities"),
      target_regions: split("adminAdRegions"),
      target_countries: split("adminAdCountries"),
      duration_type: document.getElementById("adminAdDuration").value,
      starts_at: document.getElementById("adminAdStartsAt").value,
      expires_at: document.getElementById("adminAdExpiresAt").value,
      charge_cad: Number(document.getElementById("adminAdCharge").value || 0),
      active: advertisementEditingId
        ? Boolean(advertisementCache.find((ad) => String(ad.id) === String(advertisementEditingId))?.active)
        : true,
    };
    const button = document.getElementById("adminAdSave");
    button.disabled = true;
    adListStatus("Saving advertisement...", "warning");
    try {
      if (advertisementEditingId) {
        await putJson(`/api/admin/advertisements/${encodeURIComponent(advertisementEditingId)}`, payload, true);
        adListStatus("Advertisement updated.", "success");
      } else {
        await postJson("/api/admin/advertisements", payload, true);
        adListStatus("Advertisement saved.", "success");
      }
      resetAdvertisementEdit(event.target);
      await loadAdvertisements();
    } catch (error) {
      adListStatus(error.message || "Could not save advertisement.", "error");
    } finally {
      button.disabled = false;
    }
  });
  document.getElementById("adminAdCancelEdit")?.addEventListener("click", () => {
    resetAdvertisementEdit(document.getElementById("adminAdvertisementForm"));
    adListStatus("Advertisement edit cancelled.", "info");
  });
  document.getElementById("adminAdvertisementList")?.addEventListener("click", async (event) => {
    const toggle = event.target.closest("[data-ad-toggle]");
    const remove = event.target.closest("[data-ad-delete]");
    const edit = event.target.closest("[data-ad-edit]");
    try {
      if (edit) {
        const ad = advertisementCache.find((item) => String(item.id) === String(edit.dataset.adEdit));
        if (!ad) return;
        advertisementEditingId = ad.id;
        document.getElementById("adminAdTitle").value = ad.title || "";
        document.getElementById("adminAdImageUrl").value = ad.image_url || "";
        document.getElementById("adminAdClickUrl").value = ad.click_url || "";
        document.getElementById("adminAdDescription").value = ad.description || "";
        document.getElementById("adminAdAddress").value = ad.address || "";
        document.getElementById("adminAdPhone").value = ad.phone || "";
        document.getElementById("adminAdCtaText").value = ad.cta_text || "Visit Website";
        document.getElementById("adminAdPlacement").value = ad.placement || "all";
        document.getElementById("adminAdScope").value = ad.target_scope || "canada";
        document.getElementById("adminAdCities").value = (ad.target_cities || []).join(", ");
        document.getElementById("adminAdRegions").value = (ad.target_regions || []).join(", ");
        document.getElementById("adminAdCountries").value = (ad.target_countries || []).join(", ");
        document.getElementById("adminAdDuration").value = ad.duration_type || "monthly";
        document.getElementById("adminAdStartsAt").value = String(ad.starts_at || "").slice(0, 16).replace("Z", "");
        document.getElementById("adminAdExpiresAt").value = String(ad.expires_at || "").slice(0, 16).replace("Z", "");
        document.getElementById("adminAdCharge").value = Number(ad.charge_cad || 0);
        document.getElementById("adminAdSave").textContent = "Update advertisement";
        document.getElementById("adminAdCancelEdit").hidden = false;
        document.getElementById("adminAdvertisementForm").scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (toggle) {
        await postJson(`/api/admin/advertisements/${encodeURIComponent(toggle.dataset.adToggle)}/toggle`, {}, true);
        adListStatus("Advertisement status updated.", "success");
      } else if (remove) {
        if (!window.confirm("Delete this advertisement?")) return;
        await deleteJson(`/api/admin/advertisements/${encodeURIComponent(remove.dataset.adDelete)}`, true);
        adListStatus("Advertisement deleted.", "success");
      } else {
        return;
      }
      await loadAdvertisements();
    } catch (error) {
      adListStatus(error.message || "Advertisement update failed.", "error");
    }
  });
  activateAdminSection(window.location.hash.slice(1) || "advertisements", false);

  trafficCard?.addEventListener("click", async (event) => {
    const periodButton = event.target.closest("[data-traffic-period]");
    const refreshButton = event.target.closest("#adminTrafficRefreshButton");
    if (periodButton) {
      renderTraffic(periodButton.dataset.trafficPeriod);
      return;
    }
    if (refreshButton) {
      refreshButton.disabled = true;
      try {
        await loadTraffic();
      } catch (error) {
        adminError("Visitor analytics refresh failed.", error);
      } finally {
        refreshButton.disabled = false;
      }
    }
  });

  fixtureForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const club = selectedClub();
    if (!club) return;
    const body = {
      club_id: club.id,
      season_year: Number(fixtureYearInput.value || new Date().getFullYear()),
      date: fixtureDateInput.value,
      date_label: fixtureDateLabelInput.value.trim(),
      opponent: fixtureOpponentInput.value.trim(),
      venue: fixtureVenueInput.value.trim(),
      match_type: fixtureTypeInput.value.trim(),
      scheduled_time: fixtureTimeInput.value.trim(),
      overs: fixtureOversInput.value.trim(),
    };
    try {
      setActionStatus(fixtureIdInput.value ? "Updating fixture..." : "Creating fixture...", "warning");
      adminDebug("Saving fixture for selected club.", { clubId: club.id, fixtureId: fixtureIdInput.value || "" });
      if (fixtureIdInput.value) {
        await putJson(`/api/admin/clubs/${encodeURIComponent(club.id)}/fixtures/${encodeURIComponent(fixtureIdInput.value)}`, body, true);
        setStatus("Fixture updated.", "success");
      } else {
        await postJson("/api/season-setup/fixtures", body, true);
        setStatus("Fixture created.", "success");
      }
      await refreshAll();
    } catch (error) {
      adminError("Fixture save failed.", error);
      setStatus(error.message, "error");
    }
  });

  fixtureList?.addEventListener("click", async (event) => {
    const editButton = event.target.closest("[data-fixture-load]");
    const deleteButton = event.target.closest("[data-fixture-delete]");
    const club = selectedClub();
    if (editButton) {
      const fixture = payload?.fixtures?.find((item) => item.id === editButton.dataset.fixtureLoad);
      if (!fixture) return;
      adminDebug("Fixture loaded into editor.", { fixtureId: fixture.id, date: fixture.date_label || fixture.date || "" });
      populateFixtureForm(fixture);
      setStatus(`Loaded ${fixture.date_label || fixture.date || "fixture"} into the editor.`, "success");
    }
    if (deleteButton) {
      const fixture = payload?.fixtures?.find((item) => item.id === deleteButton.dataset.fixtureDelete);
      if (!confirmTypedDelete("Delete this fixture?", fixture?.date_label || fixture?.date || "fixture", deleteButton)) {
        return;
      }
      try {
        await deleteJson(`/api/admin/clubs/${encodeURIComponent(club.id)}/fixtures/${encodeURIComponent(deleteButton.dataset.fixtureDelete)}`, true);
        populateFixtureForm();
        setStatus("Fixture deleted.", "success");
        await refreshAll();
      } catch (error) {
        setStatus(error.message, "error");
      }
    }
  });

  archiveQueue?.addEventListener("submit", async (event) => {
    const form = event.target.closest("form.admin-review-form");
    if (!form) return;
    event.preventDefault();
    const button = event.submitter || form.querySelector("button[data-action='save']");
    const card = form.closest("[data-admin-upload]");
    if (!card) return;
    const uploadId = card.dataset.adminUpload;
    const action = String(button?.dataset?.action || "save").trim();
    const textValue = form.querySelector(".admin-review-text")?.value || "";
    await runArchiveAction(action, uploadId, button, textValue);
  });

  archiveQueue?.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    if (button.type === "submit") return;
    const card = button.closest("[data-admin-upload]");
    if (!card) return;
    const uploadId = card.dataset.adminUpload;
    await runArchiveAction(button.dataset.action, uploadId, button);
  });

  clubSelect?.addEventListener("change", async () => {
    try {
      selectedClubId = clubSelect.value;
      const selectedOption = clubSelect.selectedOptions?.[0];
      adminDebug("Selected club changed.", {
        selectedClubId,
        clubLabel: selectedOption?.textContent || "",
      });
      await refreshAll();
    } catch (error) {
      adminError("Club change failed.", error);
      setStatus(error.message, "error");
    }
  });

  clubForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      selectedClubId = clubSelect.value || selectedClubId;
      const selectedOption = clubSelect.selectedOptions?.[0];
      adminDebug("Load club requested.", {
        selectedClubId,
        clubLabel: selectedOption?.textContent || "",
      });
      await refreshAll();
    } catch (error) {
      adminError("Load club failed.", error);
      setStatus(error.message, "error");
    }
  });

  archiveSearchInput?.addEventListener("input", () => {
    adminDebug("Archive search updated.", { value: archiveSearchInput.value });
    renderArchives(payload);
  });
  refreshButton?.addEventListener("click", async () => {
    try {
      adminDebug("Refresh archive queue clicked.");
      setActionStatus("Refreshing review queue...", "warning");
      await refreshAll();
      adminDebug("Archive queue refreshed.", { count: reviewQueue.length });
    } catch (error) {
      adminError("Review queue refresh failed.", error);
      setStatus(error.message, "error");
    }
  });

  document.getElementById("adminNameClaims")?.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-claim-decision]");
    if (!button) return;
    const card = button.closest("[data-claim-id]");
    const decision = button.dataset.claimDecision;
    button.disabled = true;
    try {
      const result = await postJson(`/api/admin/name-claims/${encodeURIComponent(card.dataset.claimId)}/decision`, { decision }, true);
      setStatus(result?.status === "approved" ? "Name approved and added as an alias." : "Name claim rejected.", "success");
    } catch (error) {
      adminError("Name claim decision failed.", error);
      setStatus(error.message || "Could not save the decision.", "error");
    } finally {
      await loadNameClaims();
    }
  });

  document.getElementById("adminNameMatches")?.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-merge-first][data-merge-second]");
    if (!button) return;
    const firstId = button.dataset.mergeFirst;
    const secondId = button.dataset.mergeSecond;
    if ("nameReject" in button.dataset) {
      button.disabled = true;
      try {
        await postJson("/api/admin/name-matches/reject", { first_member_id: firstId, second_member_id: secondId }, true);
        setStatus("Saved. These two records are not the same player and will not show again.", "success");
      } catch (error) {
        adminError("Could not save the rejection.", error);
        setStatus(error.message || "Could not save the rejection.", "error");
      } finally {
        await loadNameMatches();
      }
      return;
    }
    const keepId = button.dataset.mergeKeep || "";
    if (!window.confirm("Merge these two player records? The record you choose to keep stays and the other one is removed. Scorecards and statistics will follow the kept record. A superadmin can undo this.")) return;
    button.disabled = true;
    try {
      const result = await postJson("/api/admin/name-matches/merge", { first_member_id: firstId, second_member_id: secondId, keep_member_id: keepId }, true);
      setStatus(`Merged. ${result?.removed_name || "Duplicate"} was folded into the kept record.`, "success");
    } catch (error) {
      adminError("Player merge failed.", error);
      setStatus(error.message || "Could not merge these players.", "error");
    } finally {
      await loadNameMatches();
      await loadMergeRequests();
    }
  });

  document.getElementById("adminMergeRequests")?.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-merge-request-decision]");
    if (!button) return;
    const card = button.closest("[data-merge-request-id]");
    const decision = button.dataset.mergeRequestDecision;
    if (decision === "approve" && !window.confirm("Approve this merge? The older record is kept and the other one is removed. A superadmin can undo it.")) return;
    button.disabled = true;
    try {
      await postJson(`/api/admin/merge-requests/${encodeURIComponent(card.dataset.mergeRequestId)}/decision`, { decision }, true);
      setStatus(decision === "approve" ? "Merge approved and done." : "Merge request rejected.", "success");
    } catch (error) {
      adminError("Merge request decision failed.", error);
      setStatus(error.message || "Could not save the decision.", "error");
    } finally {
      await loadMergeRequests();
      await loadNameMatches();
    }
  });

  auditRefreshButton?.addEventListener("click", async () => {
    try {
      adminDebug("Refresh audit log clicked.");
      setActionStatus("Refreshing audit log...", "warning");
      await loadAuditLog();
      setStatus("Audit log refreshed.", "success");
    } catch (error) {
      adminError("Audit log refresh failed.", error);
      setStatus(error.message, "error");
    }
  });
}

async function startAdminCenter() {
  if (!bootstrapAdminCenter()) {
    adminDebug("Bootstrap paused because shared helpers are not ready.");
    window.setTimeout(startAdminCenter, 25);
    return;
  }
  bindAdminCenterHandlers();
  try {
    adminDebug("Starting Admin Center sign-in check.");
    const result = await requireAuth();
    if (!result) return;
    await refreshAll();
  } catch (error) {
    adminError("Admin center startup failed.", error);
    setStatus(error.message, "error");
  }
}

startAdminCenter();

renderRoleBadge();
window.CricketClubAppAdminCenterArchiveAction = async (button, action) => runArchiveAction(action, button?.closest?.("[data-admin-upload]")?.dataset?.adminUpload || "", button);
