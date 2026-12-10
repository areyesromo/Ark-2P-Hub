import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Canasta, TIMING, meldOk, value, openingNeed, makeDeck, meldPoints } from '../server/games/canasta.js';
import { canastaBot } from '../server/games/canasta-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new Canasta(ctx, seeded(3));
  g.start();
  return { ctx, g };
}
// Give the player whose turn it is this hand, at the meld step.
function hand(g, cards, step = 'meld') {
  g.hands[g.turn] = cards.slice();
  g.step = step;
  return g.turn;
}

test('the deck and the deal: 108 cards, fifteen each, red 3s down by themselves', () => {
  assert.equal(makeDeck().length, 108);
  const { g } = setup();
  for (const s of [0, 1]) {
    assert.equal(g.hands[s].length, 15);
    assert.ok(!g.hands[s].some((c) => c === '3h' || c === '3d'));
  }
  assert.ok(g.pile.length >= 1);
});

test('melds, card values and the opening count', () => {
  assert.ok(meldOk(7, ['7s', '7h', '7d']));
  assert.ok(meldOk(7, ['7s', '7h', '2c']));
  assert.ok(!meldOk(7, ['7s', '2h', 'X'])); // two natural cards at least
  assert.ok(!meldOk(7, ['7s', '7h', '2h', '2c', 'X', 'X'])); // three wilds at most
  assert.ok(!meldOk(3, ['3s', '3c', '3s']));
  assert.deepEqual(['X', '2h', '1s', '13d', '7c', '3s', '3h'].map(value), [50, 20, 20, 10, 5, 5, 100]);
  assert.deepEqual([-10, 0, 1500, 3000].map(openingNeed), [15, 50, 90, 120]);
  assert.equal(meldPoints({ rank: 9, cards: ['9s', '9s', '9h', '9h', '9d', '9c', '9c'] }), 570);
  assert.equal(meldPoints({ rank: 9, cards: ['9s', '9s', '9h', '9h', '9d', '9c', '2c'] }), 380);
});

test('the first meld must be worth 50; then you add to it and throw a card away', () => {
  const { ctx, g } = setup();
  const s = hand(g, ['5s', '5h', '5d', '13s', '13h', '13d', '9c', '10c']);
  g.onInput(s, { type: 'meld', groups: [[0, 1, 2]] }); // 15: not enough
  assert.equal(g.melds[s].length, 0);
  g.onInput(s, { type: 'meld', groups: [[0, 1, 2], [3, 4, 5]] }); // 15 + 30 = 45: still not
  assert.equal(g.melds[s].length, 0);
  g.hands[s].push('X');
  g.onInput(s, { type: 'meld', groups: [[0, 1, 2], [3, 4, 5, 8]] });
  assert.equal(g.melds[s].length, 2);
  assert.ok(g.opened[s]);
  assert.deepEqual(g.hands[s], ['9c', '10c']);
  g.onInput(s, { type: 'discard', i: 0 });
  assert.equal(g.turn, 1 - s);
  ctx.advance(TIMING.playedMs);
  assert.equal(g.step, 'draw');
});

test('taking the pile: a natural pair when it\'s frozen, the top card on your meld once you\'re down', () => {
  const { g } = setup();
  const s = hand(g, ['8s', '8h', '13c', '13d', '4c'], 'draw');
  g.pile = ['6c', '9d', '8d'];
  g.frozen = false;
  g.need[s] = 15;
  g.onInput(s, { type: 'pile', cards: [0, 4] }); // not an 8 with it
  assert.equal(g.step, 'draw');
  g.onInput(s, { type: 'pile', cards: [0, 1] });
  assert.equal(g.step, 'meld');
  assert.deepEqual(g.melds[s][0], { rank: 8, cards: ['8d', '8s', '8h'] });
  assert.deepEqual(g.pile, []);
  assert.ok(g.hands[s].includes('6c') && g.hands[s].includes('9d'));
  // Once down, a top card that matches your meld takes the pile by itself; a wild in it freezes it.
  g.step = 'draw';
  g.pile = ['2s', '5c', '8c'];
  g.frozen = true;
  g.onInput(s, { type: 'pile', cards: [] });
  assert.equal(g.step, 'draw');
  g.frozen = false;
  g.onInput(s, { type: 'pile', cards: [] });
  assert.equal(g.melds[s][0].cards.length, 4);
});

