# Phone apps (Android + iPhone) - build and publish for the Diwali launch

Plan: the website, the iPhone app and the Android app launch together on Sun 8 Nov 2026.
**Oct 28 2026: the apps are one Expo / React Native project in `mobile/`** (one codebase for both; the iPhone app
is built in Expo's cloud, so no Mac is needed). It replaces the separate Swift (`ios/`) and Kotlin (`android/`)
apps, which are kept only for reference and can be deleted.
The app shows the CricketCanClubs website inside a native app, so web, iPhone and Android always have the same
features. Native extras: bottom tabs (Home, Live, Score, Scorecards, Upload), camera for scorecard photos,
pull down to refresh (iPhone), back button, a "No internet" screen with Try again, WhatsApp / phone / email links
open their own apps, app icon and splash screen. Fully native screens come after launch, in the same Expo project.
The shared sign-in page requires the player's mobile/email plus either the account password or the player name linked to
that same account. Mobile/email alone is rejected, and a name cannot be paired with an unrelated contact to claim a
player profile. This is a webview change; no native app build is needed.
Google account linking is done in the phone's regular web browser, not the app's WebView: the system browser has
a separate authenticated session. Sign in to the existing CricketCanClubs account there, then open Profile ->
Sign-in methods -> Link Google account.
For Google-based club registration, open `/register-club` in the phone's regular browser as well so the Google
authorization callback returns to the same browser session. Password-based registration remains available in the app.
The signed-in Clubs page shows a clean "No season statistics yet" message instead of empty year rows when the
player has no recorded seasons; this webview page works the same on phones and laptops.
Rankings has a season picker, defaults to the current year, and refreshes player and club standings for the selected year; the phone app uses the same web page.
Finished-match Highlights now play in a lightweight 3D-style scene with nine fielders, the bowler, wicketkeeper and batters; registered lineups and photos are used when available. Three stumps and bails are visible at both ends, which alternate for the bowler, wicketkeeper and batters each over. The striker stands to one side of the active batting-end stumps and the non-striker waits at the other end on the opposite side. The bowler runs up and releases the ball past the stumps toward the striker; before ball narration, Highlights announces which team bats and bowls in the first innings, then announces the new pair once when the second innings begins. After a bowled dismissal the batter moves clear while the stumps tumble and bails fly. Fours roll to the rope, sixes fly over it, and batters run between wickets for singles, doubles and triples. Caught, LBW, run-out and stumping use different ball paths; the named fielder is shown when scorebook data identifies one. Bowled narration says "Wicket! [batter] is bowled by [bowler]." Spoken catch narration names the recorded catcher, including caught-and-bowled; if the scorebook has no name, it says so instead of guessing. The **Field positions** toggle shows the shared, illustrative right-handed layout and flips off/leg labels when ends change. Actual player field positions are not saved. The ball stays plain during delivery, then reveals the compact red score/event label after batter contact; it is not fixed on the right. Reduced-motion settings show the final marker without movement. Highlights reuse the Live celebration visuals for replayed boundaries, wickets and milestones, then present the match result and Player of the Match. Narration uses a shared voice manager with saved per-commentator English voices, Canadian/American/British accent preferences, a bounded wait for delayed voice discovery, explicit voice assignment and English-only fallback. Azure Speech cloud audio is preferred when configured; otherwise the selected local English voice is used. Commentary settings show browser/OS, discovered voice inventory, selection and fallback reasons, and offer a fixed English cricket sentence test for each commentator. iOS may expose different voices and render accents differently; the actual iPhone result still needs physical-device verification. Commentary says the batter, bowler, runs off the bat and cumulative score as "runs for wickets"; viewers can toggle narration, and Stop cancels replay and speech. The aggregate voice category is shared with the public match response without exposing individual player genders. This is served by the existing app webview and does not require a native app build.
On the Live tab, viewers can tap **Field positions** to show the same nine labeled positions and off/leg sides on the 2D ground. The layout is an illustrative right-handed setup, not a record of actual fielder locations. Broken-wicket dismissals tumble the stumps and send the bails flying. Viewers can also tap **Enable live commentary** to hear only new deliveries as they arrive. It announces the batting and bowling teams for the current innings when enabled and the new pair once the second innings starts. It uses recorded scoring data and browser speech, polls every 3 seconds while enabled (10 seconds otherwise), and does not replay earlier balls. Bowled commentary says "Wicket! [batter] is bowled by [bowler]." Catch narration names the recorded fielder, including caught-and-bowled; missing names are disclosed rather than inferred. Speech is stopped when disabled or when the page is hidden; the shared narration manager chooses an explicitly assigned English voice using saved selection and accent preference, and never selects the system default merely because it is marked default. It waits for delayed voice discovery and reports when no English voice is available. Azure Speech cloud audio is used when configured; browser speech is the fallback. Actual iPhone accent quality must be checked on iPhone Safari and Chrome on iOS.
The public Live page also shows short broadcast-style celebrations for new confirmed deliveries: fours, sixes, wickets, batter/team/partnership milestones and hat-tricks; the winning result and selected Player of the Match are shown when they are newly confirmed. A boundary and milestone on one ball are combined. In Live and Highlights, the matching graphic and applause wait until that delivery's animation reaches its recorded result; applause never starts during the bowler's run-up. Refreshing doesn't replay earlier events, and a corrected or removed delivery cancels its stale celebration. Spectators can independently mute and set the volume for locally generated stadium effects and reduce celebration motion; system reduced-motion preferences are respected. Scoring remains unchanged, and the phone apps receive the same page in their webview without a native build.

Website address: `mobile/src/config.ts` -> `BASE_URL` = `https://cricketcanclubs-web.azurewebsites.net`.
The website must be live there before the apps can be tested or submitted.

## Dates
| When | What | Who |
|---|---|---|
| Oct 27-29 | Website live on Azure | Amit |
| Oct 28 | Android: upload to Play Console closed testing, add 12+ testers | Amit |
| Oct 28-31 | Test both apps on real phones | Dhruvika + Amit |
| By Nov 1 | iPhone: build in Expo cloud and submit for App Store review | Amit's Apple login + Dhruvika |
| Nov 8 | Launch | all |

Google Play: a personal developer account created after Nov 13 2023 must run a closed test with at least 12
testers for 14 days before the app can be public. If that applies, on Nov 8 Android users join through the
closed-test link; the store listing goes public when the 14 days are done. Business (organisation) accounts
don't have this rule.

## Website pages the stores ask for
- Privacy policy (done Oct 27): `https://cricketcanclubs-web.azurewebsites.net/privacy` - paste this link in both
  stores. Set `SUPPORT_EMAIL` in Azure's Environment variables so the page shows a contact email.
- Delete my account (done Oct 27): Profile page -> "Delete my account" (type DELETE). Apple asks where it is:
  "Sign in > Profile > Delete my account".
- Still to do: a demo member account for Apple's reviewers (a normal player account in a test club, not an admin).

## Build and publish (Windows is enough)
Try it, cloud builds and store submission: see `mobile/README.md`. In short:
1. Test on a phone: `cd mobile`, `npm install`, `npx expo start`, scan the QR code with Expo Go.
2. Free account at expo.dev, then in `mobile`: `npx eas-cli@latest login` and `npx eas-cli@latest init`.
3. Android: `npm run build:android-test` (.apk to share with testers) and `npm run build:android` (.aab for Play).
   Play Console (play.google.com/console): Create app "CricketCanClubs" > Testing > Closed testing > upload the .aab,
   add testers' Gmail addresses, share the opt-in link. Store listing: icon `store_assets/play_icon_512.png`,
   feature graphic `store_assets/play_feature_1024x500.png`, 2+ phone screenshots, descriptions, privacy policy link,
   Data safety form (collects name, email, phone for accounts; photos the user uploads).
4. iPhone: `npm run build:ios` (sign in with the Apple Developer account; Expo makes the certificates), then
   `npm run submit:ios`. In App Store Connect: screenshots (6.9" iPhone), description, keywords, support URL,
   privacy policy URL, App Privacy answers, age rating, **demo account** under App Review Information.
   Review notes: "CricketCanClubs is the app for our cricket clubs: live scores, scoring matches, scorecards and
   rankings. Members photograph paper scorecards with the camera (Upload tab) and the app reads them. Demo account below."
5. Each update: raise `version`, `ios.buildNumber` and `android.versionCode` in `mobile/app.json`.

## Icon
`store_assets/` and the app use a placeholder icon (white stumps and a red ball on green). Replace it with the club
logo when Amit has one: `mobile/assets/icon.png` (1024x1024, no transparency) and the `android-icon-*.png` files.

## After launch
- The iOS and Android web views show the live public match badge with active viewers and cumulative score-check hits. Those counts refresh with the existing 10-second live-match polling and require no separate phone-native code.
- Push notifications (live score updates, scorecard published): `expo-notifications` + Expo's push service, plus
  sending from the website.
- Native screens, starting with live scoring (works offline at the ground).
