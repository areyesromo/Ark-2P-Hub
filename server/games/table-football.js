// Table Football (the bar-room table game with men on rods). The table is landscape on the TV with
// a goal in each end. Each player has two rods: a back rod of two men in front of their own goal,
// and a front rod of three men up in the other half; the four rods interleave down the table
// (yours, theirs, yours, theirs). Slide a rod across the table to put a man in the ball's way, and
// kick to fire the ball forwards: where it meets the foot angles the shot. First to the goals wins.
//
// The server runs the ball's 2D physics (as Air Hockey does) and pushes ~30 views a second. A rod
// heads for where your thumb (or the computer) puts it, at a rod's top speed; the stick drives it.
// A ball left to stop where no man can reach it is nudged on after a moment (a player tilting the
// table), so no point stalls.
import { settingOf } from './options.js';

export const WIN_SCORE = 5;
export const FIELD = { w: 12, h: 7, goalH: 2.4, ballR: 0.22, manR: 0.32 };
export const PHYSICS = {
  tickMs: 1000 / 60,
  sendEvery: 2,
  substeps: 3,
  rodSpeed: 9, // units / s
  ballMax: 16,
  friction: 0.45, // share of speed lost a second
  wallBounce: 0.8,
  manBounce: 0.45,
  kickSpeed: 11.5,
  kickAngle: 7, // sideways speed per unit off the middle of the foot
  kickMs: 200, // a kick's swing: a ball met in this time is kicked
  kickEvery: 380, // the swing back
  reach: 0.62, // how far from a man's middle the foot reaches
};
export const TIMING = { countdownMs: 3000, goalMs: 1600 };
const REST_S = 1.6; // a ball stopped this long out of everyone's reach is nudged on

/**
 * The rods, down the table from player 0's goal: who owns each, where, its men's spacing round the
 * rod's middle, and how far the rod slides either way. Each player's back rod is index 0 in its own
 * list (rodsOf).
 */
export const RODS = [
  { slot: 0, kind: 'back', x: 1.6, men: [-1.45, 1.45], slide: 1.75 },
  { slot: 1, kind: 'front', x: 4.3, men: [-2.3, 0, 2.3], slide: 1.2 },
  { slot: 0, kind: 'front', x: 7.7, men: [-2.3, 0, 2.3], slide: 1.2 },
  { slot: 1, kind: 'back', x: 10.4, men: [-1.45, 1.45], slide: 1.75 },
];
/** A player's rods, by index into RODS: [back, front]. */
export const rodsOf = (slot) => (slot === 0 ? [0, 2] : [3, 1]);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const MID = FIELD.h / 2;

/** Where a rod's men are, given its slide. */
export function menOf(rod, offset) {
  return rod.men.map((m) => MID + offset + m);
}

