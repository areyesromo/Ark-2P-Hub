import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Slots, TIMING, REELS, pays, isBonus, BONUS } from '../server/games/slots.js';
import { slotsBot, holdWorth } from '../server/games/slots-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new Slots(ctx, seeded(3));
  g.start();
  return { ctx, g };
}
// Where a symbol sits on a reel's strip.
const at = (r, sym) => REELS[r].indexOf(sym);
function land(g, syms) {
  g.stops = syms.map((s, r) => at(r, s));
  g.line = syms.slice();
}

test('what a line pays', () => {
  assert.equal(pays(['D', 'D', 'D']), 200);
  assert.equal(pays(['7', '7', '7']), 100);
  assert.equal(pays(['C', 'C', 'C']), 15);
  assert.equal(pays(['C', 'L', 'C']), 5);
  assert.equal(pays(['B', 'C', 'L']), 2);
  assert.equal(pays(['B', 'B', 'L']), 0);
  assert.equal(pays(['G', 'G', 'G']), 0);
  assert.ok(isBonus(['G', 'G', 'G']));
});

test('pull, hold and spin the rest once, then it pays and the turn passes', () => {
  const { ctx, g } = setup();
  g.onInput(1, { type: 'pull' }); // not their turn
  assert.equal(g.phase, 'pull');
  g.onInput(0, { type: 'pull' });
  assert.equal(g.phase, 'spinning');
  ctx.advance(TIMING.spinMs);
  assert.equal(g.phase, 'hold');
  land(g, ['7', '7', 'L']);
  g.onInput(0, { type: 'respin', held: [true, true, true] }); // can't hold all three
  g.onInput(0, { type: 'respin', held: [true, 'x', false] });
  assert.equal(g.phase, 'hold');
  g.onInput(0, { type: 'respin', held: [true, true, false] });
  assert.deepEqual(g.line.slice(0, 2), ['7', '7']); // held reels stay put
  ctx.advance(TIMING.spinMs);
  assert.equal(g.phase, 'paid');
  assert.equal(g.chips[0], pays(g.line));
  assert.equal(g.left[0], 9);
  ctx.advance(TIMING.paidMs);
  assert.equal(g.turn, 1);
  assert.equal(g.phase, 'pull');
});

test('collecting pays what is showing', () => {
  const { ctx, g } = setup();
  g.onInput(0, { type: 'pull' });
  ctx.advance(TIMING.spinMs);
  land(g, ['S', 'S', 'S']);
  g.onInput(0, { type: 'collect' });
  assert.equal(g.chips[0], 50);
  assert.equal(g.best[0], 50);
});

test('three gifts: the bonus boxes stay shut until one is picked', () => {
  const { ctx, g } = setup();
  g.onInput(0, { type: 'pull' });
  ctx.advance(TIMING.spinMs);
  land(g, ['G', 'G', 'G']);
  g.onInput(0, { type: 'collect' });
  assert.equal(g.phase, 'bonus');
  assert.deepEqual(g.hostView().boxes, [null, null, null]);
  assert.deepEqual(g.playerView(0).boxes, [null, null, null]);
  g.onInput(0, { type: 'box', i: 3 });
  assert.equal(g.phase, 'bonus');
  g.onInput(0, { type: 'box', i: 1 });
  assert.equal(g.phase, 'paid');
  assert.ok(BONUS.includes(g.chips[0]));
  assert.deepEqual([...g.hostView().boxes].sort((a, b) => a - b), BONUS);
});

test('the clock pulls, collects and picks for you', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  ctx.advance(TIMING.turnMs);
  assert.equal(g.phase, 'spinning');
  ctx.advance(TIMING.spinMs);
  ctx.advance(TIMING.turnMs);
  assert.equal(g.phase === 'paid' || g.phase === 'bonus', true);
});

test('after the pulls, most chips wins; a tie goes to the bigger win', () => {
  const { ctx, g } = setup({ pulls: 5 });
  assert.deepEqual(g.left, [5, 5]);
  g.left = [0, 1];
  g.turn = 1;
  g.chips = [30, 0];
  g.best = [30, 0];
  g.ready();
  g.onInput(1, { type: 'pull' });
  ctx.advance(TIMING.spinMs);
  land(g, ['L', 'L', 'L']);
  g.onInput(1, { type: 'collect' });
  ctx.advance(TIMING.paidMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0); // 30 to 20
  g.chips = [40, 40];
  g.best = [20, 30];
  g.finish();
  assert.equal(g.winner, 1);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'pull');
  assert.deepEqual(g.chips, [0, 0]);
});

test('the computer: collects a win, holds a pair, and Easy mostly beats an idle player', () => {
  const { g } = setup();
  g.phase = 'hold';
  land(g, ['7', '7', 'L']);
  const v = g.playerView(0);
  assert.deepEqual(slotsBot(v, 'normal', seeded(1)).held, [true, true, false]);
  assert.ok(holdWorth(['7', '7', 'L'], [true, true, false]) > holdWorth(['7', '7', 'L'], [false, false, false]));
  land(g, ['S', 'S', 'S']);
  for (const level of ['easy', 'normal', 'hard']) assert.equal(slotsBot(g.playerView(0), level, seeded(1)).type, 'collect');
  let wins = 0;
  for (let seed = 1; seed <= 20; seed++) { // a game of luck: Easy wins most, not all
    const cpu = seed % 2 === 0;
    const { view } = play('slots', cpu ? [null, 'easy'] : ['easy', null], { seed });
    assert.equal(view.phase, 'over');
    if (view.winner === (cpu ? 1 : 0)) wins++;
  }
  assert.ok(wins >= 12, `easy won ${wins} of 20`);
});

test('the TV and phones draw the same reel strips as the server', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const sandbox = { window: {} };
  runInNewContext(readFileSync(new URL('../public/games/slots/reels.js', import.meta.url), 'utf8'), sandbox);
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.window.ArkSlots.REELS)), REELS);
});
