// Gem Swap Duel: Gem Swap for two, side by side, against the clock. You each have a board of gems
// (the same board to start): swap two touching gems to line up three or more of a colour, and they
// pop, the gems above fall and new ones drop in. Chains, and lines of four or five, also drop
// stones on the other's board: grey blocks that won't move or match, until a line pops right next
// to one and cracks it. Most points when time's up wins.
//
// Each board is the solo game's (server/solo/games/gems.js), so lines, falls and scores are the
// same; this file adds the stones, the second board and the clock.

import { settingOf } from './options.js';
import { Gems, SIZE, POINTS } from '../solo/games/gems.js';

export const TIMING = { countdownMs: 3000, tickMs: 1000 };
export const LENGTHS = [90, 60, 120];
export const STONE = 6;
export const MAX_SEND = 5;
/** Stones a board keeps when it has no move left and is dealt again. */
export const MAX_KEPT = 12;

/** A small seeded random (both boards start from the same seed, so they start the same). */
function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const near = (i) => {
  const x = i % SIZE;
  const out = [];
  if (x > 0) out.push(i - 1);
  if (x < SIZE - 1) out.push(i + 1);
  if (i >= SIZE) out.push(i - SIZE);
  if (i < SIZE * (SIZE - 1)) out.push(i + SIZE);
  return out;
};

/** One player's board: the solo game's, plus stones, with its own random stream (saved with it). */
export class Board extends Gems {
  constructor(seed) {
    super({ update() {} });
    this.look = 'classic';
    this.seed = seed;
    this.rng = () => {
      const r = seededRng(this.seed)();
      this.seed = (this.seed + 0x9e3779b9) >>> 0;
      return r;
    };
  }

  /** Lines, as the solo game finds them, but stones never make one. */
  lines(b) {
    return super.lines(b.map((g) => (g === STONE ? null : g)));
  }

  hasMove(b) {
    for (let i = 0; i < SIZE * SIZE; i++) {
      for (const j of [i + 1, i + SIZE]) {
        if (j >= SIZE * SIZE || !this.adjacent(i, j) || b[i] === STONE || b[j] === STONE) continue;
        const t = b.slice();
        [t[i], t[j]] = [t[j], t[i]];
        if (this.lines(t).length) return true;
      }
    }
    return false;
  }

  /** As the solo game's, but a stone next to a popped gem cracks and goes too. Also counts what to send. */
  resolve() {
    const steps = [];
    this.sending = 0;
    for (let chain = 1; ; chain++) {
      const lines = this.lines(this.board);
      if (!lines.length) break;
      const cleared = new Set();
      for (const run of lines) {
        run.forEach((i) => cleared.add(i));
        this.biggest = Math.max(this.biggest, run.length);
        if (run.length === 4) { this.score += POINTS.four * chain; this.sending += 1; }
        if (run.length >= 5) { this.score += POINTS.five * chain; this.sending += 2; }
      }
      this.score += cleared.size * POINTS.gem * chain;
      if (chain > 1) this.sending += 1;
      for (const i of [...cleared]) for (const j of near(i)) if (this.board[j] === STONE) cleared.add(j);
      this.bestChain = Math.max(this.bestChain, chain);
      for (const i of cleared) this.board[i] = null;
      for (let x = 0; x < SIZE; x++) {
        const col = [];
        for (let y = SIZE - 1; y >= 0; y--) if (this.board[y * SIZE + x] !== null) col.push(this.board[y * SIZE + x]);
        for (let y = SIZE - 1, k = 0; y >= 0; y--, k++) this.board[y * SIZE + x] = k < col.length ? col[k] : this.rand();
      }
      steps.push({ cleared: [...cleared], board: this.board.slice(), chain });
    }
    return steps;
  }

  /** A swap; returns how many stones it sends (or -1: it made no line). */
  play(a, b) {
    if (!this.adjacent(a, b) || this.board[a] === STONE || this.board[b] === STONE) return -1;
    const t = this.board.slice();
    [t[a], t[b]] = [t[b], t[a]];
    if (!this.lines(t).length) {
      this.nope++;
      this.last = { a, b, nope: true, steps: [] };
      return -1;
    }
    this.board = t;
    this.swaps++;
    this.last = { a, b, steps: this.resolve(), n: this.swaps };
    this.unstick();
    return Math.min(MAX_SEND, this.sending);
  }

