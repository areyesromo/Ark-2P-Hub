import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HigherLowerStats, TIMING, BASE, SPEED, MIN_RATIO } from '../server/games/higher-lower-stats.js';
import { CATEGORIES } from '../server/games/higher-lower-stats-facts.js';
import { higherLowerStatsBot } from '../server/games/higher-lower-stats-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(settings, rng = seeded(4)) {
  const ctx = fakeCtx();
  if (settings) ctx.settings = settings;
  const game = new HigherLowerStats(ctx, rng);
  game.start();
  ctx.advance(TIMING.countdownMs + 10);
  return { ctx, game };
}

test('the facts: every category has enough things, every number is positive, no name twice', () => {
  for (const c of CATEGORIES) {
    assert.ok(c.items.length >= 15, c.name);
    assert.ok(c.items.every(([n, v]) => typeof n === 'string' && v > 0), c.name);
    assert.equal(new Set(c.items.map(([n]) => n)).size, c.items.length, c.name);
  }
});

test('one number shows, the other stays hidden until the reveal; picks are secret', () => {
  const { game } = setup();
  assert.equal(game.phase, 'guess');
  const v = game.hostView();
  assert.ok(v.pair.a.value > 0);
  assert.equal(v.pair.b.value, null);
  assert.equal(v.pair.higher, null);
  game.onInput(0, { type: 'pick', higher: true });
  assert.deepEqual(game.hostView().picked, [true, false]);
  assert.equal(game.hostView().picks, null);
  assert.equal(game.playerView(1).myPick, null);
  assert.equal(game.playerView(0).myPick, true);
  game.onInput(1, { type: 'pick', higher: false });
  assert.equal(game.phase, 'reveal');
  assert.equal(game.hostView().pair.b.value, game.pair.b.value);
});

test('right scores 100 plus a speed bonus; wrong or no pick scores nothing', () => {
  const { ctx, game } = setup();
  const right = game.pair.higher;
  game.onInput(0, { type: 'pick', higher: right });
  ctx.advance(TIMING.guessMs / 2);
  game.onInput(1, { type: 'pick', higher: !right });
  assert.deepEqual(game.gained, [BASE + SPEED, 0]);
  ctx.advance(TIMING.revealMs + 10);
  ctx.advance(TIMING.guessMs / 2);
  game.onInput(1, { type: 'pick', higher: game.pair.higher });
  ctx.advance(TIMING.guessMs / 2 + 10);
  assert.equal(game.phase, 'reveal');
  assert.equal(game.gained[0], 0, 'no pick');
  assert.equal(game.gained[1], BASE + SPEED / 2);
});

test('pairs are never near ties, the category changes every round, and nothing comes back', () => {
  const { ctx, game } = setup({ rounds: 15 }, seeded(9));
  let last = null;
  const seen = new Set();
  for (let r = 0; r < 15; r++) {
    const p = game.pair;
    assert.ok(Math.max(p.a.value, p.b.value) / Math.min(p.a.value, p.b.value) >= MIN_RATIO);
    assert.notEqual(p.cat, last);
    last = p.cat;
    for (const n of [p.a.name, p.b.name]) {
      assert.ok(!seen.has(p.cat + n), n);
      seen.add(p.cat + n);
    }
    ctx.advance(TIMING.guessMs + TIMING.revealMs + 20);
  }
  assert.equal(game.phase, 'over');
});

test('most points wins; bad input ignored; one pick a round; rematch', () => {
  const { ctx, game } = setup({ rounds: 5 });
  for (let r = 0; r < 5; r++) {
    game.onInput(0, { type: 'pick', higher: game.pair.higher });
    game.onInput(0, { type: 'pick', higher: !game.pair.higher });
    game.onInput(1, { type: 'pick', higher: !game.pair.higher });
    ctx.advance(TIMING.revealMs + 10);
  }
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, 0);
  assert.equal(game.scores[1], 0);
  for (const bad of [null, {}, { type: 'pick' }, { type: 'pick', higher: 'yes' }]) game.onInput(1, bad);
  game.onInput(1, { type: 'rematch' });
  assert.equal(game.phase, 'countdown');
  assert.deepEqual(game.scores, [0, 0]);
});

test('the computer knows far-apart pairs more often than close ones, and Hard most', () => {
  const { game } = setup();
  const rate = (level) => {
    let right = 0;
    for (let s = 0; s < 300; s++) {
      const m = higherLowerStatsBot(game.playerView(0), level, seeded(s), 0, {});
      if (m.higher === game.pair.higher) right++;
    }
    return right / 300;
  };
  const [e, n, h] = ['easy', 'normal', 'hard'].map(rate);
  assert.ok(e < n && n < h, [e, n, h].join(' '));
  assert.ok(e > 0.55);
});
