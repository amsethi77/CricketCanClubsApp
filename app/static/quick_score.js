/*
 * Quick Score (/score): phone-first ball-by-ball scoring.
 *
 *  1. Pick today's fixture (or "Start a match now").
 *  2. Pick batting side, openers and bowler.
 *  3. Tap big buttons (0 1 2 3 4 6 / Wd Nb Bye LB / W), speak ("four", "wide", "bowled")
 *     or type shorthand ("1 4 0 wd 6 w"). Strike rotates and overs change automatically.
 *
 * Uses the existing scorebook APIs:
 *   POST   /api/matches/{id}/scorebook/setup
 *   POST   /api/matches/{id}/scorebook/ball
 *   DELETE /api/matches/{id}/scorebook/ball   (undo)
 * plus GET /api/quick-score/fixtures, GET /api/quick-score/{id}, POST /api/quick-score/start.
 * Every ball also triggers live alerts (bell icon) on the server.
 *
 * Pro (or a Free user's one free AI match): AI Live Scorer (🤖 button). Say or type what happened ("wide, then two runs",
 * "caught by Sam"); POST /api/matches/{id}/ai-scorer turns it into ball events and each
 * event is saved through the same scorebook/ball API, so the scoring engine does the maths.
 * Documented in README.md -> "Quick Score" and "Subscriptions and plans".
 *
 * Oct 2026: both line-ups (2-11 players each) must be set before scoring starts, and people who
 * aren't signed in can score a guest match (body data-mode="guest", /api/guest/... APIs, match code
 * sent as X-Guest-Code). README: "Line-ups and guest matches".
 *
 * Oct 29 2026 (README "Easier live scoring"): names are picked by tapping player buttons (no typing), the next
 * bowler / extras / wicket pop-ups save on one tap (wicket: How out -> fielder if needed -> next batter), any ball in
 * "This over" can be tapped to fix it (POST .../ball with the ball's id), line-ups have Select all / quick opponent
 * names, and FOUR / SIX / WICKET / FIFTY / HUNDRED get a celebration + phone buzz (celebrate.js).
 */
