// Starship Crew: co-op, one ship, two jobs. The pilot flies it (a stick, and Dash for a quick burst
// out of trouble); the gunner turns the turret, fires, and fixes what breaks. Waves of drones (they
// ram you), gunships (they keep their distance and shoot) and, later, rocks come in from the edges;
// clear a wave and the next comes, a little faster and fuller.
//
// The ship has a hull of 6 and three systems: the shield (soaks up a hit, then needs 4 s to charge
// again), the engines (half speed and no Dash while broken) and the gun (fires slowly while broken).
// A hit that gets through costs a point of hull and breaks one working system; the gunner fixes it
// by holding it for a moment (no firing meanwhile). A point of hull comes back between waves. Lose
// all six and the ship's gone. Stars: 3 for clearing every wave, 2 or 1 for getting most or some way.
//
// Same loop as Asteroid Duel: physics at 60 Hz, ~30 views a second.

import { settingOf } from './options.js';

export const FIELD = { w: 16, h: 9 };
export const SHIP = { r: 0.4, speed: 5, grip: 6, hull: 6 };
export const DASH = { speed: 11, ms: 260, cooldownMs: 2500 };
export const GUN = { reloadMs: 220, brokenReloadMs: 650, speed: 12, lifeMs: 800, r: 0.08 };
export const SHIELD = { chargeMs: 4000 };
export const FIX_MS = 1800;
export const SYSTEMS = ['shield', 'engine', 'gun'];
export const FOES = {
  drone: { r: 0.32, hp: 1, speed: 2.1, points: 1 },
  gunship: { r: 0.45, hp: 2, speed: 1.8, keep: 5, fireMs: 2600, shot: 4.2, points: 2 },
  rock: { r: 0.6, hp: 3, speed: 1.4, points: 1 },
};
export const ENEMY_SHOT = { r: 0.12, lifeMs: 4000 };
export const PHYSICS = { tickMs: 1000 / 60, sendEvery: 2 };
export const TIMING = { countdownMs: 3000, breakMs: 3000, hitFlashMs: 400 };
export const WAVES = 5;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** What wave n brings (1-based): how many of each, and how quickly they come in. */
export function waveOf(n) {
  return {
    drone: 2 + n,
    gunship: Math.floor((n + 1) / 2),
    rock: n >= 3 ? n - 2 : 0,
    everyMs: Math.max(500, 1500 - n * 110),
    pace: 1 + (n - 1) * 0.06, // everything a little faster each wave
  };
}

