import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Expeditions, TIMING, HAND, fullDeck, expeditionScore, canPlay } from '../server/games/expeditions.js';
import { expeditionsBot } from '../server/games/expeditions-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new Expeditions(ctx, seeded(6));
  g.start();
  return { ctx, g };
}

test('the deck, scoring, and what may go on a row', () => {
  assert.equal(fullDeck().length, 60);
  assert.equal(expeditionScore([]), 0);
  assert.equal(expeditionScore(['Y2', 'Y3']), -15);
  assert.equal(expeditionScore(['Y0a', 'Y5', 'Y9', 'Y10']), (24 - 20) * 2);
  assert.equal(expeditionScore(['Y0a', 'Y0b', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7']), (27 - 20) * 3 + 20, 'eight cards: 20 more');
  assert.ok(canPlay([], 'Y0a') && canPlay(['Y0a'], 'Y0b') && canPlay(['Y0a'], 'Y2'));
  assert.ok(!canPlay(['Y4'], 'Y0a') && !canPlay(['Y4'], 'Y3') && canPlay(['Y4'], 'Y9'));
});

test('a turn: play a card, then draw; hands secret; checked input', () => {
  const { g } = setup();
  const s = g.turn;
  assert.equal(g.hands[s].length, HAND);
  assert.equal(g.hostView().hand, null);
  const card = g.hands[s][0];
  g.onInput(s, { type: 'draw', from: 'deck' }); // play first
  g.onInput(1 - s, { type: 'play', card: g.hands[1 - s][0], to: 'discard' }); // not their turn
  g.onInput(s, { type: 'play', card: 'Z9', to: 'row' });
  assert.equal(g.stage, 'play');
  g.onInput(s, { type: 'play', card, to: 'discard' });
  assert.equal(g.stage, 'draw');
  g.onInput(s, { type: 'draw', from: card[0] }); // not the card just thrown away
  assert.equal(g.stage, 'draw');
  g.onInput(s, { type: 'draw', from: 'deck' });
  assert.equal(g.hands[s].length, HAND);
  assert.equal(g.turn, 1 - s);
});

test('out of time throws a card away and draws; the round ends with the deck; a tie plays one more', () => {
  const { ctx, g } = setup({ rounds: 1 });
  while (g.phase === 'play') ctx.advance(TIMING.turnMs);
  assert.equal(g.deck.length, 0);
  assert.deepEqual(g.totals, [0, 0], 'nothing started, nothing scored');
  assert.equal(g.phase, 'roundEnd', 'level after the last round: one more');
  ctx.advance(TIMING.roundEndMs);
  assert.equal(g.round, 2);
  // Player 0 starts the desert with cards worth more than 20 and wins the extra round.
  g.rows[0].Y = ['Y8', 'Y9', 'Y10'];
  g.deck = ['G2'];
  if (g.turn !== 0) ctx.advance(TIMING.turnMs);
  ctx.advance(TIMING.turnMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  assert.deepEqual(g.totals, [7, 0]);
});

test('the computer starts strong expeditions only, and Easy beats a player who leaves it to the clock', () => {
  const rows = { Y: [], G: [], B: [], W: [], R: [] };
  const v = { phase: 'play', turn: 0, you: 0, stage: 'play', round: 1, n: 1, deck: 40, hand: ['Y4', 'Y7', 'Y9', 'Y10', 'G2', 'B3', 'W5', 'R2'], rows: [rows, { ...rows }], discards: { Y: [], G: [], B: [], W: [], R: [] }, played: null };
  const m = expeditionsBot(v, 'normal', seeded(1));
  assert.deepEqual([m.card, m.to], ['Y4', 'row'], 'the strong desert hand, lowest card first');
  for (let seed = 1; seed <= 3; seed++) {
    const cpu = seed % 2;
    assert.equal(play('expeditions', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu);
  }
});
