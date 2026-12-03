# CricketClubApp QA Testcases

This file captures the local QA automation plan for the current app behavior.
The source of truth for product rules is [`README.md`](README.md).

The goal is to keep the QA suite traceable back to the requirement log in the README.
The automated suite covers the main product surfaces end-to-end on isolated local data:

- authentication and RBAC
- clubs and player snapshot resolution
- season fixtures and availability
- live scorebook updates
- player profile and chat
- registration and admin center access
- non-functional health, latency, and page-render smoke tests

## Test Data

- `TestClub`
- `player1` / `1111111111`
- `captain1` / `2222222222`
- `clubadmin1` / `3333333333`
- `Amit S` / `14164508695`

## Requirement Coverage Map

| README areas | Coverage focus | Automated test IDs |
|---|---|---|
| Core product, identity, auth, club-first landing | Signed-in identity, visible clubs, session handling, registration | U01-U04, U08-U09, F03-F04, F11, N04 |
| Clubs, dashboard, widget launcher, current season, player snapshot | Club scoping, current season selection, canonical member resolution, widget-specific dashboard pages | U05-U07, F01-F02, N01, N03, N05, F17 |
| Season Fixtures, scoring, and availability | Season list, fixture CRUD, live scorebook setup, text/voice scoring, past-fixture lock, availability save | U05, F05-F08, F10, N05 |
| Player profile, rankings, chat, history, and LLM service layer | Cross-club profile data, clubs dedupe, AI/RAG question answering, prompt registry, direct inference, predictive analysis | U06, F12, F13, N03, N06, N07 |
| Admin Center and scorecard review | Superadmin-only access and scorebook / archive controls | U09, F09, F07 |
| Sign-in and landing-page widgets | Leader widgets, public leaderboard stats, live LLM badge state beside Assistant, and chat cache reset | F03, N04, N06, F15 |
| Non-functional checks | Page render, health, response latency | N01-N05 |

## Unit Testcases

| ID | Area | Preconditions | Steps | Expected |
|---|---|---|---|---|
| U01 | Auth scoping | Signed in as `player1` | Call `/api/auth/me` | Auth payload returns `viewer_member_name = player1` and only `TestClub` is visible. |
| U02 | Auth scoping | Signed in as `Amit S` | Call `/api/auth/me` | Auth payload returns canonical member identity and only clubs linked to Amit S. |
| U03 | Club membership | Loaded player profile data | Resolve club memberships for Amit S | Duplicate club memberships are removed before display. |
| U04 | Registration options | Public page load | Call `/api/auth/options` | Superadmin is not exposed and public options include non-superadmin roles. |
| U05 | Season setup | Signed in as `captain1` | Call `/api/season-setup/data?club_id=club-testclub` | Current year is present and fixtures are scoped to `TestClub`. |
| U06 | Player profile data | Signed in as `Amit S` | Call `/api/player/profile-data` | Profile payload includes contact, role, summary, year stats, club stats, and deduped club history. |
| U07 | Dashboard payload | Signed in as `player1` | Call `/api/dashboard?focus_club_id=club-testclub&selected_season_year=2026` | Dashboard stays on the selected year and visible clubs remain club-scoped. |
| U08 | New club registration | No session required | Register a player with a new club name, city, and country | New club is created and the registering user becomes club admin. |
| U09 | Admin access | Signed in as captain vs superadmin | Call `/admin-center` | Captains are denied; superadmin can open the Admin Center. |
| U10 | Chat scoping | Signed in as a player | Call `/api/chat` with `What is <player name> total score across all clubs in 2025?` | Chat uses the global club dataset and returns the 2025 total, not the current club-only total. |
| U11 | Chat search stats | Signed in as a player | Call `/api/chat` with `Search <player name> and show their stats` | Chat returns a player stats summary across all clubs. |
| U12 | Chat scorecard mentions | Signed in as a player | Call `/api/chat` with `Which scorecards mention <player name> in 2025?` | Chat lists the stored scorecards that mention that player in 2025. |
| U13 | Chat forecast | Signed in as a player | Call `/api/chat` with `Predict <club name> batting, bowling, and fielding outlook for 2026 and 2027` | Chat returns a grounded forecast using the local LLM and stored year-by-year trends. |
| U14 | LLM service layer | Signed in as a player | Call `/api/llm/status`, `/api/llm/prompts`, `/api/llm/documents`, and `/api/llm/infer` | The API exposes the prompt registry, indexed corpus, and direct inference path backed by the prompt library. |
| U15 | Captain recommendation | Signed in as a player | Call `/api/chat` with `Who should be the captain of Coca Cola team in 2026?` | Chat returns a provisional club-specific captain recommendation instead of an unassigned dead-end. |