(() => {
  const app = document.getElementById("qsApp");
  const modal = document.getElementById("qsModal");
  const modalTitle = document.getElementById("qsModalTitle");
  const modalBody = document.getElementById("qsModalBody");
  const params = new URLSearchParams(location.search);
  const matchId = params.get("match") || "";
  const editMode = params.get("edit") === "1";
  const editQuery = editMode ? "?edit_mode=true" : "";
  const guest = document.body.dataset.mode === "guest";
  const guestKey = (id) => `qsGuestCode:${id}`;
  if (guest && matchId && params.get("code")) {
    try {
      localStorage.setItem(guestKey(matchId), params.get("code").trim().toUpperCase());
    } catch (e) {
      /* ignore */
    }
  }
  const guestCode = () => {
    try {
      return localStorage.getItem(guestKey(matchId)) || "";
    } catch (e) {
      return "";
    }
  };
  // API addresses: signed-in club matches vs guest matches
  const enc = encodeURIComponent;
  const URLS = guest
    ? { state: () => `/api/guest/matches/${enc(matchId)}`, setup: () => `/api/guest/matches/${enc(matchId)}/setup`, ball: () => `/api/guest/matches/${enc(matchId)}/ball` }
    : {
        state: () => `/api/quick-score/${enc(matchId)}`,
        setup: () => `/api/matches/${enc(matchId)}/scorebook/setup${editQuery}`,
        ball: () => `/api/matches/${enc(matchId)}/scorebook/ball${editQuery}`,
      };
  const TOKEN_KEY = "cricketClubAppAuthToken";

  let data = null; // /api/quick-score/{id}
  let busy = false;
  const held = []; // Dec 6 2026: balls tapped while an undo / fix was saving, added right after it

  function releaseHeld() {
    const balls = held.splice(0);
    for (const ball of balls) {
      if (record(ball) === false) {
        toast("A held ball couldn't be added - check the batters and bowler, then tap it again.", "error");
        break;
      }
    }
  }
  let recognition = null;
  let plan = null; // /api/subscription/me -> subscription
  let aiMode = false;
  let aiRecognition = null;
  let aiLast = null; // last AI Scorer result
  let lastResult = null; // match result at the last load ("TBD" while playing)
  let secondChosen = false; // "Start 2nd innings" tapped at the innings break
  let selectedEditInningsNumber = 0;
  // Dec 29 2026 (README "Animated ground"): optional spot the next ball went to, tapped on the small field.
  let pendingShot = null;
  let shotOpen = (() => {
    try {
      return localStorage.getItem("qsShotOpen") === "on";
    } catch (e) {
      return false;
    }
  })();

  const esc = (v) =>
    String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");

  function token() {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch (e) {
      return "";
    }
  }

  // Dec 6 2026 (Amit: "Start scoring hung 3 times"): a request gets 30 s; then it counts as "no connection" (balls stay
  // in the queue and are sent again with the same client_id, so a ball that did save isn't added twice)
  async function api(method, url, body, timeoutMs = 30000) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    let response;
    try {
      response = await fetch(url, {
      signal: controller ? controller.signal : undefined,
      method,
      headers: guest
        ? { "Content-Type": "application/json", Accept: "application/json", "X-Guest-Code": guestCode() }
        : { "Content-Type": "application/json", Accept: "application/json", "X-Auth-Token": token(), "X-Lite-Response": "1" },
      body: body ? JSON.stringify(body) : undefined,
    });
    } finally {
      if (timer) clearTimeout(timer);
    }
    let payload = null;
    try {
      payload = await response.json();
    } catch (e) {
      payload = null;
    }
    if (!response.ok) {
      const error = new Error((payload && payload.detail) || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  function toast(text, tone = "info") {
    let el = document.querySelector(".qs-toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "qs-toast";
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.dataset.tone = tone;
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(() => (el.hidden = true), tone === "error" ? 6000 : 2200);
  }

  function deleteMatchControl() {
    if (guest) return "";
    if (data?.can_delete_incomplete) return `<button type="button" class="qs-btn danger wide" data-act="delete-match">Delete incomplete match</button>`;
    // Nov 2 2026 (Amit): a finished but wrong scorecard can be deleted by the same people
    if (data?.can_delete_completed) return `<button type="button" class="qs-btn danger wide" data-act="delete-match">Delete this wrong scorecard</button>`;
    return "";
  }

  async function deleteCurrentMatch() {
    const match = data?.match;
    if (!match || !(data.can_delete_incomplete || data.can_delete_completed)) return;
    const finished = !data.can_delete_incomplete && data.can_delete_completed;
    const queued = queue.length;
    const warning = queued
      ? ` This also discards ${queued} unsaved queued ball${queued === 1 ? "" : "s"}.`
      : "";
    const ask = finished
      ? `This match against ${match.opponent || "this opponent"} is FINISHED. Delete it and its whole scorecard for everyone? This can't be undone.`
      : `Delete the incomplete match against ${match.opponent || "this opponent"}? Its saved scorebook will be removed.${warning}`;
    if (!window.confirm(ask)) return;
    try {
      await api("DELETE", `/api/admin/clubs/${enc(match.club_id)}/fixtures/${enc(match.id)}${finished ? "?finished=1" : ""}`);
      queue.length = 0;
      storeQueue();
      try {
        localStorage.removeItem(stateKey(1));
        localStorage.removeItem(stateKey(2));
      } catch (e) {
        /* Storage cleanup is best effort after the server has deleted the match. */
      }
      app.innerHTML = `<section class="qs-card qs-done" role="status" aria-live="polite">
        <p class="qs-kicker">Match removed</p>
        <h1>${finished ? "Match deleted" : "Incomplete match deleted"}</h1>
        <p class="qs-muted">The match and its scorebook have been removed.</p>
        <a class="qs-btn primary wide" href="/score">Start a new match</a>
        <a class="qs-btn ghost wide" href="/fixtures">View fixtures</a>
      </section>`;
    } catch (error) {
      toast(error.message || "The match could not be deleted.", "error");
    }
  }

  // ---------- local memory of who is on strike / bowling (per match + innings) ----------
  const stateKey = (inn) => `qs:${matchId}:${inn}`;
  function loadLocal(inn) {
    try {
      return JSON.parse(localStorage.getItem(stateKey(inn)) || "null") || {};
    } catch (e) {
      return {};
    }
  }
  function saveLocal(inn, value) {
    try {
      localStorage.setItem(stateKey(inn), JSON.stringify(value));
    } catch (e) {
      /* ignore */
    }
  }

  // ---------- helpers on the match payload ----------
  function innings() {
    return (data?.match?.scorebook?.innings || []).slice().sort((a, b) => a.inning_number - b.inning_number);
  }
  function currentInnings() {
    const list = innings();
    if (editMode && selectedEditInningsNumber) {
      const selected = list.find((inn) => Number(inn.inning_number) === selectedEditInningsNumber);
      if (selected) return selected;
    }
    const live = list.find((inn) => inn.status === "Live");
    if (live) return live;
    const first = list[0];
    const second = list[1];
    if (first && first.status !== "Completed") return first;
    if (second && second.status !== "Completed") return second;
    return second || first;
  }
  function legalBalls(inn) {
    return (inn.balls || []).filter((b) => !["wide", "no_ball", "retired_out"].includes(b.extras_type)).length;
  }
  function overString(balls) {
    return `${Math.floor(balls / 6)}.${balls % 6}`;
  }

  // ---------- recent balls row + "More" (README "Easier live scoring") ----------
  const RECENT_BALLS = 12;
  // Which over (0, 1, 2 ...) each ball belongs to; wides / no balls stay in the over they were bowled in.
  function overNumbers(balls) {
    const map = new Map();
    let legalCount = 0;
    balls.forEach((b) => {
      map.set(b, Math.floor(legalCount / 6));
      if (!["wide", "no_ball", "retired_out"].includes(b.extras_type)) legalCount += 1;
    });
    return map;
  }
  // Whole overs only, newest first, up to 12 balls (the over being bowled is always shown), so the row never
  // starts with the end of an over ("4 6 1 |" looked like a 3-ball over, Oct 29 2026).
  function recentWholeOvers(balls, overOf) {
    if (!balls.length) return [];
    const lastOver = overOf.get(balls[balls.length - 1]);
    let start = balls.length;
    for (let over = lastOver; over >= 0; over -= 1) {
      let first = start;
      while (first > 0 && overOf.get(balls[first - 1]) === over) first -= 1;
      if (over !== lastOver && balls.length - first > RECENT_BALLS) break;
      start = first;
    }
    return balls.slice(start);
  }
  function ballText2(b) {
    if (String(b.wicket_type || "").toLowerCase() === "retired_out") return "RO";
    if (b.wicket) return "W";
    if (b.extras_type === "wide") return `${b.extras_runs > 1 ? b.extras_runs : ""}wd`;
    if (b.extras_type === "no_ball") return `nb${b.runs_bat ? "+" + b.runs_bat : ""}`;
    if (b.extras_type === "bye") return `${b.extras_runs}b`;
    if (b.extras_type === "leg_bye") return `${b.extras_runs}lb`;
    return String(b.runs_bat || 0);
  }
  function ballButton(b) {
    const retiredOut = String(b.wicket_type || "").toLowerCase() === "retired_out";
    const cls = b.wicket && !retiredOut ? "w" : b.extras_type === "none" && b.runs_bat === 4 ? "four" : b.extras_type === "none" && b.runs_bat === 6 ? "six" : b.extras_type !== "none" ? "x" : "";
    const fixable = data.can_edit_scorebook && !String(b.id || "").startsWith("local-");
    return `<button type="button" class="qs-ball ${cls}"${fixable ? ` data-fix="${esc(b.id)}"` : " disabled"} aria-label="Fix this ball: ${esc(ballText2(b))}">${esc(ballText2(b))}</button>`;
  }
  function battingIsClub(inn) {
    const club = String(data?.club?.name || "").toLowerCase();
    return String(inn.batting_team || "").toLowerCase() === club || (!inn.batting_team && inn.inning_number === 1);
  }
  function rosterFor(side) {
    const lineups = data.lineups || {};
    if ((lineups.club || []).length) return side === "club" ? lineups.club : lineups.opponent || [];
    return side === "club" ? data.roster || [] : [];
  }

  // Who is on strike now? Stored locally; falls back to the last ball.
  function players(inn) {
    const local = loadLocal(inn.inning_number);
    const balls = inn.balls || [];
    const last = balls[balls.length - 1];
    let striker = last?.striker || "";
    let nonStriker = last?.non_striker || "";
    if (String(last?.wicket_type || "").toLowerCase() === "retired_out" && last.new_batter) {
      if (last.wicket_player === striker) striker = last.new_batter;
      else if (last.wicket_player === nonStriker) nonStriker = last.new_batter;
    }
    return {
      striker: local.striker || striker,
      nonStriker: local.nonStriker || nonStriker,
      bowler: local.bowler || last?.bowler || "",
    };
  }

  // ---------- rendering ----------
  function renderFixtureList(list) {
    const fixtures = list.fixtures || [];
    const open = fixtures.filter((f) => f.open || f.can_edit_scorebook);
    const later = fixtures.filter((f) => !f.open && !f.can_edit_scorebook);
    app.innerHTML = `
      <section class="qs-card">
        <p class="qs-kicker">Quick Score</p>
        <h1>Score a match</h1>
        <p class="qs-muted">Big buttons, voice scoring and automatic strike rotation. Everyone in ${esc(list.club?.name || "the club")} gets live alerts.</p>
        ${
          open.length
            ? `<div class="qs-list">${open
                .map(
                  (f) => {
                    // Oct 29 2026: show the start time and whether the match is new, going on or finished
                    const edit = Boolean(f.can_edit_scorebook && !f.open && !f.uploaded_scorecard_url);
                    // Dec 28 2026 (Amit): a match whose scorecard was uploaded is not scored / edited ball by ball
                    const done = (f.result && !/^tbd$/i.test(f.result)) || Boolean(f.uploaded_scorecard_url);
                    const go = edit ? "Edit ›" : done ? "View ›" : f.started ? "Continue ›" : "Score now ›";
                    const href = edit
                      ? `/score?match=${encodeURIComponent(f.id)}&edit=1`
                      : f.uploaded_scorecard_url ? f.uploaded_scorecard_url : done ? `/live/${encodeURIComponent(f.id)}` : `/score?match=${encodeURIComponent(f.id)}`;
                    const state = edit
                      ? '<b class="qs-state done">Ball-by-ball correction</b>'
                      : f.uploaded_scorecard_url ? '<b class="qs-state done">Scorecard uploaded</b>'
                      : done ? `<b class="qs-state done">Finished</b> ${esc(f.result)}` : f.started ? '<b class="qs-state live">Live</b>' : "";
                    return `<a class="qs-fixture is-open${done ? " is-done" : ""}" href="${href}">
                    <span><strong>vs ${esc(f.opponent)}</strong><small>${esc(f.date_label)}${f.time ? ` · ${esc(f.time)}` : ""} · ${esc(f.overs)} overs</small>${state ? `<small class="qs-fx-state">${state}</small>` : ""}</span>
                    <span class="qs-go">${go}</span></a>`;
                  }
                )
                .join("")}</div>`
            : `<p class="qs-empty">No match is open for scoring today. Scoring opens on the match day.</p>`
        }
        ${
          list.can_create
            ? `<form id="qsStart" class="qs-start">
                <p class="qs-kicker">Start a new match</p>
                <div class="qs-row">
                  <input id="qsOpp" placeholder="Opponent name" required />
                  <input id="qsOvers" type="number" min="1" max="50" value="20" aria-label="Overs" />
                  <button class="qs-btn primary" type="submit">Start</button>
                </div>
              </form>`
            : ""
        }
        ${
          later.length
            ? `<p class="qs-kicker qs-later">Coming up</p><div class="qs-list">${later
                .map((f) => `<div class="qs-fixture"><span><strong>vs ${esc(f.opponent)}</strong><small>${esc(f.date_label)}</small></span><span class="qs-muted">Opens on match day</span></div>`)
                .join("")}</div>`
            : ""
        }
        <p class="qs-foot"><a href="/dashboard/widgets/scoring">Advanced scoring</a> · <a href="/scorecards/upload">Upload a scorecard photo</a></p>
      </section>`;
    const form = document.getElementById("qsStart");
    if (form) {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
          const res = await api("POST", "/api/quick-score/start", {
            opponent: document.getElementById("qsOpp").value,
            overs: String(document.getElementById("qsOvers").value || "20"),
          });
          location.href = `/score?match=${encodeURIComponent(res.match_id)}`;
        } catch (e) {
          toast(e.message, "error");
        }
      });
    }
  }

  function renderSetup(inn) {
    const m = data.match;
    const clubName = data.club?.name || m.club_name;
    const first = innings()[0];
    const isSecond = inn.inning_number === 2;
    const clubBatsFirst = !isSecond ? true : !battingIsClub(first);
    app.innerHTML = `
      <section class="qs-card">
        <p class="qs-kicker">${isSecond ? "Second innings" : "New match"} · ${esc(clubName)} vs ${esc(m.opponent)}</p>
        <h1>${isSecond ? "Start the chase" : "Who's batting?"}</h1>
        <form id="qsSetup" class="qs-form">
          ${
            isSecond
              ? `<p class="qs-muted">Target: <strong>${esc((first?.summary?.runs || 0) + 1)}</strong> to win</p>
                 <input type="hidden" id="qsBat" value="${clubBatsFirst ? "club" : "opp"}" />`
              : `<div class="qs-toggle" role="radiogroup">
                  <label><input type="radio" name="bat" value="club" checked /> <span>${esc(clubName)} bat</span></label>
                  <label><input type="radio" name="bat" value="opp" /> <span>${esc(m.opponent)} bat</span></label>
                </div>`
          }
          <label>Overs<input id="qsOversLimit" type="number" min="1" max="50" value="${esc((isSecond && first?.overs_limit) || inn.overs_limit || m.overs || 20)}" /></label>
          <div id="qsPickers" class="qs-pickers"></div>
          <button class="qs-btn primary wide" type="submit">Start scoring</button>
        </form>
        ${editMatchControl()}
        ${deleteMatchControl()}
      </section>`;
    const pickers = document.getElementById("qsPickers");
    const sideOf = () => (isSecond ? document.getElementById("qsBat").value : app.querySelector('input[name="bat"]:checked').value);
    const picked = { striker: "", nonStriker: "", bowler: "" };
    const TITLES = { striker: "On strike", nonStriker: "Non-striker", bowler: "Opening bowler" };
    const drawPickers = () => {
      const bat = sideOf();
      const bats = rosterFor(bat === "club" ? "club" : "opp");
      const bowls = rosterFor(bat === "club" ? "opp" : "club");
      const tagsFor = (names, side) => Object.fromEntries(names.map((n) => [n, roleTags(n, side)]).filter(([, t]) => t));
      const group = (key, names, taken) =>
        `<div class="qs-pickgroup${picked[key] ? " done" : ""}"><p class="qs-step">${TITLES[key]}${picked[key] ? `: <b>${esc(picked[key])}</b>` : ""}</p>
          ${chipList(names, `data-role="${key}"`, taken, tagsFor(names, (key === "bowler") === (bat === "club") ? "opponent" : "club"), picked[key])}${otherName(`qsOther_${key}`, TITLES[key], names.length === 0)}</div>`;
      pickers.innerHTML = group("striker", bats, [picked.nonStriker]) + group("nonStriker", bats, [picked.striker]) + group("bowler", bowls, []);
    };
    drawPickers();
    pickers.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-role]");
      const other = event.target.closest("[data-other]");
      if (chip) {
        picked[chip.dataset.role] = chip.dataset.name;
      } else if (other) {
        const key = other.dataset.other.replace("qsOther_", "");
        const value = document.getElementById(other.dataset.other).value.trim();
        if (!value) return;
        picked[key] = value;
      } else {
        return;
      }
      if (picked.striker && picked.striker === picked.nonStriker) picked.nonStriker = "";
      drawPickers();
    });
    app.querySelectorAll('input[name="bat"]').forEach((r) =>
      r.addEventListener("change", () => {
        picked.striker = picked.nonStriker = picked.bowler = "";
        drawPickers();
      })
    );
    document.getElementById("qsSetup").addEventListener("submit", async (event) => {
      event.preventDefault();
      const bat = sideOf();
      const battingTeam = bat === "club" ? clubName : m.opponent;
      const bowlingTeam = bat === "club" ? m.opponent : clubName;
      const { striker, nonStriker, bowler } = picked;
      if (!striker || !nonStriker || !bowler) return toast("Tap the two opening batters and the bowler.", "error");
      if (striker === nonStriker) return toast("Striker and non-striker must be different.", "error");
      // Dec 6 2026 (Amit: "Start scoring hung 3 times"): the button says it's working and can't be tapped twice; a
      // slow server is waited for (not a frozen screen), a lost connection is said and the tap can be repeated
      const startButton = event.target.querySelector('button[type="submit"]');
      if (startButton?.disabled) return;
      if (startButton) {
        startButton.disabled = true;
        startButton.textContent = "Starting…";
      }
      try {
        await api("POST", URLS.setup(), {
          innings_number: inn.inning_number,
          batting_team: battingTeam,
          bowling_team: bowlingTeam,
          overs_limit: Number(document.getElementById("qsOversLimit").value || 20),
          target_runs: isSecond ? Number(first?.summary?.runs || 0) : null,
          status: "Live",
          batters: [striker, nonStriker],
          bowlers: [bowler],
        });
        saveLocal(inn.inning_number, { striker, nonStriker, bowler, setup: true });
        await load();
      } catch (e) {
        toast(e.status ? e.message : "No connection - the innings didn't start. Check the signal and tap Start scoring again.", "error");
        if (startButton) {
          startButton.disabled = false;
          startButton.textContent = "Start scoring";
        }
      }
    });
  }

  // Optional: where the ball went (one tap on the field before the run). The live page animates the ball there.
  function shotBox() {
    if (!window.ccGround) return "";
    return `<section class="qs-shot" data-shot-box aria-label="Where did the ball go (optional)">
        <div class="qs-shot-row"><p>📍 Where did it go? <small class="qs-muted">optional</small></p>
          <button type="button" class="qs-btn ghost" data-act="shot-toggle" aria-expanded="${shotOpen}">${shotOpen ? "Hide field" : "Mark on field"}</button></div>
        ${
          shotOpen
            ? `<div class="qs-shot-field" data-shot-field>${window.ccGround.pickerSvg(pendingShot)}
                <p>${pendingShot ? 'Marked ✓ Now tap the runs (or W, Nb, Bye). <button type="button" class="qs-more" data-act="shot-clear">Clear</button>' : "Tap where the ball went, then tap the runs. Skip it whenever you like - the ball still saves."}</p></div>`
            : ""
        }
      </section>`;
  }
  function paintShotBox() {
    const box = app.querySelector("[data-shot-box]");
    if (!box) return;
    const fresh = document.createElement("div");
    fresh.innerHTML = shotBox();
    if (fresh.firstElementChild) box.replaceWith(fresh.firstElementChild);
  }

  function renderScoring(inn) {
    const m = data.match;
    const sum = inn.summary || {};
    const p = players(inn);
    const legal = legalBalls(inn);
    const oversLimit = Number(inn.overs_limit || 20);
    const target = inn.inning_number === 2 ? Number(innings()[0]?.summary?.runs || 0) + 1 : null;
    const need = target ? Math.max(0, target - (sum.runs || 0)) : null;
    const ballsLeft = oversLimit * 6 - legal;
    const batterRow = (name, star) => {
      const row = (sum.batting || []).find((b) => b.player_name === name) || {};
      const tag = name ? roleTags(name, battingIsClub(inn) ? "club" : "opponent") : "";
      return `<div class="qs-batter${star ? " on-strike" : ""}"><span>${esc(name || "–")}${star ? " *" : ""}${tag ? ` <em class="qs-tag">${esc(tag)}</em>` : ""}</span><strong>${row.runs || 0}<small> (${row.balls || 0})</small></strong></div>`;
    };
    const bowlRow = (sum.bowling || []).find((b) => b.player_name === p.bowler) || {};
    // Recent balls (Amit, Oct 29): the last 12 balls in one row, newest on the right, a gap between overs;
    // "More" opens every over. (Before Oct 29 an empty new over showed every ball of the innings.)
    const allBalls = inn.balls || [];
    const overOf = overNumbers(allBalls);
    const recent = recentWholeOvers(allBalls, overOf);
    const label = (b) => {
      if (String(b.wicket_type || "").toLowerCase() === "retired_out") return "RO";
      if (b.wicket) return "W";
      if (b.extras_type === "wide") return `${b.extras_runs > 1 ? b.extras_runs : ""}wd`;
      if (b.extras_type === "no_ball") return `nb${b.runs_bat ? "+" + b.runs_bat : ""}`;
      if (b.extras_type === "bye") return `${b.extras_runs}b`;
      if (b.extras_type === "leg_bye") return `${b.extras_runs}lb`;
      return String(b.runs_bat || 0);
    };
    const done = inningsOver(inn) || (target && (sum.runs || 0) >= target);
    const canContinue = !inningsOver(inn);
    const secondInnings = innings().find((item) => Number(item.inning_number) === 2);
    const canStartSecond = inn.inning_number === 1 && secondInnings && !(secondInnings.balls || []).length && secondInnings.status !== "Completed";
    const scoringControls = () => `${shotBox()}<section class="qs-pad" aria-label="Score this ball">
        ${["0", "1", "2", "3", "4", "6"].map((r) => `<button class="qs-key run${r === "4" ? " four" : r === "6" ? " six" : ""}" data-run="${r}">${r}</button>`).join("")}
        <button class="qs-key extra" data-extra="wide">Wd</button>
        <button class="qs-key extra" data-extra="no_ball">Nb</button>
        <button class="qs-key extra" data-extra="bye">Bye</button>
        <button class="qs-key extra" data-extra="leg_bye">LB</button>
        <button class="qs-key wicket" data-act="wicket">W</button>
        ${data.can_edit_scorebook ? '<button class="qs-key util" data-act="undo">↶ Undo</button>' : ""}
      </section>
      <section class="qs-tools">
        <button class="qs-btn ghost" data-act="swap">⇄ Swap strike</button>
        <button class="qs-btn ghost" data-act="bowler">🎯 Change bowler</button>
        <button class="qs-btn ${recognition ? "primary" : "ghost"}" data-act="voice" aria-pressed="${recognition ? "true" : "false"}">🎙️ ${recognition ? "Listening…" : "Voice"}</button>
        ${guest || editMode ? "" : `<button class="qs-btn ${aiMode ? "primary" : "ghost"} qs-ai-btn" data-act="ai" aria-pressed="${aiMode ? "true" : "false"}">🤖 AI Scorer${hasAi() ? "" : " 🔒"}</button>`}
      </section>
      ${aiMode ? aiPanel() : ""}
      <form id="qsShort" class="qs-short">
        <input id="qsShortInput" placeholder="Type balls: 1 4 0 wd 6 w" autocomplete="off" />
        <button class="qs-btn primary" type="submit">Add</button>
      </form>
      <p class="qs-help">Voice: say “dot”, “single”, “two”, “four”, “six”, “wide”, “no ball”, “bye”, “leg bye”, “bowled”, “caught”, “LBW”, “run out” or “undo”.</p>`;
    const editInnings = editMode && innings().length > 1
      ? `<div class="qs-edit-innings" role="group" aria-label="Choose innings to correct">${innings()
          .map((item) => `<button type="button" class="qs-btn ${Number(item.inning_number) === Number(inn.inning_number) ? "primary" : "ghost"}" data-edit-innings="${Number(item.inning_number)}">${item.inning_number === 1 ? "1st" : "2nd"} innings</button>`)
          .join("")}</div>`
      : "";
    app.innerHTML = `
      <section class="qs-board">
        <div class="qs-board-top">
          <span class="qs-live${editMode ? " qs-edit-badge" : ""}"><span class="qs-dot"></span>${editMode ? "EDIT MODE" : done ? "INNINGS OVER" : "LIVE"}</span>
          <a class="qs-link" href="/live/${encodeURIComponent(matchId)}" target="_blank" rel="noopener">Public scorecard ↗</a>
        </div>
        ${editMatchControl()}
        ${deleteMatchControl()}
        ${editInnings}
        ${editMode ? '<p class="qs-edit-note">Edit mode · score the active innings with the live controls, or tap a saved delivery to correct it.</p>' : ""}
        <p class="qs-team">${esc(inn.batting_team || m.club_name)} <small>${inn.inning_number === 1 ? "1st" : "2nd"} innings</small></p>
        <p class="qs-score">${sum.runs || 0}/${sum.wickets || 0} <small>(${overString(legal)} / ${oversLimit} ov)</small></p>
        <p class="qs-rates">CRR ${legal ? ((sum.runs || 0) / (legal / 6)).toFixed(2) : "0.00"}${
          target ? ` · Need ${need} from ${ballsLeft} balls${ballsLeft > 0 ? ` · RRR ${((need / ballsLeft) * 6).toFixed(2)}` : ""}` : ""
        }</p>
        <div class="qs-batters">${batterRow(p.striker, true)}${batterRow(p.nonStriker, false)}</div>
        <div class="qs-bowler"><span>🎯 ${esc(p.bowler || "–")}</span><strong>${esc(bowlRow.overs || "0.0")}-${bowlRow.maidens || 0}-${bowlRow.runs_conceded || 0}-${bowlRow.wickets || 0}</strong></div>
        <div class="qs-recent-head"><span>${recent.length ? `Last ${recent.length} ball${recent.length === 1 ? "" : "s"}` : "No balls yet"}</span>${
          allBalls.length > recent.length ? '<button type="button" class="qs-more" data-act="all-overs">More ›</button>' : ""
        }</div>
        <div class="qs-over" data-recent>${
          recent
            .map((b, i) => {
              const gap = i > 0 && overOf.get(b) !== overOf.get(recent[i - 1]) ? '<i class="qs-over-gap" aria-hidden="true"></i>' : "";
              return `${gap}${ballButton(b)}`;
            })
            .join("") || '<em class="qs-muted">–</em>'
        }</div>
        ${recent.length ? `<p class="qs-fix-hint">${editMode ? "Tap a delivery to correct it." : data.can_edit_scorebook ? "Wrong ball? Tap it to fix it." : "Saved balls can be corrected by a captain or club admin."}</p>` : ""}
      </section>

      ${
        editMode
          ? `<section class="qs-card qs-edit-card">
              <p class="qs-kicker">Scorebook correction</p>
              <h2>${esc(inn.batting_team || "Innings")} · ${inn.inning_number === 1 ? "1st" : "2nd"} innings</h2>
              <p class="qs-muted">Tap a saved ball to correct or remove it. To continue scoring, use the same live scoring buttons below.</p>
              <button class="qs-btn ghost wide" data-act="undo">↶ Remove last ball in this innings</button>
              <a class="qs-btn primary wide" href="/live/${encodeURIComponent(matchId)}">Done · view scorecard</a>
            </section>
            ${canContinue ? scoringControls() : canStartSecond ? '<button class="qs-btn primary wide" data-act="second">Start 2nd innings</button>' : '<p class="qs-muted">This innings is complete. Select the active innings to continue scoring until the match is complete.</p>'}`
          : done
          ? `<section class="qs-card qs-done">
              <h2>${inn.inning_number === 1 ? "First innings complete" : "Match complete"}</h2>
              <p class="qs-muted">${esc(inn.batting_team)} scored ${sum.runs || 0}/${sum.wickets || 0} in ${overString(legal)} overs.</p>
              ${
                inn.inning_number === 1
                  ? `<button class="qs-btn primary wide" data-act="second">Start 2nd innings</button>`
                  : `<a class="qs-btn primary wide" href="/live/${encodeURIComponent(matchId)}">View scorecard</a>`
              }
              ${data.can_edit_scorebook ? '<button class="qs-btn ghost wide" data-act="undo">↶ Undo last ball</button>' : ""}
            </section>`
          : scoringControls()
      }`;
    const row = app.querySelector("[data-recent]");
    if (row) row.scrollLeft = row.scrollWidth; // newest ball on the right, always in view
  }

  // ---------- AI Live Scorer (Pro; Free users get one free AI match) ----------
  function aiTrialHere() {
    const trial = plan && plan.ai_trial;
    return Boolean(trial && (!trial.used || trial.match_id === matchId));
  }

  function hasAi() {
    return Boolean(plan && ((plan.features || []).includes("ai_live_scorer") || aiTrialHere()));
  }

  function aiTrialNote() {
    const trial = plan && plan.ai_trial;
    if (!trial || (plan.features || []).includes("ai_live_scorer")) return "";
    return trial.used
      ? `<p class="qs-ai-trial">🎁 This is your free AI match. Other matches need Pro.</p>`
      : `<p class="qs-ai-trial">🎁 Free plan: try AI on one match for free. Using it here makes this your free AI match.</p>`;
  }

  function aiPanel() {
    if (!hasAi()) {
      return `<section class="qs-ai qs-ai-locked">
        <p class="qs-kicker">Pro</p>
        <h2>AI Live Scorer</h2>
        <p class="qs-muted">You've used your free AI match. Say “four”, “wide, then two runs”, “caught by Sam” or “retired out” and the scorecard updates by itself. Live scoring with the buttons stays free.</p>
        <a class="qs-btn primary" href="/pricing?feature=ai_live_scorer">See Pro ($9/month)</a>
      </section>`;
    }
    const last = aiLast
      ? `<div class="qs-ai-last">
          <p class="qs-ai-heard">Heard: “${esc(aiLast.heard)}”</p>
          ${
            aiLast.events.length
              ? `<p class="qs-ai-events">${aiLast.events.map((e) => `<b>${esc(e.label)}</b>`).join(" → ")}</p><p class="qs-ai-score">${esc(aiLast.before)} → <strong>${esc(aiLast.after)}</strong></p>`
              : ""
          }
          ${(aiLast.problems || []).map((p) => `<p class="qs-ai-problem">${esc(p)}</p>`).join("")}
        </div>`
      : `<p class="qs-muted">Say what happened on each ball, or type it below. Examples: “four”, “dot”, “wide, then two runs”, “no ball and a six”, “two leg byes”, “bowled”, “caught by Sam”, “retired out”, “undo”.</p>`;
    return `<section class="qs-ai">
      ${aiTrialNote()}
      <div class="qs-ai-head">
        <span class="qs-ai-status ${aiRecognition ? "on" : ""}">${aiRecognition ? "🎙️ Listening" : "⏸ Mic off"}</span>
        <button type="button" class="qs-btn ghost" data-act="ai-mic">${aiRecognition ? "Pause mic" : "Start mic"}</button>
      </div>
      ${last}
      <form id="qsAiForm" class="qs-short">
        <input id="qsAiInput" placeholder="e.g. wide, then two runs" autocomplete="off" />
        <button class="qs-btn primary" type="submit">Score it</button>
      </form>
    </section>`;
  }

  async function aiScore(text) {
    const phrase = String(text || "").trim();
    if (!phrase) return;
    const inn = currentInnings();
    let result;
    try {
      result = await api("POST", `/api/matches/${encodeURIComponent(matchId)}/ai-scorer`, { text: phrase, innings_number: inn.inning_number });
    } catch (e) {
      toast(`AI Scorer: ${e.message}`, "error");
      return;
    }
    aiLast = result;
    for (const event of result.events || []) {
      if (event.type === "UNDO") {
        await undo();
        continue;
      }
      if (event.type === "WICKET") {
        render();
        askWicket(event.wicket_type || "", event.fielder || "", event.runs_bat || 0);
        return; // the scorer confirms who is out and the new batter
      }
      record({ runs_bat: event.runs_bat || 0, extras_type: event.extras_type || "none", extras_runs: event.extras_runs || 0, commentary: `AI Scorer: ${event.heard || phrase}` });
      if (!modal.hidden) break; // over finished: pick the next bowler before scoring more
    }
    if ((result.events || []).length) toast(`🤖 ${(result.events || []).map((e) => e.label).join(" → ")}`);
    render();
  }

  function toggleAiMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      toast("Voice needs Chrome or Edge. You can still type what happened.", "error");
      return;
    }
    if (aiRecognition) {
      aiRecognition.onend = null;
      aiRecognition.stop();
      aiRecognition = null;
      render();
      return;
    }
    if (recognition) toggleVoice(); // only one microphone at a time
    aiRecognition = new SR();
    aiRecognition.lang = "en-IN";
    aiRecognition.continuous = true;
    aiRecognition.interimResults = false;
    aiRecognition.onresult = (event) => {
      const result = event.results[event.results.length - 1];
      if (result && result.isFinal) aiScore(result[0].transcript.trim());
    };
    aiRecognition.onerror = (event) => {
      if (event.error !== "no-speech") toast(`Voice: ${event.error}`, "error");
    };
    aiRecognition.onend = () => {
      if (aiRecognition) aiRecognition.start(); // hands-free: keep listening
    };
    aiRecognition.start();
    render();
  }

  function render() {
    const playedInnings = innings().filter((i) => (i.balls || []).length);
    const result = String(data.match?.result || "TBD");
    // Dec 28 2026 (Amit: "Edit ball by ball should not be allowed for uploaded matches ... this would corrupt the
    // scorecard"): no line-ups, scoring or ball edits for a match whose scorecard was uploaded.
    if (!guest && data.uploaded_scorecard_url) {
      // the uploaded scorecard's own edit page (Dec 28 2026, Amit: "Please be consistent")
      const fixHref = data.uploaded_scorecard_edit_url || "";
      app.innerHTML = `<section class="qs-card qs-uploaded"><p class="qs-kicker">Scorecard uploaded</p><h1>No ball-by-ball for this match</h1>
        <p class="qs-muted">This match's scorecard came from an uploaded photo or file, so it can't be scored or edited ball by ball - that would spoil the scorecard.${fixHref ? " To correct it, use Edit scorecard." : ""}</p>
        <a class="qs-btn primary wide" href="${esc(data.uploaded_scorecard_url)}">View scorecard</a>
        ${fixHref ? `<a class="qs-btn ghost wide" href="${esc(fixHref)}">Edit scorecard</a>` : ""}
        <a class="qs-btn ghost wide" href="/score">Back to matches</a></section>`;
      return;
    }
    if (editMode && !data.can_edit_scorebook) {
      app.innerHTML = `<section class="qs-card"><h1>Editing not allowed</h1><p class="qs-muted">Only this match's assigned captain, club admins with scoring access, and superadmins can correct its ball-by-ball scorebook.</p>
        ${editMatchControl()}
        ${deleteMatchControl()}
        <a class="qs-btn primary" href="/live/${encodeURIComponent(matchId)}">View scorecard</a></section>`;
      return;
    }
    if (!editMode && !data.open && playedInnings.length && result !== "TBD") {
      // A finished match (guest matches close when they end): show the result, not "Scoring is closed".
      app.innerHTML = `<section class="qs-card qs-done">
          <p class="qs-kicker">Match complete</p>
          <h1>${esc(result)}</h1>
          <p class="qs-muted">${playedInnings
            .map((i) => `${esc(i.batting_team)} ${i.summary?.runs || 0}/${i.summary?.wickets || 0} (${overString(legalBalls(i))} ov)`)
            .join(" · ")}</p>
          <a class="qs-btn primary wide" href="/live/${encodeURIComponent(matchId)}">View scorecard</a>
          ${guest ? '<button class="qs-btn ghost wide" data-act="undo">↶ Undo last ball</button>' : ""}
        </section>`;
      if (guest) showGuestBanner();
      return;
    }
    if (!editMode && !data.open) {
      app.innerHTML = `<section class="qs-card"><p class="qs-kicker">Quick Score</p><h1>Scoring is closed</h1>
        <p class="qs-muted">Ball-by-ball scoring opens on the match day. For past matches, use AI Assistant (“Heartlake 145/6, Imran XI 120/9…”) or upload a scorecard photo in Archives.</p>
        ${editMatchControl()}
        ${deleteMatchControl()}
        <a class="qs-btn primary" href="/score">Back to matches</a></section>`;
      return;
    }
    if (!data.can_score && !(editMode && data.can_edit_scorebook)) {
      app.innerHTML = `<section class="qs-card"><h1>Scorers only</h1><p class="qs-muted">Ask a club admin to give you the scorer role. You can follow the match on the public scorecard.</p>
        ${editMatchControl()}
        ${deleteMatchControl()}
        <a class="qs-btn primary" href="/live/${encodeURIComponent(matchId)}">Follow live</a></section>`;
      return;
    }
    if (!data.lineups_ready) return renderLineups();
    const inn = currentInnings();
    const local = loadLocal(inn.inning_number);
    const hasBalls = (inn.balls || []).length > 0;
    const first = innings()[0];
    // Innings break: show "First innings complete" (with Undo) until the scorer taps "Start 2nd innings".
    if (inn.inning_number === 2 && !hasBalls && !local.setup && first && (first.balls || []).length && !secondChosen && !editMode) {
      renderScoring(first);
      if (guest) showGuestBanner();
      return;
    }
    if (!hasBalls && !local.setup) return renderSetup(inn);
    renderScoring(inn);
    if (guest) showGuestBanner();
  }

  // ---------- line-ups (both teams, 2-11 players, before scoring) ----------
  function lineupCount(text) {
    return cleanNames(text).length;
  }

  // ---------- captain / vice-captain / keeper (README "Captain, vice-captain and keeper") ----------
  const ROLE_LABELS = { captain: "Captain", vice_captain: "Vice-captain", keeper: "Wicket keeper" };
  const ROLE_TAGS = { captain: "C", vice_captain: "VC", keeper: "WK" };
  // Markers in a pasted list: "Ravi (c)", "Sam (vc)", "Dev (wk)", "Ali (c)(wk)", "Ravi*" (captain), "Dev†" (keeper)
  function parseRoles(text) {
    const roles = {};
    String(text || "")
      .split(/[\n,;]+/)
      .forEach((line) => {
        const name = cleanNames(line)[0];
        if (!name) return;
        if (/\((vc|v\.?c\.?|vice[ -]?capt(ain)?)\)/i.test(line)) roles.vice_captain = roles.vice_captain || name;
        else if (/\((c|capt|captain)\)|\*/i.test(line)) roles.captain = roles.captain || name;
        if (/\((wk|w\.?k\.?|keeper)\)|†/i.test(line)) roles.keeper = roles.keeper || name;
      });
    return roles;
  }
  // "C", "VC", "WK" tags for a player of the team batting / bowling in this innings
  function rolesOf(side) {
    const all = (data && data.lineups && data.lineups.roles) || {};
    return all[side] || {};
  }
  function roleTags(name, side) {
    const r = rolesOf(side);
    return Object.keys(ROLE_TAGS)
      .filter((role) => r[role] && r[role] === name)
      .map((role) => ROLE_TAGS[role])
      .join(" ");
  }

  // "1. Ravi Kumar (c)", "2) Sam 🏏" pasted from WhatsApp -> "Ravi Kumar", "Sam"
  function cleanNames(text) {
    return String(text || "")
      .split(/[\n,;]+/)
      .map((n) =>
        n
          .replace(/^\s*\d{1,2}\s*[.)\-:]\s*/, "")
          .replace(/\((c|vc|wk|w\.?k\.?|v\.?c\.?|capt|captain|vice[ -]?capt(ain)?|keeper)\)|[*†]/gi, "")
          .replace(/[^\p{L}\p{N}\s.'-]/gu, "")
          .replace(/\s+/g, " ")
          .trim()
      )
      .filter(Boolean);
  }

  function renderLineups() {
    const m = data.match;
    const clubName = data.club?.name || m.club_name;
    const roster = data.roster || [];
    const saved = data.lineups || {};
    // Dec 6 2026 (Dhruvika): no line-up saved yet -> tick the fixture's Playing XI, else the players who said they're
    // available; nobody answered -> all unticked as before. README "Line-ups ticked from availability".
    const suggestion = !(saved.club || []).length ? data.lineup_suggestion || {} : {};
    const oppSuggestion = !(saved.opponent || []).length ? data.opponent_lineup_suggestion || {} : {};
    const chosen = new Set((saved.club || []).length ? saved.club : suggestion.names || []);
    // Nov 23 2026 (Dhruvika: "Afghan Eagles club exists now so then we should allow to select existing players as well
    // same as heartlake and add new players same how it is today"): when the other team is a club in the app, its
    // players can be ticked too; anyone else is typed below as before. README "Line-ups and guest matches".
    const oppRoster = data.opponent_roster || [];
    const oppIds = data.opponent_roster_player_ids || {};
    const oppChosen = new Set((saved.opponent || []).length ? saved.opponent : oppSuggestion.names || []);
    const suggestionNote = (s, team) => {
      if (!(s.names || []).length) return "";
      const text = s.source === "playing_xi"
        ? `The Playing XI picked for this match is ticked.`
        : `${s.names.length} player${s.names.length === 1 ? " who said he's" : "s who said they're"} available ${s.names.length === 1 ? "is" : "are"} ticked${(s.available_count || 0) > s.names.length ? ` (first 11 of ${s.available_count})` : ""}.`;
      return `<p class="qs-muted qs-suggested">✅ ${esc(text)} Change it if needed.</p>`;
    };
    const oppRosterKeys = new Set(oppRoster.map((n) => n.toLowerCase()));
    const oppTyped = (saved.opponent || []).filter((n) => !oppRosterKeys.has(String(n).toLowerCase()));
    const clubRosterKeys = new Set(roster.map((n) => n.toLowerCase()));
    const clubTyped = (saved.club || []).filter((n) => !clubRosterKeys.has(String(n).toLowerCase()));
    app.innerHTML = `
      <section class="qs-card">
        <p class="qs-kicker">Before the first ball · ${esc(clubName)} vs ${esc(m.opponent)}</p>
        <h1>Team line-ups</h1>
        <p class="qs-muted">Pick the players for both teams (2 to 11 each). Scoring starts once both line-ups are in.</p>
        <form id="qsLineups" class="qs-form">
          <fieldset class="qs-lineup">
            <legend>${esc(clubName)} <span class="qs-count" data-count="club">0</span></legend>
            ${suggestionNote(suggestion)}
            ${
              roster.length
                ? `<div class="qs-picks">${roster
                    .map((n) => `<label class="qs-pick"><input type="checkbox" name="club" value="${esc(n)}"${chosen.has(n) ? " checked" : ""} /> <span>${esc(n)}${(data.roster_player_ids || {})[n] ? ` <small class="qs-pid">#${esc(data.roster_player_ids[n])}</small>` : ""}</span></label>`)
                    .join("")}</div>`
                : ""
            }
            ${roster.length ? `<div class="qs-lineup-tools"><button type="button" class="qs-btn ghost" data-lineup="all">Select all</button><button type="button" class="qs-btn ghost" data-lineup="none">Clear</button></div>` : ""}
            <label>${roster.length ? "Other players (one per line)" : "Players (one per line)"}<textarea id="qsClubExtra" rows="${roster.length ? 2 : 6}" placeholder="Name\nName">${esc((roster.length ? clubTyped : []).join("\n"))}</textarea></label>
            <div class="qs-roles" data-roles="club"></div>
          </fieldset>
          <fieldset class="qs-lineup">
            <legend>${esc(m.opponent)} <span class="qs-count" data-count="opp">0</span></legend>
            ${suggestionNote(oppSuggestion)}
            ${
              oppRoster.length
                ? `<div class="qs-picks">${oppRoster
                    .map((n) => `<label class="qs-pick"><input type="checkbox" name="opp" value="${esc(n)}"${oppChosen.has(n) ? " checked" : ""} /> <span>${esc(n)}${oppIds[n] ? ` <small class="qs-pid">#${esc(oppIds[n])}</small>` : ""}</span></label>`)
                    .join("")}</div>
                  <div class="qs-lineup-tools"><button type="button" class="qs-btn ghost" data-lineup="oppall">Select all</button><button type="button" class="qs-btn ghost" data-lineup="oppnone">Clear</button></div>`
                : ""
            }
            <label>${oppRoster.length ? "Other players (one per line, or paste the WhatsApp list)" : "Players (one per line, or paste the WhatsApp list)"}<textarea id="qsOppList" rows="${oppRoster.length ? 2 : 6}" placeholder="Name\nName">${esc((oppRoster.length ? oppTyped : saved.opponent || []).join("\n"))}</textarea></label>
            <div class="qs-lineup-tools"><span class="qs-muted">Don't know their names?</span><button type="button" class="qs-btn ghost" data-lineup="opp11">Use Player 1–11</button></div>
            <div class="qs-roles" data-roles="opponent"></div>
          </fieldset>
          <button class="qs-btn primary wide" type="submit">Save line-ups</button>
        </form>
        ${editMatchControl()}
        ${deleteMatchControl()}
      </section>`;
    const form = document.getElementById("qsLineups");
    // A name ticked AND typed / pasted again counts once (Amit, Oct 31: "needs 2 to 11 players (now 21)" after
    // ticking players and pasting the same WhatsApp list).
    const unique = (names) => {
      const seen = new Set();
      return names.filter((n) => {
        const key = n.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    };
    const ticked = () => Array.from(form.querySelectorAll('input[name="club"]:checked')).map((i) => i.value);
    const clubNames = () => unique([...ticked(), ...cleanNames(document.getElementById("qsClubExtra").value)]);
    const tickedOpp = () => Array.from(form.querySelectorAll('input[name="opp"]:checked')).map((i) => i.value);
    const oppNames = () => unique([...tickedOpp(), ...cleanNames(document.getElementById("qsOppList").value)]);
    // Captain / vice-captain / keeper: one tidy line per team; tap one and pick a name (Dhruvika, Oct 29: keep it simple).
    const roleChoice = { club: { ...((saved.roles || {}).club || {}) }, opponent: { ...((saved.roles || {}).opponent || {}) } };
    const SHORT = { captain: "Captain", vice_captain: "VC", keeper: "WK" };
    const lists = () => ({ club: clubNames(), opponent: oppNames() });
    const drawRoles = () => {
      const names = lists();
      const pasted = { club: parseRoles(document.getElementById("qsClubExtra").value), opponent: parseRoles(document.getElementById("qsOppList").value) };
      ["club", "opponent"].forEach((side) => {
        Object.keys(ROLE_LABELS).forEach((role) => {
          if (!roleChoice[side][role] && pasted[side][role]) roleChoice[side][role] = pasted[side][role]; // "(c)" etc. in a pasted list
          if (roleChoice[side][role] && !names[side].includes(roleChoice[side][role])) delete roleChoice[side][role]; // player removed
        });
        const box = form.querySelector(`[data-roles="${side}"]`);
        const html = names[side].length
          ? `<div class="qs-roleline">${Object.keys(ROLE_LABELS)
              .map((role) => `<button type="button" class="qs-rolebtn${roleChoice[side][role] ? " set" : ""}" data-role-side="${side}" data-role="${role}"><span>${SHORT[role]}</span><b>${esc(roleChoice[side][role] || "—")}</b></button>`)
              .join("")}</div>`
          : "";
        // only redraw when something changed, so a tap right after typing isn't lost
        if (box.dataset.html !== html) {
          box.innerHTML = html;
          box.dataset.html = html;
        }
      });
    };
    form.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-role-side]");
      if (!btn) return;
      const side = btn.dataset.roleSide;
      const role = btn.dataset.role;
      const names = lists()[side];
      const r = roleChoice[side];
      openSheet(
        `${side === "club" ? clubName : m.opponent} · ${ROLE_LABELS[role].toLowerCase()}?`,
        `${chipList(names, "", [], {}, r[role] || "")}
         ${r[role] ? '<button type="button" class="qs-btn ghost wide" data-role-none>No ' + ROLE_LABELS[role].toLowerCase() + "</button>" : ""}`,
        (target, close) => {
          if (target.closest("[data-role-none]")) {
            delete r[role];
          } else {
            const name = tappedName(target);
            if (!name) return;
            r[role] = name;
            // one person can't be captain and vice-captain: the other role moves off them
            if (role === "captain" && r.vice_captain === name) delete r.vice_captain;
            if (role === "vice_captain" && r.captain === name) delete r.captain;
          }
          close();
          drawRoles();
        }
      );
    });
    form.addEventListener("click", (event) => {
      const tool = event.target.closest("[data-lineup]")?.dataset.lineup;
      if (!tool) return;
      if (tool === "all" || tool === "none" || tool === "oppall" || tool === "oppnone") {
        const boxes = Array.from(form.querySelectorAll(`input[name="${tool.startsWith("opp") ? "opp" : "club"}"]`));
        const all = tool === "all" || tool === "oppall";
        boxes.forEach((box, i) => (box.checked = all && i < 11));
        if (all && boxes.length > 11) toast("Ticked the first 11. Untick anyone not playing, then tick the others.");
      } else if (tool === "opp11") {
        document.getElementById("qsOppList").value = Array.from({ length: 11 }, (_, i) => `Player ${i + 1}`).join("\n");
      }
      updateCounts();
    });
    const updateCounts = () => {
      const c = clubNames().length;
      const o = oppNames().length;
      form.querySelector('[data-count="club"]').textContent = `${c}/11`;
      form.querySelector('[data-count="opp"]').textContent = `${o}/11`;
      form.querySelector('[data-count="club"]').classList.toggle("ok", c >= 2 && c <= 11);
      form.querySelector('[data-count="opp"]').classList.toggle("ok", o >= 2 && o <= 11);
      form.querySelector('[data-count="club"]').classList.toggle("over", c > 11);
      form.querySelector('[data-count="opp"]').classList.toggle("over", o > 11);
      drawRoles();
    };
    form.addEventListener("input", updateCounts);
    form.addEventListener("change", (event) => {
      // 11 players at most per team (Amit, Oct 29)
      if (event.target.name === "opp" && event.target.checked && oppNames().length > 11) {
        event.target.checked = false;
        toast("11 players at most. Untick someone first.", "error");
      }
      if (event.target.name === "club" && event.target.checked && clubNames().length > 11) {
        event.target.checked = false;
        toast("11 players at most. Untick someone first.", "error");
      }
      updateCounts();
    });
    updateCounts();
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const c = clubNames().length;
      const o = oppNames().length;
      if (c < 2 || c > 11) {
        const t = ticked().length;
        const typed = c - t;
        const how = typed && t ? ` (${t} ticked + ${typed} in "Other players")` : typed ? ' (in "Other players")' : "";
        return toast(c > 11 ? `${clubName}: ${c} players${how}. Keep 11 at most: untick or delete ${c - 11}.` : `${clubName} needs at least 2 players (now ${c}).`, "error");
      }
      if (o < 2 || o > 11) {
        const t = tickedOpp().length;
        const typed = o - t;
        const how = typed && t ? ` (${t} ticked + ${typed} in "Other players")` : "";
        return toast(o > 11 ? `${m.opponent}: ${o} players${how}. Keep 11 at most: untick or delete ${o - 11}.` : `${m.opponent} needs at least 2 players (now ${o}).`, "error");
      }
      try {
        await api("POST", `/api/matches/${enc(matchId)}/lineups`, { club: clubNames(), opponent: oppNames(), roles: roleChoice });
        toast("Line-ups saved ✓");
        await load();
      } catch (e) {
        toast(e.message, "error");
      }
    });
  }

  // ---------- guest matches (no sign-in) ----------
  function showGuestBanner() {
    if (document.querySelector(".qs-guest-banner")) return;
    const code = guestCode();
    const banner = document.createElement("div");
    banner.className = "qs-guest-banner";
    banner.innerHTML = `Guest match · code <strong>${esc(code)}</strong> <span>Use it to keep scoring on another phone. Followers watch at <a href="/live/${enc(matchId)}">/live</a>.</span>`;
    app.insertAdjacentElement("beforebegin", banner);
  }

  function renderGuestStart() {
    app.innerHTML = `
      <section class="qs-card">
        <p class="qs-kicker">Score a match · no sign-in needed</p>
        <h1>Start a new match</h1>
        <p class="qs-muted">Enter both teams and their line-ups (2 to 11 players each), then score ball by ball. You'll get a match code to keep scoring on another phone. The match shows on the Live page while you play.</p>
        <form id="qsGuest" class="qs-form">
          <div class="qs-row2">
            <label>Team 1<input id="qsTeamA" required maxlength="40" placeholder="e.g. Sunday Strikers" /></label>
            <label>Team 2<input id="qsTeamB" required maxlength="40" placeholder="e.g. Park Royals" /></label>
          </div>
          <div class="qs-row2">
            <label>Overs<input id="qsGuestOvers" type="number" min="1" max="50" value="20" /></label>
            <label>Ground (optional)<input id="qsGuestVenue" maxlength="60" placeholder="e.g. Heart Lake Park" /></label>
          </div>
          <p class="qs-muted">One player per line. Mark the captain (c), vice-captain (vc) and wicket keeper (wk), e.g. "Ravi (c)".</p>
          <label>Team 1 line-up <span class="qs-count" data-count="a">0/11</span><textarea id="qsLineupA" rows="6" placeholder="One player per line"></textarea></label>
          <label>Team 2 line-up <span class="qs-count" data-count="b">0/11</span><textarea id="qsLineupB" rows="6" placeholder="One player per line"></textarea></label>
          <button class="qs-btn primary wide" type="submit">Create match and start scoring</button>
        </form>
        <form id="qsResume" class="qs-short qs-resume">
          <input id="qsResumeCode" maxlength="6" placeholder="Have a match code? e.g. K7P2QX" autocomplete="off" />
          <button class="qs-btn ghost" type="submit">Continue</button>
        </form>
        <p class="qs-foot">Scoring for your club? <a href="/signin">Sign in</a> to use your club's fixtures, player stats and alerts.</p>
      </section>`;
    const form = document.getElementById("qsGuest");
    const counts = () => {
      const a = lineupCount(document.getElementById("qsLineupA").value);
      const b = lineupCount(document.getElementById("qsLineupB").value);
      form.querySelector('[data-count="a"]').textContent = `${a}/11`;
      form.querySelector('[data-count="b"]').textContent = `${b}/11`;
      form.querySelector('[data-count="a"]').classList.toggle("ok", a >= 2 && a <= 11);
      form.querySelector('[data-count="b"]').classList.toggle("ok", b >= 2 && b <= 11);
    };
    form.addEventListener("input", counts);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        const res = await fetch("/api/guest/matches", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            team_a: document.getElementById("qsTeamA").value,
            team_b: document.getElementById("qsTeamB").value,
            overs: Number(document.getElementById("qsGuestOvers").value || 20),
            venue: document.getElementById("qsGuestVenue").value,
            lineup_a: cleanNames(document.getElementById("qsLineupA").value).join("\n"),
            lineup_b: cleanNames(document.getElementById("qsLineupB").value).join("\n"),
            roles: { club: parseRoles(document.getElementById("qsLineupA").value), opponent: parseRoles(document.getElementById("qsLineupB").value) },
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload.detail || "Couldn't create the match");
        try {
          localStorage.setItem(guestKey(payload.match_id), payload.code);
        } catch (e) {
          /* ignore */
        }
        location.href = `/score?match=${enc(payload.match_id)}`;
      } catch (e) {
        toast(e.message, "error");
      }
    });
    document.getElementById("qsResume").addEventListener("submit", async (event) => {
      event.preventDefault();
      const code = document.getElementById("qsResumeCode").value.trim().toUpperCase();
      if (!code) return;
      try {
        const res = await fetch(`/api/guest/resume?code=${enc(code)}`, { headers: { Accept: "application/json" } });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload.detail || "Code not found");
        location.href = `/score?match=${enc(payload.match_id)}&code=${enc(code)}`;
      } catch (e) {
        toast(e.message, "error");
      }
    });
  }

  async function load() {
    const [match, me] = await Promise.all([
      api("GET", URLS.state()),
      plan || guest ? Promise.resolve(null) : api("GET", "/api/subscription/me").catch(() => null),
    ]);
    const before = lastResult;
    data = match;
    if (editMode && !selectedEditInningsNumber) {
      const activeInnings = innings().find((inn) => inn.status === "Live" && !inningsOver(inn)) || innings().find((inn) => !inningsOver(inn));
      if (activeInnings) selectedEditInningsNumber = Number(activeInnings.inning_number);
    }
    if (me) plan = me.subscription;
    lastResult = String(data?.match?.result || "TBD");
    render();
    // HURRAY! the moment the match is won (not when an already finished match is opened)
    if (before !== null && /^tbd$/i.test(before) && !/^tbd$/i.test(lastResult) && window.ccCelebrateWin) {
      setTimeout(() => window.ccCelebrateWin(lastResult), 700);
    }
  }

  // ---------- recording a ball ----------
  function runsRotate(runs) {
    return runs % 2 === 1;
  }

  // Taps are queued and saved one after another, so fast scoring never loses a ball.
  // Oct 29 2026 (README "Balls are never lost"): before, a ball that couldn't be saved (no signal at the ground,
  // server restarting) was thrown away after a short message. Now it waits and is retried until it saves, the
  // waiting balls are kept in this phone's storage (they survive a reload), and every ball carries its own
  // client_id so a retry can never save the same ball twice.
  const queueKey = () => `qsQueue:${matchId}`;
  const queue = [];
  let pendingLegal = 0;
  let draining = false;
  let retryTimer = null;
  let retryDelay = 2000;
  let offline = false;
  let authProblem = "";
  // Dec 6 2026: balls the server refused, kept (with the reason) until the scorer retries or removes them
  const notSavedKey = () => `qsNotSaved:${matchId}`;
  const notSaved = [];

  function storeNotSaved() {
    try {
      if (notSaved.length) localStorage.setItem(notSavedKey(), JSON.stringify(notSaved));
      else localStorage.removeItem(notSavedKey());
    } catch (e) {
      /* storage blocked: kept in memory */
    }
    showNotSaved();
  }

  function showNotSaved() {
    let el = document.querySelector(".qs-notsaved");
    if (!notSaved.length) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement("div");
      el.className = "qs-notsaved";
      el.setAttribute("role", "alert");
      document.body.appendChild(el);
    }
    const first = notSaved[0];
    const what = `${first.payload.over_number - 1}.${first.payload.ball_number} ${first.payload.extras_type !== "none" ? first.payload.extras_type.replace("_", " ") : first.payload.wicket ? "W" : first.payload.runs_bat}`;
    el.innerHTML = `<strong>⚠️ ${notSaved.length} ball${notSaved.length === 1 ? "" : "s"} not saved</strong> <span>(${esc(what)}: ${esc(first.reason)})</span>
      <button type="button" data-notsaved="retry">Try again</button><button type="button" data-notsaved="drop">Remove</button>`;
  }

  document.addEventListener("click", (event) => {
    const act = event.target.closest("[data-notsaved]")?.dataset.notsaved;
    if (!act || !notSaved.length) return;
    const item = notSaved.shift();
    if (act === "retry") {
      queue.unshift({ payload: item.payload, legal: item.legal });
      storeQueue();
      drain();
    } else {
      const inn = innings().find((i) => i.inning_number === item.payload.innings_number);
      if (inn) unOptimistic(inn, item.payload);
      render();
    }
    storeNotSaved();
  });

  function restoreNotSaved() {
    try {
      const saved = JSON.parse(localStorage.getItem(notSavedKey()) || "[]") || [];
      const known = new Set(innings().flatMap((inn) => (inn.balls || []).map((b) => b.id)));
      saved.filter((item) => item?.payload && !known.has(item.payload.client_id)).forEach((item) => notSaved.push(item));
    } catch (e) {
      /* nothing kept */
    }
    storeNotSaved();
  }

  function storeQueue() {
    try {
      if (queue.length) localStorage.setItem(queueKey(), JSON.stringify(queue));
      else localStorage.removeItem(queueKey());
    } catch (e) {
      /* storage blocked: the queue still lives in memory */
    }
  }

  function restoreQueue() {
    let saved = [];
    try {
      saved = JSON.parse(localStorage.getItem(queueKey()) || "[]") || [];
    } catch (e) {
      saved = [];
    }
    if (!saved.length) return;
    const known = new Set(innings().flatMap((inn) => (inn.balls || []).map((b) => b.id)));
    saved
      .filter((item) => item && item.payload && !known.has(item.payload.client_id))
      .forEach((item) => {
        queue.push(item);
        const inn = innings().find((i) => i.inning_number === item.payload.innings_number);
        if (inn) optimistic(inn, item.payload, true);
      });
    storeQueue();
    if (queue.length) {
      toast(`${queue.length} ball${queue.length === 1 ? "" : "s"} from before still to save. Saving now…`);
      drain();
    }
  }

  function showPending() {
    let el = document.querySelector(".qs-pending");
    if (!el) {
      el = document.createElement("div");
      el.className = "qs-pending";
      document.body.appendChild(el);
    }
    const n = queue.length;
    el.hidden = !n && !draining;
    el.dataset.offline = offline ? "1" : "";
    el.hidden = el.hidden && !authProblem;
    el.textContent = authProblem
      ? `${authProblem} · ${n} ball${n === 1 ? "" : "s"} kept on this phone, they save after you sign in`
      : offline
      ? `No connection · ${n} ball${n === 1 ? "" : "s"} waiting, will save automatically`
      : `Saving ${n || 1} ball${n > 1 ? "s" : ""}…`;
  }

  function newClientId() {
    return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }

  async function drain() {
    if (draining) return;
    clearTimeout(retryTimer);
    draining = true;
    showPending();
    let stopped = false;
    try {
      while (queue.length) {
        const item = queue[0];
        try {
          await api("POST", URLS.ball(), item.payload);
        } catch (e) {
          if (!e.status || e.status >= 500 || e.status === 408 || e.status === 429) {
            // No connection or the server is busy / restarting: keep the ball and try again shortly.
            offline = true;
            stopped = true;
            retryTimer = setTimeout(drain, retryDelay);
            retryDelay = Math.min(retryDelay * 2, 15000);
            break;
          }
          if (e.status === 401 || e.status === 403) {
            // Dec 6 2026: signed out / no longer allowed - keep every waiting ball and say so (they save after signing in)
            authProblem = e.message || "Sign in again to save the waiting balls.";
            stopped = true;
            break;
          }
          // Dec 6 2026 (Amit: "one dot ball was silently lost"): the server said no (e.g. the innings is over). The
          // ball is kept in "not saved" with the reason, on screen until the scorer retries or removes it.
          notSaved.push({ ...item, reason: e.message || "The server didn't accept it." });
          storeNotSaved();
        }
        offline = false;
        retryDelay = 2000;
        queue.shift();
        storeQueue();
        if (item.legal) pendingLegal = Math.max(0, pendingLegal - 1);
        showPending();
      }
      if (!stopped) await load().catch(() => {});
    } finally {
      draining = false;
      showPending();
    }
  }

  window.addEventListener("online", () => {
    if (queue.length) drain();
  });

  function record(ball) {
    if (pendingShot && (ball.shot_x === undefined || ball.shot_x === null)) {
      ball = { ...ball, shot_x: pendingShot.x, shot_y: pendingShot.y };
    }
    if (ball.extras_type === "wide") ball = { ...ball, shot_x: null, shot_y: null };
    const usedShot = () => {
      // the mark goes with this ball only once the ball is taken (a refused tap keeps it for the retry)
      if (!pendingShot) return;
      pendingShot = null;
      paintShotBox();
    };
    if (busy) {
      // Undo or a fix is still saving: a ball now would be saved before it and the undo could remove the wrong ball
      // (Oct 31 test: an undone 6 came back). Dec 6 2026 (Amit: "one dot ball was silently lost"): the tap is no
      // longer refused - it is held and added the moment the undo / fix has saved.
      held.push(ball);
      usedShot();
      toast("Got it - it's added as soon as the last change has saved.");
      return true;
    }
    const inn = currentInnings();
    const p = players(inn);
    const retiredOut = ball.wicket_type === "retired_out";
    if (!p.striker) {
      toast("Pick the striker first.", "error");
      return false;
    }
    if (!p.bowler && !retiredOut) {
      toast("Pick the striker and bowler first.", "error");
      return false;
    }
    const legal = legalBalls(inn) + pendingLegal;
    const isLegal = !["wide", "no_ball", "retired_out"].includes(ball.extras_type || "none");
    if (inningsOver(inn)) {
      toast("This innings is over. To change the last ball, tap Undo.", "error");
      return false;
    }
    if (needsNewBowler(inn, p.bowler)) {
      // Oct 29 2026: closing "Who bowls next?" let the same bowler bowl the next over (GT match, ball 2.1).
      toast("New over: pick the next bowler first.", "error");
      askBowler("", true);
      return false;
    }
    const payload = {
      innings_number: inn.inning_number,
      over_number: Math.floor(legal / 6) + 1,
      ball_number: (legal % 6) + 1,
      striker: p.striker,
      non_striker: p.nonStriker,
      bowler: retiredOut ? "" : p.bowler,
      runs_bat: ball.runs_bat || 0,
      extras_type: ball.extras_type || "none",
      extras_runs: ball.extras_runs || 0,
      wicket: Boolean(ball.wicket) && !retiredOut,
      wicket_type: ball.wicket_type || "",
      wicket_player: ball.wicket_player || "",
      fielder: ball.fielder || "",
      commentary: ball.commentary || "",
      client_id: newClientId(),
      new_batter: ball.new_batter || "",
      shot_x: ball.shot_x ?? null,
      shot_y: ball.shot_y ?? null,
    };
    // Strike rotation, worked out straight away
    let { striker, nonStriker, bowler } = p;
    if (runsRotate(ranRuns(ball))) [striker, nonStriker] = [nonStriker, striker];
    const overDone = isLegal && (legal + 1) % 6 === 0;
    if (overDone) [striker, nonStriker] = [nonStriker, striker];
    if (ball.wicket || retiredOut) {
      if (ball.wicket_player === nonStriker) nonStriker = ball.new_batter || "";
      else striker = ball.new_batter || "";
    }
    saveLocal(inn.inning_number, { ...loadLocal(inn.inning_number), striker, nonStriker, bowler, setup: true });
    if (isLegal) pendingLegal += 1;
    queue.push({ payload, legal: isLegal });
    usedShot();
    storeQueue();
    const row = (inn.summary?.batting || []).find((b) => b.player_name === payload.striker) || {};
    const runsBefore = Number(row.runs || 0);
    const bySelf = !["bye", "leg_bye", "wide"].includes(payload.extras_type);
    optimistic(inn, payload);
    drain();
    if (window.ccCelebrateBall) {
      window.ccCelebrateBall(payload, runsBefore, runsBefore + (bySelf ? payload.runs_bat || 0 : 0), Number(row.balls || 0) + (payload.extras_type === "wide" ? 0 : 1));
    }
    const oversLimit = Number(inn.overs_limit || 20);
    // No "next bowler" when this ball ended the innings: target passed or all out.
    const first = innings()[0];
    const target = inn.inning_number === 2 && first ? Number(first.summary?.runs || 0) + 1 : null;
    const battingSide = battingRoster(inn);
    const allOut = battingSide.length >= 2 && wicketsForAllOut(inn) >= Math.min(10, battingSide.length - 1);
    const won = target != null && Number(inn.summary?.runs || 0) >= target;
    if (overDone && legal + 1 < oversLimit * 6 && !won && !allOut) {
      const overBalls = (inn.balls || []).filter((b) => Number(b.over_number) === payload.over_number);
      const overRuns = overBalls.reduce((sum, b) => sum + Number(b.runs_bat || 0) + Number(b.extras_runs || 0), 0);
      const overWkts = overBalls.filter((b) => b.wicket && String(b.wicket_type || "").toLowerCase() !== "retired_out").length;
      askBowler(`Over ${payload.over_number} done: ${overRuns} run${overRuns === 1 ? "" : "s"}${overWkts ? `, ${overWkts} wicket${overWkts === 1 ? "" : "s"}` : ""}${overRuns === 0 && !overWkts ? " · maiden!" : ""}`, true);
    }
    return true;
  }

  // An over has just ended and the bowler for the next ball is still the one who bowled it.
  function needsNewBowler(inn, bowler) {
    const legal = legalBalls(inn);
    if (!legal || legal % 6 !== 0) return false;
    const balls = inn.balls || [];
    const lastLegal = [...balls].reverse().find((b) => !["wide", "no_ball", "retired_out"].includes(b.extras_type));
    const afterOver = balls.slice(balls.lastIndexOf(lastLegal) + 1); // wides / no balls already in the new over
    if (afterOver.some((b) => b.bowler && b.bowler !== lastLegal.bowler)) return false;
    return Boolean(lastLegal && bowler && lastLegal.bowler === bowler);
  }

  function wicketsForAllOut(inn) {
    return (inn.balls || []).filter(
      (ball) =>
        ball.wicket &&
        ball.wicket_player &&
        String(ball.wicket_type || "").toLowerCase() !== "retired_out"
    ).length;
  }

  // All out, overs used up, or target passed: no more balls (the server checks too).
  function inningsOver(inn) {
    const sum = inn.summary || {};
    const side = battingRoster(inn);
    const allOutAt = side.length >= 2 ? Math.min(10, side.length - 1) : 10;
    if (wicketsForAllOut(inn) >= allOutAt) return true;
    if (legalBalls(inn) >= Number(inn.overs_limit || 20) * 6) return true;
    const first = innings()[0];
    return inn.inning_number === 2 && first && (first.balls || []).length > 0 && Number(sum.runs || 0) > Number(first.summary?.runs || 0);
  }

  // Runs the batters ran on a ball (decides strike rotation)
  function ranRuns(ball) {
    return (
      (ball.runs_bat || 0) +
      (["bye", "leg_bye"].includes(ball.extras_type) ? ball.extras_runs || 0 : 0) +
      (ball.extras_type === "wide" ? Math.max(0, (ball.extras_runs || 1) - 1) : 0)
    );
  }

  // Show the ball on screen right away (the server copy replaces it when saving finishes)
  function optimistic(inn, payload) {
    inn.balls = [...(inn.balls || []), { ...payload, id: `local-${payload.client_id || Date.now()}` }];
    const sum = inn.summary || (inn.summary = {});
    const extra = payload.extras_type !== "none" ? payload.extras_runs || 0 : 0;
    sum.runs = (sum.runs || 0) + (payload.runs_bat || 0) + extra;
    if (payload.wicket && String(payload.wicket_type || "").toLowerCase() !== "retired_out") {
      sum.wickets = (sum.wickets || 0) + 1;
    }
    const batter = (sum.batting || []).find((b) => b.player_name === payload.striker);
    if (batter && !["wide", "retired_out"].includes(payload.extras_type)) {
      batter.runs = (batter.runs || 0) + (["bye", "leg_bye"].includes(payload.extras_type) ? 0 : payload.runs_bat || 0);
      batter.balls = (batter.balls || 0) + 1;
    }
    pendingLegal = Math.max(0, pendingLegal); // legalBalls() now counts the optimistic ball
    if (!["wide", "no_ball", "retired_out"].includes(payload.extras_type)) pendingLegal = Math.max(0, pendingLegal - 1);
    render();
  }

  // Nov 23 2026 (Dhruvika: "if we require to undo then it delays as it inserts every ball from queue and then it
  // does undo due to which the game has to be stopped"): a ball still waiting in the queue is simply taken back here,
  // at once, without asking the server; only a ball already saved (or being saved) needs the server - Undo then
  // waits for that one save by itself instead of asking the scorer to wait. README "Fast ball-by-ball saving".
  function unOptimistic(inn, payload) {
    const localId = `local-${payload.client_id || ""}`;
    const at = (inn.balls || []).map((b) => b.id).lastIndexOf(localId);
    if (at >= 0) inn.balls = inn.balls.filter((_, i) => i !== at);
    const sum = inn.summary || (inn.summary = {});
    const extra = payload.extras_type !== "none" ? payload.extras_runs || 0 : 0;
    sum.runs = Math.max(0, (sum.runs || 0) - (payload.runs_bat || 0) - extra);
    if (payload.wicket && String(payload.wicket_type || "").toLowerCase() !== "retired_out") {
      sum.wickets = Math.max(0, (sum.wickets || 0) - 1);
    }
    const batter = (sum.batting || []).find((b) => b.player_name === payload.striker);
    if (batter && !["wide", "retired_out"].includes(payload.extras_type)) {
      batter.runs = Math.max(0, (batter.runs || 0) - (["bye", "leg_bye"].includes(payload.extras_type) ? 0 : payload.runs_bat || 0));
      batter.balls = Math.max(0, (batter.balls || 0) - 1);
    }
  }

  async function waitForQueue(ms = 90000) {
    const until = Date.now() + ms;
    while ((queue.length || draining) && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return !queue.length && !draining;
  }

  async function undo() {
    if (!guest && !data.can_edit_scorebook) return toast("Only a captain, club admin, or superadmin can edit saved balls.");
    if (queue.length > (draining ? 1 : 0)) {
      // the last tapped ball hasn't been sent yet: take it back straight away
      const item = queue.pop();
      storeQueue();
      const inn = innings().find((i) => i.inning_number === item.payload.innings_number) || currentInnings();
      unOptimistic(inn, item.payload);
      saveLocal(inn.inning_number, {
        ...loadLocal(inn.inning_number),
        striker: item.payload.striker,
        nonStriker: item.payload.non_striker,
        bowler: item.payload.bowler || loadLocal(inn.inning_number).bowler,
        setup: true,
      });
      showPending();
      render();
      toast("Last ball removed.");
      return;
    }
    if (queue.length || draining) {
      if (busy) return;
      toast("Undoing…");
      if (!(await waitForQueue())) return toast("Still saving - check the connection, then tap Undo again.", "error");
      await load().catch(() => {});
    }
    if (editMode) {
      const inn = currentInnings();
      const query = `&innings_number=${encodeURIComponent(inn.inning_number)}`;
      return removeBall(inn, null, query);
    }
    return removeBall(currentInnings());
  }

  async function removeBall(inn, ball = null, extraQuery = "") {
    if (busy) return;
    busy = true;
    try {
      const removed = ball || (inn.balls || [])[(inn.balls || []).length - 1];
      let url = URLS.ball();
      if (editMode) {
        url += `&innings_number=${encodeURIComponent(inn.inning_number)}`;
        if (ball?.id) url += `&ball_id=${encodeURIComponent(ball.id)}`;
      } else if (extraQuery) {
        url += extraQuery;
      }
      await api("DELETE", url);
      await load();
      if (removed) {
        saveLocal(inn.inning_number, {
          ...loadLocal(inn.inning_number),
          striker: removed.striker,
          nonStriker: removed.non_striker,
          bowler: removed.bowler,
          setup: true,
        });
      }
      render();
      toast("Last ball removed.");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      busy = false;
      releaseHeld();
    }
  }

  // ---------- pop-ups (README "Easier live scoring": tap a name or a choice and it saves) ----------
  function openModal(title, bodyHtml, onOk) {
    modalTitle.textContent = title;
    modalBody.innerHTML = bodyHtml;
    modal.hidden = false;
    const ok = modal.querySelector("[data-modal-ok]");
    const cancel = modal.querySelector("[data-modal-cancel]");
    ok.hidden = false;
    const close = () => {
      modal.hidden = true;
      ok.onclick = null;
      cancel.onclick = null;
    };
    ok.onclick = async () => {
      const keep = await onOk();
      if (keep !== false) close();
    };
    cancel.onclick = close;
    const first = modalBody.querySelector("input, select");
    if (first) setTimeout(() => first.focus(), 50);
  }

  // A pop-up without a Save button: tapping a choice does the job. onTap(target, close) gets every tap inside it.
  function openSheet(title, bodyHtml, onTap) {
    modalTitle.textContent = title;
    modalBody.innerHTML = bodyHtml;
    modal.hidden = false;
    modal.classList.add("qs-sheet");
    const ok = modal.querySelector("[data-modal-ok]");
    const cancel = modal.querySelector("[data-modal-cancel]");
    ok.hidden = true;
    const close = () => {
      modal.hidden = true;
      modal.classList.remove("qs-sheet");
      ok.hidden = false;
      cancel.onclick = null;
      modalBody.onclick = null;
      modalBody.onkeydown = null;
    };
    cancel.onclick = close;
    modalBody.onclick = (event) => onTap(event.target, close);
    // Enter in a "Someone else?" box works like its OK button
    modalBody.onkeydown = (event) => {
      if (event.key !== "Enter" || !event.target.matches("input")) return;
      event.preventDefault();
      event.target.parentElement.querySelector("[data-other]")?.click();
    };
    return close;
  }

  // Big name buttons. taken = names shown greyed out; sub = small text under a name; selected = highlighted name.
  function chipList(names, attrs = "", taken = [], sub = {}, selected = "") {
    const skip = new Set((taken || []).filter(Boolean));
    if (!names.length) return "";
    return `<div class="qs-chips">${names
      .map(
        (n) =>
          `<button type="button" class="qs-chip${n === selected ? " on" : ""}" data-name="${esc(n)}" ${attrs}${skip.has(n) ? " disabled" : ""}>${esc(n)}${
            sub[n] ? `<small>${esc(sub[n])}</small>` : ""
          }</button>`
      )
      .join("")}</div>`;
  }

  // "Someone else?" for a player who isn't in the line-up
  function otherName(id, placeholder, open = false) {
    return `<details class="qs-other"${open ? " open" : ""}><summary>${open ? "Type the name" : "Someone else?"}</summary>
      <div class="qs-short"><input id="${id}" placeholder="${esc(placeholder)}" autocomplete="off" /><button type="button" class="qs-btn primary" data-other="${id}">OK</button></div></details>`;
  }

  // The name chosen by a tap: a name button, or the OK next to a typed name
  function tappedName(target) {
    const chip = target.closest("[data-name]");
    if (chip && !chip.disabled) return chip.dataset.name;
    const other = target.closest("[data-other]");
    if (other) return (document.getElementById(other.dataset.other)?.value || "").trim();
    return "";
  }

  // "✎ Edit names & teams" (Nov 2 2026, Amit): who batted first, a player's name everywhere (or two spellings
  // joined), the bowler of an over. Captains, club admins and superadmins (POST /api/matches/{id}/scorebook/edit).
  function editMatchControl() {
    const scored = innings().some((inn) => (inn.balls || []).length);
    return !guest && data?.can_edit_scorebook && scored
      ? `<button type="button" class="qs-btn ghost wide" data-act="edit-match">✎ Edit names &amp; teams</button>`
      : "";
  }

  function openEditMatch() {
    const m = data.match;
    const clubName = data.club?.name || m.club_name;
    const list = innings();
    const allNames = () => {
      const names = new Set();
      list.forEach((inn) => (inn.balls || []).forEach((b) => ["striker", "non_striker", "bowler", "fielder", "wicket_player"].forEach((k) => b[k] && names.add(b[k]))));
      ["club", "opponent"].forEach((side) => ((data.lineups || {})[side] || []).forEach((n) => names.add(n)));
      return [...names].sort((a, b) => a.localeCompare(b));
    };
    const send = async (body, close) => {
      try {
        const res = await api("POST", `/api/matches/${enc(matchId)}/scorebook/edit`, body);
        close();
        if (body.action === "rename") {
          list.forEach((inn) => {
            const local = loadLocal(inn.inning_number);
            const fix = (n) => (String(n || "").toLowerCase() === body.from_name.toLowerCase() ? body.to_name : n);
            if (local && local.setup) saveLocal(inn.inning_number, { ...local, striker: fix(local.striker), nonStriker: fix(local.nonStriker), bowler: fix(local.bowler) });
          });
        }
        toast(`${res.message || "Saved"} ✓`);
        await load();
      } catch (e) {
        toast(e.message, "error");
      }
    };
    const first = list[0] || {};
    const step = { name: "menu", from: "", innings: currentInnings()?.inning_number || 1, over: 0 };
    const draw = () => {
      if (step.name === "menu") {
        modalTitle.textContent = "Edit match";
        modalBody.innerHTML = `<p class="qs-sheet-note">Fix mistakes in this match. Everyone sees the change straight away.</p>
          <div class="qs-chips big">
            <button type="button" class="qs-chip" data-edit="teams">Who batted first?<small>now: ${esc(first.batting_team || "–")}</small></button>
            <button type="button" class="qs-chip" data-edit="rename">Fix a player's name<small>or join two spellings</small></button>
            <button type="button" class="qs-chip" data-edit="over">Change the bowler of an over</button>
          </div>`;
      } else if (step.name === "teams") {
        modalTitle.textContent = "Who batted first?";
        modalBody.innerHTML = `<p class="qs-sheet-note">The other team batted second.</p>
          <div class="qs-chips big"><button type="button" class="qs-chip${first.batting_team === clubName ? " on" : ""}" data-bat="club">${esc(clubName)}</button>
          <button type="button" class="qs-chip${first.batting_team === m.opponent ? " on" : ""}" data-bat="opponent">${esc(m.opponent)}</button></div>`;
      } else if (step.name === "rename") {
        modalTitle.textContent = "Which name is wrong?";
        modalBody.innerHTML = chipList(allNames());
      } else if (step.name === "rename-to") {
        modalTitle.textContent = `Change "${step.from}" to…`;
        modalBody.innerHTML = `<p class="qs-sheet-note">Tap the right name if the player is already listed (the two spellings become one), or type it.</p>
          ${chipList(allNames().filter((n) => n !== step.from))}${otherName("qsRenameTo", "Right name", true)}`;
      } else if (step.name === "over") {
        const inn = list.find((i) => i.inning_number === step.innings) || {};
        const overs = [];
        (inn.balls || []).forEach((b) => {
          const o = Number(b.over_number);
          if (!overs.some((x) => x.n === o)) overs.push({ n: o, bowler: b.bowler });
        });
        modalTitle.textContent = "Which over?";
        modalBody.innerHTML = `${list.filter((i) => (i.balls || []).length).length > 1 ? `<div class="qs-chips">${list.filter((i) => (i.balls || []).length).map((i) => `<button type="button" class="qs-chip${i.inning_number === step.innings ? " on" : ""}" data-inn="${i.inning_number}">${esc(i.batting_team)} batting</button>`).join("")}</div>` : ""}
          ${overs.length ? `<div class="qs-chips">${overs.map((o) => `<button type="button" class="qs-chip" data-over="${o.n}">Over ${o.n}<small>${esc(o.bowler || "–")}</small></button>`).join("")}</div>` : '<p class="qs-muted">No balls yet in this innings.</p>'}`;
      } else if (step.name === "over-bowler") {
        const inn = list.find((i) => i.inning_number === step.innings) || {};
        modalTitle.textContent = `Over ${step.over} was bowled by…`;
        modalBody.innerHTML = `${chipList(bowlingRoster(inn))}${otherName("qsOverBowler", "Bowler's name", bowlingRoster(inn).length === 0)}`;
      }
    };
    openSheet("Edit match", "", (target, close) => {
      const edit = target.closest("[data-edit]")?.dataset.edit;
      if (edit) {
        step.name = edit;
        return draw();
      }
      if (step.name === "teams") {
        const bat = target.closest("[data-bat]")?.dataset.bat;
        if (bat) send({ action: "teams", innings_number: 1, batting: bat }, close);
        return;
      }
      if (step.name === "rename") {
        const name = tappedName(target);
        if (name) {
          step.from = name;
          step.name = "rename-to";
          draw();
        }
        return;
      }
      if (step.name === "rename-to") {
        const name = tappedName(target);
        if (name && name !== step.from) send({ action: "rename", from_name: step.from, to_name: name }, close);
        return;
      }
      if (step.name === "over") {
        const inn = target.closest("[data-inn]")?.dataset.inn;
        if (inn) {
          step.innings = Number(inn);
          return draw();
        }
        const over = target.closest("[data-over]")?.dataset.over;
        if (over) {
          step.over = Number(over);
          step.name = "over-bowler";
          draw();
        }
        return;
      }
      if (step.name === "over-bowler") {
        const name = tappedName(target);
        if (name) send({ action: "over_bowler", innings_number: step.innings, over_number: step.over, bowler: name }, close);
      }
    });
    draw();
  }

  function bowlingRoster(inn) {
    return rosterFor(battingIsClub(inn) ? "opp" : "club");
  }
  function battingRoster(inn) {
    return rosterFor(battingIsClub(inn) ? "club" : "opp");
  }

  // Next bowler: one tap. afterOver = the over just ended, so the same bowler can't continue.
  function askBowler(note = "", afterOver = false) {
    const inn = currentInnings();
    const p = players(inn);
    const figures = {};
    (inn.summary?.bowling || []).forEach((b) => {
      figures[b.player_name] = `${b.overs || "0.0"}-${b.maidens || 0}-${b.runs_conceded || 0}-${b.wickets || 0}`;
    });
    const list = bowlingRoster(inn);
    openSheet(
      "Who bowls next?",
      `${note ? `<p class="qs-sheet-note">${esc(note)}</p>` : ""}
       ${chipList(list, "", afterOver ? [p.bowler] : [], figures, afterOver ? "" : p.bowler)}
       ${otherName("qsNewBowler", "Bowler's name", list.length === 0)}
       ${afterOver ? '<p class="qs-muted">The same bowler can\'t bowl two overs in a row.</p>' : ""}`,
      (target, close) => {
        const name = tappedName(target);
        if (!name) return;
        close();
        const now = currentInnings();
        const q = players(now);
        saveLocal(now.inning_number, { ...loadLocal(now.inning_number), striker: q.striker, nonStriker: q.nonStriker, bowler: name, setup: true });
        render();
      }
    );
  }

  // Wicket in 2-3 taps: How out -> (fielder, and for a run out who / runs) -> next batter.
  function askWicket(preset = "", fielder = "", runsDone = 0, editBall = null, deliveryExtras = null) {
    const inn = currentInnings();
    const p = editBall
      ? { striker: editBall.striker, nonStriker: editBall.non_striker, bowler: editBall.bowler }
      : players(inn);
    const batted = new Set((inn.summary?.batting || [])
      .filter((b) => String(b.status || "").toLowerCase() !== "not_batted" || Number(b.runs) > 0 || Number(b.balls) > 0)
      .map((b) => b.player_name));
    const retiredOutAvailable = new Set();
    (inn.balls || []).forEach((ball) => {
      [ball.striker, ball.non_striker].filter(Boolean).forEach((name) => retiredOutAvailable.delete(name));
      if (ball.new_batter) retiredOutAvailable.delete(ball.new_batter);
      if (String(ball.wicket_type || "").toLowerCase() === "retired_out" && ball.wicket_player) {
        retiredOutAvailable.add(ball.wicket_player);
      }
    });
    const retiredOutReturns = new Set(retiredOutAvailable);
    const remaining = battingRoster(inn).filter(
      (n) => n !== p.striker && n !== p.nonStriker && (!batted.has(n) || retiredOutAvailable.has(n))
    );
    const battingSide = battingIsClub(inn) ? "club" : "opponent";
    const fieldingSide = battingSide === "club" ? "opponent" : "club";
    const keeper = rolesOf(fieldingSide).keeper || "";
    const fielders = bowlingRoster(inn);
    const nextTags = Object.fromEntries(
      remaining
        .map((n) => [
          n,
          [roleTags(n, battingSide), retiredOutReturns.has(n) ? "return · retired out" : ""].filter(Boolean).join(" · "),
        ])
        .filter(([, t]) => t)
    );
    const HOW = [
      ["bowled", "Bowled"],
      ["caught", "Caught"],
      ["lbw", "LBW"],
      ["run_out", "Run out"],
      ["retired_out", "Retired out"],
      ["stumped", "Stumped"],
      ["hit_wicket", "Hit wicket"],
    ];
    const needsFielder = (how) => ["caught", "run_out", "stumped"].includes(how);
    const retiredOut = (how) => how === "retired_out";
    const w = {
      how: preset,
      out: editBall?.wicket_player || p.striker,
      fielder: fielder || editBall?.fielder || "",
      runs: Number(runsDone) || 0,
    };
    let step = !preset ? "how" : retiredOut(preset) ? "retired" : needsFielder(preset) && !fielder ? "fielder" : "batter";

    const draw = () => {
      const howLabel = (HOW.find(([v]) => v === w.how) || [])[1] || "";
      if (step === "how") {
        modalTitle.textContent = "Wicket or retirement?";
        modalBody.innerHTML = `<p class="qs-sheet-note">${esc(p.striker)} on strike${p.bowler ? ` · ${esc(p.bowler)} bowling` : ""}</p>
          <div class="qs-chips big">${HOW.map(([v, l]) => `<button type="button" class="qs-chip" data-how="${v}">${l}</button>`).join("")}</div>`;
      } else if (step === "retired") {
        modalTitle.textContent = "Who retired out?";
        modalBody.innerHTML = `<p class="qs-sheet-note">This is not a wicket. The batter is temporarily retired and can return later. No run or ball faced is added.</p>
          <div class="qs-chips">${[
            [p.striker, "striker"],
            [p.nonStriker, "non-striker"],
          ]
            .filter(([name]) => name)
            .map(([name, role]) => `<button type="button" class="qs-chip${w.out === name ? " on" : ""}" data-retired-player="${esc(name)}">${esc(name)}<small>${role}</small></button>`)
            .join("")}</div>`;
      } else if (step === "fielder") {
        modalTitle.textContent = w.how === "caught" ? "Caught by?" : w.how === "stumped" ? "Stumped by?" : "Run out";
        const runOut =
          w.how === "run_out"
            ? `<p class="qs-step">Who is out?</p>
               <div class="qs-chips">${[
                 [p.striker, "striker"],
                 [p.nonStriker, "non-striker"],
               ]
                 .filter(([n]) => n)
                 .map(([n, role]) => `<button type="button" class="qs-chip${w.out === n ? " on" : ""}" data-out="${esc(n)}">${esc(n)}<small>${role}</small></button>`)
                 .join("")}</div>
               <p class="qs-step">Runs completed before the run out</p>
               <div class="qs-chips">${[0, 1, 2, 3].map((r) => `<button type="button" class="qs-chip${w.runs === r ? " on" : ""}" data-wruns="${r}">${r}</button>`).join("")}</div>
               <p class="qs-step">Fielder</p>`
            : "";
        const sub = {};
        fielders.forEach((n) => {
          const t = roleTags(n, fieldingSide);
          if (t) sub[n] = t;
        });
        if (p.bowler) sub[p.bowler] = sub[p.bowler] ? `${sub[p.bowler]} · bowler` : "bowler";
        // Stumped: the wicket keeper first (and caught: keeper second, after the bowler for c & b)
        const order = w.how === "stumped" && keeper ? [keeper, ...fielders.filter((n) => n !== keeper)] : fielders;
        modalBody.innerHTML = `${runOut}${chipList(order, "", [], sub)}${otherName("qsFielderOther", "Fielder's name", fielders.length === 0)}
          <button type="button" class="qs-btn ghost wide" data-skip-fielder>Don't know · skip</button>`;
      } else {
        modalTitle.textContent = "Next batter in";
        modalBody.innerHTML = `<p class="qs-sheet-note">${esc(w.out)} ${esc(howLabel.toLowerCase())}${w.fielder ? ` · ${esc(w.fielder)}` : ""}</p>
          ${retiredOutAvailable.size ? '<p class="qs-muted">A retired-out batter can return with their existing runs and balls.</p>' : ""}
          ${chipList(remaining, "", [], nextTags)}
          ${otherName("qsNewBat", "Next batter's name", remaining.length === 0)}
          <button type="button" class="qs-btn ghost wide" data-no-batter>No more batters (all out)</button>`;
      }
    };

    const finish = async (close, newBatter) => {
      close();
      const isRetiredOut = retiredOut(w.how);
      const extrasType = isRetiredOut ? "retired_out" : deliveryExtras?.extras_type || (editBall?.extras_type === "retired_out" ? "none" : editBall?.extras_type) || "none";
      const baseExtras = Number(deliveryExtras?.extras_runs ?? (extrasType === "wide" ? 1 : editBall?.extras_runs || 0));
      const runOutRuns = w.how === "run_out" ? w.runs : 0;
      const extrasRuns = isRetiredOut ? 0 : extrasType === "wide" ? baseExtras + runOutRuns : baseExtras;
      const runsBat = !isRetiredOut && w.how === "run_out" && extrasType !== "wide" ? runOutRuns : 0;
      if (editBall) {
        return saveFix(inn, editBall, {
          runs_bat: runsBat,
          extras_type: extrasType,
          extras_runs: extrasRuns,
          wicket: !isRetiredOut,
          wicket_type: w.how,
          wicket_player: w.out,
          fielder: w.fielder,
          new_batter: newBatter,
        }, false);
      }
      await record({
        wicket: true,
        wicket_type: w.how,
        wicket_player: w.out,
        fielder: w.fielder,
        runs_bat: runsBat,
        extras_type: extrasType,
        extras_runs: extrasRuns,
        new_batter: newBatter,
      });
    };

    openSheet("Wicket or retirement?", "", (target, close) => {
      const how = target.closest("[data-how]")?.dataset.how;
      if (how) {
        w.how = how;
        w.out = p.striker;
        step = retiredOut(how) ? "retired" : needsFielder(how) ? "fielder" : "batter";
        return draw();
      }
      if (step === "retired") {
        const out = target.closest("[data-retired-player]")?.dataset.retiredPlayer;
        if (!out) return;
        w.out = out;
        step = "batter";
        return draw();
      }
      if (step === "fielder") {
        const out = target.closest("[data-out]")?.dataset.out;
        if (out) {
          w.out = out;
          return draw();
        }
        const runs = target.closest("[data-wruns]")?.dataset.wruns;
        if (runs != null) {
          w.runs = Number(runs);
          return draw();
        }
        if (target.closest("[data-skip-fielder]")) {
          w.fielder = "";
          step = "batter";
          return draw();
        }
        const name = tappedName(target);
        if (name) {
          w.fielder = name;
          step = "batter";
          return draw();
        }
        return;
      }
      if (step === "batter") {
        if (target.closest("[data-no-batter]")) return finish(close, "");
        const name = tappedName(target);
        if (name) return finish(close, name);
      }
    });
    draw();
  }

  // Choose the runs for each extra, or record a run out on a wide/no-ball delivery.
  function askExtra(type) {
    const labels = { wide: "Wide", no_ball: "No ball", bye: "Byes", leg_bye: "Leg byes" };
    const wide = type === "wide";
    const nb = type === "no_ball";
    const options = wide ? [0, 1, 2, 3, 4] : nb ? [0, 1, 2, 3, 4, 6] : [1, 2, 3, 4];
    openSheet(
      nb ? "No ball · runs off the bat?" : wide ? "Wide · total runs?" : `${labels[type]} · how many?`,
      `<div class="qs-chips big">${options.map((n) => `<button type="button" class="qs-chip" data-x="${n}">${wide ? (n ? `Wide +${n}` : "Wide") : nb ? (n ? `+${n}` : "No runs") : n}</button>`).join("")}</div>
       ${nb ? '<p class="qs-muted">1 no-ball run is added by itself.</p>' : ""}
       ${wide || nb ? '<button type="button" class="qs-btn ghost wide" data-x-runout>Run out on this delivery</button>' : ""}`,
      (target, close) => {
        if (target.closest("[data-x-runout]")) {
          close();
          return askWicket("run_out", "", 0, null, { extras_type: type, extras_runs: 1 });
        }
        const chip = target.closest("[data-x]");
        if (!chip) return;
        close();
        const n = Number(chip.dataset.x);
        if (wide) return record({ extras_type: "wide", extras_runs: 1 + n });
        if (nb) record({ extras_type: "no_ball", extras_runs: 1, runs_bat: n });
        else record({ extras_type: type, extras_runs: n });
      }
    );
  }

  // Every over of the innings, newest first; tap a ball to fix it.
  function showAllOvers() {
    const inn = currentInnings();
    const balls = inn.balls || [];
    const overOf = overNumbers(balls);
    const overs = [];
    balls.forEach((b) => {
      const n = overOf.get(b);
      (overs[n] = overs[n] || []).push(b);
    });
    const rows = overs
      .map((list, n) => {
        if (!list) return "";
        const runs = list.reduce((sum, b) => sum + Number(b.runs_bat || 0) + Number(b.extras_runs || 0), 0);
        const wkts = list.filter((b) => b.wicket && String(b.wicket_type || "").toLowerCase() !== "retired_out").length;
        return `<div class="qs-over-row"><div class="qs-over-row-head"><b>Over ${n + 1}</b><span>${esc(list[0].bowler || "")} · ${runs} run${runs === 1 ? "" : "s"}${wkts ? `, ${wkts} wkt${wkts === 1 ? "" : "s"}` : ""}</span></div>
          <div class="qs-over">${list.map(ballButton).join("")}</div></div>`;
      })
      .reverse()
      .join("");
    openSheet(`${inn.batting_team || "Innings"} · all overs`, `<div class="qs-all-overs">${rows}</div><p class="qs-muted">Tap a ball to fix it.</p>`, (target, close) => {
      const fix = target.closest("[data-fix]");
      if (!fix) return;
      close();
      askFix(fix.dataset.fix);
    });
  }

  // Fix any ball already scored: tap it in "This over".
  const FIX_CHOICES = [
    ["0", { runs_bat: 0 }],
    ["1", { runs_bat: 1 }],
    ["2", { runs_bat: 2 }],
    ["3", { runs_bat: 3 }],
    ["4", { runs_bat: 4 }],
    ["6", { runs_bat: 6 }],
    ["Wd", { extras_type: "wide", extras_runs: 1 }],
    ["2 wd", { extras_type: "wide", extras_runs: 2 }],
    ["3 wd", { extras_type: "wide", extras_runs: 3 }],
    ["4 wd", { extras_type: "wide", extras_runs: 4 }],
    ["5 wd", { extras_type: "wide", extras_runs: 5 }],
    ["Nb", { extras_type: "no_ball", extras_runs: 1, runs_bat: 0 }],
    ["Nb +1", { extras_type: "no_ball", extras_runs: 1, runs_bat: 1 }],
    ["Nb +2", { extras_type: "no_ball", extras_runs: 1, runs_bat: 2 }],
    ["Nb +3", { extras_type: "no_ball", extras_runs: 1, runs_bat: 3 }],
    ["Nb +4", { extras_type: "no_ball", extras_runs: 1, runs_bat: 4 }],
    ["Nb +6", { extras_type: "no_ball", extras_runs: 1, runs_bat: 6 }],
    ["1 bye", { extras_type: "bye", extras_runs: 1 }],
    ["4 byes", { extras_type: "bye", extras_runs: 4 }],
    ["1 lb", { extras_type: "leg_bye", extras_runs: 1 }],
    ["4 lb", { extras_type: "leg_bye", extras_runs: 4 }],
  ];

  function ballText(b) {
    if (String(b.wicket_type || "").toLowerCase() === "retired_out") return "retired out";
    if (b.wicket) return `wicket (${String(b.wicket_type || "out").replace("_", " ")})`;
    if (b.extras_type === "wide") return `${b.extras_runs || 1} wide`;
    if (b.extras_type === "no_ball") return `no ball${b.runs_bat ? ` +${b.runs_bat}` : ""}`;
    if (b.extras_type === "bye") return `${b.extras_runs} bye${b.extras_runs === 1 ? "" : "s"}`;
    if (b.extras_type === "leg_bye") return `${b.extras_runs} leg bye${b.extras_runs === 1 ? "" : "s"}`;
    return `${b.runs_bat || 0} run${b.runs_bat === 1 ? "" : "s"}`;
  }

  function askFix(ballId) {
    if (queue.length || draining || busy) return toast("Wait a second for the last balls to save, then tap again.");
    const inn = currentInnings();
    const balls = inn.balls || [];
    const index = balls.findIndex((b) => b.id === ballId);
    if (index < 0) return;
    const b = balls[index];
    const isLast = index === balls.length - 1;
    openSheet(
      `Fix ball ${b.over_number - 1}.${b.ball_number}`,
      `<p class="qs-sheet-note">${esc(b.bowler)} to ${esc(b.striker)} · scored as <b>${esc(ballText(b))}</b></p>
       ${b.wicket ? `<p class="qs-muted">Picking a new result below takes the wicket away${isLast ? "" : ". The batter who came in stays in"}.</p>` : ""}
       <p class="qs-step">What really happened?</p>
       <div class="qs-chips">${FIX_CHOICES.map(([label], i) => `<button type="button" class="qs-chip" data-fixto="${i}">${esc(label)}</button>`).join("")}</div>
       <div class="qs-fix-more">
         ${b.wicket || (!isLast && !editMode) ? "" : '<button type="button" class="qs-btn ghost" data-fix-wicket>It was a wicket</button>'}
         ${isLast || editMode ? '<button type="button" class="qs-btn ghost" data-fix-delete>Delete this ball</button>' : ""}
       </div>
       ${
         window.ccGround && b.extras_type !== "wide"
           ? `<p class="qs-step">Where did it go? <small class="qs-muted">optional</small></p>
              <div class="qs-shot-field" data-fix-shot>${window.ccGround.pickerSvg(window.ccGround.hasMark(b) ? { x: b.shot_x, y: b.shot_y } : null)}
                <p>${window.ccGround.hasMark(b) ? 'Tap the field to move the mark. <button type="button" class="qs-more" data-fix-shot-clear>Remove mark</button>' : "Tap where the ball went to mark it."}</p></div>`
           : ""
       }`,
      async (target, close) => {
        if (target.closest("[data-fix-delete]")) {
          close();
          return editMode ? removeBall(inn, b) : undo();
        }
        if (target.closest("[data-fix-wicket]")) {
          close();
          if (editMode) return askWicket("", "", 0, b);
          await undo();
          return askWicket();
        }
        if (target.closest("[data-fix-shot-clear]")) {
          close();
          return saveSpot(inn, b, null);
        }
        const chip = target.closest("[data-fixto]");
        if (!chip) return;
        close();
        const result = FIX_CHOICES[Number(chip.dataset.fixto)][1];
        await saveFix(inn, b, result, isLast);
      }
    );
    const picker = modalBody.querySelector("[data-fix-shot] svg");
    if (picker) {
      picker.addEventListener("click", (event) => {
        const spot = window.ccGround.pointFromEvent(picker, event);
        modal.querySelector("[data-modal-cancel]")?.click();
        saveSpot(inn, b, spot);
      });
    }
  }

  // Dec 29 2026: mark / move / remove where a saved ball went - everything else about the ball stays the same.
  async function saveSpot(inn, b, spot) {
    if (busy) return;
    busy = true;
    try {
      await api("POST", URLS.ball(), {
        id: b.id,
        innings_number: inn.inning_number,
        over_number: b.over_number,
        ball_number: b.ball_number,
        striker: b.striker,
        non_striker: b.non_striker,
        bowler: b.bowler,
        runs_bat: b.runs_bat || 0,
        extras_type: b.extras_type || "none",
        extras_runs: b.extras_runs || 0,
        wicket: Boolean(b.wicket),
        wicket_type: b.wicket_type || "",
        wicket_player: b.wicket_player || "",
        new_batter: b.new_batter || "",
        fielder: b.fielder || "",
        commentary: b.commentary || "",
        shot_x: spot ? spot.x : null,
        shot_y: spot ? spot.y : null,
        shot_clear: !spot,
      });
      await load();
      render();
      toast(spot ? "Marked where it went ✓" : "Mark removed ✓");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      busy = false;
      releaseHeld();
    }
  }

  async function saveFix(inn, b, result, isLast) {
    if (busy) return;
    busy = true;
    try {
      await api("POST", URLS.ball(), {
        id: b.id,
        innings_number: inn.inning_number,
        over_number: b.over_number,
        ball_number: b.ball_number,
        striker: b.striker,
        non_striker: b.non_striker,
        bowler: b.bowler,
        runs_bat: 0,
        extras_type: "none",
        extras_runs: 0,
        wicket: false,
        wicket_type: "",
        wicket_player: "",
        new_batter: b.new_batter || "",
        fielder: "",
        commentary: b.commentary || "",
        ...result,
      });
      await load();
      if (editMode) {
        render();
        toast(`Ball fixed: ${ballText({ ...b, ...result })} ✓`);
        return;
      }
      if (isLast && !b.wicket) {
        // Work out strike again from the fixed ball
        const now = currentInnings();
        const fixed = { ...b, runs_bat: 0, extras_type: "none", extras_runs: 0, ...result };
        let striker = b.striker;
        let nonStriker = b.non_striker;
        if (runsRotate(ranRuns(fixed))) [striker, nonStriker] = [nonStriker, striker];
        const legal = legalBalls(now);
        const isLegal = !["wide", "no_ball", "retired_out"].includes(fixed.extras_type);
        const overEnded = isLegal && legal > 0 && legal % 6 === 0;
        if (overEnded) [striker, nonStriker] = [nonStriker, striker];
        const local = loadLocal(now.inning_number);
        saveLocal(now.inning_number, { ...local, striker, nonStriker, bowler: overEnded ? local.bowler || b.bowler : b.bowler, setup: true });
        render();
        toast(`Ball fixed: ${ballText(fixed)} ✓`);
      } else {
        toast("Ball fixed ✓ If the batters are at the wrong ends, tap ⇄ Swap strike.");
      }
    } catch (e) {
      toast(e.message, "error");
    } finally {
      busy = false;
      releaseHeld();
    }
  }

  // ---------- shorthand + voice ----------
  function tokenToBall(tok) {
    const t = tok.toLowerCase();
    if (/^[0-6]$/.test(t)) return { runs_bat: Number(t) };
    if (t === "." ) return { runs_bat: 0 };
    if (/^\d?wd$/.test(t)) return { extras_type: "wide", extras_runs: Number(t.replace("wd", "") || 1) };
    if (/^nb\d?$/.test(t)) return { extras_type: "no_ball", extras_runs: 1, runs_bat: Number(t.replace("nb", "") || 0) };
    if (/^\d?lb$/.test(t)) return { extras_type: "leg_bye", extras_runs: Number(t.replace("lb", "") || 1) };
    if (/^\d?b$/.test(t)) return { extras_type: "bye", extras_runs: Number(t.replace("b", "") || 1) };
    if (t === "w") return "wicket";
    return null;
  }

  // Dec 6 2026 (Amit: "a whole typed over vanished"): typed balls are added until one can't be (a wicket that needs its
  // details, a new over that needs its bowler, a word not understood); the balls not added yet go back into the box,
  // so nothing typed is lost - pick the bowler / wicket details and tap Go again.
  function keepTyped(rest, why) {
    const input = document.getElementById("qsShortInput");
    if (input && rest.length) {
      input.value = rest.join(" ");
      input.focus();
    }
    if (why) toast(why, "error");
  }

  async function playShorthand(text) {
    const tokens = String(text || "").trim().split(/[\s,]+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      const ball = tokenToBall(tok);
      if (ball === "wicket") {
        keepTyped(tokens.slice(i + 1), tokens.length > i + 1 ? "Wicket: fill in the details, then tap Go for the rest." : "");
        askWicket();
        return; // wait for the wicket details
      }
      if (!ball) {
        keepTyped(tokens.slice(i), `Didn't understand "${tok}" - fix it and tap Go.`);
        return;
      }
      if (record(ball) === false) {
        keepTyped(tokens.slice(i), "");
        return;
      }
    }
  }

  const VOICE = [
    [/\bundo\b/, "undo"],
    [/\bleg ?bye/, { extras_type: "leg_bye", extras_runs: 1 }],
    [/\bbye/, { extras_type: "bye", extras_runs: 1 }],
    [/\bwide/, { extras_type: "wide", extras_runs: 1 }],
    [/\bno ?ball/, { extras_type: "no_ball", extras_runs: 1 }],
    [/\bbowled\b/, "bowled"],
    [/\bcaught\b|\bcatch\b/, "caught"],
    [/\bl ?b ?w\b|\bleg before\b/, "lbw"],
    [/\brun ?out\b/, "run_out"],
    [/\bstumped\b/, "stumped"],
    [/\bout\b|\bwicket\b/, "caught"],
    [/\bsix\b|\bmaximum\b|\b6\b/, { runs_bat: 6 }],
    [/\bfour\b|\bboundary\b|\b4\b/, { runs_bat: 4 }],
    [/\bthree\b|\b3\b/, { runs_bat: 3 }],
    [/\btwo\b|\bdouble\b|\b2\b/, { runs_bat: 2 }],
    [/\bsingle\b|\bone\b|\b1\b/, { runs_bat: 1 }],
    [/\bdot\b|\bno run\b|\bzero\b|\b0\b/, { runs_bat: 0 }],
  ];

  function handleVoice(transcript) {
    const t = transcript.toLowerCase();
    for (const [pattern, action] of VOICE) {
      if (!pattern.test(t)) continue;
      toast(`🎙️ “${transcript}”`);
      if (action === "undo") return undo();
      if (typeof action === "string") return askWicket(action);
      return record(action);
    }
    toast(`Didn't catch that: “${transcript}”`, "error");
  }

  function toggleVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      toast("Voice scoring needs Chrome or Edge.", "error");
      return;
    }
    if (recognition) {
      recognition.onend = null;
      recognition.stop();
      recognition = null;
      render();
      return;
    }
    recognition = new SR();
    recognition.lang = "en-IN";
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const result = event.results[event.results.length - 1];
      if (result && result.isFinal) handleVoice(result[0].transcript.trim());
    };
    recognition.onerror = (event) => toast(`Voice: ${event.error}`, "error");
    recognition.onend = () => {
      if (recognition) recognition.start(); // keep listening until switched off
    };
    recognition.start();
    render();
  }

  // ---------- events ----------
  app.addEventListener("click", async (event) => {
    const editInnings = event.target.closest("[data-edit-innings]");
    if (editInnings) {
      selectedEditInningsNumber = Number(editInnings.dataset.editInnings || 0);
      render();
      return;
    }
    const shotSvg = event.target.closest("[data-shot-field] svg");
    if (shotSvg) {
      pendingShot = window.ccGround.pointFromEvent(shotSvg, event);
      paintShotBox();
      return;
    }
    const runKey = event.target.closest("[data-run]");
    if (runKey) return record({ runs_bat: Number(runKey.dataset.run) });
    const extraKey = event.target.closest("[data-extra]");
    if (extraKey) return askExtra(extraKey.dataset.extra);
    const fixKey = event.target.closest("[data-fix]");
    if (fixKey) return askFix(fixKey.dataset.fix);
    const act = event.target.closest("[data-act]")?.dataset.act;
    if (!act) return;
    if (act === "shot-toggle") {
      shotOpen = !shotOpen;
      if (!shotOpen) pendingShot = null;
      try {
        localStorage.setItem("qsShotOpen", shotOpen ? "on" : "off");
      } catch (e) {
        /* private mode */
      }
      return paintShotBox();
    }
    if (act === "shot-clear") {
      pendingShot = null;
      return paintShotBox();
    }
    if (act === "delete-match") return deleteCurrentMatch();
    if (act === "edit-match") return openEditMatch();
    if (act === "wicket") return askWicket();
    if (act === "undo") return undo();
    if (act === "voice") {
      if (aiRecognition) toggleAiMic();
      return toggleVoice();
    }
    if (act === "ai") {
      aiMode = !aiMode;
      if (!aiMode && aiRecognition) toggleAiMic();
      render();
      if (aiMode && hasAi()) {
        document.getElementById("qsAiInput")?.focus();
        if (!aiRecognition) toggleAiMic();
      }
      return;
    }
    if (act === "ai-mic") return toggleAiMic();
    if (act === "bowler") return askBowler("", false);
    if (act === "all-overs") return showAllOvers();
    if (act === "swap") {
      const inn = currentInnings();
      const p = players(inn);
      saveLocal(inn.inning_number, { ...loadLocal(inn.inning_number), striker: p.nonStriker, nonStriker: p.striker, bowler: p.bowler, setup: true });
      return render();
    }
    if (act === "second") {
      const list = innings();
      secondChosen = true;
      if (list[1]) {
        selectedEditInningsNumber = Number(list[1].inning_number);
        renderSetup(list[1]);
      }
    }
  });

  app.addEventListener("submit", (event) => {
    if (event.target.id === "qsAiForm") {
      event.preventDefault();
      const input = document.getElementById("qsAiInput");
      const text = input.value;
      input.value = "";
      aiScore(text);
      return;
    }
    if (event.target.id !== "qsShort") return;
    event.preventDefault();
    const input = document.getElementById("qsShortInput");
    const text = input.value;
    input.value = "";
    playShorthand(text);
  });

  // ---------- start ----------
  (async () => {
    try {
      if (!matchId && guest) {
        renderGuestStart();
      } else if (guest && !guestCode()) {
        app.innerHTML = `<section class="qs-card"><h1>Enter the match code</h1><p class="qs-muted">This guest match needs its 6-character code to score. You can still follow it live.</p>
          <form id="qsCodeForm" class="qs-short"><input id="qsCodeInput" maxlength="6" placeholder="e.g. K7P2QX" /><button class="qs-btn primary" type="submit">Continue</button></form>
          <p class="qs-foot"><a href="/live/${enc(matchId)}">Follow live</a></p></section>`;
        document.getElementById("qsCodeForm").addEventListener("submit", (event) => {
          event.preventDefault();
          location.href = `/score?match=${enc(matchId)}&code=${enc(document.getElementById("qsCodeInput").value.trim().toUpperCase())}`;
        });
      } else if (!matchId) {
        renderFixtureList(await api("GET", "/api/quick-score/fixtures"));
      } else {
        await load();
        restoreQueue(); // balls that hadn't saved before a reload / lost connection
        restoreNotSaved(); // Dec 6 2026: balls the server refused stay on screen until retried or removed
      }
    } catch (e) {
      app.innerHTML = `<section class="qs-card"><h1>Couldn't load</h1><p class="qs-muted">${esc(e.message)}</p><a class="qs-btn primary" href="/score">Back</a></section>`;
    }
  })();
})();
