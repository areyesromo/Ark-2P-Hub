// Darts for two, on a real dartboard. Take turns, three darts a turn: put your aim where you want
// it (tap the board on your phone, or the d-pad), and throw. Your hand sways around the aim, so
// throw as it passes through the middle; dither and it sways more. Scoring is real darts: the
// number you hit, the thin outer ring doubles it, the inner ring trebles it, the bull is 50 and
// the ring round it 25.
//   301 / 501: count down from it to exactly 0, finishing on a double (or the bull). Go below 0,
//   to 1, or to 0 without a double, and it's bust: the turn doesn't count.
//   Round the Clock: hit 1, then 2, … up to 20, then the bull. Any part of the number counts.
// First to finish wins the leg; first to the legs wins the match.

import { settingOf } from './options.js';

export const TIMING = { countdownMs: 2500, dartMs: 12000, landMs: 900, turnMs: 2200 };
export const MODES = ['301', '501', 'clock'];
export const LEGS = [1, 2, 3];
/** The numbers round the board, clockwise from the top. */
export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
/** Ring edges, as a share of the board's radius (the outside of the double ring is 1). */
export const RINGS = { bull: 0.037, outer: 0.094, trebleIn: 0.582, trebleOut: 0.629, doubleIn: 0.953 };
export const AIM_MAX = 1.25;

/** How far the hand sways `ms` into a dart: steady at first, then more and more. */
export function swayAmount(ms) {
  if (ms < 4000) return 0.09;
  return Math.min(0.3, 0.09 + ((ms - 4000) / 6000) * 0.21);
}

/** The sway (dx, dy) at time `t` for a dart begun at `t0`, by a hand whose pattern is `seed`. */
export function swayAt(t, t0, seed) {
  const a = swayAmount(t - t0);
  return [a * Math.sin(t / 170 + seed * 1.7), a * 0.8 * Math.sin(t / 240 + seed * 2.3)];
}

/** What a dart at (x, y) scores (y down, the 20 at the top). */
export function scoreAt(x, y) {
  const d = Math.hypot(x, y);
  if (d <= RINGS.bull) return { n: 25, mult: 2, score: 50, label: 'Bull' };
  if (d <= RINGS.outer) return { n: 25, mult: 1, score: 25, label: '25' };
  if (d > 1) return { n: 0, mult: 0, score: 0, label: 'Miss' };
  let ang = (Math.atan2(x, -y) * 180) / Math.PI; // (0 at the top, clockwise)
  if (ang < 0) ang += 360;
  const n = ORDER[Math.floor(((ang + 9) % 360) / 18)];
  const mult = d >= RINGS.doubleIn ? 2 : d >= RINGS.trebleIn && d <= RINGS.trebleOut ? 3 : 1;
  return { n, mult, score: n * mult, label: (mult === 3 ? 'T' : mult === 2 ? 'D' : '') + n };
}

/** The middle of a bed: n (25 for the bull), mult 1 (the fat single), 2 or 3. */
export function bedAt(n, mult) {
  if (n === 25) return { x: 0, y: mult === 2 ? 0 : -(RINGS.bull + RINGS.outer) / 2 };
  const r = mult === 3 ? (RINGS.trebleIn + RINGS.trebleOut) / 2 : mult === 2 ? (RINGS.doubleIn + 1) / 2 : (RINGS.outer + RINGS.trebleIn) / 2 + 0.03;
  const ang = (ORDER.indexOf(n) * 18 * Math.PI) / 180;
  return { x: r * Math.sin(ang), y: -r * Math.cos(ang) };
}

const r3 = (n) => Math.round(n * 1000) / 1000;

