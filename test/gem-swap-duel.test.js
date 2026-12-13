import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GemSwapDuel, Board, STONE, TIMING, MAX_SEND } from '../server/games/gem-swap-duel.js';
import { SIZE } from '../server/solo/games/gems.js';
import { gemSwapDuelBot, swapsOn } from '../server/games/gem-swap-duel-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(settings, rng = seeded(3)) {
  const ctx = fakeCtx();
  if (settings) ctx.settings = settings;
  const game = new GemSwapDuel(ctx, rng);
  game.start();
  ctx.advance(TIMING.countdownMs + 10);
  return { ctx, game };
}

/** A board of a stripe pattern with no lines, so tests can lay out exactly what they want. */
function plain() {
  const b = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) b.push((x + 2 * y) % 4 + (y % 2 ? 0 : 0));
  return b;
}

test('both boards start the same, and the clock runs', () => {
  const { ctx, game } = setup();
  assert.equal(game.phase, 'play');
  assert.deepEqual(game.boards[0].board, game.boards[1].board);
  const left = game.hostView().leftMs;
  ctx.advance(5000);
  assert.ok(game.hostView().leftMs <= left - 4900);
});

test('a swap that makes a line scores; one that does not is refused and changes nothing', () => {
  const { game } = setup();
  const [move] = swapsOn(game.boards[0].board, false);
  const before = game.boards[1].board.slice();
  game.onInput(0, { type: 'swap', a: move.a, b: move.b });
  assert.ok(game.boards[0].score > 0);
  assert.equal(game.boards[0].swaps, 1);
  assert.deepEqual(game.boards[1].board.filter((g) => g === STONE), before.filter((g) => g === STONE));
  const b = game.boards[0];
  const copy = b.board.slice();
  // Find a swap with no line.
  let bad = null;
  for (let a = 0; a < SIZE * SIZE - 1 && !bad; a++) {
    const t = copy.slice();
    [t[a], t[a + 1]] = [t[a + 1], t[a]];
    if ((a % SIZE) < SIZE - 1 && !b.lines(t).length) bad = [a, a + 1];
  }
  game.onInput(0, { type: 'swap', a: bad[0], b: bad[1] });
  assert.deepEqual(b.board, copy);
  assert.equal(b.last.nope, true);
});

test('stones never match, never move, and crack when a line pops next to them', () => {
  const b = new Board(5);
  b.start();
  b.board = plain();
  // Three stones in a row: not a line.
  b.board[0] = b.board[1] = b.board[2] = STONE;
  assert.equal(b.lines(b.board).filter((r) => r.includes(0)).length, 0);
  assert.equal(b.play(2, 3), -1, 'a stone can not be swapped');
  // A line of red at row 3, columns 0-2, made by swapping in the last gem; a stone above its middle.
  b.board = plain();
  b.board[3 * SIZE] = 9; b.board[3 * SIZE + 1] = 9; b.board[4 * SIZE + 2] = 9; // (9: a colour nothing else has)
  b.board[2 * SIZE + 1] = STONE;
  const swap = b.play(4 * SIZE + 2, 3 * SIZE + 2);
  assert.ok(swap >= 0);
  assert.ok(b.last.steps[0].cleared.includes(2 * SIZE + 1), 'the stone cracked');
});

test('chains and long lines send stones to the other board (up to ' + MAX_SEND + ')', () => {
  const { game } = setup();
  const b = game.boards[0];
  b.board = plain();
  // A line of five: 9 9 _ 9 9 on row 5, and a 9 below the gap.
  [0, 1, 3, 4].forEach((x) => { b.board[5 * SIZE + x] = 9; });
  b.board[6 * SIZE + 2] = 9;
  const stonesBefore = game.boards[1].board.filter((g) => g === STONE).length;
  game.onInput(0, { type: 'swap', a: 6 * SIZE + 2, b: 5 * SIZE + 2 });
  const sent = game.sent[0];
  assert.ok(sent >= 2, 'a line of five sends two');
  assert.equal(game.boards[1].board.filter((g) => g === STONE).length - stonesBefore, sent);
  assert.equal(game.hostView().boards[1].incoming.cells.length, sent);
  // They land high up.
  game.hostView().boards[1].incoming.cells.forEach((i) => assert.ok(i < 3 * SIZE, 'row ' + Math.floor(i / SIZE)));
});

test('a board with no move left is dealt again, stones and all', () => {
  const b = new Board(8);
  b.start();
  const s = [];
  for (let i = 0; i < SIZE * SIZE; i++) s.push(STONE);
  b.board = s;
  b.board[0] = 0;
  b.unstick();
  assert.ok(b.hasMove(b.board));
  assert.equal(b.reshuffles, 1);
});

test('time up: more points wins; bad input ignored; rematch', () => {
  const { ctx, game } = setup({ time: 60 });
  const [move] = swapsOn(game.boards[1].board, false);
  game.onInput(1, { type: 'swap', a: move.a, b: move.b });
  for (const bad of [null, {}, { type: 'swap', a: -1, b: 0 }, { type: 'swap', a: 0.5, b: 1 }, { type: 'swap', a: '0', b: '1' }]) game.onInput(0, bad);
  assert.equal(game.boards[0].swaps, 0);
  ctx.advance(60000 + 50);
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, 1);
  game.onInput(0, { type: 'swap', a: move.a, b: move.b });
  assert.equal(game.boards[0].swaps, 0, 'no swaps after time');
  game.onInput(0, { type: 'rematch' });
  assert.equal(game.phase, 'countdown');
  assert.deepEqual(game.boards.map((x) => x.score), [0, 0]);
});

test('the computer swaps something that pops, quicker and better at Hard', () => {
  const { game } = setup();
  const v = game.playerView(0);
  const e = gemSwapDuelBot(v, 'easy', seeded(1));
  const h = gemSwapDuelBot(v, 'hard', seeded(1));
  assert.ok(e.botDelayMs > h.botDelayMs);
  const moves = swapsOn(v.boards[0].board, true).sort((x, y) => y.worth - x.worth);
  assert.deepEqual([h.a, h.b], [moves[0].a, moves[0].b]);
  game.onInput(0, e);
  assert.equal(game.boards[0].swaps, 1);
});
