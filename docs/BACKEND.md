# Backend and content

Supabase holds everything that has to be shared between phones: accounts,
puzzles, scores, online duels, the review queue and the daily calendar. It is a
Postgres database with sign-in built in. It can run in two places with the same
code:

- **On your PC**, inside Docker. Free, private, good for trying changes.
- **In Supabase's cloud**, in a region you pick (Sydney is `ap-southeast-2`).
  The free plan is enough for testing. Free projects pause after about a week
  with too little activity; open the Supabase dashboard to wake one up.

With neither set up, the app still works on its own and keeps everything on the phone.

## How a puzzle reaches players

```
Every Monday morning (Sydney)            You                      Players
GitHub Actions: content-feed.yml         Admin page
  for India, Australia, US, UK, global
  the AI editor scans business news, --> Review tab: read its ----> live straight away
  drafts puzzles, writes a report        report, check the fact,  in practice and duels
  automatic checks drop bad ones         edit, approve
  fills empty days, 4 weeks ahead -----> Daily puzzles tab: -----> one daily per region
                                         swap any day
```

- About half the drafts come from the last two weeks of business news. News decides the
  word; the fact shown to players has to be one that stays true. Each news draft carries
  a note for you on the story behind it.
- After each run the editor's report (stories read, used and skipped, what to double-check)
  is at the top of the Review tab. GitHub also posts counts on an issue called "Weekly
  content report" and emails you. Answers are left out there because the repository is public.
- Automatic checks drop a draft if the word isn't 5 to 8 letters, a hint gives it
  away, the answer was ever used or rejected, or its source wasn't in the search results.
- Each region of interest (country, continent, business region, world) has its own
  calendar. A puzzle isn't repeated there until every other one has been used.
- If the weekly job ever misses, the database picks that day's puzzle when the first
  player opens it.
- GitHub switches off scheduled jobs in a public repository after 60 days without
  any commits. Turn it back on from the Actions tab.

## Run it on your PC

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it. Then, in the top folder:

```powershell
npm install
npm run db:start          # first time downloads a few GB; prints the URL and keys
```

**App.** Copy `apps/mobile/.env.example` to `apps/mobile/.env`. Set
`EXPO_PUBLIC_SUPABASE_URL` to `http://YOUR-PC-IP:54321` (run `ipconfig` and use the
Wi-Fi IPv4 address; the phone can't reach `127.0.0.1`) and
`EXPO_PUBLIC_SUPABASE_ANON_KEY` to the printed **Publishable** key. Then
`npm run mobile` and open it in Expo Go.

**Admin page.** Copy `apps/admin/.env.example` to `apps/admin/.env`, paste the same
publishable key, run `npm run admin` and open http://localhost:5173.

**Drafts to try it with.** 19 hand-written drafts, no AI needed:

```powershell
$env:SUPABASE_URL="http://127.0.0.1:54321"; $env:SUPABASE_SECRET_KEY="the printed Secret key"
npm run feed -- --file samples/starter.json
```

`npm run db:stop` stops it and keeps the data. `npm run db:reset` wipes it and starts fresh.

## Who can do what

- **The schedule and the editor's instructions**: anyone with write access to this repository.
  The schedule is `.github/workflows/content-feed.yml`; the instructions it follows are the
  `prompt` function in `packages/content-feed/src/draft.ts` (TypeScript).
- **Approving puzzles**: only admins in the database, below.

## Make yourself an admin

Create an account in the app first. Then open the SQL editor (locally:
http://127.0.0.1:54323, in the cloud: your project's dashboard) and run:

```sql
insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';
```

## Move to the cloud

1. Create a free project at https://supabase.com. Pick the Sydney region and save the
   database password somewhere safe.
2. In **Authentication > Sign In / Providers > Email**, turn off **Confirm email** while
   testing. Supabase's built-in email sender only allows a few messages an hour.
   Before launch, connect an email service and turn it back on.
3. In this GitHub repository, open **Settings > Secrets and variables > Actions**:

   | Where | Name | Value (from the Supabase dashboard) |
   | --- | --- | --- |
   | Variables (or Secrets) | `SUPABASE_URL` | Project URL |
   | Variables (or Secrets) | `SUPABASE_PUBLISHABLE_KEY` | Settings > API Keys > Publishable key |
   | Secrets | `SUPABASE_SECRET_KEY` | Settings > API Keys > Secret key |
   | Secrets | `SUPABASE_DB_URL` | Connect > Session pooler, with your password filled in. If the password has symbols, percent-encode them (`@` becomes `%40`) |
   | Secrets | `ANTHROPIC_API_KEY` | From https://platform.claude.com. Leave out to run without AI drafts |

   Paste secrets only there, never into a chat or a file.
4. **Actions > Update the cloud database > Run workflow** creates the tables and loads
   the starter puzzles. After that it runs by itself when a database change is merged.
5. **Actions > Android APK > Run workflow** builds an app that uses the cloud.
   Accounts made in the earlier phone-only app don't carry over.
6. **Actions > Weekly content feed > Run workflow** tries the feed without waiting for Monday.

For UAT and production, repeat with a separate Supabase project.

## What the AI drafts cost

The job makes one Claude request per region each week (5 in all), each with up to 15
web searches, billed to your Anthropic account. Set a monthly limit there. To use a
cheaper model, add a repository variable `FEED_MODEL`, for example `claude-sonnet-5-6`.

## Rules the database enforces

The app is never trusted with these, so a modified app can't break them:

- Players send their guesses and the database works out the points.
- One daily result a day, only for that day's puzzle. Future dailies can't be read.
- In a duel, time is measured by the server, and other players' points stay hidden until
  you finish. Leaving forfeits; anyone not done after 30 minutes is counted out.
- Players see only their own profile, phone number and results. Leaderboards show
  username, country and points.
- Drafts, the calendar and the admin list are invisible to players.

Known limits: live puzzles, answers included, are downloaded to the phone, so a
technical player could look them up. Practice rounds can be replayed for points, and
the speed bonus outside duels trusts the phone's clock.

## Tests

```powershell
npm test              # game rules and feed checks, no database
npm run test:cloud    # app against local Supabase; set the two keys first (see the file header)
```
