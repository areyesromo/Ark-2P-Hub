// Worm Artillery: two teams of worms on a breakable island, taking turns to shoot. Last team with a
// worm left wins.
//
// Each player has a team of 3 worms (2 or 4 in the setup) with 60 health each, dropped at random
// across the island. On your turn one of your worms (each in turn) can walk a little (and climb small
// steps), jump, then aim (an angle and a power) and fire one weapon:
//   Bazooka: a shell that the wind pushes, and bursts on the first worm or ground it meets.
//   Grenade: lobbed, bounces, and goes off after 3 seconds. The wind doesn't touch it.
//   Shotgun: straight along the aim, no arc, no wind: a small hit on the first worm in the way.
//   Dynamite: a short lob that bursts big after 3 seconds. One stick per team.
// Blasts dig holes in the ground and throw worms back; a worm that falls far gets hurt, and one
// that lands in the sea drowns. The wind changes each turn. After 30 turns the sea starts rising
// two rows a turn, so every game ends. With the timer on, a turn is 45 seconds; when it runs out
// the turn passes.
//
// The server works out a whole shot the moment it's fired (worm-artillery-world.js) and the screens
// play back its path; the blast happens when the path ends.

import { settingOf } from './options.js';
import {
  W, H, WATER, WEAPONS, WEAPON_LIST, DT, makeIsland, solid, carve, runs, restY, flight, blast, damageAt,
} from './worm-artillery-world.js';

export const HP = 60;
export const TEAM = 3;
export const WALK = 60; // walking steps a turn (a jump costs 8)
export const TIMING = { turnMs: 45000, afterMs: 1600, startMs: 1200, maxFlyMs: 9000 };
export const RISE_AFTER = 30; // turns before the sea starts rising
export const RISE = 2; // rows a turn after that
export const FALL_SAFE = 8; // a fall longer than this hurts, 2 a row
export const NAMES = [
  ['Noodle', 'Pickle', 'Sprout', 'Wiggles'],
  ['Biscuit', 'Gizmo', 'Pebble', 'Socks'],
];