export class TableFootball {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.winScore = settingOf(ctx, 'wins', WIN_SCORE);
    this.timer = null;
  }

  start() {
    this.scores = [0, 0];
    this.winner = null;
    this.lastScorer = null;
    this.offsets = RODS.map(() => 0);
    this.targets = RODS.map(() => 0); // where each rod's heading (its slide), or null: driven by the stick
    this.sticks = RODS.map(() => 0);
    this.rodV = RODS.map(() => 0);
    this.kickAt = RODS.map(() => -1e9);
    this.serve(Math.floor(this.rng() * 2));
    this.frame = 0;
    this.last = this.ctx.now();
    this.stillFor = 0;
    this.enter('countdown', TIMING.countdownMs);
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.loop();
  }

  /** The ball dropped in at the middle, rolling gently towards `to`'s half. */
  serve(to) {
    const dir = to === 0 ? -1 : 1;
    this.ball = { x: FIELD.w / 2, y: MID + (this.rng() - 0.5) * 2, vx: dir * 2.2, vy: (this.rng() - 0.5) * 2 };
  }

  enter(phase, ms) {
    this.phase = phase;
    this.phaseEnds = ms ? this.ctx.now() + ms : null;
    this.ctx.update();
  }

  loop() {
    this.timer = this.ctx.setTimeout(() => {
      this.tick();
      if (this.phase !== 'over') this.loop();
    }, PHYSICS.tickMs);
  }

  tick() {
    const now = this.ctx.now();
    const dt = clamp((now - this.last) / 1000, 0, 0.1);
    this.last = now;
    const before = this.phase;
    if ((this.phase === 'countdown' || this.phase === 'goal') && now >= this.phaseEnds) {
      this.phase = 'play';
      this.phaseEnds = null;
    }
    const steps = Math.max(1, Math.ceil(dt / (PHYSICS.tickMs / 1000))) * PHYSICS.substeps;
    for (let i = 0; i < steps && this.phase !== 'over' && this.phase === before; i++) this.step(dt / steps, now);
    this.frame++;
    if (this.phase !== before || this.frame % PHYSICS.sendEvery === 0) this.ctx.update();
  }

  step(dt, now) {
    this.moveRods(dt);
    if (this.phase !== 'play') return;
    const b = this.ball;
    const keep = Math.max(0, 1 - PHYSICS.friction * dt);
    b.vx *= keep;
    b.vy *= keep;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    this.walls();
    if (b.x < -FIELD.ballR) return this.goal(1);
    if (b.x > FIELD.w + FIELD.ballR) return this.goal(0);
    RODS.forEach((rod, i) => this.collide(rod, i, now));
    this.walls();
    this.unstick(dt);
  }

  walls() {
    const b = this.ball;
    const r = FIELD.ballR;
    if (b.y < r) {
      b.y = r;
      b.vy = Math.abs(b.vy) * PHYSICS.wallBounce;
    } else if (b.y > FIELD.h - r) {
      b.y = FIELD.h - r;
      b.vy = -Math.abs(b.vy) * PHYSICS.wallBounce;
    }
    const inMouth = Math.abs(b.y - MID) < FIELD.goalH / 2;
    if (b.x < r && !inMouth) {
      b.x = r;
      b.vx = Math.abs(b.vx) * PHYSICS.wallBounce;
    } else if (b.x > FIELD.w - r && !inMouth) {
      b.x = FIELD.w - r;
      b.vx = -Math.abs(b.vx) * PHYSICS.wallBounce;
    }
  }

  /** The ball against a rod's men: a man mid-kick fires it forwards; otherwise it bounces off. */
  collide(rod, i, now) {
    const b = this.ball;
    const toward = rod.slot === 0 ? 1 : -1;
    const kicking = now - this.kickAt[i] < PHYSICS.kickMs;
    for (const y of menOf(rod, this.offsets[i])) {
      const dx = b.x - rod.x;
      const dy = b.y - y;
      const d = Math.hypot(dx, dy);
      if (kicking && d < PHYSICS.reach + FIELD.ballR) {
        // The foot swings through: the ball goes forwards, angled by where it met the foot (and a
        // little of the rod's slide).
        b.vx = toward * PHYSICS.kickSpeed;
        b.vy = clamp(dy * PHYSICS.kickAngle + this.rodV[i] * 0.35, -PHYSICS.kickSpeed * 0.8, PHYSICS.kickSpeed * 0.8);
        b.x = rod.x + toward * (FIELD.manR + FIELD.ballR + 0.02);
        this.kickAt[i] = -1e9; // (one ball a swing)
        this.lastTouch = rod.slot;
        return;
      }
      const min = FIELD.manR + FIELD.ballR;
      if (d >= min) continue;
      const nx = d > 1e-9 ? dx / d : toward;
      const ny = d > 1e-9 ? dy / d : 0;
      b.x = rod.x + nx * min;
      b.y = y + ny * min;
      const vn = b.vx * nx + (b.vy - this.rodV[i]) * ny;
      if (vn < 0) {
        b.vx -= (1 + PHYSICS.manBounce) * vn * nx;
        b.vy -= (1 + PHYSICS.manBounce) * vn * ny;
      }
      this.lastTouch = rod.slot;
    }
    const s = Math.hypot(b.vx, b.vy);
    if (s > PHYSICS.ballMax) {
      b.vx *= PHYSICS.ballMax / s;
      b.vy *= PHYSICS.ballMax / s;
    }
  }

  /** Could any man get a foot to the ball where it is? */
  reachable() {
    const b = this.ball;
    return RODS.some((rod) => Math.abs(b.x - rod.x) < PHYSICS.reach + FIELD.ballR);
  }

  unstick(dt) {
    const b = this.ball;
    const slow = Math.hypot(b.vx, b.vy) < 0.6;
    this.stillFor = slow && !this.reachable() ? this.stillFor + dt : 0;
    if (this.stillFor < REST_S) return;
    this.stillFor = 0;
    // Towards the nearest rod, as a nudge of the table would.
    const near = RODS.reduce((a, r) => (Math.abs(r.x - b.x) < Math.abs(a.x - b.x) ? r : a));
    b.vx = Math.sign(near.x - b.x || 1) * 2.4;
    b.vy = (this.rng() - 0.5) * 1.5;
  }

  moveRods(dt) {
    const max = PHYSICS.rodSpeed * dt;
    RODS.forEach((rod, i) => {
      const was = this.offsets[i];
      let o = was;
      if (this.targets[i] !== null) o += clamp(this.targets[i] - o, -max, max);
      else o += this.sticks[i] * max;
      this.offsets[i] = clamp(o, -rod.slide, rod.slide);
      this.rodV[i] = dt > 0 ? (this.offsets[i] - was) / dt : 0;
    });
  }

  goal(scorer) {
    this.scores[scorer]++;
    this.lastScorer = scorer;
    this.serve(1 - scorer);
    this.stillFor = 0;
    if (this.scores[scorer] >= this.winScore) {
      this.winner = scorer;
      if (this.timer) this.ctx.clearTimeout(this.timer);
      this.timer = null;
      this.enter('over');
      return;
    }
    this.enter('goal', TIMING.goalMs);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    const mine = rodsOf(slot);
    if (input.type === 'move') {
      // Where your rods should slide to (each as the y of the rod's middle man, or the gap
      // between the back rod's two; either may be left out).
      ['back', 'front'].forEach((k, j) => {
        const y = input[k];
        if (y === undefined) return;
        if (typeof y !== 'number' || !Number.isFinite(y)) return;
        const i = mine[j];
        this.targets[i] = clamp(y - MID, -RODS[i].slide, RODS[i].slide);
      });
    } else if (input.type === 'axis') {
      ['back', 'front'].forEach((k, j) => {
        const v = input[k];
        if (typeof v !== 'number' || !Number.isFinite(v)) return;
        const i = mine[j];
        this.targets[i] = null;
        this.sticks[i] = clamp(v, -1, 1);
      });
    } else if (input.type === 'kick') {
      const which = input.rod === 'back' ? [mine[0]] : input.rod === 'front' ? [mine[1]] : input.rod === 'both' ? mine : [];
      const now = this.ctx.now();
      for (const i of which) if (now - this.kickAt[i] >= PHYSICS.kickEvery) this.kickAt[i] = now;
    }
  }

  countdown() {
    return this.phaseEnds ? Math.max(0, Math.ceil((this.phaseEnds - this.ctx.now()) / 1000)) : 0;
  }

  view() {
    const now = this.ctx.now();
    const b = this.ball;
    return {
      phase: this.phase,
      scores: this.scores,
      winScore: this.winScore,
      countdown: this.countdown(),
      ball: { x: b.x, y: b.y, vx: b.vx, vy: b.vy },
      rods: RODS.map((rod, i) => ({ slot: rod.slot, kind: rod.kind, x: rod.x, offset: this.offsets[i], men: menOf(rod, this.offsets[i]), kicking: now - this.kickAt[i] < PHYSICS.kickMs })),
      field: FIELD,
      lastScorer: this.lastScorer,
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
  id: 'table-football',
  name: 'Table Football',
  tagline: 'The bar-room table with men on rods: slide your two rods into the ball\'s way and kick it past theirs. First to 5.',
  create: (ctx) => new TableFootball(ctx),
};
