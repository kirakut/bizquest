# Logos in Logo Guess

Each starter puzzle in `packages/game-engine/src/content/logo-puzzles.ts` has a drawing in
`logo-art.ts`, made by a script. At least 25 per launch country are checked by
`npm run validate-content`.

## Where the drawings come from

- [Simple Icons](https://simpleicons.org), CC0 1.0.
- [Arcticons](https://arcticons.com), CC BY-SA 4.0. These are the outline drawings: rows whose art
  starts with `a:`. The colours are ours and the shapes were merged into one path. The licence asks
  for this credit and for changed drawings to stay under the same licence, so the app shows the
  credit under Profile.

## Rights

The drawings' licences don't cover the trademarks. Every logo belongs to its company, and BizQuest
isn't connected with any of them. Showing a logo so that people can name the company is common in
quiz games, and the game shows a trademark notice under each logo. The notice makes the purpose clear,
but it isn't permission, so an owner can still object. It also
tells owners how to ask for removal: `LOGO_CONTACT` in `apps/mobile/src/components/LogoBoard.tsx`. Get legal advice before the public launch. To take one
down at once, open it in the admin page under **Puzzles** and retire it.

## Add a logo

1. Find the brand in one of the two collections. Skip logos that are just the name written out.
2. Add a row to `logo-puzzles.ts`.
3. Run:

   ```
   npm install --no-save simple-icons@16 @iconify-json/arcticons@1
   npm --workspace packages/game-engine run generate-logos
   npm run validate-content && npm run export-seed
   ```
