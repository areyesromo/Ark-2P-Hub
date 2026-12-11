/**
 * The computer for Sudoku Race (see `bot` in index.js). It works the puzzle out from its own grid,
 * then fills a square at a time, the most certain one first, at a person's pace:
 *   easy:   about one square every 16 seconds, and a wrong number now and then;
 *   normal: about one every 10 seconds, the odd slip;
 *   hard:   about one every 6 seconds, hardly ever wrong.
 */
import { solve, PEERS } from '../solo/games/sudoku.js';

const LEVELS = { easy: [16000, 0.12], normal: [10000, 0.05], hard: [6000, 0.02] };

export function sudokuRaceBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || !view.grid || !LEVELS[level]) return null;
  const [pace, slip] = LEVELS[level];
  const grid = view.grid.slice();
  const answer = grid.slice();
  if (solve(answer, 1, null, true) !== 1) return null;
  // The empty square with the fewest numbers that could go there.
  let best = -1;
  let bestCount = 10;
  for (let i = 0; i < 81; i++) {
    if (grid[i]) continue;
    let used = 0;
    for (const j of PEERS[i]) used |= 1 << grid[j];
    let count = 0;
    for (let n = 1; n <= 9; n++) if (!(used & (1 << n))) count++;
    if (count < bestCount) { best = i; bestCount = count; }
  }
  if (best < 0) return null;
  let n = answer[best];
  if (rng() < slip) n = (n % 9) + 1; // a slip of the finger (or the mind)
  const wait = view.lockLeftMs[view.you] + pace * (0.6 + rng() * 0.8);
  return { type: 'set', cell: best, n, botDelayMs: wait, botFor: view.filled[view.you] + ':' + view.mistakes[view.you] };
}
