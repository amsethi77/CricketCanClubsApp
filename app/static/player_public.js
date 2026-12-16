/*
 * /players/<player id>: a player's profile and stats, read only (Nov 7 2026, Amit).
 * Data: GET /api/public/players/<player id> - name, clubs, career / year / club stats, recent scorecards.
 * No phone, email or age is shown.
 */
(() => {
  const head = document.getElementById("ppHead");
  const body = document.getElementById("ppBody");
  const esc = (v) => String(v ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const key = decodeURIComponent(location.pathname.split("/").filter(Boolean).pop() || "");

  const dash = (v) => (v === null || v === undefined || v === "" ? "–" : esc(v));
  const perMatch = (n, m) => (m ? (Number(n || 0) / m).toFixed(2) : null);
  // Table cell tinted by group (bat / bowl / field); edge "l" or "r" rounds that side of the tile.
  const groupCell = (v, grp, edge = "", extra = "") => {
    const cls = [grp ? `pm-g-${grp}` : "", edge.includes("l") ? "pm-tl" : "", edge.includes("r") ? "pm-tr" : "", extra].filter(Boolean).join(" ");
    return `<td${cls ? ` class="${cls}"` : ""}>${v}</td>`;
  };
  const gapCell = `<td class="pm-gap"></td>`;

  function summaryTiles(bat, bowl, fld) {
    const tile = (grp, title, pairs) =>
      `<div class="pm-stat-card pm-c-${grp}"><h3>${title}</h3><dl>${pairs.map(([k, v]) => `<div><dt>${k}</dt><dd>${dash(v)}</dd></div>`).join("")}</dl></div>`;
    return `<div class="pm-stat-grid">${tile("bat", "Batting", [
      ["Matches", bat.matches],
      ["Runs", bat.runs],
      ["Highest", bat.highest_score],
      ["Average", bat.batting_average],
      ["Strike rate", bat.strike_rate],
    ])}${tile("bowl", "Bowling", [
      ["Innings", bowl.innings],
      ["Wickets", bowl.wickets],
      ["Best", bowl.best],
      ["Economy", bowl.economy],
      ["Average", bowl.bowling_average],
    ])}${tile("field", "Fielding", [
      ["Catches", bat.catches],
      ["Run outs", fld.run_outs],
      ["Per match", perMatch(bat.catches, bat.matches)],
    ])}</div>`;
  }

  // One row per season (or club): Batting | Bowling | Fielding, separated by a bar and under a group header.
  function statRows(title, batRows, bowlRows, fieldRows, key, firstLabel) {
    const batBy = new Map(batRows.map((r) => [r[key], r]));
    const bowlBy = new Map(bowlRows.map((r) => [r[key], r]));
    const fieldBy = new Map(fieldRows.map((r) => [r[key], r]));
    const keys = [...new Set([...batRows, ...bowlRows, ...fieldRows].map((r) => r[key]))];
    if (!keys.length) return "";
    const cell = groupCell;
    const gap = gapCell;
    const lines = keys
      .map((k) => {
        const b = batBy.get(k) || {};
        const w = bowlBy.get(k) || {};
        const f = fieldBy.get(k) || {};
        return `<tr><th scope="row"><span class="pm-name">${esc(k)}</span>${b.matches ? `<small>${esc(b.matches)} ${b.matches == 1 ? "match" : "matches"}</small>` : ""}</th>${cell(dash(b.matches), "bat", "l")}${cell(dash(b.runs), "bat", "", "pm-r")}${cell(dash(b.highest_score), "bat")}${cell(dash(b.batting_average), "bat")}${cell(dash(b.strike_rate), "bat", "r")}${gap}${cell(dash(w.overs), "bowl", "l")}${cell(dash(w.wickets), "bowl")}${cell(dash(w.economy), "bowl", "r")}${gap}${cell(dash(b.catches), "field", "l")}${cell(dash(f.run_outs), "field", "r")}</tr>`;
      })
      .join("");
    const band = `<tr class="pm-band"><th scope="col"></th><th scope="colgroup" colspan="5" class="pm-g-bat pm-tl pm-tr">Batting</th>${gap}<th scope="colgroup" colspan="3" class="pm-g-bowl pm-tl pm-tr">Bowling</th>${gap}<th scope="colgroup" colspan="2" class="pm-g-field pm-tl pm-tr">Fielding</th></tr>`;
    const head = `<tr><th scope="col">${esc(firstLabel)}</th><th scope="col">M</th><th scope="col">Runs</th><th scope="col">HS</th><th scope="col">Avg</th><th scope="col">SR</th>${gap}<th scope="col">Ov</th><th scope="col">Wkts</th><th scope="col">Econ</th>${gap}<th scope="col">C</th><th scope="col" title="Run outs">RO</th></tr>`;
    return `<div class="pm-subhead"><h2>${esc(title)}</h2></div><div class="pm-table-wrap"><table class="pm-table pm-combined"><thead>${band}${head}</thead><tbody>${lines}</tbody></table></div>`;
  }

  // Recent matches: the same Batting | Bowling | Fielding bands as the season and club tables, one row per match.
  function recentList(items) {
    if (!items.length) return "";
    const cell = groupCell;
    const gap = gapCell;
    const lines = items
      .map((m) => {
        const b = m.batting || {};
        const w = m.bowling || {};
        const f = m.fielding || {};
        const sr = b.balls ? ((Number(b.runs || 0) / Number(b.balls)) * 100).toFixed(1) : null;
        const runs = b.runs === undefined || b.runs === null ? null : `${esc(b.runs)}${b.not_out ? "*" : ""}`;
        return `<tr><th scope="row"><a class="pm-name" href="/scorecards/${encodeURIComponent(m.id)}">${esc(m.title)}</a><small>${esc(m.date_label || m.date || "")}${m.result ? ` · ${esc(m.result)}` : ""}</small></th>${cell(runs ?? "–", "bat", "l", "pm-r")}${cell(dash(b.balls), "bat")}${cell(dash(sr), "bat", "r")}${gap}${cell(dash(w.overs), "bowl", "l")}${cell(dash(w.wickets), "bowl")}${cell(dash(w.runs), "bowl", "r")}${gap}${cell(dash(f.catches), "field", "l")}${cell(dash(f.run_outs), "field", "r")}</tr>`;
      })
      .join("");
    const band = `<tr class="pm-band"><th scope="col"></th><th scope="colgroup" colspan="3" class="pm-g-bat pm-tl pm-tr">Batting</th>${gap}<th scope="colgroup" colspan="3" class="pm-g-bowl pm-tl pm-tr">Bowling</th>${gap}<th scope="colgroup" colspan="2" class="pm-g-field pm-tl pm-tr">Fielding</th></tr>`;
    const head = `<tr><th scope="col">Match</th><th scope="col">R</th><th scope="col">B</th><th scope="col">SR</th>${gap}<th scope="col">Ov</th><th scope="col">W</th><th scope="col">R</th>${gap}<th scope="col">C</th><th scope="col" title="Run outs">RO</th></tr>`;
    return `<div class="pm-subhead"><h2>Recent matches</h2></div><div class="pm-table-wrap"><table class="pm-table pm-combined"><thead>${band}${head}</thead><tbody>${lines}</tbody></table></div>`;
  }

  // Edit player opens the profile editor. The logged-in player edits his own profile; club admins and
  // superadmins may open another member's profile from a public player page.
  function showEditButton(player) {
    let token = "";
    try {
      token = localStorage.getItem("cricketClubAppAuthToken") || "";
    } catch (error) {
      token = "";
    }
    if (!token) return;
    fetch(`/api/players/${encodeURIComponent(key)}/edit-access`, { headers: { "X-Auth-Token": token, Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((access) => {
        const slot = head.querySelector("[data-pp-edit]");
        if (!access || !access.can_edit || !slot) return;
        const editUrl = access.is_self
          ? "/profile"
          : `/profile?club_id=${encodeURIComponent(access.clubs[0]?.id || "")}&member_id=${encodeURIComponent(access.member_id)}`;
        const club = access.clubs[0];
        slot.innerHTML = `<a class="pm-share pp-edit-btn" href="${esc(editUrl)}">✏️ Edit player</a>${access.is_self || access.clubs.length <= 1 ? "" : ` <small>(${esc(club.name)})</small>`}`;
      })
      .catch(() => null);
  }

  function matchMilestone(match) {
    if (!match) return "Match data not available";
    const date = esc(match.date_label || match.date || "");
    const title = esc(match.title || "");
    return [date, title].filter(Boolean).join(" · ");
  }

  function profileSummary(p, debut, lastMatch) {
    const displayName = p.full_name && p.full_name !== p.name ? p.full_name : p.name || "This player";
    const location = [p.city, p.country].filter(Boolean).join(", ");
    const roleLine = [p.batting_style, p.bowling_style]
      .filter(Boolean)
      .map((value) => esc(value))
      .join(" | ");
    const clubs = (p.clubs || []).filter(Boolean);
    const aliases = (p.aliases || []).filter(Boolean);
    const experience = Number(dataSummaryMatches(p)) >= 25 ? "an experienced " : "a ";
    const introduction = [
      `${esc(displayName)} is ${experience}cricketer`,
      location ? `based in ${esc(location)}` : "",
    ].filter(Boolean).join(" ");
    const clubSentence = clubs.length
      ? ` Across his club career, he has represented ${clubs.map((club) => `<b>${esc(club)}</b>`).join(", ")}.`
      : "";

    return `
      <article class="pp-info-card">
        <h2>Player Information</h2>
        ${roleLine ? `<p class="pp-role-line">${roleLine}</p>` : ""}
        <p class="pp-introduction">${introduction}.<br />His cricketing journey reflects involvement in club cricket, contributing with the bat and ball.${clubSentence}</p>
        <dl class="pp-info-list">
          <div><dt>Player Name</dt><dd>${esc(displayName)}</dd></div>
          <div><dt>Also Known As</dt><dd>${aliases.length ? aliases.map(esc).join(", ") : "–"}</dd></div>
          <div><dt>Location</dt><dd>${location ? esc(location) : "–"}</dd></div>
          <div><dt>Player ID</dt><dd>${esc(p.player_id || "–")}</dd></div>
          <div><dt>Primary Role</dt><dd>${esc(p.role || "–")}</dd></div>
          <div><dt>Batting Style</dt><dd>${esc(p.batting_style || "–")}</dd></div>
          <div><dt>Bowling Style</dt><dd>${esc(p.bowling_style || "–")}</dd></div>
          <div><dt>Clubs Represented</dt><dd>${clubs.length ? clubs.map(esc).join(", ") : "–"}</dd></div>
        </dl>
      </article>
      <article class="pp-info-card pp-milestones">
        <h2>Career Milestones</h2>
        <dl class="pp-info-list">
          <div><dt>Cricket Debut</dt><dd>${matchMilestone(debut)}</dd></div>
          <div><dt>Last Match Played</dt><dd>${matchMilestone(lastMatch)}</dd></div>
        </dl>
      </article>`;
  }

  let playerSummaryMatches = 0;
  function dataSummaryMatches(p) {
    return playerSummaryMatches;
  }

  function initials(name) {
    const words = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return "?";
    return words.slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join("");
  }

  function avatarColor(name) {
    const colors = [
      ["#2563eb", "#60a5fa"],
      ["#7c3aed", "#c084fc"],
      ["#db2777", "#fb7185"],
      ["#dc2626", "#f97316"],
      ["#0891b2", "#22d3ee"],
      ["#059669", "#34d399"],
      ["#4f46e5", "#818cf8"],
      ["#c026d3", "#f0abfc"],
    ];
    let hash = 0;
    for (const char of String(name || "player")) hash = ((hash * 31) + char.charCodeAt(0)) >>> 0;
    return colors[hash % colors.length];
  }

  function achievementBadges(achievements) {
    const labels = {
      batter: ["🏆", "Top Batter"],
      bowler: ["🏆", "Top Bowler"],
      fielder: ["🏆", "Top Fielder"],
      captain: ["🏆", "Captain"],
    };
    return (Array.isArray(achievements) ? achievements : [])
      .map((kind) => labels[kind] ? `<span class="pp-achievement" title="${labels[kind][1]}" aria-label="${labels[kind][1]}">${labels[kind][0]}<small>${esc(labels[kind][1])}</small></span>` : "")
      .join("");
  }

  function profileIdentity(p, achievements) {
    const name = p.full_name || p.name || "Player";
    const photo = String(p.picture_url || "").trim();
    const [avatarStart, avatarEnd] = avatarColor(name);
    const avatar = photo
      ? `<img class="pp-avatar-photo" src="${esc(photo)}" alt="${esc(name)}" />`
      : `<span class="pp-avatar-initials" aria-hidden="true">${esc(initials(name))}</span>`;
    return `
      <div class="cc-share-row pp-profile-heading">
        <div class="pp-profile-identity">
          <div class="pp-avatar" style="--avatar-start:${esc(avatarStart)};--avatar-end:${esc(avatarEnd)}">${avatar}</div>
          <div class="pp-profile-name">
            <h1 class="pm-title">${esc(name)}</h1>
            <div class="pp-achievements">${achievementBadges(achievements)}</div>
          </div>
        </div>
        ${window.CricketClubAppShare ? window.CricketClubAppShare.button() : ""}
      </div>`;
  }

  // Dec 10 2026 (Amit: "align the look and feel just same as how it is in this video - players stats"): under the
  // name, like the video's profile card - role · Player ID, the clubs as chips (one player, one identity across clubs)
  // and the big numbers: Runs, Best, Wickets, Matches. Everything below (information, milestones, tables) is unchanged.
  function lookHero(p, bat, bowl, achievements) {
    const line = [p.role, p.player_id ? `Player ID ${p.player_id}` : ""].filter(Boolean).map(esc).join(" · ");
    const captain = (Array.isArray(achievements) ? achievements : []).includes("captain");
    const clubs = (p.clubs || []).filter(Boolean);
    const chips = clubs.map((club, at) => `<span class="lk-chip ${["lk-chip-no", "lk-chip-ok", "lk-chip-blue", "lk-chip-teal", "lk-chip-gold"][at % 5]}">🏏 ${esc(club)}</span>`).join("");
    const big = [
      [bat.runs, "Runs"],
      [bat.highest_score, "Best"],
      [bowl.wickets, "Wickets"],
      [bat.matches, "Matches"],
    ];
    const hasStats = big.some(([value]) => value !== null && value !== undefined && value !== "" && Number(value) !== 0);
    return `
      ${line ? `<p class="pp-look-sub">${line}${captain ? ' <span class="lk-chip lk-chip-blue">🧢 Captain</span>' : ""}</p>` : ""}
      ${chips ? `<div class="pp-look-clubs" aria-label="Clubs">${chips}</div>` : ""}
      ${hasStats ? `<div class="lk-card pp-look-stats"><div class="lk-bigstats">${big.map(([value, label]) => `<div><strong>${dash(value)}</strong><span>${label}</span></div>`).join("")}</div></div>` : ""}`;
  }

  fetch(`/api/public/players/${encodeURIComponent(key)}`, { headers: { Accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status === 404 ? "Player not found." : "Couldn't load this player."))))
    .then((data) => {
      const p = data.player || {};
      const s = data.summary || {};
      if (window.CricketClubAppAds) {
        window.CricketClubAppAds.setLocation(p.city || "", "", p.country || "Canada");
      }
      playerSummaryMatches = Number(s.matches || 0);
      document.title = `${p.name || "Player"} · CricketClubApp`;
      head.innerHTML = `
        ${profileIdentity(p, data.achievements)}
        ${lookHero(p, s, (data.bowling || {}).summary || {}, data.achievements)}
        <p class="pm-info" data-pp-edit></p>`;
      showEditButton(p);
      const bowl = data.bowling || {};
      const bowlSummary = bowl.summary || {};
      const fielding = data.fielding || {};
      const sections =
        profileSummary(p, data.debut, data.last_match) +
        (s.matches || bowlSummary.innings ? summaryTiles(s, bowlSummary, fielding.summary || {}) : "") +
        statRows("Season by season", data.years || [], bowl.years || [], fielding.years || [], "season_year", "Season") +
        statRows("By club", data.clubs || [], bowl.clubs || [], fielding.clubs || [], "club_name", "Club") +
        recentList(data.recent || []);
      body.innerHTML = sections || `<p class="pm-note">No stats recorded yet.</p>`;
    })
    .catch((error) => {
      head.innerHTML = `<p class="pm-info">${esc(error.message)}</p>`;
    });
})();
