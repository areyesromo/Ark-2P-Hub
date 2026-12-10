import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DoubleMatch, TIMING, fits, colourBonus, makeDeck } from '../server/games/double-match.js';
import { doubleMatchBot } from '../server/games/double-match-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new DoubleMatch(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('the deck and the deal: 88 cards, seven each, two in the row', () => {
  assert.equal(makeDeck().length, 88);
  const { g } = setup();
  assert.deepEqual(g.hands.map((h) => h.length), [7, 7]);
  assert.equal(g.row.length, 2);
  assert.equal(g.deck.length, 88 - 16);
});

test('what matches: the same number, two that add up, and wilds', () => {
  assert.ok(fits('r7', ['b7']));
  assert.ok(!fits('r7', ['b6']));
  assert.ok(fits('r7', ['b3', 'g4']));
  assert.ok(!fits('r7', ['b3', 'g5']));
  assert.ok(fits('r7', ['y*']));
  assert.ok(fits('r7', ['y*', 'b6']));
  assert.ok(!fits('r7', ['y*', 'b7']));
  assert.ok(fits('g*', ['b9']));
  assert.ok(fits('g*', ['b4', 'r6']));
  assert.ok(!fits('g*', ['b4', 'r7']));
  assert.equal(colourBonus('r7', ['r7']), 1);
  assert.equal(colourBonus('r7', ['r3', 'r4']), 2);
  assert.equal(colourBonus('r7', ['r3', 'b4']), 0);
});

test('a turn: matches go, the colour bonus puts a card in the row, a double colour match makes the other draw', () => {
  const { g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.row = [{ card: 'r7', by: null }, { card: 'b5', by: null }];
  g.hands[s] = ['b1', 'r3', 'r4', 'b5', 'g9', 'y10'];
  g.onInput(o, { type: 'draw' }); // not their turn
  g.onInput(s, { type: 'match', slot: 0, cards: [0, 2] }); // 1 + 4 isn't 7
  assert.equal(g.matched, 0);
  g.onInput(s, { type: 'match', slot: 0, cards: [1, 2] });
  assert.equal(g.hands[o].length, 8);
  g.onInput(s, { type: 'draw' }); // no drawing once you've matched
  g.onInput(s, { type: 'match', slot: 1, cards: [1] }); // the blue 5 on the blue 5
  assert.deepEqual(g.hands[s], ['b1', 'g9', 'y10']);
  assert.equal(g.bonus, 2);
  g.onInput(s, { type: 'done' });
  assert.equal(g.step, 'bonus');
  g.onInput(s, { type: 'place', i: 2 });
  g.onInput(s, { type: 'place', i: 1 });
  assert.deepEqual(g.row.map((r) => r.card), ['y10', 'g9']);
  assert.equal(g.turn, o);
});

test('no match: draw, and if that doesn\'t match either, put a card in the row; the row fills to two', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  g.row = [{ card: 'r7', by: null }];
  g.hands[s] = ['b1', 'g9'];
  g.deck.push('y8');
  g.onInput(s, { type: 'done' }); // nothing matched yet
  g.onInput(s, { type: 'draw' });
  assert.equal(g.step, 'drawn');
  g.onInput(s, { type: 'place', i: 0 });
  assert.equal(g.row.length, 2);
  assert.equal(g.phase, 'played');
  ctx.advance(TIMING.playedMs);
  assert.equal(g.phase, 'play');
});

test('emptying your hand wins the hand and scores the other\'s; first to the target wins', () => {
  const { ctx, g } = setup({ target: 50 });
  const s = g.turn;
  g.row = [{ card: 'r7', by: null }, { card: 'b5', by: null }];
  g.hands[s] = ['b7'];
  g.hands[1 - s] = ['r*', 'g9', 'y10'];
  g.onInput(s, { type: 'match', slot: 0, cards: [0] });
  assert.equal(g.phase, 'handEnd');
  assert.equal(g.scores[s], 39);
  ctx.advance(TIMING.handEndMs);
  assert.equal(g.phase, 'play');
  g.scores[g.turn] = 45;
  const t = g.turn;
  g.row = [{ card: 'r7', by: null }];
  g.hands[t] = ['g7'];
  g.onInput(t, { type: 'match', slot: 0, cards: [0] });
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, t);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'play');
});

test('the clock draws and puts the drawn card in the row', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  const s = g.turn;
  g.row = [{ card: 'r7', by: null }];
  g.hands[s] = ['b1', 'g9'];
  g.deck.push('y8');
  ctx.advance(TIMING.turnMs);
  assert.deepEqual(g.row.map((r) => r.card).slice(0, 1), ['r7']);
  assert.ok(g.row.some((r) => r.card === 'g9') || g.row.some((r) => r.card === 'y8'));
  assert.equal(g.turn, 1 - s);
});

test('you see your own hand, not theirs', () => {
  const { g } = setup();
  const v = g.playerView(0);
  assert.deepEqual(v.hand, g.hands[0]);
  assert.ok(!JSON.stringify(v).includes(JSON.stringify(g.hands[1])));
  assert.equal(g.hostView().hand, null);
});

test('the computer finds the double colour match; Easy beats a player who leaves it to the clock', () => {
  const { g } = setup();
  const s = g.turn;
  g.row = [{ card: 'r7', by: null }, { card: 'b2', by: null }];
  g.hands[s] = ['b3', 'r3', 'r4', 'g7', 'y9'];
  const move = doubleMatchBot(g.playerView(s), 'hard', seeded(1));
  assert.deepEqual([move.type, move.slot, move.cards], ['match', 0, [1, 2]]);
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('double-match', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});

test('the phones match by the same rule as the server', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const window = {};
  runInNewContext(readFileSync(new URL('../public/games/double-match/cards.js', import.meta.url), 'utf8'), { window });
  const deck = [...new Set(makeDeck())];
  for (const row of deck) {
    for (const a of deck) {
      assert.equal(window.ArkDouble.fits(row, [a]), fits(row, [a]));
      for (const b of deck) assert.equal(window.ArkDouble.fits(row, [a, b]), fits(row, [a, b]), row + ' ' + a + ' ' + b);
    }
  }
});

test('after drawing, only the drawn card can match, and that ends the turn', () => {
  const { g } = setup();
  const s = g.turn;
  g.row = [{ card: 'r7', by: null }, { card: 'b5', by: null }];
  g.hands[s] = ['g7'];
  g.deck.push('y5');
  g.onInput(s, { type: 'draw' });
  const drew = g.drew;
  g.onInput(s, { type: 'match', slot: 0, cards: [1 - drew] }); // the 7 was there before: not now
  assert.equal(g.matched, 0);
  g.onInput(s, { type: 'match', slot: 1, cards: [drew] });
  assert.equal(g.turn, 1 - s);
});