export class WormArtillery {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const n = settingOf(ctx, 'worms', TEAM);
    this.team = [3, 2, 4].includes(n) ? n : TEAM;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
    this.firstNext = null;
  }

  start() {
    this.clearTimer();
    this.grid = makeIsland(this.rng);
    this.runsOf = null;
    this.ground = 1; // goes up each time the ground changes, so screens know to redraw it
    this.water = WATER;
    this.worms = [];
    this.place();
    this.uses = [{ dynamite: WEAPONS.dynamite.uses }, { dynamite: WEAPONS.dynamite.uses }];
    const first = this.firstNext === null ? (this.rng() < 0.5 ? 0 : 1) : this.firstNext;
    this.firstNext = 1 - first;
    this.next = [0, 0].map((_, t) => this.worms.findIndex((w) => w.team === t)); // whose turn next, per team
    this.turnNo = 0;
    this.side = 1 - first; // nextTurn flips it to `first`
    this.current = -1;
    this.shot = null;
    this.shots = 0;
    this.hits = []; // what the last shot did: [{ worm, dmg, drowned }]
    this.winner = null;
    this.reason = null;
    this.log = [];
    this.nextTurn();
  }

  /** Drop the worms at random across the island, the teams mixed, not too close together. */
  place() {
    const spots = [];
    for (let tries = 0; spots.length < this.team * 2 && tries < 5000; tries++) {
      const x = 14 + Math.floor(this.rng() * (W - 28));
      const y = restY(this.grid, x, 0);
      if (!Number.isFinite(y) || y > WATER - 6) continue;
      if (spots.some((s) => Math.abs(s.x - x) < (tries < 3000 ? 14 : 6))) continue;
      spots.push({ x, y });
    }
    spots.sort((a, b) => a.x - b.x);
    // Teams alternate along the island, and the order flips at random so neither team owns an end.
    const flip = this.rng() < 0.5 ? 1 : 0;
    spots.forEach((s, i) => {
      const team = (i + flip) % 2;
      const k = this.worms.filter((w) => w.team === team).length;
      this.worms.push({ team, name: NAMES[team][k], x: s.x, y: s.y, hp: HP, alive: true, face: s.x < W / 2 ? 1 : -1 });
    });
  }

  alive(team) {
    return this.worms.filter((w) => w.alive && w.team === team);
  }

  // ---- turns ----

  nextTurn() {
    if (this.checkOver()) return;
    this.turnNo++;
    if (this.turnNo > RISE_AFTER) {
      this.water = Math.max(4, this.water - RISE);
      for (const w of this.worms) if (w.alive && w.y >= this.water) this.kill(w, 'drowned');
      if (this.checkOver()) return;
    }
    this.side = 1 - this.side;
    // That team's next living worm.
    const list = this.worms.map((w, i) => i).filter((i) => this.worms[i].team === this.side);
    let k = list.indexOf(this.next[this.side]);
    if (k < 0) k = 0;
    for (let n = 0; n < list.length; n++) {
      const i = list[(k + n) % list.length];
      if (this.worms[i].alive) {
        this.current = i;
        this.next[this.side] = list[(k + n + 1) % list.length];
        break;
      }
    }
    this.wind = Math.round((this.rng() * 2 - 1) * 10) / 10;
    this.steps = WALK;
    const me = this.worms[this.current];
    this.angle = me.face > 0 ? 45 : 135;
    this.power = 60;
    this.weapon = 'bazooka';
    this.shot = null;
    this.phase = 'aim';
    this.arm(TIMING.turnMs, 'turnTimeUp', !this.clock);
  }

  turnTimeUp() {
    if (this.phase !== 'aim') return;
    this.say(`${this.worms[this.current].name} ran out of time`);
    this.nextTurn();
    this.ctx.update();
  }

  checkOver() {
    const left = [0, 1].map((t) => this.alive(t).length);
    if (left[0] && left[1]) return false;
    let winner;
    if (left[0] || left[1]) winner = left[0] ? 0 : 1;
    // Both wiped out at once: the team that had more health just before wins, else the one not shooting.
    else if (this.hpBefore && this.hpBefore[0] !== this.hpBefore[1]) winner = this.hpBefore[0] > this.hpBefore[1] ? 0 : 1;
    else winner = 1 - this.side;
    this.finish(winner, 'wiped');
    return true;
  }

  finish(winner, reason) {
    this.winner = winner;
    this.reason = reason;
    this.phase = 'over';
    this.clearTimer();
    this.after = null;
    this.ctx.update();
  }

  say(text) {
    this.log = [...this.log.slice(-5), text];
  }

  kill(w, how) {
    w.alive = false;
    w.hp = 0;
    w.how = how;
  }

  // ---- moving ----

  /** Turn to face a way, the aim turning with you. */
  face(w, dir) {
    w.face = dir;
    if (this.angle !== 90 && (dir > 0) !== (this.angle < 90)) this.angle = 180 - this.angle;
  }

  walk(dir) {
    const w = this.worms[this.current];
    this.face(w, dir);
    if (this.steps < 1) return;
    const nx = w.x + dir;
    if (nx < 1 || nx > W - 2) return;
    // Climb a step of up to 3 cells; anything taller blocks.
    let ny = w.y;
    while (solid(this.grid, nx, ny) && ny > w.y - 3) ny--;
    if (solid(this.grid, nx, ny) || solid(this.grid, nx, ny - 2)) return;
    this.steps--;
    w.x = nx;
    this.drop(w, ny);
  }

  jump(dir) {
    const w = this.worms[this.current];
    this.face(w, dir);
    if (this.steps < 8) return;
    // A hop: up 6 and along 6, if nothing is in the way.
    const top = w.y - 6;
    for (let k = 0; k <= 6; k++) {
      for (let y = top - 2; y <= (k ? top : w.y); y++) if (solid(this.grid, w.x + dir * k, y)) return;
    }
    const nx = w.x + dir * 6;
    if (nx < 1 || nx > W - 2) return;
    this.steps -= 8;
    w.x = nx;
    this.drop(w, top);
  }

  /** Let a worm fall from row y to where it rests: hurt by a long fall, drowned in the sea. */
  drop(w, y) {
    const rest = restY(this.grid, w.x, y, this.water);
    if (!Number.isFinite(rest)) {
      w.y = this.water;
      this.kill(w, 'drowned');
      return 0;
    }
    const fall = rest - y;
    w.y = rest;
    const hurt = fall > FALL_SAFE ? (fall - FALL_SAFE) * 2 : 0;
    if (hurt) this.hurt(w, hurt);
    return hurt;
  }

  hurt(w, dmg) {
    w.hp = Math.max(0, w.hp - dmg);
    if (!w.hp) this.kill(w, 'blasted');
  }

  // ---- shooting ----

  fire() {
    const s = this.current;
    const w = this.worms[s];
    const weapon = this.weapon;
    const ox = w.x;
    const oy = w.y - 2;
    const res = weapon === 'shotgun'
      ? blast(this.grid, this.worms, s, ox, oy, this.angle)
      : flight(this.grid, this.worms, s, ox, oy, this.angle, this.power, weapon, this.wind, this.water);
    if (this.uses[w.team][weapon] !== undefined) this.uses[w.team][weapon]--;
    this.shots++;
    this.shot = { id: this.shots, weapon, path: res.path.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]), boom: res.boom, splash: !!res.splash, x: res.x, y: res.y };
    this.pending = res;
    // Points are 2 physics steps apart (the shotgun's two points are instant).
    const ms = weapon === 'shotgun' ? 250 : Math.min(TIMING.maxFlyMs, res.path.length * 2 * DT * 1000);
    this.shot.ms = Math.round(ms);
    this.phase = 'flying';
    this.arm(ms, 'land');
  }

  /** The shot lands: dig the hole, hurt and throw the worms near it, let everyone fall. */
  land() {
    const res = this.pending;
    this.pending = null;
    this.hpBefore = [0, 1].map((t) => this.alive(t).reduce((n, w) => n + w.hp, 0));
    const before = this.worms.map((w) => w.hp);
    const shooter = this.worms[this.current];
    if (res && res.boom && res.x > -50) {
      const wp = WEAPONS[this.shot.weapon];
      const dmg = damageAt(this.worms, res.x, res.y, this.shot.weapon);
      if (this.shot.weapon === 'shotgun' && res.worm >= 0) dmg[res.worm] = Math.max(dmg[res.worm], wp.dmg);
      carve(this.grid, res.x, res.y, wp.r);
      this.ground++;
      this.worms.forEach((w, i) => {
        if (!dmg[i]) return;
        this.hurt(w, dmg[i]);
        if (!w.alive) return;
        // Thrown back, away from the blast.
        const push = Math.round((dmg[i] / wp.dmg) * 6) * (w.x >= res.x ? 1 : -1);
        let x = w.x;
        for (let k = 0; k < Math.abs(push); k++) {
          const nx = x + Math.sign(push);
          if (nx < 0 || nx >= W || solid(this.grid, nx, w.y - 3)) break;
          x = nx;
        }
        w.x = x;
        if (x <= 0 || x >= W - 1) { this.kill(w, 'drowned'); return; }
        let y = w.y - 3;
        while (y > 0 && solid(this.grid, x, y)) y--;
        this.drop(w, y);
      });
    }
    // The ground may have gone from under anyone.
    for (const w of this.worms) if (w.alive) this.drop(w, w.y);
    this.hits = this.worms.map((w, i) => ({ worm: i, dmg: before[i] - w.hp, drowned: !w.alive && w.how === 'drowned' && before[i] > 0 }))
      .filter((h) => h.dmg > 0 || h.drowned);
    const gone = this.hits.filter((h) => !this.worms[h.worm].alive).map((h) => this.worms[h.worm].name);
    const total = this.hits.reduce((n, h) => n + (this.worms[h.worm].team !== shooter.team ? h.dmg : 0), 0);
    this.say(`${shooter.name}'s ${WEAPONS[this.shot.weapon].name.toLowerCase()}: ${total ? total + ' damage' : 'a miss'}${gone.length ? ' · ' + gone.join(', ') + ' out' : ''}`);
    this.phase = 'after';
    this.arm(TIMING.afterMs, 'afterShot');
  }

  afterShot() {
    this.hits = [];
    this.nextTurn();
    this.ctx.update();
  }

  // ---- input ----

  onInput(slot, input) {
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'aim' || slot !== this.side) return;
    const dir = input.dir === -1 || input.dir === 1 ? input.dir : null;
    switch (input.type) {
      case 'walk':
        if (!dir) return;
        this.walk(dir);
        if (!this.worms[this.current].alive) {
          this.say(`${this.worms[this.current].name} walked into the sea`);
          this.hpBefore = null;
          this.phase = 'after';
          this.arm(TIMING.afterMs, 'afterShot');
          return;
        }
        break;
      case 'jump':
        if (!dir) return;
        this.jump(dir);
        if (!this.worms[this.current].alive) {
          this.phase = 'after';
          this.arm(TIMING.afterMs, 'afterShot');
          return;
        }
        break;
      case 'aim':
        if (!this.aim(input)) return;
        break;
      case 'weapon':
        if (!WEAPON_LIST.includes(input.w) || this.uses[this.side][input.w] === 0) return;
        this.weapon = input.w;
        break;
      case 'fire':
        // (A fire can carry the aim with it.)
        if (!this.aim(input)) return;
        this.fire();
        return;
      case 'skip':
        this.say(`${this.worms[this.current].name} sat this one out`);
        this.nextTurn();
        break;
      default:
        return;
    }
    this.ctx.update();
  }

  /** Take an angle (whole degrees 0–180) and power (10–100) from an input, either optional. */
  aim({ angle, power }) {
    if (angle !== undefined && (!Number.isInteger(angle) || angle < 0 || angle > 180)) return false;
    if (power !== undefined && (!Number.isInteger(power) || power < 10 || power > 100)) return false;
    if (angle !== undefined) {
      this.angle = angle;
      const w = this.worms[this.current];
      w.face = angle < 90 ? 1 : angle > 90 ? -1 : w.face;
    }
    if (power !== undefined) this.power = power;
    return true;
  }

  // ---- timers ----

  arm(ms, then, noClock = false) {
    this.clearTimer();
    this.after = then;
    this.due = null;
    if (!noClock) {
      this.due = this.ctx.now() + ms;
      this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
    }
    this.ctx.update();
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  // ---- views ----

  /** The ground as runs per row, worked out again only when it changes. */
  terrain() {
    if (this.runsOf !== this.ground) {
      this.runsOf = this.ground;
      this.runs = runs(this.grid);
    }
    return this.runs;
  }

  view() {
    return {
      phase: this.phase,
      w: W,
      h: H,
      ground: this.ground,
      terrain: this.terrain(),
      water: this.water,
      worms: this.worms.map((w) => ({ team: w.team, name: w.name, x: w.x, y: w.y, hp: w.hp, alive: w.alive, face: w.face })),
      teamHp: [0, 1].map((t) => this.alive(t).reduce((n, w) => n + w.hp, 0)),
      turn: this.side,
      current: this.current,
      turnNo: this.turnNo,
      riseIn: Math.max(0, RISE_AFTER + 1 - this.turnNo),
      wind: this.wind,
      steps: this.steps,
      angle: this.angle,
      power: this.power,
      weapon: this.weapon,
      uses: this.uses.map((u) => ({ ...u })),
      shot: this.shot,
      hits: this.hits,
      log: this.log,
      timed: this.clock,
      timeLeftMs: this.phase === 'aim' && this.due ? Math.max(0, this.due - this.ctx.now()) : 0,
      winner: this.winner,
      reason: this.reason,
    };
  }

  hostView() {
    return { ...this.view(), players: this.ctx.players };
  }

  playerView(slot) {
    return { ...this.view(), you: slot };
  }
}

export default {
  id: 'worm-artillery',
  name: 'Worm Artillery',
  tagline: 'Two teams of worms on a breakable island: aim, mind the wind, and blast the other team into the sea.',
  music: 'action',
  create: (ctx) => new WormArtillery(ctx),
};
