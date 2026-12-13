// Spot the Change. Two pictures side by side, made fresh each round from simple shapes on an
// 8 × 5 grid: the second is a copy of the first with a few changes (a shape a different colour,
// a different shape, bigger or smaller, gone, or a new one where there was none). Both of you
// hunt at once and tap where a change is, on either picture. The first to tap a change takes it;
// a tap where there's no change locks you out for 2 seconds. When every change is found the
// round goes to whoever found more; with the clock on, a round stops after 60 seconds and the
// rest are shown. First to 2 rounds (or 1, or 3).
//
// The views list a change only once it's found (or the round is over). The computer compares the
// two pictures like anyone would, and takes its time over it.

import { settingOf } from './options.js';

export const COLS = 8;
export const ROWS = 5;
export const CELLS = COLS * ROWS;
export const SHAPES = ['circle', 'square', 'triangle', 'star', 'heart', 'diamond', 'cross', 'moon'];
export const COLOURS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'white'];
export const KINDS = ['colour', 'shape', 'size', 'gone', 'added'];
export const SCENES = 6; // background colourings the renderers know
export const TIMING = { lockMs: 2000, roundMs: 60000, betweenMs: 5000, readyMs: 2500 };

const pick = (rng, list) => list[Math.floor(rng() * list.length)];

/** A picture and its changed copy, with `count` changes in different squares. */
export function makePictures(rng, count) {
  const left = [];
  for (let i = 0; i < CELLS; i++) {
    // About seven in ten squares hold a shape, nudged a little off the grid so it looks drawn.
    left.push(rng() < 0.7 ? {
      shape: pick(rng, SHAPES), colour: pick(rng, COLOURS), big: rng() < 0.5,
      dx: Math.round((rng() - 0.5) * 36) / 100, dy: Math.round((rng() - 0.5) * 36) / 100,
    } : null);
  }
  const right = left.map((o) => (o ? { ...o } : null));
  // The squares to change: no two side by side, so each change is its own spot.
  const cells = [];
  const order = [...Array(CELLS).keys()].sort(() => rng() - 0.5);
  for (const c of order) {
    if (cells.length >= count) break;
    if (cells.some((d) => Math.abs((d % COLS) - (c % COLS)) <= 1 && Math.abs(Math.floor(d / COLS) - Math.floor(c / COLS)) <= 1)) continue;
    cells.push(c);
  }
  const changes = cells.map((c, k) => {
    // Use every kind before repeating one, then any that fits the square.
    let kind = KINDS[k % KINDS.length];
    if (!left[c] && kind !== 'added') kind = 'added';
    else if (left[c] && kind === 'added') kind = pick(rng, ['colour', 'shape', 'size', 'gone']);
    if (kind === 'added') {
      right[c] = { shape: pick(rng, SHAPES), colour: pick(rng, COLOURS), big: rng() < 0.5, dx: 0, dy: 0 };
    } else if (kind === 'gone') {
      right[c] = null;
    } else if (kind === 'size') {
      right[c].big = !left[c].big;
    } else if (kind === 'colour') {
      right[c].colour = pick(rng, COLOURS.filter((x) => x !== left[c].colour));
    } else {
      right[c].shape = pick(rng, SHAPES.filter((x) => x !== left[c].shape));
    }
    return { cell: c, kind, by: null };
  });
  return { left, right, changes };
}

export class SpotChange {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const wins = settingOf(ctx, 'wins', 2);
    this.need = [1, 2, 3].includes(wins) ? wins : 2;
    const count = settingOf(ctx, 'changes', 5);
    this.count = [3, 5, 7].includes(count) ? count : 5;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.wins = [0, 0];
    this.round = 0;
    this.winner = null;
    this.newRound();
  }

  newRound() {
    this.round++;
    const { left, right, changes } = makePictures(this.rng, this.count);
    this.left = left;
    this.right = right;
    this.changes = changes;
    this.scene = Math.floor(this.rng() * SCENES);
    this.found = [0, 0];
    this.misses = [0, 0];
    this.lockedUntil = [0, 0];
    this.lastMiss = null;
    this.result = null;
    // A moment to look before the hunt starts (and the clock with it).
    this.phase = 'ready';
    this.deadline = null;
    this.arm(TIMING.readyMs, 'go');
  }

  go() {
    this.phase = 'play';
    this.startedAt = this.ctx.now();
    this.deadline = this.clock ? this.ctx.now() + TIMING.roundMs : null;
    if (this.clock) this.arm(TIMING.roundMs, 'roundTimeUp');
    else this.ctx.update();
  }

  roundTimeUp() {
    this.endRound('time');
  }

  endRound(how) {
    this.clearTimer();
    const [a, b] = this.found;
    const w = a === b ? null : a > b ? 0 : 1;
    if (w !== null) this.wins[w]++;
    this.result = { winner: w, how };
    this.deadline = null;
    if (w !== null && this.wins[w] >= this.need) {
      this.winner = w;
      this.phase = 'over';
      return this.ctx.update();
    }
    this.phase = 'between';
    this.arm(TIMING.betweenMs, 'newRound');
  }

  arm(ms, then) {
    this.clearTimer();
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
    this.ctx.update();
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'tap' || this.phase !== 'play') return;
    const cell = input.cell;
    if (!Number.isInteger(cell) || cell < 0 || cell >= CELLS) return;
    const now = this.ctx.now();
    if (now < this.lockedUntil[slot]) return;
    const change = this.changes.find((c) => c.cell === cell);
    if (change && change.by !== null) return; // already found: no harm in tapping it again
    if (!change) {
      this.misses[slot]++;
      this.lockedUntil[slot] = now + TIMING.lockMs;
      this.lastMiss = { slot, cell, at: now };
      return this.ctx.update();
    }
    change.by = slot;
    this.found[slot]++;
    if (this.changes.every((c) => c.by !== null)) return this.endRound('found');
    this.ctx.update();
  }

  view() {
    const now = this.ctx.now();
    const open = this.phase === 'between' || this.phase === 'over';
    return {
      phase: this.phase,
      round: this.round,
      cols: COLS,
      rows: ROWS,
      scene: this.scene,
      left: this.left,
      right: this.right,
      count: this.count,
      // Only found changes are told (all of them once the round is over).
      changes: this.changes.filter((c) => c.by !== null || open).map((c) => ({ cell: c.cell, kind: c.kind, by: c.by })),
      found: this.found,
      misses: this.misses,
      lastMiss: this.lastMiss,
      lockLeftMs: this.lockedUntil.map((t) => Math.max(0, t - now)),
      timed: this.clock,
      timeLeftMs: this.deadline ? Math.max(0, this.deadline - now) : 0,
      wins: this.wins,
      need: this.need,
      result: this.result,
      winner: this.winner,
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
  id: 'spot-change',
  name: 'Spot the Change',
  tagline: 'Two pictures, a few changes: tap them before they do.',
  music: 'casual',
  create: (ctx) => new SpotChange(ctx),
};
