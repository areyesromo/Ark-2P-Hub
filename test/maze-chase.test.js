import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MazeChase, makeMaze, distances, openAt, W, H, DIRS, TIMING, POINTS, RUNNER_START, GHOST_HOME, POWERS } from '../server/games/maze-chase.js';
import { mazeChaseBot } from '../server/games/maze-chase-bot.js';
import { fakeCtx } from './helpers.js';

function seeded(seed) {
  let a = seed;
  return () => ((a = Math.imul(a ^ (a >>> 15), 2246822519) + 1) >>> 0) / 4294967296;
}

function setup(settings) {
  const ctx = fakeCtx();
  if (settings) ctx.settings = settings;
  const game = new MazeChase(ctx, seeded(7));
  game.start();
  return { ctx, game };
}

const toPlay = (ctx) => ctx.advance(TIMING.countdownMs);

test('every maze is mirrored, has no dead ends, and every open cell can be reached', () => {
  for (let s = 1; s <= 60; s++) {
    const maze = makeMaze(seeded(s));
    assert.equal(maze.length, H);
    const dist = distances(maze, RUNNER_START[0], RUNNER_START[1]);
    for (let y = 0; y < H; y++) {
      assert.equal(maze[y], maze[y].split('').reverse().join(''), 'mirrored');
      for (let x = 0; x < W; x++) {
        if (maze[y][x] === '#') continue;
        assert.ok(dist[y * W + x] >= 0, 'reachable ' + x + ',' + y);
        const ways = Object.values(DIRS).filter(([dx, dy]) => openAt(maze, x + dx, y + dy)).length;
        assert.ok(ways >= 2, 'no dead end at ' + x + ',' + y);
      }
    }
    for (const [x, y] of [RUNNER_START, GHOST_HOME, ...POWERS]) assert.notEqual(maze[y][x], '#');
  }
});

test('counts down, then the runner moves and eats; the ghost waits at home first', () => {
  const { ctx, game } = setup();
  assert.equal(game.phase, 'countdown');
  assert.equal(game.runnerSlot, 0);
  assert.equal(game.playerView(0).role, 'runner');
  assert.equal(game.playerView(1).role, 'ghost');
  toPlay(ctx);
  assert.equal(game.phase, 'play');
  ctx.advance(1000);
  assert.notDeepEqual([game.runner.x, game.runner.y], RUNNER_START, 'it set off on its own');
  assert.ok(game.roundPts >= POINTS.dot * 5, 'ate the dots on the way: ' + game.roundPts);
  assert.equal(game.ghost.state, 'home');
  ctx.advance(TIMING.ghostWaitMs);
  assert.ok(['chase', 'scared'].includes(game.ghost.state), 'out and about (blue if it ran over a power pellet): ' + game.ghost.state);
});

test('a turn waits for the next opening that way; turning back is at once', () => {
  const { game } = setup();
  const r = game.runner;
  r.moving = true;
  r.dir = 'left';
  game.onInput(0, { type: 'turn', dir: 'right' });
  assert.equal(r.dir, 'right', 'back the other way straight away');
  assert.equal(r.want, null);
  game.onInput(0, { type: 'turn', dir: 'up' });
  if (!openAt(game.maze, r.x, r.y - 1)) assert.equal(r.want, 'up', 'kept for the next opening');
  // Bad input is ignored.
  for (const bad of [null, { type: 'turn', dir: 'north' }, { type: 'turn', dir: 'toString' }, { type: 'jump' }]) game.onInput(0, bad);
  game.onInput(2, { type: 'turn', dir: 'down' });
  assert.equal(r.dir, 'right');
});

test('a power pellet scares the ghost; eating it scores and sends the eyes home', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  ctx.advance(TIMING.ghostWaitMs + 100);
  const [px, py] = POWERS[0];
  game.runner.x = px;
  game.runner.y = py;
  const before = game.roundPts;
  assert.equal(game.eat(), false);
  assert.equal(game.roundPts, before + POINTS.power);
  assert.equal(game.ghost.state, 'scared');
  // The ghost runs into the runner while blue.
  game.ghost.x = px;
  game.ghost.y = py;
  assert.equal(game.contact(), false, 'the round goes on');
  assert.equal(game.ghost.state, 'eyes');
  assert.equal(game.roundPts, before + POINTS.power + POINTS.ghost);
  assert.equal(game.eaten, 1);
  ctx.advance(3000);
  assert.ok(game.ghost.state === 'home' || game.ghost.state === 'chase', 'the eyes got home: ' + game.ghost.state);
});

test('a catch ends the round, scores the ghost, and the roles swap on the same maze', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  ctx.advance(500);
  const maze = game.maze;
  const pts = game.roundPts;
  game.ghost.state = 'chase';
  game.ghost.x = game.runner.x;
  game.ghost.y = game.runner.y;
  assert.equal(game.contact(), true);
  assert.equal(game.phase, 'result');
  assert.deepEqual(game.scores, [pts, POINTS.catch]);
  assert.equal(game.result.how, 'caught');
  ctx.advance(TIMING.resultMs);
  assert.equal(game.round, 2);
  assert.equal(game.runnerSlot, 1);
  assert.equal(game.maze, maze, 'both run the same maze');
  assert.equal(game.playerView(1).role, 'runner');
});

test('clearing every dot scores the bonus and ends the round; time runs out otherwise', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  game.dots = game.dots.map(() => ' '.repeat(W));
  const [x, y] = [game.runner.x, game.runner.y];
  game.dots[y] = game.dots[y].slice(0, x) + '.' + game.dots[y].slice(x + 1);
  game.dotsLeft = 1;
  const pts = game.roundPts;
  assert.equal(game.eat(), true);
  assert.equal(game.result.how, 'clear');
  assert.equal(game.scores[0], pts + POINTS.dot + POINTS.clear);
  ctx.advance(TIMING.resultMs + TIMING.countdownMs);
  // Round 2: the ghost stays home and nobody steers, until time's up.
  game.ghost.state = 'home';
  game.ghost.until = Infinity;
  ctx.advance(TIMING.roundMs + 100);
  assert.equal(game.phase, 'result');
  assert.equal(game.result.how, 'time');
});

test('after everyone has run, the higher total wins; rematch starts again', () => {
  const { ctx, game } = setup({ runs: 1 });
  assert.equal(game.rounds, 2);
  toPlay(ctx);
  game.ghost.state = 'chase';
  game.ghost.x = game.runner.x;
  game.ghost.y = game.runner.y;
  game.contact();
  ctx.advance(TIMING.resultMs + TIMING.countdownMs);
  game.ghost.state = 'home';
  game.ghost.until = Infinity;
  ctx.advance(TIMING.roundMs + 100);
  assert.equal(game.phase, 'over');
  assert.equal(ctx.pendingTimers(), 0);
  const [a, b] = game.scores;
  assert.equal(game.winner, a === b ? null : a > b ? 0 : 1);
  game.onInput(1, { type: 'rematch' });
  assert.equal(game.phase, 'countdown');
  assert.deepEqual(game.scores, [0, 0]);
});

test('the computer steers both roles', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  ctx.advance(TIMING.ghostWaitMs + 200);
  for (const slot of [0, 1]) {
    const move = mazeChaseBot(game.playerView(slot), 'hard', seeded(slot + 1));
    assert.ok(move === null || (move.type === 'turn' && DIRS[move.dir]), JSON.stringify(move));
  }
  assert.equal(mazeChaseBot(game.playerView(0), 'silly'), null);
});
