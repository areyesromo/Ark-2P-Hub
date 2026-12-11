// Numbers Round. Six numbers and a target from 101 to 999. Each round one of you picks how many big
// numbers (25, 50, 75, 100) to take, the rest are small (1 to 10), and then you both work on your own
// phones: combine two numbers with + − × ÷ and the answer takes their place, as often as you like.
// Only whole, positive answers. Your result is whichever of your numbers is closest to the target
// when you press Done (or the time's up). The closer of you scores: 10 for spot on, 7 for 5 or less
// away, 5 for 10 or less, nothing further out (level: both score). Most points after the rounds wins.
// The target can always be reached exactly, and the reveal shows one way.

import { settingOf } from './options.js';

export const TIMING = { pickMs: 15000, playMs: 45000, revealMs: 9000 };
export const BIG = [25, 50, 75, 100];
const OPS = ['+', '-', '*', '/'];

/** a op b, or null when it isn't a whole positive number. */
export function apply(a, b, op) {
  if (op === '+') return a + b;
  if (op === '-') return a > b ? a - b : null;
  if (op === '*') return a * b;
  if (op === '/') return b > 0 && a % b === 0 ? a / b : null;
  return null;
}

/**
 * Every value each group of the numbers can make: reach[mask] is a Map from value to how
 * (a leaf { v, i } or { v, op, l, r }). A group's values come from splitting it in two.
 */
