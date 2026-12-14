// Heist: co-op, one of you sneaks in, the other hacks the building. Grab the loot and get out.
//
// The thief has the floor plan (walls, doors, the vault, the way out) but sees guards and cameras
// only close by, round no corners (the TV shows what the thief sees). The hacker sees everything:
// every guard and where it's heading, every camera and where it's looking. Time moves only when the
// thief does: each step (or wait) is a tick, and on each tick every guard takes a step round its beat
// and the cameras turn every third tick.
//
// The thief can't open doors: the hacker does, with power (2 for a door, 4 for a vault door), and can
// loop a camera so it sees nothing for 8 ticks (3 power). Power builds up by 1 a tick, to 8. The
// hacker can also drop markers on the thief's map: ➜ go here, ✋ wait, ⚠ danger.
//
// A guard catches the thief if the thief is in front of it (up to 4 cells, in a straight line, till
// a wall or a shut door) or right beside it: the job's over. A camera that sees the thief sounds an
// alarm; the third alarm locks the building down. Step on the loot to take it, then reach the way
// out. Stars: 2 for getting out with it, 3 with no alarm. At sunrise (200 ticks) the job's off.

import { settingOf } from './options.js';
import { MAPS, MAP_LIST } from './heist-maps.js';

export const SIGHT = 4; // how far a guard sees ahead
export const SEE = 5; // how far the thief sees
export const CAM_RANGE = 5;
export const COST = { door: 2, vault: 4, loop: 3 };
export const POWER = { start: 4, max: 8 };
export const LOOP_TICKS = 8;
export const MAX_ALARMS = 3;
export const SUNRISE = 200;
export const PING_TICKS = 8;
export const PINGS = 3;
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left

/** The plan of a building: the grid, what's where, and each guard's beat as a list of cells. */
export function plan(key) {
  const m = MAPS[key];
  const h = m.rows.length;
  const w = m.rows[0].length;
  const cell = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? '#' : m.rows[y][x]);
  const find = (ch) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m.rows[y][x] === ch) return [x, y];
    return null;
  };
  const doors = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ('DV'.includes(m.rows[y][x])) doors.push({ x, y, vault: m.rows[y][x] === 'V' });
  // A guard's beat: the shortest walk between its waypoints, round and back to the first.
  const walk = (a, b) => {
    const prev = new Map([[a.join(), null]]);
    const queue = [a];
    while (queue.length) {
      const c = queue.shift();
      if (c[0] === b[0] && c[1] === b[1]) break;
      for (const [dx, dy] of DIRS) {
        const n = [c[0] + dx, c[1] + dy];
        if (cell(...n) === '#' || cell(...n) === 'E' || prev.has(n.join())) continue;
        prev.set(n.join(), c);
        queue.push(n);
      }
    }
    const path = [];
    for (let c = b; c && !(c[0] === a[0] && c[1] === a[1]); c = prev.get(c.join())) path.unshift(c);
    return path;
  };
  const beats = m.guards.map((pts) => {
    const route = [];
    pts.forEach((p, i) => route.push(...walk(p, pts[(i + 1) % pts.length])));
    return route;
  });
  return { key, name: m.name, rows: m.rows, w, h, cell, start: find('S'), exit: find('E'), loot: find('$'), doors, beats, cameras: m.cameras };
}

