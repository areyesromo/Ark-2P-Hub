// Pinball Duel. One table, landscape on the TV, with a drain at each end: player 1 guards the left
// one, player 2 the right, each with two flippers over it. The table slopes down from the middle
// to both ends, so the ball always rolls towards whoever's half it's in: flip it back up and over
// the top, off the bumpers, and down into their end. A ball that gets past your flippers is a
// point to the other player. First to 5 (or 3, or 7).
//
// The server runs the table at 60 Hz (4 small steps a tick, so a fast ball can't skip through a
// flipper) and sends ~30 views a second. Phones and controllers send each flipper's button going
// down and up; a flipper held up drops on its own after a few seconds (no cradling the ball forever).

import { settingOf } from './options.js';

export const WIN_SCORE = 5;

const W = 16;
const H = 9;
const deg = (d) => (d * Math.PI) / 180;

/**
 * The table's fixed parts: walls (segments), bumpers (circles) and each player's two flippers.
 * Built for player 1's end (the left) and mirrored for player 2's. A flipper is [pivot, rest angle,
 * up angle]; its "left" one is the one on the player's left as they face up the table (for
 * player 1, facing right, that's the top one on the TV).
 */
function buildTable() {
  const guide = [{ x: 3.6, y: 0 }, { x: 2.2, y: 3.0 }]; // (the slant that leads the ball onto the flipper)
  const ends = [];
  for (const slot of [0, 1]) {
    const mx = (x) => (slot === 0 ? x : W - x);
    const ma = (a) => (slot === 0 ? a : Math.PI - a);
    const top = { pivot: { x: mx(2.2), y: 3.0 }, rest: ma(deg(114.8)), up: ma(deg(44.8)) };
    const bottom = { pivot: { x: mx(2.2), y: H - 3.0 }, rest: ma(deg(-114.8)), up: ma(deg(-44.8)) };
    ends.push({
      // [left, right] as that player sees them
      flippers: slot === 0 ? [top, bottom] : [bottom, top],
      guides: [
        [{ x: mx(guide[0].x), y: guide[0].y }, { x: mx(guide[1].x), y: guide[1].y }],
        [{ x: mx(guide[0].x), y: H - guide[0].y }, { x: mx(guide[1].x), y: H - guide[1].y }],
      ],
    });
  }
  return {
    w: W,
    h: H,
    ballR: 0.25,
    flipperLen: 1.2,
    flipperR: 0.13,
    drainX: 1.2, // past this (from your end wall) the ball has gone down your drain
    ends,
    // Round bumpers kick the ball away hard; the middle pair and one in front of each end.
    bumpers: [
      { x: W / 2, y: 2.6, r: 0.55 },
      { x: W / 2, y: H - 2.6, r: 0.55 },
      { x: W / 2 - 2.6, y: H / 2, r: 0.45 },
      { x: W / 2 + 2.6, y: H / 2, r: 0.45 },
    ],
  };
}

export const TABLE = buildTable();

