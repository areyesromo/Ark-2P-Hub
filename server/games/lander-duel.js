// Lander Duel: two landers drop from the same spot over the same moonscape, at the same time (they
// pass through each other). Turn and fire your engine to land on the flat pad: gently (slow down
// before you touch), upright, and with fuel to spare. Each round is a new world: its own pull of
// gravity and its own wind, which gusts. A good landing scores 100 plus the fuel you have left; a
// crash, or still flying when time's up, scores nothing. The higher score takes the round (both
// crash: nobody). First to the rounds wins.
//
// Same loop as Asteroid Duel: physics at 60 Hz, ~30 views a second.

import { settingOf } from './options.js';

export const FIELD = { w: 16, h: 9 };
export const LANDER = { r: 0.28, thrust: 4, turnRate: 2, maxTilt: Math.PI / 2, fuel: 100, burn: 7 };
/** A safe landing: on the pad, this slow (units a second) and this upright (radians). */
export const SAFE = { vy: 1.1, vx: 0.6, tilt: 0.3 };
export const PAD_W = 2.2;
export const PHYSICS = { tickMs: 1000 / 60, sendEvery: 2 };
export const TIMING = { countdownMs: 3000, roundMs: 45000, roundEndMs: 3500 };
export const ROUNDS = [3, 2, 5];
/** The worlds, in turn: gravity (units/s²) and how windy. */
export const WORLDS = [
  { name: 'The Moon', g: 0.9, wind: 0.15 },
  { name: 'Mars', g: 1.5, wind: 0.45 },
  { name: 'Titan', g: 0.7, wind: 0.6 },
  { name: 'Mercury', g: 1.8, wind: 0.1 },
  { name: 'Io', g: 1.2, wind: 0.35 },
];
const POINTS = 40; // terrain points across

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r3 = (n) => Math.round(n * 1000) / 1000;

/** The ground's height (y, down is +) at x on a terrain polyline. */
export function groundAt(ground, x) {
  const step = FIELD.w / (ground.length - 1);
  const i = clamp(Math.floor(x / step), 0, ground.length - 2);
  const k = clamp((x - i * step) / step, 0, 1);
  return ground[i] + (ground[i + 1] - ground[i]) * k;
}

/** The wind (sideways push, units/s²) at time t into the round: a steady part plus gusts. */
export function windAt(base, strength, t) {
  return base + strength * 0.6 * Math.sin(t / 2300) * Math.sin(t / 900 + 1);
}