test('a black 3 or a wild on top: nobody takes the pile', () => {
  const { g } = setup();
  const s = hand(g, ['3c', '3s', '9h', '9d'], 'draw');
  g.pile = ['9s', '3s'];
  g.onInput(s, { type: 'pile', cards: [0, 1] });
  assert.equal(g.step, 'draw');
  g.pile = ['9s', '2h'];
  g.onInput(s, { type: 'pile', cards: [2, 3] });
  assert.equal(g.step, 'draw');
});

test('going out needs two canastas; the hand is scored and the match goes to 2500', () => {
  const { g } = setup({ target: 2500 });
  const s = hand(g, ['9c', '4h']);
  g.opened[s] = true;
  g.melds[s] = [{ rank: 13, cards: ['13s', '13s', '13h', '13h', '13d', '13d', '13c'] }];
  g.onInput(s, { type: 'add', rank: 13, cards: [1] }); // not a King
  g.onInput(s, { type: 'discard', i: 0 });
  assert.deepEqual(g.hands[s], ['4h']);
  // Next turn: with one canasta the last card can't go...
  g.turn = s;
  g.phase = 'play';
  g.step = 'meld';
  g.onInput(s, { type: 'discard', i: 0 });
  assert.deepEqual(g.hands[s], ['4h']);
  // ...with two it can.
  g.melds[s].push({ rank: 12, cards: ['12s', '12s', '12h', '12h', '12d', '12d', '2c'] });
  g.scores = [2000, 2000];
  g.onInput(s, { type: 'discard', i: 0 });
  assert.equal(g.result.out, s);
  const row = g.result.rows[s];
  assert.equal(row.bonus, 800);
  assert.equal(row.out, 100);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, s);
});

test('the clock draws and throws away the cheapest card', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  const s = g.turn;
  const before = g.hands[s].length;
  ctx.advance(TIMING.turnMs);
  assert.equal(g.turn, 1 - s);
  assert.equal(g.lastMove.late, true);
  assert.equal(g.hands[s].length, before + 1); // two drawn, one thrown
});

test('you see your own hand, not theirs', () => {
  const { g } = setup();
  const v = g.playerView(0);
  assert.deepEqual(v.hand, g.hands[0]);
  assert.ok(!JSON.stringify(v).includes(JSON.stringify(g.hands[1])));
  assert.equal(g.hostView().hand, null);
});

test('the computer opens when it can; Easy beats a player who leaves it to the clock', () => {
  const { g } = setup();
  const s = hand(g, ['1s', '1h', '1d', '5c', '9h', '11d']);
  const move = canastaBot(g.playerView(s), 'normal', seeded(1));
  assert.deepEqual([move.type, move.groups], ['meld', [[0, 1, 2]]]);
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('canasta', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 30 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});

test('the phones check melds and count cards the same as the server', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const { rankFor } = await import('../server/games/canasta.js');
  const window = {};
  runInNewContext(readFileSync(new URL('../public/games/canasta/cards.js', import.meta.url), 'utf8'), { window });
  const C = window.ArkCanasta;
  const deck = [...new Set(makeDeck())];
  for (const c of deck) assert.equal(C.value(c), value(c), c);
  const rng = seeded(9);
  for (let k = 0; k < 3000; k++) {
    const n = 2 + Math.floor(rng() * 6);
    const cards = Array.from({ length: n }, () => deck[Math.floor(rng() * deck.length)]);
    assert.equal(C.rankFor(cards), rankFor(cards));
    for (const r of [1, 3, 7, 13]) assert.equal(C.meldOk(r, cards), meldOk(r, cards), r + ' ' + cards);
  }
});

test('one card left, nothing to draw: the hand ends instead of sticking', () => {
  const { g } = setup();
  const s = hand(g, ['9c']);
  g.stock = [];
  g.onInput(s, { type: 'discard', i: 0 });
  assert.equal(g.phase === 'handEnd' || g.phase === 'over', true);
  assert.equal(g.result.out, null);
});
