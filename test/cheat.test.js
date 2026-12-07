import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Cheat, TIMING, DEAL, MAX_LAYS, claimsAfter } from '../server/games/cheat.js';
import { cheatBot } from '../server/games/cheat-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new Cheat(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('the deal: 20 each, 12 aside unseen; hands secret', () => {
  const { g } = setup();
  assert.deepEqual(g.hands.map((h) => h.length), [DEAL, DEAL]);
  assert.equal(g.aside.length, 12);
  assert.equal(new Set([...g.hands.flat(), ...g.aside]).size, 52);
  assert.equal(g.hostView().hand, null);
  assert.equal(g.hostView().mine, null);
  assert.equal(g.playerView(0).hand.length, DEAL);
});

test('what you may say: any rank on an empty pile, else the same or one either side (Aces wrap)', () => {
  assert.equal(claimsAfter(null).length, 13);
  assert.deepEqual(claimsAfter('7'), ['6', '7', '8']);
  assert.deepEqual(claimsAfter('A'), ['K', 'A', '2']);
  assert.deepEqual(claimsAfter('K'), ['Q', 'K', 'A']);
});

test('laying: one to four of your own cards, a rank you may say; the cards stay hidden', () => {
  const { g } = setup();
  const s = g.turn;
  const h = g.hands[s];
  g.onInput(1 - s, { type: 'lay', cards: [g.hands[1 - s][0]], claim: '5' }); // not their turn
  g.onInput(s, { type: 'lay', cards: h.slice(0, 5), claim: '5' }); // five
  g.onInput(s, { type: 'lay', cards: [h[0], h[0]], claim: '5' }); // twice
  g.onInput(s, { type: 'lay', cards: ['ZZ'], claim: '5' });
  g.onInput(s, { type: 'lay', cards: [h[0]], claim: 'X' });
  assert.equal(g.pile.length, 0);
  g.onInput(s, { type: 'lay', cards: h.slice(0, 2), claim: '5' });
  assert.equal(g.pile.length, 2);
  assert.equal(g.turn, 1 - s);
  assert.deepEqual(g.hostView().last, { by: s, claim: '5', count: 2 });
  assert.equal(g.playerView(1 - s).mine.length, 0);
  assert.equal(g.playerView(s).mine.length, 2);
  const t = 1 - s;
  g.onInput(t, { type: 'lay', cards: [g.hands[t][0]], claim: '9' }); // not next to 5
  assert.equal(g.turn, t);
  g.onInput(t, { type: 'lay', cards: [g.hands[t][0]], claim: '4' });
  assert.equal(g.turn, s);
  g.onInput(s, { type: 'call' }); // calling is for the last lay, by the other: fine here
  assert.equal(g.phase, 'reveal');
});

test('a call: a lie picks up the pile, a true lay sends it to the caller; the right one starts', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const t = 1 - s;
  g.hands[s] = ['5S', '5H', '9C'];
  g.hands[t] = ['2S', '3S', '4S', '6S'];
  g.onInput(s, { type: 'lay', cards: ['5S', '9C'], claim: '5' }); // a lie
  g.onInput(t, { type: 'call' });
  assert.equal(g.reveal.lie, true);
  assert.equal(g.reveal.taker, s);
  assert.deepEqual(g.hostView().reveal.cards, ['5S', '9C'], 'turned over for all');
  assert.ok(g.hands[s].includes('9C'));
  assert.equal(g.pile.length, 0);
  assert.equal(g.turn, t, 'the caller was right');
  assert.deepEqual(g.playerView(t).known, ['5S', '9C'], 'they saw what went back');
  ctx.advance(TIMING.revealMs);
  assert.equal(g.phase, 'play');
  g.onInput(t, { type: 'lay', cards: ['6S'], claim: '6' }); // true
  g.onInput(s, { type: 'call' });
  assert.equal(g.reveal.taker, s, 'a wrong call picks up');
  assert.equal(g.turn, t);
});

