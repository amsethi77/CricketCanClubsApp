(() => {
  const battingEl = document.getElementById("rankingsBatting");
  const bowlingEl = document.getElementById("rankingsBowling");
  const fieldingEl = document.getElementById("rankingsFielding");
  const clubsEl = document.getElementById("rankingsClubs");
  const battingCountEl = document.getElementById("rankingsBattingCount");
  const bowlingCountEl = document.getElementById("rankingsBowlingCount");
  const fieldingCountEl = document.getElementById("rankingsFieldingCount");
  const clubCountEl = document.getElementById("rankingsClubCount");
  const seasonSelectEl = document.getElementById("rankingsSeasonSelect");
  const captainsEl = document.getElementById("rankingsCaptains");
  const captainCountEl = document.getElementById("rankingsCaptainCount");
  let rankingsRequestId = 0;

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

  // Dec 10 2026 (Amit: "align the look and feel just same as how it is in this video"): every ranking is a list of
  // cards - medal (top 3) or rank, initials avatar, name + club, the big number on the right - and the page shows one
  // ranking at a time behind Batters / Bowlers / Fielders / Clubs / Captains tabs. Same rows, "You" and notes as the
  // tables (renderTable above is kept for reference; README "Video look").
  const MEDALS = { 1: "🥇", 2: "🥈", 3: "🥉" };
  const AVATAR_COLORS = [["#2563eb", "#60a5fa"], ["#7c3aed", "#c084fc"], ["#db2777", "#fb7185"], ["#dc2626", "#f97316"], ["#0891b2", "#22d3ee"], ["#059669", "#34d399"], ["#4f46e5", "#818cf8"], ["#c026d3", "#f0abfc"]];
  function avatarStyle(name) {
    let hash = 0;
    for (const char of String(name || "player")) hash = ((hash * 31) + char.charCodeAt(0)) >>> 0;
    const [start, end] = AVATAR_COLORS[hash % AVATAR_COLORS.length];
    return `--avatar-start:${start};--avatar-end:${end}`;
  }

  function renderLeaders(container, caption, rows, view, me = null, achievement = "", captainMemberIds = []) {
    if (!container) return;
    if (!rows.length && !me) {
      container.classList.remove("rankings-table-wrap");
      container.innerHTML = `<div class="live-empty">No ${escapeHtml(caption.toLowerCase())} yet.</div>`;
      return;
    }
    const card = (row, index) => {
      const rank = row.rank === null ? null : (row.rank ?? index + 1);
      const name = view.name(row);
      const badge = rank && MEDALS[rank] ? `<span class="lk-medal" aria-label="Rank ${rank}">${MEDALS[rank]}</span>` : `<span class="lk-medal"><span class="lk-rank">${rank === null ? "-" : escapeHtml(rank)}</span></span>`;
      const extra = [
        rank === 1 && achievement ? `<span title="Top ${escapeHtml(achievement)}" aria-label="Top ${escapeHtml(achievement)}">🏆</span>` : "",
        captainMemberIds.includes(String(row.member_id || "")) ? `<span title="Captain" aria-label="Captain">🧢</span>` : "",
      ].join("");
      const link = row.member_id && view.link !== false
        ? `<a href="/players/${encodeURIComponent(row.member_id)}">${escapeHtml(name)} ${extra}${row.is_me ? '<span class="lk-you">You</span>' : ""}</a>`
        : `<b>${escapeHtml(name)} ${extra}${row.is_me ? '<span class="lk-you">You</span>' : ""}</b>`;
      const [value, unit] = view.value(row);
      return `<li class="lk-leader${row.is_me ? " is-me" : ""}">${badge}<span class="lk-avatar" style="${avatarStyle(name)}" aria-hidden="true">${escapeHtml(view.initials ? view.initials(row) : initials(name))}</span><div class="lk-who">${link}<small>${view.sub(row)}</small></div><div class="lk-value">${escapeHtml(value)}<small>${escapeHtml(unit)}</small></div></li>`;
    };
    container.classList.remove("rankings-table-wrap");
    container.classList.add("rankings-leaders-wrap");
    container.innerHTML = `
      <ol class="lk-leaders" aria-label="${escapeHtml(caption)}">${rows.map(card).join("")}${me ? `<li class="lk-gap" aria-hidden="true">• • •</li>${card(me, rows.length)}` : ""}</ol>
      ${me && me.rank === null ? `<p class="rankings-note">${me.qualified === false ? `Play ${escapeHtml(me.minimum_matches || 3)} matches to qualify.` : `You are not ranked yet this season - ${caption.includes("owling") ? "take a wicket" : "score a run"} to get on the table.`}</p>` : ""}`;
  }

  const sub = (...parts) => parts.filter(Boolean).map(escapeHtml).join(" · ");
  const plural = (n, word) => `${formatNumber(n)} ${Number(n) === 1 ? word : word === "match" ? "matches" : `${word}s`}`;

  // tabs: one ranking at a time; #bowlers etc. opens that tab (shareable)
  const TAB_NAMES = ["batters", "bowlers", "fielders", "clubs", "captains"];
  function showTab(name, focus = false) {
    const tab = TAB_NAMES.includes(name) ? name : "batters";
    document.querySelectorAll("[data-rank-tab]").forEach((button) => {
      const on = button.dataset.rankTab === tab;
      button.classList.toggle("is-on", on);
      button.setAttribute("aria-selected", on ? "true" : "false");
      if (on && focus) button.scrollIntoView({ block: "nearest", inline: "center" });
    });
    document.querySelectorAll("[data-rank-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.rankPanel !== tab;
    });
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-rank-tab]");
    if (!button) return;
    showTab(button.dataset.rankTab, true);
    try {
      history.replaceState(null, "", `${location.pathname}${location.search}${button.dataset.rankTab === "batters" ? "" : `#${button.dataset.rankTab}`}`);
    } catch (error) {
      /* ignore */
    }
  });
  showTab(String(location.hash || "").replace("#", ""));
  window.addEventListener("hashchange", () => showTab(String(location.hash || "").replace("#", ""), true));

  // Nov 14 2026 (Amit): top 10 batters and bowlers of all clubs for the latest season (it starts again with the
  // first match of the new year); a signed-in player also sees his own rank (11 rows when he is outside the top 10).
  async function loadRankings() {
    const requestId = ++rankingsRequestId;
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
      const query = new URLSearchParams();
      if (clubId) query.set("club_id", clubId);
      const requestedYear = String(params.get("year") || "").trim();
      if (requestedYear) query.set("year", requestedYear);
      const queryString = query.toString();
      const response = await fetch(`/api/rankings${queryString ? `?${queryString}` : ""}`, { headers });
      if (!response.ok) throw new Error("Unable to load rankings.");
      const data = await response.json();
      if (requestId !== rankingsRequestId) return;
      const batting = data.batting?.top || [];
      const bowling = data.bowling?.top || [];
      const fielding = data.fielding?.top || [];
      const captainMemberIds = (Array.isArray(data.captain_member_ids) ? data.captain_member_ids : []).map(String);
      const clubs = Array.isArray(data.club_leaders) ? data.club_leaders : [];
      const season = data.season || "";
      const seasonYears = Array.isArray(data.season_years) ? data.season_years.map(String) : [];
      if (seasonSelectEl) {
        seasonSelectEl.innerHTML = seasonYears
          .map((year) => `<option value="${escapeHtml(year)}">${escapeHtml(year)}</option>`)
          .join("");
        seasonSelectEl.value = String(season);
      }
      const minimumMatches = Number(data.minimum_matches || 3);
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
      const captainRows = data.captains?.top || [];
      if (captainCountEl) captainCountEl.textContent = `${captainRows.length} shown`;
      renderLeaders(battingEl, `Batting leaders ${season}`, batting, {
        name: (row) => row.player_name || "Player",
        sub: (row) => sub(row.club, `Avg ${formatNumber(row.batting_average, 1)}`, plural(row.matches, "match")) + (Array.isArray(row.trend) && row.trend.length ? sparkline(row.trend, "Runs") : ""),
        value: (row) => [formatNumber(row.runs), "runs"],
      }, data.batting?.me || null, "Batter", captainMemberIds);
      renderLeaders(bowlingEl, `Bowling leaders ${season}`, bowling, {
        name: (row) => row.player_name || "Player",
        sub: (row) => sub(row.club, `${formatNumber(row.wickets_per_match, 1)} per match`, plural(row.matches, "match")) + (Array.isArray(row.trend) && row.trend.length ? sparkline(row.trend, "Wickets") : ""),
        value: (row) => [formatNumber(row.wickets), "wickets"],
      }, data.bowling?.me || null, "Bowler", captainMemberIds);
      renderLeaders(fieldingEl, `Fielding leaders ${season}`, fielding, {
        name: (row) => row.player_name || "Player",
        sub: (row) => sub(row.club, plural(row.matches, "match")),
        value: (row) => [formatNumber(row.catches), "catches"],
      }, data.fielding?.me || null, "Fielder", captainMemberIds);
      renderLeaders(clubsEl, "Club standings", clubs, {
        name: (row) => row.club_name || row.short_name || "Club",
        initials: (row) => row.short_name || clubCode(row.club_name),
        link: false,
        // Nov 11 2026: no decided game yet (only one innings uploaded) -> "-" instead of a misleading 0%
        sub: (row) => `${sub(`${formatNumber(row.matches_played)} played`, `${formatNumber(row.matches_won)} won`, `${formatNumber(row.matches_lost || 0)} lost`, Number(row.matches_nr || 0) ? `${formatNumber(row.matches_nr)} NR` : "")}${Array.isArray(row.recent_form) && row.recent_form.length ? ` <span class="lk-form" aria-label="Last 5: ${escapeHtml(row.recent_form.slice(0, 5).join(", "))}">${row.recent_form.slice(0, 5).map((result) => `<span class="${result === "W" ? "w" : ""}">${escapeHtml(result)}</span>`).join("")}</span>` : ""}`,
        value: (row) => [Number(row.matches_won || 0) + Number(row.matches_lost || 0) ? `${formatNumber(Number(row.win_rate || 0) * 100)}%` : "-", "win rate"],
      });
      renderLeaders(captainsEl, `Captains ${season}`, captainRows, {
        name: (row) => row.player_name || "Player",
        sub: (row) => sub(row.club, `${plural(row.played, "match")} as captain`, `${formatNumber(Math.round(Number(row.win_rate || 0) * 100))}% won`),
        value: (row) => [formatNumber(row.won), Number(row.won) === 1 ? "win" : "wins"],
      });
    } catch (error) {
      if (requestId !== rankingsRequestId) return;
      console.error("[Rankings]", error);
      if (battingEl) battingEl.innerHTML = `<div class="live-empty">Rankings could not be loaded right now.</div>`;
      if (bowlingEl) bowlingEl.innerHTML = `<div class="live-empty">Rankings could not be loaded right now.</div>`;
      if (clubsEl) clubsEl.innerHTML = `<div class="live-empty">Rankings could not be loaded right now.</div>`;
      if (fieldingEl) fieldingEl.innerHTML = `<div class="live-empty">Rankings could not be loaded right now.</div>`;
      if (captainsEl) captainsEl.innerHTML = `<div class="live-empty">Rankings could not be loaded right now.</div>`;
    }
  }

  seasonSelectEl?.addEventListener("change", () => {
    const params = new URLSearchParams(window.location.search);
    params.set("year", seasonSelectEl.value);
    const search = params.toString();
    history.replaceState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`);
    loadRankings();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", loadRankings);
  } else {
    loadRankings();
  }
})();
