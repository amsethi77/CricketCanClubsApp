"""League / series rules engine - Dec 27 2026 (Amit: "Let's do it and not hard code any value. Each league admin should
setup these before he initiates the league."). README "League rules, squads, playoffs and stats".

Pure functions only (no database, no web): main.py reads the tables and calls these.
- validate_settings: every rule a league admin must set (format, overs, squad sizes, points, tie-breakers, playoffs,
  eligibility, transfers, dates, award thresholds). Nothing here has a default - a missing value is an error.
- standings: points table from match results with the league's own points, tie-breakers and net run rate rule.
- playoff_slots / resolve_playoffs: the bracket the league chose, filled from the final standings and the results.
- player_stats / leaderboards: league batting / bowling / fielding numbers and the award tables with the league's
  thresholds.
- round_robin: fixture pairings for "Generate fixtures".
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any, Callable, Iterable

# The choices offered in the form. The overs next to a format are only what the form fills in when it is picked;
# the league's saved "overs" is what is used, and "Custom" has none.
FORMATS = {"T20": 20, "T25": 25, "T30": 30, "ODI": 50, "Custom": None}
TIE_BREAKERS = {
    "wins": "More wins",
    "nrr": "Higher net run rate",
    "head_to_head": "Head-to-head result",
    "fewer_losses": "Fewer losses",
}
PLAYOFF_FORMATS = {
    "none": "No playoffs - the top team is champion",
    "final": "Top 2 play a final",
    "semis": "Top 4: semi-finals and a final",
    "qualifiers": "Top 4: Qualifier 1, Eliminator, Qualifier 2 and a final",
}
TRANSFER_RULES = {
    "not_allowed": "No transfers once a player is in a squad",
    "admin_approval": "Only the league admin can move a player",
    "before_deadline": "League admin can move a player until the transfer deadline",
}
STAGE_LABELS = {"sf1": "Semi-final 1", "sf2": "Semi-final 2", "q1": "Qualifier 1", "elim": "Eliminator", "q2": "Qualifier 2", "final": "Final"}

_INT_FIELDS = {
    # name: (label, lowest, highest)
    "overs": ("Overs per innings", 1, 50),
    "playing_xi": ("Players in a playing team", 2, 15),
    "squad_min": ("Smallest squad", 2, 40),
    "squad_max": ("Largest squad", 2, 40),
    "rounds": ("Times each team plays the others (round robin)", 1, 4),
    "playoff_min_matches": ("League matches a player must play to play in the playoffs", 0, 50),
    "award_min_innings": ("Innings needed for batting average / strike rate awards", 0, 100),
    "award_min_balls": ("Balls faced needed for the strike rate award", 0, 2000),
    "award_min_overs": ("Overs bowled needed for the economy award", 0, 500),
    "award_min_wickets": ("Wickets needed for the bowling average award", 0, 200),
}
_POINT_FIELDS = {
    "points_win": "Points for a win",
    "points_tie": "Points for a tie",
    "points_no_result": "Points for a no result",
    "points_loss": "Points for a loss",
    "points_walkover_win": "Points for a walkover win",
    "points_walkover_loss": "Points for giving a walkover",
}
_BOOL_FIELDS = {
    "nrr_all_out_full_overs": "An all-out side counts as batting its full overs (net run rate)",
    "allow_eligibility_exceptions": "League admin may let an ineligible player play a playoff (with a reason)",
    # Dec 29 2026 (registration and fees - README "League registration and fees")
    "registration_open": "Clubs can ask to join this league",
}
_DATE_FIELDS = {"registration_deadline": "Registration deadline", "start_date": "Start date", "end_date": "End date"}
REQUIRED_FIELDS = ["format", *_INT_FIELDS, *_POINT_FIELDS, "tie_breakers", *_BOOL_FIELDS, "playoff_format", "transfer_rule", *_DATE_FIELDS, "entry_fee"]


def _is_blank(value: Any) -> bool:
    return value is None or (isinstance(value, str) and not value.strip())


def _as_int(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    try:
        number = float(str(value).strip())
    except (TypeError, ValueError):
        return None
    return int(number) if number == int(number) else None


def _as_points(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        number = float(str(value).strip())
    except (TypeError, ValueError):
        return None
    if not (-10 <= number <= 10):
        return None
    return int(number) if number == int(number) else round(number, 2)


def _as_date(value: Any) -> str | None:
    text = str(value or "").strip()[:10]
    try:
        return date.fromisoformat(text).isoformat()
    except ValueError:
        return None


def validate_settings(raw: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """Every rule must be given (no defaults). Returns (clean settings, plain-words problems)."""
    raw = raw if isinstance(raw, dict) else {}
    out: dict[str, Any] = {}
    problems: list[str] = []
    fmt = str(raw.get("format") or "").strip()
    if fmt not in FORMATS:
        problems.append("Pick the format (T20, T25, T30, ODI or Custom).")
    else:
        out["format"] = fmt
    for name, (label, low, high) in _INT_FIELDS.items():
        if _is_blank(raw.get(name)):
            problems.append(f"Enter: {label}.")
            continue
        number = _as_int(raw.get(name))
        if number is None or not (low <= number <= high):
            problems.append(f"{label}: enter a whole number from {low} to {high}.")
        else:
            out[name] = number
    if "squad_min" in out and "squad_max" in out and out["squad_min"] > out["squad_max"]:
        problems.append("The smallest squad can't be bigger than the largest squad.")
    if "playing_xi" in out and "squad_min" in out and out["squad_min"] < out["playing_xi"]:
        problems.append("The smallest squad must have at least as many players as a playing team.")
    for name, label in _POINT_FIELDS.items():
        if _is_blank(raw.get(name)):
            problems.append(f"Enter: {label}.")
            continue
        points = _as_points(raw.get(name))
        if points is None:
            problems.append(f"{label}: enter a number from -10 to 10.")
        else:
            out[name] = points
    if "points_win" in out and "points_loss" in out and out["points_win"] <= out["points_loss"]:
        problems.append("A win must be worth more points than a loss.")
    breakers = raw.get("tie_breakers")
    if isinstance(breakers, str):
        breakers = [item.strip() for item in breakers.split(",") if item.strip()]
    if not isinstance(breakers, list) or not breakers:
        problems.append("Choose the tie-breakers, in order, for teams level on points.")
    elif any(item not in TIE_BREAKERS for item in breakers) or len(set(breakers)) != len(breakers):
        problems.append("Tie-breakers: each one once, from the list.")
    else:
        out["tie_breakers"] = list(breakers)
    for name, label in _BOOL_FIELDS.items():
        value = raw.get(name)
        if isinstance(value, bool):
            out[name] = value
        elif str(value).strip().lower() in {"true", "yes", "1"}:
            out[name] = True
        elif str(value).strip().lower() in {"false", "no", "0"}:
            out[name] = False
        else:
            problems.append(f"Choose yes or no: {label}.")
    playoff = str(raw.get("playoff_format") or "").strip()
    if playoff not in PLAYOFF_FORMATS:
        problems.append("Choose how the playoffs work (or no playoffs).")
    else:
        out["playoff_format"] = playoff
    transfer = str(raw.get("transfer_rule") or "").strip()
    if transfer not in TRANSFER_RULES:
        problems.append("Choose the transfer rule.")
    else:
        out["transfer_rule"] = transfer
    for name, label in _DATE_FIELDS.items():
        if _is_blank(raw.get(name)):
            problems.append(f"Enter: {label}.")
            continue
        value = _as_date(raw.get(name))
        if not value:
            problems.append(f"{label}: enter a date (YYYY-MM-DD).")
        else:
            out[name] = value
    # Dec 29 2026: the entry fee per team (0 = free). With a fee the league admin also gives the currency, the date
    # it is due and whether every team must have paid before the league can start. Nothing is filled in for him.
    fee_text = str(raw.get("entry_fee") if raw.get("entry_fee") is not None else "").strip()
    if fee_text == "":
        problems.append("Enter: Entry fee per team (0 if it's free).")
    else:
        try:
            fee = round(float(fee_text), 2)
        except ValueError:
            fee = -1
        if not (0 <= fee <= 100000):
            problems.append("Entry fee per team: enter an amount from 0 to 100000.")
        else:
            out["entry_fee"] = int(fee) if fee == int(fee) else fee
            if fee > 0:
                currency = str(raw.get("fee_currency") or "").strip().upper()
                if not (len(currency) == 3 and currency.isalpha()):
                    problems.append("Fee currency: enter the 3-letter code, e.g. CAD.")
                else:
                    out["fee_currency"] = currency
                due = _as_date(raw.get("fee_due_date"))
                if not due:
                    problems.append("Enter the date the entry fee is due (YYYY-MM-DD).")
                else:
                    out["fee_due_date"] = due
                must = raw.get("fee_required_before_start")
                if isinstance(must, bool) or str(must).strip().lower() in {"true", "false", "yes", "no", "1", "0"}:
                    out["fee_required_before_start"] = must if isinstance(must, bool) else str(must).strip().lower() in {"true", "yes", "1"}
                else:
                    problems.append("Choose yes or no: every team must have paid before the league starts.")
    if transfer == "before_deadline":
        deadline = _as_date(raw.get("transfer_deadline"))
        if not deadline:
            problems.append("Enter the transfer deadline (YYYY-MM-DD).")
        else:
            out["transfer_deadline"] = deadline
    if out.get("start_date") and out.get("end_date") and out["end_date"] < out["start_date"]:
        problems.append("The end date can't be before the start date.")
    if out.get("registration_deadline") and out.get("end_date") and out["registration_deadline"] > out["end_date"]:
        problems.append("The registration deadline can't be after the end date.")
    out["rules_text"] = str(raw.get("rules_text") or "").strip()[:4000]
    return out, problems


# ---------------------------------------------------------------------------------------------------------------
# Points table
# ---------------------------------------------------------------------------------------------------------------
def overs_to_balls(value: Any) -> int:
    text = str(value or "").strip()
    match = re.match(r"^(\d+)(?:\.(\d))?$", text)
    if not match:
        return 0
    whole, part = int(match.group(1)), int(match.group(2) or 0)
    return whole * 6 + min(part, 5)


def standings(club_ids: list[str], names: dict[str, str], results: list[dict[str, Any]], settings: dict[str, Any]) -> list[dict[str, Any]]:
    """results: {"club_ids": [a, b], "kind": "win"|"tie"|"nr"|"walkover", "winner": a|b|None,
    "sides": [{"runs", "overs", "wickets"} | None, ...same order as club_ids]}. Only results of clubs in club_ids
    count for them. Sorted by points, then the league's tie-breakers in order, then name."""
    rows = {club_id: {"club_id": club_id, "club_name": names.get(club_id, club_id), "played": 0, "won": 0, "lost": 0, "tied": 0, "no_result": 0,
                      "walkovers": 0, "points": 0, "runs_for": 0, "balls_for": 0, "runs_against": 0, "balls_against": 0, "nrr": None}
            for club_id in club_ids}
    full_balls = settings["overs"] * 6
    for result in results:
        ids = list(result.get("club_ids") or [])
        if len(ids) != 2 or ids[0] == ids[1]:
            continue
        kind = result.get("kind")
        for index, club_id in enumerate(ids):
            row = rows.get(club_id)
            if row is None:
                continue
            row["played"] += 1
            if kind == "win":
                won = result.get("winner") == club_id
                row["won" if won else "lost"] += 1
                row["points"] += settings["points_win"] if won else settings["points_loss"]
            elif kind == "walkover":
                won = result.get("winner") == club_id
                row["won" if won else "lost"] += 1
                row["walkovers"] += 1
                row["points"] += settings["points_walkover_win"] if won else settings["points_walkover_loss"]
                continue  # a walkover has no innings for net run rate
            elif kind == "tie":
                row["tied"] += 1
                row["points"] += settings["points_tie"]
            else:
                row["no_result"] += 1
                row["points"] += settings["points_no_result"]
                continue  # no-result games never count toward net run rate
            sides = result.get("sides") or [None, None]
            figures = []
            for side in (sides[index], sides[1 - index]):
                side = side or {}
                runs = side.get("runs")
                balls = overs_to_balls(side.get("overs"))
                if settings["nrr_all_out_full_overs"] and str(side.get("wickets") or "") == "10" and balls:
                    balls = full_balls
                figures.append((runs, balls))
            if all(isinstance(runs, int) and balls for runs, balls in figures):
                row["runs_for"] += figures[0][0]
                row["balls_for"] += figures[0][1]
                row["runs_against"] += figures[1][0]
                row["balls_against"] += figures[1][1]
    for row in rows.values():
        if row["balls_for"] and row["balls_against"]:
            row["nrr"] = round(row["runs_for"] * 6 / row["balls_for"] - row["runs_against"] * 6 / row["balls_against"], 3)
        if isinstance(row["points"], float):
            row["points"] = round(row["points"], 2)

    def head_to_head(block: list[dict[str, Any]]) -> dict[str, float]:
        members = {row["club_id"] for row in block}
        score = {club_id: 0.0 for club_id in members}
        for result in results:
            ids = list(result.get("club_ids") or [])
            if len(ids) != 2 or not set(ids) <= members or ids[0] == ids[1]:
                continue
            kind = result.get("kind")
            for club_id in ids:
                if kind in {"win", "walkover"}:
                    score[club_id] += settings["points_win" if kind == "win" else "points_walkover_win"] if result.get("winner") == club_id else settings["points_loss" if kind == "win" else "points_walkover_loss"]
                elif kind == "tie":
                    score[club_id] += settings["points_tie"]
                else:
                    score[club_id] += settings["points_no_result"]
        return score

    def value_of(key: str, row: dict[str, Any], h2h: dict[str, float]) -> float:
        if key == "wins":
            return row["won"]
        if key == "nrr":
            return row["nrr"] if row["nrr"] is not None else float("-inf")
        if key == "fewer_losses":
            return -row["lost"]
        return h2h.get(row["club_id"], 0.0)

    def order(block: list[dict[str, Any]], keys: list[str]) -> list[dict[str, Any]]:
        if len(block) <= 1:
            return block
        if not keys:
            return sorted(block, key=lambda row: row["club_name"].casefold())
        key = keys[0]
        h2h = head_to_head(block) if key == "head_to_head" else {}
        values = sorted({value_of(key, row, h2h) for row in block}, reverse=True)
        out: list[dict[str, Any]] = []
        for value in values:
            out += order([row for row in block if value_of(key, row, h2h) == value], keys[1:])
        return out

    result_rows: list[dict[str, Any]] = []
    for points in sorted({row["points"] for row in rows.values()}, reverse=True):
        result_rows += order([row for row in rows.values() if row["points"] == points], list(settings["tie_breakers"]))
    for position, row in enumerate(result_rows, start=1):
        row["position"] = position
    return result_rows


