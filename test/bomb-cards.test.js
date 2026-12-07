import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BombCards, TIMING, DEAL } from '../server/games/bomb-cards.js';
import { bombCardsBot } from '../server/games/bomb-cards-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new BombCards(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('the deal: a Defuse each and five cards; one bomb in the deck; hands secret', () => {
  const { g } = setup();
  for (const s of [0, 1]) {
    assert.equal(g.hands[s].length, DEAL + 1);
    assert.ok(g.hands[s].includes('defuse'));
  }
  assert.equal(g.deck.filter((c) => c === 'bomb').length, 1);
  assert.equal(g.hostView().hand, null);
  assert.equal(g.hostView().know, null);
});

test('drawing ends the turn; skip ends it without drawing; attack gives the other two turns', () => {
  const { g } = setup();
  const s = g.turn;
  g.deck.push('sock');
  g.onInput(1 - s, { type: 'draw' }); // not their turn
  g.onInput(s, { type: 'draw' });
  assert.ok(g.hands[s].includes('sock'));
  assert.equal(g.turn, 1 - s);
  const t = g.turn;
  g.hands[t].push('attack', 'skip');
  const deck = g.deck.length;
  g.onInput(t, { type: 'play', card: 'attack' });
  assert.equal(g.deck.length, deck);
  assert.deepEqual([g.turn, g.turnsLeft], [s, 2]);
  g.hands[s].push('skip');
  g.onInput(s, { type: 'play', card: 'skip' });
  assert.deepEqual([g.turn, g.turnsLeft], [s, 1], 'one turn still to take');
  g.deck.push('duck');
  g.onInput(s, { type: 'draw' });
  assert.equal(g.turn, t);
});

test('peek shows you (alone) the top three, and what you know follows the draws', () => {
  const { g } = setup();
  const s = g.turn;
  g.hands[s].push('peek');
  g.deck.push('hat', 'duck', 'sock'); // top: sock, duck, hat
  g.onInput(s, { type: 'play', card: 'peek' });
  assert.deepEqual(g.playerView(s).know, ['sock', 'duck', 'hat']);
  assert.deepEqual(g.playerView(1 - s).know, []);
  g.onInput(s, { type: 'draw' });
  assert.deepEqual(g.playerView(s).know, ['duck', 'hat']);
  g.hands[1 - s].push('shuffle');
  g.onInput(1 - s, { type: 'play', card: 'shuffle' });
  assert.deepEqual(g.playerView(s).know, [], 'a shuffle and it is all unknown again');
});

test('the bomb: a Defuse saves you and you hide it again; without one you lose the round', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  g.deck.push('bomb');
  g.deck.splice(g.deck.indexOf('bomb'), 1);
  g.deck.push('bomb');
  g.onInput(s, { type: 'draw' });
  assert.equal(g.phase, 'defuse');
  assert.ok(!g.hands[s].includes('defuse'));
  g.onInput(s, { type: 'place', at: 99 });
  assert.equal(g.phase, 'defuse');
  g.onInput(s, { type: 'place', at: 0 });
  assert.equal(g.deck[g.deck.length - 1], 'bomb');
  assert.equal(g.playerView(s).know[0], 'bomb', 'you know where you put it');
  assert.equal(g.turn, 1 - s);
  g.hands[1 - s] = g.hands[1 - s].filter((c) => c !== 'defuse');
  g.onInput(1 - s, { type: 'draw' });
  assert.equal(g.phase, 'roundEnd');
  assert.deepEqual(g.result, { winner: s, bomb: 1 - s });
  ctx.advance(TIMING.roundEndMs);
  assert.equal(g.round, 2);
});

test('pairs steal at random; a favour waits for the other to choose', () => {
  const { g } = setup();
  const s = g.turn;
  g.hands[s] = ['duck', 'duck', 'favour'];
  g.hands[1 - s] = ['skip'];
  g.onInput(s, { type: 'pair', kind: 'duck' });
  assert.deepEqual(g.hands[s].slice().sort(), ['favour', 'skip']);
  assert.equal(g.playerView(s).got.card, 'skip');
  assert.equal(g.hostView().got, null);
  g.hands[1 - s] = ['hat', 'attack'];
  g.onInput(s, { type: 'play', card: 'favour' });
  assert.equal(g.phase, 'favour');
  g.onInput(s, { type: 'draw' }); // waiting
  g.onInput(1 - s, { type: 'give', card: 'hat' });
  assert.equal(g.phase, 'play');
  assert.ok(g.hands[s].includes('hat'));
  g.onInput(s, { type: 'pair', kind: 'hat' }); // only one
  assert.ok(g.hands[s].includes('hat'));
});

test('out of time: you draw; a favour gives a random card; a defused bomb goes anywhere', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const n = g.hands[s].length;
  g.deck.push('sock');
  ctx.advance(TIMING.turnMs);
  assert.equal(g.hands[s].length, n + 1);
  const t = g.turn;
  g.hands[t].push('favour');
  g.onInput(t, { type: 'play', card: 'favour' });
  const theirs = g.hands[1 - t].length;
  ctx.advance(TIMING.favourMs);
  assert.equal(g.hands[1 - t].length, theirs - 1);
  g.deck.splice(g.deck.indexOf('bomb'), 1);
  g.deck.push('bomb');
  g.onInput(t, { type: 'draw' });
  assert.equal(g.phase, 'defuse');
  ctx.advance(TIMING.defuseMs);
  assert.equal(g.phase, 'play');
  assert.equal(g.deck.filter((c) => c === 'bomb').length, 1);
});

test('the computer dodges a bomb it knows is on top; Easy beats a player who leaves it to the clock', () => {
  const view = { phase: 'play', you: 0, turn: 0, round: 1, n: 3, deck: 10, hand: ['defuse', 'skip', 'attack'], handSizes: [3, 4], know: ['bomb', null, 'duck'], used: [0, 0], turnsLeft: 1, lastMove: null };
  assert.equal(bombCardsBot(view, 'normal', seeded(1)).card, 'skip');
  assert.equal(bombCardsBot(view, 'hard', seeded(1)).card, 'attack');
  assert.equal(bombCardsBot({ ...view, phase: 'defuse' }, 'hard', seeded(1)).at, 0);
  assert.equal(bombCardsBot({ ...view, phase: 'favour', turn: 1, hand: ['defuse', 'skip', 'duck'] }, 'normal', seeded(1)).card, 'duck');
  for (let seed = 1; seed <= 4; seed++) {
    const cpu = seed % 2;
    assert.equal(play('bomb-cards', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 3 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});
