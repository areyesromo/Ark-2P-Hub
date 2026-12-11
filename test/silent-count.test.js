import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SilentCount, TIMING, START_LIVES, starsFor } from '../server/games/silent-count.js';
import { silentCountBot } from '../server/games/silent-count-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { ...settings };
  const g = new SilentCount(ctx, seeded(3));
  g.start();
  return { ctx, g };
}
const go = (g) => { g.onInput(0, { type: 'ready' }); g.onInput(1, { type: 'ready' }); };
/** Play every card in the right order (the lowest of both hands each time). */
function playRight(g) {
  while (g.phase === 'play') g.onInput(g.hands[0][0] < (g.hands[1][0] ?? 999) ? 0 : 1, { type: 'play' });
}

test('stars for how far you got', () => {
  assert.equal(starsFor(10, 10), 3);
  assert.equal(starsFor(7, 10), 2);
  assert.equal(starsFor(4, 10), 1);
  assert.equal(starsFor(3, 10), 0);
});

test('level 1: a card each, secret; both ready before anything can be played', () => {
  const { g } = setup();
  assert.equal(g.phase, 'ready');
  assert.deepEqual(g.hands.map((h) => h.length), [1, 1]);
  g.onInput(0, { type: 'play' });
  assert.equal(g.pile.length, 0);
  const v1 = g.playerView(1);
  assert.equal(v1.hand.length, 1);
  assert.ok(!JSON.stringify(g.hostView()).includes('"hand"'));
  assert.equal(g.hostView().hands, undefined);
  go(g);
  assert.equal(g.phase, 'play');
});

test('in order: the level is cleared and the next deals one more card each', () => {
  const { ctx, g } = setup();
  go(g);
  playRight(g);
  assert.equal(g.phase, 'levelDone');
  assert.equal(g.lives, START_LIVES);
  ctx.advance(TIMING.levelMs);
  assert.equal(g.level, 2);
  assert.deepEqual(g.hands.map((h) => h.length), [2, 2]);
});

test('out of order: a life lost and the lower cards thrown away; no lives and it\'s over', () => {
  const { ctx, g } = setup({ levels: 6 });
  for (let lv = 1; lv < 3; lv++) { go(g); playRight(g); ctx.advance(TIMING.levelMs); }
  go(g);
  const hi = g.hands[0][0] > g.hands[1][0] ? 0 : 1;
  const lowCard = g.hands[1 - hi][0];
  g.onInput(hi, { type: 'play' });
  assert.equal(g.lives, START_LIVES - 1);
  assert.ok(g.thrown.includes(lowCard));
  assert.ok(g.last.missed.includes(lowCard));
  while (g.phase === 'play') {
    const wrong = g.hands[0].length && g.hands[1].length ? (g.hands[0][0] > g.hands[1][0] ? 0 : 1) : g.hands[0].length ? 0 : 1;
    g.onInput(wrong, { type: 'play' });
  }
  if (g.phase === 'levelDone') ctx.advance(TIMING.levelMs);
  while (g.phase !== 'over') {
    go(g);
    while (g.phase === 'play') g.onInput(g.hands[0].length && g.hands[1].length ? (g.hands[0][0] > g.hands[1][0] ? 0 : 1) : g.hands[0].length ? 0 : 1, { type: 'play' });
    if (g.phase === 'levelDone') ctx.advance(TIMING.levelMs);
  }
  assert.equal(g.lives, 0);
  assert.equal(g.hostView().winner, null);
  assert.ok(g.hostView().stars <= 1);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.level, 1);
});

test('all the levels cleared: three stars, and a bonus life on the way', () => {
  const { ctx, g } = setup({ levels: 6 });
  for (let lv = 1; lv <= 6; lv++) {
    if (lv === 4) assert.equal(g.lives, START_LIVES + 1);
    go(g);
    playRight(g);
    if (lv < 6) ctx.advance(TIMING.levelMs);
  }
  ctx.advance(TIMING.levelMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.hostView().stars, 3);
  assert.equal(g.hostView().won, true);
});

test('the computer partner: ready, then its lowest card on a count from the pile', () => {
  const { g } = setup();
  assert.equal(silentCountBot(g.playerView(0), 'hard').type, 'ready');
  go(g);
  const v = g.playerView(0);
  const m = silentCountBot(v, 'hard', () => 0.5);
  assert.equal(m.type, 'play');
  assert.ok(Math.abs(m.botDelayMs - Math.max(400, v.hand[0] * 250)) < 1);
  // Two Hard partners clear more levels than two Easy ones.
  let hard = 0;
  let easy = 0;
  for (let seed = 1; seed <= 6; seed++) {
    hard += play('silent-count', ['hard', 'hard'], { seed, limitMs: 6 * 3600 * 1000 }).view.cleared;
    easy += play('silent-count', ['easy', 'easy'], { seed, limitMs: 6 * 3600 * 1000 }).view.cleared;
  }
  assert.ok(hard > easy, hard + ' vs ' + easy);
});
