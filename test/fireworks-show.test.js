import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FireworksShow, MAX_HINTS, FUSES, starsFor } from '../server/games/fireworks-show.js';
import { fireworksShowBot } from '../server/games/fireworks-show-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { ...settings };
  const g = new FireworksShow(ctx, seeded(4));
  g.start();
  return { ctx, g };
}
const card = (c, v) => ({ id: Math.random(), c, v, k: { c: null, v: null, nc: [], nv: [] } });

test('the deck: 50 cards in 5 colours (three 1s, two 2s to 4s, one 5); 4 colours is 40', () => {
  const { g } = setup();
  assert.equal(g.deck.length + 10, 50);
  const all = g.deck.concat(g.hands[0], g.hands[1]);
  assert.equal(all.filter((c) => c.c === 'red' && c.v === 1).length, 3);
  assert.equal(all.filter((c) => c.c === 'red' && c.v === 5).length, 1);
  const short = setup({ colours: 4 }).g;
  assert.equal(short.deck.length + 10, 40);
  assert.equal(short.view().maxScore, 20);
});

test('you never see your own cards; your partner does; the TV shows neither', () => {
  const { g } = setup();
  const tv = JSON.stringify(g.hostView());
  for (const s of [0, 1]) {
    const v = g.playerView(s);
    assert.deepEqual(v.partner, g.hands[1 - s].map((c) => ({ c: c.c, v: c.v })));
    assert.equal(JSON.stringify(v).includes('"id"'), false);
    assert.equal(v.known[s].length, 5);
  }
  assert.equal(tv.includes('"partner"'), false);
  assert.equal(g.hostView().hands, undefined);
});

test('a hint points out cards and rules the others out; it costs a 💡 and must touch something', () => {
  const { g } = setup();
  g.turn = 0;
  g.hands[1] = [card('red', 1), card('blue', 3), card('red', 4), card('green', 2), card('white', 5)];
  g.onInput(1, { type: 'hint', kind: 'colour', value: 'red' }); // not your turn
  g.onInput(0, { type: 'hint', kind: 'colour', value: 'yellow' }); // touches nothing
  g.onInput(0, { type: 'hint', kind: 'colour', value: 'pink' });
  assert.equal(g.hints, MAX_HINTS);
  g.onInput(0, { type: 'hint', kind: 'colour', value: 'red' });
  assert.equal(g.hints, MAX_HINTS - 1);
  assert.deepEqual(g.last.touched, [0, 2]);
  assert.equal(g.hands[1][0].k.c, 'red');
  assert.deepEqual(g.hands[1][1].k.nc, ['red']);
  assert.equal(g.turn, 1);
  g.onInput(1, { type: 'hint', kind: 'value', value: 9 });
  assert.equal(g.turn, 1);
});

test('play: a fitting card goes up; a wrong one burns a fuse; a 5 gives a 💡 back', () => {
  const { g } = setup();
  g.turn = 0;
  g.hands[0][0] = card('red', 1);
  g.onInput(0, { type: 'play', index: 0 });
  assert.equal(g.fireworks.red, 1);
  assert.equal(g.hands[0].length, 5);
  g.hands[1][0] = card('blue', 3);
  g.onInput(1, { type: 'play', index: 0 });
  assert.equal(g.fuses, FUSES - 1);
  assert.deepEqual(g.discards.at(-1), { c: 'blue', v: 3 });
  g.fireworks.green = 4;
  g.hints = 3;
  g.hands[0][1] = card('green', 5);
  g.onInput(0, { type: 'play', index: 1 });
  assert.equal(g.hints, 4);
});

test('throwing away gets a 💡 back, but not past 8', () => {
  const { g } = setup();
  g.turn = 0;
  g.onInput(0, { type: 'discard', index: 0 });
  assert.equal(g.turn, 0);
  g.hints = 5;
  g.onInput(0, { type: 'discard', index: 7 });
  g.onInput(0, { type: 'discard', index: 2 });
  assert.equal(g.hints, 6);
  assert.equal(g.discards.length, 1);
});

test('the show ends: three bangs; or the deck runs out and you each get one more turn', () => {
  let { g } = setup();
  for (let i = 0; i < FUSES; i++) {
    g.hands[g.turn][0] = card('white', 5);
    g.onInput(g.turn, { type: 'play', index: 0 });
  }
  assert.equal(g.phase, 'over');
  assert.equal(g.view().stars, 0);
  assert.equal(g.view().hands.length, 2);
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'play');

  ({ g } = setup());
  g.hints = 0;
  g.deck = g.deck.slice(0, 1);
  const first = g.turn;
  g.onInput(first, { type: 'discard', index: 0 }); // draws the last card
  assert.equal(g.finalTurns, 2);
  g.onInput(1 - first, { type: 'discard', index: 0 });
  assert.equal(g.phase, 'play');
  g.onInput(first, { type: 'discard', index: 0 });
  assert.equal(g.phase, 'over');
});

test('stars for the share of cards that went up', () => {
  assert.equal(starsFor(25, 25), 3);
  assert.equal(starsFor(18, 25), 2);
  assert.equal(starsFor(11, 25), 1);
  assert.equal(starsFor(10, 25), 0);
});

test('the computer teammate plays what it knows fits, and hints towards what you can play', () => {
  const { g } = setup();
  g.turn = 0;
  g.hands[0][2] = card('red', 1);
  g.hands[0][2].k = { c: 'red', v: 1, nc: [], nv: [] };
  assert.deepEqual(fireworksShowBot(g.playerView(0), 'normal', () => 0.5).index, 2);
  g.hands[0][2].k = { c: null, v: null, nc: [], nv: [] };
  g.hands[1] = [card('blue', 4), card('green', 1), card('red', 3), card('white', 2), card('yellow', 4)];
  const m = fireworksShowBot(g.playerView(0), 'hard', () => 0.5);
  assert.equal(m.type, 'hint');
  assert.ok((m.kind === 'value' && m.value === 1) || (m.kind === 'colour' && m.value === 'green'));
  // A single card pointed out: it takes that as "play this".
  g.onInput(0, m);
  assert.equal(fireworksShowBot(g.playerView(1), 'normal', () => 0.5).index, 1);
  // Two Hard teammates put on a better show than two Easy ones.
  let hard = 0;
  let easy = 0;
  for (let seed = 1; seed <= 6; seed++) {
    hard += play('fireworks-show', ['hard', 'hard'], { seed }).view.score;
    easy += play('fireworks-show', ['easy', 'easy'], { seed }).view.score;
  }
  assert.ok(hard > easy, hard + ' vs ' + easy);
});
