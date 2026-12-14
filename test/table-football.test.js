import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TableFootball, TIMING, RODS, FIELD, PHYSICS, rodsOf, menOf } from '../server/games/table-football.js';
import { tableFootballBot } from '../server/games/table-football-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { ...settings };
  const g = new TableFootball(ctx, () => 0.5);
  g.start();
  ctx.advance(TIMING.countdownMs + 50);
  return { ctx, g };
}

const MID = FIELD.h / 2;

test('table-football: rods slide to where you put them, at their top speed, and stop at the walls', () => {
  const { ctx, g } = setup();
  const [back, front] = rodsOf(0);
  g.onInput(0, { type: 'move', back: MID + 1, front: MID + 99 });
  ctx.advance(30);
  assert.ok(g.offsets[back] > 0 && g.offsets[back] < 1, 'moving, not jumping');
  ctx.advance(1000);
  assert.ok(Math.abs(g.offsets[back] - 1) < 1e-6);
  assert.equal(g.offsets[front], RODS[front].slide);
  // The stick drives a rod instead.
  g.onInput(0, { type: 'axis', back: -1, front: 0 });
  ctx.advance(1000);
  assert.equal(g.offsets[back], -RODS[back].slide);
  // The other player's rods didn't move.
  for (const i of rodsOf(1)) assert.equal(g.offsets[i], 0);
  assert.deepEqual(g.view().rods[back].men, menOf(RODS[back], g.offsets[back]));
});

test('table-football: a kick fires the ball forwards, angled by where it met the foot', () => {
  const { ctx, g } = setup();
  const [, front] = rodsOf(0);
  const rod = RODS[front];
  g.ball = { x: rod.x - 0.3, y: MID + 0.2, vx: 0, vy: 0 };
  g.onInput(0, { type: 'kick', rod: 'front' });
  ctx.advance(20);
  assert.ok(g.ball.vx > 8, 'shot forwards');
  assert.ok(g.ball.vy > 0, 'angled off the foot');
  // A kick at thin air can't be spammed: the foot swings back first.
  ctx.advance(PHYSICS.kickEvery);
  g.onInput(0, { type: 'kick', rod: 'front' });
  const at = g.kickAt[front];
  ctx.advance(100);
  g.onInput(0, { type: 'kick', rod: 'front' });
  assert.equal(g.kickAt[front], at);
  ctx.advance(PHYSICS.kickEvery);
  g.onInput(0, { type: 'kick', rod: 'front' });
  assert.ok(g.kickAt[front] > at);
});

test('table-football: a goal scores, serves to the conceder, and first to N wins; rematch restarts', () => {
  const { ctx, g } = setup({ wins: 3 });
  for (let n = 1; n <= 3; n++) {
    g.ball = { x: FIELD.w - 0.3, y: MID, vx: 10, vy: 0 };
    ctx.advance(100);
    assert.equal(g.scores[0], n);
    if (n < 3) {
      assert.equal(g.phase, 'goal');
      assert.ok(g.ball.vx > 0, 'rolls towards player 1, who conceded');
      ctx.advance(TIMING.goalMs + 50);
      assert.equal(g.phase, 'play');
    }
  }
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  assert.equal(g.timer, null);
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'countdown');
  assert.deepEqual(g.scores, [0, 0]);
});

test('table-football: the ball bounces off the side walls but not into the goal mouth', () => {
  const { ctx, g } = setup();
  g.ball = { x: 0.3, y: 0.5, vx: -8, vy: 0 };
  ctx.advance(100);
  assert.ok(g.ball.vx > 0, 'off the end wall beside the goal');
  assert.deepEqual(g.scores, [0, 0]);
  g.ball = { x: 0.3, y: MID, vx: -8, vy: 0 };
  ctx.advance(100);
  assert.deepEqual(g.scores, [0, 1]);
});

test('table-football: a ball stopped out of everyone\'s reach is nudged on', () => {
  const { ctx, g } = setup();
  g.ball = { x: 6, y: MID, vx: 0, vy: 0 };
  ctx.advance(2000);
  assert.ok(Math.abs(g.ball.x - 6) > 0.3);
});

test('table-football: bad input is ignored', () => {
  const { ctx, g } = setup();
  const before = JSON.stringify([g.offsets, g.targets, g.kickAt]);
  for (const bad of [null, {}, { type: 'move', back: 'x' }, { type: 'move', front: NaN }, { type: 'axis', back: Infinity }, { type: 'kick', rod: 'left' }, { type: 'rematch' }])
    g.onInput(0, bad);
  g.onInput(2, { type: 'kick', rod: 'both' });
  assert.equal(JSON.stringify([g.offsets, g.targets, g.kickAt]), before);
  ctx.advance(10);
  assert.equal(g.phase, 'play');
});

test('table-football: the computer slides to the ball and kicks it', () => {
  const { ctx, g } = setup();
  const rng = seeded(3);
  const memory = {};
  const [, front] = rodsOf(1);
  g.ball = { x: RODS[front].x + 0.3, y: MID + 0.9, vx: 0, vy: 0 };
  let kicked = false;
  for (let i = 0; i < 60; i++) {
    const out = tableFootballBot(g.playerView(1), 'hard', rng, 0, memory);
    const list = Array.isArray(out) ? out : out ? [out] : [];
    for (const inp of list) {
      if (inp.type === 'kick') kicked = true;
      g.onInput(1, inp);
    }
    ctx.advance(30);
  }
  assert.ok(kicked);
});
