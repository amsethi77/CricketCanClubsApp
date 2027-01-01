# Mobile Parity Contract

CricketClubApp ships as three aligned surfaces:
- Website
- iOS app
- Android app

Parity rules:
- Every user-visible feature added to one surface must be reflected in the other two surfaces.
- Live match pages on all three surfaces show active watchers and cumulative score-check hits when a match is in progress.
- Live match pages on all three surfaces show the animated ball card (every new ball, in order, with the score after it) and, once a match scored ball by ball is finished, the Highlights tab (Dec 28 2026, README "Live ball cards and highlights"). The phone apps show the website's live page, so they get it with no app change.
- The public Live page celebrates newly confirmed fours, sixes, wickets, batter/team/partnership milestones, hat-tricks, wins and Player of the Match. Combined moments use one graphic; refreshes don't replay old events and score corrections invalidate stale ones. Each delivery's graphic and optional browser-generated applause begin after its associated ball animation reaches the recorded outcome, consistently in Live and Highlights and never during the bowler's run-up. Stadium audio has separate mute/volume controls, and celebration motion can be reduced. The scorer's save flow is not involved; the native apps use the same webview page.
- Live match pages on all three surfaces keep the animated 2D ground for each ball and the Score page's optional "Where did it go?" marker (Dec 31 2026, README "Animated ground"). Finished-match Highlights use a separate 3D-style scene with nine fielders, wicketkeeper, three wickets at each end, alternating ends each over, profile-photo/initial avatars, a striker and non-striker on opposite sides of their wickets, and a bowler run-up that releases the ball beside the striker's wicket. A bowled batter moves aside to reveal the broken stumps. The compact red score/event label appears in the moving ball after batter contact; there is no fixed right-side badge or repeated team name per ball. Highlights reuses the Live celebration visuals and presents the result and Player of the Match after the replay. Live and Highlights narration prefer a gender-matched US-English system voice, then another gender-matched English voice; mobile waits briefly for voices to load and never falls back to a non-English device default. On iPhone Safari, a recognized named voice is required, its name is displayed, and an unknown generic voice is not used. If no named voice is available, narration explains how to add an English system voice. Other platforms retain their English fallback. The actual voice comes from the operating system, so exact speaker identity can differ between Safari and laptop browsers. Highlights narration starts on by default; Live narration is viewer-enabled for new deliveries only and polls every three seconds while active (Jan 1 2027, README "3D highlights replay"). The replay shows fours rolling to the rope, sixes flying over it, batters running for 1-3 runs, and distinct caught/bowled/LBW/run-out/stumped paths using named fielders when scorebook data provides them. Other field placements are illustrative because the scorebook does not record them. The mobile apps show this shared web page in their webview, with reduced-motion support and no separate native build.
- A match whose scorecard was uploaded can't be scored or edited ball by ball on any surface - the server refuses it (Dec 28 2026, README "Uploaded matches: no ball-by-ball editing").
- Leagues (rules set by the league admin, squads, playoffs, stats and awards, clubs asking to join, entry fee records) work the same on all three surfaces; the phone apps show the website's Leagues page (Dec 29 2026, README "League registration and fees").
- A club can have several named teams in one league, and league matches show like any other match on Home, Matches, Live and the Score page on all three surfaces (Dec 31 2026, README "League teams: several teams of one club").
- On phone screens (website and apps) an ad shows only its image, which links to the advertiser's website; the Visit website button shows on laptop only (Dec 28 2026).
- Club-scoped data, scoring, archives, player profiles, availability, chat, and admin controls must stay consistent across all surfaces.
- The signed-in Clubs page shows only the player's seasons with recorded stats; with none, it hides the year table and shows "No season statistics yet" (Dec 30 2026). The phone apps use this same web page.
- Rankings defaults to the current year and scopes player and club standings to the selected season; the phone apps use the same season selector and URL behavior as the website (Dec 30 2026).
- Platform-specific UI may differ in layout, but the underlying workflows and data model must stay the same.
- Documentation updates should mention any platform-specific exception explicitly.

Source of truth:
- `README.md`
- `READMELLM.md`
- `MOBILE_PARITY.md`
