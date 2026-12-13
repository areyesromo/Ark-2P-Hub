import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoadCrossing, TIMING, STARTS, START_ROW, RIVER, ROAD, VERGE, W, PACE } from '../server/games/road-crossing.js';
import { roadCrossingBot } from '../server/games/road-crossing-bot.js';
import { fakeCtx } from './helpers.js';

function seeded(seed) {
  let a = seed;
  return () => ((a = Math.imul(a ^ (a >>> 15), 2246822519) + 1) >>> 0) / 4294967296;
}

function setup(settings) {
  const ctx = fakeCtx();
  if (settings) ctx.settings = settings;
  const game = new RoadCrossing(ctx, seeded(3));
  game.start();
  return { ctx, game };
}

const toPlay = (ctx) => ctx.advance(TIMING.countdownMs);
/** Empty every lane (no cars; logs everywhere), so a frog can hop where a test wants. */
function calm(game) {
  for (const lane of game.lanes) {
    if (lane.kind === 'road') lane.objs = [];
    else {
      lane.objs = [0];
      lane.len = 30;
      lane.speed = 0;
    }
  }
}

test('lays out a river, a verge and a road; both frogs start at the bottom', () => {
  const { game } = setup();
  assert.deepEqual(game.lanes.filter((l) => l.kind === 'river').map((l) => l.row), RIVER);
  assert.deepEqual(game.lanes.filter((l) => l.kind === 'road').map((l) => l.row), ROAD);
  assert.equal(game.laneAt(VERGE), null);
  assert.deepEqual(game.frogs.map((f) => [f.x, f.row]), STARTS.map((x) => [x, START_ROW]));
  assert.equal(game.phase, 'countdown');
  game.onInput(0, { type: 'hop', dir: 'up' });
  assert.equal(game.frogs[0].row, START_ROW, 'no hopping during the countdown');
});

test('a clear run up the field scores a crossing and starts again at the bottom', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  calm(game);
  for (let i = 0; i < START_ROW; i++) {
    game.onInput(0, { type: 'hop', dir: 'up' });
    ctx.advance(TIMING.hopMs);
  }
  assert.deepEqual(game.crossings, [1, 0]);
  assert.deepEqual([game.frogs[0].x, game.frogs[0].row], [STARTS[0], START_ROW]);
  assert.equal(game.pace, PACE.start + PACE.perCrossing, 'the traffic picks up');
});

test('hops are spaced out, stay on the field, and bad input is ignored', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  calm(game);
  game.onInput(1, { type: 'hop', dir: 'up' });
  game.onInput(1, { type: 'hop', dir: 'up' }); // too soon after the last
  assert.equal(game.frogs[1].row, START_ROW - 1);
  ctx.advance(TIMING.hopMs);
  game.onInput(1, { type: 'hop', dir: 'down' });
  ctx.advance(TIMING.hopMs);
  game.onInput(1, { type: 'hop', dir: 'down' }); // off the bottom
  assert.equal(game.frogs[1].row, START_ROW);
  for (const bad of [null, { type: 'hop', dir: 'north' }, { type: 'hop', dir: 'constructor' }, { type: 'jump' }]) game.onInput(1, bad);
  game.onInput(5, { type: 'hop', dir: 'up' });
  assert.equal(game.frogs[1].row, START_ROW);
  game.frogs[0].x = W - 1;
  ctx.advance(TIMING.hopMs);
  game.onInput(0, { type: 'hop', dir: 'right' });
  assert.equal(game.frogs[0].x, W - 1, 'not off the side');
});

test('a car sends you back to the start after a moment; the other frog plays on', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  calm(game);
  const road = game.laneAt(ROAD[ROAD.length - 1]);
  road.objs = [STARTS[0] + 3]; // a parked car right above the start
  road.speed = 0;
  game.onInput(0, { type: 'hop', dir: 'up' });
  assert.equal(game.frogs[0].state, 'dead');
  assert.equal(game.frogs[0].death.how, 'car');
  game.onInput(0, { type: 'hop', dir: 'up' });
  assert.equal(game.frogs[0].row, ROAD[ROAD.length - 1], "can't hop while squashed");
  game.onInput(1, { type: 'hop', dir: 'up' });
  assert.equal(game.frogs[1].row, START_ROW - 1);
  ctx.advance(TIMING.deadMs + TIMING.tickMs);
  assert.equal(game.frogs[0].state, 'ok');
  assert.deepEqual([game.frogs[0].x, game.frogs[0].row], [STARTS[0], START_ROW]);
});

test('the water drowns you, a log carries you, and riding off the side loses you', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  calm(game);
  const f = game.frogs[0];
  f.row = RIVER[RIVER.length - 1] + 1; // on the verge
  game.laneAt(RIVER[RIVER.length - 1]).objs = [30]; // the log is far away
  game.onInput(0, { type: 'hop', dir: 'up' });
  assert.equal(f.death.how, 'water');
  ctx.advance(TIMING.deadMs + TIMING.tickMs);
  const lane = game.laneAt(RIVER[0]);
  lane.objs = [0];
  lane.len = 30;
  lane.speed = 2;
  lane.dir = 1;
  f.x = W - 3;
  f.row = RIVER[0];
  ctx.advance(1500);
  assert.equal(f.state, 'dead');
  assert.equal(f.death.how, 'edge');
});

test('first to the target wins; the clock running out goes to the most crossings', () => {
  const { ctx, game } = setup({ target: 3 });
  toPlay(ctx);
  game.crossings = [2, 0];
  game.crossed(0);
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, 0);
  assert.equal(ctx.pendingTimers(), 0);
  game.onInput(1, { type: 'rematch' });
  assert.equal(game.phase, 'countdown');
  assert.deepEqual(game.crossings, [0, 0]);
  toPlay(ctx);
  game.crossings = [1, 1];
  ctx.advance(TIMING.matchMs + 100);
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, null, 'a draw');
});

test('the computer hops forward when it is safe and never on a bad slot', () => {
  const { ctx, game } = setup();
  assert.equal(roadCrossingBot(game.playerView(0), 'hard'), null, 'not during the countdown');
  toPlay(ctx);
  calm(game);
  const move = roadCrossingBot(game.playerView(0), 'hard', seeded(1));
  assert.equal(move.type, 'hop');
  assert.equal(move.dir, 'up');
  assert.ok(move.botDelayMs > 0);
  assert.equal(roadCrossingBot(game.playerView(0), 'silly'), null);
});
