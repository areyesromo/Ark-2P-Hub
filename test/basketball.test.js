import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Basketball, COURT, TIMING, SWEET, makeChance, pointsFrom, flightMs } from '../server/games/basketball.js';
import { basketballBot } from '../server/games/basketball-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

const H = COURT.hoop;

/** A game past its countdown; `roll` is what the game's dice give (a fixed number or a list). */
function setup(settings = {}, roll = 0.1) {
  const ctx = fakeCtx();
  ctx.settings = { ...settings };
  const rolls = Array.isArray(roll) ? roll.slice() : null;
  const g = new Basketball(ctx, () => (rolls ? (rolls.length ? rolls.shift() : 0.5) : roll));
  g.start();
  ctx.advance(TIMING.countdownMs + 20);
  return { ctx, g };
}

/** Put `slot` on the ball at (x, y), the other player far away. */
function give(g, slot, x, y) {
  Object.assign(g.players[slot], { x, y, vx: 0, vy: 0 });
  Object.assign(g.players[1 - slot], { x: 1, y: 10, vx: 0, vy: 0 });
  g.ball = { state: 'held', owner: slot, x, y };
  g.cleared = true;
  g.safeUntil = 0;
}

test('basketball: the odds, the points and the arc', () => {
  assert.equal(pointsFrom({ x: H.x, y: H.y + 3 }), 1);
  assert.equal(pointsFrom({ x: H.x, y: H.y + COURT.arc + 0.5 }), 2);
  assert.ok(makeChance(1, SWEET, 9) > makeChance(5, SWEET, 9), 'closer is surer');
  assert.ok(makeChance(5, SWEET, 9) > makeChance(5, SWEET - 0.3, 9), 'a good release is surer');
  assert.ok(makeChance(5, SWEET, 9) > makeChance(5, SWEET, 0.9), 'an open shot is surer');
  assert.ok(flightMs(7) > flightMs(1));
});

test('basketball: a made 2 scores 2 and the other player checks it at the top', () => {
  const { ctx, g } = setup({}, 0); // (every shot goes in)
  const shooter = g.ball.owner;
  give(g, shooter, H.x, H.y + COURT.arc + 1);
  g.onInput(shooter, { type: 'shoot', power: SWEET });
  assert.equal(g.ball.state, 'air');
  ctx.advance(flightMs(COURT.arc + 1) + 40);
  assert.equal(g.scores[shooter], 2);
  assert.equal(g.phase, 'scored');
  assert.deepEqual(g.lastShot, { by: shooter, pts: 2, made: true, blocked: false });
  ctx.advance(TIMING.scoredMs + 1000);
  assert.equal(g.phase, 'play');
  assert.equal(g.ball.owner, 1 - shooter);
});

test('basketball: a miss comes off the rim; the other player must clear it before shooting', () => {
  const { ctx, g } = setup({}, 0.99); // (every shot misses)
  give(g, 0, H.x, H.y + 3);
  g.onInput(0, { type: 'shoot', power: SWEET });
  ctx.advance(flightMs(3) + 40);
  assert.equal(g.ball.state, 'loose');
  assert.deepEqual(g.scores, [0, 0]);
  // Player 2 picks it up inside the arc: it has to go back out first.
  Object.assign(g.players[1], { x: g.ball.x, y: g.ball.y });
  g.ball.vx = g.ball.vy = 0;
  ctx.advance(20);
  assert.equal(g.ball.owner, 1);
  assert.equal(g.cleared, false);
  g.onInput(1, { type: 'shoot', power: SWEET });
  assert.equal(g.ball.state, 'held', 'not cleared: no shot');
  Object.assign(g.players[1], { x: H.x, y: H.y + COURT.arc + 1 });
  ctx.advance(20);
  assert.equal(g.cleared, true);
  g.onInput(1, { type: 'shoot', power: SWEET });
  assert.equal(g.ball.state, 'air');
});

test('basketball: a jump up close blocks the shot; a reach can knock the ball loose', () => {
  const { ctx, g } = setup({}, 0);
  give(g, 0, H.x, H.y + 4);
  Object.assign(g.players[1], { x: H.x, y: H.y + 3.2 });
  g.onInput(0, { type: 'shoot', power: SWEET });
  ctx.advance(100);
  g.onInput(1, { type: 'jump' });
  assert.equal(g.ball.state, 'loose');
  assert.equal(g.lastShot.blocked, true);
  assert.equal(g.lastEvent.kind, 'block');
  // A steal: close to the one holding it.
  ctx.advance(TIMING.jumpEvery);
  give(g, 0, H.x, H.y + 4);
  Object.assign(g.players[1], { x: H.x + 0.95, y: H.y + 4 });
  g.onInput(1, { type: 'jump' });
  assert.equal(g.ball.state, 'loose');
  assert.equal(g.lastEvent.kind, 'steal');
});

test('basketball: the shot clock hands the ball over; first to N wins; rematch', () => {
  const { ctx, g } = setup({ wins: 7 }, 0);
  const had = g.ball.owner;
  ctx.advance(TIMING.shotClockMs + 100);
  assert.equal(g.ball.owner, 1 - had);
  assert.equal(g.lastEvent.kind, 'clock');
  g.scores = [6, 0];
  give(g, 0, H.x, H.y + 2);
  g.onInput(0, { type: 'shoot', power: SWEET });
  ctx.advance(flightMs(2) + 40);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  assert.equal(g.timer, null);
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'countdown');
  assert.deepEqual(g.scores, [0, 0]);
});

test('basketball: moving, and bad input ignored', () => {
  const { ctx, g } = setup();
  const p = g.players[0];
  const x0 = p.x;
  g.onInput(0, { type: 'move', x: 5, y: 0 }); // (clamped to full speed)
  ctx.advance(500);
  assert.ok(p.x > x0 + 1);
  const before = JSON.stringify([g.ball, g.players[1], g.scores]);
  for (const bad of [null, {}, { type: 'move', x: 'a', y: 0 }, { type: 'shoot' }, { type: 'shoot', power: NaN }, { type: 'rematch' }, { type: 'dunk' }])
    g.onInput(1, bad);
  g.onInput(5, { type: 'jump' });
  assert.equal(JSON.stringify([g.ball, g.players[1], g.scores]), before);
  // The view keeps the shot's fate to itself till it lands.
  give(g, 0, H.x, H.y + 3);
  g.onInput(0, { type: 'shoot', power: SWEET });
  assert.equal(g.playerView(1).ball.made, undefined);
  assert.equal(g.hostView().ball.made, undefined);
});

test('basketball: the computer shoots when open and guards between you and the basket', () => {
  const { g } = setup();
  const rng = seeded(4);
  give(g, 1, H.x, H.y + 3);
  let out = basketballBot(g.playerView(1), 'hard', rng, 0, {});
  assert.equal(out.type, 'shoot');
  assert.ok(Math.abs(out.power - SWEET) < 0.2);
  give(g, 0, H.x, H.y + 7);
  Object.assign(g.players[1], { x: H.x + 3, y: H.y + 7 });
  out = basketballBot(g.playerView(1), 'hard', () => 0.9, 0, {});
  assert.equal(out.type, 'move');
  assert.ok(out.x < 0, 'heads across to get in the way');
});
