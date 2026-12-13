import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SpotChange, makePictures, TIMING, CELLS, COLS } from '../server/games/spot-change.js';
import { spotChangeBot, unfound } from '../server/games/spot-change-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new SpotChange(ctx, seeded(4));
  g.start();
  ctx.advance(TIMING.readyMs);
  return { ctx, g };
}
const cells = (g) => g.changes.map((c) => c.cell);
const plain = (g) => [...Array(CELLS).keys()].find((c) => !cells(g).includes(c));

test('the copy differs in exactly the changed squares, no two side by side, and every kind turns up', () => {
  const kinds = new Set();
  for (let s = 1; s <= 30; s++) {
    const { left, right, changes } = makePictures(seeded(s), 5);
    assert.equal(changes.length, 5);
    const differ = left.map((o, i) => i).filter((i) => JSON.stringify(left[i]) !== JSON.stringify(right[i]));
    assert.deepEqual(differ.sort((a, b) => a - b), changes.map((c) => c.cell).sort((a, b) => a - b));
    for (const a of changes) {
      kinds.add(a.kind);
      for (const b of changes) {
        if (a === b) continue;
        const near = Math.abs((a.cell % COLS) - (b.cell % COLS)) <= 1 && Math.abs(Math.floor(a.cell / COLS) - Math.floor(b.cell / COLS)) <= 1;
        assert.ok(!near, 'changes apart');
      }
      if (a.kind === 'gone') assert.ok(left[a.cell] && !right[a.cell]);
      if (a.kind === 'added') assert.ok(!left[a.cell] && right[a.cell]);
    }
  }
  assert.deepEqual([...kinds].sort(), ['added', 'colour', 'gone', 'shape', 'size']);
});

test('a short look first, then the hunt; the views only tell the changes already found', () => {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off' };
  const g = new SpotChange(ctx, seeded(4));
  g.start();
  assert.equal(g.phase, 'ready');
  g.onInput(0, { type: 'tap', cell: cells(g)[0] });
  assert.equal(g.found[0], 0, 'no tapping before the go');
  ctx.advance(TIMING.readyMs);
  assert.equal(g.phase, 'play');
  assert.deepEqual(g.hostView().changes, []);
  g.onInput(1, { type: 'tap', cell: cells(g)[2] });
  assert.equal(g.found[1], 1);
  assert.deepEqual(g.playerView(0).changes, [{ cell: cells(g)[2], kind: g.changes[2].kind, by: 1 }]);
});

test('first to tap takes it; a found change can\'t be taken again; a wrong tap locks you out for 2 seconds', () => {
  const { ctx, g } = setup();
  const [a, b] = cells(g);
  g.onInput(0, { type: 'tap', cell: a });
  g.onInput(1, { type: 'tap', cell: a });
  assert.deepEqual(g.found, [1, 0]);
  assert.equal(g.misses[1], 0, 'tapping a found one is no miss');
  g.onInput(1, { type: 'tap', cell: plain(g) });
  assert.equal(g.misses[1], 1);
  g.onInput(1, { type: 'tap', cell: b });
  assert.equal(g.found[1], 0, 'locked out');
  ctx.advance(TIMING.lockMs);
  g.onInput(1, { type: 'tap', cell: b });
  assert.equal(g.found[1], 1);
  for (const bad of [{ type: 'tap', cell: -1 }, { type: 'tap', cell: CELLS }, { type: 'tap', cell: '3' }, { type: 'tap', cell: 1.5 }, { type: 'nope', cell: 3 }, null]) g.onInput(0, bad);
  assert.deepEqual(g.found, [1, 1]);
  g.onInput(2, { type: 'tap', cell: cells(g)[2] });
  assert.deepEqual(g.found, [1, 1]);
});

test('all found ends the round for whoever found more; first to 2 rounds wins, rematch starts over', () => {
  const { ctx, g } = setup();
  for (let r = 0; r < 2; r++) {
    const cs = cells(g);
    for (const [k, c] of cs.entries()) g.onInput(k < 3 ? 0 : 1, { type: 'tap', cell: c });
    assert.deepEqual(g.result, { winner: 0, how: 'found' });
    if (r === 0) {
      assert.equal(g.phase, 'between');
      assert.equal(g.hostView().changes.length, 5);
      ctx.advance(TIMING.betweenMs + TIMING.readyMs);
      assert.equal(g.round, 2);
      assert.equal(g.phase, 'play');
    }
  }
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  assert.deepEqual(g.wins, [2, 0]);
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.round, 1);
  assert.deepEqual(g.wins, [0, 0]);
});

test('with the clock on, a round stops after 60 seconds and shows the rest; level found is nobody\'s', () => {
  const { ctx, g } = setup({ timer: 'timed', changes: 3 });
  assert.equal(g.changes.length, 3);
  g.onInput(0, { type: 'tap', cell: cells(g)[0] });
  g.onInput(1, { type: 'tap', cell: cells(g)[1] });
  assert.ok(g.hostView().timeLeftMs > 59000);
  ctx.advance(TIMING.roundMs);
  assert.equal(g.phase, 'between');
  assert.deepEqual(g.result, { winner: null, how: 'time' });
  assert.deepEqual(g.wins, [0, 0]);
  assert.equal(g.hostView().changes.length, 3);
  assert.equal(g.hostView().changes.filter((c) => c.by === null).length, 1);
});

test('the computer taps a real change (and says what it\'s for), and Easy beats an idle player', () => {
  const { g } = setup();
  const v = g.playerView(1);
  assert.deepEqual(unfound(v).sort((a, b) => a - b), cells(g).slice().sort((a, b) => a - b));
  const m = spotChangeBot(v, 'hard', () => 0.5, 0, {});
  assert.ok(cells(g).includes(m.cell));
  assert.ok(m.botDelayMs >= 1900 && m.botDelayMs <= 11100);
  g.onInput(0, { type: 'tap', cell: m.cell });
  assert.ok(!unfound(g.playerView(1)).includes(m.cell), 'found ones are off its list');
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('spot-change', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 3600 * 1000 });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
