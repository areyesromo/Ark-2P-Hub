// Slots Duel: one machine, ten pulls each, taking turns (play chips only, never money).
//   - Pull: the three reels spin and stop. Then hold any reels you like and spin the rest once more,
//     or collect what's showing.
//   - Pays: three of a kind (💎 200, 7 100, ⭐ 50, 🔔 30, 🍋 20, 🍒 15), two cherries 5, one cherry 2.
//   - Three gift boxes 🎁 start the bonus round: three boxes, pick one (25, 50 or 150).
//   - Most chips after the pulls wins (a tie: the bigger single win, then the second player).
// The reels are real strips: 22 stops each, in a fixed order, so what's likely is what's on them.

import { settingOf } from './options.js';

export const SYMBOLS = ['D', '7', 'S', 'B', 'L', 'C', 'G']; // diamond, seven, star, bell, lemon, cherry, gift
export const THREE = { D: 200, 7: 100, S: 50, B: 30, L: 20, C: 15 };
export const CHERRIES = [0, 2, 5]; // one or two cherries (three is THREE.C)
export const BONUS = [25, 50, 150];
export const PULLS = 10;
export const TIMING = { turnMs: 15000, spinMs: 1400, paidMs: 1800 };
// Each reel's strip (the same symbols, in its own order).
export const REELS = [
  'CLBGSCL7BLCDSBLCGBL7SC',
  'LCSB7LCGBDLSCBL7CGSLBC',
  'BLC7SLGBCLDBSCL7BGCLSC',
].map((s) => s.split(''));

/** What a line of three pays (gift boxes aside). */
export function pays(line) {
  const [a, b, c] = line;
  if (a === b && b === c && THREE[a]) return THREE[a];
  return CHERRIES[Math.min(2, line.filter((x) => x === 'C').length)];
}
export const isBonus = (line) => line.every((x) => x === 'G');

export class Slots {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.pulls = settingOf(ctx, 'pulls', PULLS) === 5 ? 5 : PULLS;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.chips = [0, 0];
    this.best = [0, 0];
    this.left = [this.pulls, this.pulls];
    this.turn = 0;
    this.stops = [0, 7, 14];
    this.line = this.stops.map((p, r) => REELS[r][p]);
    this.held = [false, false, false];
    this.respun = false;
    this.boxes = null;
    this.picked = null;
    this.win = null;
    this.winner = null;
    this.n = 0;
    this.lastWin = null;
    this.ready();
  }

  ready() {
    this.phase = 'pull';
    this.held = [false, false, false];
    this.respun = false;
    this.win = null;
    this.boxes = null;
    this.picked = null;
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  turnTimeUp() {
    if (this.phase === 'pull') return this.spin([false, false, false]);
    if (this.phase === 'hold') return this.collect();
    if (this.phase === 'bonus') return this.pick(Math.floor(this.rng() * 3));
  }

  spin(held) {
    this.stops = this.stops.map((p, r) => (held[r] ? p : Math.floor(this.rng() * REELS[r].length)));
    this.line = this.stops.map((p, r) => REELS[r][p]);
    this.held = held.slice();
    this.n++;
    this.phase = 'spinning';
    this.deadline = null;
    this.arm(TIMING.spinMs, this.respun ? 'collect' : 'landed');
  }

  landed() {
    this.phase = 'hold';
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  collect() {
    if (isBonus(this.line)) {
      // The bonus round: three boxes, shuffled.
      const b = BONUS.slice();
      for (let i = b.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [b[i], b[j]] = [b[j], b[i]];
      }
      this.boxes = b;
      this.phase = 'bonus';
      this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
      return this.arm(TIMING.turnMs, 'turnTimeUp');
    }
    this.payOut(pays(this.line));
  }

  pick(i) {
    this.picked = i;
    this.payOut(this.boxes[i]);
  }

  payOut(amount) {
    const s = this.turn;
    this.chips[s] += amount;
    this.best[s] = Math.max(this.best[s], amount);
    this.left[s]--;
    this.win = amount;
    this.lastWin = { by: s, amount, bonus: this.boxes !== null, n: ++this.n };
    this.phase = 'paid';
    this.deadline = null;
    this.arm(TIMING.paidMs, 'nextTurn');
  }

  nextTurn() {
    if (this.left[0] === 0 && this.left[1] === 0) return this.finish();
    this.turn = this.left[1 - this.turn] > 0 ? 1 - this.turn : this.turn;
    this.ready();
  }

  finish() {
    this.clearTimer();
    const [a, b] = this.chips;
    this.winner = a !== b ? (a > b ? 0 : 1) : this.best[0] !== this.best[1] ? (this.best[0] > this.best[1] ? 0 : 1) : 1;
    this.phase = 'over';
    this.ctx.update();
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
    if (!this.clock && /TimeUp$/.test(this.after)) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (slot !== this.turn) return;
    if (this.phase === 'pull' && input.type === 'pull') return this.spin([false, false, false]);
    if (this.phase === 'hold' && input.type === 'collect') return this.collect();
    if (this.phase === 'hold' && input.type === 'respin') {
      const h = input.held;
      if (!Array.isArray(h) || h.length !== 3 || !h.every((x) => typeof x === 'boolean') || h.every(Boolean)) return;
      this.respun = true;
      return this.spin(h);
    }
    if (this.phase === 'bonus' && input.type === 'box' && Number.isInteger(input.i) && input.i >= 0 && input.i < 3) return this.pick(input.i);
  }

  view() {
    return {
      phase: this.phase,
      turn: this.turn,
      line: this.line,
      stops: this.stops,
      held: this.held,
      respun: this.respun,
      pays: pays(this.line),
      bonus: isBonus(this.line),
      // The boxes stay shut until one's picked.
      boxes: this.boxes ? (this.picked === null ? [null, null, null] : this.boxes) : null,
      picked: this.picked,
      win: this.win,
      lastWin: this.lastWin,
      chips: this.chips,
      left: this.left,
      pulls: this.pulls,
      n: this.n,
      timeLeftMs: this.deadline ? Math.max(0, this.deadline - this.ctx.now()) : 0,
      timed: this.clock,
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
  id: 'slots',
  category: 'board',
  handheld: true,
  music: 'thinking',
  name: 'Slots Duel',
  tagline: 'One machine, ten pulls each. Hold the reels you like and spin the rest. Most chips wins.',
  create: (ctx) => new Slots(ctx),
};
