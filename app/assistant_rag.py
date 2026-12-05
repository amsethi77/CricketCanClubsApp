"""Dec 3 2026 (Dhruvika: "Which club is best performing" got "I don't have the full league table right now ...".
"Needs to be trained using our data. RAG should be used here"). Retrieval for the AI Assistant: the app's own data is
turned into short fact documents (main.py `_assistant_rag_corpus`: club records and rankings per season, league
tables, top players, every published match, upcoming fixtures, each player's seasons). For a question the best
matching documents are picked here (BM25 keyword search plus boosts for the clubs, players and years named in the
question) and handed to the chat model as the facts to answer from. README "AI Assistant uses the club data (RAG)".

Pure Python, no extra packages and no embeddings service: works the same on a laptop and on Azure.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any

MAX_DOCS = 8
MAX_CHARS = 7000

_STOP = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "did", "do", "does", "for", "from", "has", "have", "how",
    "i", "in", "is", "it", "me", "my", "of", "on", "or", "our", "show", "so", "tell", "that", "the", "their", "them",
    "there", "this", "to", "was", "we", "were", "what", "when", "where", "which", "who", "whose", "why", "will", "with",
    "you", "your", "please", "about", "give", "list", "any", "all",
}

# question words -> the kind of document that answers them
_INTENTS: list[tuple[re.Pattern[str], str, float]] = [
    (re.compile(r"\b(best|top|strongest|leading|leader|leaders|rank|ranking|rankings|standings?|table|performing|performance|most wins|winning|unbeaten|successful|compare|comparison|weakest|worst)\b"), "ranking", 6.0),
    (re.compile(r"\b(league|group|points?|nrr|net run rate|qualif)\w*"), "league", 6.0),
    (re.compile(r"\b(top|most|highest|best|leading)\b.*\b(run|runs|scorer|scorers|batter|batters|batsman|batsmen|wicket|wickets|bowler|bowlers|catches)\b|\b(run|wicket)[- ]?(scorer|taker)s?\b"), "leaders", 6.0),
    (re.compile(r"\b(next|upcoming|fixture|fixtures|schedule|scheduled|when do we play|coming up)\b"), "fixtures", 10.0),
    (re.compile(r"\b(result|results|won|lost|beat|beaten|scorecard|match|matches|game|games|last|recent|latest|against|vs|versus)\b"), "match", 2.5),
    (re.compile(r"\b(record|played|wins|losses|season|seasons|year)\b"), "club", 2.0),
    (re.compile(r"\b(doing|form|going|performance|performed|how (?:is|are|did|has|have))\b"), "club", 5.0),
]


def tokens(text: Any) -> list[str]:
    words = re.findall(r"[a-z0-9]+(?:\.[0-9]+)?", str(text or "").lower())
    return [word for word in words if word not in _STOP and (len(word) > 1 or word.isdigit())]


def _norm(text: Any) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", str(text or "").lower()))


def question_years(question: str) -> list[str]:
    return re.findall(r"\b(20\d{2})\b", str(question or ""))


def retrieve(
    question: str,
    documents: list[dict[str, Any]],
    *,
    latest_year: str = "",
    focus_club: str = "",
    limit: int = MAX_DOCS,
    max_chars: int = MAX_CHARS,
) -> list[dict[str, Any]]:
    """Best documents for the question. Each document: {id, kind, title, text, year?, entities?: [names]}."""
    if not documents:
        return []
    q_tokens = tokens(question)
    q_norm = f" {_norm(question)} "
    years = question_years(question)
    wanted_year = years[0] if years else ""
    lowered = str(question or "").lower()
    intents = {kind: weight for pattern, kind, weight in _INTENTS if pattern.search(lowered)}
    mentions_me = bool(re.search(r"\b(we|our|us|my club|my team)\b", lowered))
    # BM25
    docs_tokens = [tokens(f"{doc.get('title', '')} {doc.get('text', '')}") for doc in documents]
    count = len(documents)
    avg_len = sum(len(item) for item in docs_tokens) / count or 1.0
    frequency = Counter(word for item in docs_tokens for word in set(item))
    k1, b = 1.4, 0.75
    scored: list[tuple[float, int]] = []
    for index, (doc, words) in enumerate(zip(documents, docs_tokens)):
        counts = Counter(words)
        score = 0.0
        for word in set(q_tokens):
            if word not in counts:
                continue
            idf = math.log(1 + (count - frequency[word] + 0.5) / (frequency[word] + 0.5))
            tf = counts[word]
            score += idf * tf * (k1 + 1) / (tf + k1 * (1 - b + b * len(words) / avg_len))
        # clubs / players named in the question
        named = False
        for entity in doc.get("entities") or []:
            name = _norm(entity)
            if name and len(name) >= 3 and f" {name} " in q_norm:
                score += 8.0
                named = True
            elif name and len(name.split()) > 1 and len(name.split()[0]) >= 5 and f" {name.split()[0]} " in q_norm:
                score += 4.0  # "Heartlake" for Heartlake Cricket Club
                named = True
        if mentions_me and focus_club and any(_norm(entity) == _norm(focus_club) for entity in doc.get("entities") or []):
            score += 3.0
            named = True
        if doc.get("scoped") and not named:
            score -= 4.0  # one club's / one player's facts only help when that club or player is asked about
        kind = str(doc.get("kind") or "")
        score += intents.get(kind, 0.0)
        doc_year = str(doc.get("year") or "")
        if wanted_year:
            if doc_year == wanted_year:
                score += 4.0
            elif doc_year and doc_year != "all":
                score -= 3.0
        elif latest_year and doc_year == latest_year:
            score += 3.0  # no year asked: the current season first
        elif doc_year == "all":
            score += 1.5  # then all seasons
        if score > 0:
            scored.append((score, index))
    scored.sort(key=lambda item: (-item[0], item[1]))
    picked: list[dict[str, Any]] = []
    used = 0
    for score, index in scored:
        doc = documents[index]
        size = len(doc.get("text") or "") + len(doc.get("title") or "") + 4
        if picked and used + size > max_chars:
            continue
        picked.append({**doc, "score": round(score, 2)})
        used += size
        if len(picked) >= limit:
            break
    return picked


def context_block(picked: list[dict[str, Any]]) -> str:
    return "\n\n".join(f"[{doc.get('title')}]\n{doc.get('text')}" for doc in picked)