export class Darts {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const mode = String(settingOf(ctx, 'mode', '301'));
    this.mode = MODES.includes(mode) ? mode : '301';
    const legs = settingOf(ctx, 'legs', 1);
    this.legsToWin = LEGS.includes(legs) ? legs : 1;
    this.timer = null;
  }

  start() {
    this.legsWon = [0, 0];
    this.leg = 0;
    this.winner = null;
    this.legStarter = Math.floor(this.rng() * 2);
    this.seeds = [r3(this.rng() * 10), r3(this.rng() * 10)];
    this.startLeg();
  }

  startLeg() {
    this.leg++;
    // 301/501: what's left; Round the Clock: the number you need next (21 is the bull).
    this.left = this.mode === 'clock' ? [1, 1] : [Number(this.mode), Number(this.mode)];
    this.turn = this.legStarter;
    this.legStarter = 1 - this.legStarter;
    this.darts = [];
    this.last = [[], []]; // (each player's last turn, to show)
    this.legWinner = null;
    this.runPhase('countdown', TIMING.countdownMs, 'newTurn');
  }

  runPhase(phase, ms, then) {
    this.clearTimer();
    this.phase = phase;
    this.after = then;
    this.due = this.ctx.now() + ms;
    this.ctx.update();
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    this.due += downMs;
    if (this.t0) this.t0 += downMs;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, Math.max(0, this.due - this.ctx.now()));
  }

  newTurn() {
    this.darts = [];
    this.bust = false;
    this.turnStartLeft = this.left[this.turn];
    this.aim = { x: 0, y: 0 };
    this.nextDart();
  }

  nextDart() {
    this.t0 = this.ctx.now();
    this.runPhase('aim', TIMING.dartMs, 'throwDart');
  }

  /** Throw now: where the hand is, around the aim. (Time's up throws it for you.) */
  throwDart() {
    const t = this.ctx.now();
    const [dx, dy] = swayAt(t, this.t0, this.seeds[this.turn]);
    const x = r3(this.aim.x + dx);
    const y = r3(this.aim.y + dy);
    const hit = { x, y, ...scoreAt(x, y) };
    this.darts.push(hit);
    const p = this.turn;
    let done = false;
    if (this.mode === 'clock') {
      const need = this.left[p] === 21 ? 25 : this.left[p];
      if (hit.n === need) {
        hit.good = true;
        this.left[p]++;
        if (this.left[p] > 21) done = 'won';
      }
    } else {
      const rest = this.left[p] - hit.score;
      if (rest < 0 || rest === 1 || (rest === 0 && hit.mult !== 2)) {
        this.bust = true;
        this.left[p] = this.turnStartLeft;
        done = 'bust';
      } else {
        this.left[p] = rest;
        hit.good = hit.score > 0;
        if (rest === 0) done = 'won';
      }
    }
    if (done === 'won') this.legWinner = p;
    if (done || this.darts.length >= 3) return this.runPhase('land', TIMING.landMs, 'endTurn');
    this.runPhase('land', TIMING.landMs, 'nextDart');
  }

  endTurn() {
    this.last[this.turn] = this.darts;
    if (this.legWinner !== null) {
      this.legsWon[this.legWinner]++;
      if (this.legsWon[this.legWinner] >= this.legsToWin) return this.runPhase('legOver', TIMING.turnMs + 1000, 'finish');
      return this.runPhase('legOver', TIMING.turnMs + 1000, 'startLeg');
    }
    this.runPhase('turnOver', TIMING.turnMs, 'passTurn');
  }

  passTurn() {
    this.turn = 1 - this.turn;
    this.newTurn();
  }

  finish() {
    this.clearTimer();
    this.winner = this.legWinner;
    this.phase = 'over';
    this.after = null;
    this.ctx.update();
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'aim' || slot !== this.turn) return;
    if (input.type === 'aim') {
      const { x, y } = input;
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return;
      this.aim = { x: r3(Math.max(-AIM_MAX, Math.min(AIM_MAX, x))), y: r3(Math.max(-AIM_MAX, Math.min(AIM_MAX, y))) };
      return this.ctx.update();
    }
    if (input.type === 'throw') this.throwDart();
  }

  view() {
    return {
      phase: this.phase,
      mode: this.mode,
      legsToWin: this.legsToWin,
      legsWon: this.legsWon,
      leg: this.leg,
      left: this.left,
      turn: this.turn,
      darts: this.darts,
      last: this.last,
      bust: this.bust || false,
      legWinner: this.legWinner,
      aim: this.aim || { x: 0, y: 0 },
      // The hand's sway is worked out from these, on the TV and the phone as here.
      t0: this.t0 || 0,
      seeds: this.seeds,
      now: this.ctx.now(),
      leftMs: this.phase === 'over' ? 0 : Math.max(0, this.due - this.ctx.now()),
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
  id: 'darts',
  music: 'casual',
  name: 'Darts',
  tagline: 'Aim, watch the sway, throw. 301, 501 (finish on a double) or Round the Clock.',
  create: (ctx) => new Darts(ctx),
};
