// Bubble Duel: Bubble Shooter for two, side by side, at the same time. You each have a board of
// coloured bubbles (the same board to start) and a launcher: aim, fire, and three or more of a
// colour together pop. Whatever's left hanging from nothing falls, and every bubble you drop lands
// on the other's board. Five shots that pop nothing and your ceiling comes down a row, and if you
// don't fire for 8 seconds it fires for you. A bubble on the line at the bottom loses the round;
// clear your board and you win it. First to the rounds wins.
//
// Each board is the solo game's (server/solo/games/bubbles.js), so the aiming, bouncing and popping
// are the same; this file adds the second board, the bubbles sent across and the match.

import { settingOf } from './options.js';
import { Bubbles, DEATH_ROW, MAX_ANGLE } from '../solo/games/bubbles.js';

export const TIMING = { countdownMs: 3000, idleMs: 8000, gapMs: 350, tickMs: 250, roundOverMs: 3500 };
export const ROUNDS = [2, 1, 3];
export const MAX_SEND = 8;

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

/** One player's board: the solo game's, with its own random stream (saved with it). */
class Board extends Bubbles {
  constructor(seed) {
    super({ update() {} });
    this.seed = seed;
    this.rng = () => {
      const r = seededRng(this.seed)();
      this.seed = (this.seed + 0x9e3779b9) >>> 0;
      return r;
    };
  }
}

export class BubbleDuel {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const rounds = settingOf(ctx, 'rounds', 2);
    this.toWin = ROUNDS.includes(rounds) ? rounds : 2;
    this.timer = null;
  }

  start() {
    this.wins = [0, 0];
    this.round = 0;
    this.winner = null;
    this.startRound();
  }

  startRound() {
    this.round++;
    const seed = Math.floor(this.rng() * 2 ** 31);
    this.boards = [new Board(seed), new Board(seed)];
    for (const b of this.boards) b.start();
    this.sent = [0, 0]; // bubbles sent this round (for the TV)
    this.incoming = [null, null]; // the last bubbles that landed on each board: { n, cells }
    this.roundWinner = null;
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
    if (this.fireBy) this.fireBy = this.fireBy.map((t) => t + downMs);
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, Math.max(0, this.due - this.ctx.now()));
  }

  play() {
    const now = this.ctx.now();
    this.fireBy = [now + TIMING.idleMs, now + TIMING.idleMs];
    this.readyAt = [now, now];
    this.phase = 'play';
    this.tick();
  }

  /** While playing: fire for anyone who's waited too long. */
  tick() {
    const now = this.ctx.now();
    for (const s of [0, 1]) {
      if (this.phase === 'play' && now >= this.fireBy[s]) this.shoot(s, this.boards[s].aim);
    }
    if (this.phase !== 'play') return;
    this.after = 'tick';
    this.due = now + TIMING.tickMs;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this.tick(); }, TIMING.tickMs);
    this.ctx.update();
  }

  shoot(s, angle) {
    const b = this.boards[s];
    const now = this.ctx.now();
    b.shoot(angle);
    this.fireBy[s] = now + TIMING.idleMs;
    this.readyAt[s] = now + TIMING.gapMs;
    const last = b.last;
    if (last.cleared) return this.endRound(s);
    if (b.phase === 'over') return this.endRound(1 - s);
    // What you drop lands on the other's board.
    const send = Math.min(MAX_SEND, last.dropped.length);
    if (send) {
      this.sent[s] += send;
      this.land(1 - s, send);
      if (this.boards[1 - s].lowest() >= DEATH_ROW) return this.endRound(s);
    }
    this.ctx.update();
  }

  /** `n` bubbles of the board's colours stick on in random spots where a bubble could hang. */
  land(s, n) {
    const b = this.boards[s];
    const cells = [];
    const colours = [...new Set(b.grid.flat().filter((v) => v >= 0))];
    if (!colours.length) colours.push(0);
    for (let i = 0; i < n; i++) {
      const spots = [];
      b.grid.forEach((row, r) => row.forEach((v, c) => {
        if (v < 0 && r <= DEATH_ROW && (r === 0 || b.neighbours(r, c).some(([rr, cc]) => b.grid[rr][cc] >= 0))) spots.push([r, c]);
      }));
      if (!spots.length) break;
      const [r, c] = spots[Math.floor(this.rng() * spots.length)];
      b.grid[r][c] = colours[Math.floor(this.rng() * colours.length)];
      cells.push([r, c]);
    }
    this.incoming[s] = { n: (this.incoming[s] ? this.incoming[s].n : 0) + 1, cells };
  }

  endRound(winner) {
    this.roundWinner = winner;
    this.wins[winner]++;
    this.runPhase('roundOver', TIMING.roundOverMs, this.wins[winner] >= this.toWin ? 'finish' : 'startRound');
  }

  finish() {
    this.clearTimer();
    this.winner = this.roundWinner;
    this.phase = 'over';
    this.after = null;
    this.ctx.update();
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'play') return;
    if (input.type !== 'aim' && input.type !== 'shoot') return;
    if (typeof input.angle !== 'number' || !Number.isFinite(input.angle)) return;
    const angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, Math.round(input.angle * 10) / 10));
    this.boards[slot].aim = angle;
    if (input.type === 'shoot' && this.ctx.now() >= this.readyAt[slot]) return this.shoot(slot, angle);
    this.ctx.update();
  }

  boardView(s) {
    const v = this.boards[s].view();
    return {
      grid: v.grid, parity: v.parity, current: v.current, next: v.next, aim: v.aim, last: v.last,
      missesLeft: v.missesLeft, shots: v.shots, incoming: this.incoming[s], sent: this.sent[s],
      fireMs: this.phase === 'play' ? Math.max(0, this.fireBy[s] - this.ctx.now()) : null,
    };
  }

  view() {
    const v = this.boards[0].view();
    return {
      phase: this.phase,
      round: this.round,
      toWin: this.toWin,
      wins: this.wins,
      roundWinner: this.roundWinner,
      field: v.field, launcher: v.launcher, cols: v.cols, rowH: v.rowH, deathRow: v.deathRow, maxAngle: v.maxAngle,
      boards: [this.boardView(0), this.boardView(1)],
      leftMs: this.phase === 'countdown' || this.phase === 'roundOver' ? Math.max(0, this.due - this.ctx.now()) : 0,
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
  id: 'bubble-duel',
  music: 'action',
  name: 'Bubble Duel',
  tagline: 'Pop three of a colour; every bubble you drop lands on your rival\'s board.',
  create: (ctx) => new BubbleDuel(ctx),
};
