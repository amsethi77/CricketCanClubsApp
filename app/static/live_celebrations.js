(() => {
  if (window.ccLiveCelebrations) return;

  const DEFAULT_TEAM_MILESTONES = [100, 150, 200];
  const BATTER_MILESTONES = [50, 100, 150, 200];
  const PARTNERSHIP_MILESTONES = [50, 100];
  const DURATIONS = {
    four: 2600,
    six: 3600,
    wicket: 3200,
    fifty: 5500,
    hundred: 8500,
    hat_trick: 7000,
    team: 3600,
    partnership: 4300,
    combo: 6200,
    win: 5200,
    player_of_match: 7000,
  };
  const WICKET_LABELS = {
    bowled: "bowled",
    caught: "caught",
    caught_and_bowled: "caught and bowled",
    lbw: "LBW",
    run_out: "run out",
    retired_hurt: "retired hurt",
    retired_out: "retired out",
    stumped: "stumped",
    hit_wicket: "hit wicket",
  };

  const clean = (value) => String(value ?? "").trim();
  const nameKey = (value) => clean(value).toLocaleLowerCase();
  const numeric = (value) => Math.max(0, Number(value) || 0);
  const isLegal = (ball) => !["wide", "no_ball", "retired_out"].includes(String(ball.extras_type || "").toLowerCase());
  const scoredRuns = (ball) => numeric(ball.runs_bat) + numeric(ball.extras_runs);
  const isWicket = (ball) =>
    Boolean(ball.wicket) && !["retired_out", "retired_hurt"].includes(String(ball.wicket_type || "").toLowerCase());
  const isBowlerWicket = (ball) =>
    isWicket(ball) && !["run_out", "retired_hurt"].includes(String(ball.wicket_type || "").toLowerCase());

  function configuredMilestones(config, key, defaults) {
    const values = Array.isArray(config && config[key]) ? config[key] : defaults;
    return [...new Set(values.map((value) => Math.floor(Number(value))).filter((value) => value > 0))].sort((a, b) => a - b);
  }

  function configuredDuration(config, kind) {
    const requested = Number(config && config.durations && config.durations[kind]);
    return Number.isFinite(requested) && requested > 0 ? Math.max(2000, Math.min(10000, requested)) : DURATIONS[kind] || 3600;
  }

  function ballIdentity(innings, ball, index) {
    const inningNumber = Number(innings.inning_number || 1);
    const id = clean(ball.id);
    if (id) return `${inningNumber}:id:${id}`;
    const place = `${Number(ball.over_number || 1)}.${Number(ball.ball_number || index + 1)}`;
    return `${inningNumber}:ball:${place}:${clean(ball.created_at) || index}`;
  }

  function ballSignature(ball) {
    return JSON.stringify([
      ball.over_number,
      ball.ball_number,
      ball.striker,
      ball.non_striker,
      ball.bowler,
      ball.runs_bat,
      ball.extras_type,
      ball.extras_runs,
      ball.wicket,
      ball.wicket_type,
      ball.wicket_player,
      ball.fielder,
      ball.created_at,
    ]);
  }

  function wicketDescription(ball) {
    const type = String(ball.wicket_type || "").toLowerCase();
    const how = WICKET_LABELS[type] || type.replaceAll("_", " ") || "out";
    const fielder = clean(ball.fielder);
    if (type === "caught" && !fielder) return `${clean(ball.wicket_player || ball.striker)} caught · fielder not recorded`;
    const details = fielder ? ` · ${fielder}` : "";
    return `${clean(ball.wicket_player || ball.striker)} ${how}${details}`.trim();
  }

  function analyze(match, config = {}) {
    const teamMilestones = configuredMilestones(config, "teamMilestones", DEFAULT_TEAM_MILESTONES);
    const events = [];
    const snapshots = new Map();
    const innings = (Array.isArray(match.scorebook?.innings) ? match.scorebook.innings : [])
      .slice()
      .sort((a, b) => Number(a.inning_number || 1) - Number(b.inning_number || 1));

    innings.forEach((inning) => {
      let teamRuns = 0;
      let teamWickets = 0;
      let partnershipRuns = 0;
      const batterRuns = new Map();
      const bowlerStreaks = new Map();
      const balls = Array.isArray(inning.balls) ? inning.balls : [];

      balls.forEach((ball, index) => {
        const ballKey = ballIdentity(inning, ball, index);
        const signature = ballSignature(ball);
        snapshots.set(ballKey, signature);

        const striker = clean(ball.striker);
        const strikerKey = nameKey(striker);
        const batterBefore = batterRuns.get(strikerKey) || 0;
        const batterAfter = batterBefore + numeric(ball.runs_bat);
        const teamBefore = teamRuns;
        const partnershipBefore = partnershipRuns;
        const runs = scoredRuns(ball);
        const wicket = isWicket(ball);
        const bowlerKey = nameKey(ball.bowler);

        batterRuns.set(strikerKey, batterAfter);
        teamRuns += runs;
        partnershipRuns += runs;
        if (wicket) teamWickets += 1;

        const milestones = [];
        BATTER_MILESTONES.forEach((mark) => {
          if (batterBefore < mark && batterAfter >= mark) milestones.push({ type: "batter", mark });
        });
        teamMilestones.forEach((mark) => {
          if (teamBefore < mark && teamRuns >= mark) milestones.push({ type: "team", mark });
        });
        PARTNERSHIP_MILESTONES.forEach((mark) => {
          if (partnershipBefore < mark && partnershipRuns >= mark) milestones.push({ type: "partnership", mark });
        });

        const wicketType = String(ball.wicket_type || "").toLowerCase();
        const boundaryAllowed = !["bye", "leg_bye"].includes(String(ball.extras_type || "").toLowerCase());
        const boundary = boundaryAllowed && [4, 6].includes(numeric(ball.runs_bat)) ? numeric(ball.runs_bat) : 0;
        let hatTrick = false;
        if (bowlerKey) {
          if (isBowlerWicket(ball)) {
            const streak = (bowlerStreaks.get(bowlerKey) || 0) + 1;
            bowlerStreaks.set(bowlerKey, streak);
            hatTrick = streak === 3;
          } else if (isLegal(ball)) {
            bowlerStreaks.set(bowlerKey, 0);
          }
        }

        if (wicket || boundary || milestones.length || hatTrick) {
          const batterMark = milestones.filter((item) => item.type === "batter").sort((a, b) => b.mark - a.mark)[0];
          const teamMark = milestones.filter((item) => item.type === "team").sort((a, b) => b.mark - a.mark)[0];
          const partnershipMark = milestones.filter((item) => item.type === "partnership").sort((a, b) => b.mark - a.mark)[0];
          const milestoneTitle = batterMark
            ? batterMark.mark === 50 ? "FIFTY" : batterMark.mark === 100 ? "CENTURY" : batterMark.mark === 200 ? "DOUBLE CENTURY" : `${batterMark.mark} UP`
            : "";
          const boundaryTitle = boundary === 6 ? "SIX" : boundary === 4 ? "FOUR" : "";
          let kind = "team";
          let title = "";
          if (hatTrick) {
            kind = "hat_trick";
            title = "HAT-TRICK!";
          } else if (wicket) {
            kind = "wicket";
            title = "WICKET!";
          } else if (batterMark && boundary) {
            kind = batterMark.mark >= 100 ? "hundred" : "combo";
            title = `${boundaryTitle} + ${milestoneTitle}!`;
          } else if (batterMark) {
            kind = batterMark.mark >= 100 ? "hundred" : "fifty";
            title = `${milestoneTitle}!`;
          } else if (boundary) {
            kind = boundary === 6 ? "six" : "four";
            title = `${boundaryTitle}!`;
          } else if (partnershipMark) {
            kind = "partnership";
            title = `${partnershipMark.mark}-RUN PARTNERSHIP!`;
          } else if (teamMark) {
            kind = "team";
            title = `TEAM ${teamMark.mark}!`;
          }

          const context = [];
          if (wicket) context.push(wicketDescription(ball));
          else if (striker) context.push(`${striker} · ${batterAfter} runs`);
          context.push(`${clean(inning.batting_team) || "Team"} ${teamRuns}/${teamWickets}`);
          if (teamMark) context.push(`Team ${teamMark.mark}`);
          if (partnershipMark) context.push(`Partnership ${partnershipMark.mark}`);
          if (hatTrick && ball.bowler) context.push(`${clean(ball.bowler)} hat-trick`);

          const types = [
            wicket ? `wicket:${wicketType}` : "",
            hatTrick ? "hat_trick" : "",
            boundary ? `boundary:${boundary}` : "",
            batterMark ? `batter:${batterMark.mark}` : "",
            teamMark ? `team:${teamMark.mark}` : "",
            partnershipMark ? `partnership:${partnershipMark.mark}` : "",
          ].filter(Boolean).join("+");
          const id = [
            clean(match.id),
            ballKey,
            types,
            `${teamRuns}/${teamWickets}`,
            batterAfter,
            partnershipRuns,
            clean(ball.fielder),
            signature,
          ].join("|");

          events.push({
            id,
            ballKey,
            ball,
            inning,
            kind,
            title,
            subtitle: context.filter(Boolean).join(" · "),
            duration: configuredDuration(config, kind),
            soundKind: kind,
          });
        }

        if (wicket) partnershipRuns = 0;
      });
    });

    return { events, snapshots };
  }

  function matchFinished(match) {
    const result = clean(match.result);
    return String(match.status || "").toLowerCase() === "completed" || Boolean(result && !/^tbd$/i.test(result));
  }

  function create(config = {}) {
    let initialized = false;
    let previousSnapshots = new Map();
    let previousResult = "";
    let previousManOfMatch = "";
    let previousFinished = false;
    const seenEventIds = new Set();

    return {
      sync(match) {
        const analysis = analyze(match, config);
        const finished = matchFinished(match);
        const result = clean(match.result);
        const manOfMatch = clean(match.lineups?.man_of_match || match.man_of_match);
        const currentEventIds = new Set(analysis.events.map((event) => event.id));
        const events = [];
        const invalidatedBallKeys = new Set();

        analysis.snapshots.forEach((signature, key) => {
          if (previousSnapshots.has(key) && previousSnapshots.get(key) !== signature) invalidatedBallKeys.add(key);
        });
        previousSnapshots.forEach((_signature, key) => {
          if (!analysis.snapshots.has(key)) invalidatedBallKeys.add(key);
        });

        let winEvent = null;
        if (finished && result && !/^tbd$/i.test(result)) {
          winEvent = {
            id: `${clean(match.id)}|win|${result}`,
            kind: "win",
            title: /tied/i.test(result) ? "WHAT A FINISH!" : "WINNERS!",
            subtitle: result,
            duration: configuredDuration(config, "win"),
            soundKind: "win",
          };
          currentEventIds.add(winEvent.id);
        }
        let playerAward = null;
        if (finished && manOfMatch) {
          playerAward = {
            id: `${clean(match.id)}|player-of-the-match|${manOfMatch}`,
            kind: "player_of_match",
            title: "PLAYER OF THE MATCH",
            subtitle: manOfMatch,
            duration: configuredDuration(config, "player_of_match"),
            soundKind: "player_of_match",
          };
          currentEventIds.add(playerAward.id);
        }

        if (!initialized) {
          analysis.events.forEach((event) => seenEventIds.add(event.id));
          if (winEvent) seenEventIds.add(winEvent.id);
          if (playerAward) seenEventIds.add(playerAward.id);
        } else {
          analysis.events.forEach((event) => {
            if (!previousSnapshots.has(event.ballKey) && !seenEventIds.has(event.id)) {
              events.push(event);
              seenEventIds.add(event.id);
            }
          });
          if (finished && result && !/^tbd$/i.test(result) && (!previousFinished || result !== previousResult) && !seenEventIds.has(winEvent.id)) {
            events.push(winEvent);
            seenEventIds.add(winEvent.id);
          }
          if (finished && manOfMatch && manOfMatch !== previousManOfMatch && !seenEventIds.has(playerAward.id)) {
            events.push(playerAward);
            seenEventIds.add(playerAward.id);
          }
        }

        initialized = true;
        previousSnapshots = analysis.snapshots;
        previousResult = result;
        previousManOfMatch = manOfMatch;
        previousFinished = finished;
        return { events, currentEventIds, invalidatedBallKeys };
      },
    };
  }

  window.ccLiveCelebrations = { analyze, create };
})();