export const PHYSICS = {
  tickMs: 1000 / 60,
  sendEvery: 2,
  substeps: 4,
  gravity: 5.5, // units / s², towards the end the ball's on
  maxSpeed: 15,
  wallBounce: 0.6,
  flipperBounce: 0.35,
  bumperKick: 9.5, // a bumper sends the ball off at least this fast
  flipUp: 24, // rad / s, a flipper swinging up
  flipDown: 14, // and dropping back
  holdMs: 3000, // the longest a flipper stays up while you hold it
};
export const TIMING = { countdownMs: 3000, serveMs: 1300 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** The closest point to p on the segment a-b. */
function closest(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return { x: a.x + dx * t, y: a.y + dy * t };
}

export class PinballDuel {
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
    this.hits = 0; // flips that hit the ball (the computer keys its choices to it)
    // Each flipper: its angle, whether its button is held, and since when.
    this.flippers = TABLE.ends.map((end) => end.flippers.map((f) => ({ angle: f.rest, held: false, since: 0, w: 0, struck: false })));
    this.ball = null;
    this.serveTo = this.rng() < 0.5 ? 0 : 1;
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
    this.last = this.ctx.now();
    this.enter('countdown', TIMING.countdownMs);
    this.loop();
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

  /** A new ball from the middle, rolling gently towards `slot`'s end. */
  serve(slot) {
    const dir = slot === 0 ? -1 : 1;
    this.ball = { x: W / 2, y: H / 2 + (this.rng() - 0.5) * 2, vx: dir * 2.5, vy: (this.rng() - 0.5) * 3 };
  }

  tick() {
    const now = this.ctx.now();
    const dt = clamp((now - this.last) / 1000, 0, 0.1);
    this.last = now;
    const before = this.phase;
    if ((this.phase === 'countdown' || this.phase === 'serve') && now >= this.phaseEnds) {
      this.phase = 'play';
      this.phaseEnds = null;
      this.serve(this.serveTo);
    }
    const steps = Math.max(1, Math.ceil(dt / (PHYSICS.tickMs / 1000))) * PHYSICS.substeps;
    for (let i = 0; i < steps && this.phase !== 'over'; i++) this.step(dt / steps, now);
    this.frame = (this.frame || 0) + 1;
    if (this.phase !== before || this.frame % PHYSICS.sendEvery === 0) this.ctx.update();
  }

  step(dt, now) {
    this.moveFlippers(dt, now);
    if (this.phase !== 'play' || !this.ball) return;
    const b = this.ball;
    b.vx += (b.x < W / 2 ? -1 : 1) * PHYSICS.gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    this.walls();
    TABLE.ends.forEach((end, slot) => {
      // (as thick as a flipper, so a ball rolling down a guide runs straight onto it, with no step to catch on)
      end.guides.forEach(([p, q]) => this.hitSegment(p, q, TABLE.flipperR, PHYSICS.wallBounce));
      end.flippers.forEach((f, i) => this.hitFlipper(slot, i, f));
    });
    TABLE.bumpers.forEach((bp) => this.hitBumper(bp));
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > PHYSICS.maxSpeed) {
      b.vx *= PHYSICS.maxSpeed / speed;
      b.vy *= PHYSICS.maxSpeed / speed;
    }
    this.unstick(dt);
    if (b.x < TABLE.drainX) this.drain(0);
    else if (b.x > W - TABLE.drainX) this.drain(1);
  }

  /** A ball that comes to rest anywhere (wedged, or cradled on a flipper too long) gets a nudge up the table. */
  unstick(dt) {
    const b = this.ball;
    this.stillFor = Math.hypot(b.vx, b.vy) < 0.6 ? (this.stillFor || 0) + dt : 0;
    if (this.stillFor < 2) return;
    this.stillFor = 0;
    b.vx = (b.x < W / 2 ? 1 : -1) * 6;
    b.vy = (b.y < H / 2 ? 1 : -1) * 2;
  }

  moveFlippers(dt, now) {
    this.flippers.forEach((pair, slot) => pair.forEach((f, i) => {
      const def = TABLE.ends[slot].flippers[i];
      if (f.held && now - f.since >= PHYSICS.holdMs) f.held = false; // (it tires and drops)
      const target = f.held ? def.up : def.rest;
      const diff = target - f.angle;
      const rate = f.held ? PHYSICS.flipUp : PHYSICS.flipDown;
      const move = clamp(diff, -rate * dt, rate * dt);
      f.angle += move;
      f.w = dt > 0 ? move / dt : 0; // (its swing speed, for the hit)
    }));
  }

  /** The outer walls: top and bottom, and the end walls beside each drain. */
  walls() {
    const b = this.ball;
    const r = TABLE.ballR;
    if (b.y < r) { b.y = r; b.vy = Math.abs(b.vy) * PHYSICS.wallBounce; }
    if (b.y > H - r) { b.y = H - r; b.vy = -Math.abs(b.vy) * PHYSICS.wallBounce; }
  }

  /** Bounce off a fixed segment (a guide). */
  hitSegment(p, q, thick, bounce) {
    const b = this.ball;
    const c = closest(b, p, q);
    const dx = b.x - c.x;
    const dy = b.y - c.y;
    const d = Math.hypot(dx, dy);
    const min = TABLE.ballR + thick;
    if (d >= min || d < 1e-9) return false;
    const nx = dx / d;
    const ny = dy / d;
    b.x = c.x + nx * min;
    b.y = c.y + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= (1 + bounce) * vn * nx;
      b.vy -= (1 + bounce) * vn * ny;
    }
    return true;
  }

  /** Bounce off a flipper, which may be swinging: the part that hits is moving, and gives the ball its speed. */
  hitFlipper(slot, i, def) {
    const b = this.ball;
    const f = this.flippers[slot][i];
    const tip = { x: def.pivot.x + Math.cos(f.angle) * TABLE.flipperLen, y: def.pivot.y + Math.sin(f.angle) * TABLE.flipperLen };
    const c = closest(b, def.pivot, tip);
    const dx = b.x - c.x;
    const dy = b.y - c.y;
    const d = Math.hypot(dx, dy);
    const min = TABLE.ballR + TABLE.flipperR;
    if (d >= min || d < 1e-9) return;
    const nx = dx / d;
    const ny = dy / d;
    b.x = c.x + nx * min;
    b.y = c.y + ny * min;
    // The flipper's surface speed where it touches (its swing times the distance from the pivot).
    const sx = -f.w * (c.y - def.pivot.y);
    const sy = f.w * (c.x - def.pivot.x);
    const vn = (b.vx - sx) * nx + (b.vy - sy) * ny;
    if (vn < 0) {
      b.vx -= (1 + PHYSICS.flipperBounce) * vn * nx;
      b.vy -= (1 + PHYSICS.flipperBounce) * vn * ny;
      if (Math.abs(f.w) > 1 && !f.struck) {
        f.struck = true; // (one hit a flip, however many steps it touches for)
        this.hits++;
      }
    }
  }

  hitBumper(bp) {
    const b = this.ball;
    const dx = b.x - bp.x;
    const dy = b.y - bp.y;
    const d = Math.hypot(dx, dy);
    const min = TABLE.ballR + bp.r;
    if (d >= min || d < 1e-9) return;
    const nx = dx / d;
    const ny = dy / d;
    b.x = bp.x + nx * min;
    b.y = bp.y + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= 2 * vn * nx;
      b.vy -= 2 * vn * ny;
    }
    const speed = Math.hypot(b.vx, b.vy);
    if (speed < PHYSICS.bumperKick) {
      // (straight out from the bumper, plus what it had along it)
      const out = Math.max(0, b.vx * nx + b.vy * ny);
      b.vx += nx * (PHYSICS.bumperKick - out);
      b.vy += ny * (PHYSICS.bumperKick - out);
    }
    this.bumped = (this.bumped || 0) + 1;
  }

  /** The ball went down `slot`'s drain: a point to the other player. */
  drain(slot) {
    const scorer = 1 - slot;
    this.scores[scorer]++;
    this.lastScorer = scorer;
    this.ball = null;
    this.serveTo = slot; // (the next ball rolls to the one who let it in)
    if (this.scores[scorer] >= this.winScore) {
      this.winner = scorer;
      if (this.timer) this.ctx.clearTimeout(this.timer);
      this.timer = null;
      return this.enter('over');
    }
    this.enter('serve', TIMING.serveMs);
  }

  onInput(slot, input) {
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase === 'over') return;
    // Controllers send both buttons' state whenever it changes.
    if (input.type === 'flippers' && typeof input.left === 'boolean' && typeof input.right === 'boolean') {
      this.hold(slot, 0, input.left);
      this.hold(slot, 1, input.right);
      return;
    }
    if (input.type !== 'flip' || typeof input.down !== 'boolean') return;
    const sides = input.side === 'left' ? [0] : input.side === 'right' ? [1] : input.side === 'both' ? [0, 1] : [];
    for (const i of sides) this.hold(slot, i, input.down);
  }

  hold(slot, i, down) {
    const f = this.flippers[slot][i];
    if (down && !f.held) {
      f.since = this.ctx.now();
      f.struck = false;
    }
    f.held = down;
  }

  countdown() {
    return this.phase === 'countdown' ? Math.max(0, Math.ceil((this.phaseEnds - this.ctx.now()) / 1000)) : 0;
  }

  hostView() {
    const b = this.ball;
    return {
      phase: this.phase,
      scores: this.scores,
      winScore: this.winScore,
      players: this.ctx.players,
      countdown: this.countdown(),
      ball: b ? { x: b.x, y: b.y, vx: b.vx, vy: b.vy } : null,
      flippers: this.flippers.map((pair) => pair.map((f) => ({ angle: f.angle, held: f.held }))),
      table: TABLE,
      serveTo: this.serveTo,
      hits: this.hits,
      bumped: this.bumped || 0,
      lastScorer: this.lastScorer,
      winner: this.winner,
    };
  }

  playerView(slot) {
    const v = this.hostView();
    delete v.players;
    v.you = slot;
    return v;
  }
}

export default {
  id: 'pinball-duel',
  name: 'Pinball Duel',
  tagline: 'One pinball table, a drain at each end: flip the ball up over the top and down past their flippers. First to 5.',
  create: (ctx) => new PinballDuel(ctx),
};
