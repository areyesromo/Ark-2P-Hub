// Pool, 8-ball or 9-ball, on an 8-foot table (TV in 3D, phones a top-down table).
//
// 8-ball: solids (1-7) and stripes (9-15). The table is open after the break; the first player to
// pot a ball on a legal shot takes that group, the other player the other. Pot your group, then
// the 8 to win the rack. Pot the 8 early, or on a foul, and you lose the rack (on the break it's
// put back on its spot).
// 9-ball: balls 1-9, always hit the lowest on the table first. Any ball potted on a legal shot
// keeps your turn; pot the 9 on a legal shot (a combination counts) and the rack is yours.
// Fouls (either game): the cue ball potted, no ball hit, or the wrong ball hit first. A foul gives
// the other player the cue ball in hand: put it anywhere and shoot. The breaker places the cue ball
// behind the head string (the "kitchen") for the break. No calling pockets. Breaks alternate;
// first to the racks set wins.
//
// The server runs the balls (pure functions below, which the computer player uses to try shots
// out), 60 steps a second with substeps, and sends ~30 views a second while they roll.
import { settingOf } from './options.js';

export const TABLE = { w: 2.24, h: 1.12, r: 0.028575, cornerR: 0.075, sideR: 0.064 };
export const PHYSICS = {
  tickMs: 1000 / 60,
  sendEvery: 2,
  substeps: 8,
  maxSpeed: 4.2, // a full-power shot, m/s
  roll: 0.32, // speed lost a second regardless (m/s²)
  drag: 0.45, // and as a share of speed (so a fast ball slows sooner)
  cushion: 0.75, // speed kept off a cushion
  ballBounce: 0.95,
  rest: 0.01, // slower than this: stopped
};
export const TIMING = { breakMs: 600, rackMs: 3500, shotMs: 60000 };
export const HEAD_X = TABLE.w / 4; // the head string: the kitchen is x < HEAD_X
export const FOOT = { x: (TABLE.w * 3) / 4, y: TABLE.h / 2 }; // the foot spot (the rack's apex)
export const POCKETS = [
  { x: 0, y: 0, r: TABLE.cornerR },
  { x: TABLE.w / 2, y: -0.012, r: TABLE.sideR },
  { x: TABLE.w, y: 0, r: TABLE.cornerR },
  { x: 0, y: TABLE.h, r: TABLE.cornerR },
  { x: TABLE.w / 2, y: TABLE.h + 0.012, r: TABLE.sideR },
  { x: TABLE.w, y: TABLE.h, r: TABLE.cornerR },
];

const R = TABLE.r;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const groupOf = (n) => (n >= 1 && n <= 7 ? 'solids' : n >= 9 && n <= 15 ? 'stripes' : null);

/**
 * A fresh rack: the cue ball on the head string and the object balls in a triangle (8-ball, the 8
 * in the middle and a solid and a stripe in the back corners) or a diamond (9-ball, the 1 at the
 * front and the 9 in the middle). `rng` shuffles the rest.
 */
