// Basketball 1v1: half court street ball, one hoop, first to 11. The court is seen from behind the
// top of the key on the TV. One of you has the ball: move about (dribbling is automatic), drive
// past the other player or pull up, and hold SHOOT for the meter and let go near the top. A
// basket inside the arc is 1, from outside it 2. The defender moves too and has one button,
// JUMP: up close to someone shooting it can block the shot, and up close to someone holding the
// ball it can knock the ball away. A miss comes off the rim for either of you to grab; a defender
// who gets the ball (a rebound, a block, a steal) must take it back past the arc before shooting.
// After a basket the other player checks the ball at the top. A 12-second shot clock keeps it
// moving.
//
// The server runs the court at 60 Hz and sends ~30 views a second (the loop Dodgeball uses).
// Phones send the stick direction; controllers the same.
import { settingOf } from './options.js';

export const COURT = { w: 15, h: 11, hoop: { x: 7.5, y: 1.6 }, arc: 6, playerR: 0.45, ballR: 0.24 };
export const PHYSICS = {
  tickMs: 1000 / 60,
  sendEvery: 2,
  speed: 5.6, // a player's top speed, units / s
  dribbleSpeed: 5, // a little slower with the ball
  accel: 30, // how quickly you get to speed (units / s²)
  roll: 1.3, // a loose ball's speed lost a second
  pickup: 0.75, // reach a loose ball this close to pick it up
};
export const TIMING = {
  countdownMs: 3000,
  scoredMs: 1700,
  shotClockMs: 12000,
  jumpMs: 450, // how long a jump keeps you up
  jumpEvery: 850, // up, down and ready again
  blockMs: 450, // a shot can be blocked this long after it leaves the hand (a jump just before counts too)
  reachMs: 900, // after a missed steal you can't try again for this long
  checkMs: 700, // a checked ball can't be taken in this long
};
export const WIN_SCORE = 11;
// The meter: the shot is best let go at SWEET (of 1); a release far off it misses more.
export const SWEET = 0.9;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const H = COURT.hoop;
const distHoop = (p) => Math.hypot(p.x - H.x, p.y - H.y);
const TOP = { x: H.x, y: 8.6 }; // where the ball's checked
const GUARD = { x: H.x, y: 6.2 }; // and where the defender starts

/** A shot's points: 2 from outside the arc, 1 inside. */
export const pointsFrom = (p) => (distHoop(p) > COURT.arc ? 2 : 1);

/**
 * The chance a shot goes in: shorter is surer, a release near the sweet spot of the meter keeps it,
 * and a defender close by (contesting) takes some off. `gap` is how far away the defender is.
 */
export function makeChance(d, power, gap) {
  let p = d < 1.4 ? 0.8 : d < 4 ? 0.68 - (d - 1.4) * 0.04 : d < 8 ? 0.58 - (d - 4) * 0.05 : Math.max(0.03, 0.38 - (d - 8) * 0.12);
  p *= clamp(1 - Math.abs(power - SWEET) * 3.5, 0.1, 1);
  if (gap < 1.6) p *= 0.5 + 0.5 * (gap / 1.6);
  return clamp(p, 0, 0.95);
}

/** How long a shot's in the air (ms): longer from further out. */
export const flightMs = (d) => 650 + d * 75;

