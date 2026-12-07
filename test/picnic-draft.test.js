import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PicnicDraft, TIMING, DEAL, tableScore, pizzaScores, cakeScores } from '../server/games/picnic-draft.js';
import { picnicDraftBot } from '../server/games/picnic-draft-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new PicnicDraft(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('scoring: fries in pairs, tacos in threes, dumplings, sandwiches (hot sauce triples the next), pizza and cake races', () => {
  assert.deepEqual(tableScore(['fries', 'fries', 'fries', 'taco', 'taco', 'taco', 'taco', 'dumpling', 'dumpling', 'dumpling']), { fries: 5, taco: 10, dumpling: 6, sandwich: 0 });
  assert.equal(tableScore(['sand1', 'sauce', 'sand3', 'sand2']).sandwich, 1 + 9 + 2);
  assert.equal(tableScore(Array(7).fill('dumpling')).dumpling, 15);
  assert.deepEqual(pizzaScores([['pizza3'], ['pizza1', 'pizza1']]), [6, 3]);
  assert.deepEqual(pizzaScores([['pizza2'], []]), [6, 0]);
  assert.deepEqual(pizzaScores([['pizza2'], ['pizza1', 'pizza1']]), [3, 3]);
  assert.deepEqual(cakeScores([2, 4]), [0, 6]);
  assert.deepEqual(cakeScores([1, 1]), [3, 3]);
});

test('a turn: you both pick in secret, then both picks show and the hands swap', () => {
  const { g } = setup();
  assert.deepEqual(g.hands.map((h) => h.length), [DEAL, DEAL]);
  const a = g.hands[0][2];
  const b = g.hands[1][0];
  const rest1 = g.hands[1].slice(1);
  g.onInput(0, { type: 'pick', i: 2 });
  g.onInput(0, { type: 'pick', i: 3 }); // once only
  assert.equal(g.phase, 'pick');
  assert.equal(g.hostView().lastPicks, null);
  assert.equal(g.playerView(1).theirHand, null, "their first hand isn't known yet");
  g.onInput(1, { type: 'pick', i: 0 });
  assert.equal(g.phase, 'reveal');
  assert.deepEqual(g.tables, [[a], [b]]);
  assert.deepEqual(g.hands[0], rest1, 'you now hold what they passed');
  assert.deepEqual(g.playerView(1).theirHand, g.hands[0]);
});

test('the fork: keep two cards in one turn, and the fork goes into the hand you pass', () => {
  const { ctx, g } = setup();
  g.tables[0] = ['fork'];
  g.hands[0] = ['taco', 'taco', 'fries', 'cake'];
  g.hands[1] = ['sand1', 'sand2', 'sand3', 'sauce'];
  g.onInput(1, { type: 'pick', i: 0, j: 1 }); // no fork: no
  assert.equal(g.picks[1], null);
  assert.equal(g.playerView(0).canFork, true);
  g.onInput(0, { type: 'pick', i: 0, j: 1 });
  g.onInput(1, { type: 'pick', i: 3 });
  assert.deepEqual(g.tables[0], ['taco', 'taco']);
  assert.deepEqual(g.hands[1].slice().sort(), ['cake', 'fork', 'fries']);
  ctx.advance(TIMING.revealMs);
  assert.equal(g.phase, 'pick');
});

test('a round ends when the cards run out (the last card is kept for you); cake counts at the end of the game', () => {
  const { ctx, g } = setup({ rounds: 1 });
  for (let t = 0; t < DEAL - 1; t++) {
    g.onInput(0, { type: 'pick', i: 0 });
    g.onInput(1, { type: 'pick', i: 0 });
    ctx.advance(TIMING.revealMs);
  }
  ctx.advance(TIMING.revealMs);
  assert.equal(g.phase, 'over');
  assert.deepEqual(g.tables.map((t) => t.length), [DEAL, DEAL]);
  assert.ok('cake' in g.result[0]);
  assert.equal(g.totals[0], g.result[0].total);
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'pick');
});

test('three rounds; out of time, the first card is kept for you', () => {
  const { ctx, g } = setup();
  const first = g.hands[1][0];
  g.onInput(0, { type: 'pick', i: 1 });
  ctx.advance(TIMING.pickMs);
  assert.equal(g.tables[1][0], first);
  for (let k = 0; k < 40 && g.phase !== 'over'; k++) ctx.advance(TIMING.pickMs + TIMING.revealMs + TIMING.roundEndMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.history.length, 3);
});

test('the computer finishes a set and takes away your best card, and Easy beats a player who leaves it to the clock', () => {
  const base = { phase: 'pick', you: 0, round: 1, rounds: 3, turn: 4, picked: [false, false], cakes: [0, 0], canFork: false };
  const mv = picnicDraftBot({ ...base, hand: ['sand1', 'taco', 'dumpling', 'pizza1'], tables: [['taco', 'taco'], []] }, 'normal', seeded(1));
  assert.equal(mv.i, 1, 'the third taco');
  // Their two tacos: Hard takes the taco away from them rather than keep its sandwich.
  const deny = picnicDraftBot({ ...base, hand: ['sand2', 'taco', 'fries'], tables: [[], ['taco', 'taco']] }, 'hard', seeded(1));
  assert.equal(deny.i, 1);
  // (A player left to the clock keeps whatever comes first, which now and then is a good hand.)
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('picnic-draft', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});