export function rack(rules, rng = Math.random) {
  const balls = [{ n: 0, x: HEAD_X * 0.6, y: TABLE.h / 2, vx: 0, vy: 0, down: false }];
  const dx = R * 2 * Math.cos(Math.PI / 6) + 0.0004;
  const place = (row, i, rows) => {
    // Row `row` (0 at the apex) has row + 1 balls (a diamond's back half narrows again).
    const count = rows ? rows[row] : row + 1;
    return { x: FOOT.x + row * dx, y: FOOT.y + (i - (count - 1) / 2) * (R * 2 + 0.0004) };
  };
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const spots = [];
  if (rules === '9') {
    const rows = [1, 2, 3, 2, 1];
    rows.forEach((c, row) => { for (let i = 0; i < c; i++) spots.push(place(row, i, rows)); });
    // 1 at the apex, 9 in the middle (spot 4), the rest anywhere.
    const rest = shuffle([2, 3, 4, 5, 6, 7, 8]);
    const order = [1, rest[0], rest[1], rest[2], 9, rest[3], rest[4], rest[5], rest[6]];
    order.forEach((n, i) => balls.push({ n, ...spots[i], vx: 0, vy: 0, down: false }));
  } else {
    for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) spots.push(place(row, i));
    // The 8 in the middle of the third row (spot 4); a solid and a stripe in the back corners
    // (spots 10 and 14); the others shuffled.
    const solids = shuffle([1, 2, 3, 4, 5, 6, 7]);
    const stripes = shuffle([9, 10, 11, 12, 13, 14, 15]);
    const order = new Array(15).fill(null);
    order[4] = 8;
    order[10] = solids.pop();
    order[14] = stripes.pop();
    const rest = shuffle(solids.concat(stripes));
    for (let i = 0; i < 15; i++) if (order[i] === null) order[i] = rest.pop();
    order.forEach((n, i) => balls.push({ n, ...spots[i], vx: 0, vy: 0, down: false }));
  }
  return balls;
}

/**
 * Move the balls on by `dt` seconds (one substep). Records into `log`: the first ball the cue ball
 * touches (`first`), the balls potted in order (`potted`), and whether any ball hit a cushion.
 */
export function step(balls, dt, log) {
  for (const b of balls) {
    if (b.down) continue;
    const s = Math.hypot(b.vx, b.vy);
    if (s === 0) continue;
    const ns = Math.max(0, s - (PHYSICS.roll + PHYSICS.drag * s) * dt);
    if (ns < PHYSICS.rest) {
      b.vx = b.vy = 0;
      continue;
    }
    b.vx *= ns / s;
    b.vy *= ns / s;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }
  // Ball against ball (equal masses: swap the speed along the line between them).
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (a.down) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (b.down) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 4 * R * R) continue;
      const d = Math.sqrt(d2) || 1e-9;
      const nx = dx / d;
      const ny = dy / d;
      const push = (2 * R - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel <= 0) continue;
      const k = rel * (1 + PHYSICS.ballBounce) / 2;
      a.vx -= k * nx;
      a.vy -= k * ny;
      b.vx += k * nx;
      b.vy += k * ny;
      if (log && log.first === null && (a.n === 0 || b.n === 0)) log.first = a.n === 0 ? b.n : a.n;
    }
  }
  // Pockets, then cushions (with a gap in them at each pocket's mouth).
  for (const b of balls) {
    if (b.down) continue;
    for (const p of POCKETS) {
      if (Math.hypot(b.x - p.x, b.y - p.y) < p.r) {
        b.down = true;
        b.vx = b.vy = 0;
        b.x = p.x;
        b.y = p.y;
        if (log) log.potted.push(b.n);
        break;
      }
    }
    if (b.down) continue;
    const nearCornerX = b.x < 0.09 || b.x > TABLE.w - 0.09;
    const nearCornerY = b.y < 0.09 || b.y > TABLE.h - 0.09;
    const nearSide = Math.abs(b.x - TABLE.w / 2) < 0.055;
    if (!(nearCornerY && nearCornerX)) {
      if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx) * PHYSICS.cushion; if (log) log.rail = true; }
      if (b.x > TABLE.w - R) { b.x = TABLE.w - R; b.vx = -Math.abs(b.vx) * PHYSICS.cushion; if (log) log.rail = true; }
    }
    if (!(nearCornerX && nearCornerY) && !nearSide) {
      if (b.y < R) { b.y = R; b.vy = Math.abs(b.vy) * PHYSICS.cushion; if (log) log.rail = true; }
      if (b.y > TABLE.h - R) { b.y = TABLE.h - R; b.vy = -Math.abs(b.vy) * PHYSICS.cushion; if (log) log.rail = true; }
    }
    // (anything that slipped out past a mouth drops into the nearest pocket)
    if (b.x < -0.05 || b.x > TABLE.w + 0.05 || b.y < -0.05 || b.y > TABLE.h + 0.05) {
      const p = POCKETS.reduce((q, c) => (Math.hypot(b.x - c.x, b.y - c.y) < Math.hypot(b.x - q.x, b.y - q.y) ? c : q));
      Object.assign(b, { x: p.x, y: p.y, vx: 0, vy: 0, down: true });
      if (log) log.potted.push(b.n);
    }
  }
}

