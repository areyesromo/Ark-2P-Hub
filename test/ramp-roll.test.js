import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RampRoll, TIMING, pointsAt, landing, rollFor, POCKETS, BOARD, RINGS } from '../server/games/ramp-roll.js';
import { rampRollBot } from '../server/games/ramp-roll-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

/** A game past its countdown, with no bounce (an rng that always gives the middle). */
function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { ...settings };
  const g = new RampRoll(ctx, () => 0.5);
  g.start();
  ctx.advance(TIMING.countdownMs);
  return { ctx, g };
}

const at = (x, y) => rollFor(x, y);

test('ramp-roll: the rings, the pockets, short and long', () => {
  assert.equal(pointsAt(...BOARD.centre), 50);
  assert.equal(pointsAt(0, BOARD.centre[1] - RINGS[1][0] + 0.01), 40);
  assert.equal(pointsAt(0, BOARD.centre[1] + RINGS[2][0] - 0.01), 30);
  assert.equal(pointsAt(0.3, BOARD.centre[1]), 20);
  assert.equal(pointsAt(0.45, 0.1), 10);
  assert.equal(pointsAt(...POCKETS[0]), 100);
  assert.equal(pointsAt(...POCKETS[1]), 100);
  assert.equal(pointsAt(0, 1.2), 10); // the back net drops it in the 10
  assert.equal(landing(0, BOARD.reach - 0.01), null); // rolls back
  const r = at(0.2, 0.5);
  const l = landing(r.aim, r.power);
  assert.ok(Math.abs(l.x - 0.2) < 1e-9 && Math.abs(l.y - 0.5) < 1e-9);
});

test('ramp-roll: both roll at once; a ball counts when it lands; one at a time', () => {
  const { ctx, g } = setup();
  const r = at(...BOARD.centre);
  g.onInput(0, { type: 'roll', ...r });
  g.onInput(0, { type: 'roll', ...r }); // still rolling
  g.onInput(1, { type: 'roll', aim: 0, power: 0.1 }); // doesn't reach
  for (const bad of [{ aim: 'x', power: 1 }, { aim: 0 }, { aim: NaN, power: 0.5 }]) g.onInput(1, { type: 'roll', ...bad });
  let v = g.playerView(0);
  assert.equal(v.rolls[0].length, 1);
  assert.equal(v.rolls[1].length, 1);
  assert.equal(v.rolls[0][0].pts, null); // (not landed yet)
  assert.deepEqual(v.totals, [0, 0]);
  ctx.advance(TIMING.rollMs);
  v = g.playerView(0);
  assert.equal(v.rolls[0][0].pts, 50);
  assert.equal(v.rolls[1][0].pts, 0);
  assert.deepEqual(v.totals, [50, 0]);
});

test('ramp-roll: all balls down and the higher total wins; a slow roller loses the ball', () => {
  const { ctx, g } = setup({ balls: 6 });
  assert.equal(g.ballsEach, 6);
  for (let i = 0; i < 6; i++) {
    g.onInput(0, { type: 'roll', ...at(...POCKETS[0]) });
    ctx.advance(TIMING.rollMs);
  }
  assert.equal(g.total(0), 600);
  // Player 1 never rolls: the shot clock takes each ball.
  ctx.advance(TIMING.shotMs * 7);
  assert.equal(g.rolls[1].length, 6);
  ctx.advance(TIMING.endMs + TIMING.rollMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'countdown');
});

test('ramp-roll: the computer rolls for the 50, Hard for a pocket when behind', () => {
  const { ctx, g } = setup();
  const v = g.playerView(1);
  const m = rampRollBot(v, 'hard', seeded(2), 0, {});
  assert.equal(m.type, 'roll');
  const l = landing(m.aim, m.power);
  assert.ok(Math.hypot(l.x - BOARD.centre[0], l.y - BOARD.centre[1]) < 0.15);
  // Behind by a lot: a pocket.
  for (let i = 0; i < 3; i++) {
    g.onInput(0, { type: 'roll', ...at(...POCKETS[1]) });
    ctx.advance(TIMING.rollMs);
  }
  g.onInput(1, { type: 'roll', aim: 0, power: 0.1 });
  ctx.advance(TIMING.rollMs);
  const m2 = rampRollBot(g.playerView(1), 'hard', seeded(3), 0, {});
  const l2 = landing(m2.aim, m2.power);
  assert.ok(l2.y > 0.75, JSON.stringify(l2));
  assert.equal(rampRollBot(g.playerView(0), 'easy', seeded(1), 0, {}).type, 'roll');
});
