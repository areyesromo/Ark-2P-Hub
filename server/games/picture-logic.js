// Picture Logic: a nonogram race. You both get the same puzzle (a random picture that can be solved
// a line at a time) and solve it on your own phones at once. The numbers by each row and column are
// the runs of filled squares in that line, in order. Fill a square that isn't in the picture and it
// isn't filled: it's crossed out for you and you wait 5 seconds. First to fill the whole picture
// takes it; one puzzle, or first to two. Where you've filled is the answer, so the TV and your rival
// only see how many. With the clock on, a puzzle stops after 15 minutes: more squares filled takes it.

import { settingOf } from './options.js';
import { makePuzzle, runsOf } from '../solo/games/nonogram.js';

export const TIMING = { lockMs: 5000, capMs: 15 * 60 * 1000, betweenMs: 6000 };
export const SIZES = [10, 15];
const EMPTY = 0;
const FILLED = 1;
const CROSSED = 2;
const MARKS = { fill: FILLED, cross: CROSSED, clear: EMPTY };

export class PictureLogic {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const n = settingOf(ctx, 'size', 10);
    this.n = SIZES.includes(n) ? n : 10;
    this.need = [1, 2].includes(settingOf(ctx, 'games', 1)) ? settingOf(ctx, 'games', 1) : 1;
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
    const { picture, rows, cols } = makePuzzle(this.n, this.rng);
    this.picture = picture;
    this.rows = rows;
    this.cols = cols;
    this.total = picture.filter(Boolean).length;
    this.cells = [Array(this.n * this.n).fill(EMPTY), Array(this.n * this.n).fill(EMPTY)];
    this.mistakes = [0, 0];
    this.lockedUntil = [0, 0];
    this.result = null;
    this.startedAt = this.ctx.now();
    this.phase = 'play';
    this.deadline = this.clock ? this.ctx.now() + TIMING.capMs : null;
    this.arm(TIMING.capMs, 'raceTimeUp');
  }

  filled(s) {
    return this.cells[s].filter((c) => c === FILLED).length;
  }

  raceTimeUp() {
    const [a, b] = [this.filled(0), this.filled(1)];
    this.endPuzzle(a === b ? null : a > b ? 0 : 1, 'time');
  }

  endPuzzle(w, how) {
    if (w !== null) this.wins[w]++;
    this.result = { winner: w, how, ms: this.ctx.now() - this.startedAt, picture: this.picture.map((on) => (on ? 1 : 0)) };
    this.deadline = null;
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
    if (this.deadline) this.deadline += downMs;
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
    if (this.phase !== 'play' || input.type !== 'mark') return;
    const i = input.cell;
    const cells = this.cells[slot];
    if (!Number.isInteger(i) || i < 0 || i >= cells.length) return;
    if (!Object.prototype.hasOwnProperty.call(MARKS, input.mark)) return;
    const to = MARKS[input.mark];
    if (cells[i] === to) return;
    if (to === FILLED) {
      if (this.ctx.now() < this.lockedUntil[slot]) return;
      if (!this.picture[i]) {
        // Not in the picture: crossed out for you, and a 5-second wait.
        this.mistakes[slot]++;
        this.lockedUntil[slot] = this.ctx.now() + TIMING.lockMs;
        cells[i] = CROSSED;
        return this.ctx.update();
      }
    }
    cells[i] = to;
    if (to === FILLED && this.filled(slot) === this.total) return this.endPuzzle(slot, 'solved');
    this.ctx.update();
  }

  /** The lines whose filled squares match their clue (dimmed on your phone, like ticking them off). */
  linesDone(s) {
    const n = this.n;
    const cells = this.cells[s];
    const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    const rows = [];
    const cols = [];
    for (let i = 0; i < n; i++) {
      rows.push(same(runsOf(cells.slice(i * n, i * n + n).map((c) => c === FILLED)), this.rows[i]));
      cols.push(same(runsOf(Array.from({ length: n }, (_, r) => cells[r * n + i] === FILLED)), this.cols[i]));
    }
    return { rows, cols };
  }

  view() {
    const now = this.ctx.now();
    return {
      phase: this.phase,
      n: this.n,
      rows: this.rows,
      cols: this.cols,
      total: this.total,
      filled: [this.filled(0), this.filled(1)],
      mistakes: this.mistakes,
      lockLeftMs: this.lockedUntil.map((t) => Math.max(0, t - now)),
      elapsedMs: this.result ? this.result.ms : now - this.startedAt,
      timeLeftMs: this.deadline ? Math.max(0, this.deadline - now) : 0,
      timed: this.clock,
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
    const done = this.linesDone(slot);
    return Object.assign(this.view(), { you: slot, cells: this.cells[slot], rowsDone: done.rows, colsDone: done.cols });
  }
}

export default {
  id: 'picture-logic',
  phoneOnly: true, // (where you've filled is the answer: the TV shows only how many)
  music: 'thinking',
  name: 'Picture Logic',
  tagline: 'The same picture puzzle on both phones: the numbers say how many squares are filled in each line. First to fill the picture wins.',
  create: (ctx) => new PictureLogic(ctx),
};
