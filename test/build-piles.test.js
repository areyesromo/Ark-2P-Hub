import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BuildPiles, TIMING, MAX_TURNS, WILD, fits } from '../server/games/build-piles.js';
import { buildPilesBot } from '../server/games/build-piles-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new BuildPiles(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('the deal: a stock each (top card showing), five in hand, four empty build piles; hands secret', () => {
  const { g } = setup({ stock: 10 });
  assert.deepEqual(g.stocks.map((x) => x.length), [10, 10]);
  assert.deepEqual(g.hands.map((h) => h.length), [5, 5]);
  assert.equal(g.deck.length, 162 - 20 - 10);
  const v = g.hostView();
  assert.equal(v.hand, null);
  assert.equal(v.stockTops[0], g.stocks[0][9]);
  assert.deepEqual(v.builds.map((b) => b.n), [0, 0, 0, 0]);
  assert.equal(JSON.stringify(g.playerView(0)).includes('"stocks"'), false);
});

test('build piles count up from 1 (a wild is any number); 12 clears the pile', () => {
  assert.ok(fits(1, 0) && fits(WILD, 0) && fits(5, 4) && !fits(5, 3) && !fits(WILD, 12));
  const { g } = setup();
  const s = g.turn;
  g.hands[s] = [1, 3, WILD, 9, 9];
  g.onInput(1 - s, { type: 'play', from: 'hand', i: 0, to: 0 }); // not their turn
  g.onInput(s, { type: 'play', from: 'hand', i: 1, to: 0 }); // a 3 on nothing: no
  assert.equal(g.builds[0].length, 0);
  g.onInput(s, { type: 'play', from: 'hand', i: 0, to: 0 });
  g.onInput(s, { type: 'play', from: 'hand', i: 1, to: 0 }); // the wild as a 2
  g.onInput(s, { type: 'play', from: 'hand', i: 0, to: 0 }); // the 3
  assert.deepEqual(g.builds[0], [1, WILD, 3]);
  assert.equal(g.hostView().builds[0].n, 3);
  g.builds[1] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  g.hands[s] = [12, 4, 4];
  g.onInput(s, { type: 'play', from: 'hand', i: 0, to: 1 });
  assert.equal(g.builds[1].length, 0);
  assert.equal(g.cleared.length, 12);
  assert.equal(g.lastMove.done, true);
});

test('stock and discard tops play too; empty your hand and draw five; a discard ends the turn', () => {
  const { g } = setup();
  const s = g.turn;
  g.stocks[s].push(1);
  g.discards[s][2] = [7, 2];
  g.hands[s] = [3];
  g.onInput(s, { type: 'play', from: 'stock', to: 0 });
  g.onInput(s, { type: 'play', from: 'discard', i: 2, to: 0 });
  assert.deepEqual(g.discards[s][2], [7]);
  g.onInput(s, { type: 'play', from: 'hand', i: 0, to: 0 });
  assert.equal(g.hands[s].length, 5, 'five more');
  const card = g.hands[s][4];
  g.onInput(s, { type: 'discard', i: 4, to: 3 });
  assert.equal(g.discards[s][3][0], card);
  assert.equal(g.turn, 1 - s);
});

test('empty your stock and you win; a rematch deals again', () => {
  const { g } = setup();
  const s = g.turn;
  g.stocks[s] = [1];
  g.onInput(s, { type: 'play', from: 'stock', to: 0 });
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, s);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'play');
  assert.deepEqual(g.stocks.map((x) => x.length), [20, 20]);
});

test('the deck runs out: cleared piles go back in, or else the discard piles (all but their tops)', () => {
  const { g } = setup();
  const s = g.turn;
  g.deck = [];
  g.cleared = [];
  g.discards[s] = [[4, 5, 6], [], [8], []];
  g.hands[s] = [];
  g.refill(s);
  assert.equal(g.hands[s].length, 2);
  assert.deepEqual(g.discards[s], [[6], [], [8], []]);
});

test(`out of time: your first card on your first discard pile; a game stops at ${MAX_TURNS} turns`, () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const card = g.hands[s][0];
  ctx.advance(TIMING.turnMs);
  assert.deepEqual(g.discards[s][0], [card]);
  assert.equal(g.turn, 1 - s);
  g.turns = MAX_TURNS - 1;
  g.stocks[s].pop();
  ctx.advance(TIMING.turnMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, s, 'the smaller stock');
});

test('the computer chains to its stock card, holds back otherwise, and Easy beats a player who leaves it to the clock', () => {
  const view = { phase: 'play', you: 0, turn: 0, turns: 3, n: 5, stockTops: [5, 9], discards: [[[], [3], [], []], [[], [], [], []]], builds: [{ n: 2 }, { n: 0 }, { n: 7 }, { n: 0 }] };
  // The 3 from its discards, a wild as the 4, then the stock 5.
  const mv = buildPilesBot({ ...view, hand: [WILD, 11, 11, 12, 1] }, 'normal', seeded(1));
  assert.deepEqual([mv.type, mv.from], ['play', 'discard']);
  const wait = buildPilesBot({ ...view, stockTops: [10, 9], hand: [1, 11, 11, 12, 2] }, 'normal', seeded(1));
  assert.equal(wait.type, 'discard', 'nothing reaches the 10: hold back');
  // Hard won't put an 8 on the 7 when their stock card is a 9.
  const hard = buildPilesBot({ ...view, stockTops: [10, 9], builds: [{ n: 8 }, { n: 0 }, { n: 7 }, { n: 0 }], hand: [9, 8, 1, 1, 1] }, 'hard', seeded(1));
  assert.notDeepEqual([hard.from, hard.i, hard.to], ['hand', 1, 2]);
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('build-piles', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});
