/*
 * Shared Live and Highlights celebrations: boundaries, wickets, milestones and match presentations.
 * The overlay never blocks taps and removes itself. Public Match supplies event IDs and timing for deduplication.
 *
 *   window.ccCelebrate("six", "SIX!", "Ravi · 38 (21)")
 *   window.ccCelebrateBall(ball, runsBefore, runsAfter)   // picks the right celebration for a scored ball
 */
(() => {
  if (window.ccCelebrate) return;

  const STYLE = `
  .cc-cele{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;pointer-events:none;overflow:hidden}
  .cc-cele-card{display:grid;gap:7px;justify-items:center;padding:22px 34px;border:1px solid rgba(255,255,255,.35);border-radius:26px;color:#fff;
    box-shadow:0 24px 60px rgba(15,23,42,.38);animation:cc-pop var(--cc-duration,2.6s) cubic-bezier(.2,.9,.25,1.2) forwards;text-align:center;max-width:88vw;
    backdrop-filter:blur(5px)}
  .cc-cele-icon{font-size:2.8rem;line-height:1;filter:drop-shadow(0 3px 8px rgba(0,0,0,.25))}
  .cc-cele-title{font:900 clamp(2.4rem,12vw,4.5rem)/1.02 Roboto,system-ui,sans-serif;letter-spacing:.02em;text-shadow:0 4px 18px rgba(0,0,0,.28)}
  .cc-cele-sub{font:700 clamp(.95rem,4vw,1.1rem)/1.35 Roboto,system-ui,sans-serif;opacity:.96}
  .cc-cele.four .cc-cele-card{background:linear-gradient(135deg,#dc2626,#991b1b);animation-duration:var(--cc-duration,2.6s)}
  .cc-cele.six .cc-cele-card{background:linear-gradient(135deg,#7c3aed,#4c1d95);animation-duration:var(--cc-duration,3.6s)}
  .cc-cele.wicket .cc-cele-card{background:linear-gradient(135deg,#f43f5e,#9f1239);animation-duration:var(--cc-duration,3.2s)}
  .cc-cele.fifty .cc-cele-card,.cc-cele.partnership .cc-cele-card{background:linear-gradient(135deg,#f59e0b,#b45309);animation-duration:var(--cc-duration,5.5s)}
  .cc-cele.hundred .cc-cele-card,.cc-cele.hat_trick .cc-cele-card,.cc-cele.player_of_match .cc-cele-card{background:linear-gradient(135deg,#fbbf24,#b45309 55%,#7c2d12);padding:28px 36px;animation-duration:var(--cc-duration,8.5s)}
  .cc-cele.combo .cc-cele-card{background:linear-gradient(135deg,#dc2626,#b45309 55%,#7c3aed);animation-duration:var(--cc-duration,6.2s)}
  .cc-cele.team .cc-cele-card{background:linear-gradient(135deg,#0f766e,#047857);animation-duration:var(--cc-duration,3.6s)}
  .cc-cele.win{background:rgba(15,23,42,.3)}
  .cc-cele.win .cc-cele-card{background:linear-gradient(135deg,#0a6e46,#16a34a 55%,#f59e0b);padding:28px 36px;animation-duration:var(--cc-duration,5.2s)}
  .cc-cele.win .cc-cele-title,.cc-cele.hundred .cc-cele-title,.cc-cele.hat_trick .cc-cele-title,.cc-cele.player_of_match .cc-cele-title{font-size:clamp(2.5rem,13vw,5rem)}
  .cc-cele.win .cc-cele-icon,.cc-cele.player_of_match .cc-cele-icon{font-size:3.3rem;animation:cc-bounce .9s ease-in-out infinite}
  .cc-cele.win .cc-bit,.cc-cele.hundred .cc-bit,.cc-cele.hat_trick .cc-bit,.cc-cele.player_of_match .cc-bit{animation-duration:2.4s}
  .cc-cele.four:before{position:absolute;inset:0;content:"";background:rgba(248,113,113,.2);animation:cc-flash .65s ease-out}
  .cc-cele.six .cc-cele-card{box-shadow:0 0 0 5px rgba(196,181,253,.18),0 24px 60px rgba(15,23,42,.38)}
  @keyframes cc-flash{0%,100%{opacity:0}20%{opacity:1}}
  @keyframes cc-bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
  .cc-bit{position:absolute;top:50%;left:50%;width:10px;height:14px;border-radius:3px;opacity:0;animation:cc-burst 1.3s ease-out forwards}
  @keyframes cc-pop{0%{transform:scale(.3);opacity:0}14%{transform:scale(1.08);opacity:1}24%{transform:scale(1)}80%{transform:scale(1);opacity:1}100%{transform:scale(.92) translateY(-14px);opacity:0}}
  @keyframes cc-burst{0%{transform:translate(-50%,-50%) rotate(0);opacity:1}100%{transform:translate(calc(-50% + var(--x)),calc(-50% + var(--y))) rotate(var(--r));opacity:0}}
  .cc-cele.reduced .cc-cele-card{animation:cc-fade var(--cc-duration,2.6s) ease-out forwards}
  .cc-cele.reduced .cc-bit{display:none}
  @keyframes cc-fade{0%,88%{opacity:1}100%{opacity:0}}
  @media (prefers-reduced-motion: reduce){.cc-cele:not(.reduced) .cc-cele-card{animation:cc-fade var(--cc-duration,2.6s) ease-out forwards}
    .cc-cele:not(.reduced) .cc-bit,.cc-cele:not(.reduced) .cc-cele-icon{animation:none}
    .cc-cele:not(.reduced) .cc-bit{display:none}}`;

  const COLORS = {
    four: ["#93c5fd", "#ffffff", "#2563eb"],
    six: ["#c4b5fd", "#fde68a", "#7c3aed"],
    wicket: ["#fecdd3", "#ffffff", "#e11d48"],
    fifty: ["#fde68a", "#ffffff", "#f59e0b", "#34d399"],
    hundred: ["#fde68a", "#ffffff", "#f59e0b", "#34d399", "#60a5fa"],
    hat_trick: ["#fde68a", "#ffffff", "#f59e0b", "#34d399", "#60a5fa", "#f472b6"],
    team: ["#99f6e4", "#ffffff", "#34d399"],
    partnership: ["#fde68a", "#ffffff", "#f59e0b", "#34d399"],
    combo: ["#fecaca", "#ffffff", "#fde68a", "#c4b5fd"],
    win: ["#fde68a", "#ffffff", "#f59e0b", "#34d399", "#60a5fa", "#f472b6", "#a78bfa"],
    player_of_match: ["#fde68a", "#ffffff", "#f59e0b", "#34d399", "#60a5fa"],
  };
  const ICONS = {
    four: "🏏", six: "🚀", wicket: "💥", fifty: "⭐", hundred: "💯", hat_trick: "🎩",
    team: "🏟️", partnership: "🤝", combo: "🏏", win: "🏆", player_of_match: "🏆",
  };
  const BUZZ = {
    four: [60], six: [60, 50, 90], wicket: [180], fifty: [70, 50, 70, 50, 160],
    hundred: [90, 60, 90, 60, 260], hat_trick: [90, 60, 90, 60, 260],
    team: [70, 50, 130], partnership: [60, 50, 130], combo: [90, 60, 180],
    win: [120, 80, 120, 80, 120, 80, 400], player_of_match: [90, 60, 90, 60, 260],
  };
  const DEFAULT_DURATIONS = {
    four: 2600, six: 3600, wicket: 3200, fifty: 5500, hundred: 8500,
    hat_trick: 7000, team: 3600, partnership: 4300, combo: 6200, win: 5200, player_of_match: 7000,
  };

  let current = null;
  const shownEventIds = new Set();
  let stadiumContext = null;
  let stadiumSource = null;
  let stadiumGain = null;

  function ensureStadiumContext() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    if (!stadiumContext) stadiumContext = new AudioContext();
    return stadiumContext;
  }

  function primeStadiumAudio() {
    try {
      const context = ensureStadiumContext();
      if (!context) return false;
      if (context.state === "suspended") context.resume().catch((error) => console.warn("[Celebration] Audio could not start.", error));
      return true;
    } catch (error) {
      console.warn("[Celebration] Audio is unavailable.", error);
      return false;
    }
  }

  function stopStadiumSound() {
    if (!stadiumContext || !stadiumGain || !stadiumSource) return false;
    const now = stadiumContext.currentTime;
    stadiumGain.gain.cancelScheduledValues(now);
    stadiumGain.gain.setTargetAtTime(0.0001, now, 0.025);
    try {
      stadiumSource.stop(now + 0.1);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "InvalidStateError")) throw error;
    }
    stadiumSource = null;
    stadiumGain = null;
    return true;
  }

  function playStadiumSound(kind, volume = 0.25) {
    try {
      const context = ensureStadiumContext();
      if (!context) return false;
      if (context.state === "suspended") context.resume().catch((error) => console.warn("[Celebration] Audio could not start.", error));
      stopStadiumSound();
      const durations = { four: 2.4, six: 3.5, wicket: 2.5, fifty: 5.2, hundred: 7.8, hat_trick: 6.5, team: 3.4, partnership: 4, combo: 5.8, win: 5.5, player_of_match: 6.8 };
      const duration = durations[kind] || 2.8;
      const sampleRate = context.sampleRate;
      const buffer = context.createBuffer(1, Math.ceil(sampleRate * duration), sampleRate);
      const samples = buffer.getChannelData(0);
      const clapCount = kind === "hundred" || kind === "win" || kind === "player_of_match" ? 150 : kind === "six" || kind === "hat_trick" ? 90 : 48;
      for (let i = 0; i < samples.length; i += 1) samples[i] = (Math.random() * 2 - 1) * 0.025;
      for (let clap = 0; clap < clapCount; clap += 1) {
        const start = Math.floor(Math.random() * Math.max(1, samples.length - sampleRate * 0.04));
        const length = Math.floor(sampleRate * (0.018 + Math.random() * 0.025));
        const strength = 0.18 + Math.random() * 0.28;
        for (let offset = 0; offset < length && start + offset < samples.length; offset += 1) {
          samples[start + offset] += (Math.random() * 2 - 1) * strength * Math.exp(-offset / Math.max(1, length * 0.2));
        }
      }
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      source.buffer = buffer;
      filter.type = kind === "wicket" ? "lowpass" : "bandpass";
      filter.frequency.value = kind === "wicket" ? 850 : 1800;
      const speechDuck = window.ccNarrationSpeaking || (window.speechSynthesis && window.speechSynthesis.speaking) ? 0.45 : 1;
      const level = Math.max(0, Math.min(1, Number(volume) || 0)) * 0.14 * speechDuck;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.linearRampToValueAtTime(level, context.currentTime + 0.18);
      gain.gain.setTargetAtTime(level * 0.55, context.currentTime + 0.7, 1.1);
      gain.gain.setTargetAtTime(0.0001, context.currentTime + Math.max(0.8, duration - 0.8), 0.35);
      source.connect(filter).connect(gain).connect(context.destination);
      stadiumSource = source;
      stadiumGain = gain;
      source.onended = () => {
        if (stadiumSource === source) {
          stadiumSource = null;
          stadiumGain = null;
        }
      };
      source.start();
      source.stop(context.currentTime + duration);
      return true;
    } catch (error) {
      console.warn("[Celebration] Stadium sound could not play.", error);
      return false;
    }
  }
  function addStyle() {
    if (document.getElementById("ccCeleStyle")) return;
    const style = document.createElement("style");
    style.id = "ccCeleStyle";
    style.textContent = STYLE;
    document.head.appendChild(style);
  }

  function celebrate(kind, title, sub = "", options = {}) {
    const eventId = String(options.eventId || "");
    if (!COLORS[kind] || !document.body || (eventId && shownEventIds.has(eventId))) return false;
    addStyle();
    if (current) current.remove();
    const wrap = document.createElement("div");
    wrap.className = `cc-cele ${kind}${options.reduced ? " reduced" : ""}`;
    if (eventId) {
      wrap.dataset.eventId = eventId;
      shownEventIds.add(eventId);
    }
    const duration = Math.max(800, Math.min(10000, Number(options.duration) || DEFAULT_DURATIONS[kind] || 2000));
    wrap.style.setProperty("--cc-duration", `${duration}ms`);
    wrap.setAttribute("role", "status");
    wrap.setAttribute("aria-live", "polite");
    const card = document.createElement("div");
    card.className = "cc-cele-card";
    const icon = document.createElement("div");
    icon.className = "cc-cele-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = ICONS[kind] || "🏏";
    card.appendChild(icon);
    const t = document.createElement("div");
    t.className = "cc-cele-title";
    t.textContent = title;
    card.appendChild(t);
    if (sub) {
      const s = document.createElement("div");
      s.className = "cc-cele-sub";
      s.textContent = sub;
      card.appendChild(s);
    }
    wrap.appendChild(card);
    const bits = ["hundred", "hat_trick", "win", "player_of_match"].includes(kind) ? 70 : kind === "four" ? 18 : 34;
    for (let i = 0; i < bits; i += 1) {
      const bit = document.createElement("span");
      bit.className = "cc-bit";
      const angle = (Math.PI * 2 * i) / bits + Math.random() * 0.4;
      const premium = ["hundred", "hat_trick", "win", "player_of_match"].includes(kind);
      const dist = (premium ? 160 : 120) + Math.random() * (premium ? 260 : 160);
      bit.style.setProperty("--x", `${Math.round(Math.cos(angle) * dist)}px`);
      bit.style.setProperty("--y", `${Math.round(Math.sin(angle) * dist)}px`);
      bit.style.setProperty("--r", `${Math.round(Math.random() * 540 - 270)}deg`);
      bit.style.background = COLORS[kind][i % COLORS[kind].length];
      bit.style.animationDelay = `${Math.random() * 0.12}s`;
      wrap.appendChild(bit);
    }
    document.body.appendChild(wrap);
    current = wrap;
    try {
      if (navigator.vibrate) navigator.vibrate(BUZZ[kind]);
    } catch (e) {
      /* some browsers block vibration */
    }
    setTimeout(() => {
      wrap.remove();
      if (current === wrap) current = null;
    }, duration);
    return true;
  }

  function cancelCelebration(eventId) {
    if (!current || (eventId && current.dataset.eventId !== String(eventId))) return false;
    current.remove();
    current = null;
    return true;
  }

  const HOW = { bowled: "bowled", caught: "caught", lbw: "LBW", run_out: "run out", retired_out: "retired out", stumped: "stumped", hit_wicket: "hit wicket" };

  /** Picks the celebration for one ball. runsBefore / runsAfter are the striker's runs either side of it. */
  function celebrateBall(ball, runsBefore = 0, runsAfter = 0, ballsAfter = null) {
    if (!ball) return false;
    if (String(ball.wicket_type || "").toLowerCase() === "retired_out") return false;
    if (ball.wicket) {
      const how = HOW[ball.wicket_type] || String(ball.wicket_type || "out").replace("_", " ");
      const by = ball.fielder ? ` · ${ball.fielder}` : "";
      celebrate("wicket", "WICKET!", `${ball.wicket_player || ball.striker || ""} ${how}${by}`.trim());
      return true;
    }
    const who = ball.striker || "";
    const card = ballsAfter != null ? ` · ${runsAfter} (${ballsAfter})` : ` · ${runsAfter}`;
    const bat = Number(ball.runs_bat || 0);
    const bySelf = !["bye", "leg_bye"].includes(ball.extras_type);
    const boundary = bySelf && bat === 6 ? "SIX" : bySelf && bat === 4 ? "FOUR" : "";
    const milestone = runsBefore < 100 && runsAfter >= 100 ? "HUNDRED" : runsBefore < 50 && runsAfter >= 50 ? "FIFTY" : "";
    if (boundary && milestone) {
      celebrate(runsAfter >= 100 ? "hundred" : "combo", `${boundary} + ${milestone}!`, `${who}${card}`);
      return true;
    }
    if (milestone === "HUNDRED") {
      celebrate("hundred", "CENTURY!", `${who}${card}`);
      return true;
    }
    if (milestone === "FIFTY") {
      celebrate("fifty", "FIFTY!", `${who}${card}`);
      return true;
    }
    if (bySelf && bat === 6) {
      celebrate("six", "SIX!", who);
      return true;
    }
    if (bySelf && bat === 4) {
      celebrate("four", "FOUR!", who);
      return true;
    }
    return false;
  }

  /** The match is won (Oct 29 2026): "HURRAY!" with the result, e.g. "Heartlake Cricket Club won by 18 runs". */
  function celebrateWin(resultText, options = {}) {
    const text = String(resultText || "").trim();
    if (!text || /^tbd$/i.test(text)) return false;
    return celebrate("win", /tied/i.test(text) ? "WHAT A FINISH!" : "HURRAY!", text, options);
  }

  window.ccCelebrate = celebrate;
  window.ccCelebrateWin = celebrateWin;
  window.ccCelebrateBall = celebrateBall;
  window.ccCancelCelebration = cancelCelebration;
  window.ccPrimeStadiumAudio = primeStadiumAudio;
  window.ccPlayStadiumSound = playStadiumSound;
  window.ccStopStadiumSound = stopStadiumSound;
})();
