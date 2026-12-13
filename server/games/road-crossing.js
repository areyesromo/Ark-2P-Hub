// Road Crossing Race: both frogs hop across the same busy road and the same river at once. Cars
// squash you, the water drowns you, and a log carries you along (ride it off the side and you're
// lost too): any of those sends you back to the start after a moment. Reach the far bank to score
// a crossing and start again from the bottom. First to 5 crossings wins (or the most when the
// clock runs out). The traffic gets a little quicker with every crossing, whoever makes it.
//
// The lanes move on a clock of their own (`t`, which runs faster as the pace goes up), so the
// screens can keep them moving smoothly between updates. The duel twin of solo Road Hopper.

import { settingOf } from './options.js';

export const W = 15; // columns
export const H = 13; // rows: 0 is the far bank, 12 the start
export const RIVER = [1, 2, 3, 4, 5];
export const VERGE = 6;
export const ROAD = [7, 8, 9, 10, 11];
export const STARTS = [4, 10]; // each frog's column on the start row
export const START_ROW = 12;
export const WRAP = W + 6; // things drive off one side and come back on the other, out of sight for a moment
export const TIMING = { countdownMs: 3000, tickMs: 50, sendEvery: 3, deadMs: 1100, hopMs: 110, matchMs: 180000, crossMs: 700 };
export const PACE = { start: 1, perCrossing: 0.05, max: 1.6 };
export const TARGETS = [5, 3, 7];
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export class RoadCrossing {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.target = settingOf(ctx, 'target', TARGETS[0]);
    this.timer = null;
  }

  start() {
    this.crossings = [0, 0];
    this.winner = null;
    this.makeLanes();
    this.t = 0;
    this.pace = PACE.start;
    this.frogs = STARTS.map((x) => ({ x, row: START_ROW, state: 'ok', until: 0, hopAt: -Infinity, deaths: 0, death: null, cross: null }));
    this.ticks = 0;
    this.phase = 'countdown';
    this.phaseEnds = this.ctx.now() + TIMING.countdownMs;
    this.arm('countStep', 1000);
    this.ctx.update();
  }

  /** A river of logs and a road of cars and trucks, each lane its own way and speed. */
  makeLanes() {
    this.lanes = [];
    RIVER.forEach((row, i) => {
      const len = 2 + Math.floor(this.rng() * 3); // logs of 2 to 4
      this.lanes.push(this.lane(row, 'river', i % 2 ? 1 : -1, 0.9 + this.rng() * 1.0, len, len + 2 + Math.floor(this.rng() * 3)));
    });
    ROAD.forEach((row, i) => {
      const len = i === 1 || i === 3 ? 2 : 1; // trucks on two lanes, cars on the rest
      this.lanes.push(this.lane(row, 'road', i % 2 ? 1 : -1, 1 + this.rng() * 1.5, len, len + 3 + Math.floor(this.rng() * 4)));
    });
  }

  /** A lane of things len long, about every `every` cells, starting at a random offset. */
  lane(row, kind, dir, speed, len, every) {
    const objs = [];
    const offset = this.rng() * every;
    for (let x = 0; x + len <= WRAP; x += every) objs.push(Math.round(((x + offset) % WRAP) * 100) / 100);
    return { row, kind, dir, speed: Math.round(speed * 100) / 100, len, objs };
  }

  arm(method, ms) {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = this.ctx.setTimeout(() => {
      this.timer = null;
      this[method]();
    }, ms);
  }

  countStep() {
    const left = this.phaseEnds - this.ctx.now();
    if (left > 0) {
      this.ctx.update();
      return this.arm('countStep', Math.min(1000, left));
    }
    this.phase = 'play';
    this.phaseEnds = this.ctx.now() + TIMING.matchMs;
    this.lastTick = this.ctx.now();
    this.ctx.update();
    this.arm('tick', TIMING.tickMs);
  }

  laneAt(row) {
    return this.lanes.find((l) => l.row === row) || null;
  }

  tick() {
    const now = this.ctx.now();
    const dt = (now - this.lastTick) / 1000;
    this.lastTick = now;
    this.t += dt * this.pace;
    let changed = false;
    this.frogs.forEach((f, slot) => {
      if (f.state === 'dead') {
        if (now >= f.until) {
          f.state = 'ok';
          f.x = STARTS[slot];
          f.row = START_ROW;
          changed = true;
        }
        return;
      }
      const lane = this.laneAt(f.row);
      if (lane && lane.kind === 'river') f.x += lane.dir * lane.speed * this.pace * dt; // carried by the log
      if (this.check(slot)) changed = true;
    });
    if (now >= this.phaseEnds) return this.finish();
    this.ticks++;
    if (changed || this.ticks % TIMING.sendEvery === 0) this.ctx.update();
    this.arm('tick', TIMING.tickMs);
  }

  /** Where a lane's things are at lane-clock `t`: their left edges (the lane runs -3 to W + 3). */
  static positions(lane, t) {
    return lane.objs.map((x0) => ((((x0 + lane.dir * lane.speed * t) % WRAP) + WRAP) % WRAP) - 3);
  }

  /** What's under a frog: a car hits it, the water drowns it, the edge loses it. True if it died. */
  check(slot) {
    const f = this.frogs[slot];
    const lane = this.laneAt(f.row);
    if (!lane) return false;
    if (f.x < -0.4 || f.x > W - 0.6) return this.die(slot, 'edge');
    const over = RoadCrossing.positions(lane, this.t).some((x) => f.x + 0.8 > x && f.x + 0.2 < x + lane.len);
    if (lane.kind === 'road' && over) return this.die(slot, 'car');
    if (lane.kind === 'river' && !over) return this.die(slot, 'water');
    return false;
  }

  die(slot, how) {
    const f = this.frogs[slot];
    f.deaths++;
    f.death = { how, x: Math.round(f.x * 100) / 100, row: f.row, n: f.deaths };
    f.state = 'dead';
    f.until = this.ctx.now() + TIMING.deadMs;
    return true;
  }

  hop(slot, dir) {
    const f = this.frogs[slot];
    const now = this.ctx.now();
    if (f.state !== 'ok' || now - f.hopAt < TIMING.hopMs) return;
    const [dx, dy] = DIRS[dir];
    const row = f.row + dy;
    if (row < 0 || row > START_ROW) return;
    // Hops land on whole cells, so riding a log and hopping off lines up again.
    const x = dy ? Math.round(f.x) : Math.round(f.x) + dx;
    if (x < 0 || x > W - 1) return;
    f.x = x;
    f.row = row;
    f.hopAt = now;
    if (row === 0) return this.crossed(slot);
    this.check(slot);
  }

  crossed(slot) {
    const f = this.frogs[slot];
    this.crossings[slot]++;
    f.cross = { n: this.crossings[slot], x: f.x };
    this.pace = Math.min(PACE.max, this.pace + PACE.perCrossing);
    if (this.crossings[slot] >= this.target) return this.finish();
    f.x = STARTS[slot];
    f.row = START_ROW;
  }

  finish() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
    const [a, b] = this.crossings;
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.ctx.update();
  }

  onInput(slot, input) {
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'hop' || this.phase !== 'play' || !Object.hasOwn(DIRS, input.dir)) return;
    this.hop(slot, input.dir);
    this.ctx.update();
  }

  view() {
    return {
      phase: this.phase,
      w: W,
      h: H,
      verge: VERGE,
      wrap: WRAP,
      lanes: this.lanes,
      t: Math.round(this.t * 1000) / 1000,
      pace: this.pace,
      frogs: this.frogs.map((f) => ({ x: Math.round(f.x * 100) / 100, row: f.row, state: f.state, death: f.death, cross: f.cross })),
      starts: STARTS,
      crossings: this.crossings,
      target: this.target,
      leftMs: this.phase === 'play' ? Math.max(0, this.phaseEnds - this.ctx.now()) : this.phase === 'countdown' ? TIMING.matchMs : 0,
      countdown: this.phase === 'countdown' ? Math.max(0, Math.ceil((this.phaseEnds - this.ctx.now()) / 1000)) : 0,
      winner: this.winner,
    };
  }

  hostView() {
    return { ...this.view(), players: this.ctx.players };
  }

  // Nothing is hidden: the phone shows the whole field too.
  playerView(slot) {
    return { ...this.view(), you: slot };
  }
}

export default {
  id: 'road-crossing',
  handheld: true, // the phone shows the whole field too
  music: 'action',
  name: 'Road Crossing Race',
  tagline: 'Both frogs, one busy road and one river. First across five times wins.',
  create: (ctx) => new RoadCrossing(ctx),
};
