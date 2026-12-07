import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PalaceLetters, TIMING, mustDuchess } from '../server/games/palace-letters.js';
import { palaceLettersBot } from '../server/games/palace-letters-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new PalaceLetters(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

/** Give the player on turn `mine` (two cards) and the other `theirs`. */
function deal(g, mine, theirs) {
  const s = g.turn;
  g.hands[s] = mine;
  g.hands[1 - s] = [theirs];
  return s;
}

test('the deal: one set aside, three face up, one each; the one on turn draws; hands secret', () => {
  const { g } = setup();
  assert.equal(g.faceUp.length, 3);
  assert.ok(g.aside);
  assert.equal(g.hands[g.turn].length, 2);
  assert.equal(g.hands[1 - g.turn].length, 1);
  assert.equal(g.deck.length, 16 - 1 - 3 - 3);
  assert.equal(g.hostView().hand, null);
  assert.equal(g.hostView().aside, null);
  assert.equal(g.playerView(0).hand.length, g.hands[0].length);
});

test('the Guard: name their card and they are out (not a Guard, and not under the Healer)', () => {
  const { g } = setup();
  const s = deal(g, ['guard:1', 'king:1'], 'wizard:1');
  g.onInput(s, { type: 'play', card: 'guard:1', guess: 'guard' });
  g.onInput(s, { type: 'play', card: 'guard:1', guess: 'fool' });
  assert.equal(g.hands[s].length, 2);
  g.onInput(s, { type: 'play', card: 'guard:1', guess: 'wizard' });
  assert.equal(g.phase, 'roundEnd');
  assert.deepEqual(g.result, { winner: s, how: 'out' });
  assert.ok(g.played[1 - s].includes('wizard:1'), 'their card is shown');
});

test('the Seer shows you (alone) their card; the King swaps and you both know', () => {
  const { ctx, g } = setup();
  const s = deal(g, ['seer:1', 'king:1'], 'healer:2');
  g.onInput(s, { type: 'play', card: 'seer:1' });
  assert.equal(g.playerView(s).known, 'healer:2');
  assert.equal(g.playerView(s).seen.card, 'healer:2');
  assert.equal(g.playerView(1 - s).known, null);
  assert.equal(g.playerView(1 - s).exposed, 'healer:2', 'they know you saw');
  assert.equal(g.hostView().seen, null);
  ctx.advance(TIMING.playedMs);
  const t = g.turn;
  g.hands[t] = ['healer:2', 'princess:1'];
  g.onInput(t, { type: 'play', card: 'healer:2' }); // (the card they knew of goes)
  assert.equal(g.playerView(s).known, null);
  ctx.advance(TIMING.playedMs);
  assert.equal(g.turn, s);
  g.hands[s] = ['king:1', 'guard:3'];
  g.onInput(s, { type: 'play', card: 'king:1' }); // under the Healer: nothing
  assert.deepEqual(g.hands[s], ['guard:3']);
  assert.equal(g.lastMove.blocked, true);
});

test('the Duelist: the lower card is out; a tie, nothing (and you both know)', () => {
  const { g } = setup();
  let s = deal(g, ['duelist:1', 'king:1'], 'wizard:1');
  g.onInput(s, { type: 'play', card: 'duelist:1' });
  assert.equal(g.result.winner, s);
  const h = setup();
  s = deal(h.g, ['duelist:1', 'wizard:2'], 'wizard:1');
  h.g.onInput(s, { type: 'play', card: 'duelist:1' });
  assert.equal(h.g.phase, 'played');
  assert.equal(h.g.playerView(s).known, 'wizard:1');
  assert.equal(h.g.playerView(1 - s).known, 'wizard:2');
});

test('the Wizard: they throw their card away and draw (a Princess thrown away is out); you must play the Duchess with a King', () => {
  const { g } = setup();
  let s = deal(g, ['wizard:1', 'seer:1'], 'guard:4');
  const top = g.deck[g.deck.length - 1];
  g.onInput(s, { type: 'play', card: 'wizard:1', target: 'them' });
  assert.deepEqual(g.hands[1 - s], [top]);
  const h = setup();
  s = deal(h.g, ['wizard:1', 'seer:1'], 'princess:1');
  h.g.onInput(s, { type: 'play', card: 'wizard:1', target: 'them' });
  assert.equal(h.g.result.winner, s);
  const k = setup();
  s = deal(k.g, ['duchess:1', 'king:1'], 'guard:1');
  assert.ok(mustDuchess(k.g.hands[s]));
  k.g.onInput(s, { type: 'play', card: 'king:1' });
  assert.equal(k.g.hands[s].length, 2);
  k.g.onInput(s, { type: 'play', card: 'princess:1' }); // not theirs to play
  k.g.onInput(s, { type: 'play', card: 'duchess:1' });
  assert.deepEqual(k.g.hands[s], ['king:1']);
});

test('the deck runs dry: the higher card wins (a tie, the higher total played); first to the tokens wins', () => {
  const { ctx, g } = setup({ wins: 1 });
  const s = deal(g, ['guard:1', 'princess:1'], 'king:1');
  g.deck = [];
  g.onInput(s, { type: 'play', card: 'guard:1', guess: 'seer' });
  ctx.advance(TIMING.playedMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, s);
  assert.equal(g.hostView().aside !== undefined, true);
});

test('out of time: a card is played for you (never the Princess)', () => {
  const { ctx, g } = setup();
  const s = deal(g, ['princess:1', 'seer:2'], 'guard:1');
  ctx.advance(TIMING.turnMs);
  assert.deepEqual(g.hands[s], ['princess:1']);
});

test('the computer names a card it knows, and Easy beats a player who leaves it to the clock', () => {
  const base = { phase: 'play', you: 0, turn: 0, round: 1, n: 3, deck: 6, faceUp: ['seer:1', 'guard:5', 'king:1'], played: [[], []], safe: [false, false], known: 'wizard:2', exposed: null, handSizes: [2, 1] };
  const mv = palaceLettersBot({ ...base, hand: ['guard:1', 'healer:1'] }, 'normal', seeded(1));
  assert.deepEqual([mv.card, mv.guess], ['guard:1', 'wizard']);
  const duel = palaceLettersBot({ ...base, hand: ['duelist:1', 'princess:1'] }, 'hard', seeded(1));
  assert.equal(duel.card, 'duelist:1');
  const low = palaceLettersBot({ ...base, known: null, hand: ['princess:1', 'healer:1'] }, 'easy', seeded(1));
  assert.equal(low.card, 'healer:1', 'never the Princess');
  // (A round is short and luck plays its part: the odd match goes to the player left to the clock.)
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('palace-letters', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});
