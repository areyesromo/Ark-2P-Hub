import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SudokuRace, TIMING } from '../server/games/sudoku-race.js';
import { sudokuRaceBot } from '../server/games/sudoku-race-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new SudokuRace(ctx, seeded(3));
  g.start();
  return { ctx, g };
}
const empties = (g) => g.given.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0);
function solveAll(g, s) {
  for (const i of empties(g)) g.onInput(s, { type: 'set', cell: i, n: g.solution[i] });
}

test('the same puzzle for both; each sees only their own numbers, the TV only where you\'ve filled in', () => {
  const { g } = setup();
  assert.deepEqual(g.grids[0], g.grids[1]);
  const i = empties(g)[0];
  g.onInput(0, { type: 'set', cell: i, n: g.solution[i] });
  assert.equal(g.playerView(0).grid[i], g.solution[i]);
  assert.equal(g.playerView(1).grid[i], 0);
  assert.equal(g.hostView().grid[i], 0);
  assert.equal(g.hostView().done[0][i], 1);
  assert.equal(g.playerView(1).notes.length, 81);
  assert.ok(!JSON.stringify(g.hostView()).includes('"solution"'));
});

test('a wrong number isn\'t placed and locks you out for 5 seconds; givens can\'t change', () => {
  const { ctx, g } = setup();
  const [i, j] = empties(g);
  const wrong = (g.solution[i] % 9) + 1;
  g.onInput(0, { type: 'set', cell: i, n: wrong });
  assert.equal(g.grids[0][i], 0);
  assert.equal(g.mistakes[0], 1);
  g.onInput(0, { type: 'set', cell: j, n: g.solution[j] }); // still locked
  assert.equal(g.grids[0][j], 0);
  ctx.advance(TIMING.lockMs);
  g.onInput(0, { type: 'set', cell: j, n: g.solution[j] });
  assert.equal(g.grids[0][j], g.solution[j]);
  const given = g.given.indexOf(true);
  g.onInput(0, { type: 'set', cell: given, n: 0 });
  assert.notEqual(g.grids[0][given], 0);
  g.onInput(0, { type: 'note', cell: i, n: 4 });
  assert.equal(g.notes[0][i], 1 << 4);
  g.onInput(0, { type: 'set', cell: 99, n: 1 });
  g.onInput(0, { type: 'set', cell: i, n: 1.5 });
});

test('first to fill the grid takes the puzzle; first to two wins the match, then rematch', () => {
  const { ctx, g } = setup({ games: 2 });
  solveAll(g, 1);
  assert.equal(g.phase, 'between');
  assert.equal(g.result.winner, 1);
  assert.equal(g.wins[1], 1);
  assert.equal(g.hostView().result.solution.length, 81);
  ctx.advance(TIMING.betweenMs);
  assert.equal(g.phase, 'play');
  assert.equal(g.puzzleNo, 2);
  solveAll(g, 1);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 1);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'play');
  assert.deepEqual(g.wins, [0, 0]);
});

test('with the clock on, a puzzle stops after 15 minutes and the more squares filled takes it', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  const [i] = empties(g);
  g.onInput(0, { type: 'set', cell: i, n: g.solution[i] });
  ctx.advance(TIMING.capMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  assert.equal(g.result.how, 'time');
});

test('the computer fills the surest square with the right number, and Easy beats an idle player', () => {
  const { g } = setup();
  const m = sudokuRaceBot(g.playerView(0), 'hard', () => 0.5);
  assert.equal(m.n, g.solution[m.cell]);
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('sudoku-race', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 3 * 3600 * 1000 });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
