/**
 * The computer for Picture Logic (see `bot` in index.js). It works from its own grid like a person,
 * a line at a time: what the clue says for sure about that line, given the squares it has filled
 * and crossed. It fills one square at a time (it keeps its crosses in its head):
 *   easy:   about one square every 7 seconds, and a wrong square now and then;
 *   normal: about one every 4 seconds, the odd slip;
 *   hard:   about one every 2 seconds, hardly ever wrong.
 */
import { solveLine } from '../solo/games/nonogram.js';

const LEVELS = { easy: [7000, 0.06], normal: [4000, 0.025], hard: [2000, 0.01] };

/** The squares a line at a time proves filled, from the first line that proves any. */
export function nextFills(view) {
  const n = view.n;
  const grid = view.cells.map((c) => (c === 1 ? 1 : c === 2 ? 0 : -1));
  for (let pass = 0; pass < 4 * n; pass++) {
    let changed = false;
    for (let line = 0; line < 2 * n; line++) {
      const isRow = line < n;
      const at = (c) => (isRow ? line * n + c : c * n + (line - n));
      const known = Array.from({ length: n }, (_, c) => grid[at(c)]);
      if (!known.includes(-1)) continue;
      const out = solveLine(known, isRow ? view.rows[line] : view.cols[line - n]);
      if (!out) return [];
      const fills = [];
      out.forEach((v, c) => {
        if (v === known[c]) return;
        grid[at(c)] = v;
        changed = true;
        if (v === 1 && view.cells[at(c)] !== 1) fills.push(at(c));
      });
      if (fills.length) return fills;
    }
    if (!changed) break;
  }
  return [];
}

export function pictureLogicBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || !view.cells || !LEVELS[level]) return null;
  const [pace, slip] = LEVELS[level];
  const fills = nextFills(view);
  if (!fills.length) return null;
  let cell = fills[Math.floor(rng() * fills.length)];
  if (rng() < slip) {
    // A slip: a square next to the right one, if it's still blank.
    const near = [cell - 1, cell + 1, cell - view.n, cell + view.n].filter((j) => j >= 0 && j < view.cells.length && view.cells[j] === 0 && !fills.includes(j));
    if (near.length) cell = near[Math.floor(rng() * near.length)];
  }
  const wait = view.lockLeftMs[view.you] + pace * (0.6 + rng() * 0.8);
  return { type: 'mark', cell, mark: 'fill', botDelayMs: wait, botFor: view.filled[view.you] + ':' + view.mistakes[view.you] };
}