export function reachable(nums) {
  const n = nums.length;
  const reach = Array(1 << n);
  for (let i = 0; i < n; i++) reach[1 << i] = new Map([[nums[i], { v: nums[i], i }]]);
  const order = [];
  for (let m = 1; m < 1 << n; m++) if (m & (m - 1)) order.push(m);
  order.sort((a, b) => bits(a) - bits(b));
  for (const mask of order) {
    const out = new Map();
    for (let sub = (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask) {
      const other = mask ^ sub;
      if (sub < other) continue; // each split once
      for (const x of reach[sub].values()) {
        for (const y of reach[other].values()) {
          const [big, small] = x.v >= y.v ? [x, y] : [y, x];
          for (const op of OPS) {
            if ((op === '*' || op === '/') && small.v === 1) continue; // ×1 and ÷1 change nothing
            const v = apply(big.v, small.v, op);
            if (v === null || out.has(v)) continue;
            out.set(v, { v, op, l: big, r: small });
          }
        }
      }
    }
    reach[mask] = out;
  }
  return reach;
}

function bits(m) {
  let c = 0;
  for (; m; m &= m - 1) c++;
  return c;
}

const SIGN = { '+': '+', '-': '−', '*': '×', '/': '÷' };

/** A way written out, with only the brackets it needs: "(75 + 25) × 4 − 1". */
export function written(node, parent = null, right = false) {
  if (node.op === undefined) return String(node.v);
  const s = written(node.l, node.op, false) + ' ' + SIGN[node.op] + ' ' + written(node.r, node.op, true);
  if (!parent) return s;
  const prec = (op) => (op === '+' || op === '-' ? 1 : 2);
  const need = prec(node.op) < prec(parent) || (right && prec(node.op) === prec(parent) && (parent === '-' || parent === '/'));
  return need ? '(' + s + ')' : s;
}

/** The steps of a way, in order: [{ a, b, op, r }] (values, not places). */
export function stepsOf(node, out = []) {
  if (node.op === undefined) return out;
  stepsOf(node.l, out);
  stepsOf(node.r, out);
  out.push({ a: node.l.v, b: node.r.v, op: node.op, r: node.v });
  return out;
}

export function pointsFor(off) {
  if (off === 0) return 10;
  if (off <= 5) return 7;
  if (off <= 10) return 5;
  return 0;
}

export class NumbersRound {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const rounds = settingOf(ctx, 'rounds', 5);
    this.rounds = [3, 5, 7].includes(rounds) ? rounds : 5;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.scores = [0, 0];
    this.round = 0;
    this.winner = null;
    this.log = [];
    this.nextRound();
  }

  nextRound() {
    this.round++;
    this.chooser = (this.round - 1) % 2;
    this.numbers = null;
    this.target = null;
    this.result = null;
    this.phase = 'pick';
    // The pick has its own clock even with the timer off, so a game never stalls on it.
    this.arm(TIMING.pickMs, 'pickTimeUp');
  }

  pickTimeUp() {
    this.deal(2);
  }

  deal(big) {
    const bigs = BIG.slice();
    const smalls = [];
    for (let n = 1; n <= 10; n++) smalls.push(n, n);
    const take = (arr) => arr.splice(Math.floor(this.rng() * arr.length), 1)[0];
    this.numbers = [];
    for (let k = 0; k < big; k++) this.numbers.push(take(bigs));
    while (this.numbers.length < 6) this.numbers.push(take(smalls));
    this.big = big;
    // A target that can be hit exactly (nearly every one can), and a way to hit it.
    const all = reachable(this.numbers)[63];
    const hits = [...all.keys()].filter((v) => v >= 101 && v <= 999);
    this.target = hits.length ? hits[Math.floor(this.rng() * hits.length)] : 101 + Math.floor(this.rng() * 899);
    const way = all.get(this.target);
    this.way = way ? written(way) : null;
    this.tiles = [this.numbers.slice(), this.numbers.slice()];
    this.history = [[], []];
    this.steps = [[], []];
    this.done = [false, false];
    this.startedAt = this.ctx.now();
    this.phase = 'play';
    this.arm(TIMING.playMs, 'playTimeUp');
  }

  /** Your result: the number on your board closest to the target. */
  best(s) {
    let best = this.tiles[s][0];
    for (const v of this.tiles[s]) if (Math.abs(v - this.target) < Math.abs(best - this.target)) best = v;
    return best;
  }

  playTimeUp() {
    this.reveal();
  }

  reveal() {
    const vals = [this.best(0), this.best(1)];
    const off = vals.map((v) => Math.abs(v - this.target));
    const closest = Math.min(off[0], off[1]);
    const pts = off.map((o) => (o === closest ? pointsFor(o) : 0));
    pts.forEach((p, s) => { this.scores[s] += p; });
    this.result = { values: vals, off, points: pts, steps: this.steps, way: this.way };
    this.log.push({ target: this.target, values: vals, points: pts });
    this.phase = 'reveal';
    this.arm(TIMING.revealMs, 'afterReveal');
  }

  afterReveal() {
    if (this.round < this.rounds) return this.nextRound();
    const [a, b] = this.scores;
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.clearTimer();
    this.ctx.update();
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.ctx.update();
    if (!this.clock && then === 'playTimeUp') return;
    this.due = this.ctx.now() + ms;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    if (this.startedAt) this.startedAt += downMs;
    if (!this.clock && this.after === 'playTimeUp') return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase === 'pick') {
      if (input.type !== 'big' || slot !== this.chooser) return;
      if (!Number.isInteger(input.n) || input.n < 0 || input.n > 4) return;
      return this.deal(input.n);
    }
    if (this.phase !== 'play' || this.done[slot]) return;
    const tiles = this.tiles[slot];
    if (input.type === 'op') {
      const { a, b, op } = input;
      if (!Number.isInteger(a) || !Number.isInteger(b) || a === b || a < 0 || b < 0 || a >= tiles.length || b >= tiles.length) return;
      if (!OPS.includes(op)) return;
      const r = apply(tiles[a], tiles[b], op);
      if (r === null) return;
      this.history[slot].push(tiles.slice());
      this.steps[slot].push({ a: tiles[a], b: tiles[b], op, r });
      this.tiles[slot] = tiles.filter((_, i) => i !== a && i !== b).concat(r);
      return this.ctx.update();
    }
    if (input.type === 'undo' || input.type === 'reset') {
      if (!this.history[slot].length) return;
      if (input.type === 'reset') {
        this.tiles[slot] = this.history[slot][0];
        this.history[slot] = [];
        this.steps[slot] = [];
      } else {
        this.tiles[slot] = this.history[slot].pop();
        this.steps[slot].pop();
      }
      return this.ctx.update();
    }
    if (input.type === 'done') {
      this.done[slot] = true;
      if (this.done[0] && this.done[1]) return this.reveal();
      this.ctx.update();
    }
  }

  view() {
    const now = this.ctx.now();
    return {
      phase: this.phase,
      round: this.round,
      rounds: this.rounds,
      chooser: this.chooser,
      numbers: this.numbers,
      target: this.target,
      done: this.done || [false, false],
      // How many sums each has done so far (not which).
      stepCount: this.steps && this.phase === 'play' ? this.steps.map((x) => x.length) : [0, 0],
      scores: this.scores,
      timed: this.clock,
      // The pick always has a clock; the working time only with the timer on.
      timeLeftMs: this.timer && this.due ? Math.max(0, this.due - now) : 0,
      result: this.result,
      log: this.log,
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    const v = this.view();
    if (this.phase === 'play' || this.phase === 'reveal') {
      // Your own working; the other's stays hidden until the reveal (it's in result then).
      Object.assign(v, { tiles: this.tiles[slot], steps: this.steps[slot], best: this.best(slot) });
    }
    return Object.assign(v, { you: slot });
  }
}

export default {
  id: 'numbers-round',
  phoneOnly: true, // (your working is your own until the reveal)
  music: 'thinking',
  name: 'Numbers Round',
  tagline: 'Six numbers, one target: add, take away, times and divide your way to it. Closer scores.',
  create: (ctx) => new NumbersRound(ctx),
};
