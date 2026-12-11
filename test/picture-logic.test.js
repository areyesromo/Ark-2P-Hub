import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PictureLogic, TIMING } from '../server/games/picture-logic.js';
import { pictureLogicBot, nextFills } from '../server/games/picture-logic-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new PictureLogic(ctx, seeded(3));
  g.start();
  return { ctx, g };
}
const inPicture = (g) => g.picture.map((on, i) => (on ? i : -1)).filter((i) => i >= 0);
const blank = (g) => g.picture.map((on, i) => (on ? -1 : i)).filter((i) => i >= 0);
function solveAll(g, s) {
  for (const i of inPicture(g)) g.onInput(s, { type: 'mark', cell: i, mark: 'fill' });
}

test('the same clues for both; your squares are yours, and nobody else sees where you filled', () => {
  const { g } = setup();
  assert.equal(g.n, 10);
  const i = inPicture(g)[0];
  g.onInput(0, { type: 'mark', cell: i, mark: 'fill' });
  assert.equal(g.playerView(0).cells[i], 1);
  assert.equal(g.playerView(1).cells[i], 0);
  assert.deepEqual(g.hostView().filled, [1, 0]);
  assert.equal(g.hostView().cells, undefined);
  assert.ok(!JSON.stringify(g.hostView()).includes('picture'));
  assert.ok(!JSON.stringify(g.playerView(1)).includes('picture'));
  assert.equal(new PictureLogic(Object.assign(fakeCtx(), { settings: { size: 15 } })).n, 15);
});

test('a square that isn\'t in the picture is crossed out instead, and locks you out for 5 seconds', () => {
  const { ctx, g } = setup();
  const [i] = blank(g);
  const [j] = inPicture(g);
  g.onInput(0, { type: 'mark', cell: i, mark: 'fill' });
  assert.equal(g.cells[0][i], 2);
  assert.equal(g.mistakes[0], 1);
  g.onInput(0, { type: 'mark', cell: j, mark: 'fill' }); // still locked
  assert.equal(g.cells[0][j], 0);
  g.onInput(0, { type: 'mark', cell: j, mark: 'cross' }); // crosses are only notes: always fine
  assert.equal(g.cells[0][j], 2);
  ctx.advance(TIMING.lockMs);
  g.onInput(0, { type: 'mark', cell: j, mark: 'fill' });
  assert.equal(g.cells[0][j], 1);
  g.onInput(0, { type: 'mark', cell: j, mark: 'clear' });
  assert.equal(g.cells[0][j], 0);
  g.onInput(0, { type: 'mark', cell: 100, mark: 'fill' });
  g.onInput(0, { type: 'mark', cell: j, mark: 'paint' });
  g.onInput(2, { type: 'mark', cell: j, mark: 'fill' });
  assert.equal(g.filled(0), 0);
});

test('first to fill the picture takes it; first to two wins the match, then rematch', () => {
  const { ctx, g } = setup({ games: 2 });
  solveAll(g, 1);
  assert.equal(g.phase, 'between');
  assert.equal(g.result.winner, 1);
  assert.equal(g.hostView().result.picture.length, 100);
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
  g.onInput(1, { type: 'mark', cell: inPicture(g)[0], mark: 'fill' });
  ctx.advance(TIMING.capMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 1);
  assert.equal(g.result.how, 'time');
});

test('the computer only fills squares a line proves, and Easy beats an idle player', () => {
  const { g } = setup();
  for (let k = 0; k < 200 && g.phase === 'play'; k++) {
    const fills = nextFills(g.playerView(0));
    assert.ok(fills.length, 'stuck after ' + k);
    for (const i of fills) assert.ok(g.picture[i]);
    g.onInput(0, { type: 'mark', cell: fills[0], mark: 'fill' });
  }
  assert.equal(g.winner, 0);
  const { g: g2 } = setup();
  const m = pictureLogicBot(g2.playerView(1), 'hard', () => 0.5);
  assert.ok(g2.picture[m.cell]);
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('picture-logic', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 3 * 3600 * 1000 });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
