/**
 * The computer for Slide Puzzle Race (see `bot` in index.js). It plans a way to solve its board
 * (a weighted A* search: good, not perfect) and slides one tile at a time at a person's pace. The
 * easier levels plan more loosely, so they take more slides, and slide more slowly:
 *   easy:   about a slide every 1.4 seconds, on a loose plan;
 *   normal: about one every 0.8 seconds;
 *   hard:   about one every 0.45 seconds, on a tight plan.
 */
const LEVELS = { easy: [1400, 6], normal: [800, 3], hard: [450, 1.6] };
const plans = new Map(); // a board (and level) → the cell to tap next

/** Manhattan distance of every tile from home, plus 2 for each pair blocking each other in a line. */
function cost(t, n) {
  let h = 0;
  for (let i = 0; i < t.length; i++) {
    const v = t[i];
    if (!v) continue;
    const home = v - 1;
    h += Math.abs((i % n) - (home % n)) + Math.abs(Math.floor(i / n) - Math.floor(home / n));
  }
  for (let r = 0; r < n; r++) {
    for (let a = 0; a < n; a++) {
      const va = t[r * n + a];
      if (!va || Math.floor((va - 1) / n) !== r) continue;
      for (let b = a + 1; b < n; b++) {
        const vb = t[r * n + b];
        if (vb && Math.floor((vb - 1) / n) === r && vb < va) h += 2;
      }
    }
  }
  for (let c = 0; c < n; c++) {
    for (let a = 0; a < n; a++) {
      const va = t[a * n + c];
      if (!va || (va - 1) % n !== c) continue;
      for (let b = a + 1; b < n; b++) {
        const vb = t[b * n + c];
        if (vb && (vb - 1) % n === c && vb < va) h += 2;
      }
    }
  }
  return h;
}

/** A small binary heap on f. */
class Heap {
  constructor() { this.a = []; }
  push(x) {
    const a = this.a;
    a.push(x);
    for (let i = a.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

/** The cells to tap, in order, to solve the board (each tap slides one tile into the gap). */
export function solve(tiles, n, weight) {
  for (let w = weight; ; w *= 1.6) {
    const path = search(tiles, n, w, 300000);
    if (path) return path;
  }
}

function search(tiles, n, w, limit) {
  const start = tiles.join(',');
  const seen = new Map([[start, null]]);
  const heap = new Heap();
  heap.push({ t: tiles.slice(), g: 0, f: w * cost(tiles, n), key: start });
  for (let k = 0; heap.size && k < limit; k++) {
    const { t, g, key } = heap.pop();
    if (cost(t, n) === 0) {
      const path = [];
      for (let at = key; seen.get(at); at = seen.get(at).from) path.push(seen.get(at).cell);
      return path.reverse();
    }
    const gap = t.indexOf(0);
    const gx = gap % n;
    const gy = Math.floor(gap / n);
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const x = gx + dx;
      const y = gy + dy;
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const cell = y * n + x;
      const u = t.slice();
      [u[gap], u[cell]] = [u[cell], u[gap]];
      const uk = u.join(',');
      if (seen.has(uk)) continue;
      seen.set(uk, { from: key, cell });
      heap.push({ t: u, g: g + 1, f: g + 1 + w * cost(u, n), key: uk });
    }
  }
  return null;
}

export function slideRaceBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || !LEVELS[level]) return null;
  const [pace, weight] = LEVELS[level];
  const tiles = view.boards[view.you];
  const n = view.n;
  const key = level + ':' + tiles.join(',');
  if (!plans.has(key)) {
    if (plans.size > 5000) plans.clear();
    // Plan the whole way and remember each board along it (one search a puzzle).
    const path = solve(tiles, n, weight);
    const t = tiles.slice();
    for (const cell of path) {
      plans.set(level + ':' + t.join(','), cell);
      const g = t.indexOf(0);
      [t[g], t[cell]] = [t[cell], t[g]];
    }
  }
  const cell = plans.get(key);
  if (cell === undefined) return null;
  return { type: 'tap', cell, botDelayMs: pace * (0.6 + rng() * 0.8), botFor: view.puzzleNo + ':' + view.moves[view.you] };
}
