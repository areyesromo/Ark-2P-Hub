import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SlideRace, TIMING, scramble, isSolved, inPlace } from '../server/games/slide-race.js';
import { slideRaceBot, solve } from '../server/games/slide-race-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new SlideRace(ctx, seeded(3));
  g.start();
  return { ctx, g };
}
function solveFor(g, s) {
  for (const cell of solve(g.boards[s], g.n, 3)) g.onInput(s, { type: 'tap', cell });
}

test('a scramble is never solved, and the planner always solves it', () => {
  for (const n of [3, 4]) {
    for (let k = 1; k <= 5; k++) {
      const t = scramble(n, seeded(k));
      assert.ok(!isSolved(t));
      const u = t.slice();
      for (const c of solve(t, n, 3)) { const gp = u.indexOf(0); [u[gp], u[c]] = [u[c], u[gp]]; }
      assert.ok(isSolved(u));
    }
  }
});

test('the same scramble for both; taps and the D-pad slide only your own tiles', () => {
  const { g } = setup();
  assert.deepEqual(g.boards[0], g.boards[1]);
  const gap = g.boards[0].indexOf(0);
  const left = gap % 4 > 0 ? gap - 1 : gap + 1;
  g.onInput(0, { type: 'tap', cell: left });
  assert.equal(g.boards[0].indexOf(0), left);
  assert.equal(g.boards[1].indexOf(0), gap);
  assert.equal(g.moves[0], 1);
  // A tap off the gap's row and column does nothing.
  const off = [...Array(16).keys()].find((i) => i % 4 !== left % 4 && Math.floor(i / 4) !== Math.floor(left / 4));
  g.onInput(0, { type: 'tap', cell: off });
  assert.equal(g.moves[0], 1);
  const before = g.boards[1].indexOf(0);
  g.onInput(1, { type: 'move', dir: before % 4 > 0 ? 'right' : 'left' });
  assert.notEqual(g.boards[1].indexOf(0), before);
  g.onInput(1, { type: 'move', dir: 'sideways' });
  g.onInput(1, { type: 'tap', cell: 16 });
  assert.equal(g.moves[1], 1);
});

test('first to solve takes the puzzle; first to two wins, then rematch', () => {
  const { ctx, g } = setup();
  solveFor(g, 1);
  assert.equal(g.phase, 'between');
  assert.equal(g.result.winner, 1);
  ctx.advance(TIMING.betweenMs);
  assert.equal(g.puzzleNo, 2);
  solveFor(g, 1);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 1);
  g.onInput(0, { type: 'rematch' });
  assert.deepEqual(g.wins, [0, 0]);
});

test('with the clock on, after 5 minutes more tiles in place takes it', () => {
  const { ctx, g } = setup({ timer: 'timed', wins: 1 });
  const path = solve(g.boards[0], 4, 3);
  for (const cell of path.slice(0, path.length - 3)) g.onInput(0, { type: 'tap', cell });
  assert.ok(inPlace(g.boards[0]) > inPlace(g.boards[1]));
  ctx.advance(TIMING.capMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  assert.equal(g.result.how, 'time');
});

test('the computer follows its plan, and Easy beats an idle player', () => {
  const { g } = setup({ size: 3 });
  for (let k = 0; k < 300 && g.phase === 'play'; k++) g.onInput(0, slideRaceBot(g.playerView(0), 'hard', () => 0.5));
  assert.equal(g.result.winner, 0);
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('slide-race', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 3600 * 1000 });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
