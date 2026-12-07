import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CardGolf, TIMING, MAX_TURNS, value, gridScore } from '../server/games/card-golf.js';
import { cardGolfBot } from '../server/games/card-golf-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new CardGolf(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

/** Both turn up their first two cards. */
function flipTwo(g) {
  for (const s of [0, 1]) for (const at of [0, 3]) g.onInput(s, { type: 'flip', at });
}

test('scoring: Ace 1, 2 is minus 2, King 0, Jack and Queen 10; a pair in a column is 0', () => {
  assert.deepEqual(['AS', '2H', '7D', 'JC', 'QS', 'KH'].map(value), [1, -2, 7, 10, 10, 0]);
  assert.equal(gridScore(['5S', 'KH', '2D', '5H', '9C', 'JD']), 0 + 9 + 8);
});

test('the start: six face down each; you turn up two (no more); out of time two are turned for you', () => {
  const { ctx, g } = setup();
  assert.equal(g.phase, 'flip');
  assert.deepEqual(g.hostView().grids[0], [null, null, null, null, null, null]);
  g.onInput(0, { type: 'flip', at: 1 });
  g.onInput(0, { type: 'flip', at: 1 });
  g.onInput(0, { type: 'flip', at: 4 });
  g.onInput(0, { type: 'flip', at: 5 }); // a third: no
  assert.equal(g.hostView().flipped[0], 2);
  assert.equal(g.hostView().grids[0][1], g.grids[0][1]);
  ctx.advance(TIMING.flipMs);
  assert.equal(g.hostView().flipped[1], 2);
  assert.equal(g.phase, 'draw');
});

test('a turn: take the discard and swap; or draw, and swap or throw it away and turn one up', () => {
  const { g } = setup();
  flipTwo(g);
  const s = g.turn;
  g.onInput(1 - s, { type: 'take', from: 'deck' }); // not their turn
  const top = g.discard[g.discard.length - 1];
  g.onInput(s, { type: 'take', from: 'discard' });
  assert.equal(g.held.card, top);
  g.onInput(s, { type: 'throw', at: 1 }); // a discard can't go straight back
  assert.equal(g.phase, 'place');
  const old = g.grids[s][1];
  g.onInput(s, { type: 'swap', at: 1 });
  assert.equal(g.grids[s][1], top);
  assert.equal(g.discard[g.discard.length - 1], old);
  assert.equal(g.turn, 1 - s);
  const t = g.turn;
  g.onInput(t, { type: 'take', from: 'deck' });
  const drawn = g.held.card;
  g.onInput(t, { type: 'throw', at: 0 }); // already face up
  g.onInput(t, { type: 'throw', at: 2 });
  assert.equal(g.discard[g.discard.length - 1], drawn);
  assert.equal(g.up[t][2], true);
  assert.equal(g.turn, s);
});

test('all six up: the other gets one last turn, then the hole is scored; the lowest total wins', () => {
  const { g } = setup({ holes: 1 });
  flipTwo(g);
  const s = g.turn;
  g.grids[s] = ['5S', 'KH', '2D', '5H', '9C', 'JD'];
  g.up[s] = [true, true, true, true, false, true];
  g.deck.push('KS');
  g.onInput(s, { type: 'take', from: 'deck' });
  g.onInput(s, { type: 'swap', at: 4 }); // a King for the 9: all up
  assert.equal(g.out, s);
  assert.equal(g.phase, 'draw');
  assert.equal(g.turn, 1 - s);
  g.grids[1 - s] = ['QS', 'QH', 'JS', '8D', '7C', '6H'];
  g.deck.push('4C');
  g.onInput(1 - s, { type: 'take', from: 'deck' });
  g.onInput(1 - s, { type: 'throw', at: 1 });
  assert.equal(g.phase, 'over');
  assert.equal(g.result.scores[s], 8, 'two pairs and 2 + Jack');
  assert.equal(g.result.scores[1 - s], 51);
  assert.equal(g.winner, s);
});

test('a tie after the last hole plays one more; the deck reshuffles the discards when it runs out', () => {
  const { ctx, g } = setup({ holes: 1 });
  flipTwo(g);
  g.grids = [['5S', '6S', '7S', '5H', '6H', '7H'], ['5D', '6D', '7D', '5C', '6C', '7C']];
  g.endHole();
  assert.deepEqual(g.totals, [0, 0]);
  assert.equal(g.phase, 'holeEnd');
  ctx.advance(TIMING.holeEndMs);
  assert.equal(g.hole, 2);
  flipTwo(g);
  g.discard.push(...g.deck.splice(0));
  const n = g.discard.length;
  g.onInput(g.turn, { type: 'take', from: 'deck' });
  assert.equal(g.discard.length, 1);
  assert.equal(g.deck.length, n - 2);
});

test(`out of time: you draw and throw it away; a hole stops after ${MAX_TURNS} turns`, () => {
  const { ctx, g } = setup();
  flipTwo(g);
  const s = g.turn;
  ctx.advance(TIMING.turnMs);
  assert.equal(g.up[s].filter(Boolean).length, 3);
  assert.equal(g.turn, 1 - s);
  g.turns = MAX_TURNS - 1;
  ctx.advance(TIMING.turnMs);
  assert.equal(g.phase, 'holeEnd');
});

test('the computer keeps a pair and a low card, and Easy beats a player who leaves it to the clock', () => {
  const base = { phase: 'draw', you: 0, turn: 0, hole: 1, n: 4, flipped: [2, 2], deck: 30, out: null, held: null };
  const view = { ...base, grids: [['9S', null, null, 'KH', null, null], ['4D', null, null, '3C', null, null]], discard: ['9H'] };
  assert.deepEqual(cardGolfBot(view, 'normal', seeded(1)).from, 'discard', 'a 9 to pair the 9');
  const placed = cardGolfBot({ ...view, phase: 'place', held: { card: '9H', from: 'discard' }, discard: [] }, 'normal', seeded(1));
  assert.deepEqual(placed, { ...placed, type: 'swap', at: 3 });
  assert.equal(cardGolfBot({ ...view, discard: ['QD'] }, 'hard', seeded(1)).from, 'deck');
  // (A player left to the clock still turns cards up at random, so it wins the odd match by luck.)
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('card-golf', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});