export class Basketball {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.winScore = settingOf(ctx, 'wins', WIN_SCORE);
    this.timer = null;
  }

  start() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
    this.scores = [0, 0];
    this.winner = null;
    this.shots = 0; // shots so far (the computer keys its choices to it)
    this.lastShot = null; // { by, pts, made, blocked }
    this.lastEvent = null; // { kind: 'steal' | 'block' | 'clock', by, n }
    this.events = 0;
    this.controls = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
    this.players = [0, 1].map(() => ({ x: 0, y: 0, vx: 0, vy: 0, jumpAt: -1e9, reachUntil: 0 }));
    this.check(this.rng() < 0.5 ? 0 : 1);
    this.last = this.ctx.now();
    this.frame = 0;
    this.enter('countdown', TIMING.countdownMs);
    this.loop();
  }

  /** Ball to `slot` at the top of the key, the other player guarding. */
  check(slot) {
    const now = this.ctx.now();
    Object.assign(this.players[slot], { x: TOP.x, y: TOP.y, vx: 0, vy: 0 });
    Object.assign(this.players[1 - slot], { x: GUARD.x, y: GUARD.y, vx: 0, vy: 0 });
    this.ball = { state: 'held', owner: slot, x: TOP.x, y: TOP.y };
    this.cleared = true;
    this.safeUntil = now + TIMING.checkMs;
    this.clockEnds = now + TIMING.shotClockMs;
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
    if (this.phaseEnds && now >= this.phaseEnds) {
      if (this.phase === 'scored') {
        this.check(this.nextBall);
        this.enter('countdown', 900);
        return;
      }
      if (this.phase === 'countdown') {
        this.phase = 'play';
        this.phaseEnds = null;
        this.clockEnds = now + TIMING.shotClockMs;
        this.safeUntil = now + TIMING.checkMs;
      }
    }
    if (this.phase === 'play') this.step(dt, now);
    this.frame++;
    if (this.phase !== before || this.frame % PHYSICS.sendEvery === 0) this.ctx.update();
  }

  step(dt, now) {
    this.players.forEach((p, slot) => this.movePlayer(p, slot, dt));
    this.separate();
    const b = this.ball;
    if (b.state === 'held') {
      const p = this.players[b.owner];
      b.x = p.x;
      b.y = p.y;
      if (!this.cleared && distHoop(p) > COURT.arc + 0.2) this.cleared = true;
      if (now >= this.clockEnds) return this.turnover('clock');
    } else if (b.state === 'air') {
      if (now >= b.lands) return this.land();
    } else if (b.state === 'loose') {
      const keep = Math.max(0, 1 - PHYSICS.roll * dt);
      b.vx *= keep;
      b.vy *= keep;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const r = COURT.ballR;
      if (b.x < r || b.x > COURT.w - r) b.vx = -b.vx;
      if (b.y < r || b.y > COURT.h - r) b.vy = -b.vy;
      b.x = clamp(b.x, r, COURT.w - r);
      b.y = clamp(b.y, r, COURT.h - r);
      // Whoever gets to it first has it (on the ground: not mid-jump, unless it's right there).
      let best = null;
      this.players.forEach((p, slot) => {
        const d = Math.hypot(p.x - b.x, p.y - b.y);
        if (d < PHYSICS.pickup && (!best || d < best.d)) best = { slot, d };
      });
      if (best) this.gain(best.slot, b.from !== best.slot);
      if (now >= this.clockEnds && this.ball.state === 'loose') this.clockEnds = now + TIMING.shotClockMs;
    }
  }

  movePlayer(p, slot, dt) {
    const c = this.controls[slot];
    const top = this.ball.state === 'held' && this.ball.owner === slot ? PHYSICS.dribbleSpeed : PHYSICS.speed;
    const tx = c.x * top;
    const ty = c.y * top;
    const dv = PHYSICS.accel * dt;
    p.vx += clamp(tx - p.vx, -dv, dv);
    p.vy += clamp(ty - p.vy, -dv, dv);
    const r = COURT.playerR;
    p.x = clamp(p.x + p.vx * dt, r, COURT.w - r);
    p.y = clamp(p.y + p.vy * dt, r, COURT.h - r);
    // (the post: nobody stands under the basket's support)
    if (p.y < 0.6 + r && Math.abs(p.x - H.x) < 0.5) p.y = 0.6 + r;
  }

  /** The two players can't overlap: the defender can body you up, and you can lean on them. */
  separate() {
    const [a, b] = this.players;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const min = COURT.playerR * 2;
    if (d >= min) return;
    const nx = d > 1e-6 ? dx / d : 1;
    const ny = d > 1e-6 ? dy / d : 0;
    const push = (min - d) / 2;
    const r = COURT.playerR;
    a.x = clamp(a.x - nx * push, r, COURT.w - r);
    a.y = clamp(a.y - ny * push, r, COURT.h - r);
    b.x = clamp(b.x + nx * push, r, COURT.w - r);
    b.y = clamp(b.y + ny * push, r, COURT.h - r);
  }

  /** `slot` has the ball now; a change of hands (`fresh`) means taking it back past the arc. */
  gain(slot, fresh) {
    const p = this.players[slot];
    const was = this.ball.state === 'held' ? this.ball.owner : null;
    this.ball = { state: 'held', owner: slot, x: p.x, y: p.y };
    if (fresh) this.cleared = distHoop(p) > COURT.arc + 0.2;
    if (fresh || was !== slot) this.clockEnds = this.ctx.now() + TIMING.shotClockMs;
  }

  shoot(slot, power) {
    const p = this.players[slot];
    const foe = this.players[1 - slot];
    const d = distHoop(p);
    const gap = Math.hypot(foe.x - p.x, foe.y - p.y);
    const made = this.rng() < makeChance(d, power, gap);
    const now = this.ctx.now();
    this.shots++;
    this.ball = { state: 'air', by: slot, from: { x: p.x, y: p.y }, at: now, lands: now + flightMs(d), made, pts: pointsFrom(p), power, x: p.x, y: p.y };
    this.lastShot = null;
    // A defender already up and close blocks it as it leaves the hand.
    this.tryBlock(1 - slot, now);
  }

  /** A jump by `slot` against a shot just away: close enough and in time, it's blocked. */
  tryBlock(slot, now) {
    const b = this.ball;
    if (b.state !== 'air' || b.by === slot || now - b.at > TIMING.blockMs) return false;
    const p = this.players[slot];
    if (now - p.jumpAt > TIMING.jumpMs) return false;
    const d = Math.hypot(p.x - b.from.x, p.y - b.from.y);
    // Right up close more often than not; at arm's length now and then; any further, no.
    const chance = d < 1.0 ? 0.6 : d < 1.6 ? 0.6 - (d - 1.0) : 0;
    if (this.rng() >= chance) return false;
    const shooter = b.by;
    // Swatted back the way it came, away from the hoop.
    const ax = b.from.x - H.x;
    const ay = b.from.y - H.y;
    const al = Math.hypot(ax, ay) || 1;
    const spin = (this.rng() - 0.5) * 1.6;
    const sp = 5 + this.rng() * 2;
    this.ball = { state: 'loose', from: shooter, x: b.from.x, y: b.from.y, vx: (ax / al + spin) * sp * 0.7, vy: (ay / al) * sp };
    this.lastShot = { by: shooter, pts: 0, made: false, blocked: true };
    this.note('block', slot);
    return true;
  }

  land() {
    const b = this.ball;
    if (b.made) {
      this.scores[b.by] += b.pts;
      this.lastShot = { by: b.by, pts: b.pts, made: true, blocked: false };
      this.ball = { state: 'net', x: H.x, y: H.y };
      if (this.scores[b.by] >= this.winScore) {
        this.winner = b.by;
        if (this.timer) this.ctx.clearTimeout(this.timer);
        this.timer = null;
        this.enter('over');
        return;
      }
      this.nextBall = 1 - b.by; // (the other player's ball after a basket)
      this.enter('scored', TIMING.scoredMs);
      return;
    }
    // Off the rim: out towards the shooter's side, some way, for either of you.
    this.lastShot = { by: b.by, pts: 0, made: false, blocked: false };
    const toward = Math.atan2(b.from.y - H.y, b.from.x - H.x);
    const ang = toward + (this.rng() - 0.5) * 2.4;
    const sp = 3 + this.rng() * 3.5;
    this.ball = { state: 'loose', from: b.by, x: H.x + Math.cos(ang) * 0.5, y: Math.max(0.5, H.y + Math.sin(ang) * 0.5), vx: Math.cos(ang) * sp, vy: Math.abs(Math.sin(ang)) * sp + 0.5 };
    this.clockEnds = this.ctx.now() + TIMING.shotClockMs;
  }

  /** The shot clock ran out (or a steal): the other player's ball, checked at the top. */
  turnover(kind) {
    const to = 1 - this.ball.owner;
    this.note(kind, to);
    this.check(to);
    this.safeUntil = this.ctx.now() + TIMING.checkMs;
  }

  note(kind, by) {
    this.events++;
    this.lastEvent = { kind, by, n: this.events };
  }

  jump(slot) {
    const now = this.ctx.now();
    const p = this.players[slot];
    if (now - p.jumpAt < TIMING.jumpEvery) return;
    p.jumpAt = now;
    if (this.tryBlock(slot, now)) return;
    // A reach for the ball: close to the one holding it, it sometimes comes loose.
    const b = this.ball;
    if (b.state !== 'held' || b.owner === slot || now < this.safeUntil || now < p.reachUntil) return;
    const o = this.players[b.owner];
    const d = Math.hypot(o.x - p.x, o.y - p.y);
    if (d > COURT.playerR * 2 + 0.45) return;
    if (this.rng() < 0.28) {
      // Knocked loose, away from the one who had it.
      const ang = Math.atan2(o.y - p.y, o.x - p.x) + (this.rng() - 0.5) * 1.2;
      this.ball = { state: 'loose', from: b.owner, x: o.x, y: o.y, vx: Math.cos(ang) * 4, vy: Math.sin(ang) * 4 };
      this.note('steal', slot);
    } else p.reachUntil = now + TIMING.reachMs;
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch') {
      if (this.phase === 'over') this.start();
      return;
    }
    if (input.type === 'move') {
      if (!Number.isFinite(input.x) || !Number.isFinite(input.y)) return;
      let x = clamp(input.x, -1, 1);
      let y = clamp(input.y, -1, 1);
      const m = Math.hypot(x, y);
      if (m > 1) {
        x /= m;
        y /= m;
      }
      this.controls[slot] = { x, y };
      return;
    }
    if (this.phase !== 'play') return;
    if (input.type === 'shoot') {
      if (typeof input.power !== 'number' || !Number.isFinite(input.power)) return;
      if (this.ball.state !== 'held' || this.ball.owner !== slot || !this.cleared) return;
      this.shoot(slot, clamp(input.power, 0, 1));
    } else if (input.type === 'jump') {
      this.jump(slot);
    }
  }

  view() {
    const now = this.ctx.now();
    const b = this.ball;
    return {
      phase: this.phase,
      scores: this.scores,
      winScore: this.winScore,
      countdown: this.phaseEnds ? Math.max(0, Math.ceil((this.phaseEnds - now) / 1000)) : 0,
      court: COURT,
      sweet: SWEET,
      ballers: this.players.map((p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, up: now - p.jumpAt < TIMING.jumpMs, jumpAgo: Math.min(9999, now - p.jumpAt) })),
      ball: b.state === 'air' ? { state: 'air', by: b.by, from: b.from, ago: now - b.at, flight: b.lands - b.at, x: b.x, y: b.y } : { ...b },
      cleared: this.cleared,
      shotClock: b.state === 'held' || b.state === 'loose' ? Math.max(0, Math.ceil((this.clockEnds - now) / 1000)) : null,
      shots: this.shots,
      lastShot: this.lastShot,
      lastEvent: this.lastEvent,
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
  id: 'basketball',
  name: 'Basketball 1v1',
  tagline: 'Half court street ball: drive, pull up and shoot, or jump to block. 1s and 2s, first to 11.',
  create: (ctx) => new Basketball(ctx),
};
