/* Stars & Crescents: makes numbered puzzles off the page, so big Expert and Ultra grids
   don't freeze the game. Uses the same engine (and seeds) as the page, so a numbered
   puzzle comes out the same either way.
   © 2026 abozer. All rights reserved. No permission is given to copy, modify or redistribute this code. */
importScripts("engine.js");
onmessage = e => {
  const { job, size, level, num } = e.data;
  let p = null;
  try { if (SIZES.includes(size) && LEVELS[level] && Number.isInteger(num) && num >= 1) p = puzzleFor(size, level, num); } catch {}
  postMessage({ job, p });
};
