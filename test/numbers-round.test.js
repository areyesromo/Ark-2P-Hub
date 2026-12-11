import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NumbersRound, TIMING, apply, reachable, written, pointsFor } from '../server/games/numbers-round.js';
import { numbersRoundBot, planFor } from '../server/games/numbers-round-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new NumbersRound(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('sums: whole positive answers only; every group\'s values, and a way written out', () => {
  assert.equal(apply(7, 3, '-'), 4);
  assert.equal(apply(3, 7, '-'), null);
  assert.equal(apply(9, 2, '/'), null);
  assert.equal(apply(9, 3, '/'), 3);
  const reach = reachable([100, 4, 3]);
  assert.equal(written(reach[7].get(412)), '(100 + 3) × 4');
  assert.equal(written({ v: 3, op: '/', l: { v: 12 }, r: { v: 4, op: '*', l: { v: 2 }, r: { v: 2 } } }), '12 ÷ (2 × 2)');
  assert.equal(written({ v: 9, op: '+', l: { v: 5, op: '-', l: { v: 7 }, r: { v: 2 } }, r: { v: 4 } }), '7 − 2 + 4');
  assert.equal(written(reach[5].get(97)), '100 − 3'); // (the group of 100 and 3)
  assert.deepEqual([0, 3, 5, 8, 10, 11].map(pointsFor), [10, 7, 7, 5, 5, 0]);
});

test('the chooser picks the big numbers; the target can be hit; the other can\'t pick', () => {
  const { g } = setup();
  assert.equal(g.phase, 'pick');
  assert.equal(g.chooser, 0);
  g.onInput(1, { type: 'big', n: 3 });
  assert.equal(g.phase, 'pick');
  g.onInput(0, { type: 'big', n: 5 });
  g.onInput(0, { type: 'big', n: 3 });
  assert.equal(g.phase, 'play');
  assert.equal(g.numbers.filter((n) => n >= 25).length, 3);
  assert.ok(g.target >= 101 && g.target <= 999);
  assert.ok(reachable(g.numbers)[63].has(g.target));
  assert.ok(g.way);
});

test('the pick has its own clock: two big numbers if nobody picks', () => {
  const { ctx, g } = setup();
  ctx.advance(TIMING.pickMs);
  assert.equal(g.phase, 'play');
  assert.equal(g.big, 2);
});

test('combining, undo and reset; your working stays hidden until the reveal', () => {
  const { g } = setup();
  g.onInput(0, { type: 'big', n: 2 });
  const [a, b] = g.tiles[0];
  g.onInput(0, { type: 'op', a: 0, b: 1, op: '+' });
  assert.equal(g.tiles[0].length, 5);
  assert.equal(g.tiles[0][4], a + b);
  assert.equal(g.playerView(1).tiles.length, 6);
  assert.equal(g.hostView().tiles, undefined);
  assert.ok(!JSON.stringify(g.playerView(1)).includes('"steps":[{'));
  g.onInput(0, { type: 'op', a: 0, b: 0, op: '+' });
  g.onInput(0, { type: 'op', a: 0, b: 9, op: '+' });
  g.onInput(0, { type: 'op', a: 0, b: 1, op: '^' });
  assert.equal(g.tiles[0].length, 5);
  g.onInput(0, { type: 'op', a: 0, b: 1, op: '*' });
  g.onInput(0, { type: 'undo' });
  assert.equal(g.tiles[0].length, 5);
  g.onInput(0, { type: 'reset' });
  assert.deepEqual(g.tiles[0], g.numbers);
  assert.equal(g.steps[0].length, 0);
});

test('closer scores (10 spot on, 7 within 5, 5 within 10); most points after the rounds wins', () => {
  const { ctx, g } = setup({ rounds: 3 });
  for (let r = 0; r < 3; r++) {
    g.onInput(g.chooser, { type: 'big', n: 1 });
    const plan = planFor(g.numbers, g.target, 6);
    for (const s of plan) {
      const t = g.tiles[1];
      const a = t.indexOf(s.a);
      const b = t.findIndex((v, i) => v === s.b && i !== a);
      g.onInput(1, { type: 'op', a, b, op: s.op });
    }
    assert.equal(g.best(1), g.target);
    g.onInput(1, { type: 'done' });
    g.onInput(0, { type: 'done' });
    assert.equal(g.phase, 'reveal');
    assert.equal(g.result.points[1], 10);
    assert.equal(g.result.steps[1].length, plan.length);
    ctx.advance(TIMING.revealMs);
  }
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 1);
  assert.equal(g.scores[1], 30);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.round, 1);
});

test('with the clock on, the round ends after 45 seconds', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  g.onInput(0, { type: 'big', n: 0 });
  ctx.advance(TIMING.playMs);
  assert.equal(g.phase, 'reveal');
});

test('the computer works its plan a step at a time, and Easy beats an idle player', () => {
  const { g } = setup();
  g.onInput(0, { type: 'big', n: 2 });
  const m = numbersRoundBot(g.playerView(1), 'hard', () => 0.5);
  assert.ok(m.type === 'op' || m.type === 'done');
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('numbers-round', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 3600 * 1000 });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