export class Heist {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const key = settingOf(ctx, 'map', 'bank');
    this.mapKey = MAP_LIST.includes(key) ? key : 'bank';
    const who = settingOf(ctx, 'thief', 1);
    this.thiefSlot = who === 2 ? 1 : 0;
  }

  start() {
    this.map = plan(this.mapKey);
    this.pos = this.map.start.slice();
    this.open = this.map.doors.map(() => false);
    // Guards start spread round their beats.
    this.guards = this.map.beats.map((beat, i) => ({ step: Math.floor((beat.length * i) / 3) % beat.length }));
    this.loops = this.map.cameras.map(() => 0); // ticks of loop left
    this.camWait = this.map.cameras.map(() => 0); // a camera that has just sounded the alarm waits a bit
    this.tick = 0;
    this.power = POWER.start;
    this.alarms = 0;
    this.loot = false;
    this.pings = [];
    this.seen = null; // what caught the thief: { kind: 'guard' | 'camera', i }
    this.flash = null; // the last camera to spot the thief: { i, tick }
    this.phase = 'play';
    this.reason = null;
    this.stars = 0;
    this.ctx.update();
  }

  get hackerSlot() {
    return 1 - this.thiefSlot;
  }

  // ---- the building ----

  doorAt(x, y) {
    return this.map.doors.findIndex((d) => d.x === x && d.y === y);
  }

  /** Can you walk (or see) through this cell? Walls and shut doors block. */
  clear(x, y) {
    const c = this.map.cell(x, y);
    if (c === '#') return false;
    if (c === 'D' || c === 'V') return this.open[this.doorAt(x, y)];
    return true;
  }

  guardAt(i, step = this.guards[i].step) {
    const beat = this.map.beats[i];
    return beat[((step % beat.length) + beat.length) % beat.length];
  }

  /** Which way a guard faces: towards its next cell. */
  guardFacing(i, step = this.guards[i].step) {
    const a = this.guardAt(i, step);
    const b = this.guardAt(i, step + 1);
    return DIRS.findIndex(([dx, dy]) => dx === Math.sign(b[0] - a[0]) && dy === Math.sign(b[1] - a[1]));
  }

  /** Does a guard standing at g facing d see (or hear) the cell p? */
  guardSees(g, d, p) {
    if (Math.abs(g[0] - p[0]) + Math.abs(g[1] - p[1]) <= 1) return true;
    if (d < 0) return false;
    const [dx, dy] = DIRS[d];
    for (let k = 1; k <= SIGHT; k++) {
      const x = g[0] + dx * k;
      const y = g[1] + dy * k;
      if (!this.clear(x, y)) return false;
      if (x === p[0] && y === p[1]) return true;
    }
    return false;
  }

  camFacing(i, tick = this.tick) {
    const dirs = this.map.cameras[i].dirs;
    return dirs[Math.floor(tick / 3) % dirs.length];
  }

  /** A clear straight line between two cells (for the cameras and the thief's eyes). */
  lineClear(a, b) {
    const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    for (let k = 1; k < n; k++) {
      const x = Math.round(a[0] + ((b[0] - a[0]) * k) / n);
      const y = Math.round(a[1] + ((b[1] - a[1]) * k) / n);
      if (!this.clear(x, y)) return false;
    }
    return true;
  }

  /** Does camera i (facing d) see the cell p? A cone of 90 degrees, 5 cells deep. */
  camSees(i, p, d = this.camFacing(i)) {
    const c = this.map.cameras[i];
    const [dx, dy] = DIRS[d];
    const fwd = (p[0] - c.x) * dx + (p[1] - c.y) * dy;
    const side = Math.abs((p[0] - c.x) * dy - (p[1] - c.y) * dx);
    return fwd >= 1 && fwd <= CAM_RANGE && side <= fwd && this.lineClear([c.x, c.y], p);
  }

  /** What the thief can see from where it stands: within 5 cells, round no corners. */
  inView(p) {
    return Math.abs(p[0] - this.pos[0]) <= SEE && Math.abs(p[1] - this.pos[1]) <= SEE && this.lineClear(this.pos, p);
  }

  // ---- a tick ----

  move(dir) {
    const [dx, dy] = DIRS[dir];
    const x = this.pos[0] + dx;
    const y = this.pos[1] + dy;
    if (!this.clear(x, y)) return false;
    this.pos = [x, y];
    if (this.map.loot && x === this.map.loot[0] && y === this.map.loot[1]) this.loot = true;
    this.pings = this.pings.filter((p) => !(p.kind === 'go' && p.x === x && p.y === y));
    if (this.loot && x === this.map.exit[0] && y === this.map.exit[1]) {
      this.finish('escaped');
      return true;
    }
    // Walking into a guard's view (before it moves on) counts.
    if (this.caught()) return true;
    this.advance();
    return true;
  }

  advance() {
    this.tick++;
    this.guards.forEach((g) => { g.step++; });
    this.loops = this.loops.map((n) => Math.max(0, n - 1));
    this.camWait = this.camWait.map((n) => Math.max(0, n - 1));
    this.power = Math.min(POWER.max, this.power + 1);
    this.pings = this.pings.filter((p) => this.tick - p.tick < PING_TICKS);
    if (this.caught()) return;
    // The cameras.
    this.map.cameras.forEach((c, i) => {
      if (this.phase !== 'play' || this.loops[i] || this.camWait[i] || !this.camSees(i, this.pos)) return;
      this.alarms++;
      this.camWait[i] = 4;
      this.flash = { i, tick: this.tick };
      if (this.alarms >= MAX_ALARMS) this.finish('lockdown');
    });
    if (this.phase === 'play' && this.tick >= SUNRISE) this.finish('sunrise');
  }

  caught() {
    for (let i = 0; i < this.guards.length; i++) {
      if (this.guardSees(this.guardAt(i), this.guardFacing(i), this.pos)) {
        this.seen = { kind: 'guard', i };
        this.finish('caught');
        return true;
      }
    }
    return false;
  }

  finish(reason) {
    this.phase = 'over';
    this.reason = reason;
    this.stars = reason === 'escaped' ? (this.alarms ? 2 : 3) : 0;
  }

  // ---- input ----

  onInput(slot, input) {
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'play') return;
    const cellOk = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < this.map.w && y < this.map.h;
    if (slot === this.thiefSlot) {
      if (input.type === 'move') {
        if (!Number.isInteger(input.dir) || input.dir < 0 || input.dir > 3 || !this.move(input.dir)) return;
      } else if (input.type === 'wait') {
        this.advance();
      } else return;
    } else {
      if (input.type === 'open') {
        if (!cellOk(input.x, input.y)) return;
        const d = this.doorAt(input.x, input.y);
        if (d < 0 || this.open[d]) return;
        const cost = this.map.doors[d].vault ? COST.vault : COST.door;
        if (this.power < cost) return;
        this.power -= cost;
        this.open[d] = true;
      } else if (input.type === 'loop') {
        const i = input.cam;
        if (!Number.isInteger(i) || i < 0 || i >= this.map.cameras.length || this.loops[i] || this.power < COST.loop) return;
        this.power -= COST.loop;
        this.loops[i] = LOOP_TICKS;
      } else if (input.type === 'ping') {
        if (!cellOk(input.x, input.y) || !['go', 'wait', 'danger'].includes(input.kind) || this.map.cell(input.x, input.y) === '#') return;
        this.pings = [...this.pings.filter((p) => !(p.x === input.x && p.y === input.y)), { x: input.x, y: input.y, kind: input.kind, tick: this.tick }].slice(-PINGS);
      } else if (input.type === 'unping') {
        this.pings = [];
      } else return;
    }
    this.ctx.update();
  }

  // ---- views ----

  guardView(i, all) {
    const [x, y] = this.guardAt(i);
    const g = { i, x, y, face: this.guardFacing(i) };
    if (all) {
      g.next = [1, 2, 3, 4].map((k) => this.guardAt(i, this.guards[i].step + k));
      // (the hacker has the guards' rotas: the whole beat, and where on it each guard is)
      g.beat = this.map.beats[i];
      g.step = this.guards[i].step % this.map.beats[i].length;
    }
    return g;
  }

  camView(i, all) {
    const c = this.map.cameras[i];
    const v = { i, x: c.x, y: c.y, face: this.camFacing(i), looped: this.loops[i] };
    if (all) v.dirs = c.dirs;
    return v;
  }

  /** The thief's side (and the TV's): the plan, and the guards and cameras in sight only. */
  view(all) {
    const over = this.phase === 'over';
    return {
      phase: this.phase,
      reason: this.reason,
      map: this.map.name,
      rows: this.map.rows,
      w: this.map.w,
      h: this.map.h,
      open: this.open.slice(),
      doors: this.map.doors,
      pos: this.pos.slice(),
      exit: this.map.exit,
      lootAt: this.map.loot,
      loot: this.loot,
      tick: this.tick,
      sunrise: SUNRISE,
      power: this.power,
      maxPower: POWER.max,
      cost: COST,
      alarms: this.alarms,
      maxAlarms: MAX_ALARMS,
      flash: this.flash,
      pings: this.pings.map((p) => ({ x: p.x, y: p.y, kind: p.kind })),
      // (at the end everyone sees the whole building)
      guards: this.guards.map((_, i) => i).filter((i) => all || over || this.inView(this.guardAt(i))).map((i) => this.guardView(i, all || over)),
      cameras: this.map.cameras.map((_, i) => i).filter((i) => all || over || this.inView([this.map.cameras[i].x, this.map.cameras[i].y])).map((i) => this.camView(i, all || over)),
      seenBy: this.seen,
      all: !!all || over,
      thief: this.thiefSlot,
      hacker: this.hackerSlot,
      // For the room's history (a co-op game: the team's stars).
      stars: over ? this.stars : 0,
      maxStars: 3,
      winner: null,
    };
  }

  hostView() {
    return { ...this.view(false), players: this.ctx.players };
  }

  playerView(slot) {
    return { ...this.view(slot === this.hackerSlot), you: slot };
  }
}

export default {
  id: 'heist',
  name: 'Heist',
  tagline: 'Co-op: one sneaks through the building, the other sees every guard and camera and opens the doors. Talk your way in and out.',
  category: 'casual',
  phoneOnly: true, // (the hacker's phone shows what the thief and the TV mustn't)
  music: 'sneaky',
  create: (ctx) => new Heist(ctx),
};