  /** No move left: a fresh board, with the stones back in (no more than MAX_KEPT of them). */
  unstick() {
    if (this.hasMove(this.board)) return;
    let stones = Math.min(MAX_KEPT, this.board.filter((g) => g === STONE).length);
    for (let tries = 0; ; tries++) {
      this.board = this.freshBoard();
      this.drop(stones);
      if (this.hasMove(this.board)) break;
      if (tries % 5 === 4) stones = Math.max(0, stones - 2); // (fewer, if they keep blocking every move)
    }
    this.reshuffles++;
  }

  /** `n` stones land in random spots, as high up the board as there's room. Returns the cells. */
  drop(n) {
    const cells = [];
    for (let k = 0; k < n; k++) {
      const free = [];
      for (let i = 0; i < SIZE * SIZE && !free.length; i += SIZE) {
        // the highest row with a gem left in it (the top three rows count as one, to spread them)
        const rows = i === 0 ? 3 : 1;
        for (let j = i; j < Math.min(SIZE * SIZE, i + rows * SIZE); j++) if (this.board[j] !== STONE) free.push(j);
        if (rows === 3) i += 2 * SIZE;
      }
      if (!free.length) break;
      const at = free[Math.floor(this.rng() * free.length)];
      this.board[at] = STONE;
      cells.push(at);
    }
    return cells;
  }
}

export class GemSwapDuel {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const secs = settingOf(ctx, 'time', 90);
    this.secs = LENGTHS.includes(secs) ? secs : 90;
    this.timer = null;
  }

  start() {
    const seed = Math.floor(this.rng() * 2 ** 31);
    this.boards = [new Board(seed), new Board(seed)];
    for (const b of this.boards) b.start();
    this.sent = [0, 0];
    this.incoming = [null, null]; // the last stones that landed on each board: { n, cells }
    this.winner = null;
    this.endsAt = null;
    this.runPhase('countdown', TIMING.countdownMs, 'play');
  }

  runPhase(phase, ms, then) {
    this.clearTimer();
    this.phase = phase;
    this.after = then;
    this.due = this.ctx.now() + ms;
    this.ctx.update();
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    this.due += downMs;
    if (this.endsAt) this.endsAt += downMs;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, Math.max(0, this.due - this.ctx.now()));
  }

  play() {
    this.endsAt = this.ctx.now() + this.secs * 1000;
    this.tick();
  }

  /** Once a second while playing (the clock on the screens), until time's up. */
  tick() {
    const left = this.endsAt - this.ctx.now();
    if (left <= 0) return this.finish();
    this.runPhase('play', Math.min(TIMING.tickMs, left), 'tick');
  }

  finish() {
    this.clearTimer();
    const [a, b] = this.boards.map((x) => x.score);
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.after = null;
    this.ctx.update();
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'swap' || this.phase !== 'play') return;
    const { a, b } = input;
    if (![a, b].every((i) => Number.isInteger(i) && i >= 0 && i < SIZE * SIZE)) return;
    const send = this.boards[slot].play(a, b);
    if (send > 0) {
      this.sent[slot] += send;
      const them = this.boards[1 - slot];
      const cells = them.drop(send);
      them.unstick();
      const n = (this.incoming[1 - slot] ? this.incoming[1 - slot].n : 0) + 1;
      this.incoming[1 - slot] = { n, cells };
    }
    this.ctx.update();
  }

  boardView(s) {
    const b = this.boards[s];
    return {
      look: b.look, size: SIZE, board: b.board, last: b.last, nope: b.nope, swaps: b.swaps,
      score: b.score, sent: this.sent[s], incoming: this.incoming[s], bestChain: b.bestChain,
    };
  }

  view() {
    return {
      phase: this.phase,
      boards: [0, 1].map((s) => this.boardView(s)),
      secs: this.secs,
      leftMs: this.phase === 'play' ? Math.max(0, this.endsAt - this.ctx.now()) : this.phase === 'countdown' ? this.secs * 1000 : 0,
      countdown: this.phase === 'countdown' ? Math.max(1, Math.ceil((this.due - this.ctx.now()) / 1000)) : 0,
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
  id: 'gem-swap-duel',
  name: 'Gem Swap Duel',
  tagline: 'Gem Swap side by side against the clock. Chains drop stones on your rival\'s board.',
  create: (ctx) => new GemSwapDuel(ctx),
};
