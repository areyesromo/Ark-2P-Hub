import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TenPhases, TIMING, HAND, PHASES, QUICK, solve, canHit, makeGroup } from '../server/games/ten-phases.js';
import { tenPhasesBot } from '../server/games/ten-phases-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new TenPhases(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('the deal: ten each and a discard; hands secret; quick plays five phases', () => {
  const { g } = setup();
  assert.deepEqual(g.hands.map((h) => h.length), [HAND, HAND]);
  assert.equal(g.deck.length, 108 - 21);
  assert.equal(g.hostView().hand, null);
  assert.equal(g.playerView(0).hand.length, HAND);
  assert.equal(g.list.length, 10);
  assert.deepEqual(setup({ length: 'quick' }).g.list, QUICK);
});

test('the phases: sets, runs and a colour, with wilds; each group needs a real card', () => {
  assert.equal(solve(['r3', 'b3', 'W', 'g9', 'y9', 'r9'], PHASES[0]).need, 0);
  assert.equal(solve(['r3', 'b3', 'g9', 'y9', 'r9', 'S'], PHASES[0]).need, 1);
  assert.equal(solve(['r3', 'b4', 'g5', 'W', 'y7', 'r8', 'b9'], PHASES[3]).need, 0, 'a run of 7 with a wild in the gap');
  assert.equal(solve(['r3', 'b4', 'g5', 'y7', 'r8', 'b9', 'g9'], PHASES[3]).need, 1);
  assert.equal(solve(['r1', 'r5', 'r9', 'r12', 'r2', 'W', 'W'], PHASES[7]).need, 0, 'seven of one colour');
  assert.equal(solve(['W', 'W', 'W', 'r5', 'b5', 'g5'], PHASES[0]).need, 1, 'not a group of wilds alone');
  const sol = solve(['r5', 'b5', 'g5', 'r1', 'r2', 'b3', 'W'], PHASES[1]);
  assert.equal(sol.need, 0);
  assert.equal(sol.groups.flat().length, 7);
});

test('adding to the table: a set takes its number, a run grows at either end', () => {
  const run = makeGroup(0, { kind: 'run', n: 4 }, ['r5', 'b6', 'W', 'g8']);
  assert.deepEqual([run.lo, run.hi, run.cards], [5, 8, ['r5', 'b6', 'W', 'g8']]);
  assert.ok(canHit('y9', run) && canHit('y4', run) && canHit('W', run));
  assert.ok(!canHit('y7', run) && !canHit('S', run));
  const top = makeGroup(0, { kind: 'run', n: 4 }, ['r10', 'b11', 'W', 'W']);
  assert.deepEqual([top.lo, top.hi], [9, 12], 'the wilds go below when the run tops out');
  const set = makeGroup(1, { kind: 'set', n: 3 }, ['r7', 'W', 'g7']);
  assert.ok(canHit('b7', set) && !canHit('b8', set));
});

test('a turn: draw, lay the phase, add to it, throw away; a skip means you go again', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.deck.push('y12');
  g.hands[s] = ['r3', 'b3', 'g3', 'r7', 'b7', 'W', 'y7', 'y1', 'S', 'g11'];
  g.onInput(s, { type: 'lay', cards: [0, 1, 2] }); // not before drawing
  assert.equal(g.laid[s], false);
  g.onInput(s, { type: 'draw', from: 'deck' });
  assert.equal(g.hands[s].length, 11);
  const h = g.hands[s];
  const pick = ['r3', 'b3', 'g3', 'r7', 'b7', 'y7'].map((c) => h.indexOf(c));
  g.onInput(s, { type: 'lay', cards: [h.indexOf('r3'), h.indexOf('y1')] }); // not a phase
  assert.equal(g.laid[s], false);
  g.onInput(s, { type: 'lay', cards: pick });
  assert.equal(g.laid[s], true);
  assert.equal(g.groups.length, 2);
  assert.equal(g.hands[s].length, 5);
  g.onInput(s, { type: 'hit', i: g.hands[s].indexOf('W'), g: 0 });
  assert.equal(g.groups[0].cards.length, 4);
  g.onInput(s, { type: 'hit', i: g.hands[s].indexOf('y1'), g: 0 }); // doesn't fit
  assert.equal(g.hands[s].length, 4);
  g.onInput(s, { type: 'discard', i: g.hands[s].indexOf('S') });
  ctx.advance(TIMING.playedMs);
  assert.equal(g.turn, s, 'they were skipped');
  g.onInput(o, { type: 'draw', from: 'deck' });
  assert.equal(g.hands[o].length, HAND, 'not their turn');
  g.onInput(s, { type: 'draw', from: 'discard' }); // a skip can't be taken
  assert.equal(g.step, 'draw');
});

test('out of time: draw and throw the card away', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const before = g.hands[s].length;
  g.deck.push('b6');
  ctx.advance(TIMING.turnMs);
  assert.equal(g.hands[s].length, before);
  assert.deepEqual([g.lastMove.card, g.lastMove.late], ['b6', true]);
  ctx.advance(TIMING.playedMs);
  assert.equal(g.turn, 1 - s);
});

test('going out ends the hand: the phase moves on and the cards left cost points; finish the last to win', () => {
  const { g } = setup({ length: 'quick' });
  const s = g.turn;
  const o = 1 - s;
  g.step = 'act';
  g.laid[s] = true;
  g.hands[s] = ['r4'];
  g.hands[o] = ['W', 'S', 'r10', 'b2'];
  g.onInput(s, { type: 'discard', i: 0 });
  assert.equal(g.phase, 'handEnd');
  assert.deepEqual(g.at, s === 0 ? [1, 0] : [0, 1]);
  assert.equal(g.totals[o], 25 + 15 + 10 + 5);
  assert.equal(g.totals[s], 0);
  g.newHand();
  const t = g.turn;
  g.at[t] = QUICK.length - 1;
  g.step = 'act';
  g.laid[t] = true;
  g.hands[t] = ['g6'];
  g.onInput(t, { type: 'discard', i: 0 });
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, t);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'play');
  assert.deepEqual(g.at, [0, 0]);
});

test('the computer lays its phase and adds to the table, and Easy beats a player who leaves it to the clock', () => {
  const base = { phase: 'play', step: 'act', you: 0, turn: 0, round: 1, n: 3, list: QUICK, at: [0, 0], laid: [false, false], handSizes: [7, 10], groups: [], discardTop: 'r1' };
  const lay = tenPhasesBot({ ...base, hand: ['r3', 'b3', 'g3', 'r7', 'b7', 'y7', 'y1'] }, 'normal', seeded(1));
  assert.equal(lay.type, 'lay');
  assert.equal(lay.cards.length, 6);
  const groups = [makeGroup(1, { kind: 'set', n: 3 }, ['r9', 'b9', 'g9'])];
  const hit = tenPhasesBot({ ...base, laid: [true, true], groups, hand: ['y2', 'y9'] }, 'normal', seeded(1));
  assert.deepEqual([hit.type, hit.i, hit.g], ['hit', 1, 0]);
  const take = tenPhasesBot({ ...base, step: 'draw', discardTop: 'y3', hand: ['r3', 'b3', 'g8', 'r7', 'b7', 'y7', 'y1'] }, 'normal', seeded(1));
  assert.equal(take.from, 'discard');
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('ten-phases', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});
