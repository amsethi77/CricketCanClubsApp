(() => {
  const battingEl = document.getElementById("rankingsBatting");
  const bowlingEl = document.getElementById("rankingsBowling");
  const fieldingEl = document.getElementById("rankingsFielding");
  const clubsEl = document.getElementById("rankingsClubs");
  const battingCountEl = document.getElementById("rankingsBattingCount");
  const bowlingCountEl = document.getElementById("rankingsBowlingCount");
  const fieldingCountEl = document.getElementById("rankingsFieldingCount");
  const clubCountEl = document.getElementById("rankingsClubCount");

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function formatNumber(value, digits = 0) {
    const number = Number(value || 0);
    if (!Number.isFinite(number)) return "0";
    if (digits > 0) return number.toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
    return String(Math.round(number));
  }

  function initials(value) {
    return String(value || "Player").trim().split(/\s+/).slice(0, 2).map((part) => part.slice(0, 1).toUpperCase()).join("") || "P";
  }

  function clubCode(value) {
    const words = String(value || "").replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
    if (!words.length) return "Club";
    const xi = words.length > 1 && /^(xi|11)$/i.test(words[words.length - 1]);
    if (xi) {
      const base = words.slice(0, -1);
      if (base.length === 1) return base[0].slice(0, 3).toUpperCase();
      return `${base.slice(0, 2).map((word) => word[0]).join("").toUpperCase()}XI`;
    }
    if (words.length === 1) {
      const word = words[0];
      return word.length <= 4 && word === word.toUpperCase() ? word : word.slice(0, 3).toUpperCase();
    }
    return words.slice(0, 3).map((word) => word[0]).join("").toUpperCase();
  }

  function sparkline(values, label) {
    const points = (Array.isArray(values) ? values : []).map((value) => Number(value || 0)).filter(Number.isFinite);
    if (!points.length) return "";
    const max = Math.max(1, ...points);
    const coords = points.map((value, index) => `${points.length === 1 ? 26 : (index * 52) / (points.length - 1)},${17 - (value / max) * 13}`).join(" ");
    const dots = points.map((value, index) => {
      const x = points.length === 1 ? 26 : (index * 52) / (points.length - 1);
      const y = 17 - (value / max) * 13;
      return `<circle cx="${x}" cy="${y}" r="1.35" fill="#d62839" />`;
    }).join("");
    return `<svg class="rank-sparkline" viewBox="0 0 52 20" width="52" height="20" role="img" aria-label="${escapeHtml(label)} trend: ${escapeHtml(points.join(", "))}"><polyline points="${coords}" fill="none" stroke="#d62839" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />${dots}</svg>`;
  }

  // rows may carry their own rank (rankings) and is_me (the signed-in player, shown highlighted; when he is
  // outside the top 10 his row comes last, after a "..." row)
  function renderTable(container, caption, rows, columns, me = null, achievement = "", captainMemberIds = []) {
    if (!container) return;
    if (!rows.length && !me) {
      container.classList.remove("rankings-table-wrap");
      container.innerHTML = `<div class="live-empty">No ${escapeHtml(caption.toLowerCase())} yet.</div>`;
      return;
    }
    const line = (row, index) => `
          <tr${row.is_me ? ' class="rankings-me"' : ""}>
            <td><span class="rank-badge">${row.rank === null ? "-" : escapeHtml(row.rank ?? index + 1)}</span></td>
            ${columns.map((column, at) => {
              const value = column.value(row);
              const content = column.avatar
                ? `<span class="rank-player">${row.rank === 1 && achievement ? `<span class="rank-trophy" title="Top ${escapeHtml(achievement)}" aria-label="Top ${escapeHtml(achievement)}">🏆</span>` : ""}${captainMemberIds.includes(String(row.member_id || "")) ? `<span class="rank-trophy" title="Captain" aria-label="Captain">🏆</span>` : ""}<span class="rank-avatar" aria-hidden="true">${escapeHtml(initials(value))}</span>${row.member_id ? `<a class="rank-player-link" href="/players/${encodeURIComponent(row.member_id)}">${escapeHtml(value)}</a>` : `<span>${escapeHtml(value)}</span>`}</span>`
                : column.form
                ? `<span class="club-form" aria-label="Recent form ${(value || []).join(", ")}">${(value || []).map((result) => `<span class="club-form-${result === "W" ? "win" : "loss"}">${escapeHtml(result)}</span>`).join("") || "—"}</span>`
                : `${escapeHtml(value)}${column.sparkline ? sparkline(column.sparkline(row), column.label) : ""}`;
              return `<td${column.numeric ? ' class="numeric-data"' : ""}>${content}${at === 0 && row.is_me ? ' <span class="rankings-you">You</span>' : ""}</td>`;
            }).join("")}
          </tr>`;
    container.classList.add("rankings-table-wrap");
    container.innerHTML = `
      <table class="custom-table">
        <caption>${escapeHtml(caption)}</caption>
        <thead><tr><th scope="col"><span class="rt-long">Rank</span><span class="rt-short">#</span></th>${columns.map((column) => `<th scope="col"${column.numeric ? ' class="numeric-data"' : ""}>${column.short ? `<span class="rt-long">${escapeHtml(column.label)}</span><span class="rt-short" title="${escapeHtml(column.label)}">${escapeHtml(column.short)}</span>` : escapeHtml(column.label)}</th>`).join("")}</tr></thead>
        <tbody>${rows.map(line).join("")}${me ? `<tr class="rankings-gap"><td colspan="${columns.length + 1}">…</td></tr>${line(me, rows.length)}` : ""}
        </tbody>
      </table>
      ${me && me.rank === null ? `<p class="rankings-note">${me.qualified === false ? `Play ${escapeHtml(me.minimum_matches || 3)} matches to qualify.` : `You are not ranked yet this season - ${caption.includes("owling") ? "take a wicket" : "score a run"} to get on the table.`}</p>` : ""}`;
  }

  // Nov 14 2026 (Amit): top 10 batters and bowlers of all clubs for the latest season (it starts again with the
  // first match of the new year); a signed-in player also sees his own rank (11 rows when he is outside the top 10).
  async function loadRankings() {
    try {
      let token = "";
      try {
        token = localStorage.getItem("cricketClubAppAuthToken") || "";
      } catch (error) {
        token = "";
      }
      const params = new URLSearchParams(window.location.search);
      let clubId = params.get("club_id") || params.get("focus_club_id") || "";
      if (!clubId && token) {
        try {
          clubId = sessionStorage.getItem("cricketClubAppPrimaryClubId") || localStorage.getItem("cricketClubAppPrimaryClubId") || "";
        } catch (error) {
          clubId = "";
        }
      }
      const headers = { Accept: "application/json", ...(token ? { "X-Auth-Token": token } : {}) };
      const [response, publicResponse] = await Promise.all([
        fetch(`/api/rankings${clubId ? `?club_id=${encodeURIComponent(clubId)}` : ""}`, { headers }),
        fetch("/api/public/signin-stats", { headers: { Accept: "application/json" } }),
      ]);
      if (!response.ok) throw new Error("Unable to load rankings.");
      const data = await response.json();
      const publicData = publicResponse && publicResponse.ok ? await publicResponse.json() : {};
      const batting = data.batting?.top || [];
      const bowling = data.bowling?.top || [];
      const fielding = data.fielding?.top || [];
      const captainMemberIds = (Array.isArray(data.captain_member_ids) ? data.captain_member_ids : []).map(String);
      const clubs = Array.isArray(publicData.club_leaders) ? publicData.club_leaders : [];
      const season = data.season || "";
      const minimumMatches = Number(data.minimum_matches || 3);
      const seasonEl = document.getElementById("rankingsSeason");
      if (seasonEl) seasonEl.textContent = season;
      const lede = document.getElementById("rankingsLede");
      if (lede) {
        const scopedClubCode = data.club?.name ? clubCode(data.club.name) : "";
        lede.textContent = data.linked_player
          ? `${scopedClubCode ? `${scopedClubCode} top` : "Top"} 10 batters, bowlers and fielders in the ${season} season; players need ${minimumMatches} matches to qualify. Your row appears below if you are not yet qualified.`
          : `${scopedClubCode ? `${scopedClubCode} top` : "Top"} 10 batters, bowlers and fielders in the ${season} season; players need ${minimumMatches} matches to qualify.`;
      }
      if (battingCountEl) battingCountEl.textContent = `${batting.length + (data.batting?.me ? 1 : 0)} shown`;
      if (bowlingCountEl) bowlingCountEl.textContent = `${bowling.length + (data.bowling?.me ? 1 : 0)} shown`;
      if (fieldingCountEl) fieldingCountEl.textContent = `${fielding.length + (data.fielding?.me ? 1 : 0)} shown`;
      if (clubCountEl) clubCountEl.textContent = `${clubs.length} shown`;
      renderTable(battingEl, `Batting leaders ${season}`, batting, [
        { label: "Player", value: (row) => row.player_name || "Player", avatar: true },
        { label: "Runs", value: (row) => formatNumber(row.runs), numeric: true, sparkline: (row) => row.trend },
        { label: "Average", short: "Avg", value: (row) => formatNumber(row.batting_average, 1), numeric: true },
        { label: "Matches", short: "Mat", value: (row) => formatNumber(row.matches), numeric: true },
      ], data.batting?.me || null, "Batter", captainMemberIds);
      renderTable(bowlingEl, `Bowling leaders ${season}`, bowling, [
        { label: "Player", value: (row) => row.player_name || "Player", avatar: true },
        { label: "Wickets", short: "Wkts", value: (row) => formatNumber(row.wickets), numeric: true, sparkline: (row) => row.trend },
        { label: "Wickets / match", short: "W/M", value: (row) => formatNumber(row.wickets_per_match, 1), numeric: true },
        { label: "Matches", short: "Mat", value: (row) => formatNumber(row.matches), numeric: true },
      ], data.bowling?.me || null, "Bowler", captainMemberIds);
      renderTable(fieldingEl, `Fielding leaders ${season}`, fielding, [
        { label: "Player", value: (row) => row.player_name || "Player", avatar: true },
        { label: "Catches", short: "C", value: (row) => formatNumber(row.catches), numeric: true },
        { label: "Matches", short: "Mat", value: (row) => formatNumber(row.matches), numeric: true },
      ], data.fielding?.me || null, "Fielder", captainMemberIds);
      renderTable(clubsEl, "Club standings", clubs, [
        { label: "Club", value: (row) => row.short_name || clubCode(row.club_name) || "Club" },
        { label: "Won", short: "W", value: (row) => formatNumber(row.matches_won), numeric: true },
        { label: "Lost", short: "L", value: (row) => formatNumber(row.matches_lost || 0), numeric: true },
        { label: "No result", short: "NR", value: (row) => formatNumber(row.matches_nr || 0), numeric: true },
        { label: "Played", short: "P", value: (row) => formatNumber(row.matches_played), numeric: true },
        { label: "Last 5", short: "Form", value: (row) => Array.isArray(row.recent_form) ? row.recent_form.slice(0, 5) : [], form: true },
        // Nov 11 2026: no decided game yet (only one innings uploaded) -> "-" instead of a misleading 0%
        { label: "Win rate", short: "Win %", value: (row) => (Number(row.matches_won || 0) + Number(row.matches_lost || 0) ? `${formatNumber(Number(row.win_rate || 0) * 100)}%` : "-"), numeric: true },
      ]);
    } catch (error) {
      console.error("[Rankings]", error);
      if (battingEl) battingEl.innerHTML = `<div class="live-empty">Rankings could not be loaded right now.</div>`;
      if (bowlingEl) bowlingEl.innerHTML = `<div class="live-empty">Rankings could not be loaded right now.</div>`;
      if (clubsEl) clubsEl.innerHTML = `<div class="live-empty">Rankings could not be loaded right now.</div>`;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", loadRankings);
  } else {
    loadRankings();
  }
})();
