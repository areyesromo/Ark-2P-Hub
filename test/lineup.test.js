import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Lineup, TIMING, HAND, BOARD, SPACES, FREE, CORNERS, spotsFor } from '../server/games/lineup.js';
import { lineupBot } from '../server/games/lineup-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new Lineup(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

const at = (r, c) => r * 10 + c;
const cardAt = (cell) => BOARD[cell];

test('the board: two spaces for every card but the Jacks, a free corner in each corner; hands secret', () => {
  assert.equal(BOARD.filter((c) => c === FREE).length, 4);
  for (const k of CORNERS) assert.equal(BOARD[k], FREE);
  assert.equal(Object.keys(SPACES).length, 48);
  assert.ok(Object.values(SPACES).every((s) => s.length === 2));
  assert.ok(!SPACES.Jd && !SPACES.Js);
  const { g } = setup();
  assert.deepEqual(g.hands.map((h) => h.length), [HAND, HAND]);
  assert.equal(g.hostView().hand, null);
});

test('a card takes one of its spaces; a two-eyed Jack goes anywhere, a one-eyed one takes a chip off', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  const cell = at(4, 4);
  g.hands[s] = [cardAt(cell), 'Jd', 'Jh', '2s', '2s', '2s', '2s'];
  const elsewhere = BOARD.findIndex((c, k) => c !== FREE && !SPACES[cardAt(cell)].includes(k));
  g.onInput(s, { type: 'play', i: 0, cell: elsewhere }); // not its space
  assert.equal(g.turn, s);
  g.onInput(s, { type: 'play', i: 0, cell });
  assert.equal(g.chips[cell], s);
  assert.equal(g.hands[s].length, HAND, 'drew a card');
  ctx.advance(TIMING.playedMs);
  assert.equal(g.turn, o);
  g.hands[o] = ['Js', 'Jc', '2s', '2s', '2s', '2s', '2s'];
  g.onInput(o, { type: 'play', i: 0, cell });
  assert.equal(g.chips[cell], -1, 'taken off');
  ctx.advance(TIMING.playedMs);
  g.hands[s] = ['Jc', '2s', '2s', '2s', '2s', '2s', '2s'];
  g.onInput(s, { type: 'play', i: 0, cell: 0 }); // not a corner
  assert.equal(g.turn, s);
  g.onInput(s, { type: 'play', i: 0, cell: at(7, 2) });
  assert.equal(g.chips[at(7, 2)], s);
});

test('five in a row (a corner counts) is a line: its chips are safe; two lines win', () => {
  const { g } = setup({ lines: 2 });
  const s = g.turn;
  const o = 1 - s;
  for (let c = 1; c <= 3; c++) g.chips[at(0, c)] = s;
  g.hands[s] = [cardAt(at(0, 4)), '2s', '2s', '2s', '2s', '2s', '2s'];
  g.onInput(s, { type: 'play', i: 0, cell: at(0, 4) });
  assert.equal(g.lines[s].length, 1);
  assert.ok(g.locked[at(0, 2)]);
  assert.equal(g.phase, 'played');
  assert.deepEqual(spotsFor('Jh', g.chips, g.locked, o).filter((i) => i < 10), [], 'a line can\'t be broken');
  // A second line sharing one chip (the corner-to-(0,4) line's end) wins.
  g.phase = 'play';
  g.turn = s;
  for (let r = 1; r <= 3; r++) g.chips[at(r, 4)] = s;
  g.hands[s] = [cardAt(at(4, 4)), '2s', '2s', '2s', '2s', '2s', '2s'];
  g.onInput(s, { type: 'play', i: 0, cell: at(4, 4) });
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, s);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'play');
  assert.equal(g.turn, o, 'the other starts the rematch');
});

test('a dead card swaps once a turn; out of time a card is thrown away', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const c = cardAt(at(2, 2));
  for (const k of SPACES[c]) g.chips[k] = 1 - s;
  g.hands[s] = [c, c, '2s', '2s', '2s', '2s', '2s'];
  g.onInput(s, { type: 'swap', i: 2 }); // not dead
  assert.equal(g.hands[s][2], '2s');
  g.onInput(s, { type: 'swap', i: 0 });
  assert.equal(g.hands[s].length, HAND);
  assert.equal(g.hands[s].filter((x) => x === c).length, 1);
  g.onInput(s, { type: 'swap', i: g.hands[s].indexOf(c) }); // once a turn
  assert.equal(g.hands[s].filter((x) => x === c).length, 1);
  ctx.advance(TIMING.turnMs);
  assert.equal(g.lastMove.kind, 'late');
  ctx.advance(TIMING.playedMs);
  assert.equal(g.turn, 1 - s);
});

test('the computer finishes a line, stops yours, and Easy beats a player who leaves it to the clock', () => {
  const chips = BOARD.map(() => -1);
  for (let c = 1; c <= 3; c++) chips[at(0, c)] = 0;
  const base = { phase: 'play', you: 0, turn: 0, n: 3, swapped: false, locked: BOARD.map(() => false), lineCells: [[], []] };
  const win = lineupBot({ ...base, chips, hand: ['2s', cardAt(at(0, 4)), '3s'] }, 'normal', seeded(1));
  assert.deepEqual([win.i, win.cell], [1, at(0, 4)]);
  const them = BOARD.map(() => -1);
  for (let r = 5; r <= 8; r++) them[at(r, 5)] = 1;
  const stop = lineupBot({ ...base, chips: them, hand: ['Jc', cardAt(at(0, 4))] }, 'hard', seeded(1));
  assert.ok([at(4, 5), at(9, 5)].includes(stop.cell), 'blocks the four');
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('lineup', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});
