// Dodgeball. A court seen from above, landscape on the TV, split by the centre line; each player
// stays in their own half. One ball. Pick it up (walk over it on your side), aim with the stick
// (the throw goes at the other player, bent by how far up or down you hold it) and press the
// button to throw. When it's coming at you, dodge it, or press the same button just before it
// reaches you to catch it: a catch counts as a hit on the thrower. Three hits and you're out; the
// round goes to the one left standing (or, when the clock runs out, to whoever has more lives).
//
// The server runs the court at 60 Hz and sends ~30 views a second (the loop Air Hockey uses).
// Phones send the stick direction; controllers the same, in TV directions.

import { settingOf } from './options.js';

export const FIELD = { w: 16, h: 9, playerR: 0.55, ballR: 0.28 };
export const PHYSICS = {
  tickMs: 1000 / 60,
  sendEvery: 2,
  speed: 6, // a player's top speed, units / s
  holdSpeed: 5, // a little slower with the ball
  throwSpeed: 13, // the ball in flight (about half a second across the court: time to dodge, if you're watching)
  aimBend: 0.38, // how far (radians) the stick can bend a throw off the line to the other player
  roll: 1.6, // how quickly a loose ball slows (fraction of its speed lost per second)
  bounce: 0.35, // a flying ball's speed kept when it hits someone or the back wall (it's dead then)
};
export const TIMING = {
  countdownMs: 3000,
  roundMs: 90000,
  roundEndMs: 2500,
  catchMs: 380, // how long a catch stays open after you press
  catchRestMs: 700, // and how long before you can try again (so you can't just keep it open)
  hurtMs: 1000, // after a hit you can't be hit again for a moment
  holdMs: 6000, // hold the ball longer than this and it throws itself (no stalling)
  stillMs: 6000, // a loose ball left lying this long rolls over to the other side (no stalling here either)
};
export const LIVES = 3;
export const ROUNDS = 2;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const HALF = FIELD.w / 2;
const START = [{ x: 3, y: FIELD.h / 2 }, { x: FIELD.w - 3, y: FIELD.h / 2 }];

/** Where a player may stand: their own half, inside the lines. */
export function bounds(slot) {
  const r = FIELD.playerR;
  return slot === 0 ? { x0: r, x1: HALF - r, y0: r, y1: FIELD.h - r } : { x0: HALF + r, x1: FIELD.w - r, y0: r, y1: FIELD.h - r };
}

