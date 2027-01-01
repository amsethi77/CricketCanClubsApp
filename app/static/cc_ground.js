/*
 * Animated 2D cricket ground (Dec 29 2026, Amit: "let spectators watch an animated representation of a cricket
 * match while it is being scored ... the delivery, batter's shot, ball trajectory, fielders, runs, boundaries and
 * wickets"; Dhruvika chose a 2D ground, an optional tap for scorers, and an animated highlights reel).
 * README "Animated ground".
 *
 * One drawing is shared by the Score page (the scorer may tap where the ball went - optional) and the live match
 * page (the ball is animated to that spot). Field coordinates: x and y from -1 to 1 across the drawing, 0 = the
 * middle of the pitch, the boundary rope at distance 1, the striker's end at the bottom (y > 0) and the bowler
 * running in from the top. A ball the scorer didn't mark goes to a likely spot worked out from its runs (always
 * the same spot for the same ball) and the page says the direction is a guess.
 *
 * window.ccGround:
 *   create()                 -> { el, play(ball, caption) -> ms, show(ball, caption), clear() }
 *   spotFor(ball)            -> { x, y, marked }
 *   pickerSvg(spot)          -> SVG markup of the field for the Score page (with a marker at spot, if any)
 *   pointFromEvent(svg, evt) -> { x, y } (inside the rope) for a tap / click on a picker
 */
