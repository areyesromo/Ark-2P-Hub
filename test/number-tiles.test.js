import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NumberTiles, TIMING, RACK } from '../server/games/number-tiles.js';
import { allTiles, checkSet, checkPlay, rackValue } from '../server/games/number-tiles-rules.js';
import { numberTilesBot } from '../server/games/number-tiles-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new NumberTiles(ctx, seeded(8));
  g.start();
  return { ctx, g };
}

test('the tiles and what makes a set', () => {
  assert.equal(allTiles().length, 106);
  assert.equal(checkSet(['R5a', 'B5a', 'K5b']).kind, 'group');
  assert.equal(checkSet(['R5a', 'B5a', 'R5b']), null, 'one colour twice');
  assert.equal(checkSet(['R5a', 'B5a', 'O5a', 'K5a', 'J1']), null, 'five in a group');
  assert.deepEqual(checkSet(['R7a', 'R5a', 'R6b']).tiles, ['R5a', 'R6b', 'R7a']);
  assert.deepEqual(checkSet(['R5a', 'J1', 'R7a']).values, [5, 6, 7], 'a joker fills the gap');
  assert.deepEqual(checkSet(['R12a', 'R13a', 'J2']).values, [11, 12, 13], 'or goes below when the top is 13');
  assert.equal(checkSet(['R5a', 'R7a', 'R8a']), null);
  assert.equal(checkSet(['R5a', 'B6a', 'R7a']), null);
  assert.equal(checkSet(['R5a', 'R6a']), null);
  assert.equal(rackValue(['R5a', 'J1']), 35);
});

test('a play: the first meld is 30 from your own tiles; then the table may be rearranged', () => {
  const rack = ['R10a', 'B10a', 'K10a', 'O1a', 'O2a', 'O3a', 'R4a'];
  assert.match(checkPlay([], rack, [['O1a', 'O2a', 'O3a']], false).error, /30 points/);
  const first = checkPlay([], rack, [['R10a', 'B10a', 'K10a']], false);
  assert.deepEqual(first.used.sort(), ['B10a', 'K10a', 'R10a']);
  assert.ok(checkPlay([['R1a', 'R2a', 'R3a']], rack, [['R1a', 'R2a', 'R3a', 'R4a']], true).table);
  assert.match(checkPlay([['R1a', 'R2a', 'R3a']], rack, [['R1a', 'R2a', 'R3a', 'R4a']], false).error, /own tiles/);
  assert.match(checkPlay([['R1a', 'R2a', 'R3a']], rack, [['R1a', 'R2a', 'R3a']], true).error, /at least one/);
  assert.match(checkPlay([['R1a', 'R2a', 'R3a']], rack, [['R2a', 'R3a', 'R4a']], true).error, /stay on/);
  assert.equal(checkPlay([], rack, [['R10a', 'B10a', 'K10b']], true).error, 'bad', 'not your tile');
  // Rearranging: split a run and use the pieces in new sets.
  const old = [['O1b', 'O2b', 'O3b', 'O4b']];
  const res = checkPlay(old, ['R4b', 'K4b'], [['O1b', 'O2b', 'O3b'], ['O4b', 'R4b', 'K4b']], true);
  assert.equal(res.used.length, 2);
});

test('turns: play or draw; a turned-down play says why (to you alone); empty your rack to win', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  assert.equal(g.racks[s].length, RACK);
  assert.equal(g.hostView().rack, null);
  g.racks[s] = ['R10a', 'B10a', 'K10a', 'O1a', 'O2a'];
  g.onInput(1 - s, { type: 'draw' }); // not their turn
  g.onInput(s, { type: 'play', table: [['O1a', 'O2a', 'R10a']] });
  assert.match(g.playerView(s).rejected.reason, /not a set/);
  assert.equal(g.hostView().rejected, null);
  g.onInput(s, { type: 'play', table: [['R10a', 'B10a', 'K10a']] });
  assert.deepEqual(g.racks[s], ['O1a', 'O2a']);
  assert.equal(g.phase, 'played');
  ctx.advance(TIMING.playedMs);
  const t = g.turn;
  assert.equal(t, 1 - s);
  const n = g.racks[t].length;
  g.onInput(t, { type: 'draw' });
  assert.equal(g.racks[t].length, n + 1);
  assert.ok(g.playerView(t).drawn);
  ctx.advance(TIMING.playedMs);
  g.racks[s] = ['O3a'];
  g.onInput(s, { type: 'play', table: [['R10a', 'B10a', 'K10a'], ['O1b', 'O2b', 'O3a']] }); // not their O1b/O2b
  assert.equal(g.phase, 'play');
  g.table.push(['O1b', 'O2b', 'O4b', 'O5b']);
  g.onInput(s, { type: 'play', table: [['R10a', 'B10a', 'K10a'], ['O1b', 'O2b', 'O3a', 'O4b', 'O5b']] });
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, s);
  assert.ok(g.hostView().racks, 'the racks are shown at the end');
});

test('out of time you draw; when the pool runs dry the lower rack wins', () => {
  const { ctx, g } = setup({ wins: 2 });
  const s = g.turn;
  ctx.advance(TIMING.turnMs);
  assert.equal(g.racks[s].length, RACK + 1);
  assert.equal(g.lastMove.late, true);
  ctx.advance(TIMING.playedMs);
  g.pool = [];
  g.racks[1 - s] = ['R13a', 'J1'];
  g.racks[s] = ['R1a'];
  g.onInput(1 - s, { type: 'draw' });
  assert.equal(g.phase, 'roundEnd');
  assert.equal(g.result.winner, s);
  assert.deepEqual(g.result.left[1 - s], 43);
  ctx.advance(TIMING.gameEndMs);
  assert.equal(g.round, 2);
});

test('the computer: a first meld from its own tiles, additions later; Easy beats a player who leaves it to the clock', () => {
  const view = { phase: 'play', you: 0, turn: 0, round: 1, n: 1, meld: 30, melded: [false, true], table: [['K1a', 'K2a', 'K3a']], rack: ['R10a', 'B10a', 'O10a', 'R1a', 'K4a', 'B7a'], rackSizes: [6, 10], pool: 50 };
  for (const level of ['easy', 'normal', 'hard']) {
    const m = numberTilesBot(view, level, seeded(1));
    assert.equal(m.type, 'play', level);
    assert.ok(!checkPlay(view.table, view.rack, m.table, false).error, level);
  }
  const later = { ...view, melded: [true, true] };
  const m = numberTilesBot(later, 'normal', seeded(1));
  assert.ok(m.table.some((s) => s.includes('K4a')), 'adds the 4 to the black run');
  for (let seed = 1; seed <= 2; seed++) {
    const cpu = seed % 2;
    assert.equal(play('number-tiles', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 8 * 3600 * 1000 }).view.winner, cpu);
  }
});
