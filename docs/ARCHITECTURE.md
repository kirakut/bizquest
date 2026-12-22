# BizQuest architecture and growth path

## Design rules that keep it scalable

1. **Game rules live in one package, with no UI and no network code.**
   `packages/game-engine` holds the four games, scoring, puzzle choice, matches and
   username rules. The app, the admin page and the content feed all import it.
   Scoring is repeated once, in SQL (`score_round`), so the database can
   referee; `apps/mobile/test/cloud.test.ts` checks both give the same points.

2. **Every game is a plugin.** A game implements `GamePlugin`
   (`start`, `applyMove`, `useHint`, `score`, `log`, `validatePuzzle`) and registers
   itself. Scoring, results, leaderboards, matches and the database only know
   the plugin id (such as `bizword`). A new game needs a plugin, a board, and its
   checks and scoring in SQL (`puzzle_problem`, `score_round`). The database stores game-specific puzzle fields in a
   `payload` JSON column for the same reason.

3. **Screens talk to a `Backend` interface, never to a database.**
   `DeviceBackend` (phone storage) and `SupabaseBackend` (cloud) both implement
   it. Which one runs is decided by environment variables in one file
   (`src/services/index.ts`). Moving from prototype to cloud is a config change.
   If Supabase is outgrown, a third implementation (your own API) replaces it the
   same way.

4. **The database enforces the important rules itself**, so a modified app
   can't cheat or leak data: row level security (players see only their own
   profile and phone number), one daily result per day, region stamped from the
   profile, points worked out by the server, username blocklist, and premium status that only the
   server can set. `supabase/tests/schema_test.sql` checks all of these.

5. **Environments are explicit.** `EXPO_PUBLIC_APP_ENV` (local, test, uat,
   prod) plus EAS build profiles; one Supabase project per environment.

## Phases

| Phase | What changes | Cost |
| --- | --- | --- |
| 0. Prototype (this) | Everything on the phone, Expo Go | Free |
| 1. Cloud accounts | `supabase start` locally, then Supabase free tier for test. Same app with `.env` set. | Free |
| 2. Store beta | EAS builds (test/UAT APKs), Play Console internal testing, Supabase Pro for prod | ~US$25/month + one-off US$25 Play fee |
| 3. Online multiplayer | Built: duels by code, refereed by database functions; phones check for updates every 3 seconds. Next: matching with strangers, Supabase Realtime | Included in Supabase plan up to large scale |
| 4. Scale | Answers served by an Edge Function after each guess (anti-cheat), leaderboard materialised views or Redis | Grows with users |

## Known prototype limits (deliberate)

- Puzzles and answers ship inside the app. Fine for a prototype; phase 4 moves
  answer checking to the server.
- Any 5 to 8 letter combination is accepted as a guess. A business-word
  dictionary check can be added in the BizWord plugin.
- The admin page is a static React page rather than Next.js: the database enforces
  who is an admin, so it needs no server of its own.
- Device accounts are per phone and are not a security boundary. Passwords are
  still salted and hashed.
- The username blocklist is short. Production should add a maintained list and
  a moderation service; the database table `blocked_words` is where it goes.
- Sample leaderboard players are clearly labelled "sample" and disappear with
  the cloud backend.
