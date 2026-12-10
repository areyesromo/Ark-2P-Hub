import { test } from 'node:test';
import assert from 'node:assert/strict';
import { War, TIMING, QUICK_TURNS } from '../server/games/war.js';
import { warBot } from '../server/games/war-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new War(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('the deal: 26 cards each', () => {
  const { g } = setup();
  assert.deepEqual(g.piles.map((p) => p.length), [26, 26]);
  assert.equal(new Set([...g.piles[0], ...g.piles[1]]).size, 52);
});

test('a turn: the higher card takes both', () => {
  const { ctx, g } = setup();
  g.piles = [['14s', '2h', '3h'], ['13d', '4c', '5c']];
  g.onInput(0, { type: 'play' });
  assert.equal(g.phase, 'choose');
  assert.equal(g.hostView().played[0], null); // hidden until both have played
  g.onInput(1, { type: 'play' });
  assert.equal(g.phase, 'show');
  assert.deepEqual(g.hostView().played, ['14s', '13d']);
  assert.deepEqual(g.piles.map((p) => p.length), [4, 2]);
  ctx.advance(TIMING.showMs);
  assert.equal(g.phase, 'choose');
});

test('a tie is war: three down each, and the next turn takes the lot', () => {
  const { ctx, g } = setup();
  g.piles = [['9s', '2h', '3h', '4h', '14h', '5s'], ['9d', '6c', '7c', '8c', '13c', '6s']];
  g.onInput(0, { type: 'play' });
  g.onInput(1, { type: 'play' });
  assert.equal(g.last.war, true);
  assert.equal(g.pot.length, 8);
  ctx.advance(TIMING.warMs);
  g.onInput(0, { type: 'play' });
  g.onInput(1, { type: 'play' });
  assert.equal(g.last.wonBy, 0);
  assert.equal(g.last.got, 10);
  assert.deepEqual(g.piles.map((p) => p.length), [11, 1]);
});

test('out of cards loses; the quick game stops at 60 turns, most cards winning', () => {
  const { ctx, g } = setup();
  g.piles = [['14s', '2h'], ['13d']];
  g.onInput(0, { type: 'play' });
  g.onInput(1, { type: 'play' });
  ctx.advance(TIMING.showMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  const q = setup({ length: 'quick' }).g;
  q.turns = QUICK_TURNS - 1;
  q.piles = [['14s', '2h'], ['13d', '3c', '4c', '5c', '6c']];
  q.onInput(0, { type: 'play' });
  q.onInput(1, { type: 'play' });
  q.ctx.advance(TIMING.showMs);
  assert.equal(q.phase, 'over');
  assert.equal(q.winner, 1); // 4 cards to 3
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'choose');
});

test('picking from three: you see your own three, choose one, and the clock picks for you', () => {
  const { ctx, g } = setup({ mode: 'pick', timer: 'timed' });
  assert.equal(g.playerView(0).hand.length, 3);
  assert.equal(g.playerView(1).hand.length, 3);
  assert.equal(g.hostView().hand, null);
  assert.ok(!JSON.stringify(g.playerView(0)).includes(JSON.stringify(g.piles[1].slice(0, 3))));
  g.onInput(0, { type: 'play', i: 3 }); // only three to choose from
  assert.equal(g.chosen[0], null);
  g.onInput(0, { type: 'play', i: 2 });
  ctx.advance(TIMING.turnMs);
  assert.equal(g.phase, 'show');
});

test('the computer plays its highest, and a game against it ends', () => {
  const { g } = setup({ mode: 'pick' });
  g.piles[0].splice(0, 3, '5h', '13s', '9c');
  assert.equal(warBot(g.playerView(0), 'normal', seeded(1)).i, 1);
  assert.equal(warBot(g.playerView(0), 'hard', seeded(1)).i, 1);
  for (const mode of ['classic', 'pick']) {
    const { view } = play('war', ['easy', null], { seed: 5, settings: { mode } });
    assert.equal(view.phase, 'over', mode);
  }
});