# ---------------------------------------------------------------------------------------------------------------
# Playoffs
# ---------------------------------------------------------------------------------------------------------------
def playoff_seeds(groups: list[dict[str, Any]], settings: dict[str, Any]) -> list[str]:
    """The teams that go through, best first. One group: its table. Two groups: A1, B1, A2, B2 (so a final is
    A1 v B1 and semi-finals are A1 v B2 and B1 v A2). More groups: the group winners, then the runners-up, ..., each
    tier ordered by points then the league's tie-breakers."""
    tables = [group["standings"] for group in groups if group.get("standings")]
    if not tables:
        return []
    if len(tables) == 1:
        return [row["club_id"] for row in tables[0]]
    seeds: list[str] = []
    for tier in range(max(len(table) for table in tables)):
        tier_rows = [table[tier] for table in tables if len(table) > tier]
        if len(tables) == 2:
            seeds += [row["club_id"] for row in tier_rows]
        else:
            seeds += [row["club_id"] for row in sorted(tier_rows, key=lambda row: (-row["points"], -(row["won"]), -(row["nrr"] if row["nrr"] is not None else -999)))]
    return seeds


def playoff_plan(fmt: str, seeds: list[str], two_groups: bool = False) -> list[dict[str, Any]]:
    """The slots of the bracket. A slot's team is either a seed (club id) or {"winner"/"loser": stage}."""
    need = {"none": 0, "final": 2, "semis": 4, "qualifiers": 4}.get(fmt, 0)
    if not need or len(seeds) < need:
        return []
    s = seeds
    if fmt == "final":
        return [{"stage": "final", "home": s[0], "away": s[1]}]
    if fmt == "semis":
        # two groups: A1 v B2 and B1 v A2 (seeds are A1, B1, A2, B2); one group: 1 v 4 and 2 v 3
        first, second = ((s[0], s[3]), (s[1], s[2]))
        return [{"stage": "sf1", "home": first[0], "away": first[1]}, {"stage": "sf2", "home": second[0], "away": second[1]},
                {"stage": "final", "home": {"winner": "sf1"}, "away": {"winner": "sf2"}}]
    return [{"stage": "q1", "home": s[0], "away": s[1]}, {"stage": "elim", "home": s[2], "away": s[3]},
            {"stage": "q2", "home": {"loser": "q1"}, "away": {"winner": "elim"}},
            {"stage": "final", "home": {"winner": "q1"}, "away": {"winner": "q2"}}]


