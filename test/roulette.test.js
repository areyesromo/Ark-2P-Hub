import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Roulette, TIMING, START, WHEEL, REDS, SPOTS, payOf } from '../server/games/roulette.js';
import { rouletteBot } from '../server/games/roulette-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}, rng = seeded(3)) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new Roulette(ctx, rng);
  g.start();
  return { ctx, g };
}
/** A wheel that lands on n. */
const landOn = (n) => () => WHEEL.indexOf(n) / WHEEL.length + 0.001;

test('the wheel and the pay table', () => {
  assert.equal(WHEEL.length, 37);
  assert.equal(new Set(WHEEL).size, 37);
  assert.equal(REDS.length, 18);
  assert.equal(payOf('n17', 17), 35);
  assert.equal(payOf('n17', 18), 0);
  assert.equal(payOf('red', 1), 1);
  assert.equal(payOf('black', 2), 1);
  assert.equal(payOf('red', 0), 0);
  assert.equal(payOf('even', 0), 0);
  assert.equal(payOf('n0', 0), 35);
  assert.equal(payOf('d2', 24), 2);
  assert.equal(payOf('d3', 24), 0);
  assert.equal(payOf('c1', 34), 2);
  assert.equal(payOf('c3', 36), 2);
  assert.equal(payOf('high', 19), 1);
  assert.equal(payOf('low', 19), 0);
  assert.equal(SPOTS.length, 37 + 12);
});

test('bets are secret until the ball rolls; you can\'t bet more than you have', () => {
  const { g } = setup();
  g.onInput(0, { type: 'bet', spot: 'red', amount: 100 });
  g.onInput(0, { type: 'bet', spot: 'red', amount: 50 });
  assert.deepEqual(g.playerView(0).myBets, { red: 150 });
  assert.deepEqual(g.playerView(1).myBets, {});
  assert.ok(!JSON.stringify(g.hostView()).includes('red'));
  assert.ok(!JSON.stringify(g.playerView(1)).includes('red'));
  g.onInput(0, { type: 'bet', spot: 'n5', amount: 900 });
  assert.equal(g.bets[0].n5, undefined);
  g.onInput(0, { type: 'bet', spot: 'n37', amount: 10 });
  g.onInput(0, { type: 'bet', spot: 'n5', amount: 15 });
  g.onInput(0, { type: 'bet', spot: 'blue', amount: 10 });
  assert.deepEqual(g.bets[0], { red: 150 });
  g.onInput(0, { type: 'clear' });
  assert.deepEqual(g.bets[0], {});
});

test('a spin: both done, the ball lands, winnings paid, then the next spin; rebet repeats', () => {
  const { ctx, g } = setup({}, landOn(17));
  g.onInput(0, { type: 'bet', spot: 'n17', amount: 10 });
  g.onInput(0, { type: 'bet', spot: 'red', amount: 100 }); // 17 is black
  g.onInput(1, { type: 'bet', spot: 'odd', amount: 50 });
  g.onInput(0, { type: 'done' });
  g.onInput(0, { type: 'bet', spot: 'even', amount: 10 }); // done: no more
  assert.equal(g.phase, 'bet');
  g.onInput(1, { type: 'done' });
  assert.equal(g.phase, 'spin');
  assert.equal(g.result.n, 17);
  assert.deepEqual(g.result.net, [350 - 100, 50]);
  assert.deepEqual(g.hostView().result.bets[0], { n17: 10, red: 100 });
  assert.deepEqual(g.chips, [START, START]); // paid once the ball stops
  ctx.advance(TIMING.spinMs);
  assert.deepEqual(g.chips, [START + 250, START + 50]);
  ctx.advance(TIMING.payMs);
  assert.equal(g.spin, 2);
  g.onInput(1, { type: 'rebet' });
  assert.deepEqual(g.bets[1], { odd: 50 });
});

test('most chips after the last spin wins; going broke ends it at once; rematch', () => {
  const { ctx, g } = setup({ spins: 5 }, landOn(0));
  g.onInput(0, { type: 'bet', spot: 'red', amount: 500 });
  g.onInput(0, { type: 'bet', spot: 'black', amount: 500 });
  g.onInput(0, { type: 'done' });
  g.onInput(1, { type: 'done' });
  ctx.advance(TIMING.spinMs + TIMING.payMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 1);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.spin, 1);
  assert.deepEqual(g.chips, [START, START]);
  // Five spins of nothing: level.
  for (let k = 0; k < 5; k++) { g.onInput(0, { type: 'done' }); g.onInput(1, { type: 'done' }); ctx.advance(TIMING.spinMs + TIMING.payMs); }
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, null);
});

test('with the clock on, the ball rolls when betting time is up', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  g.onInput(0, { type: 'bet', spot: 'low', amount: 10 });
  ctx.advance(TIMING.betMs);
  assert.equal(g.phase, 'spin');
});

test('the screens get the betting time left with the update that starts a spin', () => {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'timed' };
  const g = new Roulette(ctx, seeded(3));
  const seen = [];
  ctx.update = () => seen.push(g.hostView().timeLeftMs);
  g.start();
  assert.equal(seen[seen.length - 1], TIMING.betMs);
});

test('the computer holds a lead and chases when behind, and Easy beats an idle player', () => {
  const { g } = setup();
  g.chips = [1200, 1000];
  assert.equal(rouletteBot(g.playerView(0), 'hard', () => 0.5).type, 'done');
  const m = rouletteBot(g.playerView(1), 'hard', () => 0.5);
  assert.equal(m.type, 'bet');
  assert.ok(m.amount >= 20);
  assert.equal(rouletteBot(g.playerView(1), 'none'), null);
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('roulette', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 3600 * 1000 });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