(() => {
  const NS = "http://www.w3.org/2000/svg";
  const R = 96; // rope radius in drawing units (viewBox -112..112)
  const STRIKER = { x: -2, y: 19 };
  const NON_STRIKER = { x: 3, y: -19 };
  const STUMPS_BAT = { x: 0, y: 23 };
  const STUMPS_BOWL = { x: 0, y: -23 };
  const KEEPER = { x: 0, y: 34 };
  const RUN_UP_FROM = { x: -3, y: -62 };
  const RELEASE = { x: -1, y: -21 };
  // Positions are relative to a right-handed striker facing the bowler; the scorebook does not save field settings.
  const FIELD_POSITIONS = [
    { label: "Slip", x: 15, y: 36, replayX: 56, replayY: 75 },
    { label: "Point", x: 52, y: 14, replayX: 76, replayY: 58 },
    { label: "Cover", x: 52, y: -16, replayX: 76, replayY: 40 },
    { label: "Mid-off", x: 28, y: -55, replayX: 65, replayY: 23 },
    { label: "Mid-on", x: -28, y: -55, replayX: 35, replayY: 23 },
    { label: "Midwicket", x: -52, y: -16, replayX: 24, replayY: 40 },
    { label: "Square leg", x: -52, y: 16, replayX: 24, replayY: 58 },
    { label: "Fine leg", x: -40, y: 60, replayX: 28, replayY: 78 },
    { label: "Third man", x: 40, y: 60, replayX: 72, replayY: 78 },
  ];
  const FIELDERS = FIELD_POSITIONS;

  const reduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = (t) => Math.max(0, Math.min(1, t));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const toUnits = (spot) => ({ x: spot.x * R, y: spot.y * R });

  function hash(text) {
    let h = 2166136261;
    const s = String(text || "");
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967295;
  }

  const lower = (v) => String(v || "").toLowerCase();
  const isWide = (b) => lower(b.extras_type) === "wide";
  const isRetired = (b) => ["retired_out", "retired_hurt"].includes(lower(b.wicket_type)) || lower(b.extras_type) === "retired_out";
  const batRuns = (b) => Number(b.runs_bat || 0);
  const ranRuns = (b) => {
    const t = lower(b.extras_type);
    if (t === "bye" || t === "leg_bye") return Number(b.extras_runs || 0);
    if (t === "wide") return Math.max(0, Number(b.extras_runs || 0) - 1);
    return batRuns(b) === 4 || batRuns(b) === 6 ? 0 : batRuns(b);
  };

  function hasMark(b) {
    const x = b && b.shot_x;
    const y = b && b.shot_y;
    return x !== null && x !== undefined && x !== "" && y !== null && y !== undefined && y !== "" && Number.isFinite(Number(x)) && Number.isFinite(Number(y));
  }

  // Where the ball went, in field coordinates. A marked spot is used as it is (a four / six is carried to the rope).
  function spotFor(b) {
    if (!b) return null;
    if (isWide(b) || isRetired(b)) return null;
    const how = lower(b.wicket_type);
    if (b.wicket && ["bowled", "lbw", "hit_wicket"].includes(how)) return null;
    if (hasMark(b)) {
      let x = Number(b.shot_x);
      let y = Number(b.shot_y);
      const d = Math.hypot(x, y);
      if (d > 1) {
        x /= d;
        y /= d;
      }
      return { x, y, marked: true };
    }
    const seed = hash(b.id || `${b.over_number}.${b.ball_number}:${b.striker}:${b.bowler}`);
    const t = lower(b.extras_type);
    let angle = seed * Math.PI * 2;
    let d;
    if (t === "bye") {
      angle = Math.PI / 2 + (seed - 0.5) * 0.9; // past the keeper
      d = 0.55 + seed * 0.3;
    } else if (t === "leg_bye") {
      angle = Math.PI / 2 - 0.9 - seed * 0.6;
      d = 0.35 + seed * 0.3;
    } else if (b.wicket && how === "caught") {
      d = 0.45 + seed * 0.4;
    } else if (b.wicket && how === "stumped") {
      return { x: 0, y: 0.33, marked: false };
    } else if (b.wicket && how === "run_out") {
      d = 0.3 + seed * 0.25;
    } else {
      const runs = batRuns(b);
      d = runs >= 6 ? 1 : runs >= 4 ? 1 : runs === 3 ? 0.88 : runs === 2 ? 0.72 : runs === 1 ? 0.42 : 0.12 + seed * 0.1;
      if (runs === 0) angle = -Math.PI / 2 + (seed - 0.5) * 1.6; // a dot ball is played back towards the bowler
    }
    const base = toUnitsInverse(STRIKER);
    return { x: base.x + Math.cos(angle) * d * 0.95, y: base.y + Math.sin(angle) * d * 0.95, marked: false, guess: true };
  }
  function toUnitsInverse(p) {
    return { x: p.x / R, y: p.y / R };
  }

  // ---------- drawing ----------
  function groundMarkup(withPlayers) {
    const fielders = withPlayers
      ? FIELDERS.map((f, i) => `<g class="cg-fielder" data-f="${i}" data-position="${f.label}" transform="translate(${f.x} ${f.y})"><circle r="4.4" /><circle class="cg-head" r="1.9" cy="-0.5" /><text class="cg-position-label" y="9">${f.label}</text></g>`).join("")
      : "";
    const players = withPlayers
      ? `${fielders}
        <g class="cg-keeper" transform="translate(${KEEPER.x} ${KEEPER.y})"><circle r="4.4" /><circle class="cg-head" r="1.9" cy="-0.5" /></g>
        <g class="cg-umpire" transform="translate(-8 -28)"><circle r="4" /><rect x="-2" y="-3.6" width="4" height="1.6" rx=".6" /></g>
        <g class="cg-bat" data-bat="s" transform="translate(${STRIKER.x} ${STRIKER.y})"><circle r="4.4" /><circle class="cg-head" r="1.9" cy="-0.5" /><rect class="cg-blade" x="3" y="-1" width="6" height="2" rx=".7" /></g>
        <g class="cg-bat" data-bat="n" transform="translate(${NON_STRIKER.x} ${NON_STRIKER.y})"><circle r="4.4" /><circle class="cg-head" r="1.9" cy="-0.5" /></g>
        <g class="cg-bowler" transform="translate(${RELEASE.x + 3} ${RELEASE.y + 4})"><circle r="4.4" /><circle class="cg-head" r="1.9" cy="-0.5" /></g>
        <path class="cg-trail" d="" />
        <ellipse class="cg-shadow" rx="2.4" ry="1.3" cx="0" cy="0" opacity="0" />
        <circle class="cg-ball" r="2.3" cx="0" cy="0" opacity="0" />
        <circle class="cg-burst" r="0" cx="0" cy="0" opacity="0" />
        <g class="cg-label" opacity="0"><rect x="-34" y="-11" width="68" height="20" rx="10" /><text y="4" text-anchor="middle"></text></g>`
      : "";
    const stumps = (p, cls) =>
      `<g class="cg-stumps ${cls}" transform="translate(${p.x} ${p.y})"><line x1="-1.8" y1="0" x2="-1.8" y2="-5" /><line x1="0" y1="0" x2="0" y2="-5" /><line x1="1.8" y1="0" x2="1.8" y2="-5" /><line class="cg-bails" x1="-2.3" y1="-5.4" x2="2.3" y2="-5.4" /></g>`;
    return `<defs>
        <radialGradient id="cgGrass" cx="50%" cy="50%" r="55%"><stop offset="0" stop-color="#3fa34d" /><stop offset="1" stop-color="#2b7d38" /></radialGradient>
        <pattern id="cgStripes" width="24" height="224" patternUnits="userSpaceOnUse"><rect width="12" height="224" fill="rgba(255,255,255,.05)" /></pattern>
        <clipPath id="cgClip"><circle r="100" /></clipPath>
      </defs>
      <circle class="cg-stands" r="111" />
      <circle r="100" fill="url(#cgGrass)" />
      <rect x="-112" y="-112" width="224" height="224" fill="url(#cgStripes)" clip-path="url(#cgClip)" />
      <circle class="cg-rope" r="${R}" />
      <path class="cg-rope-flash" d="" />
      <circle class="cg-ring" r="52" />
      <text class="cg-side-label cg-off-side" x="67" y="3">OFF SIDE</text><text class="cg-side-label cg-leg-side" x="-67" y="3">LEG SIDE</text>
      <rect class="cg-pitch" x="-6.5" y="-27" width="13" height="54" rx="1.5" />
      <line class="cg-crease" x1="-7.5" y1="19" x2="7.5" y2="19" /><line class="cg-crease" x1="-7.5" y1="-19" x2="7.5" y2="-19" />
      ${stumps(STUMPS_BAT, "cg-s-bat")}${stumps(STUMPS_BOWL, "cg-s-bowl")}
      <circle class="cg-spot" r="3" opacity="0" />
      ${players}`;
  }

  function pickerSvg(spot) {
    const mark = spot && Number.isFinite(Number(spot.x)) && Number.isFinite(Number(spot.y))
      ? `<g class="cg-pick-mark" transform="translate(${(Number(spot.x) * R).toFixed(1)} ${(Number(spot.y) * R).toFixed(1)})"><circle r="6" /><circle r="2.4" class="cg-pick-dot" /></g>
         <line class="cg-pick-line" x1="${STRIKER.x}" y1="${STRIKER.y}" x2="${(Number(spot.x) * R).toFixed(1)}" y2="${(Number(spot.y) * R).toFixed(1)}" />`
      : "";
    return `<svg class="cg-svg cg-picker" viewBox="-112 -112 224 224" role="img" aria-label="Cricket field: tap where the ball went">${groundMarkup(false)}
      <g transform="translate(${STRIKER.x} ${STRIKER.y})" class="cg-bat"><circle r="4.4" /></g>${mark}</svg>`;
  }

  function pointFromEvent(svg, event) {
    const box = svg.getBoundingClientRect();
    const touch = event.touches && event.touches[0];
    const cx = touch ? touch.clientX : event.clientX;
    const cy = touch ? touch.clientY : event.clientY;
    let x = ((cx - box.left) / box.width) * 224 - 112;
    let y = ((cy - box.top) / box.height) * 224 - 112;
    x /= R;
    y /= R;
    const d = Math.hypot(x, y);
    if (d > 1) {
      x /= d;
      y /= d;
    }
    return { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
  }

  // ---------- the animated ground ----------
  function create() {
    const wrap = document.createElement("div");
    wrap.className = "cg-wrap";
    wrap.innerHTML = `<svg class="cg-svg" viewBox="-112 -112 224 224" role="img" aria-label="Animated cricket ground">${groundMarkup(true)}</svg>`;
    const svg = wrap.firstElementChild;
    const q = (sel) => svg.querySelector(sel);
    const ball = q(".cg-ball");
    const shadow = q(".cg-shadow");
    const trail = q(".cg-trail");
    const bowler = q(".cg-bowler");
    const striker = q('[data-bat="s"]');
    const nonStriker = q('[data-bat="n"]');
    const keeper = q(".cg-keeper");
    const label = q(".cg-label");
    const labelText = label.querySelector("text");
    const labelRect = label.querySelector("rect");
    const spotEl = q(".cg-spot");
    const ropeFlash = q(".cg-rope-flash");
    const fielders = Array.from(svg.querySelectorAll(".cg-fielder"));
    const stumpsBat = q(".cg-s-bat");
    const stumpsBowl = q(".cg-s-bowl");
    const burst = q(".cg-burst");
    let frame = 0;

    const setFieldMapVisible = (visible) => {
      svg.classList.toggle("cg-show-field-positions", Boolean(visible));
      svg.setAttribute("aria-label", visible
        ? "Animated cricket ground with illustrative right-handed field positions"
        : "Animated cricket ground");
    };
    const place = (el, p, extra = "") => el.setAttribute("transform", `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)})${extra}`);
    const setBall = (p, h = 0, show = true) => {
      ball.setAttribute("cx", p.x.toFixed(2));
      ball.setAttribute("cy", (p.y - h).toFixed(2));
      ball.setAttribute("r", (2.3 + h * 0.1).toFixed(2));
      ball.setAttribute("opacity", show ? "1" : "0");
      shadow.setAttribute("cx", p.x.toFixed(2));
      shadow.setAttribute("cy", p.y.toFixed(2));
      shadow.setAttribute("opacity", show && h > 0.5 ? String(Math.max(0.15, 0.45 - h * 0.01)) : "0");
    };
    const showLabel = (text, kind, alpha) => {
      labelText.textContent = text || "";
      const w = Math.max(40, 9 + String(text || "").length * 6.4);
      labelRect.setAttribute("x", String(-w / 2));
      labelRect.setAttribute("width", String(w));
      label.setAttribute("class", `cg-label is-${kind || "run"}`);
      label.setAttribute("transform", `translate(0 -78) scale(${(0.8 + 0.2 * alpha).toFixed(3)})`);
      label.setAttribute("opacity", String(alpha));
    };
    const flashRope = (p, alpha) => {
      if (!alpha) {
        ropeFlash.setAttribute("d", "");
        return;
      }
      const a = Math.atan2(p.y, p.x);
      const a1 = a - 0.32;
      const a2 = a + 0.32;
      ropeFlash.setAttribute("d", `M ${(Math.cos(a1) * R).toFixed(2)} ${(Math.sin(a1) * R).toFixed(2)} A ${R} ${R} 0 0 1 ${(Math.cos(a2) * R).toFixed(2)} ${(Math.sin(a2) * R).toFixed(2)}`);
      ropeFlash.setAttribute("opacity", String(alpha));
    };
    const breakStumps = (el, t) => {
      const lines = el.querySelectorAll("line");
      lines.forEach((line, i) => {
        const dir = i === 0 ? -1 : 1;
        const off = i === 3
          ? `translate(${(t * 18).toFixed(2)} ${(-t * 17).toFixed(2)}) rotate(${(t * 230).toFixed(1)} 0 -5.4)`
          : `translate(${(dir * t * 3).toFixed(2)} 0) rotate(${(dir * t * 82).toFixed(1)} ${line.getAttribute("x1")} 0)`;
        line.setAttribute("transform", t ? off : "");
      });
    };
    const reset = () => {
      cancelAnimationFrame(frame);
      place(bowler, { x: RELEASE.x + 3, y: RELEASE.y + 4 });
      place(striker, STRIKER);
      place(nonStriker, NON_STRIKER);
      place(keeper, KEEPER);
      fielders.forEach((el, i) => place(el, FIELDERS[i]));
      fielders.forEach((el) => el.classList.remove("is-catch"));
      setBall({ x: 0, y: 0 }, 0, false);
      trail.setAttribute("d", "");
      spotEl.setAttribute("opacity", "0");
      flashRope({ x: 0, y: 0 }, 0);
      breakStumps(stumpsBat, 0);
      breakStumps(stumpsBowl, 0);
      burst.setAttribute("opacity", "0");
      showLabel("", "run", 0);
    };

    // What happens on this ball, as a timeline of moments (ms) - drawn by frameAt(t).
    function plan(b, caption) {
      const how = lower(b.wicket_type);
      const spotF = spotFor(b);
      const spot = spotF ? toUnits(spotF) : null;
      const kind = b.wicket && !isRetired(b) ? "w" : !lower(b.extras_type) || lower(b.extras_type) === "none" ? (batRuns(b) === 6 ? "six" : batRuns(b) === 4 ? "four" : batRuns(b) ? "run" : "dot") : "x";
      const p = { b, caption, kind, spot, marked: Boolean(spotF && spotF.marked) };
      p.runUp = [0, 600];
      p.delivery = [600, 900];
      const pitchEnd = isWide(b) ? { x: 15, y: 18 } : { x: STRIKER.x + 1, y: STRIKER.y - 3 };
      p.pitchEnd = pitchEnd;
      p.hit = Boolean(spot) && !["bye"].includes(lower(b.extras_type));
      if (isRetired(b)) {
        p.retired = true;
        p.end = 900;
        return p;
      }
      if (isWide(b)) {
        p.after = { from: pitchEnd, to: KEEPER, t: [900, 1250] };
        p.end = 1500;
      } else if (b.wicket && ["bowled", "hit_wicket"].includes(how)) {
        p.after = { from: pitchEnd, to: STUMPS_BAT, t: [900, 1050] };
        p.stumps = { el: "bat", t: [1050, 1450] };
        p.end = 1700;
      } else if (b.wicket && how === "lbw") {
        p.after = { from: pitchEnd, to: { x: STRIKER.x + 0.5, y: STRIKER.y - 0.5 }, t: [900, 1000] };
        p.appeal = [1000, 1700];
        p.end = 1800;
      } else if (spot) {
        const d = dist(pitchEnd, spot);
        const flight = lower(b.extras_type) === "none" || !lower(b.extras_type) ? (batRuns(b) === 6 ? 1300 : 450 + d * 7.5) : 450 + d * 7;
        let to = spot;
        if (kind === "four" || kind === "six" || (lower(b.extras_type) === "no_ball" && [4, 6].includes(batRuns(b)))) {
          const big = batRuns(b) === 6;
          const a = Math.atan2(spot.y, spot.x);
          // carried to the rope (a six lands in the stands)
          const r = big ? 104 : R - 1;
          to = { x: Math.cos(a) * r, y: Math.sin(a) * r };
          p.boundary = big ? "six" : "four";
        }
        p.after = { from: pitchEnd, to, t: [900, 900 + flight], arc: batRuns(b) === 6 || (b.wicket && how === "caught") };
        // the nearest fielder runs to the ball (stops at the rope)
        let near = 0;
        FIELDERS.forEach((f, i) => {
          if (dist(f, to) < dist(FIELDERS[near], to)) near = i;
        });
        if (b.wicket && how === "stumped") p.chaser = { el: "keeper", to: { x: 0, y: 26 } };
        else if (dist(FIELDERS[near], to) < dist(KEEPER, to) || lower(b.extras_type) !== "bye") {
          const target = Math.hypot(to.x, to.y) > R - 4 ? { x: (to.x / Math.hypot(to.x, to.y)) * (R - 5), y: (to.y / Math.hypot(to.x, to.y)) * (R - 5) } : to;
          p.chaser = { el: near, to: target };
        }
        if (b.wicket && how === "caught") p.catch = true;
        if (b.wicket && how === "run_out") {
          const out = lower(b.wicket_player) && lower(b.wicket_player) === lower(b.non_striker) ? "bowl" : "bat";
          const stumps = out === "bowl" ? STUMPS_BOWL : STUMPS_BAT;
          p.throwBack = { from: to, to: stumps, t: [900 + flight + 100, 900 + flight + 500] };
          p.stumps = { el: out, t: [900 + flight + 500, 900 + flight + 900] };
        }
        if (b.wicket && how === "stumped") {
          p.stumps = { el: "bat", t: [900 + flight, 900 + flight + 400] };
        }
        p.end = Math.max(900 + flight + 500, p.stumps ? p.stumps.t[1] + 300 : 0);
      } else {
        p.after = { from: pitchEnd, to: KEEPER, t: [900, 1200] };
        p.end = 1400;
      }
      // batters run (1-3 runs, byes, leg byes, overthrows on wides)
      p.runs = ranRuns(b);
      if (p.runs > 0) p.running = [950, 950 + p.runs * 520];
      p.end = Math.max(p.end, p.running ? p.running[1] + 150 : 0) + 900; // hold the label a moment
      return p;
    }

    function frameAt(p, t) {
      const b = p.b;
      // bowler run-up
      const ru = clamp01((t - p.runUp[0]) / (p.runUp[1] - p.runUp[0]));
      place(bowler, { x: lerp(RUN_UP_FROM.x, RELEASE.x, easeInOut(ru)), y: lerp(RUN_UP_FROM.y, RELEASE.y, easeInOut(ru)) + (t > p.runUp[1] ? Math.min(6, (t - p.runUp[1]) / 60) : 0) });
      // the delivery: ball from the hand, bounces, reaches the batter
      let trailFrom = null;
      if (t >= p.delivery[0] && t < p.delivery[1]) {
        const k = (t - p.delivery[0]) / (p.delivery[1] - p.delivery[0]);
        const bounceAt = 0.72;
        const h = k < bounceAt ? 5 * (1 - k / bounceAt) : 2.2 * Math.sin(((k - bounceAt) / (1 - bounceAt)) * Math.PI);
        setBall({ x: lerp(RELEASE.x, p.pitchEnd.x, k), y: lerp(RELEASE.y, p.pitchEnd.y, k) }, h);
      } else if (t < p.delivery[0]) {
        setBall(RELEASE, 0, false);
      }
      // the shot / what happens next
      if (p.after && t >= p.after.t[0]) {
        const k = clamp01((t - p.after.t[0]) / (p.after.t[1] - p.after.t[0]));
        const e = p.after.arc ? k : easeOut(k);
        const pos = { x: lerp(p.after.from.x, p.after.to.x, e), y: lerp(p.after.from.y, p.after.to.y, e) };
        const h = p.after.arc ? Math.sin(k * Math.PI) * (p.boundary === "six" ? 26 : 11) : 0;
        const caughtNow = p.catch && k >= 1;
        if (!(p.throwBack && t >= p.throwBack.t[0])) setBall(pos, caughtNow ? 0 : h, !(p.boundary === "six" && k >= 1 && t > p.after.t[1] + 500));
        trailFrom = p.after.from;
        if (p.hit) trail.setAttribute("d", `M ${trailFrom.x.toFixed(1)} ${trailFrom.y.toFixed(1)} L ${pos.x.toFixed(1)} ${pos.y.toFixed(1)}`);
        if (p.boundary && k >= 1) flashRope(p.after.to, Math.max(0.25, 1 - (t - p.after.t[1]) / 1600));
      }
      if (p.throwBack && t >= p.throwBack.t[0]) {
        const k = clamp01((t - p.throwBack.t[0]) / (p.throwBack.t[1] - p.throwBack.t[0]));
        setBall({ x: lerp(p.throwBack.from.x, p.throwBack.to.x, k), y: lerp(p.throwBack.from.y, p.throwBack.to.y, k) }, Math.sin(k * Math.PI) * 4);
      }
      if (p.chaser && p.after) {
        const k = clamp01((t - p.after.t[0]) / Math.max(1, p.after.t[1] - p.after.t[0]));
        if (p.chaser.el === "keeper") place(keeper, { x: lerp(KEEPER.x, p.chaser.to.x, k), y: lerp(KEEPER.y, p.chaser.to.y, k) });
        else {
          const from = FIELDERS[p.chaser.el];
          const reach = p.catch ? k : Math.min(k, 0.85);
          place(fielders[p.chaser.el], { x: lerp(from.x, p.chaser.to.x, easeOut(reach)), y: lerp(from.y, p.chaser.to.y, easeOut(reach)) });
          fielders[p.chaser.el].classList.toggle("is-catch", Boolean(p.catch && k >= 1));
        }
      }
      if (p.stumps) {
        const k = clamp01((t - p.stumps.t[0]) / (p.stumps.t[1] - p.stumps.t[0]));
        breakStumps(p.stumps.el === "bowl" ? stumpsBowl : stumpsBat, easeOut(k));
        if (k > 0) {
          const at = p.stumps.el === "bowl" ? STUMPS_BOWL : STUMPS_BAT;
          burst.setAttribute("cx", String(at.x));
          burst.setAttribute("cy", String(at.y - 2));
          burst.setAttribute("r", (3 + easeOut(k) * 13).toFixed(2));
          burst.setAttribute("opacity", k >= 1 ? "0.35" : String(1 - k * 0.6));
        }
      }
      if (p.catch && p.after && t >= p.after.t[1]) {
        burst.setAttribute("cx", p.after.to.x.toFixed(2));
        burst.setAttribute("cy", p.after.to.y.toFixed(2));
        const k = clamp01((t - p.after.t[1]) / 400);
        burst.setAttribute("r", (3 + easeOut(k) * 11).toFixed(2));
        burst.setAttribute("opacity", k >= 1 ? "0.35" : String(1 - k * 0.6));
      }
      // batters run between the wickets
      if (p.running && t >= p.running[0]) {
        const k = clamp01((t - p.running[0]) / (p.running[1] - p.running[0])) * p.runs;
        const leg = Math.min(p.runs, Math.floor(k));
        const frac = k - leg;
        const atEnd = (n) => (n % 2 === 0 ? 0 : 1);
        const s0 = atEnd(leg);
        const s1 = leg >= p.runs ? s0 : atEnd(leg + 1);
        const f = leg >= p.runs ? 0 : easeInOut(frac);
        const ends = [STRIKER, NON_STRIKER];
        const sPos = { x: lerp(ends[s0].x, ends[s1].x, f), y: lerp(ends[s0].y, ends[s1].y, f) };
        const nPos = { x: lerp(ends[1 - s0].x, ends[1 - s1].x, f), y: lerp(ends[1 - s0].y, ends[1 - s1].y, f) };
        place(striker, { x: sPos.x - 2, y: sPos.y });
        place(nonStriker, { x: nPos.x + 2, y: nPos.y });
      }
      if (p.appeal) {
        const k = clamp01((t - p.appeal[0]) / (p.appeal[1] - p.appeal[0]));
        place(bowler, { x: RELEASE.x, y: RELEASE.y + 6 - Math.sin(k * Math.PI * 3) * 1.5 });
      }
      // the spot the ball went to
      if (p.spot && p.after && t >= p.after.t[1]) {
        spotEl.setAttribute("cx", p.spot.x.toFixed(1));
        spotEl.setAttribute("cy", p.spot.y.toFixed(1));
        spotEl.setAttribute("opacity", p.marked ? "0.9" : "0.5");
        spotEl.setAttribute("class", `cg-spot${p.marked ? "" : " is-guess"}`);
      }
      // the big word
      const labelFrom = p.stumps ? p.stumps.t[0] : p.after ? p.after.t[1] - 150 : p.delivery[1];
      if (t >= labelFrom) showLabel(p.caption, p.kind, Math.min(1, (t - labelFrom) / 180));
    }

    function play(b, caption) {
      reset();
      if (!b) return 0;
      const p = plan(b, caption);
      if (reduced()) {
        frameAt(p, p.end);
        return 400;
      }
      const start = performance.now();
      const tick = (now) => {
        const t = now - start;
        frameAt(p, Math.min(t, p.end));
        if (t < p.end) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      wrap.dataset.ball = b.id || "";
      wrap.dataset.marked = p.marked ? "yes" : p.spot ? "guess" : "none";
      return p.end;
    }

    function show(b, caption) {
      reset();
      if (!b) return;
      const p = plan(b, caption);
      frameAt(p, p.end);
      wrap.dataset.ball = b.id || "";
      wrap.dataset.marked = p.marked ? "yes" : p.spot ? "guess" : "none";
    }

    reset();
    return { el: wrap, play, show, clear: reset, setFieldMapVisible };
  }

  window.ccGround = { create, spotFor, pickerSvg, pointFromEvent, hasMark, fieldPositions: FIELD_POSITIONS };
})();
