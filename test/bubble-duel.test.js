import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BubbleDuel, TIMING } from '../server/games/bubble-duel.js';
import { DEATH_ROW } from '../server/solo/games/bubbles.js';
import { bubbleDuelBot } from '../server/games/bubble-duel-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { ...settings };
  const g = new BubbleDuel(ctx, seeded(9));
  g.start();
  ctx.advance(TIMING.countdownMs);
  return { ctx, g };
}

test('both boards start the same', () => {
  const { g } = setup();
  assert.equal(g.phase, 'play');
  assert.deepEqual(g.boards[0].grid, g.boards[1].grid);
  assert.equal(g.boards[0].current, g.boards[1].current);
});

test('aim and fire; a short gap between shots', () => {
  const { ctx, g } = setup();
  g.onInput(0, { type: 'aim', angle: 20 });
  assert.equal(g.boards[0].aim, 20);
  g.onInput(0, { type: 'shoot', angle: -10 });
  assert.equal(g.boards[0].shots, 1);
  g.onInput(0, { type: 'shoot', angle: -10 });
  assert.equal(g.boards[0].shots, 1); // (too soon)
  ctx.advance(TIMING.gapMs);
  g.onInput(0, { type: 'shoot', angle: 300 }); // (clamped)
  assert.equal(g.boards[0].shots, 2);
  assert.equal(g.boards[1].shots, 0);
});

test('wait too long and it fires for you', () => {
  const { ctx, g } = setup();
  ctx.advance(TIMING.idleMs + TIMING.tickMs);
  assert.equal(g.boards[0].shots, 1);
  assert.equal(g.boards[1].shots, 1);
});

test('bubbles you drop land on the other board', () => {
  const { g } = setup();
  const b = g.boards[0];
  // A colour-0 pair on the top row holding up a chain below; pop the pair and the chain falls.
  for (const row of b.grid) row.fill(-1);
  b.grid[0][4] = 0; b.grid[0][5] = 0;
  b.grid[1][4] = 1; b.grid[2][4] = 2; b.grid[3][4] = 3;
  b.grid[0][8] = 5; // (something left, so it isn't a clear board)
  b.current = 0;
  const before = g.boards[1].grid.flat().filter((v) => v >= 0).length;
  b.grid[0][3] = -1;
  // Fire straight at the top-left of the pair.
  let angle = null;
  for (let a = -60; a <= 60 && angle === null; a += 0.5) {
    const { r, c } = b.fly(a);
    if (r === 0 && c === 3) angle = a;
  }
  g.onInput(0, { type: 'shoot', angle });
  assert.equal(b.last.popped.length, 3);
  assert.equal(b.last.dropped.length, 3);
  assert.equal(g.sent[0], 3);
  assert.equal(g.boards[1].grid.flat().filter((v) => v >= 0).length, before + 3);
  assert.equal(g.hostView().boards[1].incoming.cells.length, 3);
});

test('a bubble on the line loses the round; clearing your board wins it', () => {
  const { ctx, g } = setup({ rounds: 2 });
  const b = g.boards[1];
  for (let r = 0; r < DEATH_ROW; r++) b.grid[r][4] = (r % 2) + 2;
  b.current = 0;
  g.onInput(1, { type: 'shoot', angle: 0 });
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.roundWinner, 0);
  ctx.advance(TIMING.roundOverMs + TIMING.countdownMs);
  assert.equal(g.round, 2);
  const a = g.boards[0];
  for (const row of a.grid) row.fill(-1);
  a.grid[0][4] = 1; a.grid[0][5] = 1;
  a.current = 1;
  let angle = null;
  for (let x = -60; x <= 60 && angle === null; x += 0.5) { const { r, c } = a.fly(x); if (r === 0 && (c === 3 || c === 6)) angle = x; }
  g.onInput(0, { type: 'shoot', angle });
  assert.equal(g.roundWinner, 0);
  ctx.advance(TIMING.roundOverMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'countdown');
});

test('bad input is ignored', () => {
  const { g } = setup();
  for (const bad of [null, {}, { type: 'shoot' }, { type: 'shoot', angle: 'x' }, { type: 'aim', angle: NaN }, { type: 'rematch' }]) g.onInput(0, bad);
  g.onInput(3, { type: 'shoot', angle: 0 });
  assert.equal(g.boards[0].shots + g.boards[1].shots, 0);
});

test('the computer fires where it pops something', () => {
  const { g } = setup();
  const m = bubbleDuelBot(g.playerView(1), 'hard', seeded(3));
  assert.equal(m.type, 'shoot');
  assert.ok(Math.abs(m.angle) <= 78);
  assert.equal(bubbleDuelBot(g.playerView(1), 'none'), null);
});