export class StarshipCrew {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.timer = null;
    const pilot = settingOf(ctx, 'pilot', 1);
    this.pilotSlot = pilot === 2 ? 1 : 0;
    const waves = settingOf(ctx, 'waves', WAVES);
    this.waves = [5, 8].includes(waves) ? waves : WAVES;
  }

  get gunnerSlot() {
    return 1 - this.pilotSlot;
  }

  start() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
    this.ship = { x: FIELD.w / 2, y: FIELD.h / 2, vx: 0, vy: 0, turret: -Math.PI / 2, hull: SHIP.hull };
    this.broken = { shield: false, engine: false, gun: false };
    this.shieldAt = 0; // charged again from then
    this.fixing = null; // { sys, done }
    this.dashUntil = 0;
    this.dashReady = 0;
    this.dashDir = [0, 0];
    this.stick = { x: 0, y: 0 };
    this.aim = { x: 0, y: -1 };
    this.firing = false;
    this.reloadAt = 0;
    this.hitAt = -Infinity;
    this.shots = [];
    this.foeShots = [];
    this.foes = [];
    this.ids = 0;
    this.wave = 0;
    this.cleared = 0;
    this.kills = 0;
    this.stars = 0;
    this.reason = null;
    this.last = this.ctx.now();
    this.frame = 0;
    this.nextWave(TIMING.countdownMs, 'countdown');
    this.loop();
  }

  nextWave(ms, phase = 'break') {
    this.wave++;
    const w = waveOf(this.wave);
    const queue = [];
    for (const kind of ['drone', 'gunship', 'rock']) for (let i = 0; i < w[kind]; i++) queue.push(kind);
    // Shuffle, but keep the first two drones (an easy start to every wave).
    for (let i = queue.length - 1; i > 2; i--) {
      const j = 2 + Math.floor(this.rng() * (i - 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    this.queue = queue;
    this.pace = w.pace;
    this.everyMs = w.everyMs;
    this.spawnAt = 0;
    this.enter(phase, ms);
  }

  enter(phase, ms) {
    this.phase = phase;
    this.phaseEnds = ms ? this.ctx.now() + ms : null;
    this.ctx.update();
  }

  loop() {
    this.timer = this.ctx.setTimeout(() => {
      this.timer = null;
      this.tick();
      if (this.phase !== 'over') this.loop();
    }, PHYSICS.tickMs);
  }

  tick() {
    const now = this.ctx.now();
    const dt = clamp((now - this.last) / 1000, 0, 0.1);
    this.last = now;
    const before = this.phase;
    if ((this.phase === 'countdown' || this.phase === 'break') && now >= this.phaseEnds) {
      this.phase = 'play';
      this.phaseEnds = null;
      this.spawnAt = now + 400;
    }
    // The ship flies and the gunner works in the breaks too; only the play brings foes.
    const steps = Math.max(1, Math.ceil(dt / (PHYSICS.tickMs / 1000)));
    for (let i = 0; i < steps && this.phase !== 'over'; i++) this.step(dt / steps, now);
    this.frame++;
    if (this.phase !== before || this.frame % PHYSICS.sendEvery === 0) this.ctx.update();
  }

  step(dt, now) {
    const s = this.ship;
    // ---- the pilot ----
    if (now < this.dashUntil) {
      s.vx = this.dashDir[0] * DASH.speed;
      s.vy = this.dashDir[1] * DASH.speed;
    } else {
      const top = SHIP.speed * (this.broken.engine ? 0.5 : 1);
      const k = Math.min(1, dt * SHIP.grip);
      s.vx += (this.stick.x * top - s.vx) * k;
      s.vy += (this.stick.y * top - s.vy) * k;
    }
    s.x = clamp(s.x + s.vx * dt, SHIP.r, FIELD.w - SHIP.r);
    s.y = clamp(s.y + s.vy * dt, SHIP.r, FIELD.h - SHIP.r);
    // ---- the gunner ----
    if (Math.hypot(this.aim.x, this.aim.y) > 0.25) s.turret = Math.atan2(this.aim.y, this.aim.x);
    if (this.fixing && now >= this.fixing.done) {
      this.broken[this.fixing.sys] = false;
      if (this.fixing.sys === 'shield') this.shieldAt = now + SHIELD.chargeMs;
      this.fixing = null;
    }
    if (this.firing && !this.fixing && now >= this.reloadAt && this.phase !== 'countdown') {
      this.shots.push({ x: s.x + Math.cos(s.turret) * SHIP.r, y: s.y + Math.sin(s.turret) * SHIP.r, vx: Math.cos(s.turret) * GUN.speed, vy: Math.sin(s.turret) * GUN.speed, born: now });
      this.reloadAt = now + (this.broken.gun ? GUN.brokenReloadMs : GUN.reloadMs);
    }
    for (const b of this.shots) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    this.shots = this.shots.filter((b) => now - b.born < GUN.lifeMs && b.x > -1 && b.y > -1 && b.x < FIELD.w + 1 && b.y < FIELD.h + 1);
    if (this.phase !== 'play') return;
    // ---- the foes ----
    if (this.queue.length && now >= this.spawnAt) {
      this.spawn(this.queue.shift());
      this.spawnAt = now + this.everyMs;
    }
    for (const f of this.foes) this.steer(f, dt, now);
    for (const b of this.foeShots) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    this.foeShots = this.foeShots.filter((b) => now - b.born < ENEMY_SHOT.lifeMs && b.x > -1 && b.y > -1 && b.x < FIELD.w + 1 && b.y < FIELD.h + 1);
    // Our shots.
    for (const b of this.shots) {
      const f = this.foes.find((x) => x.hp > 0 && dist(b, x) < FOES[x.kind].r + GUN.r);
      if (!f) continue;
      b.born = -Infinity;
      f.hp--;
      f.hitAt = now;
      if (f.hp <= 0) this.kills += FOES[f.kind].points;
    }
    this.shots = this.shots.filter((b) => b.born > -Infinity);
    // Hits on the ship.
    for (const f of this.foes) {
      if (f.hp > 0 && dist(f, s) < FOES[f.kind].r + SHIP.r) {
        f.hp = 0;
        this.hit(now);
      }
    }
    for (const b of this.foeShots) {
      if (dist(b, s) < ENEMY_SHOT.r + SHIP.r) {
        b.born = -Infinity;
        this.hit(now);
      }
    }
    this.foeShots = this.foeShots.filter((b) => b.born > -Infinity);
    // Rocks that drift right off the field are gone too.
    this.foes = this.foes.filter((f) => f.hp > 0 && !(f.kind === 'rock' && now - f.born > 1500 && (f.x < -1.5 || f.y < -1.5 || f.x > FIELD.w + 1.5 || f.y > FIELD.h + 1.5)));
    if (this.phase === 'play' && !this.queue.length && !this.foes.length) this.waveDone();
  }

  /** A foe comes in from a random edge, away from the ship. */
  spawn(kind) {
    let x;
    let y;
    for (let tries = 0; tries < 8; tries++) {
      const side = Math.floor(this.rng() * 4);
      const t = this.rng();
      x = side === 0 ? -0.8 : side === 1 ? FIELD.w + 0.8 : t * FIELD.w;
      y = side === 2 ? -0.8 : side === 3 ? FIELD.h + 0.8 : t * FIELD.h;
      if (dist({ x, y }, this.ship) > 5) break;
    }
    const f = { id: ++this.ids, kind, x, y, vx: 0, vy: 0, hp: FOES[kind].hp, born: this.ctx.now(), fireAt: this.ctx.now() + 1200 + this.rng() * 1200, hitAt: -Infinity };
    if (kind === 'rock') {
      // Straight across, roughly through the middle.
      const tx = FIELD.w * (0.3 + this.rng() * 0.4);
      const ty = FIELD.h * (0.3 + this.rng() * 0.4);
      const d = Math.hypot(tx - x, ty - y) || 1;
      const sp = FOES.rock.speed * this.pace;
      f.vx = ((tx - x) / d) * sp;
      f.vy = ((ty - y) / d) * sp;
    }
    this.foes.push(f);
  }

  steer(f, dt, now) {
    const s = this.ship;
    const kind = FOES[f.kind];
    if (f.kind === 'drone') {
      // Straight at the ship, turning at a limited rate (so a sharp sidestep gets you clear).
      const d = dist(s, f) || 1;
      const sp = kind.speed * this.pace;
      const k = Math.min(1, dt * 1.6);
      f.vx += (((s.x - f.x) / d) * sp - f.vx) * k;
      f.vy += (((s.y - f.y) / d) * sp - f.vy) * k;
    } else if (f.kind === 'gunship') {
      // Holds off at its distance, circling, and fires at where the ship is.
      const d = dist(s, f) || 1;
      const ux = (s.x - f.x) / d;
      const uy = (s.y - f.y) / d;
      const sp = kind.speed * this.pace;
      const inOut = clamp((d - kind.keep) / 2, -1, 1);
      const side = f.id % 2 ? 1 : -1;
      f.vx = (ux * inOut - uy * side * 0.6) * sp;
      f.vy = (uy * inOut + ux * side * 0.6) * sp;
      if (now >= f.fireAt && f.x > 0 && f.y > 0 && f.x < FIELD.w && f.y < FIELD.h) {
        this.foeShots.push({ x: f.x, y: f.y, vx: ux * kind.shot * this.pace, vy: uy * kind.shot * this.pace, born: now });
        f.fireAt = now + kind.fireMs / this.pace;
      }
    }
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    // Drones and gunships stay on the field once they're in.
    if (f.kind !== 'rock' && now - f.born > 2000) {
      f.x = clamp(f.x, kind.r, FIELD.w - kind.r);
      f.y = clamp(f.y, kind.r, FIELD.h - kind.r);
    }
  }

  hit(now) {
    if (now - this.hitAt < 300) return; // (two things at once count once)
    this.hitAt = now;
    if (!this.broken.shield && now >= this.shieldAt) {
      this.shieldAt = now + SHIELD.chargeMs;
      return;
    }
    this.ship.hull--;
    const working = SYSTEMS.filter((k) => !this.broken[k]);
    if (working.length) {
      const sys = working[Math.floor(this.rng() * working.length)];
      this.broken[sys] = true;
      if (this.fixing && this.fixing.sys === sys) this.fixing = null;
    }
    if (this.ship.hull <= 0) this.finish('destroyed');
  }

  waveDone() {
    this.cleared = this.wave;
    this.foeShots = [];
    if (this.cleared >= this.waves) return this.finish('won');
    this.ship.hull = Math.min(SHIP.hull, this.ship.hull + 1);
    this.nextWave(TIMING.breakMs);
  }

  finish(reason) {
    this.reason = reason;
    const c = this.cleared;
    this.stars = c >= this.waves ? 3 : c >= Math.ceil(this.waves * 0.6) ? 2 : c >= Math.ceil(this.waves * 0.3) ? 1 : 0;
    this.firing = false;
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
    this.enter('over', 0);
  }

  // ---- input ----

  onInput(slot, input) {
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch') {
      if (this.phase === 'over') this.start();
      return;
    }
    if (this.phase === 'over') return;
    const now = this.ctx.now();
    const stick = () => {
      const x = Number(input.x);
      const y = Number(input.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const d = Math.hypot(x, y);
      return d > 1 ? { x: x / d, y: y / d } : { x, y };
    };
    if (slot === this.pilotSlot) {
      if (input.type === 'move') {
        const st = stick();
        if (st) this.stick = st;
      } else if (input.type === 'dash') {
        if (this.broken.engine || now < this.dashReady) return;
        let [dx, dy] = [this.stick.x, this.stick.y];
        if (Math.hypot(dx, dy) < 0.2) [dx, dy] = [this.ship.vx, this.ship.vy];
        const d = Math.hypot(dx, dy);
        if (d < 0.01) return;
        this.dashDir = [dx / d, dy / d];
        this.dashUntil = now + DASH.ms;
        this.dashReady = now + DASH.cooldownMs;
      }
      return;
    }
    if (input.type === 'move') {
      const st = stick();
      if (st) this.aim = st;
      if (typeof input.fire === 'boolean') this.firing = input.fire;
    } else if (input.type === 'trigger') {
      if (typeof input.on === 'boolean') this.firing = input.on;
    } else if (input.type === 'fix') {
      if (!SYSTEMS.includes(input.sys) || !this.broken[input.sys]) return;
      if (this.fixing && this.fixing.sys === input.sys) return;
      this.fixing = { sys: input.sys, done: now + FIX_MS };
    } else if (input.type === 'unfix') {
      this.fixing = null;
    }
  }

  // ---- views ----

  common() {
    const now = this.ctx.now();
    return {
      phase: this.phase,
      wave: this.wave,
      waves: this.waves,
      cleared: this.cleared,
      left: this.queue.length + this.foes.length,
      countdown: this.phaseEnds ? Math.max(0, Math.ceil((this.phaseEnds - now) / 1000)) : 0,
      hull: this.ship.hull,
      maxHull: SHIP.hull,
      broken: { ...this.broken },
      shield: !this.broken.shield && now >= this.shieldAt,
      fixing: this.fixing ? { sys: this.fixing.sys, left: Math.max(0, this.fixing.done - now) } : null,
      fixMs: FIX_MS,
      dash: !this.broken.engine && now >= this.dashReady,
      kills: this.kills,
      hit: now - this.hitAt < TIMING.hitFlashMs,
      pilot: this.pilotSlot,
      gunner: this.gunnerSlot,
      reason: this.reason,
      // For the room's history (a co-op game: the team's stars).
      stars: this.phase === 'over' ? this.stars : 0,
      maxStars: 3,
      winner: null,
    };
  }

  field() {
    const s = this.ship;
    return {
      field: FIELD,
      ship: { x: s.x, y: s.y, vx: s.vx, vy: s.vy, r: SHIP.r, turret: s.turret, dashing: this.ctx.now() < this.dashUntil },
      shots: this.shots.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy })),
      foeShots: this.foeShots.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, r: ENEMY_SHOT.r })),
      foes: this.foes.map((f) => ({ id: f.id, kind: f.kind, x: f.x, y: f.y, vx: f.vx, vy: f.vy, r: FOES[f.kind].r, hp: f.hp, hit: this.ctx.now() - f.hitAt < 150 })),
    };
  }

  hostView() {
    return { ...this.common(), ...this.field(), players: this.ctx.players };
  }

  playerView(slot) {
    return { ...this.common(), you: slot, role: slot === this.pilotSlot ? 'pilot' : 'gunner' };
  }

  /** The computer crewmate's view: its own, plus the field the TV shows everyone. */
  botView(slot) {
    return { ...this.playerView(slot), ...this.field() };
  }
}

export default {
  id: 'starship-crew',
  motion: true, // phones can tilt or move to fly or aim (with a joystick or D-pad as well)
  name: 'Starship Crew',
  tagline: 'Co-op: one flies the ship, the other turns the turret, fires and fixes what breaks. Survive the waves together.',
  category: 'casual',
  music: 'action',
  create: (ctx) => new StarshipCrew(ctx),
};
