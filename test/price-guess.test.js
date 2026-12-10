import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PriceGuess, TIMING, roundWinner } from '../server/games/price-guess.js';
import { ITEMS, makeItem } from '../server/games/price-guess-items.js';
import { priceGuessBot, spread } from '../server/games/price-guess-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new PriceGuess(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('the shop: every item is a base and two different extras, priced within their ranges', () => {
  const rng = seeded(9);
  for (let i = 0; i < 200; i++) {
    const it = makeItem(rng);
    assert.notEqual(it.extras[0], it.extras[1]);
    it.parts.forEach(([, lo, hi], k) => assert.ok(it.prices[k] >= lo && it.prices[k] <= hi));
    assert.equal(it.price, it.prices.reduce((a, b) => a + b, 0));
  }
  assert.equal(new Set(ITEMS.map((r) => r[0])).size, ITEMS.length);
});

test('nearest without going over', () => {
  assert.equal(roundWinner(100, [90, 95]), 1);
  assert.equal(roundWinner(100, [101, 60]), 1);
  assert.equal(roundWinner(100, [100, 99]), 0);
  assert.equal(roundWinner(100, [120, 101]), null);
  assert.equal(roundWinner(100, [null, 40]), 1);
});

test('a round: first guess, then the second sees it and must differ; the price shows only at the reveal', () => {
  const { ctx, g } = setup();
  const [a, b] = g.order;
  assert.equal(g.turn, a);
  assert.equal(g.hostView().result, null);
  assert.ok(!JSON.stringify(g.playerView(b)).includes('"price"'));
  g.onInput(b, { type: 'guess', amount: 50 }); // not their turn
  g.onInput(a, { type: 'guess', amount: 1.5 });
  g.onInput(a, { type: 'guess', amount: 0 });
  assert.equal(g.guesses[a], null);
  const price = g.item.price;
  g.onInput(a, { type: 'guess', amount: price - 1 });
  assert.equal(g.turn, b);
  assert.equal(g.playerView(b).guesses[a], price - 1);
  g.onInput(b, { type: 'guess', amount: price - 1 }); // the same number: no
  assert.equal(g.phase, 'guess');
  g.onInput(b, { type: 'guess', amount: price + 1 });
  assert.equal(g.phase, 'reveal');
  assert.equal(g.hostView().result.price, price);
  assert.equal(g.result.won, a);
  assert.equal(g.scores[a], 2); // within 10%
  ctx.advance(TIMING.revealMs);
  assert.equal(g.round, 2);
  assert.equal(g.turn, b); // who goes first swaps
});

test('out of time: no guess that round', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  const [a, b] = g.order;
  ctx.advance(TIMING.guessMs);
  assert.equal(g.turn, b);
  g.onInput(b, { type: 'guess', amount: 1 });
  assert.equal(g.result.won, b);
  assert.equal(g.guesses[a], null);
});

test('the match: most points after the rounds; a tie is a draw', () => {
  const { ctx, g } = setup({ rounds: 6 });
  assert.equal(g.rounds, 6);
  for (let r = 0; r < 6; r++) {
    g.onInput(g.turn, { type: 'guess', amount: 1 });
    g.onInput(g.turn, { type: 'guess', amount: MAXISH });
    ctx.advance(TIMING.revealMs);
  }
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, null); // three rounds each, all at 1
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'guess');
  assert.deepEqual(g.scores, [0, 0]);
});
const MAXISH = 999999;

test('the computer: goes one above a low first guess (Hard), and Easy beats an idle player', () => {
  const { g } = setup();
  const [a, b] = g.order;
  const s = spread(g.item);
  g.onInput(a, { type: 'guess', amount: Math.max(1, Math.round(s.mean - 2 * s.sd)) });
  const move = priceGuessBot(g.playerView(b), 'hard', seeded(1));
  assert.equal(move.amount, g.guesses[a] + 1);
  for (const level of ['easy', 'normal', 'hard']) {
    const m = priceGuessBot(g.playerView(b), level, seeded(2));
    assert.ok(Number.isInteger(m.amount) && m.amount !== g.guesses[a], level);
  }
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('price-guess', cpu ? [null, 'easy'] : ['easy', null], { seed });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
