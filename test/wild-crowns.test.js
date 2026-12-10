import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WildCrowns, TIMING, arrange, points } from '../server/games/wild-crowns.js';
import { wildCrownsBot } from '../server/games/wild-crowns-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new WildCrowns(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('the deal: three cards and 3s wild, one more card and the wild moves up each hand', () => {
  const { ctx, g } = setup({ timer: 'off' });
  assert.deepEqual(g.hands.map((h) => h.length), [3, 3]);
  assert.equal(g.wild, 3);
  assert.equal(g.deck.length + g.discard.length + 6, 2 * 5 * 11 + 6);
  g.endRound();
  ctx.advance(TIMING.roundEndMs);
  assert.equal(g.round, 2);
  assert.deepEqual(g.hands.map((h) => h.length), [4, 4]);
  assert.equal(g.wild, 4);
});

test('laying a hand down: sets, runs and wilds filling the gaps', () => {
  assert.equal(arrange(['5s', '6s', '8s', '13h', '13d'], 13).dead, 0); // 5 6 (K) 8 and... the other King fills in
  assert.equal(arrange(['7h', '7d', '7s'], 3).dead, 0);
  assert.equal(arrange(['4s', '5s', '5s', '6s', '6s', '7s'], 9).groups.length, 2);
  assert.equal(arrange(['4s', '9h', 'X'], 3).dead, 4 + 9 + 50);
  assert.equal(arrange(['4s', '5s', 'X'], 3).dead, 0);
  assert.equal(points('X', 3), 50);
  assert.equal(points('3h', 3), 20);
  assert.equal(points('12h', 3), 12);
});

test('a turn: draw, throw away; going out gives the other one last turn, then the hand is scored', () => {
  const { ctx, g } = setup({ timer: 'off' });
  const s = g.turn;
  const o = 1 - s;
  g.onInput(o, { type: 'draw', from: 'deck' }); // not their turn
  g.onInput(s, { type: 'discard', i: 0 }); // must draw first
  assert.equal(g.hands[s].length, 3);
  g.hands[s] = ['7h', '7d', '13c'];
  g.discard.push('7s');
  g.onInput(s, { type: 'draw', from: 'discard' });
  assert.deepEqual(g.hands[s], ['7s', '7h', '7d', '13c']);
  g.onInput(s, { type: 'discard', i: 3 });
  assert.equal(g.out, s);
  ctx.advance(TIMING.playedMs);
  assert.equal(g.turn, o);
  g.hands[o] = ['5s', '9h', '12d'];
  g.onInput(o, { type: 'draw', from: 'deck' });
  g.hands[o] = ['5s', '9h', '12d', 'X'];
  g.onInput(o, { type: 'discard', i: 3 });
  assert.equal(g.phase, 'roundEnd');
  assert.deepEqual(g.history[0], o === 0 ? [26, 0] : [0, 26]);
});

test('lowest total after the last hand wins; the quick game plays six', () => {
  const { g } = setup({ timer: 'off', length: 'quick' });
  assert.equal(g.rounds, 6);
  g.round = 6;
  g.totals = [40, 30];
  g.hands = [['3s', '4s', '5s', '6s', '7s', '8s', '9s', '10s'], ['13h', '11d', '9c', '5s', '4h', '6t', '10d', '12s']];
  g.endRound();
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0); // 40 vs 30 + the second hand's points
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'play');
  assert.equal(g.round, 1);
});

test('the clock draws from the deck and throws that card away', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const before = g.hands[s].slice();
  ctx.advance(TIMING.turnMs);
  assert.deepEqual(g.hands[s], before);
  assert.equal(g.lastMove.late, true);
});

test('you see your own hand, not theirs', () => {
  const { g } = setup();
  const v = g.playerView(0);
  assert.deepEqual(v.hand, g.hands[0]);
  assert.ok(!JSON.stringify(v).includes(JSON.stringify(g.hands[1])));
  assert.equal(g.hostView().hand, null);
});

test('the computer takes a card that helps and goes out; Easy beats a player who leaves it to the clock', () => {
  const { g } = setup({ timer: 'off' });
  const s = g.turn;
  g.hands[s] = ['7h', '7d', '13c'];
  g.discard.push('7s');
  let move = wildCrownsBot(g.playerView(s), 'normal', seeded(1));
  assert.deepEqual([move.type, move.from], ['draw', 'discard']);
  g.onInput(s, move);
  move = wildCrownsBot(g.playerView(s), 'hard', seeded(1));
  assert.equal(g.hands[s][move.i], '13c');
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('wild-crowns', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});

test('everyone sees the card each took off the discard', () => {
  const { g } = setup({ timer: 'off' });
  const s = g.turn;
  const top = g.discard[g.discard.length - 1];
  g.onInput(s, { type: 'draw', from: 'discard' });
  assert.equal(g.hostView().took[s], top);
});
