/*
 * Public live scorecard (/live/{id}, /public/match/{id}) - README "Public scorecard (Oct 29 2026)" and
 * "Live page like a cricket score app (Oct 30 2026)".
 *
 * Laid out like the big cricket score apps (Amit, Oct 30): a compact white header with one row per team
 * (badge, name, score, overs, target), the situation line ("India need 104 runs in 28 balls"), then three tabs:
 *  - Live: CRR / RRR / last 5 overs, the recent balls by over, the two batters (R B 4s 6s SR) and the
 *    current + previous bowler (O M R W ECON), partnership, last wicket and the latest commentary;
 *  - Scorecard: every innings (tap the bar to open / close) with one row per batter and per bowler,
 *    extras, total, yet to bat and fall of wickets;
 *  - Commentary: every ball, latest first, with an end-of-over line.
 * Everything is worked out from the ball-by-ball scorebook (GET /api/public/match/{id}), so the page always
 * matches the Score page. Live matches refresh every 10 seconds (3 seconds while the viewer enables narration,
 * only redrawn when something changed) and new
 * fours / sixes / wickets / fifties / hundreds and the win are celebrated (celebrate.js).
 * Dec 28 2026 (Amit: "live animated game play ball by ball and once the game is over we will show the highlights
 * of the game"): the Live tab opens with an animated ball card - every new ball pops in (several new balls play one
 * after another), coloured by what happened (FOUR, SIX, OUT, runs, dot, extras) with the score after that ball;
 * optional sound (off until tapped). A finished match has a Highlights tab: wickets, sixes, fours, fifties /
 * hundreds and the winning moment with the score at each, filters, and "Copy for WhatsApp".
 * README "Live ball cards and highlights".
 * Dec 29 2026 (Amit: "AI-Powered Live Match Visualization ... an animated cricket ground showing the delivery, batter's
 * shot, ball trajectory, fielders, runs, boundaries and wickets"; Dhruvika chose a 2D ground, an optional tap for
 * scorers and an animated highlights reel): the Live tab shows the animated ground (cc_ground.js) beside the ball
 * card - each new ball is bowled, hit to where the scorer marked it (or a likely spot, said on the page), fielders
 * chase, batters run, fours / sixes light the rope and wickets break the stumps - plus a worm chart. A finished
 * match's Highlights tab has "Play highlights": every highlight replayed on the ground, one after another.
 * README "Animated ground".
 */
