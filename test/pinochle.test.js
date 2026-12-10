import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pinochle, TIMING, trickWinner, legalPlays, meldOptions } from '../server/games/pinochle.js';
import { pinochleBot } from '../server/games/pinochle-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new Pinochle(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('the deal: 48 cards, 12 each, a trump turned up and 23 in the stock', () => {
  const { g } = setup();
  assert.deepEqual(g.hands.map((h) => h.length), [12, 12]);
  assert.equal(g.stock.length, 23);
  assert.equal(new Set([...g.hands[0], ...g.hands[1], ...g.stock, g.trumpCard]).size, 48);
  assert.equal(g.turn, 1 - g.dealer);
});

test('tricks: trump wins, else the higher of the led suit (10 beats K), a tie goes to the leader', () => {
  assert.equal(trickWinner('KH1', '10H1', 'S'), 1);
  assert.equal(trickWinner('AH1', '9S1', 'S'), 1);
  assert.equal(trickWinner('AH1', 'AD1', 'S'), 0);
  assert.equal(trickWinner('AH1', 'AH2', 'S'), 0);
});

test('the last 12 tricks: follow and beat if you can, else trump', () => {
  const hand = ['KH1', 'AH1', '9S1', 'JC1'];
  assert.deepEqual(legalPlays(hand, 'QH1', 'S', false), hand);
  assert.deepEqual(legalPlays(hand, 'QH1', 'S', true), ['KH1', 'AH1']);
  assert.deepEqual(legalPlays(hand, 'AH2', 'S', true), ['KH1', 'AH1']); // can't beat it: still follow
  assert.deepEqual(legalPlays(hand, 'QD1', 'S', true), ['9S1']);
  assert.deepEqual(legalPlays(['JC1'], 'QD1', 'S', true), ['JC1']);
});

test('melds: each needs a card from the hand, and a card can\'t be in two melds of the same kind', () => {
  const hand = ['AS1', '10S1', 'KS1', 'QS1', 'JS1', 'JD1', 'KH1', 'QH1', 'AH1', 'AD1', 'AC1', '9S1'];
  const ids = meldOptions(hand, {}, 'S').map((m) => m.id);
  for (const id of ['run', 'royal', 'marriageH', 'pinochle', 'aces', 'dix']) assert.ok(ids.includes(id), id);
  // After the run, its K and Q can't make a royal marriage, but the Q can still make a pinochle.
  const melded = {};
  for (const c of ['AS1', '10S1', 'KS1', 'QS1', 'JS1']) melded[c] = ['A'];
  const after = meldOptions(hand, melded, 'S');
  assert.ok(!after.some((m) => m.id === 'royal'));
  assert.ok(after.find((m) => m.id === 'pinochle').cards.includes('QS1'));
  // Everything already on the table: no meld without a new card.
  const all = {};
  for (const c of ['KH1', 'QH1']) all[c] = ['C'];
  const only = meldOptions(['KH1', 'QH1'], all, 'S');
  assert.ok(!only.some((m) => m.id === 'marriageH'));
});

test('a trick while there\'s stock: win, meld, then both draw', () => {
  const { ctx, g } = setup();
  const a = g.turn;
  const b = 1 - a;
  g.trump = 'S';
  g.hands[a] = ['9H1', 'KC1', 'QC1', ...g.hands[a].slice(3)];
  g.hands[b] = ['AS1', ...g.hands[b].slice(1)];
  g.onInput(b, { type: 'play', card: 'AS1' }); // not their turn
  g.onInput(a, { type: 'play', card: 'ZZ9' });
  g.onInput(a, { type: 'play', card: '9H1' });
  assert.equal(g.playerView(b).legal.length, 12); // no need to follow while there's stock
  assert.equal(g.hostView().hand, null);
  g.onInput(b, { type: 'play', card: 'AS1' });
  assert.equal(g.phase, 'trick');
  ctx.advance(TIMING.trickMs);
  // b took it; any meld of theirs comes first, then the draws.
  if (g.phase === 'meld') {
    assert.equal(g.turn, b);
    assert.ok(g.playerView(b).options.length);
    assert.equal(g.playerView(a).options, null);
    g.onInput(b, { type: 'meld', i: -1 });
  }
  assert.equal(g.phase, 'play');
  assert.equal(g.turn, b);
  assert.deepEqual(g.hands.map((h) => h.length), [12, 12]);
  assert.equal(g.stock.length, 21);
});

test('melding scores, shows the cards to both, and the dix swaps for the turned-up trump', () => {
  const { g } = setup();
  const s = g.turn;
  g.trump = 'H';
  g.trumpCard = 'AH2';
  g.hands[s] = ['9H1', 'KS1', 'QS1', 'JD1', ...g.hands[s].slice(4)].filter((c, i, l) => l.indexOf(c) === i);
  g.nextLeader = s;
  g.phase = 'meld';
  const options = meldOptions(g.hands[s], g.melded[s], g.trump);
  const dix = options.findIndex((m) => m.id === 'dix');
  g.onInput(s, { type: 'meld', i: dix });
  assert.equal(g.meldPts[s], 10);
  assert.ok(g.hands[s].includes('AH2'));
  assert.ok(!g.hands[s].includes('9H1'));
  assert.equal(g.trumpCard, '9H1'); // the 9 is turned up now, and the last card to be drawn
});

test('the hand\'s score: melds plus A, 10, K taken (and 10 for the last trick); a quick game ends at 500', () => {
  const { g } = setup({ target: 500 });
  assert.equal(g.target, 500);
  g.taken = [['AS1', '10S1', '9S1'], ['KH1']];
  g.meldPts = [40, 0];
  g.lastTrick = { winner: 1, cards: [] };
  g.scores = [470, 0];
  g.scoreHand();
  assert.deepEqual(g.result.gained, [60, 20]);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'play');
  assert.deepEqual(g.scores, [0, 0]);
});

test('the clock plays your lowest card, and skips a meld', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  const a = g.turn;
  ctx.advance(TIMING.turnMs);
  assert.equal(g.trick.length, 1);
  assert.equal(g.turn, 1 - a);
  ctx.advance(TIMING.turnMs);
  ctx.advance(TIMING.trickMs);
  if (g.phase === 'meld') ctx.advance(TIMING.meldMs);
  assert.equal(g.phase, 'play');
  assert.equal(g.stock.length, 21);
});

test('the computer: melds its biggest, and Easy beats an idle player', () => {
  const view = { phase: 'meld', turn: 0, you: 0, n: 1, options: [{ id: 'royal', points: 40 }, { id: 'run', points: 150 }, { id: 'dix', points: 10 }] };
  for (const level of ['easy', 'normal', 'hard']) assert.equal(pinochleBot(view, level, seeded(1)).i, 1);
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2 === 0;
    const { view: v } = play('pinochle', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 12 * 3600 * 1000 }); // to 1000: long enough for skill to show
    assert.equal(v.phase, 'over', 'seed ' + seed);
    assert.equal(v.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
