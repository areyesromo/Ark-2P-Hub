import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BluffCourt, TIMING, MAX_TURNS } from '../server/games/bluff-court.js';
import { bluffCourtBot } from '../server/games/bluff-court-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new BluffCourt(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

/** Give the players these roles. */
function deal(g, a, b) {
  g.cards = [a.map((role) => ({ role, up: false })), b.map((role) => ({ role, up: false }))];
}

test('the deal: two secret roles each, 1 coin for the first player and 2 for the other', () => {
  const { g } = setup();
  const s = g.turn;
  assert.deepEqual([g.coins[s], g.coins[1 - s]], [1, 2]);
  assert.equal(g.deck.length, 11);
  assert.deepEqual(g.playerView(s).cards[1 - s], [{ role: null, up: false }, { role: null, up: false }]);
  assert.equal(g.playerView(s).cards[s][0].role, g.cards[s][0].role);
  assert.equal(g.hostView().cards[0][0].role, null);
});

test('Income and the Banker; a bluff called turns a card of the liar up and the move fails', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  deal(g, ...(s === 0 ? [['lady', 'envoy'], ['rogue', 'pirate']] : [['rogue', 'pirate'], ['lady', 'envoy']]));
  g.onInput(o, { type: 'action', kind: 'income' }); // not their turn
  g.onInput(s, { type: 'action', kind: 'tax' }); // a bluff: no Banker
  assert.equal(g.phase, 'respond');
  g.onInput(o, { type: 'respond', answer: 'challenge' });
  assert.equal(g.phase, 'lose');
  assert.equal(g.waitingOn(), s);
  g.onInput(s, { type: 'lose', i: 1 });
  assert.equal(g.cards[s][1].up, true);
  assert.equal(g.coins[s], 1, 'no coins');
  ctx.advance(TIMING.showMs);
  assert.equal(g.turn, o);
  g.onInput(o, { type: 'action', kind: 'income' });
  assert.equal(g.coins[o], 3);
});

test('an honest claim called: the doubter loses a card and the claimer gets a new one; then a block', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.coins[s] = 3;
  const mine = ['rogue', 'banker'];
  const theirs = ['envoy', 'pirate'];
  deal(g, ...(s === 0 ? [mine, theirs] : [theirs, mine]));
  g.onInput(s, { type: 'action', kind: 'rogue' });
  assert.equal(g.coins[s], 0, 'paid 3');
  g.onInput(o, { type: 'respond', answer: 'challenge' });
  assert.equal(g.event.truth, true);
  g.onInput(o, { type: 'lose', i: 0 });
  ctx.advance(TIMING.showMs);
  // Still in: they may block with the Lady (a bluff), and the Rogue's player calls it.
  assert.equal(g.phase, 'respond');
  assert.deepEqual(g.playerView(o).blockWith, ['lady']);
  assert.equal(g.playerView(o).canChallenge, false);
  g.onInput(o, { type: 'respond', answer: 'block', role: 'lady' });
  g.onInput(s, { type: 'blockRespond', answer: 'challenge' });
  assert.equal(g.phase, 'handEnd', 'their last card goes');
  assert.equal(g.handWinner, s);
});

test('stealing, blocks and the Envoy', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  deal(g, ...(s === 0 ? [['envoy', 'lady'], ['pirate', 'banker']] : [['pirate', 'banker'], ['envoy', 'lady']]));
  g.onInput(s, { type: 'action', kind: 'steal' });
  g.onInput(o, { type: 'respond', answer: 'block', role: 'pirate' });
  g.onInput(s, { type: 'blockRespond', answer: 'accept' });
  ctx.advance(TIMING.showMs);
  g.onInput(o, { type: 'action', kind: 'steal' });
  g.onInput(s, { type: 'respond', answer: 'allow' });
  assert.deepEqual([g.coins[o], g.coins[s]], [3, 0]);
  ctx.advance(TIMING.showMs);
  g.onInput(s, { type: 'action', kind: 'exchange' });
  g.onInput(o, { type: 'respond', answer: 'allow' });
  assert.equal(g.phase, 'exchange');
  const drawn = g.playerView(s).drawn;
  assert.equal(drawn.length, 2);
  assert.equal(g.playerView(o).drawn, null);
  g.onInput(s, { type: 'exchange', keep: [2, 3] });
  assert.deepEqual(g.cards[s].map((c) => c.role), drawn);
  assert.equal(g.deck.length, 11);
});

test('an Overthrow costs 7 and cannot be stopped; with 10 coins you must; first to the hands wins', () => {
  const { ctx, g } = setup({ wins: 1 });
  const s = g.turn;
  g.coins[s] = 10;
  g.onInput(s, { type: 'action', kind: 'income' });
  assert.equal(g.phase, 'action');
  g.onInput(s, { type: 'action', kind: 'coup' });
  assert.equal(g.coins[s], 3);
  assert.equal(g.phase, 'lose');
  ctx.advance(TIMING.turnMs); // their first card goes
  assert.equal(g.cards[1 - s].filter((c) => c.up).length, 1);
  g.cards[1 - s].forEach((c) => { c.up = true; });
  g.cards[1 - s][1].up = false;
  g.endHand(s);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, s);
});

test(`out of time: Income, letting it go; a hand stops after ${MAX_TURNS} turns`, () => {
  const { ctx, g } = setup();
  const s = g.turn;
  ctx.advance(TIMING.turnMs);
  assert.equal(g.coins[s], 2);
  ctx.advance(TIMING.showMs);
  g.onInput(1 - s, { type: 'action', kind: 'tax' });
  ctx.advance(TIMING.turnMs);
  assert.equal(g.coins[1 - s], 5);
  g.turns = MAX_TURNS - 1;
  g.cards[s][0].up = true;
  ctx.advance(TIMING.showMs);
  assert.equal(g.handWinner, 1 - s, 'more cards face down');
});

test('the computer blocks with a card it holds, calls an impossible claim, and Easy beats a player who leaves it to the clock', () => {
  const base = { phase: 'respond', you: 0, waiting: 0, hand: 1, n: 3, coins: [2, 3], claims: [[], []], canChallenge: true };
  const steal = bluffCourtBot({ ...base, cards: [[{ role: 'envoy', up: false }, { role: 'lady', up: false }], [{ role: null, up: false }, { role: null, up: false }]], act: { by: 1, kind: 'steal' }, blockWith: ['pirate', 'envoy'] }, 'easy', seeded(1));
  assert.deepEqual([steal.answer, steal.role], ['block', 'envoy']);
  // All three Bankers are accounted for: a Banker claim must be a bluff.
  const cards = [[{ role: 'banker', up: false }, { role: 'banker', up: true }], [{ role: 'banker', up: true }, { role: null, up: false }]];
  assert.equal(bluffCourtBot({ ...base, cards, act: { by: 1, kind: 'tax' }, blockWith: [] }, 'easy', seeded(1)).answer, 'challenge');
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('bluff-court', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});
