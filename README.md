# BizQuest (prototype)

A mobile game for learning business while you play. The first game, **BizWord**,
is a daily 5 to 8 letter business word puzzle with hints and a "Did you know?"
fact after every round. Players pick a region (India, Australia, US, UK), earn
points, keep a streak, climb a leaderboard and can duel friends on one phone.

This is the strawman: it runs entirely on your phone with no server and no
cost. The code is laid out so the same app grows into the full product
(cloud accounts, online multiplayer, more game types, test/UAT/prod) without
a rewrite. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## What's in the prototype

| Area | Works now | Comes later |
| --- | --- | --- |
| Accounts | Sign up / sign in / sign out with email, password, mobile number, username, region. Offensive usernames blocked. Saved on the phone. | Supabase Auth in the cloud, SMS check of the mobile number |
| Choose your game | Pick the game type, a category (Companies, Markets & money, Business ideas, Business basics), a sector, the number of letters (5 to 8) and the difficulty (Simple, Medium, Hard) | More categories as content grows |
| Region of interest | Puzzles from a country, a continent, a business region (Asia-Pacific, Americas, EMEA) or the whole world; shown on Home, the setup screen, Duel and Profile | More countries: one line each in `geography/scope.ts` |
| BizWord | Daily puzzle for your region of interest (changes at your midnight), practice rounds, 11 to 14 hints per puzzle (3 points each), fact card, scoring. 69 puzzles. | More puzzles from an admin tool |
| Points | Points, streak, played/won | Weekly and monthly boards |
| Leaderboard | Your country, continent, business region or the whole world (sample players marked "sample") | Live, cloud based |
| Multiplayer | Duel on one phone, 2 to 4 players, compete or team up, cancel any time | Online matches with friends and strangers |
| Game types | Catalogue shows Grid Swap, Logo Guess, Business Quiz as "Soon" | Each is a plugin in the game engine |
| Premium | Placeholder card in Profile | Payments |
| Environments | `EXPO_PUBLIC_APP_ENV` = local / test / uat / prod, EAS build profiles | Separate Supabase projects per environment |

## Folder layout

```
apps/mobile/            React Native + Expo app (TypeScript, Expo Router)
  src/app/              Screens (one file per screen)
  src/components/       BizWord board and shared UI
  src/services/         Backend interface + "on this phone" and Supabase versions
packages/game-engine/   All game rules, scoring, puzzles, matches, profile checks.
                        No UI code, so the server can reuse it. 28 unit tests.
supabase/               Database schema, security rules, seed puzzles, schema tests
.github/workflows/      CI: tests, content check, type check, schema check, Android build
docs/                   Architecture and growth path
```

## Run it on your Samsung phone (Windows 11)

You need about 15 minutes the first time.

1. **Install Node.js 22 LTS** from https://nodejs.org (accept the defaults).
2. **Install Expo Go** on your phone from the Google Play Store.
3. **Unzip** `bizquest.zip` somewhere simple, for example `C:\dev\bizquest`.
4. Open **PowerShell** in that folder (in File Explorer, click the address bar,
   type `powershell`, press Enter) and run:
   ```powershell
   npm install
   npm run mobile
   ```
   If Windows Firewall asks about Node.js, click **Allow** (Private networks).
5. A QR code appears. Make sure your phone and PC are on the **same Wi-Fi**,
   open **Expo Go**, tap **Scan QR code**, and scan it. The app opens.
6. Edit any file and save. The app on your phone reloads by itself.

If the phone can't connect (office or guest Wi-Fi often blocks it), stop with
`Ctrl+C` and run `npm run mobile:tunnel` instead (say yes if it offers to install ngrok), then scan the new code.

Your account and scores stay on the phone. To start over, go to Android
Settings > Apps > Expo Go > Storage and tap Clear data.

## Useful commands (from the top folder)

```powershell
npm test                  # game engine unit tests
npm run validate-content  # check every puzzle (length, hints don't give away answers, facts present)
npm run typecheck         # TypeScript checks for engine and app
npm run export-seed       # rebuild supabase/seed.sql from the puzzle bank
```

## Adding puzzles

Edit `packages/game-engine/src/content/bizword-puzzles.ts`, then run
`npm run validate-content`. Each puzzle needs an answer of 5 to 8 letters,
one or more written hints (vague first; letter hints are added automatically),
a fact, a category, a sector, a difficulty and regions (`GLOBAL` shows everywhere).

## Switching to the cloud (phase 1)

Nothing in the screens changes. Install Docker Desktop, then:

```powershell
npx supabase start                 # local Supabase in Docker, applies supabase/migrations and seed.sql
```

Copy `apps/mobile/.env.example` to `apps/mobile/.env` and fill in the API URL
(use your PC's Wi-Fi IP address, not `localhost`, so the phone can reach it) and
the anon key that `supabase start` prints. Restart `npm run mobile`. The app now
uses real Supabase accounts and the shared leaderboard.

For test, UAT and prod, create one Supabase project each and put its URL and
anon key in the matching EAS environment (never in git). `eas.json` already has
`test`, `uat` and `production` build profiles.

## Install as a normal app (APK, no Expo Go)

Every change pushed to GitHub builds an installable APK automatically.

1. On your phone, open this link in Chrome (you need to be signed in to GitHub
   if the repository is private):
   https://github.com/kirakut/bizquest/releases/download/apk-latest/bizquest.apk
   It is also on the repository's **Releases** page as "Latest test APK".
2. When the download finishes, tap it (or open **My Files > Downloads**).
3. If Android says it can't install apps from this
   source, tap **Settings**, turn on **Allow from this source**, then go back and
   tap **Install**. Google Play Protect may warn about an unknown developer; tap
   **More details > Install anyway**. That warning goes away once the app comes
   from the Play Store.

This build keeps everything on the phone, like the Expo Go version. It is
signed with a test key, so before the Play Store we switch to EAS builds with a
real signing key (see `apps/mobile/eas.json`).