(() => {
  const root = document.getElementById("pmApp");
  const esc = (value) =>
    String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");

  const TABS = ["live", "scorecard", "highlights", "commentary"];
  let activeTab = TABS.includes(window.location.hash.slice(1)) ? window.location.hash.slice(1) : "live";
  let openInnings = null; // Set of innings numbers opened on the Scorecard tab (null = just the latest)
  let lastData = null;
  let lastJson = "";
  let lastFinished = false;
  const POLL_MS = 10000;

  function matchIdFromPath() {
    const parts = window.location.pathname.split("/").filter(Boolean);
    return parts.length ? decodeURIComponent(parts[parts.length - 1]) : "";
  }

  // ---------- cricket maths from the balls ----------
  const isLegal = (b) => !["wide", "no_ball", "retired_out"].includes(b.extras_type);
  const overs = (legal) => `${Math.floor(legal / 6)}.${legal % 6}`;
  const oversShort = (legal) => (legal % 6 ? overs(legal) : String(legal / 6));
  const ballNo = (b) => `${Math.max(0, Number(b.over_number || 1) - 1)}.${b.ball_number || 1}`;
  const ballRuns = (b) => Number(b.runs_bat || 0) + Number(b.extras_runs || 0);
  const rate = (runs, legal) => (legal ? (runs / (legal / 6)).toFixed(2) : "0.00");
  const same = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();

  function inningsVoiceAnnouncement(inn) {
    const number = Number(inn?.inning_number);
    const batting = String(inn?.batting_team || "").trim();
    const bowling = String(inn?.bowling_team || "").trim();
    if (!Number.isFinite(number) || !batting || !bowling) return "";
    const start = number === 1 ? "First innings" : number === 2 ? "Second innings begins" : `Innings ${number} begins`;
    return `${start}. ${batting} batting; ${bowling} bowling.`;
  }

  function currentLiveInning(match) {
    const innings = (Array.isArray(match?.scorebook?.innings) ? match.scorebook.innings : [])
      .slice().sort((a, b) => Number(a.inning_number) - Number(b.inning_number));
    return innings.find((inn) => String(inn.status || "").toLowerCase() === "live") ||
      innings.slice().reverse().find((inn) =>
        (inn.balls || []).length && String(inn.status || "").toLowerCase() !== "completed") || null;
  }

  function inningsFacts(inn) {
    const balls = Array.isArray(inn.balls) ? inn.balls : [];
    const sum = inn.summary || {};
    const extras = { wd: 0, nb: 0, b: 0, lb: 0 };
    const dismissal = {};
    const retiredOutPlayers = new Set();
    const fallOfWickets = [];
    const overOf = new Map(); // ball -> over index (0-based), worked out from legal balls
    const overEnd = []; // [over index] -> { runs, wickets, overRuns } once the over is complete
    let runs = 0;
    let wickets = 0;
    let legal = 0;
    let overRuns = 0;
    let lastWicketBall = null;
    balls.forEach((b) => {
      overOf.set(b, Math.floor(legal / 6));
      const er = Number(b.extras_runs || 0);
      runs += ballRuns(b);
      overRuns += ballRuns(b);
      if (b.extras_type === "wide") extras.wd += er;
      if (b.extras_type === "no_ball") extras.nb += er;
      if (b.extras_type === "bye") extras.b += er;
      if (b.extras_type === "leg_bye") extras.lb += er;
      if (isLegal(b)) legal += 1;
      const retiredOut = String(b.wicket_type || "").toLowerCase() === "retired_out";
      [b.striker, b.non_striker, b.new_batter].filter(Boolean).forEach((name) => {
        if (retiredOutPlayers.has(name)) {
          delete dismissal[name];
          retiredOutPlayers.delete(name);
        }
      });
      if (b.wicket && !retiredOut) {
        wickets += 1;
        lastWicketBall = { ball: b, runs, wickets, legal };
      }
      if ((b.wicket || retiredOut) && b.wicket_player) {
        dismissal[b.wicket_player] = retiredOut ? "retired out" : howOut(b);
        if (retiredOut) {
          retiredOutPlayers.add(b.wicket_player);
        } else {
          fallOfWickets.push(`${runs}-${fallOfWickets.length + 1} (${b.wicket_player}, ${overs(legal)})`);
        }
      }
      if (isLegal(b) && legal % 6 === 0) {
        overEnd[legal / 6 - 1] = { runs, wickets, overRuns };
        overRuns = 0;
      }
    });
    return {
      balls,
      legal,
      runs: Number(sum.runs ?? runs),
      wickets: Number(sum.wickets ?? wickets),
      extras,
      extrasTotal: extras.wd + extras.nb + extras.b + extras.lb,
      dismissal,
      fallOfWickets,
      overOf,
      overEnd,
      lastWicketBall,
      last: balls[balls.length - 1],
      batting: Array.isArray(sum.batting) ? sum.batting : [],
      bowling: Array.isArray(sum.bowling) ? sum.bowling : [],
      oversLimit: Number(inn.overs_limit || 20),
      started: balls.length > 0,
      done: String(inn.status || "").toLowerCase() === "completed",
    };
  }

  function howOut(b) {
    const bowler = b.bowler || "";
    const f = b.fielder || "";
    switch (b.wicket_type) {
      case "bowled":
        return `b ${bowler}`;
      case "caught":
        return f && f === bowler ? `c & b ${bowler}` : `c ${f || "?"} b ${bowler}`;
      case "lbw":
        return `lbw b ${bowler}`;
      case "run_out":
        return `run out${f ? ` (${f})` : ""}`;
      case "stumped":
        return `st ${f || "?"} b ${bowler}`;
      case "hit_wicket":
        return `hit wicket b ${bowler}`;
      case "retired_hurt":
        return "retired hurt";
      default:
        return String(b.wicket_type || "out").replace("_", " ");
    }
  }

  // Who is in now: the last ball's batters, after strike changes (runs, end of over) and wickets.
  function currentPair(facts) {
    const b = facts.last;
    if (!b) return { striker: "", nonStriker: "", bowler: "", lastBowler: "" };
    let striker = b.striker || "";
    let nonStriker = b.non_striker || "";
    const ran = Number(b.runs_bat || 0) + (["bye", "leg_bye"].includes(b.extras_type) ? Number(b.extras_runs || 0) : 0) + (b.extras_type === "wide" ? Math.max(0, Number(b.extras_runs || 1) - 1) : 0);
    if (ran % 2 === 1) [striker, nonStriker] = [nonStriker, striker];
    const overDone = isLegal(b) && facts.legal > 0 && facts.legal % 6 === 0;
    if (overDone) [striker, nonStriker] = [nonStriker, striker];
    if ((b.wicket || String(b.wicket_type || "").toLowerCase() === "retired_out") && b.wicket_player) {
      if (striker === b.wicket_player) striker = b.new_batter || "";
      if (nonStriker === b.wicket_player) nonStriker = b.new_batter || "";
    }
    return { striker, nonStriker, bowler: overDone ? "" : b.bowler || "", lastBowler: b.bowler || "" };
  }

  function ballLabel(b) {
    if (String(b.wicket_type || "").toLowerCase() === "retired_out") return "RO";
    if (b.wicket) return "W";
    const er = Number(b.extras_runs || 0);
    const rb = Number(b.runs_bat || 0);
    if (b.extras_type === "wide") return er > 1 ? `${er}wd` : "wd";
    if (b.extras_type === "no_ball") return rb ? `nb+${rb}` : "nb";
    if (b.extras_type === "bye") return `${er}b`;
    if (b.extras_type === "leg_bye") return `${er}lb`;
    return String(rb);
  }

  function ballClass(b) {
    if (String(b.wicket_type || "").toLowerCase() === "retired_out") return "x";
    if (b.wicket) return "w";
    const plain = !b.extras_type || b.extras_type === "none";
    if (plain && Number(b.runs_bat) === 6) return "six";
    if (plain && Number(b.runs_bat) === 4) return "four";
    if (!plain) return "x";
    return Number(b.runs_bat) ? "run" : "dot";
  }

  function commentaryLine(b) {
    if (String(b.wicket_type || "").toLowerCase() === "retired_out") {
      return `${esc(b.wicket_player || b.striker || "Batter")} retired out`;
    }
    const who = `${b.bowler || "Bowler"} to ${b.striker || "batter"}`;
    const rb = Number(b.runs_bat || 0);
    const er = Number(b.extras_runs || 0);
    let what;
    if (b.wicket) what = `<b class="pm-w">OUT!</b> ${esc(b.wicket_player)} ${esc(howOut(b))}${rb ? `, ${rb} run${rb === 1 ? "" : "s"} completed` : ""}`;
    else if (b.extras_type === "wide") what = `wide${er > 1 ? `, ${er} runs` : ""}`;
    else if (b.extras_type === "no_ball") what = `no ball${rb === 4 ? ", <b>FOUR</b> off it" : rb === 6 ? ", <b>SIX</b> off it" : rb ? `, ${rb} off the bat` : ""}`;
    else if (b.extras_type === "bye") what = `${er} bye${er === 1 ? "" : "s"}`;
    else if (b.extras_type === "leg_bye") what = `${er} leg bye${er === 1 ? "" : "s"}`;
    else if (rb === 6) what = '<b class="pm-6">SIX!</b>';
    else if (rb === 4) what = '<b class="pm-4">FOUR!</b>';
    else if (rb === 0) what = "no run";
    else what = `${rb} run${rb === 1 ? "" : "s"}`;
    return `${esc(who)}, ${what}`;
  }

  // ---------- captain / vice-captain / keeper tags (README "Captain, vice-captain and keeper") ----------
  const ROLE_TAGS = { captain: "C", vice_captain: "VC", keeper: "WK" };
  const ROLE_NAMES = { C: "Captain", VC: "Vice-captain", WK: "Wicket keeper" };
  function sideOfTeam(match, team) {
    return same(team, match.club_name) ? "club" : "opponent";
  }
  function tagHtml(match, side, name) {
    const roles = ((match.lineups || {}).roles || {})[side] || {};
    const tags = Object.keys(ROLE_TAGS).filter((role) => roles[role] && roles[role] === name).map((role) => ROLE_TAGS[role]);
    // Nov 17 2026: Cricbuzz style "(c)", "(vc)", "(wk)", "(c & wk)" after the name
    const tagsHtml = tags.length ? ` <span class="pm-cap" title="${tags.map((t) => ROLE_NAMES[t]).join(", ")}">(${tags.map((t) => t.toLowerCase()).join(" &amp; ")})</span>` : "";
    // Nov 20 2026 (Dhruvika: "remove the batter and bowler icons, but keep the C, VC, WK"): no role icon any more
    return tagsHtml;
  }

  // Name links to the player's profile when the server matched him to a registered player (match.player_keys).
  function nameLink(match, name, suffix = "") {
    return window.CricketClubAppScorecardView.nameHtml(name, match?.player_keys?.[name], suffix);
  }

  // ---------- team badges: "New Zealand" -> NZ, "India" -> IND, "Heartlake Cricket Club" -> HCC ----------
  function shortCode(name) {
    let words = String(name || "").replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
    if (!words.length) return "?";
    // Nov 7 2026: "Imran XI" showed as "IX" - a trailing XI / 11 isn't part of the code ("IMR", "CCXI")
    const xi = words.length > 1 && /^(xi|11)$/i.test(words[words.length - 1]);
    if (xi) {
      words = words.slice(0, -1);
      if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
      return `${words.map((w) => w[0]).join("").slice(0, 2).toUpperCase()}XI`;
    }
    if (words.length === 1) return words[0].length <= 4 && words[0] === words[0].toUpperCase() ? words[0] : words[0].slice(0, 3).toUpperCase();
    return words.map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  }
  function badgeHue(name) {
    let h = 0;
    for (const ch of String(name || "")) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return h;
  }

  // ---------- working out the match state ----------
  function matchState(match) {
    const innings = (Array.isArray(match.scorebook?.innings) ? match.scorebook.innings : []).slice().sort((a, b) => a.inning_number - b.inning_number);
    const played = innings.filter((i) => (i.balls || []).length);
    const live = played.filter((i) => String(i.status || "").toLowerCase() === "live").pop() || null;
    const current = live || played[played.length - 1] || null;
    const done = String(match.status || "").toLowerCase() === "completed" || Boolean(match.result && !/^tbd$/i.test(String(match.result)));
    const first = innings.find((i) => i.inning_number === 1);
    const firstFacts = first && (first.balls || []).length ? inningsFacts(first) : null;
    const facts = current ? inningsFacts(current) : null;
    const isChase = Boolean(current && current.inning_number === 2 && firstFacts);
    const target = isChase ? firstFacts.runs + 1 : null;
    const isLive = !done && Boolean(live) && !(facts && facts.done);
    const inBreak = !done && Boolean(current) && !isLive;
    // Team order: the side that batted first on top
    const firstBat = first?.batting_team || "";
    const teams = firstBat
      ? [firstBat, same(firstBat, match.club_name) ? match.opponent : match.club_name]
      : [match.club_name || "Team 1", match.opponent || "Team 2"];
    return { innings, played, live, current, done, facts, firstFacts, isChase, target, isLive, inBreak, teams };
  }

  function teamScore(state, team) {
    const inn = state.played.find((i) => same(i.batting_team, team));
    if (!inn) return null;
    const f = inn === state.current ? state.facts : inningsFacts(inn);
    return { inn, f };
  }

  function statusLine(match, state) {
    const { done, current, facts, target, isLive, inBreak } = state;
    if (done) return { cls: "done", text: match.result || "Match finished" };
    if (!current) {
      const when = [match.scheduled_time, match.date_label].filter(Boolean).join(", ");
      return { cls: "wait", text: when ? `Match starts ${when}. This page updates by itself.` : "Scoring hasn't started yet. This page updates by itself." };
    }
    const otherTeam = state.teams.find((t) => !same(t, current.batting_team)) || "";
    if (inBreak && current.inning_number === 1) return { cls: "break", text: `Innings break · ${otherTeam} need ${facts.runs + 1} runs to win` };
    if (target) {
      const need = Math.max(0, target - facts.runs);
      const left = facts.oversLimit * 6 - facts.legal;
      if (need <= 0) return { cls: "live", text: `${current.batting_team} have reached the target` };
      return { cls: "live", text: `${current.batting_team} need ${need} run${need === 1 ? "" : "s"} in ${left} ball${left === 1 ? "" : "s"}` };
    }
    if (isLive) return { cls: "live", text: `${current.batting_team} batting · ${otherTeam} yet to bat` };
    return { cls: "break", text: "Waiting for the next innings" };
  }

  // ---------- header (always on top), laid out like Cricbuzz (Dhruvika, Oct 30) ----------
  function renderHeader(match, state) {
    const { done, isLive, inBreak, current } = state;
    const pill = done
      ? '<span class="pm-state done">RESULT</span>'
      : isLive
      ? '<span class="pm-state live"><i></i>LIVE</span>'
      : inBreak
      ? '<span class="pm-state break"><i></i>INNINGS BREAK</span>'
      : '<span class="pm-state">UPCOMING</span>';
    const rows = state.teams
      .map((team) => {
        const s = teamScore(state, team);
        const batting = (current && same(current.batting_team, team) && !done) || (done && String(match.result || "").toLowerCase().startsWith(String(team || "").toLowerCase()));
        let score = "";
        if (s) {
          const live = s.inn === current && !s.f.done && !done;
          const tgt = s.inn.inning_number === 2 && state.target && !done ? `, T:${state.target}` : "";
          const ov = live ? `(${overs(s.f.legal)}/${s.f.oversLimit} ov${tgt}) ` : done || s.f.legal < s.f.oversLimit * 6 ? `(${oversShort(s.f.legal)} ov) ` : "";
          score = `<span class="pm-tscore">${ov ? `<small>${ov}</small>` : ""}<b>${s.f.runs}/${s.f.wickets}</b></span>`;
        } else if (current) {
          score = '<span class="pm-tscore"><small>Yet to bat</small></span>';
        }
        return `<div class="pm-trow${batting ? " bat" : ""}">
          <span class="pm-badge pm-flag" style="--h:${badgeHue(team)}" aria-hidden="true"></span>
          <span class="pm-tname" title="${esc(team)}">${esc(shortCode(team))}</span>${score}</div>`;
      })
      .join("");
    const status = statusLine(match, state);
    const lastBall = state.facts?.last;
    const latest = lastBall
      ? `<p class="pm-latest"><span>JUST HAPPENED</span><strong>${lastBall.wicket ? `${esc(lastBall.wicket_player || "Batter")} out` : `${esc(lastBall.striker || "Ball")} · ${esc(ballLabel(lastBall))}`}</strong></p>`
      : !done
      ? '<p class="pm-latest"><span>MATCH UPDATE</span><strong>No delivery yet</strong></p>'
      : "";
    const showViewerCount = !done && (isLive || inBreak || Number(match.live_viewers || 0) > 0);
    const viewerCount = Math.max(0, Number(match.live_viewers || 0));
    const viewHits = Math.max(0, Number(match.live_view_hits || 0));
    const viewerBadge = showViewerCount
      ? `<span class="pm-watch-count" aria-label="${viewerCount} watching live, ${viewHits} score checks">${viewerCount} watching · ${viewHits} checks</span>`
      : "";
    // CRR / RRR / last 5 overs right under the situation, like Cricbuzz
    let rates = "";
    if (current && !done && state.facts) {
      const f = state.facts;
      const bits = [`CRR: ${rate(f.runs, f.legal)}`];
      if (state.target && !f.done) {
        const need = Math.max(0, state.target - f.runs);
        const left = f.oversLimit * 6 - f.legal;
        if (need > 0 && left > 0) bits.push(`RRR: ${((need / left) * 6).toFixed(2)}`);
      }
      const last5 = lastOversRate(f);
      rates = `<p class="pm-rates">${bits.join("&nbsp; ")}${last5 ? ` &bull; Last 5 ov (RR): ${last5}` : ""}</p>`;
    }
    const info = [
      `${match.club_name || "Team 1"} vs ${match.opponent || "Team 2"}`,
      match.match_type,
      match.overs ? `${match.overs} overs` : "",
      match.venue && !/^venue tbd$/i.test(match.venue) ? match.venue : "",
      [match.date_label || match.date, match.scheduled_time].filter(Boolean).join(" "),
    ]
      .filter(Boolean)
      .map(esc)
      .join(", ");
    return `<section class="pm-head">
      <div class="pm-head-top">${pill}${viewerBadge}<span class="pm-updated" id="pmUpdated"></span><button type="button" class="pm-share" data-pm-share>🔗 Share</button></div>
      <div class="pm-teams">${rows}</div>
      <p class="pm-status ${status.cls}">${esc(status.text)}${status.cls === "live" || status.cls === "break" ? "." : ""}</p>
      ${latest}
      ${rates}
      <p class="pm-info">${info}</p>
      ${matchIds(match, state)}
    </section>`;
  }

  // Nov 3 2026 (Amit): the Match ID (parent) and one innings ID per innings (children), the same IDs as on
  // Scorecards: M-XXXXXXXX, M-XXXXXXXX-I1 / -I2 (a Test match: -I1 to -I4). An innings not played yet is "to come".
  function matchIds(match, state) {
    const code = match.published_match_code || ("M-" + String(match.id || "").replace(/[^0-9a-z]/gi, "").slice(0, 8).toUpperCase());
    if (code === "M-") return "";
    const test = /\btest\b|multi-day|two-day|2-day/i.test(String(match.match_type || ""));
    const slots = Math.max(test ? 4 : 2, state.played.length);
    const published = Array.isArray(match.published_scorecard?.innings) ? match.published_scorecard.innings : [];
    const chips = [];
    for (let n = 1; n <= slots; n += 1) {
      const inn = state.played.find((i) => Number(i.inning_number) === n);
      const pub = inn ? null : published[n - 1];
      const pubScore = pub && pub.runs !== null && pub.runs !== undefined && pub.runs !== "" ? `${pub.runs}/${pub.wickets ?? 0}` : "";
      const team = inn ? inn.batting_team : pub?.team || (n % 2 === 1 ? state.teams[0] : state.teams[1]);
      const f = inn ? (inn === state.current ? state.facts : inningsFacts(inn)) : null;
      const recorded = Boolean(f || pubScore);
      const text = f ? `${f.runs}/${f.wickets}` : pubScore || (state.done ? "<em>missing</em>" : "<em>to come</em>");
      chips.push(`<li class="${recorded ? "ok" : "missing"}"><b>${esc(code)}-I${n}</b> ${esc(team || `Innings ${n}`)} · ${text}</li>`);
    }
    return `<p class="pm-info pm-match-id">Match ID <b>${esc(code)}</b></p><ul class="pm-innings-ids" aria-label="Innings of this match">${chips.join("")}</ul>`;
  }

  // A finished match has no Live tab (Dhruvika, Oct 31): just Scorecard and Commentary, opening on the Scorecard.
  function renderTabs(done = false, hasBalls = false) {
    // live match: Live / Scorecard / Commentary; finished: Scorecard / Highlights (when it was scored ball by ball) / Commentary
    const shown = done ? TABS.filter((t) => t !== "live" && (t !== "highlights" || hasBalls)) : TABS.filter((t) => t !== "highlights");
    const label = { live: "Live", scorecard: "Scorecard", highlights: "Highlights", commentary: "Commentary" };
    return `<nav class="pm-tabbar" role="tablist">${shown.map(
      (t) => `<button type="button" role="tab" data-tab="${t}" aria-selected="${t === activeTab}" class="${t === activeTab ? "on" : ""}">${label[t]}</button>`
    ).join("")}</nav>`;
  }

  // ---------- Live tab ----------
  const ordinal = (n) => `${n}${[, "st", "nd", "rd"][((n % 100) - 20) % 10] || [, "st", "nd", "rd"][n % 100] || "th"}`;

  // The ball strip: newest on the LEFT; each finished over has a "15th · 3 RUNS" marker (like Cricbuzz).
  function overStrip(f, maxOvers = 6) {
    const groups = [];
    f.balls.forEach((b) => {
      const over = f.overOf.get(b);
      if (!groups.length || groups[groups.length - 1].over !== over) groups.push({ over, balls: [] });
      groups[groups.length - 1].balls.push(b);
    });
    return groups
      .slice(-maxOvers)
      .reverse()
      .map((g) => {
        const total = g.balls.reduce((n, b) => n + ballRuns(b), 0);
        const head = f.overEnd[g.over] ? `<span class="pm-ovmark"><small>${ordinal(g.over + 1)}</small><b>${total}<br />RUN${total === 1 ? "" : "S"}</b></span>` : "";
        const chips = g.balls
          .slice()
          .reverse()
          .map((b) => `<b class="pm-chip ${ballClass(b)}">${ballClass(b) === "dot" ? "&bull;" : esc(ballLabel(b))}</b>`)
          .join("");
        return `${head ? `<i class="pm-ovsep" aria-hidden="true"></i>${head}` : ""}<span class="pm-ovgrp">${chips}</span>`;
      })
      .join("");
  }

  function lastOversRate(f, n = 5) {
    if (f.legal < n * 6) return "";
    let legal = 0;
    let runs = 0;
    let wkts = 0;
    for (let i = f.balls.length - 1; i >= 0 && legal < n * 6; i -= 1) {
      const b = f.balls[i];
      runs += ballRuns(b);
      if (b.wicket && String(b.wicket_type || "").toLowerCase() !== "retired_out") wkts += 1;
      if (isLegal(b)) legal += 1;
    }
    return `${runs}/${wkts} (${rate(runs, legal)})`;
  }

  function partnership(f) {
    const from = f.lastWicketBall ? f.balls.indexOf(f.lastWicketBall.ball) + 1 : 0;
    const balls = f.balls.slice(from);
    return { runs: balls.reduce((n, b) => n + ballRuns(b), 0), balls: balls.filter(isLegal).length };
  }

  // Win probability: our own estimate from runs, balls and wickets left (there's no betting data for club games).
  function winProbability(match, state) {
    const { current, facts: f, done } = state;
    if (done || !current || !f) return null;
    const bat = current.batting_team;
    const bowl = state.teams.find((t) => !same(t, bat)) || "";
    const logistic = (x) => 1 / (1 + Math.exp(-x));
    let pBat;
    const ballsTotal = f.oversLimit * 6;
    const left = Math.max(0, ballsTotal - f.legal);
    const wktsLeft = Math.max(0, 10 - f.wickets);
    if (state.target && current.inning_number === 2) {
      const need = state.target - f.runs;
      if (need <= 0) pBat = 1;
      else if (!left || !wktsLeft) pBat = 0;
      else {
        // runs we expect from here: the scoring rate so far (at least a run a ball / 1.0) cut down for wickets lost
        const pace = Math.max(6, Math.min(12, f.legal >= 12 ? (f.runs / f.legal) * 6 : 7.5));
        const expected = (left / 6) * pace * Math.min(1, Math.sqrt(wktsLeft / 10) * 1.05);
        const spread = Math.max(4, Math.sqrt(left) * 2.2);
        pBat = logistic((expected - need) / spread);
      }
    } else {
      // first innings: compare where the score is heading with a fair score for these overs (7.5 an over)
      const pace = f.legal >= 6 ? (f.runs / f.legal) * 6 : 7.5;
      const projected = f.runs + (left / 6) * pace * Math.sqrt(Math.max(0.1, wktsLeft / 10));
      const par = 7.5 * f.oversLimit;
      pBat = logistic((projected - par) / Math.max(6, par * 0.12));
    }
    pBat = Math.min(0.9999, Math.max(0.0001, pBat));
    const pct = (p) => (p * 100).toFixed(2);
    return { bat: shortCode(bat), bowl: shortCode(bowl), pBat: pct(pBat), pBowl: pct(1 - pBat), width: (pBat * 100).toFixed(1) };
  }

  function renderLive(match, state) {
    const { current, facts: f, isLive } = state;
    const parts = [liveVoiceControl()];
    if (!current) {
      parts.push('<p class="pm-empty">No balls bowled yet. The score shows here as soon as scoring starts.</p>');
      return parts.join("");
    }
    const showNow = isLive && !f.done;
    if (f.balls.length) parts.push(`<div class="pm-stage">${groundSlot("live")}${ballCardHtml(match)}</div>`);
    if (f.balls.length) parts.push(`<div class="pm-strip" data-recent>${overStrip(f)}</div>`);
    const wp = winProbability(match, state);
    if (wp) {
      parts.push(`<div class="pm-wp">
        <p class="pm-wp-row"><span class="pm-wp-title"><span aria-hidden="true">📈</span> Win Probability <span class="pm-wp-i" title="Our estimate from the runs, balls and wickets left. It changes after every ball.">ⓘ</span></span>
          <span class="pm-wp-teams"><span><i class="a"></i>${esc(wp.bat)} ${wp.pBat}%</span><span><i class="b"></i>${esc(wp.bowl)} ${wp.pBowl}%</span></span></p>
        <div class="pm-wp-bar"><span style="width:${wp.width}%"></span></div>
      </div>`);
    }
    if (showNow) {
      const pair = currentPair(f);
      const side = sideOfTeam(match, current.batting_team);
      const batRow = (name, star) => {
        if (!name) return "";
        const r = f.batting.find((b) => b.player_name === name) || {};
        const sr = r.balls ? ((Number(r.runs || 0) / Number(r.balls)) * 100).toFixed(2) : "0.00";
        return `<tr><th scope="row">${nameLink(match, name, `${star ? "*" : ""}${tagHtml(match, side, name)}`)}</th><td class="pm-r">${r.runs || 0}</td><td>${r.balls || 0}</td><td>${r.fours || 0}</td><td>${r.sixes || 0}</td><td>${sr}</td></tr>`;
      };
      const names = [];
      for (let i = f.balls.length - 1; i >= 0 && names.length < 2; i -= 1) {
        const n = f.balls[i].bowler;
        if (n && !names.includes(n)) names.push(n);
      }
      const bowlSide = sideOfTeam(match, current.bowling_team);
      const bowlRows = names
        .map((name) => {
          const r = f.bowling.find((b) => b.player_name === name) || {};
          return `<tr><th scope="row">${nameLink(match, name, tagHtml(match, bowlSide, name))}</th><td>${esc(r.overs || "0.0")}</td><td>${r.maidens || 0}</td><td>${r.runs_conceded || 0}</td><td class="pm-r">${r.wickets || 0}</td><td>${Number(r.economy || 0).toFixed(2)}</td></tr>`;
        })
        .join("");
      parts.push(`<div class="pm-table-wrap pm-bleed"><table class="pm-table pm-mini">
        <thead><tr><th scope="col">Batting</th><th scope="col">R</th><th scope="col">B</th><th scope="col">4s</th><th scope="col">6s</th><th scope="col">SR</th></tr></thead>
        <tbody>${batRow(pair.striker, true) + batRow(pair.nonStriker, false)}</tbody>
        <thead><tr><th scope="col">Bowling</th><th scope="col">O</th><th scope="col">M</th><th scope="col">R</th><th scope="col">W</th><th scope="col">ECON</th></tr></thead>
        <tbody>${bowlRows}</tbody></table></div>`);
      const p = partnership(f);
      const lines = [`<span>P'ship: ${p.runs} Run${p.runs === 1 ? "" : "s"}, ${p.balls} B (RR: ${rate(p.runs, p.balls)})</span>`];
      if (f.lastWicketBall && f.lastWicketBall.ball.wicket_player) {
        const w = f.lastWicketBall;
        const r = f.batting.find((b) => b.player_name === w.ball.wicket_player) || {};
        const retiredOut = String(w.ball.wicket_type || "").toLowerCase() === "retired_out";
        const label = retiredOut ? "Retired out" : "Last Wkt";
        lines.push(`<span>${label}: ${esc(w.ball.wicket_player)} ${r.runs || 0}(${r.balls || 0}) - ${w.runs}/${w.wickets} in ${overs(w.legal)} ov.</span>`);
      }
      parts.push(`<p class="pm-facts">${lines.join("")}</p>`);
    } else {
      parts.push(renderKeyPlayers(match, state));
    }
    parts.push(wormHtml(match, state));
    const latest = f.balls.slice(-6).reverse();
    if (latest.length) {
      parts.push(`<div class="pm-subhead"><h2>Commentary</h2><button type="button" class="pm-link" data-tab="commentary">Full commentary ›</button></div>
        <ol class="pm-comm">${latest.map((b) => commentaryItem(b)).join("")}</ol>`);
    }
    return parts.join("");
  }

  function renderKeyPlayers(match, state) {
    // Innings break / result: the top two batters and bowlers of each innings.
    const blocks = state.played
      .map((inn) => {
        const f = inn === state.current ? state.facts : inningsFacts(inn);
        const bats = f.batting
          .filter((b) => Number(b.balls || 0) || Number(b.runs || 0))
          .slice()
          .sort((a, b) => Number(b.runs || 0) - Number(a.runs || 0) || Number(a.balls || 0) - Number(b.balls || 0))
          .slice(0, 2);
        const bowls = f.bowling
          .filter((b) => Number(b.legal_balls || 0) || Number(b.runs_conceded || 0))
          .slice()
          .sort((a, b) => Number(b.wickets || 0) - Number(a.wickets || 0) || Number(a.runs_conceded || 0) - Number(b.runs_conceded || 0))
          .slice(0, 2);
        return `<div class="pm-key">
          <p class="pm-key-head">${esc(inn.batting_team)} <b>${f.runs}/${f.wickets}</b> <small>(${oversShort(f.legal)} ov)</small></p>
          <div class="pm-key-grid">
            <ul>${bats.map((b) => `<li>${nameLink(match, b.player_name, f.dismissal[b.player_name] ? "" : "*")}<b>${b.runs || 0}</b><small>(${b.balls || 0})</small></li>`).join("")}</ul>
            <ul>${bowls.map((b) => `<li>${nameLink(match, b.player_name)}<b>${b.wickets || 0}-${b.runs_conceded || 0}</b><small>(${esc(b.overs || "0")})</small></li>`).join("")}</ul>
          </div></div>`;
      })
      .join("");
    return blocks ? `<div class="pm-subhead"><h2>Key players</h2><button type="button" class="pm-link" data-tab="scorecard">Full scorecard ›</button></div>${blocks}` : "";
  }

  function commentaryItem(b) {
    const note = b.commentary && !/^AI Scorer:/.test(b.commentary) ? `<p class="pm-extra-note">${esc(b.commentary)}</p>` : "";
    return `<li class="${ballClass(b)}"><div class="pm-cno"><small>${ballNo(b)}</small><span class="pm-ball ${ballClass(b)}">${esc(ballLabel(b))}</span></div><div><p>${commentaryLine(b)}</p>${note}</div></li>`;
  }

  // ---------- Scorecard tab ----------
  function renderScorecard(inn, match, lineups) {
    const f = inningsFacts(inn);
    if (!f.started) return `<p class="pm-empty">${esc(inn.batting_team || "This team")} hasn't batted yet.</p>`;
    const pair = currentPair(f);
    const batted = f.batting.filter((b) => b.status !== "not_batted" || b.balls || b.runs);
    const side = sideOfTeam(match, inn.batting_team);
    const batRows = batted
      .map((b) => {
        const sr = b.balls ? ((Number(b.runs || 0) / Number(b.balls)) * 100).toFixed(2) : "0.00";
        const out = f.dismissal[b.player_name];
        const inNow = b.player_name === pair.striker || b.player_name === pair.nonStriker;
        const how = out || (f.done || !inNow ? "not out" : b.player_name === pair.striker ? "batting *" : "batting");
        return `<tr class="${out ? "" : "pm-notout"}">
          <th scope="row">${nameLink(match, b.player_name, tagHtml(match, side, b.player_name))}<small>${esc(how)}</small></th>
          <td class="pm-r">${b.runs || 0}</td><td>${b.balls || 0}</td><td>${b.fours || 0}</td><td>${b.sixes || 0}</td><td>${sr}</td></tr>`;
      })
      .join("");
    const battedNames = new Set(batted.map((b) => b.player_name));
    const yetToBat = (lineups || []).filter((n) => !battedNames.has(n));
    const e = f.extras;
    const bowlSide = sideOfTeam(match, inn.bowling_team);
    const bowlRows = f.bowling
      .filter((b) => Number(b.legal_balls || 0) || Number(b.runs_conceded || 0))
      .map(
        (b) => `<tr>
          <th scope="row">${nameLink(match, b.player_name, tagHtml(match, bowlSide, b.player_name))}</th>
          <td>${esc(b.overs || "0.0")}</td><td>${b.maidens || 0}</td><td>${b.runs_conceded || 0}</td><td class="pm-r">${b.wickets || 0}</td><td>${Number(b.economy || 0).toFixed(2)}</td></tr>`
      )
      .join("");
    return `
      <div class="pm-table-wrap">
        <table class="pm-table">
          <thead><tr><th scope="col">Batter</th><th scope="col">R</th><th scope="col">B</th><th scope="col">4s</th><th scope="col">6s</th><th scope="col">SR</th></tr></thead>
          <tbody>${batRows}</tbody>
          <tfoot>
            <tr><th scope="row">Extras <small>(b ${e.b}, lb ${e.lb}, w ${e.wd}, nb ${e.nb})</small></th><td class="pm-r" colspan="5">${f.extrasTotal}</td></tr>
            <tr class="pm-total"><th scope="row">Total <small>(${f.wickets} wkts, ${oversShort(f.legal)} Ov, RR ${rate(f.runs, f.legal)})</small></th><td class="pm-r" colspan="5">${f.runs}</td></tr>
          </tfoot>
        </table>
      </div>
      ${yetToBat.length ? `<p class="pm-note"><b>Yet to bat:</b> ${yetToBat.map((n) => nameLink(match, n, tagHtml(match, side, n))).join(", ")}</p>` : ""}
      ${f.fallOfWickets.length ? `<p class="pm-note"><b>Fall of wickets:</b> ${f.fallOfWickets.map(esc).join(", ")}</p>` : ""}
      <div class="pm-table-wrap">
        <table class="pm-table">
          <thead><tr><th scope="col">Bowler</th><th scope="col">O</th><th scope="col">M</th><th scope="col">R</th><th scope="col">W</th><th scope="col">ECON</th></tr></thead>
          <tbody>${bowlRows || '<tr><td colspan="6" class="pm-empty">No overs bowled yet.</td></tr>'}</tbody>
        </table>
      </div>`;
  }

  // Published scorecard (Nov 9 2026): shown when the fixture has no ball-by-ball scorebook. Same innings markup as the
  // uploaded scorecard page (scorecard_view.js), so the two pages look the same.
  function renderPublishedScorecard(card, match) {
    const innings = Array.isArray(card?.innings) ? card.innings : [];
    if (!innings.length) return '<p class="pm-empty">No balls bowled yet.</p>';
    const keys = match?.player_keys || {};
    const linked = {
      ...card,
      innings: (card.innings || []).map((inn) => ({
        ...inn,
        batting: (inn.batting || []).map((b) => ({ ...b, player_key: b.player_key || keys[b.name] })),
        bowling: (inn.bowling || []).map((b) => ({ ...b, player_key: b.player_key || keys[b.name] })),
      })),
    };
    return window.CricketClubAppScorecardView.inningsSections(linked);
  }

  function renderScorecardTab(match, state) {
    if (!state.played.length) return renderPublishedScorecard(match.published_scorecard, match);

    const latest = state.played[state.played.length - 1].inning_number;
    const open = openInnings || new Set([latest]);
    const lineupFor = (team) => (same(team, match.club_name) ? match.lineups?.club : match.lineups?.opponent) || [];
    return state.played
      .map((inn) => {
        const f = inn === state.current ? state.facts : inningsFacts(inn);
        const isOpen = open.has(inn.inning_number);
        return `<section class="pm-inn${isOpen ? " open" : ""}">
          <button type="button" class="pm-innhead" data-inn="${inn.inning_number}" aria-expanded="${isOpen}">
            <span>${esc(inn.batting_team || `Innings ${inn.inning_number}`)} Innings</span>
            <b>${f.runs}/${f.wickets} <small>(${oversShort(f.legal)} Ov)</small></b><i aria-hidden="true">▾</i>
          </button>
          ${isOpen ? `<div class="pm-inn-body">${renderScorecard(inn, match, lineupFor(inn.batting_team))}</div>` : ""}
        </section>`;
      })
      .join("");
  }

  // ---------- Commentary tab ----------
  function renderCommentaryTab(match, state) {
    if (!state.played.length) return '<p class="pm-empty">No balls bowled yet.</p>';
    const notes = Array.isArray(match.commentary) ? match.commentary.slice().reverse().slice(0, 10) : [];
    const blocks = state.played
      .slice()
      .reverse()
      .map((inn) => {
        const f = inn === state.current ? state.facts : inningsFacts(inn);
        const items = [];
        for (let i = f.balls.length - 1; i >= 0; i -= 1) {
          const b = f.balls[i];
          const over = f.overOf.get(b);
          const next = f.balls[i + 1];
          // first (newest) ball of a finished over: put the end-of-over line above it
          if ((!next || f.overOf.get(next) !== over) && f.overEnd[over]) {
            const end = f.overEnd[over];
            items.push(`<li class="pm-overend"><b>End of over ${over + 1}</b><span>${end.overRuns} run${end.overRuns === 1 ? "" : "s"}</span><span>${esc(inn.batting_team)} ${end.runs}/${end.wickets}</span></li>`);
          }
          items.push(commentaryItem(b));
        }
        return `${state.played.length > 1 ? `<p class="pm-comm-inn">${esc(inn.batting_team)} innings</p>` : ""}<ol class="pm-comm">${items.join("")}</ol>`;
      })
      .join("");
    const scorer = notes.length
      ? `<div class="pm-subhead"><h2>From the scorer</h2></div><ul class="pm-notes">${notes.map((n) => `<li>${esc(n.text || "")}</li>`).join("")}</ul>`
      : "";
    return scorer + blocks;
  }


  // ---------- Dec 28 2026: animated ball card (Live tab) ----------
  // Score after every ball of an innings: ball -> { runs, wickets, legal } (same counting as inningsFacts).
  function runningScores(inn) {
    const out = new Map();
    let runs = 0;
    let wickets = 0;
    let legal = 0;
    (inn.balls || []).forEach((b) => {
      runs += ballRuns(b);
      if (isLegal(b)) legal += 1;
      if (b.wicket && String(b.wicket_type || "").toLowerCase() !== "retired_out") wickets += 1;
      out.set(b, { runs, wickets, legal });
    });
    return out;
  }

  const BIG = { four: "FOUR!", six: "SIX!", w: "OUT!", dot: "Dot ball", x: "Extra" };
  function ballCardFor(entry) {
    if (!entry) return null;
    const { ball: b, inn, score } = entry;
    const kind = ballClass(b);
    const rb = Number(b.runs_bat || 0);
    const er = Number(b.extras_runs || 0);
    let big = BIG[kind] || `${rb} run${rb === 1 ? "" : "s"}`;
    if (String(b.wicket_type || "").toLowerCase() === "retired_out") big = "Retired out";
    else if (String(b.wicket_type || "").toLowerCase() === "retired_hurt") big = "Retired hurt";
    else if (b.wicket) big = "OUT!"; // Dec 28 2026: a wicket off a wide / no ball is still OUT! on the card
    else if (b.extras_type === "wide") big = er > 1 ? `Wide + ${er - 1}` : "Wide";
    else if (b.extras_type === "no_ball") big = rb === 6 ? "No ball + SIX" : rb === 4 ? "No ball + FOUR" : rb ? `No ball + ${rb}` : "No ball";
    else if (b.extras_type === "bye") big = `${er} bye${er === 1 ? "" : "s"}`;
    else if (b.extras_type === "leg_bye") big = `${er} leg bye${er === 1 ? "" : "s"}`;
    const icon = { four: "🏏", six: "🚀", w: "☝️", dot: "•", run: "🏃", x: "➕" }[kind] || "🏏";
    return {
      kind,
      icon,
      big,
      line: commentaryLine(b),
      meta: `${esc(inn.batting_team)} ${score.runs}/${score.wickets} · ${overs(score.legal)} ov`,
    };
  }

  let cardEntry = null; // the ball the card shows now (kept across redraws)
  const cardQueue = [];
  let cardTimer = null;
  const cardSeen = new Set();
  let cardFirst = true;
  const liveVoice = { enabled: false, queue: [], speaking: false, utteranceId: 0, fallbackTimer: null, error: "", voiceLabel: "", announcedInning: null };
  const CARD_MS = 1600;
  const NARRATION_POLL_MS = 3000;
  const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const systemCelebrationMotionReduced = () => Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const celebrationMotionReduced = () => {
    if (systemCelebrationMotionReduced()) return true;
    try {
      const override = localStorage.getItem("ccReducedCelebrationMotion");
      if (override === "on") return true;
      if (override === "off") return false;
    } catch (e) {
      /* private mode */
    }
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  };
  const stadiumVolume = () => {
    try {
      const stored = localStorage.getItem("ccStadiumVolume");
      if (stored === null) return 25;
      const saved = Number(stored);
      return Number.isFinite(saved) ? Math.max(0, Math.min(100, saved)) / 100 : 25;
    } catch (e) {
      return 25;
    }
  };
  const soundOn = () => {
    try {
      return localStorage.getItem("ccBallSound") === "on";
    } catch (e) {
      return false;
    }
  };

  function ballCardHtml(match) {
    const c = ballCardFor(cardEntry);
    if (!c) return "";
    return `<div class="pm-ballcard is-${c.kind}" data-ballcard aria-live="polite">
        <div class="pm-bc-top"><span class="pm-bc-live"><span class="pm-bc-dot"></span>Ball by ball</span>
            <button type="button" class="pm-bc-sound" data-ball-sound aria-pressed="${soundOn()}">${soundOn() ? "🔊 Stadium sound on" : "🔈 Stadium sound off"}</button></div>
        <div class="pm-bc-main"><span class="pm-bc-icon" aria-hidden="true">${c.icon}</span><b class="pm-bc-big">${esc(c.big)}</b></div>
        <p class="pm-bc-line">${c.line}</p>
        <p class="pm-bc-meta">${c.meta}</p>
        ${cardQueue.length ? `<p class="pm-bc-more">+${cardQueue.length} more ball${cardQueue.length === 1 ? "" : "s"} coming</p>` : ""}
      </div>`;
  }

  function paintCard() {
    const el = root && root.querySelector("[data-ballcard]");
    if (!el) return;
    const fresh = document.createElement("div");
    fresh.innerHTML = ballCardHtml(lastData || {});
    const next = fresh.firstElementChild;
    if (!next) return;
    if (!reducedMotion()) next.classList.add("pm-bc-play");
    el.replaceWith(next);
  }

  let audio = null;
  function beep(kind) {
    if (!soundOn() || stadiumVolume() <= 0 || !["four", "six", "w"].includes(kind)) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume().catch((error) => console.warn("[Public Match] Stadium audio could not start.", error));
      const notes = kind === "six" ? [523, 659, 784, 1047] : kind === "four" ? [523, 784] : [330, 220];
      notes.forEach((freq, i) => {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.type = kind === "w" ? "sawtooth" : "triangle";
        o.frequency.value = freq;
        const t = audio.currentTime + i * 0.12;
        const speechDuck = window.ccNarrationSpeaking || (window.speechSynthesis && window.speechSynthesis.speaking) ? 0.45 : 1;
        const level = stadiumVolume() * 0.18 * speechDuck;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(g).connect(audio.destination);
        o.start(t);
        o.stop(t + 0.2);
      });
    } catch (e) {
      /* no sound on this device */
    }
  }

  function playNextCard() {
    cardTimer = null;
    const next = cardQueue.shift();
    if (!next) return;
    cardEntry = next;
    paintCard();
    beep(ballClass(next.ball));
    let ballAnimationMs = reducedMotion() ? 600 : CARD_MS;
    let wait = ballAnimationMs;
    if (groundOnLive()) {
      // Dec 29 2026: the ground plays the same ball; the next one waits until it has finished
      const ms = ground.play(next.ball, ballCardFor(next)?.big || "");
      groundBusyUntil = Date.now() + ms;
      ballAnimationMs = ms;
      setGroundNote(next.ball);
      wait = Math.max(wait, ms + 200);
    }
    liveBallReadyAt.set(next.ball, Date.now() + ballAnimationMs);
    playNextCelebration();
    if (cardQueue.length) cardTimer = setTimeout(playNextCard, wait);
  }

  // New balls since the last refresh go into the queue and play one after another (the most recent 8 at most).
  function queueBallCards(match) {
    const innings = (Array.isArray(match.scorebook?.innings) ? match.scorebook.innings : []).slice().sort((a, b) => a.inning_number - b.inning_number);
    const all = [];
    innings.forEach((inn) => {
      const scores = runningScores(inn);
      (inn.balls || []).forEach((ball) => all.push({ ball, inn, score: scores.get(ball) }));
    });
    queueLiveInningsAnnouncement(match);
    const key = (e) => e.ball.id || `${e.inn.inning_number}:${e.ball.over_number}.${e.ball.ball_number}:${e.ball.striker}:${e.ball.bowler}`;
    if (cardFirst) {
      cardFirst = false;
      all.forEach((e) => cardSeen.add(key(e)));
      cardEntry = all[all.length - 1] || null;
      return false;
    }
    // an undo / correction: show the latest ball as it is now
    const latest = all[all.length - 1] || null;
    const fresh = all.filter((e) => !cardSeen.has(key(e)));
    fresh.forEach((e) => cardSeen.add(key(e)));
    if (!fresh.length) {
      if (!cardQueue.length && !cardTimer && latest && cardEntry && key(latest) !== key(cardEntry)) cardEntry = latest;
      return false;
    }
    if (liveVoice.enabled) enqueueLiveCommentary(fresh);
    cardQueue.push(...fresh);
    if (cardQueue.length > 8) {
      cardQueue.splice(0, cardQueue.length - 8).forEach((entry) => skippedLiveBalls.add(entry.ball));
    }
    if (!cardTimer) playNextCard();
    return true;
  }

  // ---------- Dec 29 2026: live 2D ground, worm chart; Highlights use a separate 3D-style scene ----------
  let ground = null;
  let highlightScene = null;
  let groundBusyUntil = 0;
  const liveBallReadyAt = new WeakMap();
  const skippedLiveBalls = new WeakSet();
  let fieldMapVisible = false;
  const groundOk = () => Boolean(window.ccGround);
  const highlightSceneOk = () => Boolean(window.ccHighlights3d);
  function fieldMapButton() {
    return `<button type="button" class="pm-ground-btn" data-field-map aria-pressed="${fieldMapVisible}" title="Show illustrative field positions for a right-handed batter">Field positions</button>`;
  }
  function groundSlot(mode) {
    if (mode === "reel" && !groundOk() && !highlightSceneOk()) return "";
    if (mode !== "reel" && !groundOk()) return "";
    if (mode === "reel") {
      return `<div class="pm-ground pm-reel" data-ground-slot="reel">
          <div class="pm-ground-head"><span>🎬 3D highlights</span>
            <div class="pm-reel-controls">
              ${fieldMapButton()}
              <button type="button" class="pm-ground-btn" data-reel-voice title="Uses configured English voices and never selects a non-English voice" aria-pressed="${reel.narration}" ${reel.voiceAvailable ? "" : "disabled"}>${reel.voiceAvailable ? reel.narration ? "🔊 Narration on" : "🔈 Narration off" : "Narration unavailable"}</button>
              <button type="button" class="pm-ground-btn" data-reel aria-pressed="${reel.playing}">${reel.playing ? "⏹ Stop" : reel.index > 0 ? "▶ Play again" : "▶ Play highlights"}</button>
            </div></div>
          <div data-ground-mount></div>
          <p class="pm-field-map-note" data-field-map-note hidden>Illustrative right-handed field setting; the scorebook does not record exact player positions.</p>
          <p class="pm-reel-caption" data-reel-caption role="status" aria-live="polite">${reel.caption || (reel.voiceAvailable ? "Tap Play to watch the highlights with narration; use Narration to turn it off." : "Tap Play to watch the highlights unfold.")}${reel.voiceLabel ? `<small>Voice: ${esc(reel.voiceLabel)}</small>` : ""}</p>
          ${narrationSettingsHtml()}
        </div>`;
    }
    return `<div class="pm-ground" data-ground-slot="live">
        <div class="pm-ground-head"><span>🏟️ Live ground</span>${fieldMapButton()}</div>
        <div data-ground-mount></div>
        <p class="pm-field-map-note" data-field-map-note hidden>Illustrative right-handed field setting; the scorebook does not record exact player positions.</p>
        <p class="pm-ground-note" data-ground-note></p>
      </div>`;
  }
  function groundNote(ball) {
    if (!ball || !groundOk()) return "";
    const spot = window.ccGround.spotFor(ball);
    if (!spot) return "";
    return spot.marked ? "📍 Where the ball went: marked by the scorer" : "Where the ball went wasn't marked, so the direction shown is a guess";
  }
  function setGroundNote(ball) {
    const note = root && root.querySelector("[data-ground-note]");
    if (note) note.textContent = groundNote(ball);
  }
  function paintFieldMap() {
    const button = root && root.querySelector("[data-field-map]");
    if (button) button.setAttribute("aria-pressed", String(fieldMapVisible));
    const note = root && root.querySelector("[data-field-map-note]");
    if (note) note.hidden = !fieldMapVisible;
    if (ground) ground.setFieldMapVisible(fieldMapVisible);
    if (highlightScene) highlightScene.setFieldMapVisible(fieldMapVisible);
  }
  // after every redraw: put the (one, kept) ground back in its place, without stopping a ball that is playing
  function mountGround() {
    const mount = root && root.querySelector("[data-ground-mount]");
    if (!mount) return;
    const slot = mount.closest("[data-ground-slot]")?.dataset.groundSlot;
    if (slot === "reel" && highlightSceneOk()) {
      if (!highlightScene) highlightScene = window.ccHighlights3d.create();
      mount.appendChild(highlightScene.el);
      highlightScene.setFieldMapVisible(fieldMapVisible);
      return;
    }
    if (!groundOk()) return;
    if (!ground) ground = window.ccGround.create();
    mount.appendChild(ground.el);
    ground.setFieldMapVisible(fieldMapVisible);
    if (slot === "live") {
      if (Date.now() >= groundBusyUntil && cardEntry) ground.show(cardEntry.ball, ballCardFor(cardEntry)?.big || "");
      setGroundNote(cardEntry && cardEntry.ball);
    } else if (slot === "reel" && !reel.playing && Date.now() >= groundBusyUntil) {
      ground.clear();
    }
  }
  function groundOnLive() {
    return Boolean(ground && root && root.contains(ground.el) && ground.el.closest('[data-ground-slot="live"]'));
  }

  // Worm: runs after every over for each innings, wickets as dots (like the big score apps).
  function wormHtml(match, state) {
    const list = state.played;
    if (!list.length || !list.some((inn) => (inn.balls || []).filter(isLegal).length >= 6)) return "";
    const W = 320;
    const H = 170;
    const L = 30;
    const B = 22;
    const T = 8;
    const Rp = 8;
    const series = list.map((inn) => {
      const pts = [{ o: 0, r: 0 }];
      const wk = [];
      let runs = 0;
      let legal = 0;
      (inn.balls || []).forEach((b) => {
        runs += ballRuns(b);
        if (isLegal(b)) legal += 1;
        if (b.wicket && String(b.wicket_type || "").toLowerCase() !== "retired_out") wk.push({ o: legal / 6, r: runs });
        if (isLegal(b) && legal % 6 === 0) pts.push({ o: legal / 6, r: runs });
      });
      if (legal % 6) pts.push({ o: legal / 6, r: runs });
      return { team: inn.batting_team, pts, wk, limit: Number(inn.overs_limit || 20) };
    });
    const maxO = Math.max(1, ...series.map((x) => Math.max(x.limit, x.pts[x.pts.length - 1].o)));
    const top = Math.max(10, ...series.map((x) => x.pts[x.pts.length - 1].r));
    const step = top > 200 ? 50 : top > 80 ? 25 : top > 40 ? 10 : 5;
    const maxR = Math.ceil(top / step) * step;
    const X = (o) => L + (o / maxO) * (W - L - Rp);
    const Y = (r) => T + (1 - r / maxR) * (H - T - B);
    const colors = ["#2563eb", "#f97316"];
    const grid = [];
    for (let r = 0; r <= maxR; r += step) grid.push(`<line x1="${L}" x2="${W - Rp}" y1="${Y(r).toFixed(1)}" y2="${Y(r).toFixed(1)}" stroke="#e2e8f0" /><text x="${L - 5}" y="${(Y(r) + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748b">${r}</text>`);
    const oStep = maxO > 30 ? 10 : maxO > 10 ? 5 : maxO > 5 ? 2 : 1;
    for (let o = 0; o <= maxO; o += oStep) grid.push(`<text x="${X(o).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#64748b">${o}</text>`);
    const lines = series
      .map((x, i) => {
        const c = colors[i % 2];
        const path = x.pts.map((p, j) => `${j ? "L" : "M"}${X(p.o).toFixed(1)} ${Y(p.r).toFixed(1)}`).join(" ");
        const dots = x.wk.map((p) => `<circle cx="${X(p.o).toFixed(1)}" cy="${Y(p.r).toFixed(1)}" r="3.4" fill="#fff" stroke="${c}" stroke-width="2"><title>Wicket at ${p.r} runs</title></circle>`).join("");
        return `<path d="${path}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />${dots}`;
      })
      .join("");
    const key = series.map((x, i) => `<span><i style="background:${colors[i % 2]}"></i>${esc(x.team)} ${x.pts[x.pts.length - 1].r}</span>`).join("");
    return `<div class="pm-worm" data-worm><h2>Worm <small class="pm-muted">runs by over · ○ wicket</small></h2>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Worm chart: runs after each over">${grid.join("")}${lines}</svg>
        <p class="pm-worm-key">${key}</p></div>`;
  }

  // Highlights reel: the (filtered) highlights replayed on the ground one after another.
  const narrationManager = window.ccNarrationVoiceManager;
  const narrationAvailable = () => Boolean(narrationManager && narrationManager.isAvailable());
  const narrationSettings = () => narrationManager ? narrationManager.getSettings() : { autoNarration: true };
  const reelSpeechAvailable = narrationAvailable();
  const reel = {
    playing: false,
    index: 0,
    timer: null,
    animationTimer: null,
    voiceFallbackTimer: null,
    caption: "",
    voiceError: "",
    voiceLabel: "",
    list: [],
    current: null,
    runId: 0,
    activeCelebrationId: "",
    celebrationTimer: null,
    finaleEvents: [],
    narration: narrationSettings().autoNarration,
    voiceAvailable: reelSpeechAvailable,
    voiceId: 0,
    animationDone: false,
    voiceDone: true,
    announcedInning: null,
  };
  const plainText = (html) => String(html).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  function reelWord(it) {
    if (it.type === "wicket") return "OUT!";
    if (it.type === "six") return "SIX!";
    if (it.type === "four") return "FOUR!";
    if (it.icon === "🏆") return "WINNING BALL";
    const m = String(it.text).match(/<b>([^<]+)<\/b>/);
    return m ? plainText(m[1]).slice(0, 16) : "HIGHLIGHT";
  }
  function reelList() {
    const all = matchHighlights(lastData, matchState(lastData)).filter((it) => highlightFilter === "all" || it.type === highlightFilter);
    const out = [];
    all.forEach((it) => {
      const last = out[out.length - 1];
      if (last && last.b === it.b) {
        last.texts.push(it.text);
        if (it.type === "wicket" || (it.type === "milestone" && last.type !== "wicket")) last.word = reelWord(it);
      } else out.push({
        b: it.b,
        inn: it.inn,
        team: it.team,
        ball: it.ball,
        at: it.at,
        texts: [it.text],
        type: it.type,
        word: reelWord(it),
        celebrations: it.celebrations || [],
      });
    });
    return out;
  }
  function cancelReelSpeech() {
    reel.voiceId += 1;
    clearTimeout(reel.voiceFallbackTimer);
    reel.voiceFallbackTimer = null;
    if (narrationManager) narrationManager.cancel();
  }
  function replayVoiceGender() {
    const gender = String(lastData && lastData.replay_voice_gender || "male").toLowerCase() === "female" ? "female" : "male";
    window.ccMatchReplayGender = gender;
    return gender;
  }
  function narrationVoiceOptions(role, selected, voices) {
    const english = voices.filter((voice) => /^en(?:[-_]|$)/i.test(String(voice.lang || "")));
    const selectedExists = english.some((voice) => narrationManager.voiceKey(voice) === selected);
    const missingOption = selected && !selectedExists
      ? `<option value="${esc(selected)}" selected>Saved voice unavailable (using fallback)</option>`
      : "";
    const options = english.map((voice) => {
      const key = narrationManager.voiceKey(voice);
      return `<option value="${esc(key)}" ${key === selected ? "selected" : ""}>${esc(voice.name)} (${esc(voice.lang)})</option>`;
    }).join("");
    return `<option value="" ${selected ? "" : "selected"}>Automatic English selection</option>${missingOption}${options}`;
  }
  function narrationSettingsHtml() {
    if (!narrationManager) return "";
    const settings = narrationManager.getSettings();
    const diagnostics = narrationManager.diagnostics();
    const voices = narrationManager.getVoices();
    const accentOptions = (selected) => narrationManager.accents.map((accent) =>
      `<option value="${accent}" ${selected === accent ? "selected" : ""}>${accent === "en-CA" ? "Canadian" : accent === "en-US" ? "American" : "British"}</option>`
    ).join("");
    const voiceRows = diagnostics.voices.length
      ? diagnostics.voices.map((voice) => `<li><b>${esc(voice.name || "Unnamed voice")}</b> · ${esc(voice.lang || "language unknown")}${voice.isDefault ? " · browser default" : ""}</li>`).join("")
      : "<li>No local voices discovered.</li>";
    const testDisabled = narrationAvailable() ? "" : "disabled";
    return `<details class="pm-narration-settings" data-narration-settings>
      <summary>Commentary settings and voice diagnostics</summary>
      <div class="pm-narration-grid">
        <label>Main commentator accent
          <select data-narration-setting="mainAccent">${accentOptions(settings.mainAccent)}</select>
        </label>
        <label>Main commentator browser voice
          <select data-narration-setting="mainVoice">${narrationVoiceOptions("main", settings.mainVoice, voices)}</select>
        </label>
        <label>Cricket analyst accent
          <select data-narration-setting="analystAccent">${accentOptions(settings.analystAccent)}</select>
        </label>
        <label>Cricket analyst browser voice
          <select data-narration-setting="analystVoice">${narrationVoiceOptions("analyst", settings.analystVoice, voices)}</select>
        </label>
        <label>Narration speed <output data-narration-rate>${settings.rate.toFixed(2)}×</output>
          <input type="range" data-narration-setting="rate" min="0.75" max="1.25" step="0.05" value="${settings.rate}" aria-label="Narration speed" />
        </label>
        <label>Commentary volume <output data-narration-volume>${Math.round(settings.volume * 100)}%</output>
          <input type="range" data-narration-setting="volume" min="0" max="1" step="0.05" value="${settings.volume}" aria-label="Commentary volume" />
        </label>
        <label class="pm-narration-auto">
          <input type="checkbox" data-narration-setting="autoNarration" ${settings.autoNarration ? "checked" : ""} />
          Start Highlights narration automatically
        </label>
      </div>
      <div class="pm-narration-tests">
        <button type="button" data-test-narration="main" ${testDisabled}>Test main commentator</button>
        <button type="button" data-test-narration="analyst" ${testDisabled}>Test cricket analyst</button>
        <span data-narration-test-status role="status" aria-live="polite"></span>
      </div>
      <dl class="pm-narration-diagnostics">
        <dt>Browser / OS</dt><dd>${esc(diagnostics.browser)} · ${esc(diagnostics.os)}</dd>
        <dt>Speech synthesis</dt><dd>${diagnostics.speechSynthesisAvailable ? "Available" : "Unavailable"}</dd>
        <dt>Discovered voices</dt><dd>${diagnostics.voiceCount}</dd>
        <dt>Selected main voice</dt><dd>${esc(diagnostics.mainVoice)} <small>${esc(diagnostics.mainSelectionReason)}${diagnostics.cloudAvailable ? ` Browser fallback: ${esc(diagnostics.browserMainVoice)}.` : ""}</small></dd>
        <dt>Selected analyst voice</dt><dd>${esc(diagnostics.analystVoice)} <small>${esc(diagnostics.analystSelectionReason)}${diagnostics.cloudAvailable ? ` Browser fallback: ${esc(diagnostics.browserAnalystVoice)}.` : ""}</small></dd>
        <dt>Audio source</dt><dd>${esc(diagnostics.audioSource)}</dd>
        <dt>Fallback reason</dt><dd data-narration-fallback>${esc(diagnostics.fallbackReason || "None")}</dd>
      </dl>
      <details class="pm-narration-voice-list"><summary>Discovered voice inventory</summary><ul>${voiceRows}</ul></details>
      <p class="pm-narration-note">Cloud audio is preferred when Azure Speech is configured; browser voice choices are explicit fallbacks. The analyst uses a separate English voice from the main commentator.</p>
    </details>`;
  }
  function paintNarrationSettings() {
    const current = root && root.querySelector("[data-narration-settings]");
    if (!current) return;
    const wasOpen = current.open;
    current.outerHTML = narrationSettingsHtml();
    const replacement = root.querySelector("[data-narration-settings]");
    if (replacement) replacement.open = wasOpen;
  }
  function liveVoiceControl() {
    const supported = narrationAvailable();
    const label = !supported ? "Narration unavailable" : liveVoice.enabled ? "🔊 Live commentary on" : liveVoice.error ? "🔈 Retry live commentary" : "🔈 Enable live commentary";
    return `<div class="pm-live-voice">
      <button type="button" class="pm-live-voice-btn" data-live-voice aria-pressed="${liveVoice.enabled}" ${supported ? "" : "disabled"}>${label}</button>
      <span>${esc(liveVoice.error || (liveVoice.voiceLabel ? `Voice: ${liveVoice.voiceLabel}` : "Speak new deliveries as they arrive. Earlier balls won't be replayed."))}</span>
      <label class="pm-live-effect-setting">Effects volume
        <input type="range" data-stadium-volume min="0" max="100" step="5" value="${Math.round(stadiumVolume() * 100)}" aria-label="Stadium effects volume" />
      </label>
      <label class="pm-live-effect-setting pm-live-motion-setting">
        <input type="checkbox" data-celebration-motion ${celebrationMotionReduced() ? "checked" : ""} ${systemCelebrationMotionReduced() ? "disabled" : ""} />
        Reduce celebration motion
      </label>
      ${narrationSettingsHtml()}
    </div>`;
  }
  function paintLiveVoiceControl() {
    const button = root && root.querySelector("[data-live-voice]");
    if (button) {
      const supported = narrationAvailable();
      button.disabled = !supported;
      button.textContent = !supported ? "Narration unavailable" : liveVoice.enabled ? "🔊 Live commentary on" : liveVoice.error ? "🔈 Retry live commentary" : "🔈 Enable live commentary";
      button.setAttribute("aria-pressed", String(liveVoice.enabled));
    }
    const hint = root && root.querySelector(".pm-live-voice span");
    if (hint) hint.textContent = liveVoice.error || (liveVoice.voiceLabel ? `Voice: ${liveVoice.voiceLabel}` : "Speak new deliveries as they arrive. Earlier balls won't be replayed.");
    const footer = root && root.querySelector(".pm-foot");
    if (footer) footer.textContent = liveVoice.enabled ? "Live commentary checks for new deliveries every 3 seconds." : lastData && matchState(lastData).isLive ? "Updates by itself every 10 seconds." : "";
    const volume = root && root.querySelector("[data-stadium-volume]");
    if (volume) volume.value = String(Math.round(stadiumVolume() * 100));
    const motion = root && root.querySelector("[data-celebration-motion]");
    if (motion) motion.checked = celebrationMotionReduced();
    paintNarrationSettings();
  }
  function liveScorePhrase(entry) {
    const score = entry.score || {};
    const wickets = Number(score.wickets || 0);
    return `${Number(score.runs || 0)} for ${wickets} wicket${wickets === 1 ? "" : "s"} after ${spokenOverPhrase(overs(Number(score.legal || 0)))}`;
  }
  function caughtDismissal(ball, bowler) {
    const fielder = String(ball.fielder || "").trim();
    if (!fielder) return `caught off ${bowler}; the fielder's name was not recorded`;
    return same(fielder, bowler) ? `caught and bowled by ${fielder}` : `caught by ${fielder} off ${bowler}`;
  }
  function liveDeliveryCommentary(entry) {
    const ball = entry.ball || {};
    const batter = String(ball.striker || "the batter").trim();
    const bowler = String(ball.bowler || "the bowler").trim();
    const out = String(ball.wicket_player || batter).trim();
    const runs = Math.max(0, Number(ball.runs_bat) || 0);
    const extras = Math.max(0, Number(ball.extras_runs) || 0);
    const extraType = String(ball.extras_type || "").toLowerCase();
    let event = "";
    if (ball.wicket) {
      const fielder = String(ball.fielder || "").trim();
      const dismissal = String(ball.wicket_type || "").toLowerCase();
      const detail = {
        bowled: `bowled by ${bowler}`,
        caught: caughtDismissal(ball, bowler),
        lbw: `leg before wicket to ${bowler}`,
        run_out: `run out${fielder ? ` by ${fielder}` : ""}`,
        stumped: fielder ? `stumped by ${fielder}` : "stumped",
        hit_wicket: "hit wicket",
        retired_hurt: "retired hurt",
        retired_out: "retired out",
      }[dismissal] || "out";
      event = `Wicket! ${out} is ${detail}.`;
    } else if (extraType === "wide") {
      event = "Wide.";
    } else if (extraType === "no_ball") {
      event = "No-ball.";
    } else if (extraType === "bye" || extraType === "leg_bye") {
      event = `The team adds ${extras} ${extraType === "bye" ? "bye" : "leg bye"} run${extras === 1 ? "" : "s"}.`;
    } else if (runs === 6) {
      event = "Six! Six runs off the bat.";
    } else if (runs === 4) {
      event = "Four! Four runs off the bat.";
    } else if (runs > 0) {
      event = `${runs} run${runs === 1 ? "" : "s"} off the bat.`;
    } else {
      event = "Dot ball.";
    }
    if (ball.wicket && runs > 0) event += ` ${runs} run${runs === 1 ? "" : "s"} completed.`;
    else if (extraType === "wide" || extraType === "no_ball") {
      if (runs > 0) event += ` ${runs} run${runs === 1 ? "" : "s"} off the bat.`;
      if (extras > 0) event += ` ${extras} extra run${extras === 1 ? "" : "s"}.`;
    }
    return `Batter ${batter}. Bowler ${bowler}. ${event} Score ${liveScorePhrase(entry)}.`;
  }
  function finishLiveUtterance(id) {
    if (id !== liveVoice.utteranceId) return;
    clearTimeout(liveVoice.fallbackTimer);
    liveVoice.fallbackTimer = null;
    liveVoice.speaking = false;
    speakNextLiveDelivery();
  }
  function failLiveUtterance(id, error, message = "Narration couldn't play. Check browser audio permissions and try again.") {
    if (id !== liveVoice.utteranceId) return;
    console.error("[Public Match] Live narration failed.", error);
    liveVoice.utteranceId += 1;
    liveVoice.enabled = false;
    liveVoice.queue = [];
    liveVoice.announcedInning = null;
    liveVoice.speaking = false;
    liveVoice.error = message;
    clearTimeout(liveVoice.fallbackTimer);
    liveVoice.fallbackTimer = null;
    if (narrationManager) narrationManager.cancel();
    paintLiveVoiceControl();
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => !document.hidden && loadMatch(), POLL_MS);
  }
  async function speakLiveText(text) {
    if (!liveVoice.enabled || !narrationAvailable() || !text) return;
    const id = ++liveVoice.utteranceId;
    liveVoice.speaking = true;
    const details = narrationManager.diagnostics();
    liveVoice.voiceLabel = details.audioSource.startsWith("Azure Speech")
      ? details.mainVoice
      : details.browserMainVoice;
    paintLiveVoiceControl();
    narrationManager.speak(text, "main")
      .then((result) => {
        if (!result.cancelled) finishLiveUtterance(id);
      })
      .catch((error) => failLiveUtterance(id, error, error.message));
  }
  function speakNextLiveDelivery() {
    if (!liveVoice.enabled || liveVoice.speaking || !liveVoice.queue.length) return;
    const entry = liveVoice.queue.shift();
    speakLiveText(entry.inningsAnnouncement || liveDeliveryCommentary(entry));
  }
  function queueLiveInningsAnnouncement(match) {
    if (!liveVoice.enabled) return;
    const inning = currentLiveInning(match);
    const number = Number(inning?.inning_number);
    const announcement = inningsVoiceAnnouncement(inning);
    if (!announcement || number === liveVoice.announcedInning) return;
    liveVoice.announcedInning = number;
    liveVoice.queue.push({ inningsAnnouncement: announcement });
    speakNextLiveDelivery();
  }
  function enqueueLiveCommentary(entries) {
    liveVoice.queue.push(...entries);
    if (liveVoice.queue.length > 6) {
      const announcements = liveVoice.queue.filter((entry) => entry.inningsAnnouncement);
      const important = liveVoice.queue.filter((entry) => entry.ball &&
        (entry.ball.wicket || Number(entry.ball.runs_bat || 0) === 4 || Number(entry.ball.runs_bat || 0) === 6)).slice(-3);
      const recent = liveVoice.queue.slice(-3);
      const keep = new Set([...announcements, ...important, ...recent]);
      liveVoice.queue = liveVoice.queue.filter((entry) => keep.has(entry));
    }
    speakNextLiveDelivery();
  }
  function stopLiveNarration() {
    liveVoice.enabled = false;
    liveVoice.queue = [];
    liveVoice.announcedInning = null;
    liveVoice.utteranceId += 1;
    liveVoice.speaking = false;
    clearTimeout(liveVoice.fallbackTimer);
    liveVoice.fallbackTimer = null;
    if (narrationManager) narrationManager.cancel();
    paintLiveVoiceControl();
  }
  function toggleLiveNarration() {
    if (!narrationAvailable()) return;
    if (liveVoice.enabled) {
      stopLiveNarration();
    } else {
      liveVoice.enabled = true;
      liveVoice.queue = [];
      liveVoice.error = "";
      const inning = currentLiveInning(lastData);
      const announcement = inningsVoiceAnnouncement(inning);
      liveVoice.announcedInning = announcement ? Number(inning.inning_number) : null;
      paintLiveVoiceControl();
      speakLiveText(`Live commentary is on. ${announcement || "Waiting for an innings to begin."}`);
    }
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(loadMatch, liveVoice.enabled ? 0 : POLL_MS);
  }
  function spokenReelScore(value) {
    const score = String(value || "");
    const parsed = score.match(/^\s*([\d,]+)\s*\/\s*(\d+)(?:\s*\(([^)]*)\))?/);
    if (!parsed) return score.replace(/\//g, " for ");
    const wickets = Number(parsed[2]);
    const phrase = `${parsed[1].replace(/,/g, "")} for ${wickets} wicket${wickets === 1 ? "" : "s"}`;
    const overText = parsed[3] ? spokenOverPhrase(parsed[3]) : "";
    return `${phrase}${overText ? ` after ${overText}` : ""}`;
  }
  function spokenOverPhrase(value) {
    const parsed = String(value || "").match(/^\s*(\d+)(?:\.(\d+))?/);
    if (!parsed) return String(value || "").replace(/\//g, " ");
    const completedOvers = Number(parsed[1]);
    const balls = Number(parsed[2] || 0);
    const overText = `${completedOvers} over${completedOvers === 1 ? "" : "s"}`;
    if (!balls) return overText;
    return `${overText} and ${balls} ball${balls === 1 ? "" : "s"}`;
  }
  function maybeScheduleReelNext() {
    if (!reel.playing || !reel.animationDone || !reel.voiceDone || reel.timer) return;
    reel.timer = setTimeout(reelStep, 250);
  }
  function showReelCelebration(event, duration = event.duration) {
    if (!event || !window.ccCelebrate) return false;
    const eventId = `highlights:${reel.runId}:${event.id}`;
    const shown = window.ccCelebrate(event.kind, event.title, event.subtitle, {
      eventId,
      duration,
      reduced: celebrationMotionReduced(),
    });
    if (!shown) return false;
    reel.activeCelebrationId = eventId;
    if (soundOn() && stadiumVolume() > 0 && window.ccPlayStadiumSound) {
      window.ccPlayStadiumSound(event.soundKind || event.kind, stadiumVolume());
    }
    return true;
  }
  function cancelReelCelebration() {
    clearTimeout(reel.celebrationTimer);
    reel.celebrationTimer = null;
    if (!reel.activeCelebrationId) return;
    if (window.ccCancelCelebration) window.ccCancelCelebration(reel.activeCelebrationId);
    if (window.ccStopStadiumSound) window.ccStopStadiumSound();
    reel.activeCelebrationId = "";
  }
  function replayFinaleEvents(match) {
    const events = [];
    const result = String(match.result || "").trim();
    const finished = String(match.status || "").toLowerCase() === "completed" || Boolean(result && !/^tbd$/i.test(result));
    if (finished && result && !/^tbd$/i.test(result)) {
      events.push({
        id: `${match.id}|highlights-win|${result}`,
        kind: "win",
        title: /tied/i.test(result) ? "WHAT A FINISH!" : "WINNERS!",
        subtitle: result,
        soundKind: "win",
      });
    }
    const manOfMatch = String(match.lineups?.man_of_match || match.man_of_match || "").trim();
    if (finished && manOfMatch) {
      events.push({
        id: `${match.id}|highlights-player-of-the-match|${manOfMatch}`,
        kind: "player_of_match",
        title: "PLAYER OF THE MATCH",
        subtitle: manOfMatch,
        soundKind: "player_of_match",
      });
    }
    return events;
  }
  function speakReelText(text) {
    if (!reel.narration || !reel.voiceAvailable || !text) {
      reel.voiceDone = true;
      maybeScheduleReelNext();
      return;
    }
    const voiceId = ++reel.voiceId;
    reel.voiceDone = false;
    const finish = () => {
      if (voiceId !== reel.voiceId) return;
      clearTimeout(reel.voiceFallbackTimer);
      reel.voiceFallbackTimer = null;
      reel.voiceDone = true;
      maybeScheduleReelNext();
    };
    const fail = (error, message = "Narration couldn't play. Check browser audio permissions and try again.") => {
      if (voiceId !== reel.voiceId) return;
      console.error("[Public Match] Highlights narration failed.", error);
      reel.narration = false;
      cancelReelSpeech();
      reel.voiceDone = true;
      reel.voiceError = message;
      paintReel();
      maybeScheduleReelNext();
    };
    const details = narrationManager.diagnostics();
    reel.voiceLabel = details.audioSource.startsWith("Azure Speech")
      ? details.analystVoice
      : details.browserAnalystVoice;
    reel.voiceError = "";
    paintReel();
    narrationManager.speak(text, "analyst")
      .then((result) => {
        if (voiceId !== reel.voiceId || result.cancelled) return;
        finish();
      })
      .catch((error) => fail(error, error.message));
  }
  function speakReelHighlight(it) {
    if (!reel.narration || !narrationAvailable() || !it) {
      reel.voiceDone = true;
      maybeScheduleReelNext();
      return;
    }
    const ball = it.b || {};
    const batter = String(ball.striker || ball.wicket_player || "The batter").trim();
    const bowler = String(ball.bowler || "the bowler").trim();
    const runs = Math.max(0, Number(ball.runs_bat) || 0);
    const runText = runs ? `${batter} scored ${runs} run${runs === 1 ? "" : "s"} off the bat.` : "No runs were scored off the bat.";
    const extras = Math.max(0, Number(ball.extras_runs) || 0);
    const extraText = extras ? `The team added ${extras} extra run${extras === 1 ? "" : "s"}.` : "";
    const dismissedBatter = String(ball.wicket_player || batter).trim();
    const dismissal = String(ball.wicket_type || "").toLowerCase();
    const wicketText = !ball.wicket ? ""
      : dismissal === "caught"
        ? `Wicket: ${dismissedBatter} is ${caughtDismissal(ball, bowler)}.`
        : dismissal === "bowled"
          ? `Wicket! ${dismissedBatter} is bowled by ${bowler}.`
          : `Wicket: ${dismissedBatter} is out.`;
    const milestoneText = it.texts.map(plainText).find((line) => /\b(FIFTY|HUNDRED|150 UP|DOUBLE HUNDRED|FIVE WICKETS|HAT-TRICK)\b/i.test(line)) || "";
    const number = Number(it.inn?.inning_number);
    const inningText = number !== reel.announcedInning ? inningsVoiceAnnouncement(it.inn) : "";
    if (inningText) reel.announcedInning = number;
    const text = [
      inningText,
      `Batter ${batter}. Bowler ${bowler}.`,
      runText,
      extraText,
      wicketText,
      milestoneText,
      `Score: ${spokenReelScore(it.at)}.`,
    ].filter(Boolean).join(" ");
    speakReelText(text);
  }
  function paintReel() {
    reel.voiceAvailable = narrationAvailable();
    const cap = root && root.querySelector("[data-reel-caption]");
    if (cap) cap.innerHTML = `${reel.caption}${reel.voiceError ? `<small class="pm-reel-voice-error">${esc(reel.voiceError)}</small>` : reel.voiceLabel ? `<small>Voice: ${esc(reel.voiceLabel)}</small>` : ""}`;
    const btn = root && root.querySelector("[data-reel]");
    if (btn) {
      btn.textContent = reel.playing ? "⏹ Stop" : reel.index > 0 ? "▶ Play again" : "▶ Play highlights";
      btn.setAttribute("aria-pressed", String(reel.playing));
    }
    const voiceBtn = root && root.querySelector("[data-reel-voice]");
    if (voiceBtn) {
      voiceBtn.textContent = reel.voiceAvailable ? reel.narration ? "🔊 Narration on" : "🔈 Narration off" : "Narration unavailable";
      voiceBtn.setAttribute("aria-pressed", String(reel.narration));
    }
  }
  function reelStep() {
    reel.timer = null;
    if (!reel.playing) return;
    const it = reel.list[reel.index];
    if (!it || (highlightScene ? !root.contains(highlightScene.el) : !ground || !root.contains(ground.el))) {
      if (it) cancelReelCelebration();
      if (!it && reel.finaleEvents.length) {
        const finale = reel.finaleEvents.shift();
        const duration = finale.kind === "player_of_match" ? 7000 : 5200;
        if (showReelCelebration(finale, duration)) {
          reel.timer = setTimeout(reelStep, duration + 250);
          return;
        }
      }
      reel.playing = false;
      cancelReelSpeech();
      reel.caption = it ? reel.caption : `That's all ${reel.list.length} highlight${reel.list.length === 1 ? "" : "s"}. ${esc(lastData?.result || "")}`;
      reel.current = null;
      paintReel();
      return;
    }
    reel.current = it;
    let ms;
    let spot = null;
    if (highlightScene) {
      const bowlingTeam = it.inn?.bowling_team || "";
      const bowlingSide = same(bowlingTeam, lastData?.club_name) ? "club" : "opponent";
      const bowlingLineup = Array.isArray(lastData?.lineups?.[bowlingSide]) ? lastData.lineups[bowlingSide] : [];
      const bowlingRoles = lastData?.lineups?.roles?.[bowlingSide] || {};
      const wicketKeeper = bowlingRoles.keeper || bowlingLineup.find((name) => same(lastData?.player_roles?.[name], "Wicket keeper")) || "";
      ms = highlightScene.play(it, {
        photos: lastData?.player_photos || {},
        battingTeam: it.inn?.batting_team || it.team,
        bowlingTeam,
        wicketKeeper,
        fielders: bowlingLineup.filter((name) => typeof name === "string" && name.trim() && !same(name, it.b?.bowler) && !same(name, wicketKeeper)),
      });
      spot = window.ccGround?.spotFor(it.b) || null;
    } else {
      ms = ground.play(it.b, it.word);
      groundBusyUntil = Date.now() + ms;
      spot = window.ccGround.spotFor(it.b);
    }
    const direction = spot && !spot.marked ? " · direction is a guess" : "";
    reel.caption = `${it.texts.join(" · ")}<small>Ball ${esc(it.ball)} · ${esc(it.at)} · ${reel.index + 1} of ${reel.list.length}${direction}</small>`;
    paintReel();
    const celebration = it.celebrations[0];
    if (celebration) {
      reel.celebrationTimer = setTimeout(() => {
        reel.celebrationTimer = null;
        if (reel.playing && reel.current === it) {
          showReelCelebration(celebration, Math.min(celebration.duration, Math.max(1800, ms + 500)));
        }
      }, Math.max(0, ms));
    }
    reel.index += 1;
    reel.animationDone = false;
    reel.voiceDone = !reel.narration;
    clearTimeout(reel.animationTimer);
    reel.animationTimer = setTimeout(() => {
      reel.animationTimer = null;
      reel.animationDone = true;
      maybeScheduleReelNext();
    }, Math.max(1800, ms + 500));
    if (reel.narration) speakReelHighlight(it);
  }
  function toggleReel() {
    if (reel.playing) {
      stopReel();
      reel.caption = "Stopped. Tap Play to watch again from the start.";
      reel.index = 1;
      groundBusyUntil = 0;
      if (highlightScene) highlightScene.clear();
      paintReel();
      return;
    }
    reel.list = reelList();
    if (!reel.list.length) return;
    reel.runId += 1;
    cancelReelCelebration();
    reel.finaleEvents = replayFinaleEvents(lastData);
    reel.voiceError = "";
    reel.playing = true;
    reel.index = 0;
    reel.announcedInning = null;
    const box = root.querySelector(".pm-reel");
    if (box) {
      const stickyHead = root.querySelector(".pm-head");
      const stickyBottom = stickyHead ? stickyHead.getBoundingClientRect().bottom : 0;
      const boxRect = box.getBoundingClientRect();
      if (boxRect.bottom > window.innerHeight || boxRect.top < stickyBottom + 12) {
        window.scrollTo({
          top: Math.max(0, window.scrollY + boxRect.top - stickyBottom - 16),
          behavior: reducedMotion() ? "auto" : "smooth",
        });
      }
    }
    const firstInning = matchState(lastData).innings[0];
    const intro = reel.narration ? inningsVoiceAnnouncement(firstInning) : "";
    if (intro) {
      reel.announcedInning = Number(firstInning.inning_number);
      reel.animationDone = true;
      speakReelText(intro);
    } else {
      reelStep();
    }
  }
  function stopReel() {
    clearTimeout(reel.timer);
    clearTimeout(reel.animationTimer);
    clearTimeout(reel.celebrationTimer);
    reel.timer = null;
    reel.animationTimer = null;
    reel.celebrationTimer = null;
    reel.animationDone = false;
    reel.voiceDone = true;
    cancelReelSpeech();
    cancelReelCelebration();
    reel.finaleEvents = [];
    reel.playing = false;
    reel.index = 0;
    reel.current = null;
    reel.caption = "";
    reel.voiceError = "";
    if (highlightScene) highlightScene.clear();
  }

  // ---------- Dec 28 2026: Highlights tab (finished matches) ----------
  let highlightFilter = "all";
  function matchHighlights(match, state) {
    const items = [];
    const celebrationEvents = window.ccLiveCelebrations ? window.ccLiveCelebrations.analyze(match).events : [];
    const celebrationsByBall = new Map();
    celebrationEvents.forEach((event) => {
      if (!celebrationsByBall.has(event.ball)) celebrationsByBall.set(event.ball, []);
      celebrationsByBall.get(event.ball).push(event);
    });
    state.played.forEach((inn) => {
      const scores = runningScores(inn);
      const batRuns = {};
      const bowlerWkts = {};
      const streak = {}; // bowler -> wickets on his balls in a row (a hat-trick is 3; wides / no balls don't break it)
      const balls = inn.balls || [];
      balls.forEach((b, index) => {
        const sc = scores.get(b);
        const at = `${sc.runs}/${sc.wickets} (${overs(sc.legal)} ov)`;
        const base = { inn, b, ball: ballNo(b), at, team: inn.batting_team, celebrations: celebrationsByBall.get(b) || [] };
        const kind = ballClass(b);
        const fromBat = !["bye", "leg_bye"].includes(b.extras_type);
        const retired = ["retired_out", "retired_hurt"].includes(String(b.wicket_type || "").toLowerCase());
        const before = batRuns[b.striker] || 0;
        if (fromBat) batRuns[b.striker] = before + Number(b.runs_bat || 0);
        const after = batRuns[b.striker] || 0;
        if (b.wicket && !retired) {
          bowlerWkts[b.bowler] = (bowlerWkts[b.bowler] || 0) + (["run_out", "retired_hurt"].includes(String(b.wicket_type || "").toLowerCase()) ? 0 : 1);
          const out = b.wicket_player || b.striker;
          items.push({ ...base, type: "wicket", icon: "☝️", text: `<b>OUT!</b> ${esc(out)} ${esc(howOut(b))} for ${batRuns[out] || 0}` });
        } else if (kind === "six" || (b.extras_type === "no_ball" && Number(b.runs_bat) === 6)) {
          items.push({ ...base, type: "six", icon: "🚀", text: `<b>SIX</b> by ${esc(b.striker)} off ${esc(b.bowler)}` });
        } else if (kind === "four" || (b.extras_type === "no_ball" && Number(b.runs_bat) === 4)) {
          items.push({ ...base, type: "four", icon: "🏏", text: `<b>FOUR</b> by ${esc(b.striker)} off ${esc(b.bowler)}` });
        }
        [50, 100, 150, 200].forEach((mark) => {
          // Dec 28 2026: 150 said "HUNDRED" - each mark has its own name; the batter's score now in brackets
          const label = { 50: "FIFTY", 100: "HUNDRED", 150: "150 UP", 200: "DOUBLE HUNDRED" }[mark];
          if (before < mark && after >= mark) items.push({ ...base, type: "milestone", icon: mark >= 100 ? "💯" : "⭐", text: `<b>${label}</b> for ${esc(b.striker)} (${after})` });
        });
        if (b.wicket && !retired && bowlerWkts[b.bowler] === 5) items.push({ ...base, type: "milestone", icon: "🖐️", text: `<b>FIVE WICKETS</b> for ${esc(b.bowler)}` });
        const bowlerWicket = b.wicket && !retired && !["run_out", "retired_hurt"].includes(String(b.wicket_type || "").toLowerCase());
        if (bowlerWicket) {
          streak[b.bowler] = (streak[b.bowler] || 0) + 1;
          if (streak[b.bowler] === 3) items.push({ ...base, type: "milestone", icon: "🎩", text: `<b>HAT-TRICK</b> for ${esc(b.bowler)}!` });
        } else if (isLegal(b)) {
          streak[b.bowler] = 0;
        }
        if (index === balls.length - 1 && state.done && inn === state.played[state.played.length - 1] && match.result && !/^tbd$/i.test(String(match.result))) {
          items.push({ ...base, type: "milestone", icon: "🏆", text: `<b>${esc(match.result)}</b> - the last ball` });
        }
        (base.celebrations || [])
          .filter((event) => event.kind === "team" || event.kind === "partnership")
          .forEach((event) => {
            items.push({
              ...base,
              type: "milestone",
              icon: event.kind === "team" ? "🏟️" : "🤝",
              text: `<b>${esc(event.title)}</b> ${esc(event.subtitle)}`,
            });
          });
      });
    });
    return items;
  }

  function highlightsText(match, items) {
    const head = `🏏 ${match.club_name || "Team 1"} v ${match.opponent || "Team 2"}${match.date_label ? ` · ${match.date_label}` : ""}\n${match.result || ""}\n`;
    const strip = (html) => String(html).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    let team = "";
    const lines = [];
    items.forEach((it) => {
      if (it.team !== team) {
        team = it.team;
        lines.push(`\n${team} innings`);
      }
      lines.push(`${it.icon} ${it.ball} ${strip(it.text)} - ${it.at}`);
    });
    return `${head}${lines.join("\n")}\n\n${window.location.origin}${window.location.pathname}`;
  }

  function renderHighlightsTab(match, state) {
    const all = matchHighlights(match, state);
    if (!all.length) return '<p class="pm-empty">No highlights in this match.</p>';
    const counts = { all: all.length, wicket: 0, six: 0, four: 0, milestone: 0 };
    all.forEach((it) => (counts[it.type] += 1));
    const labels = { all: "All", wicket: "Wickets", six: "Sixes", four: "Fours", milestone: "Milestones" };
    if (!counts[highlightFilter]) highlightFilter = "all";
    const chips = Object.keys(labels)
      .filter((k) => counts[k])
      .map((k) => `<button type="button" class="pm-hl-chip${k === highlightFilter ? " on" : ""}" data-hl-filter="${k}" aria-pressed="${k === highlightFilter}">${labels[k]} <small>${counts[k]}</small></button>`)
      .join("");
    const items = all.filter((it) => highlightFilter === "all" || it.type === highlightFilter);
    let team = "";
    const rows = [];
    items.forEach((it) => {
      if (it.team !== team) {
        team = it.team;
        rows.push(`<li class="pm-hl-inn">${esc(team)} innings</li>`);
      }
      rows.push(`<li class="pm-hl is-${it.type}"><span class="pm-hl-icon" aria-hidden="true">${it.icon}</span><span class="pm-hl-ball">${esc(it.ball)}</span><span class="pm-hl-text">${it.text}</span><span class="pm-hl-at">${esc(it.at)}</span></li>`);
    });
    return `<div class="pm-hl-head"><h2>Match highlights</h2><button type="button" class="pm-link" data-hl-copy>📋 Copy for WhatsApp</button></div>
      <div class="pm-hl-chips" role="group" aria-label="Show">${chips}</div>
      ${groundSlot("reel")}
      <ol class="pm-hl-list">${rows.join("")}</ol>
      <p class="pm-hl-status" data-hl-status role="status"></p>
      ${wormHtml(match, state)}`;
  }

  // ---------- page ----------
  function render(match) {
    window.ccMatchReplayGender = replayVoiceGender();
    const state = matchState(match);
    if (state.done && activeTab === "live") activeTab = "scorecard";
    if (activeTab === "highlights" && !(state.done && state.played.length)) activeTab = state.done ? "scorecard" : "live";
    if (activeTab !== "live" && liveVoice.enabled) stopLiveNarration();
    const body = activeTab === "scorecard" ? renderScorecardTab(match, state) : activeTab === "commentary" ? renderCommentaryTab(match, state) : activeTab === "highlights" ? renderHighlightsTab(match, state) : renderLive(match, state);
    const updated = document.getElementById("pmUpdated")?.textContent || "";
    root.innerHTML = `
      ${renderHeader(match, state)}
      <div class="pm-actions">
        <a class="pm-download" href="/api/public/match/${encodeURIComponent(match.id)}/scorecard.pdf" download>
          Download complete scorecard (PDF)
        </a>
        ${match.can_delete_incomplete ? `<button class="pm-delete-match" type="button" data-delete-match="${esc(match.id)}">Delete incomplete match</button>` : ""}
        ${match.can_delete_completed ? `<button class="pm-delete-match" type="button" data-delete-match="${esc(match.id)}">Delete this wrong scorecard</button>` : ""}
      </div>
      <p class="pm-action-status" data-delete-status role="status" aria-live="polite"></p>
      ${renderTabs(state.done, state.played.length > 0)}
      <section class="pm-body" role="tabpanel">${body}</section>
      <p class="pm-foot">${liveVoice.enabled ? "Live commentary checks for new deliveries every 3 seconds." : state.isLive ? "Updates by itself every 10 seconds." : ""}</p>`;
    const stamp = document.getElementById("pmUpdated");
    if (stamp) stamp.textContent = updated;
    if (activeTab !== "highlights" && reel.playing) stopReel();
    mountGround();
    paintFieldMap();
  }

  window.addEventListener("ccnarrationvoiceschange", () => {
    reel.voiceAvailable = narrationAvailable();
    paintLiveVoiceControl();
    paintReel();
    paintNarrationSettings();
  });
  window.addEventListener("ccnarrationsettingschange", () => {
    const shouldNarrate = narrationSettings().autoNarration;
    const wasNarrating = reel.narration;
    reel.narration = shouldNarrate;
    if (reel.playing && wasNarrating && !shouldNarrate) {
      cancelReelSpeech();
      reel.voiceDone = true;
      maybeScheduleReelNext();
    } else if (reel.playing && !wasNarrating && shouldNarrate && reel.current) {
      clearTimeout(reel.timer);
      reel.timer = null;
      speakReelHighlight(reel.current);
    }
    paintLiveVoiceControl();
    paintReel();
    paintNarrationSettings();
  });

  root?.addEventListener("click", async (event) => {
    if (!lastData) return;
    const testNarration = event.target.closest("[data-test-narration]");
    if (testNarration && narrationManager) {
      const status = root.querySelector("[data-narration-test-status]");
      testNarration.disabled = true;
      if (status) status.textContent = "Playing the fixed English test sentence…";
      narrationManager.testVoice(testNarration.dataset.testNarration)
        .then(() => {
          if (status) status.textContent = "Test narration finished.";
        })
        .catch((error) => {
          console.error("[Public Match] Test narration failed.", error);
          if (status) status.textContent = error.message || "Test narration failed.";
        })
        .finally(() => {
          testNarration.disabled = !narrationAvailable();
        });
      return;
    }
    if (event.target.closest("[data-ball-sound]")) {
      try {
        localStorage.setItem("ccBallSound", soundOn() ? "off" : "on");
      } catch (e) {
        /* private mode */
      }
      if (soundOn()) {
        if (window.ccPrimeStadiumAudio) window.ccPrimeStadiumAudio();
        beep("four");
      } else if (window.ccStopStadiumSound) {
        window.ccStopStadiumSound();
      }
      const button = event.target.closest("[data-ball-sound]");
      button.textContent = soundOn() ? "🔊 Stadium sound on" : "🔈 Stadium sound off";
      button.setAttribute("aria-pressed", String(soundOn()));
      return;
    }
    const reducedCelebrations = event.target.closest("[data-celebration-motion]");
    if (reducedCelebrations) {
      try {
        localStorage.setItem("ccReducedCelebrationMotion", reducedCelebrations.checked ? "on" : "off");
      } catch (e) {
        /* private mode */
      }
      return;
    }
    if (event.target.closest("[data-reel]")) {
      toggleReel();
      return;
    }
    if (event.target.closest("[data-field-map]")) {
      fieldMapVisible = !fieldMapVisible;
      paintFieldMap();
      return;
    }
    if (event.target.closest("[data-live-voice]")) {
      toggleLiveNarration();
      return;
    }
    if (event.target.closest("[data-reel-voice]")) {
      reel.narration = !reel.narration;
      narrationManager.updateSettings({ autoNarration: reel.narration });
      reel.voiceError = "";
      if (reel.narration && reel.playing && reel.current) {
        clearTimeout(reel.timer);
        reel.timer = null;
        speakReelHighlight(reel.current);
      } else if (!reel.narration) {
        cancelReelSpeech();
        reel.voiceDone = true;
        maybeScheduleReelNext();
      }
      paintReel();
      return;
    }
    const filter = event.target.closest("[data-hl-filter]");
    if (filter) {
      stopReel();
      groundBusyUntil = 0;
      highlightFilter = filter.dataset.hlFilter;
      render(lastData);
      return;
    }
    if (event.target.closest("[data-hl-copy]")) {
      const text = highlightsText(lastData, matchHighlights(lastData, matchState(lastData)).filter((it) => highlightFilter === "all" || it.type === highlightFilter));
      const status = root.querySelector("[data-hl-status]");
      try {
        await navigator.clipboard.writeText(text);
        if (status) status.textContent = "✅ Copied - paste it in WhatsApp.";
      } catch (e) {
        window.prompt("Copy the highlights:", text);
      }
      return;
    }
    const deleteButton = event.target.closest("[data-delete-match]");
    if (deleteButton) {
      if (!lastData.can_delete_incomplete && !lastData.can_delete_completed) return;
      const opponent = lastData.opponent || "this match";
      const ask = lastData.can_delete_incomplete
        ? `Delete the incomplete match against ${opponent}? Started scoring will be removed.`
        : `The match against ${opponent} is FINISHED. Delete it and its whole scorecard for everyone? This can't be undone.`;
      if (!window.confirm(ask)) return;
      deleteIncompleteMatch(lastData, deleteButton);
      return;
    }
    const tab = event.target.closest("[data-tab]");
    if (tab) {
      activeTab = tab.dataset.tab;
      try {
        history.replaceState(null, "", activeTab === "live" ? window.location.pathname : `#${activeTab}`);
      } catch (e) {
        /* ignore */
      }
      render(lastData);
      if (tab.classList.contains("pm-link")) root.querySelector(".pm-tabbar")?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    const pubInn = event.target.closest("[data-sc-inn]");
    if (pubInn) {
      const box = pubInn.closest(".pm-inn");
      box.classList.toggle("open");
      pubInn.setAttribute("aria-expanded", box.classList.contains("open") ? "true" : "false");
      return;
    }
    const inn = event.target.closest("[data-inn]");
    if (inn) {
      const state = matchState(lastData);
      const latest = state.played.length ? state.played[state.played.length - 1].inning_number : 1;
      if (!openInnings) openInnings = new Set([latest]);
      const n = Number(inn.dataset.inn);
      if (openInnings.has(n)) openInnings.delete(n);
      else openInnings.add(n);
      render(lastData);
    }
  });

  root?.addEventListener("input", (event) => {
    const setting = event.target.closest("[data-narration-setting]");
    if (setting && ["rate", "volume"].includes(setting.dataset.narrationSetting) && narrationManager) {
      const value = Number(setting.value);
      narrationManager.updateSettings({ [setting.dataset.narrationSetting]: value });
      const output = root.querySelector(`[data-narration-${setting.dataset.narrationSetting}]`);
      if (output) output.textContent = setting.dataset.narrationSetting === "rate" ? `${value.toFixed(2)}×` : `${Math.round(value * 100)}%`;
      return;
    }
    const volume = event.target.closest("[data-stadium-volume]");
    if (!volume) return;
    const value = Math.max(0, Math.min(100, Number(volume.value) || 0));
    try {
      localStorage.setItem("ccStadiumVolume", String(value));
    } catch (e) {
      /* private mode */
    }
  });
  root?.addEventListener("change", (event) => {
    const setting = event.target.closest("[data-narration-setting]");
    if (!setting || !narrationManager || ["rate", "volume"].includes(setting.dataset.narrationSetting)) return;
    const key = setting.dataset.narrationSetting;
    narrationManager.updateSettings({ [key]: key === "autoNarration" ? setting.checked : setting.value });
  });

  async function deleteIncompleteMatch(match, button) {
    const status = root.querySelector("[data-delete-status]");
    button.disabled = true;
    if (status) status.textContent = "Deleting incomplete match…";
    try {
      const token = localStorage.getItem("cricketClubAppAuthToken") || "";
      const response = await fetch(
        `/api/admin/clubs/${encodeURIComponent(match.club_id)}/fixtures/${encodeURIComponent(match.id)}${match.can_delete_incomplete ? "" : "?finished=1"}`,
        {
          method: "DELETE",
          headers: { Accept: "application/json", "X-Auth-Token": token },
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "The match could not be deleted.");
      clearTimeout(refreshTimer);
      root.innerHTML = `
        <section class="pm-deleted" role="status" aria-live="polite">
          <h1>Match deleted</h1>
          <p>The match and its scorebook have been removed.</p>
          <a class="pm-download" href="/score">Start a new match</a>
          <a href="/fixtures">View fixtures</a>
        </section>`;
    } catch (error) {
      button.disabled = false;
      if (status) status.textContent = error.message || "The match could not be deleted.";
    }
  }

  // ---------- spectator celebrations from confirmed scorebook events ----------
  const celebrationTracker = window.ccLiveCelebrations && window.ccLiveCelebrations.create(window.ccLiveCelebrationConfig || {});
  const celebrationQueue = [];
  let activeCelebration = null;
  let celebrationTimer = null;
  let refreshTimer = null;

  function cancelActiveCelebration() {
    clearTimeout(celebrationTimer);
    celebrationTimer = null;
    if (activeCelebration) {
      if (window.ccCancelCelebration) window.ccCancelCelebration(activeCelebration.id);
      if (window.ccStopStadiumSound) window.ccStopStadiumSound();
      activeCelebration = null;
    }
  }

  function playNextCelebration() {
    if (activeCelebration || celebrationTimer || !celebrationQueue.length) return;
    const next = celebrationQueue[0];
    if (next.ball && cardQueue.some((entry) => entry.ball === next.ball)) return;
    const ballReadyAt = next.ball && liveBallReadyAt.get(next.ball);
    const waitForBall = ballReadyAt
      ? Math.max(0, ballReadyAt - Date.now())
      : Math.max(0, groundBusyUntil - Date.now());
    if (waitForBall > 0 && (ballReadyAt || (root && root.querySelector('[data-ground-slot="live"]')))) {
      celebrationTimer = setTimeout(() => {
        celebrationTimer = null;
        playNextCelebration();
      }, waitForBall);
      return;
    }
    celebrationQueue.shift();
    if (!window.ccCelebrate) {
      setTimeout(playNextCelebration, 0);
      return;
    }
    const shown = window.ccCelebrate(next.kind, next.title, next.subtitle, {
      eventId: next.id,
      duration: next.duration,
      reduced: celebrationMotionReduced(),
    });
    if (!shown) {
      setTimeout(playNextCelebration, 0);
      return;
    }
    activeCelebration = next;
    if (soundOn() && stadiumVolume() > 0 && window.ccPlayStadiumSound) {
      window.ccPlayStadiumSound(next.soundKind, stadiumVolume());
    }
    celebrationTimer = setTimeout(() => {
      activeCelebration = null;
      celebrationTimer = null;
      playNextCelebration();
    }, next.duration + 250);
  }

  function syncLiveCelebrations(match) {
    if (!celebrationTracker) return;
    const update = celebrationTracker.sync(match);
    const current = update.currentEventIds;
    if (activeCelebration && !current.has(activeCelebration.id)) cancelActiveCelebration();
    for (let i = celebrationQueue.length - 1; i >= 0; i -= 1) {
      const event = celebrationQueue[i];
      if (!current.has(event.id) || (event.ball && skippedLiveBalls.has(event.ball))) celebrationQueue.splice(i, 1);
    }
    const queuedIds = new Set(celebrationQueue.map((event) => event.id));
    update.events.forEach((event) => {
      if (event.ball && skippedLiveBalls.has(event.ball)) return;
      if (current.has(event.id) && !queuedIds.has(event.id) && (!activeCelebration || activeCelebration.id !== event.id)) {
        celebrationQueue.push(event);
        queuedIds.add(event.id);
      }
    });
    playNextCelebration();
  }

  async function loadMatch() {
    const matchId = matchIdFromPath();
    if (!root) return;
    if (!matchId) {
      root.innerHTML = '<p class="pm-empty">Match not found.</p>';
      return;
    }
    if (!lastData && !root.querySelector(".pm-skeleton")) {
      root.innerHTML = `<section class="pm-skeleton" aria-label="Loading live score" aria-busy="true">
        <div class="pm-skeleton-line short"></div>
        <div class="pm-skeleton-team"><i></i><span></span><b></b></div>
        <div class="pm-skeleton-team"><i></i><span></span><b></b></div>
        <div class="pm-skeleton-line medium"></div>
        <div class="pm-skeleton-line"></div>
      </section>`;
    }
    try {
      const response = await fetch(`/api/public/match/${encodeURIComponent(matchId)}`, { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 404 ? "Match not found." : "The scorecard couldn't be loaded.");
      const text = await response.text();
      const data = JSON.parse(text);
      const match = data.match || {};
      const innings = Array.isArray(match.scorebook?.innings) ? match.scorebook.innings : [];
      document.title = `${match.club_name || "Team 1"} vs ${match.opponent || "Team 2"} · Live scorecard`;
      const resultNow = String(match.result || "TBD");
      const finishedNow = String(match.status || "").toLowerCase() === "completed" || !/^tbd$/i.test(resultNow);
      const justWon = lastData && !lastFinished && finishedNow;
      lastFinished = finishedNow;
      lastData = match;
      // Only redraw when the match changed, so the page doesn't jump while people read it.
      const json = JSON.stringify(match);
      if (json !== lastJson) {
        lastJson = json;
        const playing = queueBallCards(match); // Dec 28 2026: new balls play on the ball card
        render(match);
        if (playing) paintCard();
      }
      if (celebrationTracker) syncLiveCelebrations(match);
      else if (justWon && window.ccCelebrateWin) setTimeout(() => window.ccCelebrateWin(resultNow), 900);
      const updated = document.getElementById("pmUpdated");
      if (updated) updated.textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}`;
      const isLive = String(match.status || "").toLowerCase() === "live" || innings.some((inning) => String(inning.status || "").toLowerCase() === "live");
      // Keep checking until the match is finished (Oct 31): at the innings break nothing is "live", and before the
      // first ball nothing has started - the page must still pick up the chase / the first ball by itself.
      const started = innings.some((inning) => (inning.balls || []).length);
      const wait = finishedNow ? 0 : liveVoice.enabled ? NARRATION_POLL_MS : isLive || started ? POLL_MS : 30000;
      clearTimeout(refreshTimer);
      refreshTimer = wait ? setTimeout(() => !document.hidden && loadMatch(), wait) : null;
    } catch (error) {
      console.error("[Public Match]", error);
      if (!lastData) root.innerHTML = `<p class="pm-empty">${esc(error.message)}</p>`;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => !document.hidden && loadMatch(), liveVoice.enabled ? NARRATION_POLL_MS : 30000);
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopLiveNarration();
      cancelActiveCelebration();
      celebrationQueue.length = 0;
      if (reel.playing) stopReel();
    }
    else if (refreshTimer) loadMatch();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", loadMatch);
  } else {
    loadMatch();
  }
  document.addEventListener("pointerdown", () => {
    if (soundOn() && window.ccPrimeStadiumAudio) window.ccPrimeStadiumAudio();
  }, { once: true });

  // Nov 23 2026 (Dhruvika: "fixtures and match is not visible in the public live page and we cannot share with others
  // before the start of the game"): every match page - also before the first ball - has a Share button: the phone's
  // share sheet (WhatsApp...) where there is one, else the link is copied. README "Share a match before it starts".
  document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-pm-share]");
    if (!button) return;
    const url = window.location.origin + window.location.pathname;
    const title = document.title || "Live cricket";
    try {
      if (navigator.share) {
        await navigator.share({ title, text: title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      button.textContent = "✅ Link copied";
    } catch (e) {
      if (e && e.name === "AbortError") return;
      window.prompt("Copy this link:", url);
    }
    setTimeout(() => (button.textContent = "🔗 Share"), 2500);
  });
})();