export class LanderDuel {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const rounds = settingOf(ctx, 'wins', 3);
    this.toWin = ROUNDS.includes(rounds) ? rounds : 3;
    this.timer = null;
  }

  start() {
    this.wins = [0, 0];
    this.round = 0;
    this.winner = null;
    this.world0 = Math.floor(this.rng() * WORLDS.length);
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.controls = [{ turn: 0, thrust: false }, { turn: 0, thrust: false }];
    this.nextRound();
    this.last = this.ctx.now();
    this.frame = 0;
    this.loop();
  }

  nextRound() {
    this.round++;
    this.world = WORLDS[(this.world0 + this.round - 1) % WORLDS.length];
    this.makeGround();
    const x = this.padX < FIELD.w / 2 ? FIELD.w - 2 : 2;
    this.landers = [0, 1].map(() => ({ x, y: 0.8, vx: this.padX < FIELD.w / 2 ? -0.6 : 0.6, vy: 0, angle: 0, fuel: LANDER.fuel, state: 'flying', score: 0, thrust: false }));
    this.windBase = r3((this.rng() * 2 - 1) * this.world.wind);
    this.result = null;
    this.enter('countdown', TIMING.countdownMs);
  }

  /** Hills and craters, with one flat pad. */
  makeGround() {
    const step = FIELD.w / (POINTS - 1);
    const g = [];
    let h = FIELD.h - 1.5 - this.rng() * 1.5;
    for (let i = 0; i < POINTS; i++) {
      h = clamp(h + (this.rng() * 2 - 1) * 0.9, FIELD.h - 4.2, FIELD.h - 0.4);
      g.push(r3(h));
    }
    // The pad: flat across enough points, somewhere not under the start.
    const n = Math.ceil(PAD_W / step);
    const first = 4 + Math.floor(this.rng() * (POINTS - n - 8));
    const padY = r3(clamp(g[first], FIELD.h - 3.2, FIELD.h - 0.8));
    for (let i = first; i <= first + n; i++) g[i] = padY;
    this.ground = g;
    this.padX = r3((first + n / 2) * step);
    this.padY = padY;
    this.padHalf = (n * step) / 2;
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

  /** After a restart: the loop runs again from now. */
  resumed(downMs = 0) {
    if (this.phaseEnds) this.phaseEnds += downMs;
    if (this.roundEnds) this.roundEnds += downMs;
    if (this.roundStart) this.roundStart += downMs;
    this.last = this.ctx.now();
    this.timer = null;
    if (this.phase !== 'over') this.loop();
  }

  tick() {
    const now = this.ctx.now();
    const dt = clamp((now - this.last) / 1000, 0, 0.1);
    this.last = now;
    const before = this.phase;
    if (this.phase === 'countdown' && now >= this.phaseEnds) {
      this.roundStart = now;
      this.roundEnds = now + TIMING.roundMs;
      this.phase = 'play';
      this.phaseEnds = null;
    } else if (this.phase === 'roundEnd' && now >= this.phaseEnds) {
      this.nextRound();
    }
    if (this.phase === 'play') {
      const steps = Math.max(1, Math.ceil(dt / (PHYSICS.tickMs / 1000)));
      for (let i = 0; i < steps; i++) this.step(dt / steps, now);
      if (this.landers.every((l) => l.state !== 'flying') || now >= this.roundEnds) this.endRound();
    }
    this.frame++;
    if (this.phase !== before || this.frame % PHYSICS.sendEvery === 0) this.ctx.update();
  }

  step(dt, now) {
    const wind = windAt(this.windBase, this.world.wind, now - this.roundStart);
    this.landers.forEach((l, i) => {
      if (l.state !== 'flying') return;
      const c = this.controls[i];
      l.angle = clamp(l.angle + c.turn * LANDER.turnRate * dt, -LANDER.maxTilt, LANDER.maxTilt);
      l.thrust = c.thrust && l.fuel > 0;
      let ax = wind;
      let ay = this.world.g;
      if (l.thrust) {
        ax += Math.sin(l.angle) * LANDER.thrust;
        ay -= Math.cos(l.angle) * LANDER.thrust;
        l.fuel = Math.max(0, l.fuel - LANDER.burn * dt);
      }
      l.vx += ax * dt;
      l.vy += ay * dt;
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      // The sides of the screen stop you; the sky goes up for ever.
      if (l.x < LANDER.r || l.x > FIELD.w - LANDER.r) {
        l.x = clamp(l.x, LANDER.r, FIELD.w - LANDER.r);
        l.vx = 0;
      }
      if (l.y + LANDER.r >= groundAt(this.ground, l.x)) this.touch(l);
    });
  }

  /** Down: a landing or a crash. */
  touch(l) {
    const onPad = Math.abs(l.x - this.padX) <= this.padHalf - LANDER.r * 0.5;
    const soft = l.vy <= SAFE.vy && Math.abs(l.vx) <= SAFE.vx && Math.abs(l.angle) <= SAFE.tilt;
    l.y = groundAt(this.ground, l.x) - LANDER.r;
    l.thrust = false;
    l.hit = { vx: r3(l.vx), vy: r3(l.vy), tilt: r3(l.angle), onPad };
    l.vx = 0;
    l.vy = 0;
    if (onPad && soft) {
      l.state = 'landed';
      l.angle = 0;
      l.score = 100 + Math.round(l.fuel);
    } else {
      l.state = 'crashed';
      l.score = 0;
    }
  }

  endRound() {
    for (const l of this.landers) if (l.state === 'flying') { l.state = 'lost'; l.score = 0; }
    const [a, b] = this.landers.map((l) => l.score);
    const winner = a === b ? null : a > b ? 0 : 1;
    if (winner !== null) this.wins[winner]++;
    this.result = { winner, scores: [a, b] };
    if (winner !== null && this.wins[winner] >= this.toWin) {
      this.winner = winner;
      if (this.timer) this.ctx.clearTimeout(this.timer);
      this.timer = null;
      this.enter('over');
      return;
    }
    this.enter('roundEnd', TIMING.roundEndMs);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'controls') return;
    const turn = typeof input.turn === 'number' && Number.isFinite(input.turn) ? clamp(input.turn, -1, 1) : null;
    if (turn === null || typeof input.thrust !== 'boolean') return;
    // Held through the countdown and between rounds too (phones and controllers only send changes).
    this.controls[slot] = { turn, thrust: input.thrust };
  }

  hostView() {
    const now = this.ctx.now();
    const t = this.phase === 'play' ? now - this.roundStart : 0;
    return {
      phase: this.phase,
      round: this.round,
      toWin: this.toWin,
      wins: this.wins,
      world: this.world.name,
      gravity: this.world.g,
      wind: r3(windAt(this.windBase, this.world.wind, t)),
      field: FIELD,
      landerR: LANDER.r,
      ground: this.ground,
      pad: { x: this.padX, y: this.padY, half: this.padHalf },
      landers: this.landers.map((l) => ({ x: r3(l.x), y: r3(l.y), vx: r3(l.vx), vy: r3(l.vy), angle: r3(l.angle), fuel: Math.round(l.fuel), state: l.state, score: l.score, thrust: l.thrust, hit: l.hit || null })),
      countdown: this.phase === 'countdown' ? Math.max(0, Math.ceil((this.phaseEnds - now) / 1000)) : 0,
      timeLeft: this.phase === 'play' ? Math.max(0, Math.ceil((this.roundEnds - now) / 1000)) : null,
      result: this.result,
      winner: this.winner,
      players: this.ctx.players,
    };
  }

  playerView(slot) {
    const v = this.hostView();
    const l = v.landers[slot];
    return {
      phase: v.phase, you: slot, round: v.round, toWin: v.toWin, wins: v.wins, world: v.world, wind: v.wind,
      countdown: v.countdown, timeLeft: v.timeLeft, result: v.result, winner: v.winner,
      me: { fuel: l.fuel, state: l.state, score: l.score, vx: l.vx, vy: l.vy, angle: l.angle },
    };
  }

  /** The computer's view: its own, plus the field the TV shows everyone (see lander-duel-bot.js). */
  botView(slot) {
    return Object.assign(this.hostView(), { you: slot });
  }
}

export default {
  id: 'lander-duel',
  name: 'Lander Duel',
  tagline: 'Turn, fire the engine, and set down softly on the pad with fuel to spare. New gravity and wind each round.',
  create: (ctx) => new LanderDuel(ctx),
};
