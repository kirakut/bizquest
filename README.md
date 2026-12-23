# BizQuest (prototype)

A mobile game for learning business while you play, with a "Did you know?" fact
after every round. There are four games: **BizWord** (guess the business word),
**Business Quiz**, **Logo Guess** and **Grid Swap**. Players pick a region (India, Australia, US, UK), earn
points, keep a streak, climb a leaderboard and can duel friends on one phone.

It runs entirely on your phone with no server and no cost, or against a
Supabase backend with shared accounts, leaderboards and online duels. See
[docs/BACKEND.md](docs/BACKEND.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## What's in the prototype

| Area | Works now | Comes later |
| --- | --- | --- |
| Guest play | 5 free games without an account (five quiz questions count as one). Then the app asks for sign-up, and guest points move to the new account. | |
| Accounts | Sign up / sign in / sign out with email, password, mobile number, username, region. Offensive usernames blocked. Saved on the phone, or in Supabase. | SMS check of the mobile number |
| Choose your game | Pick the game type, a category (Companies, Markets & money, Business ideas, Business basics), a sector, the number of letters (5 to 8) and the difficulty (Simple, Medium, Hard) | More categories as content grows |
| Region of interest | Puzzles from a country, a continent, a business region (Asia-Pacific, Americas, EMEA) or the whole world; shown on Home, the setup screen, Duel and Profile | More countries: one line each in `geography/scope.ts` |
| BizWord | Daily puzzle for your region of interest (changes at your midnight), practice rounds, 11 to 14 hints per puzzle (3 points each), fact card, scoring. 69 puzzles. Admin page and weekly drafts per region with Supabase. | More puzzles every week |
| Business Quiz | One question, four options, one try, 50:50 hint. 49 questions. | |
| Logo Guess | Name the company from its logo, with three clues. 178 companies: at least 25 from each launch country plus world brands, and a choice to play only brands from your country, continent or business region. See [docs/LOGOS.md](docs/LOGOS.md) for sources and trademark notes. | Legal advice on logos before launch |
| Grid Swap | Swap letters to fix six crossing words in 15 moves. 43 grids. | More grids: `npm --workspace packages/game-engine run generate-grids` |
| Points | Points, streak, played/won | Weekly and monthly boards |
| Leaderboard | Your country, continent, business region or the whole world (sample players marked "sample"). Live with Supabase. | Weekly and monthly boards |
| Multiplayer | Duel on one phone, 2 to 4 players, compete or team up, cancel any time. With Supabase, duel friends on their own phones with a 6-character code. | Matches with strangers |
| Premium | Placeholder card in Profile | Payments |
| Environments | `EXPO_PUBLIC_APP_ENV` = local / test / uat / prod, EAS build profiles | Separate Supabase projects per environment |

## Folder layout

```
apps/mobile/            React Native + Expo app (TypeScript, Expo Router)
  src/app/              Screens (one file per screen)
  src/components/       One board per game and shared UI
  src/services/         Backend interface + "on this phone" and Supabase versions
apps/admin/             Admin page: review drafts, edit puzzles and facts, daily calendar (React)
packages/content-feed/  Weekly job that drafts puzzles per region
packages/game-engine/   All game rules, scoring, puzzles, matches, profile checks.
                        No UI code, so the server can reuse it. 35 unit tests.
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

With Supabase, use the admin page (`npm run admin`). For the phone-only version,
edit the files in `packages/game-engine/src/content`, then run
`npm run validate-content` and `npm run export-seed`. A BizWord puzzle needs an answer of 5 to 8 letters,
three written hints (where you meet it, a sentence with a gap, a plain description; each at least five words, and letter hints are added automatically),
a fact, a category, a sector, a difficulty and regions (`GLOBAL` shows everywhere).

## Accounts, scores and online duels in the cloud

The app switches from "everything on this phone" to a shared backend when it is given
a Supabase address. [docs/BACKEND.md](docs/BACKEND.md) covers running it on your PC,
moving to the cloud, the admin page and the weekly content feed.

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

This build keeps everything on the phone until the Supabase variables in
[docs/BACKEND.md](docs/BACKEND.md) are set. It is
signed with a test key, so before the Play Store we switch to EAS builds with a
real signing key (see `apps/mobile/eas.json`).

### Test without typing passwords

Local and test builds show **Test build shortcuts** on the sign-in screen: one tap
makes a new player, and earlier ones on that phone are a tap away after you sign
out. When the free guest games run out, a button gives you more. UAT and production
builds never show these (`testTools` in `apps/mobile/src/config/env.ts`).

These are real accounts in the test database, named `tester_` and six digits. To
clear them out, run this in the Supabase SQL editor:

```sql
delete from auth.users where email like 'tester\_%@example.com';
```
