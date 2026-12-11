// Sudoku Race. You both get the same puzzle (made fresh, one answer) and solve it on your own phones
// at the same time: every row, column and 3×3 box needs 1 to 9 once each. The TV shows how far each
// of you has got (which squares are filled, never the numbers). A wrong number isn't placed, and
// locks you out for 5 seconds. First to fill the grid takes the puzzle; one puzzle, or first to two.
// With the clock on, a puzzle stops after 15 minutes and the more squares filled takes it (level:
// nobody does).

import { settingOf } from './options.js';
import { makePuzzle, LEVELS } from '../solo/games/sudoku.js';

export const TIMING = { lockMs: 5000, capMs: 15 * 60 * 1000, betweenMs: 6000 };

export class SudokuRace {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const level = settingOf(ctx, 'level', 'easy');
    this.level = LEVELS[level] ? level : 'easy';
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
    const { puzzle, solution } = makePuzzle(this.level, this.rng);
    this.given = puzzle.map((n) => n > 0);
    this.solution = solution;
    this.grids = [puzzle.slice(), puzzle.slice()];
    this.notes = [Array(81).fill(0), Array(81).fill(0)];
    this.mistakes = [0, 0];
    this.lockedUntil = [0, 0];
    this.result = null;
    this.startedAt = this.ctx.now();
    this.phase = 'play';
    this.deadline = this.clock ? this.ctx.now() + TIMING.capMs : null;
    this.arm(TIMING.capMs, 'raceTimeUp');
  }

  filled(s) {
    return this.grids[s].filter(Boolean).length;
  }

  raceTimeUp() {
    const [a, b] = [this.filled(0), this.filled(1)];
    this.endPuzzle(a === b ? null : a > b ? 0 : 1, 'time');
  }

  endPuzzle(w, how) {
    if (w !== null) this.wins[w]++;
    this.result = { winner: w, how, ms: this.ctx.now() - this.startedAt, solution: this.solution };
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
    if (this.phase !== 'play') return;
    const i = input.cell;
    const n = input.n;
    if (!Number.isInteger(i) || i < 0 || i >= 81 || this.given[i]) return;
    const grid = this.grids[slot];
    if (input.type === 'note' && Number.isInteger(n) && n >= 1 && n <= 9) {
      if (grid[i]) return;
      this.notes[slot][i] ^= 1 << n;
      return this.ctx.update();
    }
    if (input.type !== 'set' || !Number.isInteger(n) || n < 0 || n > 9) return;
    if (n === 0) {
      if (!grid[i]) return;
      grid[i] = 0;
      return this.ctx.update();
    }
    if (this.ctx.now() < this.lockedUntil[slot] || grid[i] === n) return;
    if (n !== this.solution[i]) {
      // A wrong number: not placed, and a 5-second wait.
      this.mistakes[slot]++;
      this.lockedUntil[slot] = this.ctx.now() + TIMING.lockMs;
      return this.ctx.update();
    }
    grid[i] = n;
    this.notes[slot][i] = 0;
    if (grid.every((v, k) => v === this.solution[k])) return this.endPuzzle(slot, 'solved');
    this.ctx.update();
  }

  view() {
    const now = this.ctx.now();
    return {
      phase: this.phase,
      level: LEVELS[this.level].name,
      given: this.given,
      // Where each of you has filled in (not the numbers): the progress the TV shows.
      done: this.grids.map((g) => g.map((v, i) => (v && !this.given[i] ? 1 : 0))),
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
    const v = this.view();
    // The givens' numbers are the same for both, so the TV may show them.
    v.grid = this.grids[0].map((n, i) => (this.given[i] ? n : 0));
    return Object.assign(v, { players: this.ctx.players });
  }

  playerView(slot) {
    return Object.assign(this.view(), { you: slot, grid: this.grids[slot], notes: this.notes[slot] });
  }
}

export default {
  id: 'sudoku-race',
  phoneOnly: true, // (your numbers are yours: the TV shows only where you've filled in)
  music: 'thinking',
  name: 'Sudoku Race',
  tagline: 'The same Sudoku on both phones, solved at once. A wrong number costs 5 seconds. First to fill the grid wins.',
  create: (ctx) => new SudokuRace(ctx),
};