test('your last cards: the other may call; a true lay (or no call) wins the round', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const t = 1 - s;
  g.hands[s] = ['7S'];
  g.onInput(s, { type: 'lay', cards: ['7S'], claim: '7' });
  assert.equal(g.phase, 'last');
  g.onInput(t, { type: 'lay', cards: [g.hands[t][0]], claim: '7' }); // not now
  g.onInput(t, { type: 'call' });
  ctx.advance(TIMING.revealMs);
  assert.equal(g.phase, 'roundEnd');
  assert.equal(g.result.winner, s);
  ctx.advance(TIMING.roundEndMs);
  assert.equal(g.round, 2);
  const u = g.turn;
  g.hands[u] = ['KS'];
  g.onInput(u, { type: 'lay', cards: ['KS'], claim: '2' }); // a lie
  g.onInput(1 - u, { type: 'call' });
  assert.ok(g.hands[u].includes('KS'), 'caught going out: picked up');
  ctx.advance(TIMING.revealMs);
  assert.equal(g.phase, 'play');
  g.hands[u] = ['QS'];
  g.hands[1 - u].push('JS');
  g.onInput(1 - u, { type: 'lay', cards: ['JS'], claim: 'J' });
  g.onInput(u, { type: 'lay', cards: ['QS'], claim: 'Q' });
  g.onInput(1 - u, { type: 'accept' });
  assert.equal(g.result.winner, u);
  assert.equal(g.scores[u], u === s ? 2 : 1);
});

test('out of time: a card is laid for you (true if it can be); at the end, it stands', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  g.hands[s] = ['3S', '8H'];
  g.rank = '9';
  ctx.advance(TIMING.turnMs);
  assert.deepEqual(g.last.cards, ['8H']);
  assert.equal(g.last.claim, '8');
  const t = g.turn;
  g.hands[t] = ['KD'];
  ctx.advance(TIMING.turnMs);
  assert.deepEqual(g.last.cards, ['KD']);
  assert.equal(g.last.claim, '8', 'a lie, said as the pile');
  assert.equal(g.phase, 'last');
  ctx.advance(TIMING.turnMs);
  assert.equal(g.result.winner, t);
});

test(`a round that runs to ${MAX_LAYS} lays goes to the smaller hand`, () => {
  const { g } = setup();
  g.lays = MAX_LAYS - 1;
  const s = g.turn;
  g.hands[1 - s].push('2D');
  g.onInput(s, { type: 'lay', cards: [g.hands[s][0]], claim: '5' });
  assert.equal(g.result.winner, s);
  assert.equal(g.result.long, true);
});

test('the computer calls a lie it can be sure of and lets a likely claim stand; Easy beats a player who leaves it to the clock', () => {
  const view = { phase: 'play', you: 0, turn: 0, round: 1, n: 5, hand: ['5S', '5H', '5D', '9C', 'KS'], handSizes: [5, 15], pile: 4, mine: [], known: [], rank: '5', prevRank: '4', claims: ['4', '5', '6'], last: { by: 1, claim: '5', count: 2 } };
  assert.equal(cheatBot(view, 'normal', seeded(1)).type, 'call');
  assert.equal(cheatBot(view, 'hard', seeded(1)).type, 'call');
  const likely = { ...view, hand: ['2S', '9C', 'KS'], last: { by: 1, claim: '5', count: 1 } };
  assert.equal(cheatBot(likely, 'normal', seeded(1)).type, 'lay');
  const going = { ...likely, phase: 'last' };
  assert.equal(cheatBot(going, 'normal', seeded(1)).type, 'call', 'their last cards: nothing to lose');
  const mv = cheatBot({ ...view, last: null }, 'normal', seeded(1));
  assert.deepEqual([mv.cards, mv.claim], [['5S', '5H', '5D'], '5']);
  for (let seed = 1; seed <= 4; seed++) {
    const cpu = seed % 2;
    assert.equal(play('cheat', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});