## Functional Testcases

| ID | Area | Preconditions | Steps | Expected |
|---|---|---|---|---|
| F01 | Clubs snapshot | Signed in as `Amit S` | Open `/clubs` | Player Snapshot resolves to `Amit Sethi`, not `Amit G`. |
| F02 | Clubs snapshot | Signed in as `player1` | Open `/clubs` | Player Snapshot resolves to `player1`. |
| F03 | Sign-in page | Any browser session | Open `/signin` | The page renders the login form and the three leader widgets without a script crash. |
| F17 | Dashboard widgets | Signed in as `player1` | Open `/dashboard` and then `/dashboard/widgets/scoring` | The dashboard opens as an overview hub with core module navigation, and the widget route shows only the selected widget section. |
| F04 | Register page | Any browser session | Open `/register` | The page renders the registration form successfully. |
| F05 | Fixture create | Signed in as `captain1` | Create a future fixture for `TestClub` via Season Fixtures | Fixture is created and returned in the season fixture list. |
| F06 | Fixture update | Signed in as `clubadmin1` | Edit the created future fixture | Fixture is updated successfully. |
| F07 | Live scorebook | Signed in as `captain1` | Set up an innings, add a ball, and save a commentary transcript on the created fixture | The fixture scorebook persists the setup, ball entry, and text/voice scoring notes. |
| F08 | Player availability | Signed in as `player1` | Mark availability for the created fixture | Availability is stored against the selected club and fixture. |
| F09 | Admin center RBAC | Signed in as captain then superadmin | Open `/admin-center` | Captain gets forbidden; superadmin gets the review page. |
| F10 | Past fixture lock | Signed in as `captain1` | Attempt to edit a fixture whose date is in the past | API returns `Past fixtures cannot be edited.` |
| F11 | Sign out | Signed in as any user | Call sign out, then `/api/auth/me` | Session is invalidated and auth lookup returns unauthorized. |
| F12 | Chat / RAG | Any browser session | Ask `What is <player name> full name?` through `/api/chat` | Chat returns a grounded answer and preserves the session id. |
| F13 | Chat forecast | Any browser session | Ask `Forecast <player name> runs and batting average for the next season` through `/api/chat` | Chat returns a local-LLM forecast grounded in year and club trends. |
| F14 | LLM inference API | Any browser session | Call `/api/llm/infer` with a prompt name and template args | The LLM service returns a structured answer, mode, prompt name, and source label. |
| F15 | Clear chat | Any browser session | Click `Clear chat` in the Assistant header | The browser conversation state and cached LLM answers are cleared, and the Assistant resets to a fresh prompt. |
| F16 | Captain recommendation | Any browser session | Ask `Who should be the captain of Coca Cola team in 2026?` through `/api/chat` | Chat returns a grounded provisional captain recommendation for the requested club. |
| F18 | Register | New mobile number | Register on `/register` | "You're registered" box, then `/signin` with the number filled in; not signed in. Same number again -> "already exists" error. |
| F19 | Rename on one team | A card with "Rafa" on both teams | In the editor rename Rafa -> Rafael on one team | Only that team's batting / bowling / How out change. |
| F20 | Scorecard PDF | A published scorecard (uploaded and live) | Tap "⬇️ Download PDF scorecard" | A PDF with innings, (c)/(vc)/(wk), extras, bowlers, fall of wickets, info. |
| F21 | Photo stored compressed | Signed in, a 5-9 MB phone photo | Upload it | Stored file in `app/uploads/` is under 450 KB; the AI read the full-size copy; uploading the same photo again is refused. |
| F22 | No duplicate copies | Copy an existing photo into `app/uploads/` under a new name, restart | Open Admin Center duplicates | The copy is deleted and listed as a duplicate; nothing new in `app/duplicates/`. |
| F23 | Compress old photos | Superadmin, photos over 450 KB | Scorecard Tools -> "Compress N photos" | All photos under ~450 KB; scorecards still show their photos. |
| F24 | Backups | Superadmin | `/admin/backups` -> Back up now | A new `.db.gz`; "Last try" shows it was made; free space shown. |
| F25 | My availability order | Player with several matches | Open `/player-availability` | Newest match date on top. |
| F26 | Costs / AI accuracy off the site | Superadmin | Open Admin Center; call `/api/admin/costs` | No Costs / AI accuracy tabs; the API answers 404. `python scripts\costs_and_accuracy.py` prints the report. |
| F27 | Start like Azure | Project folder | `python -m uvicorn app.main:app --port 8000` | App starts; /api/health 200 (the pipeline checks this too). |
| F28 | Captains' wins and losses | Heartlake, season 2026 | Stats page -> captains table | Every match counted (P = W + L + T/NR + NA); usual captains who played (Steve, Checkley) shown with *; NA for cards without a result, not in Win %; two matches on the same day both counted; a fixture and its uploaded card counted once. |
| F29 | Scorecard on a played match | Player who played past matches | Open `/player-availability` | Each played match with a published / live-scored card has "📋 View scorecard"; it opens that match's scorecard. |
| F30 | Passwords stored safely | Fresh registration; an old account with a SHA-256 value | Register; restart; sign in with each | New value starts `pbkdf2_sha256$600000$`; old one is wrapped at start-up and becomes `pbkdf2_sha256$` after sign-in; both sign in with their password; no 64-character plain hashes left. |
| F31 | Upload without the AI reader | No Gemini key, or a Free user whose AI try is used | Upload a scorecard photo | The upload is read by the local reader (or left for typing in) and ends as "Pending review" / "Needs admin review" - never "couldn't be read: cannot be re-extracted". |
| F32 | Name tags only | A scorecard with captain / vice-captain / keeper | Open the scorecard, the live match page and Admin Center -> People & roles | Names show (c), (vc), (wk) / (c & wk) only - no bat, ball, lightning or glove icon. |
| F33 | Quick captains Save | An uploaded scorecard, signed in as captain / admin | Pick a captain and man of the match, tap Save | Button shows "Saving…", done in about a second (was several); (c) appears by the name; the Stats captains table counts it. |
| F34 | Captain is not vice-captain | Scorecard pickers (uploaded and live) | Pick X as captain, then open vice-captain; try to save X as both | X is greyed out as vice-captain; Save shows "the captain and the vice-captain can't be the same player"; the API answers 400. Captain + keeper the same is allowed. |
| F35 | Admin Center Overview per club | Superadmin; pick each club in the Admin Center club list | Open Overview, then Club Maintenance | Members = Club roster count; Matches played = the club's games in all seasons (Amit CC: 15 members, 1 match, 1 won); Fixtures / Uploaded scorecards / Top Batter are the picked club's for the season (not Heartlake's); a club admin can't load another club's numbers. |
| F36 | Live only after the 1st ball, Completed after both innings | A club fixture dated today; signed in as its scorer | 1) Set its status to Live, no ball; 2) pick openers; 3) score 1 ball; 4) finish the 1st innings; 5) finish the 2nd innings; check Home, `/live`, Fixtures and `/live/<id>` each time | 1-2: in "Coming up", shown Scheduled / UPCOMING, not "In progress"; 3-4: in "Live now", LIVE (innings break still live); 5: in "Recent results", Completed / RESULT with the result. Undo every ball -> back to Scheduled. The match edit form still shows the saved status. |
| F37 | Fast fixtures and scorecards lists | Any data; open `/fixtures` and `/scorecards` twice | Then change something (approve a card, edit a fixture, pick a man of the match on a live-scored match) and open them again | The second visit is quick (well under a second); after the change the new data shows at once, never an old copy. |
| F38 | Home loads fast and stays current | Signed in; open Home, then other pages, then Home again | Then change something (edit a member, approve a card, score a ball) and open Home again | Home "Roster / Next / Availability" fill in within a second or two on the second visit (not "Loading..." for long); after a change the new data shows at once. |
| F39 | Database busy while the app restarts | Azure: restart the app (or change a setting) and sign in straight after; locally `open_database` with a connection that answers "disk I/O error" twice | Sign in / open pages during the restart | No 500 error: the request waits a moment and works; the log shows "Database busy while opening ... trying again"; any other database error still shows at once. |
| F40 | Sign-in timeout 15 minutes | Signed in on any page, two tabs open | Leave both alone 15 minutes; sign in again; also: click in one tab every few minutes | After 15 minutes without a click / tap / typing both tabs go to Sign in with "You were signed out after 15 minutes without activity..."; signing in returns to the page; clicking in one tab keeps both signed in; visitors are never sent to Sign in. |
| F41 | Fast scoring and instant undo | Score page of a live match, slow connection | Tap 4 balls quickly, then Undo; Undo again later | The 4th ball disappears at once and never reaches the server; the first 3 are saved; the second Undo removes the saved 3rd ball. Each ball saves in well under a second; stats update when the innings ends. |
| F42 | Share a match before it starts | A club creates a match for today, no ball yet | Open /live signed out; open the match; tap Share | /live features "TODAY · Starts ..." with "Open match page · share it"; Coming up rows open the match page; the match page shows UPCOMING and a Share button (share sheet or "Link copied"). |
| F43 | No sign-out when the server is busy | Signed in; the server answers an error or is restarting | Open Clubs / Home, pick a club | A note "The server is busy - trying again…", then the page loads; still signed in; Select club goes to Home. Only an ended / timed-out sign-in goes to Sign in. |
| F44 | Several people signing in at once | 4 people sign in at the same moment | Sign in, wait for Clubs, pick a club | All reach Home with data within a few seconds; nobody is signed out. |
| F45 | Tick the other team's players | A match against a club that is in the app (e.g. Afghan Eagles) and one against a team that isn't | Open Score -> Team line-ups; tick 3 of the other team's players, type 1 new name, Save | The registered club's players show as tick boxes with Player IDs (+ Select all / Clear); count shows 4/11; the saved line-up has the 3 ticked players and the new name; a team that isn't in the app shows only the text box as before. |
| F46 | Match PDF = match page | A live-scored match with wides, no balls, byes, a stumping and captains / keepers picked | Open the match page (Scorecard tab, open every innings), then Download complete scorecard (PDF) | Every name, tag ((c) (vc) (wk)), how out ("st <keeper> b <bowler>"), run, ball, Extras (b, lb, w, nb) and Total line, Yet to bat, fall of wickets and bowler row on the page is in the PDF, with the same status line, info line and Match ID. `python -m pytest tests/test_scorecard_pdf_matches_page.py` passes. |
| F47 | Save an edited scorecard quickly | An uploaded card with another upload the same day (so the AI duplicate check runs), on a phone | Edit the card, tap Save scorecard | Saved within a few seconds, no "connection dropped"; if the AI later finds it is the same match as another upload, the card shows "Needs review" with "Possible duplicate of ...". |
| F48 | Add the other innings photo into the right innings | A card with one innings read into the 1st innings by mistake; in Edit swap it to the 2nd innings and save | Look above the card and in Edit -> 1st innings tab; upload the 1st innings page there | "Add the 1st innings photo" shows above the card and "Upload the 1st innings photo" on the empty 1st innings tab; after reading, the new page is the 1st innings and the earlier one stays the 2nd. The 1st innings tab does not repeat the 2nd innings' batters. |
| F49 | Upload a deleted scorecard again | A scorecard with two photos (both innings) | Delete it, then upload each page again | Both pages upload ("Uploaded ✅ Match ID ..."); no "same photo as '<file>.jpeg'" message and no extra unread card with the old photo's file name. Uploading a photo of a scorecard that still exists is still refused. |
| F50 | Season bowling ranking for one club | Heartlake, 2026, published scorecards with bowling tables (e.g. 5 Jul v Imran XI: Amit S 4 wkts, Heshad 3) | Home -> Top rankings for the selected year (and Open rankings), Heartlake, 2026 | Each Heartlake bowler's wickets = the sum of his wickets in the bowling tables of Heartlake's 2026 scorecards and live matches (same as his player page); the other team's bowlers (e.g. Harris for Imran XI) are not listed for Heartlake. Fielding = catches written on the cards. |
| F51 | Register a new club | Signed out, on a phone | Home -> Register your club; fill in the club (name, city, country, optional short name and home ground) and your name, mobile or email, password; tap Register club. Try again with an existing club name | /register-club shows only "Your club" and "Club admin sign-in" (no date of birth, aliases or player profile). "✅ <club> is registered!", then Sign in; signed in you are its club admin (Admin Center shows the club). You are on its players list only if you ticked "I also play for this club". An existing club name is refused. Create an account (/register) is player registration and links to Register your club. |
| F52 | Club admin edits a player's profile | Signed in as Heartlake's club admin (or superadmin), on a phone | Open a Heartlake player's page (tap his name on a scorecard) -> ✏️ Edit player; change city and playing role; Save. Also Admin Center -> People & roles -> ✏️ Edit | The form opens in Admin Center -> People & roles with his details; "✅ Saved <name>'s profile."; his page shows the new city and role. A club admin of another club, or a signed-out visitor, sees no Edit button ("Read only"). A name another player has is refused. |
| F53 | Edit a player from the Admin Center club roster | Superadmin, on a phone | Admin Center -> Club Maintenance -> pick Heartlake -> search a player -> ✏️ Edit; change city, playing role, jersey; Save profile. Pick another club and edit one of its players. As a club admin: Admin Center -> People & roles -> ✏️ Edit | The form opens inside the player's card with his details; "✅ Saved <name>'s profile." and the role tag on the card changes; Remove still works. Any club for the superadmin; a club admin only sees and edits his own club. |
| F54 | Teach the AI with a fixed scorecard | A scorecard the AI read with mistakes; signed in as someone who can edit it | Fix it with ✏️ Edit so the totals add up and Save; look at "AI training"; write a tip and tap 🎓 Teach again; then Forget this card | After Save: "✅ The AI has learned from this card" with "What the AI learned from it" listing the mistakes (e.g. "Waqas's runs are 110 (the AI read 11)"). If a total doesn't add up it says which innings and why, and nothing is taught. The tip stays after a reload. Forget shows "The AI no longer uses this card" and the Teach button again. |
| F55 | Scorecard reconciliation | A scorecard, ✏️ Edit | Make the bowlers' runs not equal total - byes - leg byes; type 2.7 overs for a bowler; give a bowler 2 wickets with only 1 batter out to him; Save | Each is listed ("the bowlers' runs add up to ...", "2.7 overs ... isn't possible", "... has 2 wickets in the bowling figures, but 1 batter was out to him") and the card is "Needs admin review". Fix them and Save: the flags go. A near spelling of a club player stays as written and the page asks to confirm. |
| F56 | Upload a PDF / other format | Upload a scorecard | Upload a 2-page PDF; then a TIFF; then a .txt file | PDF: Match ID given, both pages become the two innings photos, the card's Original scorecard tab has "📄 Open the original PDF". TIFF: accepted. .txt: "That file isn't a photo or a PDF of a scorecard". The same PDF again: duplicate refused. |
| F57 | Records search | Signed out, phone | Live -> Cricket records: type a player's name -> Search; then Bowling spells, Wickets at least 4; Players, Year 2026, Sort Most wickets; Tournament | /records lists the matching players with clubs and career numbers (name links to his page); bowling shows only 4+ wicket spells, best first; the address keeps the filters (share the link); tournament shows only its matches. No sideways scroll. |
| F58 | Reports fit the screen | A phone and a laptop | Open Rankings, Home (Top rankings), Stats, Clubs -> a club, Profile, a player page, Records | Phone: Rankings shows every column (# Player Runs Avg Mat) without sliding; text ~13-14 px, labels small grey uppercase, numbers bold on the right; wide tables slide inside their own box and the page never scrolls sideways. Laptop: the same tables fill the width with full column names and slightly larger text. Page titles are clearly readable. |
| F59 | Profile match history | A player with uploaded scorecards and live-scored matches | Profile -> All-year match history (phone and laptop) | Every published scorecard and live-scored match he played, newest first, all seasons; opponent is the other team (never TBD); runs (* not out), bowling W/R and catches filled in; tapping the date opens the scorecard. Same matches as his player page. Phone shows Date, Opponent, Runs, W/R, Ct without sliding. |
| F60 | Rename a player | Club admin; a player who is on uploaded scorecards and live-scored matches | Admin Center -> People & roles -> ✏️ Edit -> change "Name on scorecards" (e.g. Nihal -> Raman) -> Save; open his scorecards, a live match, Rankings, his player page | Every scorecard shows Raman (also in How out, captain, man of the match); his runs / wickets / matches are unchanged and under Raman; his player page lists the same matches; the original photo is unchanged. A player called Nihal in the other team is not renamed. |
| F61 | Share on every public page | Signed out, phone and laptop | Open an uploaded scorecard, a player page, Rankings, Records (search a name), Scorecards, Clubs, Fixtures, Leagues; tap 🔗 Share on each | Each page shows one Share button top-right of its title (same look as a match page); it opens the share sheet or shows "✅ Link copied"; the link opens the same page with the same search / filters. Not shown in the scorecard editor preview. |

| F62 | Rankings qualification, avatars, trends and form | Five seasons of player stats, players below/above three matches, clubs with recent decided results | Open `/rankings`; inspect `GET /api/rankings` and `GET /api/public/signin-stats` | Only players with at least 3 matches appear in batting / bowling lists; response says `minimum_matches: 3` and each leader has up to five trend points; signed-in unqualified player sees how many games remain; player rows have initials badges; club standings show latest five decided W/L results. Check 390px and laptop. |
| F63 | Live score first load and sticky score | Live match with at least one delivery; throttle the first request | Open `/live/{id}` on phone and laptop, wait for data, then scroll through the scorecard | A score-shaped skeleton appears while the first request is pending; after load the score/status header stays visible with the latest delivery line; no blank loading gap; tables scroll inside their own wrapper; actions/tabs have at least 44px targets. |
| F64 | Club identity and home ground | Two registered clubs, one with a home ground; superadmin | Open Clubs and Admin Center -> Club Maintenance | Club tile shows city/country and configured home ground; Admin Center shows stable Club ID, aliases and merge controls; initials badge uses navy. Search finds a club by home ground. |
| F66 | Full active-season availability fixtures | Player linked to a club with past, upcoming and prior-season fixtures | Open `/player-availability` in the active 2026 season, then change the club season to 2027 | Every 2026 fixture appears; past/completed fixtures are read-only, and only played matches say participation was recorded; no 2025 fixture appears. After advancing to 2027, 2026 fixtures disappear and all 2027 fixtures appear. Availability updates for a non-active-season fixture are rejected. |
| F67 | Admin Center engine-scored name matches and captain visibility | Club admin; similar player records including Checkley / Checkley Thomas sharing Heartlake as primary club; Stats has multiple seasons | Open Admin Center -> Name Matches and Stats -> Captains: wins and losses | Checkley / Checkley Thomas appears at 78.7% (name similarity alone is below 85%) with same-primary-club evidence. Aneesh / Aneesh Tickoo appears where linked club evidence supports the threshold. Club admins see groups only when each record is linked through primary, club, or team membership. Confirmed merges are learned as same-person pairs; Not the same player feedback is learned and hides the pair. Two names recorded as different batters in one match remain vetoed. Captain table loads after the selected year is known, keeps names readable and explains the year filter; Steve W appears for 2021 where recorded. Check laptop and 390px widths. |
| F68 | Club roster cleanup and deletion fallback | Superadmin; two temporary clubs; a player linked to the temporary club and another club; users/sessions on the club being removed | Remove the player from the temporary club, then check its roster and delete it after its fixtures/scorecards are removed. Delete a separate club that has an admin account but no other account membership. | The shared player remains linked to the other club and is no longer counted on the removed club. With no other membership, primary-club fields are cleared and the player no longer blocks deletion. After deleting a club, each account/session falls back only to a club it is linked to; if none remains it is cleared, and the deleted club's admin/captain base role is removed. The site default stays Heartlake when Heartlake was already selected; no account is assigned to Afghan Eagles merely because it sorts first. |

| F69 | Remove an account holder or roster-only test player from a club | Signed in as a club admin of the selected club (with another admin if target is an admin), or superadmin; target may have only a primary-club field or string-form team links | Admin Center -> Club Maintenance -> select club -> search target player -> Remove -> type exact name. Also test People & roles -> Remove from club for an account holder. Try another club as a non-admin. | Target disappears from the selected roster and no longer blocks club deletion when no other link remains. The member record, scorecard history and other-club memberships remain; a surviving club link still appears in that club roster. Club admins can only clean their own club; superadmin can clean any; the final club admin cannot be removed until another is assigned. Wrong confirmation is rejected. |

| F72 | Bulk remove Test players from one club | Club admin of selected club, multiple Test-prefixed roster entries, at least one ordinary player and match history | Admin Center -> Club Maintenance -> select club -> Select all Test players -> review and deselect one -> Remove selected; type exact club name. Repeat with wrong club confirmation and with a different club as non-admin. | Only selected entries linked to that club are removed. Player records, scorecard history, fixtures and other-club memberships remain. Ordinary players are not selected. Wrong confirmation and unauthorized club access are rejected; an attempt that would remove all club admins is rejected. Verify at laptop and 390px widths. |
| F73 | Live fixture and roster cleanup | Live database with stale Test Opponent member records and a 2026 Coca Cola XI season | Restart the app, open Admin Center at laptop and 390px widths, and check the member count and Coca Cola XI 2026 match summary. | No `Test Opponent*` records remain in the live member roster. Coca Cola XI 2026 shows 4 played, 2 won, 1 lost and 1 no-result. The app health endpoint remains healthy. |
| F74 | Name Matches drops removed Test players | Admin member roster after Test Opponent records and stale test-match lineups are removed | Hard refresh Admin Center, open Name Matches, call `/api/admin/name-matches?_=<timestamp>`, and search for Test Opponent names. | The Name Matches response contains no removed Test Opponent names, the response is marked no-store, and the stale test-match lineup/notifications are absent. |
| F75 | Test Player and Test Opponent roster cleanup | A club containing 11 "Test Player" and 11 "Test Opponent" records | Remove both sets through Club Maintenance or reconcile the live roster; hard refresh Admin Center and search "test". | No Test-prefixed member remains on the club roster. Player records and match history remain available globally unless they are deliberately deleted; the roster count and cards update immediately after restart. |
| F76 | Test fixture names never reappear | Live database and one fixture/lineup containing Test Player or Test Opponent names | Restart app, reload store, run played-team registration, open Name Matches and Club Maintenance. | Member table contains zero `Test Player*`/`Test Opponent*` names; normalization and registration reject those prefixes; Name Matches and Club Maintenance contain no matching member cards. |
| F77 | Remote-IP visitor and live score hit counts | Public pages and a live match, accessed from one known IP and repeated polling | Open Admin -> Unique Visitors, compare the period totals, then open and poll `/api/public/match/{id}` from the same IP and a second IP. | Visitor analytics count distinct remote IP addresses in hourly/daily/monthly/yearly buckets. The live badge shows active watching and cumulative checks; repeated polling from one IP does not inflate checks within 30 minutes, and a second IP adds one check. |
| F78 | Editable RBAC - Permissions | Superadmin signed in; player, captain and club admin role rows exist | Open Admin Center -> `RBAC - Permissions` at laptop and 390px widths, verify responsibilities are in the left column, role headers are aligned across the top, and checkboxes align in one row per responsibility. Change one responsibility for Captain and Player, save, then sign in with those roles. | Superadmin rights stay checked and locked. Club admin, Captain and Player permissions update in the matrix and affect their existing authorized actions immediately. During save the button says "Saving...", success or error feedback remains visible after refresh, the layout does not jumble or collapse, and unauthorized users cannot open or update the RBAC - Permissions matrix. |
| F79 | Public player profile summary | Public player record with clubs and match history | Open `/players/1000` at laptop and 390px widths. | The page shows one player identity heading, the merged Player Information summary, and compact Career Milestones for the oldest and latest match. Debut and last-match cards are equal width and aligned on laptop, then stack on phone. Milestones show date and match title without repeating the club name. Repeated header facts are absent, signed-in authorized users retain Edit player, and the page remains readable with no horizontal page overflow. Public visitors and non-authorized signed-in users do not see Edit player; the logged-in player opens `/profile`, while club admins/superadmins open `/profile?club_id=...&member_id=...`. |

| F70 | Restrictive live player search | Signed-out visitor; players with scorecard records; test an empty query and a name with known matches | On `/live`, leave the search blank, type one character, type the start of a player name, use arrow keys and Enter, then select a suggestion. Also open `/records` directly and try empty, team-name, and player-name queries against `/api/public/records`. | Empty/one-character suggestions and records return no data. A player query returns up to eight matching names only in the Live suggestions; selecting one opens that player. Records search filters by player/full name only, its filters come only from matching player records, and a team/club query does not return the database. Verify on 390px and laptop widths.

## Non-Functional Testcases

| ID | Area | Preconditions | Steps | Expected |
|---|---|---|---|---|
| N01 | Performance | Signed in as `player1` | Fetch `/api/dashboard` for the current club | Response completes within the local latency budget. |
| N02 | Availability | App running locally | Fetch `/api/health` | Health endpoint responds quickly and returns `ok`. |
| N03 | Stability | Fresh browser session | Reload `/signin`, `/clubs`, and `/season-setup` | Pages render without script crashes or stale fallback player selection. |
| N04 | Leader widget latency | Any browser session | Fetch `/api/public/signin-stats` | Public leader stats are returned quickly and contain batting, bowling, and club lists. |
| N05 | Season setup responsiveness | Signed in as `captain1` | Fetch `/api/season-setup/data?club_id=club-testclub` | Season year list is populated and the response stays fast. |
| N06 | Assistant status chip | Any browser session | Open `/dashboard` and inspect the Assistant header | The status chip beside Assistant shows a colored dot and text for solid green `Online`, blinking green `Thinking`, blinking red `Connecting`, and solid red `Offline`. |
| N07 | LLM safety filter | Any browser session | Ask the chat a profanity-heavy question | The response is moderated and stays cricket-focused and respectful. |
| N08 | Live scoring console | Signed in with an active match selected | Open the scoring panel and inspect the live scoreboard area | The scoring panel shows a scoreboard-style header, live ball chips, and cleaner batting and bowling tables instead of a plain form-only layout. |
| N09 | Quick scoring shortcuts | Signed in with an active match selected | Click a quick action like `4` or `Wicket`, then use `Save & next ball` | The scorer pre-fills the delivery, saves it, and advances the ball number for the next entry. |
| N10 | Mobile parity docs | Any developer session | Open `README.md`, `ios/README.md`, and `android/README.md` | The three app surfaces are documented as a parity set, with shared feature expectations called out explicitly. |

## Automation

Run the local QA suite with:

```bash
python3 -m unittest -v tests.test_local_qa
```

Seed the live local app with the shared `TestClub` scenario:

```bash
python3 scripts/seed_testclub_main.py
```

The seeded QA data lives in the normal local runtime on `http://127.0.0.1:8090`
and writes to the standard `app/data` database and cache files.
It includes a completed two-innings scorebook fixture plus a separate uploaded-image
scorecard fixture so the main app can show innings 1, innings 2, archives, and standings
without any extra QA port or extra database.

The match center also covers text and voice scoring:

- text scoring notes saved from the form
- browser mic transcription saved as voice scoring notes
- commentary entries persisted with each match alongside the scorebook

The test suite still uses isolated copies of the SQLite database and cache files
so it does not mutate the real local runtime data.
## Typography refinement

- F65: Confirm body copy uses regular weight, page title headers are 18px, all section h2 titles are 16px, h3 subheadings are 15px, and key labels/scores use medium weight without heavy bold rendering. Check Home, Clubs, Rankings and live score at 390px and laptop width; confirm score digits remain clear and stable.