export class Dodgeball {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.winRounds = settingOf(ctx, 'wins', ROUNDS);
    this.maxLives = settingOf(ctx, 'lives', LIVES);
    this.timer = null;
  }

  start() {
    this.scores = [0, 0];
    this.round = 0;
    this.winner = null;
    this.firstBall = this.rng() < 0.5 ? 0 : 1; // who gets the ball to start the first round
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
    this.nextRound();
    this.loop();
  }

  nextRound() {
    this.round++;
    this.lives = [this.maxLives, this.maxLives];
    this.players = START.map((s) => ({ x: s.x, y: s.y, catchUntil: 0, restUntil: 0, hurtUntil: 0 }));
    this.controls = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
    this.throws = 0; // throws so far this round (the computer keys its choices to it)
    this.aims = [null, null]; // a throw's aim sent with the button (the computer's), else the stick
    this.lastEvent = null; // the last hit or catch, for the screens' flash
    this.result = null;
    this.frozenLeft = null;
    const side = this.round === 1 ? this.firstBall : this.lastLoser ?? this.firstBall;
    this.dropBall(side);
    this.last = this.ctx.now();
    this.enter('countdown', TIMING.countdownMs);
  }

  /** The ball lies still in the middle of `side`'s half, theirs to pick up. */
  dropBall(side) {
    this.ball = { x: side === 0 ? HALF / 2 : HALF + HALF / 2, y: FIELD.h / 2, vx: 0, vy: 0, state: 'loose', owner: null, thrower: null, since: this.ctx.now() };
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
    if (this.phase === 'countdown' && now >= this.phaseEnds) {
      this.phase = 'play';
      this.roundEnds = now + TIMING.roundMs;
      this.ball.since = now;
    } else if (this.phase === 'roundEnd' && now >= this.phaseEnds) {
      if (this.winner !== null) return this.enter('over');
      this.nextRound();
    }
    if (this.phase === 'play') {
      const steps = Math.max(1, Math.ceil(dt / (PHYSICS.tickMs / 1000))) * 2;
      for (let i = 0; i < steps && this.phase === 'play'; i++) this.step(dt / steps, now);
      if (this.phase === 'play' && now >= this.roundEnds) this.timeUp();
    } else if (this.phase === 'countdown') this.movePlayers(dt);
    this.frame = (this.frame || 0) + 1;
    if (this.phase !== before || this.frame % PHYSICS.sendEvery === 0) this.ctx.update();
  }

  movePlayers(dt) {
    this.players.forEach((p, slot) => {
      const c = this.controls[slot];
      const len = Math.max(1, Math.hypot(c.x, c.y)); // (diagonals aren't faster)
      const speed = this.ball.state === 'held' && this.ball.owner === slot ? PHYSICS.holdSpeed : PHYSICS.speed;
      const b = bounds(slot);
      p.x = clamp(p.x + (c.x / len) * speed * dt, b.x0, b.x1);
      p.y = clamp(p.y + (c.y / len) * speed * dt, b.y0, b.y1);
    });
  }

  step(dt, now) {
    this.movePlayers(dt);
    const ball = this.ball;
    if (ball.state === 'held') {
      const p = this.players[ball.owner];
      ball.x = p.x + (ball.owner === 0 ? 0.5 : -0.5);
      ball.y = p.y;
      if (now - ball.since >= TIMING.holdMs) this.throwBall(ball.owner);
      return;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const r = FIELD.ballR;
    // The side lines bounce it back in; a flying ball stays live off them.
    if (ball.y < r) { ball.y = r; ball.vy = Math.abs(ball.vy); }
    if (ball.y > FIELD.h - r) { ball.y = FIELD.h - r; ball.vy = -Math.abs(ball.vy); }
    // The back walls: a flying ball that gets there is dead and drops back in.
    if (ball.x < r || ball.x > FIELD.w - r) {
      ball.x = clamp(ball.x, r, FIELD.w - r);
      ball.vx = -ball.vx * PHYSICS.bounce;
      ball.vy *= PHYSICS.bounce;
      if (ball.state === 'flying') this.deadBall();
    }
    if (ball.state === 'flying') {
      const target = 1 - ball.thrower;
      const p = this.players[target];
      if (Math.hypot(ball.x - p.x, ball.y - p.y) < FIELD.playerR + r) {
        if (now < p.catchUntil) return this.caught(target, now);
        if (now >= p.hurtUntil) return this.hit(target, now);
      }
      return;
    }
    // Loose: it rolls to a stop, and whoever's half it's in picks it up by walking over it.
    const keep = Math.max(0, 1 - PHYSICS.roll * dt);
    ball.vx *= keep;
    ball.vy *= keep;
    if (Math.hypot(ball.vx, ball.vy) < 0.15) ball.vx = ball.vy = 0;
    const side = ball.x < HALF ? 0 : 1;
    const p = this.players[side];
    if (Math.hypot(ball.x - p.x, ball.y - p.y) < FIELD.playerR + r + 0.1) {
      Object.assign(ball, { state: 'held', owner: side, vx: 0, vy: 0, since: now });
      return;
    }
    // A ball left lying (nobody fetches it) rolls over to the other side.
    if (ball.vx === 0 && ball.vy === 0 && now - ball.since >= TIMING.stillMs) {
      const to = 1 - side;
      const x = to === 0 ? HALF / 2 : HALF + HALF / 2;
      ball.vx = (x - ball.x) * PHYSICS.roll; // (just hard enough to roll to the middle of their half)
      ball.since = now;
    }
  }

  deadBall() {
    Object.assign(this.ball, { state: 'loose', since: this.ctx.now() });
  }

  throwBall(slot) {
    const p = this.players[slot];
    const foe = this.players[1 - slot];
    const aim = Number.isFinite(this.aims[slot]) ? this.aims[slot] : this.controls[slot].y;
    this.aims[slot] = null;
    const base = Math.atan2(foe.y - p.y, foe.x - p.x);
    const angle = base + clamp(aim, -1, 1) * PHYSICS.aimBend * (slot === 0 ? 1 : -1);
    const fwd = slot === 0 ? 1 : -1;
    // (never backwards or flat along the line: at least a little towards the other half)
    let vx = Math.cos(angle);
    let vy = Math.sin(angle);
    if (vx * fwd < 0.35) {
      vx = 0.35 * fwd;
      vy = Math.sign(vy || 1) * Math.sqrt(1 - 0.35 * 0.35);
    }
    this.throws++;
    Object.assign(this.ball, {
      state: 'flying', owner: null, thrower: slot, since: this.ctx.now(),
      x: p.x + fwd * (FIELD.playerR + FIELD.ballR + 0.05), y: p.y,
      vx: vx * PHYSICS.throwSpeed, vy: vy * PHYSICS.throwSpeed,
    });
  }

  /** `slot` caught it: the thrower loses a life, and the catcher has the ball. */
  caught(slot, now) {
    const thrower = 1 - slot;
    this.players[slot].catchUntil = 0;
    this.lastEvent = { kind: 'catch', slot, at: now };
    Object.assign(this.ball, { state: 'held', owner: slot, vx: 0, vy: 0, since: now });
    this.loseLife(thrower, now);
  }

  /** `slot` was hit: a life gone, and the ball bounces off them and drops in their half. */
  hit(slot, now) {
    const ball = this.ball;
    this.lastEvent = { kind: 'hit', slot, at: now };
    ball.vx = -ball.vx * PHYSICS.bounce;
    ball.vy = ball.vy * PHYSICS.bounce;
    const b = bounds(slot);
    ball.x = clamp(ball.x, b.x0, b.x1); // (it stays on their side, to pick up)
    Object.assign(ball, { state: 'loose', since: now });
    this.loseLife(slot, now);
  }

  loseLife(slot, now) {
    this.lives[slot]--;
    this.players[slot].hurtUntil = now + TIMING.hurtMs;
    if (this.lives[slot] <= 0) this.endRound(1 - slot, 'out');
  }

  timeUp() {
    const [a, b] = this.lives;
    this.endRound(a === b ? null : a > b ? 0 : 1, 'time');
  }

  endRound(winner, how) {
    this.frozenLeft = this.timeLeft();
    this.result = { winner, how };
    if (winner !== null) {
      this.scores[winner]++;
      this.lastLoser = 1 - winner;
      if (this.scores[winner] >= this.winRounds) this.winner = winner;
    }
    this.enter('roundEnd', TIMING.roundEndMs);
  }

  onInput(slot, input) {
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type === 'move' && Number.isFinite(input.x) && Number.isFinite(input.y)) {
      this.controls[slot] = { x: clamp(input.x, -1, 1), y: clamp(input.y, -1, 1) };
      return;
    }
    if (input.type !== 'act' || this.phase !== 'play') return;
    const now = this.ctx.now();
    // One button: throw when you have the ball, catch when you don't.
    if (this.ball.state === 'held' && this.ball.owner === slot) {
      if (input.aim !== undefined) {
        if (!Number.isFinite(input.aim)) return;
        this.aims[slot] = clamp(input.aim, -1, 1);
      }
      return this.throwBall(slot);
    }
    const p = this.players[slot];
    if (now < p.restUntil) return;
    p.catchUntil = now + TIMING.catchMs;
    p.restUntil = now + TIMING.catchMs + TIMING.catchRestMs;
  }

  countdown() {
    return this.phase === 'countdown' ? Math.max(0, Math.ceil((this.phaseEnds - this.ctx.now()) / 1000)) : 0;
  }

  timeLeft() {
    if (this.phase === 'countdown') return TIMING.roundMs / 1000;
    if (this.phase !== 'play') return this.frozenLeft || 0;
    return Math.max(0, Math.ceil((this.roundEnds - this.ctx.now()) / 1000));
  }

  hostView() {
    const now = this.ctx.now();
    const b = this.ball;
    return {
      phase: this.phase,
      round: this.round,
      scores: this.scores,
      winRounds: this.winRounds,
      lives: this.lives,
      maxLives: this.maxLives,
      players: this.ctx.players,
      dodgers: this.players.map((p, i) => ({
        x: p.x, y: p.y,
        catching: now < p.catchUntil,
        ready: now >= p.restUntil, // (can try a catch)
        hurt: now < p.hurtUntil,
        aim: this.controls[i].y, // (the stick's up/down: the screens draw where a throw would go)
      })),
      aimBend: PHYSICS.aimBend,
      ball: { x: b.x, y: b.y, vx: b.vx, vy: b.vy, state: b.state, owner: b.owner, thrower: b.thrower },
      holdLeftMs: b.state === 'held' ? Math.max(0, TIMING.holdMs - (now - b.since)) : 0,
      throws: this.throws,
      last: this.lastEvent && now - this.lastEvent.at < 900 ? { kind: this.lastEvent.kind, slot: this.lastEvent.slot } : null,
      field: FIELD,
      countdown: this.countdown(),
      timeLeft: this.timeLeft(),
      result: this.result,
      winner: this.winner,
    };
  }

  /** Phones draw the court too, so they get what the TV does (nothing on the court is secret). */
  playerView(slot) {
    const v = this.hostView();
    delete v.players;
    v.you = slot;
    return v;
  }
}

export default {
  id: 'dodgeball',
  handheld: true, // the whole court is on your phone too
  motion: true, // phones can tilt to move (or use the joystick or D-pad)
  name: 'Dodgeball',
  tagline: 'One ball, two halves: throw it at them, dodge theirs, or catch it right on time to knock them a life. Three hits and you\'re out.',
  create: (ctx) => new Dodgeball(ctx),
};
