# Mobile Parity Contract

CricketClubApp ships as three aligned surfaces:
- Website
- iOS app
- Android app

Parity rules:
- Every user-visible feature added to one surface must be reflected in the other two surfaces.
- Live match pages on all three surfaces show active watchers and cumulative score-check hits when a match is in progress.
- Live match pages on all three surfaces show the animated ball card (every new ball, in order, with the score after it) and, once a match scored ball by ball is finished, the Highlights tab (Dec 28 2026, README "Live ball cards and highlights"). The phone apps show the website's live page, so they get it with no app change.
- A match whose scorecard was uploaded can't be scored or edited ball by ball on any surface - the server refuses it (Dec 28 2026, README "Uploaded matches: no ball-by-ball editing").
- Club-scoped data, scoring, archives, player profiles, availability, chat, and admin controls must stay consistent across all surfaces.
- Platform-specific UI may differ in layout, but the underlying workflows and data model must stay the same.
- Documentation updates should mention any platform-specific exception explicitly.

Source of truth:
- `README.md`
- `READMELLM.md`
- `MOBILE_PARITY.md`
