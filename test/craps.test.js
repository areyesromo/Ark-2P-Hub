import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Craps, TIMING, START, settle } from '../server/games/craps.js';
import { crapsBot } from '../server/games/craps-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { ...settings };
  const g = new Craps(ctx, seeded(3));
  g.start();
  return { ctx, g };
}
/** The next roll shows a and b. */
function load(g, a, b) {
  const seq = [(a - 1) / 6 + 0.01, (b - 1) / 6 + 0.01];
  g.rng = () => seq.shift();
}

test('settling: come-out naturals and craps, the point, and odds paid fair', () => {
  const pass = { side: 'pass', amount: 100, odds: 0 };
  const dont = { side: 'dont', amount: 100, odds: 0 };
  assert.equal(settle(pass, 7, null), 100);
  assert.equal(settle(dont, 11, null), -100);
  assert.equal(settle(pass, 2, null), -100);
  assert.equal(settle(dont, 3, null), 100);
  assert.equal(settle(dont, 12, null), 0);
  assert.equal(settle(pass, 12, null), -100);
  assert.equal(settle(pass, 8, null), 0);
  assert.equal(settle({ ...pass, odds: 200 }, 4, 4), 100 + 400);
  assert.equal(settle({ ...pass, odds: 100 }, 6, 6), 100 + 120);
  assert.equal(settle({ ...dont, odds: 100 }, 7, 9), 100 + 66);
  assert.equal(settle({ ...pass, odds: 100 }, 7, 5), -200);
  assert.equal(settle(null, 7, null), 0);
});

test('bets are secret until both lock in; bad bets are ignored', () => {
  const { g } = setup();
  assert.equal(g.phase, 'bet');
  g.onInput(0, { type: 'bet', side: 'pass', amount: 70 });
  g.onInput(0, { type: 'bet', side: 'up', amount: 50 });
  g.onInput(0, { type: 'bet', side: 'pass', amount: 5000 });
  assert.equal(g.locked[0], false);
  g.onInput(0, { type: 'bet', side: 'dont', amount: 100 });
  assert.equal(g.hostView().bets, null);
  assert.equal(JSON.stringify(g.playerView(1)).includes('dont'), false);
  assert.deepEqual(g.playerView(0).mine, { side: 'dont', amount: 100, odds: 0 });
  g.onInput(1, { type: 'bet', amount: 0 }); // sits out
  assert.equal(g.phase, 'comeout');
  assert.deepEqual(g.hostView().bets, [{ side: 'dont', amount: 100, odds: 0 }, null]);
});

test('only the shooter rolls; a natural settles the round and the dice change hands', () => {
  const { ctx, g } = setup();
  const shooter = g.shooter;
  g.onInput(0, { type: 'bet', side: 'pass', amount: 50 });
  g.onInput(1, { type: 'bet', side: 'dont', amount: 50 });
  g.onInput(1 - shooter, { type: 'roll' });
  assert.equal(g.phase, 'comeout');
  load(g, 5, 2);
  g.onInput(shooter, { type: 'roll' });
  assert.equal(g.phase, 'rolling');
  ctx.advance(TIMING.rollingMs);
  assert.equal(g.phase, 'roundOver');
  assert.deepEqual(g.chips, [START + 50, START - 50]);
  ctx.advance(TIMING.roundMs);
  assert.equal(g.round, 2);
  assert.equal(g.shooter, 1 - shooter);
});

test('a point: odds, then rolling until the point or a seven', () => {
  const { ctx, g } = setup();
  g.onInput(0, { type: 'bet', side: 'pass', amount: 100 });
  g.onInput(1, { type: 'bet', side: 'dont', amount: 100 });
  load(g, 4, 2);
  g.onInput(g.shooter, { type: 'roll' });
  ctx.advance(TIMING.rollingMs);
  assert.equal(g.point, 6);
  assert.equal(g.phase, 'odds');
  g.onInput(0, { type: 'odds', times: 3 });
  g.onInput(0, { type: 'odds', times: 2 });
  g.onInput(1, { type: 'odds', times: 0 });
  assert.equal(g.phase, 'point');
  load(g, 3, 2);
  g.onInput(g.shooter, { type: 'roll' });
  ctx.advance(TIMING.rollingMs);
  assert.equal(g.phase, 'point'); // a 5: roll again
  load(g, 3, 3);
  g.onInput(g.shooter, { type: 'roll' });
  ctx.advance(TIMING.rollingMs);
  assert.equal(g.phase, 'roundOver');
  assert.deepEqual(g.chips, [START + 100 + 240, START - 100]);
});

test('nobody bets or rolls: the clock moves it on; after the last round, more chips wins; rematch', () => {
  const { ctx, g } = setup({ rounds: 6 });
  g.onInput(0, { type: 'bet', side: 'pass', amount: 200 });
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 200) ctx.advance(TIMING.betMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.round, 6);
  assert.equal(g.winner, g.chips[0] === START ? null : g.chips[0] > START ? 0 : 1);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'bet');
  assert.deepEqual(g.chips, [START, START]);
});

test('the computer: rolls when it shoots, sits out with a lead, chases when behind', () => {
  const { g } = setup();
  const me = 1 - g.shooter;
  g.chips[me] = 1200;
  assert.deepEqual(crapsBot(g.playerView(me), 'normal', () => 0.5).amount, 0);
  g.chips[me] = 800;
  const chase = crapsBot(g.playerView(me), 'hard', () => 0.5);
  assert.equal(chase.side, 'dont');
  assert.ok(chase.amount >= 50);
  assert.equal(crapsBot(g.playerView(me), 'none'), null);
  g.onInput(0, { type: 'bet', amount: 0 });
  g.onInput(1, { type: 'bet', amount: 0 });
  assert.equal(crapsBot(g.playerView(g.shooter), 'easy').type, 'roll');
});
