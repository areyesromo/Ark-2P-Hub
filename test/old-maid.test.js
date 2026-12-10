import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OldMaid, TIMING, MAID, MAX_SHUFFLES } from '../server/games/old-maid.js';
import { oldMaidBot } from '../server/games/old-maid-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new OldMaid(ctx, seeded(3));
  g.start();
  return { ctx, g };
}
const hand = (cards, from = 100) => cards.map((c, k) => ({ id: from + k, c }));

test('the deal: all 53 cards out, pairs down at once, no pair left in a hand', () => {
  const { g } = setup();
  const left = g.hands[0].length + g.hands[1].length;
  assert.equal(left + 2 * (g.pairs[0].length + g.pairs[1].length), 53);
  for (const h of g.hands) {
    const ranks = h.filter((x) => x.c !== MAID).map((x) => Number(x.c.slice(0, -1)));
    assert.equal(new Set(ranks).size, ranks.length);
  }
  assert.equal(g.hands.flat().filter((x) => x.c === MAID).length, 1);
});

test('taking a card: it lands on the end, a pair goes down, and then it\'s their turn', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.hands[s] = hand(['3h', '5s']);
  g.hands[o] = hand(['3d', MAID, '9c'], 200);
  g.onInput(o, { type: 'take', id: 100 }); // not their turn
  g.onInput(s, { type: 'take', id: 999 }); // no such card
  g.onInput(s, { type: 'take', id: 202 });
  assert.deepEqual(g.hands[s].map((x) => x.c), ['3h', '5s', '9c']);
  ctx.advance(TIMING.playedMs);
  assert.equal(g.turn, o);
  g.onInput(o, { type: 'take', id: 100 });
  assert.deepEqual(g.hands[o].map((x) => x.c), [MAID]);
  assert.deepEqual(g.lastMove.pair, ['3d', '3h']);
});

test('your phone shows where your Old Maid went, until they shuffle', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.hands[s] = hand(['3h', '5s']);
  g.hands[o] = hand(['3d', MAID, '7c'], 200);
  g.onInput(s, { type: 'take', id: 201 });
  assert.equal(g.playerView(o).maidAt, 201);
  assert.equal(g.playerView(s).maidAt, null);
  assert.equal(g.playerView(s).maidKnown, true);
  assert.equal(g.hostView().maidAt, null);
  ctx.advance(TIMING.playedMs);
  g.onInput(o, { type: 'shuffle' }); // it's their turn to take: only the holder shuffles
  g.onInput(s, { type: 'shuffle' });
  assert.equal(g.playerView(o).maidAt, null);
  for (let k = 1; k < MAX_SHUFFLES + 2; k++) g.onInput(s, { type: 'shuffle' });
  assert.equal(g.shuffles, MAX_SHUFFLES);
});

test('whoever holds the Old Maid at the end loses; best of three', () => {
  const { ctx, g } = setup({ games: 3 });
  const s = g.turn;
  const o = 1 - s;
  g.hands[s] = hand(['3h']);
  g.hands[o] = hand(['3d', MAID], 200);
  g.onInput(s, { type: 'take', id: 200 });
  assert.equal(g.phase, 'roundEnd');
  assert.equal(g.loser, o);
  assert.deepEqual([g.wins[s], g.wins[o]], [1, 0]);
  ctx.advance(TIMING.roundEndMs);
  assert.equal(g.phase, 'play');
  g.wins = [1, 1];
  const t = g.turn;
  g.hands[t] = hand([MAID, '4c']);
  g.hands[1 - t] = hand(['4s'], 200);
  g.onInput(t, { type: 'take', id: 200 });
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 1 - t);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'play');
});

test('the clock takes the card you pointed at, or any', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  const s = g.turn;
  const id = g.hands[1 - s][0].id;
  g.onInput(s, { type: 'point', id });
  assert.equal(g.hostView().point, id);
  ctx.advance(TIMING.turnMs);
  assert.equal(g.lastMove.id, id);
  assert.equal(g.lastMove.late, true);
});

test('you see your own hand, not theirs', () => {
  const { g } = setup();
  const v = g.playerView(0);
  assert.deepEqual(v.hand.map((x) => x.c), g.hands[0].map((x) => x.c));
  for (const x of g.hands[1]) assert.ok(!JSON.stringify(v).includes('"c":"' + x.c + '"'));
  assert.equal(g.hostView().hand, null);
});

test('the computer steers round its Old Maid and hides one you know about; Easy beats a player who leaves it to the clock', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.hands[s] = hand(['3h', '5s']);
  g.hands[o] = hand(['3d', MAID, '7c'], 200);
  g.onInput(s, { type: 'take', id: 201 });
  ctx.advance(TIMING.playedMs);
  for (let k = 0; k < 20; k++) assert.notEqual(oldMaidBot(g.playerView(o), 'normal', Math.random).id, 201);
  assert.equal(oldMaidBot(g.playerView(s), 'hard', seeded(1)).type, 'shuffle');
  assert.equal(oldMaidBot(g.playerView(s), 'normal', seeded(1)), null);
  let won = 0;
  for (let seed = 5; seed <= 12; seed++) {
    const cpu = seed % 2;
    if (play('old-maid', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner === cpu) won++;
  }
  assert.ok(won >= 5, 'won ' + won + ' of 8'); // (it's mostly luck)
});
