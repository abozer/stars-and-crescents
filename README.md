# Stars & Crescents

An endless logic puzzle. Fill the grid with stars and crescents:

- Each row and column holds half stars and half crescents.
- No more than two of the same symbol next to each other.
- `=` joins cells that match; `×` joins cells that are opposite.

**Play:** https://abozer.github.io/stars-and-crescents/

## Features

- Grid sizes 6×6, 8×8 and 10×10, each with seven levels (Beginner, Easy, Medium, Hard, Very Hard, Expert, Ultra).
- Next puzzle or a random puzzle at any size and level.
- Unlimited puzzles, each with exactly one solution and solvable by logic alone.
- Numbered puzzles: "8×8 Hard #17" is the same puzzle for everyone, so friends can play the same ones.
- Share links that carry the puzzle itself.
- A list of every puzzle you've played, with progress and times.
- Daily puzzles: three new ones every day (6×6, 8×8, 10×10), harder through the week, with a day streak.
- Short hints (place a piece) and long hints (explain the next step and the rules behind it).
- Undo and redo, pause, and an option to hide mistakes until you ask to check your work.
- Optional sign-in with an emailed code (no password), so your puzzles, times and streak follow you to other devices.
- Light and dark themes; works on phones; respects reduced-motion settings.

## Running it

It has no dependencies or build step: host the folder anywhere that serves static files (opening `index.html`
straight from disk works too, without the background worker).

- `index.html`: the page and its styles.
- `engine.js`: the puzzle engine (rules, solver, generator, puzzle codes). It has no page code, so the worker can load it too.
- `game.js`: everything on the page (board, hints, saves, sharing, daily puzzles, accounts).
- `worker.js`: makes big Expert and Ultra puzzles in the background, and the next one ahead of time.
Progress is saved in the browser (localStorage). Playing never needs an account.

## Accounts (optional)

Sign-in and sync use [Supabase](https://supabase.com): email one-time codes for sign-in, and one table,
`puzzle_records`, with one row per puzzle per player. Row-level security lets each player read and write
only their own rows, so the publishable key in `game.js` is safe to be public.

Setup for a new Supabase project:

1. Put the project URL and publishable key in `SB_URL` and `SB_KEY` in `game.js`, and the project URL in the `connect-src` of the content policy in `index.html`.
2. Create the table and its security rules: run [`supabase/schema.sql`](supabase/schema.sql) in the project's SQL editor.
3. Authentication → Emails: connect an SMTP sender, and put `{{ .Token }}` in the "Magic link or OTP" and "Confirm sign up" templates so players get a 6-digit code.
4. Authentication → URL Configuration: set the Site URL to where the game is hosted.

Sign-in doesn't work inside sandboxed viewers that block outside connections (such as a claude.ai artifact); there the game points players to the website.

## Copyright

© 2026 abozer. All rights reserved. This project is not open source: see [LICENSE](LICENSE).
No part of it may be copied, modified or redistributed without written permission.