export const moving = (balls) => balls.some((b) => !b.down && (b.vx !== 0 || b.vy !== 0));

/** Strike the cue ball: `angle` (radians, 0 is towards the foot), `power` 0..1. */
export function strike(balls, angle, power) {
  const cue = balls.find((b) => b.n === 0);
  const s = clamp(power, 0, 1) * PHYSICS.maxSpeed;
  cue.vx = Math.cos(angle) * s;
  cue.vy = Math.sin(angle) * s;
}

/** Play a shot out to the end on a copy of the balls: { balls, first, potted, rail }. */
export function simulate(balls, angle, power, maxS = 20) {
  const copy = balls.map((b) => ({ ...b }));
  const log = { first: null, potted: [], rail: false };
  strike(copy, angle, power);
  const dt = PHYSICS.tickMs / 1000 / PHYSICS.substeps;
  for (let t = 0; t < maxS && moving(copy); t += dt) step(copy, dt, log);
  return { balls: copy, ...log };
}

/** Is (x, y) a place the cue ball can go: on the table, clear of the other balls (and in the kitchen when it must be)? */
export function canPlace(balls, x, y, kitchen) {
  if (x < R || x > TABLE.w - R || y < R || y > TABLE.h - R) return false;
  if (kitchen && x > HEAD_X) return false;
  return balls.every((b) => b.n === 0 || b.down || Math.hypot(b.x - x, b.y - y) >= 2 * R + 0.001);
}

/**
 * The balls `slot` may hit first: 9-ball the lowest; 8-ball their group (any but the 8 on an open
 * table; only the 8 once their group's gone).
 */
export function legalTargets(state, slot) {
  const up = state.balls.filter((b) => b.n !== 0 && !b.down).map((b) => b.n);
  if (state.rules === '9') return [Math.min(...up)];
  const g = state.groups[slot];
  if (!g) return up.filter((n) => n !== 8);
  const mine = up.filter((n) => groupOf(n) === g);
  return mine.length ? mine : [8];
}