def resolve_playoffs(plan: list[dict[str, Any]], winners: dict[str, str]) -> list[dict[str, Any]]:
    """Fill each slot's two teams from earlier results. winners: stage -> winning club id (confirmed results only).
    A team that isn't known yet is None. The champion / runner-up come from the final."""
    resolved: dict[str, dict[str, Any]] = {}
    out = []
    for slot in plan:
        teams = []
        for side in (slot["home"], slot["away"]):
            if isinstance(side, str):
                teams.append(side)
                continue
            stage = side.get("winner") or side.get("loser")
            earlier = resolved.get(stage)
            winner = winners.get(stage)
            if not earlier or not winner or None in earlier["teams"]:
                teams.append(None)
            elif "winner" in side:
                teams.append(winner)
            else:
                teams.append(next((team for team in earlier["teams"] if team != winner), None))
        item = {"stage": slot["stage"], "label": STAGE_LABELS.get(slot["stage"], slot["stage"]), "teams": teams, "winner": winners.get(slot["stage"]) if None not in teams else None}
        resolved[slot["stage"]] = item
        out.append(item)
    return out


# ---------------------------------------------------------------------------------------------------------------
# Player statistics and awards
# ---------------------------------------------------------------------------------------------------------------
_CAUGHT = re.compile(r"^\s*c(?:t)?\.?\s+(?!and\b|&)(.+?)\s+b\.?\s+", re.IGNORECASE)
_CAUGHT_AND_BOWLED = re.compile(r"^\s*(?:c\s*(?:and|&)\s*b|c&b)\b", re.IGNORECASE)
_STUMPED = re.compile(r"^\s*st\.?\s+(.+?)\s+b\.?\s+", re.IGNORECASE)
_RUN_OUT = re.compile(r"run\s*out\s*\(([^)]+)\)", re.IGNORECASE)


