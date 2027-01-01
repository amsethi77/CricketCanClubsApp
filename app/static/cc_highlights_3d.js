/* Lightweight, profile-aware 3D-style replay scene for finished-match highlights. */
(() => {
  const esc = (value) =>
    String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const playerKey = (name) => String(name || "").trim().toLowerCase();
  const dismissalKey = (value) => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const FIELD_POSITIONS = window.ccGround?.fieldPositions || [
    { label: "Slip", replayX: 56, replayY: 75 },
    { label: "Point", replayX: 76, replayY: 58 },
    { label: "Cover", replayX: 76, replayY: 40 },
    { label: "Mid-off", replayX: 65, replayY: 23 },
    { label: "Mid-on", replayX: 35, replayY: 23 },
    { label: "Midwicket", replayX: 24, replayY: 40 },
    { label: "Square leg", replayX: 24, replayY: 58 },
    { label: "Fine leg", replayX: 28, replayY: 78 },
    { label: "Third man", replayX: 72, replayY: 78 },
  ];

  function initials(name) {
    return String(name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")
      .toUpperCase() || "?";
  }

  function scoreMarker(item) {
    if (item.type === "six") return "6";
    if (item.type === "four") return "4";
    if (item.type === "wicket") return "W";
    const text = (item.texts || []).join(" ").toUpperCase();
    const batterScore = text.match(/\((\d+)\)/);
    if (batterScore) return batterScore[1];
    if (text.includes("FIVE WICKETS")) return "5W";
    if (text.includes("HAT-TRICK")) return "3W";
    if (item.word === "WINNING BALL") return "✓";
    return "•";
  }

  function create() {
    const el = document.createElement("div");
    el.className = "cc3d-replay";
    el.setAttribute("aria-label", "Stylized 3D cricket highlights replay");
    let animations = [];
    let fieldMapVisible = false;

    function emptyScene() {
      el.innerHTML = `<div class="cc3d-scorebug"><span>3D HIGHLIGHTS</span><b>Ready to replay</b></div>
        <div class="cc3d-world">
          <div class="cc3d-stands"></div><div class="cc3d-field"><i></i><i></i></div>
          <span class="cc3d-side-label cc3d-side-off">OFF SIDE</span><span class="cc3d-side-label cc3d-side-leg">LEG SIDE</span>
          <div class="cc3d-pitch"></div><div class="cc3d-crease cc3d-crease-top"></div><div class="cc3d-crease cc3d-crease-bottom"></div>
          <div class="cc3d-stumps cc3d-stumps-top"><i></i><i></i><i></i></div><div class="cc3d-stumps cc3d-stumps-bottom"><i></i><i></i><i></i></div>
          <div class="cc3d-empty-message">Watch the key moments unfold</div>
        </div>
        <div class="cc3d-scene-foot">Profile photos appear when available</div>`;
      setFieldMapVisible(fieldMapVisible);
    }

    function athlete(name, role, x, y, photo, color, involved = false, dismissed = false, position = "") {
      if (!name) return "";
      const image = photo
        ? `<img src="${esc(photo)}" alt="" loading="lazy" />`
        : "";
      const label = role !== "fielder" || involved ? `<span class="cc3d-player-label">${esc(name)}</span>` : "";
      const stateClass = `${involved ? " is-involved" : ""}${dismissed ? " is-dismissed" : ""}`;
      return `<div class="cc3d-athlete cc3d-${role}${stateClass}" data-actor="${esc(name)}" style="left:${x}%;top:${y}%;--kit:${color};z-index:${Math.round(y)}" aria-hidden="true">
        <span class="cc3d-shadow"></span><span class="cc3d-figure">
          <span class="cc3d-head${image ? " has-photo" : ""}">${image}<i>${esc(initials(name))}</i></span>
          <span class="cc3d-torso"></span><span class="cc3d-arm cc3d-arm-left"></span><span class="cc3d-arm cc3d-arm-right"></span>
          <span class="cc3d-leg cc3d-leg-left"></span><span class="cc3d-leg cc3d-leg-right"></span>
          ${role === "batter" ? '<span class="cc3d-bat"></span>' : ""}
        </span>${position ? `<span class="cc3d-position-label">${esc(position)}</span>` : ""}${label}
      </div>`;
    }

    function play(item, context = {}) {
      animations.forEach((animation) => animation.cancel());
      animations = [];
      const ball = item.b || {};
      const spot = window.ccGround?.spotFor(ball) || { x: 0, y: 0 };
      const targetX = clamp(50 + Number(spot.x || 0) * 33, 15, 85);
      const overNumber = Number(ball.over_number);
      const displayedOver = Number.parseInt(String(item.ball || "0").split(".")[0], 10);
      const overIndex = Number.isFinite(overNumber) && overNumber > 0
        ? Math.floor(overNumber) - 1
        : Math.max(0, Number.isFinite(displayedOver) ? displayedOver : 0);
      const switchedEnds = overIndex % 2 === 1;
      const shotY = clamp(56 + Number(spot.y || 0) * 34, 15, 86);
      const targetY = switchedEnds ? clamp(100 - shotY, 15, 86) : shotY;
      const runsBat = Number(ball.runs_bat || 0);
      const extras = Number(ball.extras_runs || 0);
      const extrasType = String(ball.extras_type || "").toLowerCase();
      const runCount = item.type === "four" || item.type === "six" || runsBat === 4 || runsBat === 6
        ? 0
        : extrasType === "bye" || extrasType === "leg_bye" ? extras
          : extrasType === "wide" ? Math.max(0, extras - 1) : runsBat;
      const runningDuration = runCount > 0 && runCount <= 3 ? 650 * runCount : 0;
      let ballTargetX = targetX;
      let ballTargetY = targetY;
      if (item.type === "four" || item.type === "six") {
        const dx = (targetX - 50) / 43;
        const dy = (targetY - 55) / 44;
        const radius = Math.hypot(dx, dy) || 1;
        const distance = item.type === "six" ? 1.3 : 1;
        ballTargetX = clamp(50 + dx / radius * 43 * distance, 5, 95);
        ballTargetY = clamp(55 + dy / radius * 44 * distance, 1, 100);
      } else if (runCount > 0 && runCount <= 3) {
        const dx = (targetX - 50) / 43;
        const dy = (targetY - 55) / 44;
        const radius = Math.hypot(dx, dy) || 1;
        const distance = Math.min(1, .82 / radius);
        ballTargetX = 50 + dx * distance * 43;
        ballTargetY = 55 + dy * distance * 44;
      }
      const photos = context.photos || {};
      const battingTeam = context.battingTeam || item.inn?.batting_team || item.team || "";
      const bowlingTeam = context.bowlingTeam || item.inn?.bowling_team || "";
      const wicketKeeper = context.wicketKeeper || "Wicket keeper";
      const reserved = new Set([ball.bowler, wicketKeeper].filter(Boolean).map(playerKey));
      const lineupNames = Array.isArray(context.fielders) ? context.fielders : [];
      const dismissal = item.type === "wicket" ? dismissalKey(ball.wicket_type) : "";
      const caughtAndBowled = dismissal === "caught_and_bowled" ||
        (dismissal === "caught" && playerKey(ball.fielder) && playerKey(ball.fielder) === playerKey(ball.bowler));
      const fielderName = String(ball.fielder || "").trim();
      const fieldingNames = [...new Set(lineupNames.filter((name) => typeof name === "string" && name.trim()).map((name) => name.trim()))]
        .filter((name) => !reserved.has(playerKey(name)));
      if (fielderName && ["caught", "run_out", "stumped"].includes(dismissal) && !reserved.has(playerKey(fielderName)) &&
          !fieldingNames.some((name) => playerKey(name) === playerKey(fielderName))) {
        if (fieldingNames.length >= FIELD_POSITIONS.length) fieldingNames[FIELD_POSITIONS.length - 1] = fielderName;
        else fieldingNames.push(fielderName);
      }
      fieldingNames.splice(FIELD_POSITIONS.length);
      const fielders = FIELD_POSITIONS.map((position, index) => ({
        name: fieldingNames[index] || `Fielder ${index + 1}`,
        role: "fielder",
        x: switchedEnds ? 100 - position.replayX : position.replayX,
        y: switchedEnds ? 100 - position.replayY : position.replayY,
        position: position.label,
        color: "#1d4ed8",
      }));
      const strikerX = 40;
      const nonStrikerX = 60;
      const actors = [
        { name: ball.bowler, role: "bowler", x: 50, y: switchedEnds ? 88 : 12, color: "#1d4ed8" },
        { name: wicketKeeper, role: "keeper", x: 50, y: switchedEnds ? 12 : 88, color: "#1d4ed8" },
        ...fielders,
        { name: ball.striker, role: "batter", x: strikerX, y: switchedEnds ? 41 : 68, color: "#0f766e" },
        { name: ball.non_striker, role: "batter", x: nonStrikerX, y: switchedEnds ? 68 : 41, color: "#0f766e" },
      ];
      const dismissedName = String(ball.wicket_player || ball.striker || "").trim();
      const dismissedIsStriker = !playerKey(ball.non_striker) || playerKey(dismissedName) !== playerKey(ball.non_striker);
      const wicketAtBottom = dismissedIsStriker ? !switchedEnds : switchedEnds;
      const breaksStumps = ["bowled", "run_out", "stumped", "hit_wicket"].includes(dismissal);
      const strikerY = switchedEnds ? 41 : 68;
      const nonStrikerY = switchedEnds ? 68 : 41;
      const action = item.type === "six" ? "is-six" : item.type === "four" ? "is-four" : item.type === "wicket" ? "is-wicket" : "";
      const actorMarkup = actors.map((actor) => {
        const team = actor.role === "bowler" || actor.role === "fielder" || actor.role === "keeper" ? bowlingTeam : battingTeam;
        const involved = (Boolean(fielderName) && playerKey(actor.name) === playerKey(fielderName)) ||
          (actor.role === "bowler" && caughtAndBowled) || (actor.role === "keeper" && dismissal === "stumped");
        const dismissed = actor.role === "batter" && playerKey(actor.name) === playerKey(dismissedName) && Boolean(dismissal);
        return athlete(actor.name, actor.role, actor.x, actor.y, photos[team]?.[actor.name], actor.color, involved, dismissed, actor.position || "");
      }).join("");
      const score = String(item.at || "").replace(/\s+\([^)]*\)\s*$/, "");
      const over = item.ball ? `Ball ${item.ball}` : "";
      const motion = !reducedMotion();
      const marker = scoreMarker(item);
      const ballLabel = `${item.word || "Highlight"} ${marker}`;
      const duration = 3100;
      const runUpDuration = 350;
      const releaseDelay = runUpDuration + 450;
      const stumpBreakDelay = releaseDelay + duration;
      const release = { x: 42, y: switchedEnds ? 70 : 30, scale: .55 };
      let sceneDuration = duration;
      el.innerHTML = `<div class="cc3d-scorebug"><span>${esc(over)}</span><b>${esc(score)}</b></div>
        <div class="cc3d-world ${action}${switchedEnds ? " is-alternate-end" : ""}${dismissal ? ` is-${dismissal}` : ""}" data-ends-switched="${switchedEnds}">
          <div class="cc3d-stands"></div><div class="cc3d-field"><i></i><i></i></div>
          <span class="cc3d-side-label cc3d-side-off">OFF SIDE</span><span class="cc3d-side-label cc3d-side-leg">LEG SIDE</span>
          <div class="cc3d-pitch"></div><div class="cc3d-crease cc3d-crease-top"></div><div class="cc3d-crease cc3d-crease-bottom"></div>
          <div class="cc3d-stumps cc3d-stumps-top${breaksStumps && !wicketAtBottom ? reducedMotion() ? " is-broken" : " is-breaking" : ""}" style="--cc3d-break-delay:${stumpBreakDelay}ms"><i></i><i></i><i></i></div><div class="cc3d-stumps cc3d-stumps-bottom${breaksStumps && wicketAtBottom ? reducedMotion() ? " is-broken" : " is-breaking" : ""}" style="--cc3d-break-delay:${stumpBreakDelay}ms"><i></i><i></i><i></i></div>
          <div class="cc3d-player-layer">${actorMarkup}
            <span class="cc3d-ball" style="left:${release.x}%;top:${release.y}%" role="img" aria-label="${esc(motion ? "Cricket ball" : ballLabel)}"><span class="cc3d-ball-value${motion ? " is-pending" : ""}" aria-hidden="true">${esc(marker)}</span></span>
            <span class="cc3d-ball-shadow" style="left:${release.x}%;top:${release.y}%"></span>
          </div>
        </div>`;
      setFieldMapVisible(fieldMapVisible);

      const ballNode = el.querySelector(".cc3d-ball");
      if (motion && typeof ballNode.animate === "function") {
        const actorNode = (name) => Array.from(el.querySelectorAll("[data-actor]"))
          .find((node) => playerKey(node.dataset.actor) === playerKey(name));
        const bowlerNode = actorNode(ball.bowler);
        const keeperNode = el.querySelector(".cc3d-keeper");
        const strikerNode = actorNode(ball.striker);
        const dismissedNode = actorNode(dismissedName);
        const fieldingNodes = Array.from(el.querySelectorAll(".cc3d-fielder, .cc3d-keeper, .cc3d-bowler"));
        const namedFielder = fielderName ? fieldingNodes.find((node) => playerKey(node.dataset.actor) === playerKey(fielderName)) : null;
        const nearestFielder = (x, y) => fieldingNodes.reduce((nearest, node) => {
          if (!nearest) return node;
          const distance = (candidate) => Math.hypot(Number.parseFloat(candidate.style.left) - x, Number.parseFloat(candidate.style.top) - y);
          return distance(node) < distance(nearest) ? node : nearest;
        }, null);
        const fieldingActor = caughtAndBowled ? bowlerNode : dismissal === "stumped" ? keeperNode : namedFielder || nearestFielder(targetX, targetY);
        const catcher = caughtAndBowled ? bowlerNode : dismissal === "stumped" ? keeperNode : fieldingActor;
        const catcherPoint = catcher === bowlerNode
          ? release
          : catcher
            ? { x: Number.parseFloat(catcher.style.left), y: Number.parseFloat(catcher.style.top) }
            : { x: ballTargetX, y: ballTargetY };
        const pickup = spot.marked ? { x: targetX, y: targetY } : catcherPoint;
        const stumpPoint = { x: 50, y: wicketAtBottom ? 74 : 35 };
        const bounce = { x: 50, y: 50, scale: .75 };
        const impact = { x: strikerX, y: strikerY - 1, scale: .85 };
        let route;
        if (dismissal === "bowled") route = [release, bounce, stumpPoint];
        else if (dismissal === "lbw") route = [release, bounce, { x: strikerX, y: strikerY, scale: .9 }];
        else if (dismissal === "caught") route = [release, bounce, impact, pickup];
        else if (caughtAndBowled) route = [release, bounce, impact, catcherPoint];
        else if (dismissal === "stumped") route = [release, bounce, impact, catcherPoint, stumpPoint];
        else if (dismissal === "run_out") route = [release, bounce, impact, pickup, stumpPoint];
        else if (dismissal === "hit_wicket") route = [release, bounce, impact, stumpPoint];
        else if (item.type === "four") {
          route = [release, bounce, impact, { x: (impact.x + ballTargetX) / 2, y: (impact.y + ballTargetY) / 2, scale: .82 }, { x: ballTargetX, y: ballTargetY, scale: .8 }];
          ballNode.classList.add("is-rolling");
        } else if (item.type === "six") {
          route = [release, bounce, impact, { x: (impact.x + ballTargetX) / 2, y: (impact.y + ballTargetY) / 2, scale: 1.8, height: 36 }, { x: ballTargetX, y: ballTargetY, scale: 1.35, height: 24 }];
          ballNode.classList.add("is-airborne");
        } else {
          route = [release, bounce, impact, { x: ballTargetX, y: ballTargetY, scale: .9 }];
          ballNode.classList.add("is-rolling");
        }
        const impactIndex = route.indexOf(impact);
        const contactProgress = impactIndex < 0 ? 1 : impactIndex / (route.length - 1);
        const contactDelay = releaseDelay + duration * contactProgress;
        sceneDuration = Math.max(releaseDelay + duration, contactDelay + runningDuration);
        if (breaksStumps) sceneDuration = Math.max(sceneDuration, stumpBreakDelay + 600);
        if (dismissal === "bowled" && dismissedNode) {
          sceneDuration = Math.max(sceneDuration, stumpBreakDelay + 450);
          const dismissedX = Number.parseFloat(dismissedNode.style.left);
          const asideX = clamp(dismissedX + (dismissedX < 50 ? -10 : 10), 15, 85);
          animations.push(dismissedNode.animate(
            [{ left: `${dismissedX}%`, top: dismissedNode.style.top }, { left: `${asideX}%`, top: dismissedNode.style.top }],
            { duration: 450, delay: stumpBreakDelay, fill: "forwards", easing: "ease-out" },
          ));
        }
        const pathFrames = route.map((point, index) => ({
          left: `${point.x}%`,
          top: `${point.y}%`,
          transform: `translate(-50%,-50%) translateZ(${point.height || 0}px) scale(${point.scale || 1})`,
          offset: index / (route.length - 1),
        }));
        animations.push(ballNode.animate(pathFrames, { duration, delay: releaseDelay, fill: "forwards", easing: "linear" }));
        const ballValueNode = ballNode.querySelector(".cc3d-ball-value");
        if (ballValueNode) {
          const markerAnimation = ballValueNode.animate(
            [{ opacity: 0 }, { opacity: 1 }],
            { duration: 140, delay: contactDelay + 80, fill: "forwards", easing: "ease-out" },
          );
          markerAnimation.onfinish = () => ballNode.setAttribute("aria-label", ballLabel);
          animations.push(markerAnimation);
        }
        const shadowNode = el.querySelector(".cc3d-ball-shadow");
        if (shadowNode) animations.push(shadowNode.animate(route.map((point, index) => ({
          left: `${point.x}%`,
          top: `${point.y}%`,
          offset: index / (route.length - 1),
        })), { duration, delay: releaseDelay, fill: "forwards", easing: "linear" }));
        if (bowlerNode) animations.push(bowlerNode.animate(
          [{ left: bowlerNode.style.left, top: bowlerNode.style.top }, { left: `${release.x}%`, top: `${release.y}%` }],
          { duration: runUpDuration, fill: "forwards", easing: "ease-in" },
        ));
        const bowlerFigure = bowlerNode?.querySelector(".cc3d-figure");
        if (bowlerFigure) animations.push(bowlerFigure.animate(
          [{ transform: "translateY(5px) rotateX(7deg)" }, { transform: "translateY(-4px) rotateX(-11deg)", offset: .55 }, { transform: "translateY(0) rotateX(0)" }],
          { duration: 850, delay: runUpDuration, fill: "forwards", easing: "ease-out" },
        ));
        if (bowlerNode) animations.push(bowlerNode.querySelector(".cc3d-arm-right").animate(
          [{ transform: "rotate(38deg)" }, { transform: "rotate(-118deg)", offset: .55 }, { transform: "rotate(-20deg)" }],
          { duration: 820, delay: runUpDuration, fill: "forwards", easing: "ease-out" },
        ));
        if (strikerNode) {
          animations.push(strikerNode.querySelector(".cc3d-figure").animate(
            [{ transform: "rotateY(0) rotateZ(0)" }, { transform: "rotateY(-8deg) rotateZ(-5deg)", offset: .45 }, { transform: "rotateY(10deg) rotateZ(7deg)" }],
            { duration: 900, delay: Math.max(releaseDelay, contactDelay - 405), fill: "forwards", easing: "ease-out" },
          ));
          animations.push(strikerNode.querySelector(".cc3d-bat").animate(
            [{ transform: "rotate(-22deg)" }, { transform: "rotate(48deg)", offset: .6 }, { transform: "rotate(14deg)" }],
            { duration: 720, delay: Math.max(releaseDelay, contactDelay - 432), fill: "forwards", easing: "ease-out" },
          ));
          ["left", "right"].forEach((side, index) => {
            animations.push(strikerNode.querySelector(`.cc3d-arm-${side}`).animate(
              [{ transform: `rotate(${index ? -20 : 18}deg)` }, { transform: `rotate(${index ? 48 : -60}deg)`, offset: .6 }, { transform: `rotate(${index ? 5 : -25}deg)` }],
              { duration: 720, delay: Math.max(releaseDelay, contactDelay - 432), fill: "forwards", easing: "ease-out" },
            ));
          });
        }
        if (runCount > 0 && runCount <= 3) {
          const nonStrikerNode = actorNode(ball.non_striker);
          [[strikerNode, strikerY, nonStrikerY, 46], [nonStrikerNode, nonStrikerY, strikerY, 54]].forEach(([node, startY, endY, laneX]) => {
            if (!node) return;
            const frames = [{ left: node.style.left, top: `${startY}%`, offset: 0 }];
            for (let run = 1; run <= runCount; run += 1) {
              frames.push({ left: `${laneX}%`, top: "50%", offset: (run - .5) / runCount });
              frames.push({ left: node.style.left, top: `${run % 2 ? endY : startY}%`, offset: run / runCount });
            }
            animations.push(node.animate(frames, { duration: 650 * runCount, delay: contactDelay, fill: "forwards", easing: "ease-in-out" }));
            node.querySelectorAll(".cc3d-leg").forEach((leg, index) => animations.push(leg.animate(
              [{ transform: index ? "rotate(-8deg)" : "rotate(5deg)" }, { transform: index ? "rotate(35deg)" : "rotate(-32deg)", offset: .5 }, { transform: index ? "rotate(-8deg)" : "rotate(5deg)" }],
              { duration: 380, delay: contactDelay, iterations: runCount * 2, fill: "forwards" },
            )));
          });
        }
        if (dismissedNode && dismissal) animations.push(dismissedNode.querySelector(".cc3d-figure").animate(
          [{ transform: "rotateZ(0) translateY(0)" }, { transform: "rotateZ(-12deg) translateY(2px)", offset: .55 }, { transform: "rotateZ(7deg) translateY(0)" }],
          { duration: 700, delay: contactDelay, fill: "forwards", easing: "ease-out" },
        ));
        if (fieldingActor && ["caught", "caught_and_bowled", "run_out", "stumped"].includes(dismissal)) {
          const target = dismissal === "caught" || dismissal === "run_out" ? pickup : catcherPoint;
          const fieldingStart = fieldingActor === bowlerNode
            ? release
            : { x: Number.parseFloat(fieldingActor.style.left), y: Number.parseFloat(fieldingActor.style.top) };
          animations.push(fieldingActor.animate(
            [{ left: `${fieldingStart.x}%`, top: `${fieldingStart.y}%` }, { left: `${target.x}%`, top: `${target.y}%` }],
            { duration: 1450, delay: releaseDelay + 400, fill: "forwards", easing: "ease-in-out" },
          ));
          fieldingActor.querySelectorAll(".cc3d-arm").forEach((arm, index) => animations.push(arm.animate(
            [{ transform: index ? "rotate(-20deg)" : "rotate(18deg)" }, { transform: index ? "rotate(-108deg)" : "rotate(105deg)", offset: .7 }, { transform: index ? "rotate(-30deg)" : "rotate(25deg)" }],
            { duration: 750, delay: contactDelay, fill: "forwards", easing: "ease-out" },
          )));
        }
        if (breaksStumps) {
          el.querySelectorAll(`${wicketAtBottom ? ".cc3d-stumps-bottom" : ".cc3d-stumps-top"} i`).forEach((stump, index) => {
            const direction = index === 0 ? -1 : 1;
            animations.push(stump.animate(
              [{ transform: "translate(0,0) rotate(0)" }, { transform: `translate(${direction * 12}px,4px) rotate(${direction * 82}deg)` }],
              { duration: 760, delay: stumpBreakDelay, fill: "forwards", easing: "ease-out" },
            ));
          });
        }
        if (item.type === "four" || item.type === "six") {
          const fielderNodes = Array.from(el.querySelectorAll(".cc3d-fielder"));
          const namedFielder = fielderNodes.find((node) => String(node.dataset.actor || "").trim().toLowerCase() === String(ball.fielder || "").trim().toLowerCase());
          const fielder = namedFielder || fielderNodes.reduce((nearest, node) => {
            if (!nearest) return node;
            const distance = (candidate) => Math.hypot(Number.parseFloat(candidate.style.left) - targetX, Number.parseFloat(candidate.style.top) - targetY);
            return distance(node) < distance(nearest) ? node : nearest;
          }, null);
          if (fielder) {
            const fromX = Number.parseFloat(fielder.style.left);
            const fromY = Number.parseFloat(fielder.style.top);
            const chaseX = clamp(fromX + (fromX < 50 ? 8 : -8), 12, 88);
            const chaseY = clamp(fromY + (fromY < 50 ? 6 : -6), 12, 88);
            animations.push(fielder.animate(
              [{ left: `${fromX}%`, top: `${fromY}%` }, { left: `${chaseX}%`, top: `${chaseY}%` }],
              { duration: 1500, delay: releaseDelay + 400, fill: "forwards", easing: "ease-in-out" },
            ));
          }
        }
      } else if (ballNode) {
        ballNode.querySelector(".cc3d-ball-value")?.classList.remove("is-pending");
        ballNode.setAttribute("aria-label", ballLabel);
        ballNode.style.left = `${ballTargetX}%`;
        ballNode.style.top = `${ballTargetY}%`;
      }
      el.querySelectorAll(".cc3d-head img").forEach((image) => {
        image.addEventListener("error", () => {
          image.remove();
          image.parentElement?.classList.remove("has-photo");
        }, { once: true });
      });
      return sceneDuration;
    }

    function clear() {
      animations.forEach((animation) => animation.cancel());
      animations = [];
      emptyScene();
    }

    function setFieldMapVisible(visible) {
      fieldMapVisible = Boolean(visible);
      el.classList.toggle("is-field-map-visible", fieldMapVisible);
      el.setAttribute("aria-label", fieldMapVisible
        ? "Stylized cricket replay with illustrative right-handed field positions"
        : "Stylized 3D cricket highlights replay");
      const foot = el.querySelector(".cc3d-scene-foot");
      if (foot) foot.textContent = fieldMapVisible
        ? "Illustrative right-handed field setting · exact player positions are not recorded"
        : "Profile photos appear when available";
    }

    emptyScene();
    return { el, play, clear, setFieldMapVisible };
  }

  window.ccHighlights3d = { create };
})();
