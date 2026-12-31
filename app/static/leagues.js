/*
 * /leagues - Nov 10 2026 (Amit): leagues / series. Everyone sees each league's groups, points tables and matches.
 * The superadmin also creates leagues, adds groups (A, B, C...), puts clubs in groups and adds played matches.
 * README "Leagues and series".
 * Dec 27 2026 (testing leagues for Amit): the ✕ buttons (take a team out of a group, take a match out of the league)
 * did nothing - a <button> without type="button" counts as a submit button, and the click handler skips those.
 * Dec 27 2026 (Amit: "Let's do it and not hard code any value. Each league admin should setup these before he
 * initiates the league."): every league has its own rules (format, overs, points, tie-breakers, squads, playoffs,
 * eligibility, award thresholds, transfers, dates) - the form starts empty, nothing is filled in for the admin.
 * League admins (named by the superadmin) run their league: rules, groups, squads, Start league, fixtures, results
 * (walkover / abandoned), playoffs, eligibility exceptions and the Player of the Series. Club admins / captains fill
 * their own squad until the registration deadline. README "League rules, squads, playoffs and stats".
 */
(function leaguesPage() {
  const list = document.getElementById("leaguesList");
  const adminBox = document.getElementById("leagueAdmin");
  const adminMsg = document.getElementById("leagueAdminMsg");
  let isSuperadmin = false;
  let clubs = [];
  let options = { formats: [], tie_breakers: [], playoff_formats: [], transfer_rules: [] };
  const open = new Set(); // <details> the person opened / closed, kept across redraws
  // /leagues?league=<id> (the link the league admin sends to clubs): that league is scrolled to and its
  // registration opened.
  const focusLeague = new URLSearchParams(window.location.search).get("league") || "";
  let focusDone = false;
  let lastLeagues = [];
  const ROLE_LABEL = { captain: "Captain", vice_captain: "Vice-captain", player: "Player" };

  const token = () => {
    try {
      return localStorage.getItem("cricketClubAppAuthToken") || "";
    } catch (error) {
      return "";
    }
  };
  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const api = async (url, method = "GET", body) => {
    const response = await fetch(url, {
      method,
      headers: { "X-Auth-Token": token(), Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Something went wrong. Try again.");
    return data;
  };
  const enc = encodeURIComponent;
  const nrr = (value) => (value === null || value === undefined ? "-" : (value > 0 ? "+" : "") + Number(value).toFixed(3));
  const pts = (value) => (value === null || value === undefined ? "-" : String(value));
  const clubName = (league, clubId) => {
    for (const group of league.groups) {
      const row = group.standings.find((item) => item.club_id === clubId);
      if (row) return row.club_name;
    }
    return (clubs.find((club) => club.id === clubId) || {}).name || clubId;
  };
  // a message line belongs to one league + one section ("<league>|<section>"), so it can be found again after a redraw
  const msg = (league, key) => `<p class="lede league-msg" role="status" data-msg="${esc(league.id)}|${esc(key)}"></p>`;
  const section = (league, key, title, body, startOpen = false) => {
    const id = `${league.id}:${key}`;
    const isOpen = open.has(id) || (startOpen && !open.has(`!${id}`));
    return `<details class="league-section" data-section="${esc(id)}"${isOpen ? " open" : ""}><summary>${title}</summary><div class="league-section-body">${body}${msg(league, key)}</div></details>`;
  };
  const say = (text, isError, key) => {
    const box = (key && list.querySelector(`[data-msg="${CSS.escape(key)}"]`)) || adminMsg;
    box.textContent = text || "";
    box.style.color = isError ? "#b42318" : "";
    if (box !== adminMsg && text) box.scrollIntoView({ block: "nearest" });
  };
  const msgKeyFor = (element) => element.closest("[data-msg-scope]")?.dataset.msgScope || `${element.closest("[data-league]")?.dataset.league || ""}|card`;

  // ---------------------------------------------------------------------------------------------------------
  // Rules
  // ---------------------------------------------------------------------------------------------------------
  function rulesSummary(league) {
    const s = league.settings;
    if (!s) return `<p class="lede">The league admin hasn't set this league's rules yet.</p>`;
    const label = (items, id) => (items.find((item) => item.id === id) || {}).label || id;
    const rows = [
      ["Format", `${esc(s.format)} · ${esc(s.overs)} overs an innings · ${esc(s.playing_xi)} a side`],
      ["Points", esc(String(league.points_rule_text || "").replace(/^Points:\s*/, ""))],
      ["Squads", `${esc(s.squad_min)} to ${esc(s.squad_max)} players · ${esc(label(options.transfer_rules, s.transfer_rule))}${s.transfer_deadline ? ` (until ${esc(s.transfer_deadline)})` : ""}`],
      ["League stage", `Each team plays the others ${esc(s.rounds)} time(s)`],
      ["Playoffs", `${esc(label(options.playoff_formats, s.playoff_format))}${s.playoff_format !== "none" ? ` · a player needs ${esc(s.playoff_min_matches)} league game(s) to play${s.allow_eligibility_exceptions ? " (league admin may make exceptions)" : ""}` : ""}`],
      ["Awards", `Average: ${esc(s.award_min_innings)}+ innings · strike rate: ${esc(s.award_min_balls)}+ balls · economy: ${esc(s.award_min_overs)}+ overs · bowling average: ${esc(s.award_min_wickets)}+ wickets`],
      ["Registration", s.registration_open === undefined ? "-" : s.registration_open ? `Clubs can ask to join until ${esc(s.registration_deadline)}` : "The league admin adds the clubs"],
      ["Entry fee", s.entry_fee === undefined ? "-" : s.entry_fee ? `${esc(s.entry_fee)} ${esc(s.fee_currency || "")} per team, due ${esc(s.fee_due_date || "")}${s.fee_required_before_start ? " · must be paid before the league starts" : ""}` : "Free"],
      ["Dates", `Registration closes ${esc(s.registration_deadline)} · ${esc(s.start_date)} to ${esc(s.end_date)}`],
    ];
    return `<dl class="league-rules">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>${
      s.rules_text ? `<p class="league-rules-text">${esc(s.rules_text).replace(/\n/g, "<br />")}</p>` : ""
    }<p class="lede"><small>Rules version ${esc(league.settings_version)} - every change is kept in the audit log.</small></p>`;
  }

  function rulesForm(league) {
    const s = league.settings || {};
    const v = (key) => (s[key] === undefined || s[key] === null ? "" : esc(s[key]));
    const num = (key, label, min, max, step = 1) =>
      `<label>${label}<input type="number" name="${key}" min="${min}" max="${max}" step="${step}" value="${v(key)}" required /></label>`;
    const select = (key, label, items, extra = "") =>
      `<label>${label}<select name="${key}" required ${extra}><option value="">Choose...</option>${items
        .map((item) => `<option value="${esc(item.id)}"${s[key] === item.id ? " selected" : ""}>${esc(item.label)}</option>`)
        .join("")}</select></label>`;
    const yesNo = (key, label) =>
      `<label>${label}<select name="${key}" required><option value="">Choose...</option><option value="true"${s[key] === true ? " selected" : ""}>Yes</option><option value="false"${s[key] === false ? " selected" : ""}>No</option></select></label>`;
    const date = (key, label) => `<label>${label}<input type="date" name="${key}" value="${v(key)}" required /></label>`;
    const breakers = s.tie_breakers || [];
    const ordinal = ["1st", "2nd", "3rd", "4th", "5th", "6th"];
    const breakerSelects = options.tie_breakers
      .map(
        (_, index) =>
          `<label>${ordinal[index] || `${index + 1}th`} tie-breaker<select name="tie_breaker_${index}" ${index === 0 ? "required" : ""}><option value="">${index === 0 ? "Choose..." : "(none)"}</option>${options.tie_breakers
            .map((item) => `<option value="${esc(item.id)}"${breakers[index] === item.id ? " selected" : ""}>${esc(item.label)}</option>`)
            .join("")}</select></label>`
      )
      .join("");
    const started = league.status !== "setup" ? `<p class="lede"><strong>The league has started.</strong> Changes still save and are recorded with who made them.</p>` : "";
    return `<form class="league-rules-form" data-rules="${esc(league.id)}">
        ${started}
        <p class="lede">Nothing is filled in for you - every rule is this league's own.</p>
        <fieldset><legend>Format</legend>
          ${select("format", "Format", options.formats)}
          ${num("overs", "Overs an innings", 1, 50)}
          ${num("playing_xi", "Players in a playing team", 2, 15)}
          ${num("rounds", "Times each team plays the others", 1, 4)}
        </fieldset>
        <fieldset><legend>Points</legend>
          ${num("points_win", "Win", -10, 10, 0.5)}${num("points_tie", "Tie", -10, 10, 0.5)}${num("points_no_result", "No result / abandoned", -10, 10, 0.5)}
          ${num("points_loss", "Loss", -10, 10, 0.5)}${num("points_walkover_win", "Walkover win", -10, 10, 0.5)}${num("points_walkover_loss", "Giving a walkover", -10, 10, 0.5)}
          ${breakerSelects}
          ${yesNo("nrr_all_out_full_overs", "All out counts as the full overs (net run rate)")}
        </fieldset>
        <fieldset><legend>Squads and transfers</legend>
          ${num("squad_min", "Smallest squad", 2, 40)}${num("squad_max", "Largest squad", 2, 40)}
          ${select("transfer_rule", "Transfers", options.transfer_rules, "data-transfer-rule")}
          <label data-transfer-deadline${s.transfer_rule === "before_deadline" ? "" : " hidden"}>Transfer deadline<input type="date" name="transfer_deadline" value="${v("transfer_deadline")}" ${s.transfer_rule === "before_deadline" ? "required" : ""} /></label>
        </fieldset>
        <fieldset><legend>Playoffs</legend>
          ${select("playoff_format", "Playoffs", options.playoff_formats)}
          ${num("playoff_min_matches", "League games a player needs to play a playoff", 0, 50)}
          ${yesNo("allow_eligibility_exceptions", "League admin may make exceptions (with a reason)")}
        </fieldset>
        <fieldset><legend>Award thresholds</legend>
          ${num("award_min_innings", "Innings for average / strike rate", 0, 100)}${num("award_min_balls", "Balls faced for strike rate", 0, 2000)}
          ${num("award_min_overs", "Overs bowled for economy", 0, 500)}${num("award_min_wickets", "Wickets for bowling average", 0, 200)}
        </fieldset>
        <fieldset><legend>Registration and fees</legend>
          ${yesNo("registration_open", "Clubs can ask to join")}
          <label>Entry fee per team (0 = free)<input type="number" name="entry_fee" min="0" max="100000" step="0.01" value="${v("entry_fee")}" required data-entry-fee /></label>
          <label data-fee-extra${s.entry_fee ? "" : " hidden"}>Currency (3 letters)<input type="text" name="fee_currency" maxlength="3" value="${v("fee_currency")}" placeholder="e.g. CAD" ${s.entry_fee ? "required" : ""} /></label>
          <label data-fee-extra${s.entry_fee ? "" : " hidden"}>Fee due by<input type="date" name="fee_due_date" value="${v("fee_due_date")}" ${s.entry_fee ? "required" : ""} /></label>
          <label data-fee-extra${s.entry_fee ? "" : " hidden"}>Every team must have paid before the league starts<select name="fee_required_before_start" ${s.entry_fee ? "required" : ""}><option value="">Choose...</option><option value="true"${s.fee_required_before_start === true ? " selected" : ""}>Yes</option><option value="false"${s.fee_required_before_start === false ? " selected" : ""}>No</option></select></label>
        </fieldset>
        <fieldset><legend>Dates</legend>
          ${date("registration_deadline", "Registration closes (clubs and squads)")}${date("start_date", "League starts")}${date("end_date", "League ends")}
        </fieldset>
        <label class="league-wide">League rules in words (optional)<textarea name="rules_text" rows="3" maxlength="4000" placeholder="Anything else teams must know">${v("rules_text")}</textarea></label>
        <div class="toolbar-actions"><button class="primary-button" type="submit">${league.settings ? "Save changes" : "Save league rules"}</button></div>
      </form>`;
  }

  const NUMBER_FIELDS = ["entry_fee", "overs", "playing_xi", "rounds", "squad_min", "squad_max", "playoff_min_matches", "award_min_innings", "award_min_balls", "award_min_overs", "award_min_wickets",
    "points_win", "points_tie", "points_no_result", "points_loss", "points_walkover_win", "points_walkover_loss"];
  function readRules(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const out = {};
    for (const [key, value] of Object.entries(data)) {
      if (key.startsWith("tie_breaker_")) continue;
      out[key] = NUMBER_FIELDS.includes(key) ? (value === "" ? "" : Number(value)) : value;
    }
    out.tie_breakers = Object.keys(data)
      .filter((key) => key.startsWith("tie_breaker_"))
      .sort()
      .map((key) => data[key])
      .filter(Boolean);
    return out;
  }

  // ---------------------------------------------------------------------------------------------------------
  // Admins, checklist, squads
  // ---------------------------------------------------------------------------------------------------------
  function adminsBox(league) {
    if (!league.is_superadmin) return "";
    const rows = league.admins
      .map((admin) => `<li>${esc(admin.name)} <button type="button" class="secondary-button league-x" data-remove-admin="${esc(league.id)}|${esc(admin.user_id)}" title="Remove league admin">✕</button></li>`)
      .join("");
    return section(
      league,
      "admins",
      `League admins (${league.admins.length})`,
      `<div data-msg-scope="${esc(league.id)}|admins"><p class="lede">League admins run this league only (rules, teams, squads, fixtures, results, playoffs). They get no other rights.</p>
       <ul class="league-list">${rows || "<li>None yet - only you can run this league.</li>"}</ul>
       <form class="toolbar-actions" data-admin-search="${esc(league.id)}"><input type="search" minlength="2" placeholder="Search a person by name or email" required /><button class="secondary-button" type="submit">Search</button></form>
       <div data-admin-results="${esc(league.id)}"></div></div>`,
      !league.admins.length
    );
  }

  function checklistBox(league) {
    if (league.status !== "setup" || !(league.can_manage || league.squad_clubs.length)) return "";
    const items = league.checklist.map((item) => `<li class="${item.ok ? "ok" : "todo"}">${item.ok ? "✓" : "○"} ${esc(item.text)}</li>`).join("");
    const button = league.can_manage ? `<button class="primary-button" type="button" data-start="${esc(league.id)}"${league.ready_to_start ? "" : " disabled"}>Start league</button>` : "";
    return `<div class="detail-card league-checklist" data-msg-scope="${esc(league.id)}|checklist"><h3>Before the league starts</h3><ul>${items}</ul>${button}${msg(league, "checklist")}</div>`;
  }

  function squadsBox(league) {
    const teams = Object.keys(league.squads);
    if (!teams.length) return "";
    const s = league.settings;
    const body = teams
      .map((clubId) => {
        const players = league.squads[clubId];
        const canEdit = league.squad_clubs.includes(clubId);
        const rows = players
          .map(
            (player) =>
              `<li><span class="league-role league-role-${esc(player.role)}">${esc(ROLE_LABEL[player.role] || player.role)}</span> ${esc(player.name)}${player.player_id ? ` <small>#${esc(player.player_id)}</small>` : ""}${
                canEdit ? ` <button type="button" class="secondary-button league-x" data-remove-squad="${esc(league.id)}|${esc(clubId)}|${esc(player.member_id)}" title="Take out of squad">✕</button>` : ""
              }</li>`
          )
          .join("");
        const size = s ? ` <small>(${players.length} of ${s.squad_min}-${s.squad_max})</small>` : ` <small>(${players.length})</small>`;
        const add = canEdit && s ? `<button type="button" class="secondary-button" data-squad-candidates="${esc(league.id)}|${esc(clubId)}">Add players</button><div data-squad-box="${esc(league.id)}|${esc(clubId)}"></div>` : "";
        return `<div class="detail-card"><h4>${esc(clubName(league, clubId))}${size}</h4><ul class="league-list">${rows || "<li>No players yet.</li>"}</ul>${add}</div>`;
      })
      .join("");
    const note = !s
      ? `<p class="lede">Squads open once the league admin saves the rules.</p>`
      : league.status === "setup"
      ? `<p class="lede">Club admins and captains can fill their own team's squad until ${esc(s.registration_deadline)}. A player can be in one team only in this league.</p>`
      : league.status === "completed"
      ? `<p class="lede">The league is finished - these were the squads.</p>`
      : `<p class="lede">The league has started - only the league admin can change squads.</p>`;
    return section(league, "squads", "Squads", `<div data-msg-scope="${esc(league.id)}|squads">${note}<div class="league-grid">${body}</div></div>`, league.squad_clubs.length > 0 && league.status === "setup");
  }

  // ---------------------------------------------------------------------------------------------------------
  // Dec 29 2026: registration (clubs ask to join) and entry fees. README "League registration and fees"
  // ---------------------------------------------------------------------------------------------------------
  const REQ_LABEL = { pending: "Waiting for the league admin", approved: "Approved", rejected: "Turned down" };
  // Dec 29 2026 (Dhruvika: "give that option on the selected league to register and then league admin to approve"):
  // one "Club registration" section on every league that is being set up - for everybody. The league admin opens /
  // closes registration and approves or turns down clubs; a club admin registers his club; anyone else is told who can.
  const leagueLink = (league) => `${window.location.origin}/leagues?league=${enc(league.id)}`;
  function registrationBox(league) {
    const r = league.registration || {};
    if (league.status !== "setup") {
      if (!league.can_manage || !(r.requests || []).length) return "";
    }
    const reqs = r.requests || [];
    const waiting = reqs.filter((req) => req.status === "pending");
    const setup = league.status === "setup";
    const state = !league.settings
      ? `<p class="lede">⏳ Registration opens after the league admin saves the league rules.</p>`
      : r.open
      ? `<p class="lede league-open">✅ <b>Registration is open</b> until ${esc(r.deadline)}. A club's admin registers the club here; the league admin approves it.</p>`
      : `<p class="lede">🔒 <b>Registration is closed.</b> ${esc(r.closed_why || "")}</p>`;
    // league admin: open / close, share the link, answer the requests
    let manage = "";
    if (league.can_manage && setup && league.settings) {
      const pastDeadline = r.turned_on && !r.open;
      const toggle = r.turned_on
        ? `<button type="button" class="secondary-button" data-reg-toggle="${esc(league.id)}|off">Close registration</button>`
        : `<button type="button" class="primary-button" data-reg-toggle="${esc(league.id)}|on">Open registration</button>`;
      manage = `<div class="toolbar-actions">${toggle}
          <button type="button" class="secondary-button" data-reg-share="${esc(league.id)}">🔗 Copy link for clubs</button></div>
        ${pastDeadline ? `<p class="lede">The closing date has passed - change "Registration closes" in League rules to take more clubs.</p>` : ""}
        <p class="lede">Send the link to club admins (WhatsApp, email). They open it, pick their club and tap <b>Register club</b>. You can also put a club straight into a group below.</p>`;
    }
    const groups = league.groups.map((group) => `<option value="${esc(group.id)}">Group ${esc(group.name)}</option>`).join("");
    const rows = (league.can_manage ? reqs : reqs.filter((req) => req.mine))
      .map((req) => {
        const decide = league.can_manage && req.status === "pending" && setup
          ? `<form class="toolbar-actions" data-approve="${esc(league.id)}|${esc(req.club_id)}"><select name="group_id" required>${groups ? `<option value="">Into group...</option>${groups}` : '<option value="">Add a group first</option>'}</select><button class="secondary-button" type="submit">Approve</button></form>
             <form class="toolbar-actions" data-reject="${esc(league.id)}|${esc(req.club_id)}"><input name="reason" type="text" maxlength="300" placeholder="Why not (the club admin sees it)" required /><button class="secondary-button" type="submit">Turn down</button></form>`
          : "";
        const takeBack = req.mine && req.status === "pending" && setup ? ` <button type="button" class="secondary-button league-small" data-withdraw="${esc(league.id)}|${esc(req.club_id)}">Take back</button>` : "";
        return `<li><b>${esc(req.club_name)}</b>${req.club && req.club !== req.club_name ? ` <small>(${esc(req.club)})</small>` : ""} - ${esc(REQ_LABEL[req.status] || req.status)}${req.message ? ` <small>"${esc(req.message)}"</small>` : ""}${req.reason ? ` <small>(${esc(req.reason)})</small>` : ""}${takeBack}${decide}</li>`;
      })
      .join("");
    const list2 = league.can_manage
      ? `<h4>Clubs that registered (${waiting.length} waiting)</h4><ul class="league-list">${rows || "<li>No clubs have registered yet.</li>"}</ul>`
      : rows ? `<h4>Your club</h4><ul class="league-list">${rows}</ul>` : "";
    // club admin: register
    let mineHtml = "";
    if (setup && !league.can_manage) {
      const inLeague = (r.my_clubs || []).filter((club) => club.in_league);
      if (r.can_ask && r.can_ask.length) {
        // Dec 31 2026 (Amit: clubs can nominate multiple teams in the same league): a club that already has a team
        // here registers another one under its own name (e.g. "Heartlake B").
        const first = r.can_ask.length === 1 ? r.can_ask[0] : null;
        mineHtml = `<form class="toolbar-actions league-fields" data-join="${esc(league.id)}">
          <label>Your club<select name="club_id" required data-join-club>${r.can_ask.length > 1 ? '<option value="">Choose...</option>' : ""}${r.can_ask
            .map((club) => `<option value="${esc(club.club_id)}" data-needs-name="${club.needs_team_name ? "1" : ""}" data-teams="${esc((club.teams || []).join(", "))}" data-short="${esc(club.short_name || club.club_name)}">${esc(club.club_name)}${club.needs_team_name ? " (another team)" : ""}</option>`)
            .join("")}</select></label>
          <label>Team name <small data-team-hint>${first && first.needs_team_name ? `${esc(first.club_name)} already has ${esc(first.teams.join(", "))} here - name the new team` : "optional - leave empty to use the club's name"}</small>
            <input type="text" name="team_name" maxlength="60" placeholder="${esc(first ? `e.g. ${first.short_name || first.club_name} B` : "e.g. Heartlake B")}"${first && first.needs_team_name ? " required" : ""} /></label>
          <label>Note to the league admin (optional)<input type="text" name="message" maxlength="300" placeholder="e.g. our ground is free on Saturdays" /></label>
          <button class="primary-button" type="submit">Register team</button></form>`;
      } else if (r.open && !r.signed_in) {
        mineHtml = `<p class="lede">Sign in as your club's admin to register your club. <a href="/signin?next=${enc("/leagues?league=" + league.id)}">Sign in</a></p>`;
      } else if (r.open && !(r.my_clubs || []).length) {
        mineHtml = `<p class="lede">Only a club admin can register a club. Ask your club admin to open this page.</p>`;
      }
      if (inLeague.length) mineHtml += `<p class="lede">✓ In this league: ${inLeague.map((club) => esc((club.teams && club.teams.length ? club.teams : [club.club_name]).join(", "))).join(", ")}.</p>`;
    }
    const title = league.can_manage ? `Club registration${waiting.length ? ` (${waiting.length} waiting)` : ""}` : "Club registration";
    const startOpen = setup && (waiting.length > 0 || (r.can_ask || []).length > 0 || focusLeague === league.id || (league.can_manage && !!league.settings));
    return section(league, "join", title, `<div data-msg-scope="${esc(league.id)}|join">${state}${manage}${mineHtml}${list2}</div>`, startOpen);
  }

  // Dec 29 2026 (Dhruvika: the checklist said what was missing but not how): the league admin's numbered setup
  // steps, each with where to do it. Ticks come from the server's checklist (the same rules Start checks).
  function setupGuide(league) {
    if (league.status !== "setup") return "";
    if (!league.can_manage) return checklistBox(league);
    const done = Object.fromEntries((league.checklist || []).map((item) => [item.key, item]));
    const r = league.registration || {};
    const teams = league.groups.reduce((n, group) => n + group.standings.length, 0);
    const waiting = (r.requests || []).filter((req) => req.status === "pending").length;
    const step = (n, ok, title, how) => `<li class="${ok ? "ok" : "todo"}"><span class="league-step-no">${ok ? "✓" : n}</span><div><b>${title}</b><br /><small>${how}</small></div></li>`;
    const steps = [];
    let n = 1;
    steps.push(step(n++, !!done.rules?.ok, "Set the league rules", done.rules?.ok ? "Saved. Open <b>League rules</b> to change them." : 'Open <b>League rules</b> above, fill in every rule and tap Save.'));
    steps.push(step(n++, league.groups.length > 0, "Add a group", league.groups.length ? `${league.groups.length} group(s).` : "Type a name (or leave it blank for A, B, C...) and tap <b>Add group</b> below."));
    steps.push(step(n++, !!done.teams?.ok && !waiting, "Get at least 2 teams in", `${esc(done.teams?.text || "")}. ${r.open ? "Registration is open - share the link from <b>Club registration</b>" : "Open registration in <b>Club registration</b> so clubs can register"}, or add a club to a group yourself.${waiting ? ` <b>${waiting} club(s) waiting for your answer.</b>` : ""}`));
    if (done.squads) steps.push(step(n++, !!done.squads.ok, "Squads", `${esc(done.squads.text)}. Each club's admin or captain adds players under <b>Squads</b> (you can too).`));
    if (done.captains) steps.push(step(n++, !!done.captains.ok, "Captains", `${esc(done.captains.text)}. Pick one captain per squad.`));
    if (done.fees) steps.push(step(n++, !!done.fees.ok, "Entry fees", `${esc(done.fees.text)}. Record each payment under <b>Entry fees</b>.`));
    else if (r.fee) steps.push(step(n++, true, "Entry fees", "Record payments under <b>Entry fees</b> (not needed before Start)."));
    const ready = league.ready_to_start;
    steps.push(step(n++, false, "Start the league", ready ? "Everything is ready. After Start, tap <b>Make fixtures</b> to make the matches." : "The button works once every step above is ticked."));
    return `<div class="detail-card league-checklist league-guide" data-msg-scope="${esc(league.id)}|checklist"><h3>Set up this league - step by step</h3><ol class="league-steps">${steps.join("")}</ol>
        <button class="primary-button" type="button" data-start="${esc(league.id)}"${ready ? "" : " disabled"}>Start league</button>${msg(league, "checklist")}</div>`;
  }

  function feesBox(league) {
    const r = league.registration || {};
    if (!r.fee) return "";
    if (!(r.fees || []).length) {
      return league.can_manage && league.status === "setup"
        ? section(league, "fees", "Entry fees (no teams yet)", `<div data-msg-scope="${esc(league.id)}|fees"><p class="lede">Entry fee ${esc(r.fee)} ${esc(r.currency)} per team, due ${esc(r.fee_due_date)}. Each team shows here once it is in a group.</p></div>`)
        : "";
    }
    const fee = `${esc(r.fee)} ${esc(r.currency)}`;
    const rows = r.fees
      .map((row) => {
        const state = row.paid
          ? `<span class="league-role league-role-captain">Paid</span> ${esc(row.amount)} ${esc(r.currency)} on ${esc(row.paid_on)} · ${esc(row.method)}${row.reference ? ` · ref ${esc(row.reference)}` : ""}`
          : `<span class="league-role">Not paid yet</span> due ${esc(r.fee_due_date)}`;
        const form = league.can_manage
          ? `<form class="toolbar-actions league-fields" data-fee="${esc(league.id)}|${esc(row.club_id)}">
              <label>Amount<input type="number" name="amount" min="0" max="100000" step="0.01" value="${esc(row.amount ?? r.fee)}" /></label>
              <label>Paid on<input type="date" name="paid_on" value="${esc(row.paid_on)}" /></label>
              <label>How<input type="text" name="method" maxlength="60" value="${esc(row.method)}" placeholder="e.g. e-Transfer" /></label>
              <label>Reference<input type="text" name="reference" maxlength="80" value="${esc(row.reference)}" placeholder="optional" /></label>
              <button class="secondary-button" type="submit" name="paid" value="true">${row.paid ? "Save" : "Mark paid"}</button>
              ${row.paid ? '<button class="secondary-button" type="submit" name="paid" value="false">Mark not paid</button>' : ""}
            </form>`
          : "";
        return `<li><b>${esc(row.club_name)}</b>: ${state}${row.note ? ` <small>${esc(row.note)}</small>` : ""}${form}</li>`;
      })
      .join("");
    const paid = r.fees.filter((row) => row.paid).length;
    return section(league, "fees", league.can_manage ? `Entry fees (${paid} of ${r.fees.length} paid)` : "Your entry fee",
      `<div data-msg-scope="${esc(league.id)}|fees"><p class="lede">Entry fee ${fee} per team, due ${esc(r.fee_due_date)}${r.fee_required_before_start ? " - every team must have paid before the league starts" : ""}. Payments are made to the league (not through the app); the league admin records them here.</p><ul class="league-list">${rows}</ul></div>`,
      league.status === "setup"); // open while the league is being set up (for the club admin too)
  }

  // ---------------------------------------------------------------------------------------------------------
  // Table, matches, fixtures, playoffs, stats
  // ---------------------------------------------------------------------------------------------------------
  function standingsTable(league, group) {
    const canTeams = league.can_manage && league.status === "setup";
    const rows = group.standings
      .map(
        (row, index) => `<tr>
          <td>${index + 1}</td><td>${esc(row.club_name)}${canTeams ? ` <button type="button" class="secondary-button" data-remove-team="${esc(group.id)}|${esc(row.club_id)}" title="Remove from group">✕</button>` : ""}</td>
          <td>${row.played}</td><td>${row.won}</td><td>${row.lost}</td><td>${row.tied}</td><td>${row.no_result}</td>
          <td><strong>${pts(row.points)}</strong></td><td>${nrr(row.nrr)}</td></tr>`
      )
      .join("");
    // Dec 31 2026: a club already in the league can add another team - it needs its own name
    const inLeague = new Set(league.groups.flatMap((item) => item.standings.map((row) => String(row.club_id).split("~")[0])));
    const addTeam = canTeams
      ? `<form class="toolbar-actions" data-add-team="${esc(group.id)}">
          <select name="club_id" required><option value="">Add a club to group ${esc(group.name)}...</option>${clubs
            .map((club) => `<option value="${esc(club.id)}">${esc(club.name)}${inLeague.has(club.id) ? " (another team)" : ""}</option>`)
            .join("")}</select>
          <input type="text" name="team_name" maxlength="60" placeholder="Team name (needed for a club's 2nd team)" aria-label="Team name" />
          <button class="secondary-button" type="submit">Add team</button>
          <button class="secondary-button" type="button" data-remove-group="${esc(group.id)}">Remove group</button>
        </form>`
      : "";
    return `<div class="detail-card">
        <h3>Group ${esc(group.name)} <small class="lede">(ID ${esc(group.id)})</small></h3>
        <div class="rankings-table-wrap"><table class="custom-table">
          <thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>L</th><th>T</th><th>NR</th><th>Pts</th><th>NRR</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="9">No teams in this group yet.</td></tr>`}</tbody>
        </table></div>${addTeam}</div>`;
  }

  function resultForm(league, match) {
    const winners = match.club_ids.map((clubId, index) => (clubId ? `<option value="${esc(clubId)}">${esc(match.teams[index])}</option>` : "")).join("");
    return `<form class="toolbar-actions league-result-form" data-result="${esc(league.id)}|${esc(match.ref)}" hidden>
        <select name="kind" required><option value="">Record...</option><option value="walkover">Walkover</option><option value="abandoned">Abandoned (no result)</option>${
          match.override ? `<option value="clear">Use the scorecard's result again</option>` : ""
        }</select>
        <select name="winner"><option value="">Walkover goes to...</option>${winners}</select>
        <input name="reason" type="text" maxlength="300" placeholder="Reason (kept in the league's history)" />
        <button class="secondary-button" type="submit">Save</button>
      </form>`;
  }

  function matchesList(league) {
    const groupName = Object.fromEntries(league.groups.map((group) => [group.id, group.name]));
    const stageLabel = Object.fromEntries(league.playoffs.map((slot) => [slot.stage, slot.label]));
    const items = league.matches
      .map((match) => {
        const scores = match.teams.map((team) => `${esc(team)}${match.scores[team] ? ` ${esc(match.scores[team])}` : ""}`).join(" v ");
        const open = league.status !== "completed"; // Dec 28 2026: a finished league's matches and results don't change
        const remove = league.can_manage && open ? ` <button type="button" class="secondary-button" data-remove-match="${esc(league.id)}|${esc(match.ref)}" title="Take out of league">✕</button>` : "";
        const stage = match.stage && match.stage !== "league" ? ` <span class="league-role">${esc(stageLabel[match.stage] || match.stage)}</span>` : "";
        const reason = match.override?.reason ? ` <small>(${esc(match.override.reason)})</small>` : "";
        const result = league.can_manage && league.status !== "setup" && open ? ` <button type="button" class="secondary-button league-small" data-result-toggle="${esc(match.ref)}">Walkover / abandoned</button>${resultForm(league, match)}` : "";
        return `<li data-match="${esc(match.ref)}"><a href="${esc(match.url)}">${esc(match.date || "No date")} · ${scores}</a> - <strong>${esc(match.result)}</strong>${reason}${stage}${
          match.group_id ? ` <small>(Group ${esc(groupName[match.group_id] || "")})</small>` : ""
        }${remove}${result}</li>`;
      })
      .join("");
    return `<div data-msg-scope="${esc(league.id)}|matches"><h3>Matches</h3>${
      items ? `<ul class="league-matches">${items}</ul>` : `<p class="lede">No matches yet.${league.can_manage && league.status === "active" ? " Make the fixtures above, or pick this league when adding a fixture or uploading a scorecard." : ""}</p>`
    }${msg(league, "matches")}</div>`;
  }

  function fixturesBox(league) {
    if (!league.can_manage || league.status !== "active") return "";
    const s = league.settings || {};
    return section(
      league,
      "fixtures",
      "Make the league fixtures",
      `<div data-msg-scope="${esc(league.id)}|fixtures"><p class="lede">Every team in a group plays the others ${esc(s.rounds)} time(s), ${esc(s.overs)} overs. Games already in the league are not made again. Each fixture belongs to its home team and can be edited like any other.</p>
       <form class="toolbar-actions league-fields" data-generate="${esc(league.id)}">
         <label>First round<input type="date" name="first_date" value="${esc(s.start_date || "")}" required /></label>
         <label>Days between rounds<input type="number" name="days_between" min="1" max="60" required /></label>
         <label>Start time<input type="text" name="scheduled_time" maxlength="20" placeholder="e.g. 10:00 AM" /></label>
         <label>Venue<input type="text" name="venue" maxlength="80" placeholder="Ground" /></label>
         <label class="league-check"><input type="checkbox" name="notify" /> Tell the teams on WhatsApp</label>
         <button class="primary-button" type="submit">Make fixtures</button>
       </form></div>`,
      !league.matches.length
    );
  }

  function playoffsBox(league) {
    const s = league.settings;
    if (!s) return "";
    let body = "";
    if (league.status === "active" && league.can_manage) {
      body =
        s.playoff_format === "none"
          ? `<p class="lede">This league has no playoffs. When every game has a result, finish the league: the top team is champion.</p><button class="primary-button" type="button" data-finish="${esc(league.id)}">Finish league</button>`
          : `<p class="lede">When every league game has a confirmed result, start the playoffs - the teams come from the final table.</p><button class="primary-button" type="button" data-playoffs="${esc(league.id)}">Start playoffs</button>`;
    }
    if (league.playoffs.length) {
      body += `<ol class="league-bracket">${league.playoffs
        .map((slot) => {
          const known = !slot.teams.includes(null);
          const make =
            league.can_manage && !slot.match_ref && known && league.status === "playoffs"
              ? `<form class="toolbar-actions" data-playoff-match="${esc(league.id)}|${esc(slot.stage)}">
                  <input type="date" name="date" required aria-label="Date" /><input type="text" name="scheduled_time" maxlength="20" placeholder="Time" /><input type="text" name="venue" maxlength="80" placeholder="Venue" />
                  <button class="secondary-button" type="submit">Make this match</button></form>`
              : "";
          const eligibility =
            known && league.can_see_eligibility && league.status === "playoffs"
              ? ` <button type="button" class="secondary-button league-small" data-eligibility="${esc(league.id)}|${esc(slot.stage)}">Who can play</button><div data-eligibility-box="${esc(league.id)}|${esc(slot.stage)}"></div>`
              : "";
          return `<li><strong>${esc(slot.label)}</strong>: ${esc(slot.team_names.join(" v "))}${slot.date ? ` · ${esc(slot.date)}` : ""}${
            slot.url ? ` · <a href="${esc(slot.url)}">${esc(slot.result || "Match")}</a>` : ""
          }${slot.winner_name ? ` - <strong>${esc(slot.winner_name)} won</strong>` : ""}${make}${eligibility}</li>`;
        })
        .join("")}</ol>`;
    }
    if (!body) return "";
    return section(league, "playoffs", "Playoffs", `<div data-msg-scope="${esc(league.id)}|playoffs">${body}</div>`, league.status === "playoffs" || league.status === "active");
  }

  function statsBox(league) {
    if (!league.settings) return "";
    const boards = league.leaderboards
      .filter((board) => board.rows.length)
      .map(
        (board) => {
          const shown = board.rows.slice(0, 5);
          const more = board.rows.length - shown.length;
          const last = shown[shown.length - 1];
          return `<div class="detail-card"><h4>${esc(board.title)}</h4>${board.rule ? `<p class="lede"><small>${esc(board.rule)}</small></p>` : ""}<ol class="league-list">${shown
            .map((row) => `<li><span class="league-rank">${row.rank}</span> ${esc(row.name)}${row.team ? ` <small>${esc(row.team)}</small>` : ""} <strong>${esc(row.value)}</strong></li>`)
            .join("")}</ol>${more > 0 ? `<p class="lede"><small>+${more} more on ${esc(last.value)}: ${board.rows.slice(5).map((row) => esc(row.name)).join(", ")}</small></p>` : ""}</div>`;
        }
      )
      .join("");
    const squadPlayers = Object.entries(league.squads).flatMap(([clubId, players]) => players.map((player) => ({ ...player, club: clubName(league, clubId) })));
    const pos =
      league.can_manage && squadPlayers.length
        ? `<form class="toolbar-actions" data-pos="${esc(league.id)}"><select name="member_id" required><option value="">Player of the Series...</option>${squadPlayers
            .map((player) => `<option value="${esc(player.member_id)}">${esc(player.name)} (${esc(player.club)})</option>`)
            .join("")}</select><input name="note" type="text" maxlength="200" placeholder="Why (optional)" /><button class="secondary-button" type="submit">Save</button></form>`
        : "";
    return section(
      league,
      "stats",
      "Player stats and awards",
      `<div data-msg-scope="${esc(league.id)}|stats">${boards ? `<div class="league-grid">${boards}</div>` : `<p class="lede">Stats appear when league scorecards are in.</p>`}${pos}</div>`
    );
  }

  function leagueCard(league) {
    const canSetup = league.can_manage && league.status === "setup";
    const admin = league.can_manage
      ? `<div class="toolbar-actions">
          ${canSetup ? `<form class="toolbar-actions" data-add-group="${esc(league.id)}">
            <input type="text" maxlength="20" placeholder="Group name (blank = next letter)" />
            <button class="secondary-button" type="submit">Add group</button>
          </form>` : ""}
          ${league.status !== "completed" ? `<button class="secondary-button" type="button" data-candidates="${esc(league.id)}">Add a played match</button>` : ""}
          ${league.is_superadmin ? `<button class="secondary-button" type="button" data-delete-league="${esc(league.id)}">Delete league</button>` : ""}
        </div>
        <div data-candidate-box="${esc(league.id)}"></div>`
      : "";
    const champion = league.champion
      ? `<div class="league-champion">🏆 Champion: <strong>${esc(league.champion.name)}</strong>${league.runner_up ? ` · Runner-up: ${esc(league.runner_up.name)}` : ""}</div>`
      : "";
    const pos = league.player_of_series
      ? `<p class="league-pos">⭐ Player of the Series: <strong>${esc(league.player_of_series.name)}</strong>${league.player_of_series.note ? ` - ${esc(league.player_of_series.note)}` : ""}</p>`
      : "";
    const rules = league.can_manage
      ? section(league, "rules", league.settings ? "League rules" : "League rules - set these first", `<div data-msg-scope="${esc(league.id)}|rules">${league.settings ? rulesSummary(league) : ""}${rulesForm(league)}</div>`, !league.settings)
      : section(league, "rules", "League rules", rulesSummary(league));
    return `<article class="detail-card league-card" data-league="${esc(league.id)}">
        <h2>${esc(league.name)}${league.season ? ` <small>${esc(league.season)}</small>` : ""} <span class="league-status league-status-${esc(league.status)}">${esc(league.status_label)}</span></h2>
        <p class="lede">League ID ${esc(league.id)} · ${league.groups.length} group(s)${league.can_manage && !league.is_superadmin ? " · you are a league admin" : ""}</p>
        ${champion}${pos}
        ${adminsBox(league)}
        ${rules}
        ${setupGuide(league)}
        ${admin}${msg(league, "card")}
        ${registrationBox(league)}
        ${feesBox(league)}
        ${league.groups.map((group) => standingsTable(league, group)).join("") || `<p class="lede">No groups yet.</p>`}
        ${squadsBox(league)}
        ${fixturesBox(league)}
        ${playoffsBox(league)}
        ${matchesList(league)}
        ${statsBox(league)}
      </article>`;
  }

  async function load() {
    try {
      const data = await api("/api/leagues");
      isSuperadmin = isSuperadmin || !!data.is_superadmin;
      data.leagues.forEach((league) => (league.signed_in = !!data.signed_in));
      lastLeagues = data.leagues;
      list.innerHTML = data.leagues.length ? data.leagues.map(leagueCard).join("") : `<p class="lede">No leagues yet.${isSuperadmin ? " Create one above." : ""}</p>`;
      if (focusLeague && !focusDone) {
        focusDone = true;
        const card = list.querySelector(`[data-league="${CSS.escape(focusLeague)}"]`);
        if (card) {
          card.classList.add("league-focus");
          // below the sticky top bar, so the league's name shows
          const offset = Array.from(document.querySelectorAll("header, nav, .shared-topbar-host")).reduce((n, el) => {
            const cs = getComputedStyle(el);
            if (cs.position !== "sticky" && cs.position !== "fixed") return n;
            const top = parseFloat(cs.top);
            if (!Number.isFinite(top) || top > 40 || el.offsetHeight > 200) return n;
            return Math.max(n, top + el.offsetHeight);
          }, 0);
          window.scrollTo({ top: Math.max(0, card.getBoundingClientRect().top + window.scrollY - offset - 12) });
        } else {
          say("That league wasn't found. It may have been deleted.", true, "");
        }
      }
    } catch (error) {
      list.innerHTML = `<p class="lede">${esc(error.message)}</p>`;
    }
  }

  // run an action, redraw, then show its message on the same league section (found again after the redraw)
  async function act(promise, key) {
    say("Working...", false, key);
    try {
      const data = await promise;
      await load();
      say(data.message || "Done.", false, key);
    } catch (error) {
      say(error.message, true, key);
    }
  }

  list.addEventListener(
    "toggle",
    (event) => {
      const id = event.target.dataset?.section;
      if (!id) return;
      open.delete(event.target.open ? `!${id}` : id);
      open.add(event.target.open ? id : `!${id}`);
    },
    true
  );

  list.addEventListener("input", (event) => {
    if (event.target.matches("[data-entry-fee]")) list.dispatchEvent(new CustomEvent("cc-fee", { detail: event.target }));
  });
  list.addEventListener("cc-fee", (event) => {
    const input = event.detail;
    const withFee = Number(input.value || 0) > 0;
    input.form.querySelectorAll("[data-fee-extra]").forEach((label) => {
      label.hidden = !withFee;
      label.querySelector("input, select").required = withFee;
    });
  });
  list.addEventListener("change", (event) => {
    if (event.target.matches("[data-entry-fee]")) {
      const withFee = Number(event.target.value || 0) > 0;
      event.target.form.querySelectorAll("[data-fee-extra]").forEach((label) => {
        label.hidden = !withFee;
        label.querySelector("input, select").required = withFee;
      });
    }
    if (event.target.matches("[data-join-club]")) {
      const option = event.target.selectedOptions[0];
      const input = event.target.form.querySelector('[name="team_name"]');
      const hint = event.target.form.querySelector("[data-team-hint]");
      const needs = option && option.dataset.needsName === "1";
      input.required = needs;
      input.placeholder = `e.g. ${(option && option.dataset.short) || "Heartlake"} B`;
      hint.textContent = needs ? `${option.textContent.replace(" (another team)", "")} already has ${option.dataset.teams} here - name the new team` : "optional - leave empty to use the club's name";
    }
    if (event.target.matches("[data-transfer-rule]")) {
      const label = event.target.form.querySelector("[data-transfer-deadline]");
      label.hidden = event.target.value !== "before_deadline";
      label.querySelector("input").required = !label.hidden;
    }
  });

  list.addEventListener("submit", async (event) => {
    const form = event.target;
    event.preventDefault();
    const key = msgKeyFor(form);
    const d = form.dataset;
    const field = (name) => form.querySelector(`[name="${name}"]`)?.value ?? "";
    if (d.addTeam) {
      const clubId = form.querySelector("select").value;
      if (clubId) act(api(`/api/leagues/groups/${enc(d.addTeam)}/teams`, "POST", { club_id: clubId, team_name: field("team_name") }), key);
    } else if (d.addGroup) {
      act(api(`/api/leagues/${enc(d.addGroup)}/groups`, "POST", { name: form.querySelector("input").value }), key);
    } else if (d.addMatch) {
      const ref = form.querySelector("select").value;
      if (ref) act(api(`/api/leagues/${enc(d.addMatch)}/matches`, "POST", { match_ref: ref }), key);
    } else if (d.rules) {
      act(api(`/api/leagues/${enc(d.rules)}/settings`, "POST", { settings: readRules(form) }), key);
    } else if (d.adminSearch) {
      const target = list.querySelector(`[data-admin-results="${CSS.escape(d.adminSearch)}"]`);
      try {
        const data = await api(`/api/leagues/${enc(d.adminSearch)}/admin-search?q=${enc(form.querySelector("input").value)}`);
        target.innerHTML = data.users.length
          ? `<ul class="league-list">${data.users
              .map((user) => `<li>${esc(user.name)} <small>${esc(user.hint)}</small> <button type="button" class="secondary-button league-small" data-add-admin="${esc(d.adminSearch)}|${esc(user.user_id)}">Make league admin</button></li>`)
              .join("")}</ul>`
          : `<p class="lede">Nobody found.</p>`;
      } catch (error) {
        say(error.message, true, key);
      }
    } else if (d.squadAdd) {
      const [leagueId, clubId] = d.squadAdd.split("|");
      const move = form.querySelector(`[name="member_id"] option:checked`)?.dataset.other;
      if (move && !window.confirm(`This player is in ${move}'s squad. Move him to this team? (recorded as a transfer)`)) return;
      act(api(`/api/leagues/${enc(leagueId)}/squads/${enc(clubId)}`, "POST", { member_id: field("member_id"), role: field("role"), move: !!move }), key);
    } else if (d.generate) {
      act(
        api(`/api/leagues/${enc(d.generate)}/fixtures/generate`, "POST", {
          first_date: field("first_date"),
          days_between: Number(field("days_between") || 0),
          scheduled_time: field("scheduled_time"),
          venue: field("venue"),
          notify: form.querySelector('[name="notify"]').checked,
        }),
        key
      );
    } else if (d.result) {
      const [leagueId, ref] = d.result.split("|");
      act(api(`/api/leagues/${enc(leagueId)}/results`, "POST", { match_ref: ref, kind: field("kind"), winner_club_id: field("winner"), reason: field("reason") }), key);
    } else if (d.playoffMatch) {
      const [leagueId, stage] = d.playoffMatch.split("|");
      act(api(`/api/leagues/${enc(leagueId)}/playoffs/${enc(stage)}/match`, "POST", { date: field("date"), scheduled_time: field("scheduled_time"), venue: field("venue") }), key);
    } else if (d.exception) {
      const [leagueId, memberId] = d.exception.split("|");
      act(api(`/api/leagues/${enc(leagueId)}/eligibility/exception`, "POST", { member_id: memberId, reason: field("reason") }), key);
    } else if (d.join) {
      act(api(`/api/leagues/${enc(d.join)}/join-requests`, "POST", { club_id: field("club_id"), team_name: field("team_name"), message: field("message") }), key);
    } else if (d.approve) {
      const [leagueId, clubId] = d.approve.split("|");
      act(api(`/api/leagues/${enc(leagueId)}/join-requests/${enc(clubId)}/approve`, "POST", { group_id: field("group_id") }), key);
    } else if (d.reject) {
      const [leagueId, clubId] = d.reject.split("|");
      act(api(`/api/leagues/${enc(leagueId)}/join-requests/${enc(clubId)}/reject`, "POST", { reason: field("reason") }), key);
    } else if (d.fee) {
      const [leagueId, clubId] = d.fee.split("|");
      const paid = (event.submitter?.value || "true") === "true";
      act(api(`/api/leagues/${enc(leagueId)}/fees/${enc(clubId)}`, "POST", { paid, amount: field("amount") === "" ? null : Number(field("amount")), paid_on: field("paid_on"), method: field("method"), reference: field("reference") }), key);
    } else if (d.pos) {
      act(api(`/api/leagues/${enc(d.pos)}/player-of-series`, "POST", { member_id: field("member_id"), note: field("note") }), key);
    }
  });

  list.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button || button.type === "submit") return;
    const d = button.dataset;
    const key = msgKeyFor(button);
    if (d.removeTeam) {
      const [groupId, clubId] = d.removeTeam.split("|");
      act(api(`/api/leagues/groups/${enc(groupId)}/teams/${enc(clubId)}`, "DELETE"), key);
    } else if (d.removeGroup) {
      if (window.confirm("Remove this group? Its clubs come out of the group; matches stay.")) act(api(`/api/leagues/groups/${enc(d.removeGroup)}`, "DELETE"), key);
    } else if (d.removeMatch) {
      const [leagueId, ref] = d.removeMatch.split("|");
      act(api(`/api/leagues/${enc(leagueId)}/matches/${enc(ref)}`, "DELETE"), key);
    } else if (d.deleteLeague) {
      if (window.confirm("Delete this league? Matches and scorecards are not deleted.")) act(api(`/api/leagues/${enc(d.deleteLeague)}`, "DELETE"), "");
    } else if (d.addAdmin) {
      const [leagueId, userId] = d.addAdmin.split("|");
      act(api(`/api/leagues/${enc(leagueId)}/admins`, "POST", { user_id: Number(userId) }), key);
    } else if (d.removeAdmin) {
      const [leagueId, userId] = d.removeAdmin.split("|");
      act(api(`/api/leagues/${enc(leagueId)}/admins/${enc(userId)}`, "DELETE"), key);
    } else if (d.start) {
      if (window.confirm("Start the league? Groups and teams can't change after this, and only the league admin can change squads.")) act(api(`/api/leagues/${enc(d.start)}/start`, "POST"), `${d.start}|card`);
    } else if (d.regToggle) {
      const [leagueId, how] = d.regToggle.split("|");
      const league = lastLeagues.find((item) => item.id === leagueId);
      if (!league || !league.settings) return;
      act(api(`/api/leagues/${enc(leagueId)}/settings`, "POST", { settings: { ...league.settings, registration_open: how === "on" } }).then((data) => ({
        message: how === "on" ? `Registration is open until ${league.settings.registration_deadline}. Copy the link and send it to the clubs.` : "Registration closed. Clubs can't register now.",
        ...(data.ok === false ? data : {}),
      })), key);
    } else if (d.regShare) {
      const league = lastLeagues.find((item) => item.id === d.regShare);
      const url = league ? leagueLink(league) : window.location.href;
      try {
        if (navigator.share && window.matchMedia("(max-width: 720px)").matches) await navigator.share({ title: league ? `${league.name} - register your club` : "League", url });
        else {
          await navigator.clipboard.writeText(url);
          say(`Link copied: ${url}`, false, key);
        }
      } catch (error) {
        if (error && error.name !== "AbortError") window.prompt("Copy this link and send it to the clubs:", url);
      }
    } else if (d.withdraw) {
      const [leagueId, clubId] = d.withdraw.split("|");
      if (window.confirm("Take your club's request back?")) act(api(`/api/leagues/${enc(leagueId)}/join-requests/${enc(clubId)}`, "DELETE"), key);
    } else if (d.removeSquad) {
      const [leagueId, clubId, memberId] = d.removeSquad.split("|");
      act(api(`/api/leagues/${enc(leagueId)}/squads/${enc(clubId)}/${enc(memberId)}`, "DELETE"), key);
    } else if (d.squadCandidates) {
      const [leagueId, clubId] = d.squadCandidates.split("|");
      const target = list.querySelector(`[data-squad-box="${CSS.escape(d.squadCandidates)}"]`);
      target.innerHTML = `<p class="lede">Loading the club's players...</p>`;
      try {
        const data = await api(`/api/leagues/${enc(leagueId)}/squads/${enc(clubId)}/candidates`);
        const players = data.players.filter((player) => !player.in_squad);
        target.innerHTML = players.length
          ? `<form class="toolbar-actions" data-squad-add="${esc(d.squadCandidates)}"><select name="member_id" required><option value="">Pick a player...</option>${players
              .map((player) => `<option value="${esc(player.member_id)}"${player.other_team ? ` data-other="${esc(player.other_team)}"` : ""}>${esc(player.name)}${player.player_id ? ` #${esc(player.player_id)}` : ""}${player.other_team ? ` (in ${esc(player.other_team)})` : ""}</option>`)
              .join("")}</select><select name="role" required><option value="player">Player</option><option value="captain">Captain</option><option value="vice_captain">Vice-captain</option></select><button class="secondary-button" type="submit">Add to squad</button></form>`
          : `<p class="lede">Every player of this club is in the squad already.</p>`;
      } catch (error) {
        target.innerHTML = `<p class="lede">${esc(error.message)}</p>`;
      }
    } else if (d.resultToggle) {
      const form = button.parentElement.querySelector(".league-result-form");
      form.hidden = !form.hidden;
    } else if (d.playoffs) {
      if (window.confirm("Start the playoffs from the final table?")) act(api(`/api/leagues/${enc(d.playoffs)}/playoffs/start`, "POST"), key);
    } else if (d.finish) {
      if (window.confirm("Finish the league? The top of the table becomes champion.")) act(api(`/api/leagues/${enc(d.finish)}/finish`, "POST"), key);
    } else if (d.eligibility) {
      const [leagueId, stage] = d.eligibility.split("|");
      const target = list.querySelector(`[data-eligibility-box="${CSS.escape(d.eligibility)}"]`);
      target.innerHTML = `<p class="lede">Checking...</p>`;
      try {
        const data = await api(`/api/leagues/${enc(leagueId)}/eligibility?stage=${enc(stage)}`);
        const canManage = !!list.querySelector(`[data-league="${CSS.escape(leagueId)}"] [data-rules]`);
        target.innerHTML = `<p class="lede">A player needs ${esc(data.needed)} league game(s) on the scorecards.</p>${data.teams
          .map(
            (team) => `<div class="detail-card"><h4>${esc(team.name)}</h4><ul class="league-list">${
              team.players
                .map(
                  (player) =>
                    `<li class="${player.eligible ? "ok" : "todo"}">${player.eligible ? "✓" : "✕"} ${esc(player.name)} <small>${esc(player.league_games)} game(s)${player.exception ? ` · exception: ${esc(player.exception)}` : ""}</small>${
                      !player.eligible && canManage && data.exceptions_allowed
                        ? `<form class="toolbar-actions" data-exception="${esc(leagueId)}|${esc(player.member_id)}"><input name="reason" type="text" maxlength="300" placeholder="Reason for the exception" required /><button class="secondary-button" type="submit">Let him play</button></form>`
                        : ""
                    }</li>`
                )
                .join("") || "<li>No squad.</li>"
            }</ul></div>`
          )
          .join("")}`;
      } catch (error) {
        target.innerHTML = `<p class="lede">${esc(error.message)}</p>`;
      }
    } else if (d.candidates) {
      const target = list.querySelector(`[data-candidate-box="${CSS.escape(d.candidates)}"]`);
      target.innerHTML = `<p class="lede">Finding played matches between this league's teams...</p>`;
      try {
        const data = await api(`/api/leagues/${enc(d.candidates)}/candidates`);
        target.innerHTML = data.matches.length
          ? `<form class="toolbar-actions" data-add-match="${esc(d.candidates)}"><select required><option value="">Pick a match...</option>${data.matches
              .map((match) => `<option value="${esc(match.ref)}">${esc(match.label)}</option>`)
              .join("")}</select><button class="secondary-button" type="submit">Add to league</button></form>`
          : `<p class="lede">No played matches between this league's teams that aren't in a league already. Put clubs in the groups first.</p>`;
      } catch (error) {
        target.innerHTML = `<p class="lede">${esc(error.message)}</p>`;
      }
    }
  });

  document.getElementById("leagueCreateForm").addEventListener("submit", (event) => {
    event.preventDefault();
    act(
      api("/api/leagues", "POST", {
        name: document.getElementById("leagueName").value,
        season: document.getElementById("leagueSeason").value,
      }).then((data) => {
        event.target.reset();
        return { message: `${data.message || "League created."} Next: name its league admins and set its rules below.` };
      }),
      ""
    );
  });

  (async function start() {
    if (token()) {
      const me = await fetch("/api/auth/me", { headers: { "X-Auth-Token": token() } })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      const roles = me?.user?.roles || [];
      isSuperadmin = me?.user?.effective_role === "superadmin" || roles.includes("superadmin");
    }
    if (isSuperadmin) adminBox.hidden = false;
    [clubs, options] = await Promise.all([
      fetch("/api/public/clubs").then((r) => r.json()).then((d) => d.clubs || []).catch(() => []),
      fetch("/api/leagues-options").then((r) => r.json()).catch(() => options),
    ]);
    await load();
  })();
})();