def fielders_of(dismissal: Any, bowler: str = "") -> tuple[str, list[str]]:
    """('catch'|'stumping'|'run_out'|'', [fielder names]) from a How out text."""
    text = str(dismissal or "")
    if _CAUGHT_AND_BOWLED.search(text):
        bowled_by = re.search(r"b\.?\s+(.+)$", text)
        return "catch", [bowled_by.group(1).strip()] if bowled_by else ([bowler] if bowler else [])
    for kind, pattern in (("stumping", _STUMPED), ("catch", _CAUGHT)):
        found = pattern.search(text)
        if found:
            return kind, [found.group(1).strip()]
    found = _RUN_OUT.search(text)
    if found:
        return "run_out", [name.strip() for name in re.split(r"[/,&]", found.group(1)) if name.strip()]
    return "", []


def player_stats(cards: Iterable[dict[str, Any]], key_for_name: Callable[[str, str], str], name_for_key: Callable[[str], str]) -> dict[str, dict[str, Any]]:
    """Per player (player key) from the league's scorecards. A card: {"id", "innings": [{team, bowling_team,
    batting: [{player_key, name, runs, balls, not_out, dismissal, fours, sixes}], did_not_bat: [...], bowling: [{player_key,
    name, overs, runs, wickets}]}], "man_of_match_key"}. key_for_name(name, team) finds a fielder's key."""
    stats: dict[str, dict[str, Any]] = {}

    def row(key: str, name: str, team: str) -> dict[str, Any]:
        item = stats.setdefault(key, {"key": key, "name": name_for_key(key) or name, "team": team, "matches": set(), "innings": 0, "runs": 0, "balls": 0, "outs": 0,
                                      "highest": None, "highest_not_out": False, "fifties": 0, "hundreds": 0, "fours": 0, "sixes": 0,
                                      "bowl_balls": 0, "runs_conceded": 0, "wickets": 0, "best": None, "catches": 0, "stumpings": 0, "run_outs": 0, "player_of_match": 0})
        if team and not item["team"]:
            item["team"] = team
        return item

    for card in cards:
        card_id = str(card.get("id") or "")
        for innings in card.get("innings") or []:
            team, fielding_team = str(innings.get("team") or ""), str(innings.get("bowling_team") or "")
            for bat in innings.get("batting") or []:
                key = str(bat.get("player_key") or "")
                if not key:
                    continue
                item = row(key, str(bat.get("name") or ""), team)
                item["matches"].add(card_id)
                runs = bat.get("runs")
                if isinstance(runs, int):
                    item["innings"] += 1
                    item["runs"] += runs
                    item["balls"] += int(bat.get("balls") or 0)
                    item["fours"] += int(bat.get("fours") or 0)
                    item["sixes"] += int(bat.get("sixes") or 0)
                    not_out = bool(bat.get("not_out"))
                    if not not_out:
                        item["outs"] += 1
                    if item["highest"] is None or runs > item["highest"] or (runs == item["highest"] and not_out):
                        item["highest"], item["highest_not_out"] = runs, not_out
                    item["hundreds" if runs >= 100 else "fifties"] += 1 if runs >= 50 else 0
                kind, names = fielders_of(bat.get("dismissal"))
                for fielder in names:
                    fielder_key = key_for_name(fielder, fielding_team)
                    if fielder_key:
                        fielder_row = row(fielder_key, fielder, fielding_team)
                        fielder_row["matches"].add(card_id)
                        fielder_row[{"catch": "catches", "stumping": "stumpings", "run_out": "run_outs"}[kind]] += 1
            for name in innings.get("did_not_bat") or []:
                key = key_for_name(str(name.get("name") if isinstance(name, dict) else name or ""), team) if not (isinstance(name, dict) and name.get("player_key")) else str(name.get("player_key"))
                if key:
                    row(key, str(name.get("name") if isinstance(name, dict) else name), team)["matches"].add(card_id)
            for bowl in innings.get("bowling") or []:
                key = str(bowl.get("player_key") or "")
                if not key:
                    continue
                item = row(key, str(bowl.get("name") or ""), fielding_team)
                item["matches"].add(card_id)
                balls = overs_to_balls(bowl.get("overs"))
                runs, wickets = int(bowl.get("runs") or 0), int(bowl.get("wickets") or 0)
                item["bowl_balls"] += balls
                item["runs_conceded"] += runs
                item["wickets"] += wickets
                if balls and (item["best"] is None or (wickets, -runs) > (item["best"][0], -item["best"][1])):
                    item["best"] = (wickets, runs)
        if card.get("man_of_match_key"):
            mom = row(str(card["man_of_match_key"]), "", "")
            mom["player_of_match"] += 1
    for item in stats.values():
        item["appearances"] = len(item["matches"])
        item["match_ids"] = sorted(item.pop("matches"))
        item["batting_average"] = round(item["runs"] / item["outs"], 2) if item["outs"] else None
        item["strike_rate"] = round(item["runs"] * 100 / item["balls"], 2) if item["balls"] else None
        item["overs"] = f"{item['bowl_balls'] // 6}.{item['bowl_balls'] % 6}" if item["bowl_balls"] % 6 else str(item["bowl_balls"] // 6)
        item["economy"] = round(item["runs_conceded"] * 6 / item["bowl_balls"], 2) if item["bowl_balls"] else None
        item["bowling_average"] = round(item["runs_conceded"] / item["wickets"], 2) if item["wickets"] else None
        item["best_bowling"] = f"{item['best'][0]}/{item['best'][1]}" if item["best"] else ""
        item["dismissals"] = item["catches"] + item["stumpings"] + item["run_outs"]
        item.pop("best")
    return stats


def leaderboards(stats: dict[str, dict[str, Any]], settings: dict[str, Any], top: int = 5) -> list[dict[str, Any]]:
    """The award tables with the league's own qualifying thresholds. Ties share the place (same value, same rank)."""
    rows = list(stats.values())
    min_overs_balls = settings["award_min_overs"] * 6

    def board(key: str, title: str, unit: str, pick: Callable[[dict[str, Any]], Any], value: Callable[[dict[str, Any]], Any], low_is_good: bool = False, rule: str = "") -> dict[str, Any]:
        eligible = [item for item in rows if pick(item) and value(item) is not None]
        eligible.sort(key=lambda item: (value(item) if low_is_good else -value(item), item["name"].casefold()))
        out, rank, previous = [], 0, object()
        for index, item in enumerate(eligible):
            if value(item) != previous:
                rank, previous = index + 1, value(item)
            if rank > top:
                break
            out.append({"rank": rank, "key": item["key"], "name": item["name"], "team": item["team"], "value": value(item)})
        return {"key": key, "title": title, "unit": unit, "rule": rule, "rows": out}

    def at_least(n: int, word: str, plural: str = "") -> str:
        return f"{n} {word if n == 1 else (plural or word + 's')}"

    return [
        board("runs", "Most runs", "runs", lambda i: i["runs"] > 0, lambda i: i["runs"]),
        board("wickets", "Most wickets", "wickets", lambda i: i["wickets"] > 0, lambda i: i["wickets"]),
        board("batting_average", "Best batting average", "average", lambda i: i["innings"] >= settings["award_min_innings"] and i["outs"] > 0, lambda i: i["batting_average"],
              rule=f"at least {at_least(settings['award_min_innings'], 'innings', 'innings')}"),
        board("strike_rate", "Best strike rate", "per 100 balls", lambda i: i["innings"] >= settings["award_min_innings"] and i["balls"] >= max(settings["award_min_balls"], 1), lambda i: i["strike_rate"],
              rule=f"at least {at_least(settings['award_min_innings'], 'innings', 'innings')} and {at_least(settings['award_min_balls'], 'ball')}"),
        board("economy", "Best economy", "runs an over", lambda i: i["bowl_balls"] >= max(min_overs_balls, 1), lambda i: i["economy"], low_is_good=True,
              rule=f"at least {at_least(settings['award_min_overs'], 'over')}"),
        board("bowling_average", "Best bowling average", "runs a wicket", lambda i: i["wickets"] >= max(settings["award_min_wickets"], 1), lambda i: i["bowling_average"], low_is_good=True,
              rule=f"at least {at_least(settings['award_min_wickets'], 'wicket')}"),
        board("fielding", "Best fielder", "catches, stumpings, run outs", lambda i: i["dismissals"] > 0, lambda i: i["dismissals"]),
        board("player_of_match", "Most Player of the Match awards", "awards", lambda i: i["player_of_match"] > 0, lambda i: i["player_of_match"]),
    ]


# ---------------------------------------------------------------------------------------------------------------
# Fixture generation
# ---------------------------------------------------------------------------------------------------------------
def round_robin(team_ids: list[str], rounds: int) -> list[list[tuple[str, str]]]:
    """Rounds of pairings (circle method). Each team plays every other team `rounds` times; in even repeats home and
    away swap. With an odd number of teams one team rests each round."""
    teams = list(dict.fromkeys(team_ids))
    if len(teams) < 2:
        return []
    if len(teams) % 2:
        teams.append("")
    count = len(teams)
    base: list[list[tuple[str, str]]] = []
    order = teams[:]
    for _ in range(count - 1):
        pairs = []
        for index in range(count // 2):
            home, away = order[index], order[count - 1 - index]
            if home and away:
                pairs.append((home, away))
        base.append(pairs)
        order = [order[0], order[-1], *order[1:-1]]
    schedule: list[list[tuple[str, str]]] = []
    for repeat in range(rounds):
        for pairs in base:
            schedule.append([(away, home) if repeat % 2 else (home, away) for home, away in pairs])
    return schedule