export class Pool {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.rules = String(settingOf(ctx, 'rules', '8')) === '9' ? '9' : '8';
    this.raceTo = settingOf(ctx, 'racks', 2);
    this.shotMs = settingOf(ctx, 'shotSeconds', 60) * 1000;
    this.timer = null;
  }

  start() {
    this.clear();
    this.racks = [0, 0];
    this.winner = null;
    this.breaker = Math.floor(this.rng() * 2);
    this.newRack();
  }

  clear() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  newRack() {
    this.balls = rack(this.rules, this.rng);
    this.groups = [null, null];
    this.turn = this.breaker;
    this.isBreak = true;
    this.ballInHand = true;
    this.kitchen = true;
    this.aim = 0; // towards the rack
    this.lastShot = null;
    this.rackWinner = null;
    this.shots = 0;
    this.toAim();
  }

  toAim() {
    this.clear();
    this.phase = 'aim';
    this.deadline = this.shotMs ? this.ctx.now() + this.shotMs : null;
    if (this.shotMs) this.timer = this.ctx.setTimeout(() => this.timeUp(), this.shotMs);
    this.ctx.update();
  }

  /** Out of time: a foul, the other player's ball in hand. */
  timeUp() {
    this.timer = null;
    if (this.phase !== 'aim') return;
    this.lastShot = { by: this.turn, potted: [], foul: 'time', note: 'Out of time' };
    this.passTurn(true);
  }

  passTurn(foul) {
    this.turn = 1 - this.turn;
    this.ballInHand = foul;
    this.kitchen = false;
    const cue = this.balls[0];
    if (cue.down) Object.assign(cue, { down: false, x: HEAD_X * 0.6, y: TABLE.h / 2, vx: 0, vy: 0 });
    if (foul && !canPlace(this.balls, cue.x, cue.y, false)) this.freeSpot(cue);
    this.toAim();
  }

  /** Somewhere clear for the cue ball (after a scratch put it back, nudged off any ball there). */
  freeSpot(cue) {
    for (let i = 0; i < 200; i++) {
      const x = HEAD_X * 0.6 + (i % 20) * 0.05;
      const y = TABLE.h / 2 + (Math.floor(i / 20) - 5) * 0.06;
      if (canPlace(this.balls, x, y, false)) {
        cue.x = x;
        cue.y = y;
        return;
      }
    }
  }

  shoot(angle, power) {
    this.clear();
    this.aim = angle;
    this.log = { first: null, potted: [], rail: false };
    this.shooter = this.turn;
    this.wasBreak = this.isBreak;
    this.isBreak = false;
    this.ballInHand = false;
    this.kitchen = false;
    this.targets = legalTargets(this, this.turn);
    strike(this.balls, angle, power);
    this.shots++;
    this.phase = 'rolling';
    this.deadline = null;
    this.frame = 0;
    this.last = this.ctx.now();
    this.ctx.update();
    this.loop();
  }

  loop() {
    this.timer = this.ctx.setTimeout(() => {
      this.timer = null;
      const now = this.ctx.now();
      const steps = Math.max(1, Math.round((now - this.last) / PHYSICS.tickMs)) * PHYSICS.substeps;
      this.last = now;
      const dt = PHYSICS.tickMs / 1000 / PHYSICS.substeps;
      for (let i = 0; i < steps && moving(this.balls); i++) step(this.balls, dt, this.log);
      if (!moving(this.balls)) return this.settle();
      this.frame++;
      if (this.frame % PHYSICS.sendEvery === 0) this.ctx.update();
      this.loop();
    }, PHYSICS.tickMs);
  }

  /** The balls have stopped: work out fouls, potted balls, groups, the 8 or the 9, and whose turn. */
  settle() {
    const me = this.shooter;
    const { first, potted } = this.log;
    const scratch = potted.includes(0);
    let foul = null;
    if (scratch) foul = 'scratch';
    else if (first === null) foul = 'miss';
    else if (!this.wasBreak && !this.targets.includes(first)) foul = 'wrong';
    const objects = potted.filter((n) => n !== 0);
    this.lastShot = { by: me, potted: objects, foul, first, note: null };
    if (this.rules === '9') return this.settle9(me, foul, objects);
    return this.settle8(me, foul, objects);
  }

  settle8(me, foul, objects) {
    const eight = objects.includes(8);
    if (eight) {
      if (this.wasBreak) {
        this.respot(8);
        this.lastShot.note = 'The 8 on the break: back on its spot';
      } else {
        // Legal only once your group's all down, with no foul.
        const g = this.groups[me];
        const cleared = g && this.balls.every((b) => groupOf(b.n) !== g || b.down);
        const win = !foul && cleared && this.targets.includes(8);
        this.lastShot.note = win ? 'The 8 ball!' : 'The 8 went down early';
        return this.endRack(win ? me : 1 - me);
      }
    }
    // Open table: the first ball potted on a legal shot (not the break) picks the groups.
    if (!foul && !this.wasBreak && !this.groups[me]) {
      const firstGroup = objects.map(groupOf).find(Boolean);
      if (firstGroup) {
        this.groups[me] = firstGroup;
        this.groups[1 - me] = firstGroup === 'solids' ? 'stripes' : 'solids';
      }
    }
    if (foul) return this.passTurn(true);
    const g = this.groups[me];
    const keep = g ? objects.some((n) => groupOf(n) === g) : objects.some((n) => n !== 8);
    if (keep) return this.toAim();
    this.passTurn(false);
  }

  settle9(me, foul, objects) {
    if (objects.includes(9)) {
      if (!foul) {
        this.lastShot.note = 'The 9 ball!';
        return this.endRack(me);
      }
      this.respot(9);
      this.lastShot.note = 'The 9 on a foul: back on its spot';
    }
    if (foul) return this.passTurn(true);
    if (objects.length) return this.toAim();
    this.passTurn(false);
  }

  /** A ball back on the foot spot (or just behind it, clear of the others). */
  respot(n) {
    const b = this.balls.find((x) => x.n === n);
    for (let i = 0; i < 40; i++) {
      const x = FOOT.x + i * 2 * R;
      if (x > TABLE.w - R) break;
      if (this.balls.every((o) => o === b || o.down || Math.hypot(o.x - x, o.y - FOOT.y) >= 2 * R + 0.001)) {
        Object.assign(b, { x, y: FOOT.y, vx: 0, vy: 0, down: false });
        return;
      }
    }
    Object.assign(b, { x: FOOT.x, y: FOOT.y - 4 * R, vx: 0, vy: 0, down: false });
  }

  endRack(winner) {
    this.clear();
    this.racks[winner]++;
    this.rackWinner = winner;
    if (this.racks[winner] >= this.raceTo) {
      this.winner = winner;
      this.phase = 'over';
      this.deadline = null;
      this.ctx.update();
      return;
    }
    this.phase = 'rackOver';
    this.deadline = null;
    this.ctx.update();
    this.timer = this.ctx.setTimeout(() => {
      this.timer = null;
      this.breaker = 1 - this.breaker;
      this.newRack();
    }, TIMING.rackMs);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch') {
      if (this.phase === 'over') this.start();
      return;
    }
    if (this.phase !== 'aim' || slot !== this.turn) return;
    if (input.type === 'aim') {
      if (!Number.isFinite(input.angle)) return;
      const a = Math.round(input.angle * 10000) / 10000;
      if (a === this.aim) return;
      this.aim = a;
      this.ctx.update();
    } else if (input.type === 'place') {
      if (!this.ballInHand || !Number.isFinite(input.x) || !Number.isFinite(input.y)) return;
      if (!canPlace(this.balls, input.x, input.y, this.kitchen)) return;
      Object.assign(this.balls[0], { x: input.x, y: input.y });
      this.ctx.update();
    } else if (input.type === 'shoot') {
      if (!Number.isFinite(input.angle) || typeof input.power !== 'number' || !Number.isFinite(input.power)) return;
      if (input.power <= 0) return;
      this.shoot(input.angle, clamp(input.power, 0.02, 1));
    }
  }

  view() {
    return {
      phase: this.phase,
      rules: this.rules,
      raceTo: this.raceTo,
      racks: this.racks,
      table: TABLE,
      pockets: POCKETS,
      headX: HEAD_X,
      balls: this.balls.map((b) => ({ n: b.n, x: Math.round(b.x * 10000) / 10000, y: Math.round(b.y * 10000) / 10000, vx: b.vx, vy: b.vy, down: b.down })),
      turn: this.turn,
      groups: this.groups,
      targets: this.phase === 'aim' ? legalTargets(this, this.turn) : null,
      ballInHand: this.ballInHand,
      kitchen: this.kitchen,
      isBreak: this.isBreak,
      aim: this.aim,
      lastShot: this.lastShot,
      shots: this.shots,
      left: this.deadline ? Math.max(0, this.deadline - this.ctx.now()) : null,
      rackWinner: this.rackWinner,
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
  id: 'pool',
  name: 'Pool',
  tagline: '8-ball or 9-ball on a full table: aim on your phone, pull back the cue for power, and pot your balls. Fouls give the cue ball in hand.',
  create: (ctx) => new Pool(ctx),
};
