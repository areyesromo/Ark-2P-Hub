import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Darts, TIMING, scoreAt, bedAt, swayAt, ORDER } from '../server/games/darts.js';
import { dartsBot, targetFor } from '../server/games/darts-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { ...settings };
  const g = new Darts(ctx, seeded(4));
  g.start();
  ctx.advance(TIMING.countdownMs);
  return { ctx, g };
}

/** Throw at a bed, the sway taken out (as if thrown at its steadiest). */
function hit(g, n, mult) {
  const b = bedAt(n, mult);
  const [dx, dy] = swayAt(g.ctx.now(), g.t0, g.seeds[g.turn]);
  g.onInput(g.turn, { type: 'aim', x: b.x - dx, y: b.y - dy });
  g.onInput(g.turn, { type: 'throw' });
}

test('dartboard scoring', () => {
  assert.equal(scoreAt(0, 0).score, 50);
  assert.equal(scoreAt(0, -0.06).score, 25);
  assert.equal(scoreAt(0, -0.6).label, 'T20');
  assert.equal(scoreAt(0, -0.97).label, 'D20');
  assert.equal(scoreAt(0, -0.4).label, '20');
  assert.equal(scoreAt(0, 0.6).label, 'T3');
  assert.equal(scoreAt(0.4, 0).label, '6');
  assert.equal(scoreAt(-0.4, 0).label, '11');
  assert.equal(scoreAt(0, -1.1).score, 0);
  for (const n of ORDER) for (const m of [1, 2, 3]) {
    const b = bedAt(n, m);
    assert.equal(scoreAt(b.x, b.y).score, n * m, n + 'x' + m);
  }
  assert.equal(scoreAt(bedAt(25, 1).x, bedAt(25, 1).y).score, 25);
});

test('the hand sways more the longer you take', () => {
  const near = Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(swayAt(i * 10, 0, 1)[0])));
  const late = Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(swayAt(9000 + i * 10, 0, 1)[0])));
  assert.ok(late > near * 2);
});

test('301: three darts a turn, then the other throws', () => {
  const { ctx, g } = setup();
  const p = g.turn;
  g.onInput(1 - p, { type: 'throw' });
  assert.equal(g.darts.length, 0);
  hit(g, 20, 3);
  assert.equal(g.left[p], 241);
  g.onInput(p, { type: 'throw' }); // (too soon: the dart's still landing)
  ctx.advance(TIMING.landMs);
  hit(g, 20, 1);
  ctx.advance(TIMING.landMs);
  hit(g, 19, 3);
  assert.equal(g.left[p], 164);
  assert.equal(g.phase, 'land');
  ctx.advance(TIMING.landMs);
  assert.equal(g.phase, 'turnOver');
  ctx.advance(TIMING.turnMs);
  assert.equal(g.turn, 1 - p);
  assert.equal(g.phase, 'aim');
});

test('bust, and finishing on a double', () => {
  const { ctx, g } = setup();
  const p = g.turn;
  g.left[p] = 40;
  g.turnStartLeft = 40;
  hit(g, 20, 3); // 60 > 40: bust
  assert.equal(g.bust, true);
  assert.equal(g.left[p], 40);
  ctx.advance(TIMING.landMs + TIMING.turnMs);
  assert.equal(g.turn, 1 - p);
  // The other leaves 20 on a single, can't finish on it.
  g.left[1 - p] = 20;
  g.turnStartLeft = 20;
  hit(g, 20, 1);
  assert.equal(g.bust, true);
  ctx.advance(TIMING.landMs + TIMING.turnMs);
  g.left[p] = 40;
  g.turnStartLeft = 40;
  hit(g, 20, 2);
  assert.equal(g.legWinner, p);
  ctx.advance(TIMING.landMs);
  assert.equal(g.phase, 'legOver');
  ctx.advance(TIMING.turnMs + 1000);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, p);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'countdown');
});

test('round the clock: the next number counts, then the bull', () => {
  const { ctx, g } = setup({ mode: 'clock', legs: 2 });
  const p = g.turn;
  hit(g, 2, 1); // (needs 1)
  assert.equal(g.left[p], 1);
  ctx.advance(TIMING.landMs);
  hit(g, 1, 3);
  assert.equal(g.left[p], 2);
  g.left[p] = 21;
  ctx.advance(TIMING.landMs);
  hit(g, 25, 1);
  assert.equal(g.legWinner, p);
  ctx.advance(TIMING.landMs + TIMING.turnMs + 1000);
  assert.equal(g.phase, 'countdown'); // (first to 2 legs: the next leg)
  assert.deepEqual(g.legsWon[p], 1);
  assert.deepEqual(g.left, [1, 1]);
});

test('time up throws the dart for you', () => {
  const { ctx, g } = setup();
  ctx.advance(TIMING.dartMs);
  assert.equal(g.darts.length, 1);
});

test('bad input is ignored', () => {
  const { g } = setup();
  for (const bad of [null, {}, { type: 'aim' }, { type: 'aim', x: '1', y: 0 }, { type: 'aim', x: NaN, y: 0 }, { type: 'rematch' }]) g.onInput(g.turn, bad);
  g.onInput(1 - g.turn, { type: 'aim', x: 0.5, y: 0.5 });
  g.onInput(5, { type: 'throw' });
  assert.deepEqual(g.aim, { x: 0, y: 0 });
  assert.equal(g.darts.length, 0);
  g.onInput(g.turn, { type: 'aim', x: 9, y: -9 });
  assert.deepEqual(g.aim, { x: 1.25, y: -1.25 });
});

test('the computer: picks its bed, aims, then throws on its turn', () => {
  const { g } = setup();
  const me = g.turn;
  const v = g.playerView(me);
  assert.deepEqual(targetFor(v, 'hard'), [20, 3]);
  assert.deepEqual(targetFor({ ...v, left: [36, 36] }, 'hard'), [18, 2]);
  assert.deepEqual(targetFor({ ...v, left: [41, 41] }, 'hard'), [9, 1]);
  assert.deepEqual(targetFor({ ...v, mode: 'clock', left: [7, 7] }, 'easy'), [7, 1]);
  assert.equal(dartsBot(g.playerView(1 - me), 'hard'), null);
  const memory = {};
  const a = dartsBot(v, 'hard', seeded(2), 0, memory);
  assert.equal(a.type, 'aim');
  g.onInput(me, a);
  const t = dartsBot(g.playerView(me), 'hard', seeded(2), 0, memory);
  assert.equal(t.type, 'throw');
  assert.ok(t.botDelayMs > 0 && t.botDelayMs < TIMING.dartMs);
});
