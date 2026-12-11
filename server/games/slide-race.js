// Slide Puzzle Race. You both get the same scrambled sliding puzzle (the shuffle is made of real
// slides, so it can always be solved) and race to put the tiles back in order, 1, 2, 3… with the
// gap at the bottom right. Tap a tile in line with the gap (or use the D-pad) to slide it. The TV
// shows both boards. First to finish takes the puzzle; first to so many puzzles wins. With the
// clock on, a puzzle stops after 5 minutes and more tiles in their place takes it.

import { settingOf } from './options.js';

export const TIMING = { capMs: 5 * 60 * 1000, betweenMs: 5000 };
export const SIZES = [3, 4];
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const BACK = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** A shuffled board: n×n tiles, 0 the gap, made by random slides from solved. */
export function scramble(n, rng) {
  const tiles = Array.from({ length: n * n }, (_, i) => (i + 1) % (n * n));
  let last = null;
  const solved = () => tiles.every((t, i) => t === (i + 1) % tiles.length);
  for (let k = 0; k < n * n * 40 || solved(); k++) {
    const g = tiles.indexOf(0);
    const options = Object.keys(DIRS).filter((d) => d !== last && next(n, g, d) !== -1);
    const d = options[Math.floor(rng() * options.length)];
    const j = next(n, g, d);
    [tiles[g], tiles[j]] = [tiles[j], tiles[g]];
    last = BACK[d];
  }
  return tiles;
}

/** The cell next to cell g in a direction, or -1 off the edge. */
export function next(n, g, dir) {
  const x = (g % n) + DIRS[dir][0];
  const y = Math.floor(g / n) + DIRS[dir][1];
  return x < 0 || y < 0 || x >= n || y >= n ? -1 : y * n + x;
}

/** Slide the tile at cell i (and those between it and the gap) towards the gap. True if it moved. */
export function slide(tiles, n, i) {
  const g = tiles.indexOf(0);
  const [gx, gy, x, y] = [g % n, Math.floor(g / n), i % n, Math.floor(i / n)];
  if (i === g || (gx !== x && gy !== y)) return false;
  const step = gx === x ? (y > gy ? n : -n) : x > gx ? 1 : -1;
  for (let c = g; c !== i; c += step) [tiles[c], tiles[c + step]] = [tiles[c + step], tiles[c]];
  return true;
}

export const inPlace = (tiles) => tiles.filter((t, i) => t !== 0 && t === i + 1).length;
export const isSolved = (tiles) => tiles.every((t, i) => t === (i + 1) % tiles.length);

export class SlideRace {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const n = settingOf(ctx, 'size', 4);
    this.n = SIZES.includes(n) ? n : 4;
    const wins = settingOf(ctx, 'wins', 2);
    this.need = [1, 2, 3].includes(wins) ? wins : 2;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.wins = [0, 0];
    this.puzzleNo = 0;
    this.winner = null;
    this.newPuzzle();
  }

  newPuzzle() {
    this.puzzleNo++;
    const tiles = scramble(this.n, this.rng);
    this.boards = [tiles.slice(), tiles.slice()];
    this.moves = [0, 0];
    this.result = null;
    this.startedAt = this.ctx.now();
    this.phase = 'play';
    this.arm(TIMING.capMs, 'raceTimeUp');
  }

  raceTimeUp() {
    const [a, b] = this.boards.map(inPlace);
    this.endPuzzle(a === b ? null : a > b ? 0 : 1, 'time');
  }

  endPuzzle(w, how) {
    if (w !== null) this.wins[w]++;
    this.result = { winner: w, how, ms: this.ctx.now() - this.startedAt, moves: this.moves.slice() };
    if (w !== null && this.wins[w] >= this.need) {
      this.winner = w;
      this.phase = 'over';
      this.clearTimer();
      return this.ctx.update();
    }
    this.phase = 'between';
    this.arm(TIMING.betweenMs, 'newPuzzle');
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.ctx.update();
    if (!this.clock && /TimeUp$/.test(then)) return;
    this.due = this.ctx.now() + ms;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    this.startedAt += downMs;
    if (!this.clock && /TimeUp$/.test(this.after)) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'play') return;
    const tiles = this.boards[slot];
    let moved = false;
    if (input.type === 'tap' && Number.isInteger(input.cell) && input.cell >= 0 && input.cell < tiles.length) moved = slide(tiles, this.n, input.cell);
    // A direction moves the tile that can go that way into the gap (it's on the gap's far side).
    else if (input.type === 'move' && Object.prototype.hasOwnProperty.call(DIRS, input.dir)) {
      const from = next(this.n, tiles.indexOf(0), BACK[input.dir]);
      if (from !== -1) moved = slide(tiles, this.n, from);
    }
    if (!moved) return;
    this.moves[slot]++;
    if (isSolved(tiles)) return this.endPuzzle(slot, 'solved');
    this.ctx.update();
  }

  view() {
    const now = this.ctx.now();
    return {
      phase: this.phase,
      n: this.n,
      boards: this.boards,
      moves: this.moves,
      inPlace: this.boards.map(inPlace),
      elapsedMs: this.result ? this.result.ms : now - this.startedAt,
      timed: this.clock,
      timeLeftMs: this.phase === 'play' && this.timer && this.due ? Math.max(0, this.due - now) : 0,
      wins: this.wins,
      need: this.need,
      puzzleNo: this.puzzleNo,
      result: this.result,
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    return Object.assign(this.view(), { you: slot });
  }
}

export default {
  id: 'slide-race',
  music: 'thinking',
  name: 'Slide Puzzle Race',
  tagline: 'The same scrambled sliding puzzle for both of you. First to put the tiles back in order wins.',
  create: (ctx) => new SlideRace(ctx),
};
