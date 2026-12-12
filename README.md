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
- Short hints (place a piece) and long hints (explain the next step and the rules behind it).
- Light and dark themes; works on phones.
- Optional online play: sign in with your email and an 8-digit code (no password), pick a nickname,
  keep your puzzles on every device, and compare times on each puzzle's leaderboard. Off until set up: see [ONLINE-SETUP.md](ONLINE-SETUP.md).

## Running it

It's a single file with no dependencies: open `index.html` in a browser, or host it anywhere that serves static files.
Progress is saved in the browser (localStorage).
