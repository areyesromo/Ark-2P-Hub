// Ramp Roll (the arcade ramp-and-rings game) for two: a lane each, side by side, both rolling at once. Swipe up on your phone (the
// swipe's angle aims, its speed is how hard): the ball rolls up the lane, hops the bump and lands
// on the target board. The rings round the middle are worth 10 to 50 (the 50 cup in the middle,
// the smallest), and the two little pockets in the top corners 100. Too soft and it rolls back for
// nothing; too hard and it hits the back net and drops into the 10. Nine balls each (or six or
// twelve): the higher total wins, a tie is a draw.
//
// Where a ball lands is worked out the moment it's rolled (landing), give or take a little bounce;
// the points count once it gets there (ROLL_MS later), so the TV can show it rolling first.
import { settingOf } from './options.js';

export const BALLS = [9, 6, 12];
export const TIMING = { countdownMs: 3000, rollMs: 1800, shotMs: 15000, endMs: 1500 };
/** The target board, in its own units: x across (-0.5..0.5), y up it (0 the bottom lip, 1 the top). */
export const BOARD = { reach: 0.3, top: 0.95, centre: [0, 0.6], width: 0.5, aimSpan: 0.55 };
/** The rings round the middle cup, inside out: [radius, points]. */
export const RINGS = [[0.075, 50], [0.16, 40], [0.25, 30], [0.36, 20]];
/** The 100 pockets: top left and top right. */
export const POCKETS = [[-0.36, 0.88], [0.36, 0.88]];
export const POCKET_R = 0.045;
export const BOUNCE = 0.018; // a landing's give or take

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

/** Where a roll would land on the board (before the bounce): null if it doesn't reach. */
export function landing(aim, power) {
  if (power < BOARD.reach) return null;
  return { x: clamp(aim, -1, 1) * BOARD.aimSpan, y: (power - BOARD.reach) / (BOARD.top - BOARD.reach) };
}

/** What a ball landing at (x, y) scores. */
export function pointsAt(x, y) {
  if (y > 1 || Math.abs(x) > BOARD.width) return 10; // (off the board: the back net drops it in the 10)
  if (y < 0) return 0;
  for (const [px, py] of POCKETS) if (Math.hypot(x - px, y - py) <= POCKET_R) return 100;
  const d = Math.hypot(x - BOARD.centre[0], y - BOARD.centre[1]);
  for (const [r, pts] of RINGS) if (d <= r) return pts;
  return 10;
}

/** Aim and power that land a ball on (x, y), no bounce. */
export function rollFor(x, y) {
  return { aim: x / BOARD.aimSpan, power: BOARD.reach + y * (BOARD.top - BOARD.reach) };
}

export class RampRoll {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const balls = settingOf(ctx, 'balls', 9);
    this.ballsEach = BALLS.includes(balls) ? balls : 9;
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.winner = null;
    this.rolls = [[], []]; // { aim, power, x, y, pts, at } (x, y null: it didn't reach)
    this.readyAt = [0, 0];
    this.deadline = [0, 0];
    this.phase = 'countdown';
    this.due = this.ctx.now() + TIMING.countdownMs;
    this.schedule();
    this.ctx.update();
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  /** One timer, for whatever's due first: the start, a ball landing, a slow roller's shot clock, the end. */
  schedule() {
    this.clearTimer();
    if (this.phase === 'over') return;
    const times = [];
    if (this.phase === 'countdown' || this.phase === 'done') times.push(this.due);
    else {
      for (const slot of [0, 1]) {
        for (const r of this.rolls[slot]) if (!r.landed) times.push(r.at + TIMING.rollMs);
        if (this.rolls[slot].length < this.ballsEach) times.push(this.deadline[slot]);
      }
    }
    if (!times.length) return;
    const at = Math.min(...times);
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this.tick(); }, Math.max(0, at - this.ctx.now()));
  }

  tick() {
    const now = this.ctx.now();
    if (this.phase === 'countdown') {
      this.phase = 'play';
      this.readyAt = [now, now];
      this.deadline = [now + TIMING.shotMs, now + TIMING.shotMs];
    } else if (this.phase === 'done') return this.finish();
    else {
      for (const slot of [0, 1]) {
        for (const r of this.rolls[slot]) if (!r.landed && r.at + TIMING.rollMs <= now) r.landed = true;
        // Too slow: the ball dribbles off your hand (it doesn't reach).
        if (this.rolls[slot].length < this.ballsEach && now >= this.deadline[slot] && now >= this.readyAt[slot]) this.roll(slot, 0, 0.1, false);
      }
      if (this.rolls.every((list) => list.length >= this.ballsEach && list.every((r) => r.landed))) {
        this.phase = 'done';
        this.due = now + TIMING.endMs;
      }
    }
    this.schedule();
    this.ctx.update();
  }

  roll(slot, aim, power, push = true) {
    const now = this.ctx.now();
    const spot = landing(aim, power);
    let x = null;
    let y = null;
    let pts = 0;
    if (spot) {
      x = r3(spot.x + gauss(this.rng) * BOUNCE);
      y = r3(spot.y + gauss(this.rng) * BOUNCE);
      pts = pointsAt(x, y);
    }
    this.rolls[slot].push({ aim: r3(clamp(aim, -1, 1)), power: r3(clamp(power, 0, 1)), x, y, pts, at: now, landed: false });
    this.readyAt[slot] = now + TIMING.rollMs;
    this.deadline[slot] = this.readyAt[slot] + TIMING.shotMs;
    if (push) {
      this.schedule();
      this.ctx.update();
    }
  }

  finish() {
    this.clearTimer();
    const [a, b] = [0, 1].map((s) => this.total(s));
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.ctx.update();
  }

  /** The points that have landed. */
  total(slot) {
    return this.rolls[slot].reduce((t, r) => t + (r.landed ? r.pts : 0), 0);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'roll' || this.phase !== 'play') return;
    if (!num(input.aim) || !num(input.power)) return;
    if (this.rolls[slot].length >= this.ballsEach || this.ctx.now() < this.readyAt[slot]) return;
    this.roll(slot, input.aim, input.power);
  }

  view() {
    const now = this.ctx.now();
    return {
      phase: this.phase,
      ballsEach: this.ballsEach,
      timing: TIMING,
      board: BOARD,
      rings: RINGS,
      pockets: POCKETS,
      pocketR: POCKET_R,
      now,
      startAt: this.phase === 'countdown' ? this.due : 0,
      // (a ball's points show once it's landed; where it's going is there for the TV to roll it)
      rolls: this.rolls.map((list) => list.map((r) => ({ x: r.x, y: r.y, at: r.at, pts: r.landed ? r.pts : null }))),
      totals: [this.total(0), this.total(1)],
      readyAt: this.readyAt,
      deadline: this.deadline,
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
  id: 'ramp-roll',
  music: 'casual',
  name: 'Ramp Roll',
  tagline: 'Roll up the ramp and hop into the rings: 10 to 50, and 100 in the corners. Nine balls each, side by side.',
  create: (ctx) => new RampRoll(ctx),
};
