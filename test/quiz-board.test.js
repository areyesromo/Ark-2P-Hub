import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QuizBoard, TIMING, VALUES } from '../server/games/quiz-board.js';
import { quizBoardBot } from '../server/games/quiz-board-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { ...settings };
  const g = new QuizBoard(ctx, seeded(7));
  g.start();
  ctx.advance(TIMING.countdownMs);
  return { ctx, g };
}
const cellQ = (g, col, row) => g.cats[col].cells[row].q;

test('the board has a column per category and a clue per value, all different', () => {
  const { g } = setup({ size: 5 });
  assert.equal(g.cats.length, 5);
  assert.equal(new Set(g.cats.map((c) => c.name)).size, 5);
  for (const c of g.cats) assert.deepEqual(c.cells.map((x) => x.value), VALUES);
  const qs = g.cats.flatMap((c) => c.cells.map((x) => x.q.q));
  assert.equal(new Set(qs).size, qs.length);
  assert.ok(!g.cats.some((c) => c.name === g.finalQ.cat));
  assert.equal(g.phase, 'pick');
});

test('only the picker picks; a right first answer scores and keeps the pick', () => {
  const { g } = setup();
  const other = 1 - g.picker;
  g.onInput(other, { type: 'pick', col: 0, row: 0 });
  assert.equal(g.phase, 'pick');
  g.onInput(g.picker, { type: 'pick', col: 1, row: 2 });
  assert.equal(g.phase, 'clue');
  const v = g.hostView();
  assert.equal(v.clue.value, 300);
  assert.equal(v.clue.correct, null); // (not before the reveal)
  g.onInput(other, { type: 'answer', choice: cellQ(g, 1, 2).correct });
  assert.equal(g.phase, 'reveal');
  assert.equal(g.scores[other], 300);
  assert.equal(g.picker, other);
  assert.equal(g.hostView().clue.correct, cellQ(g, 1, 2).correct);
  g.onInput(g.picker, { type: 'pick', col: 1, row: 2 }); // (too soon, and used)
  assert.equal(g.phase, 'reveal');
});

test('a wrong first answer loses the value and opens the steal', () => {
  const { ctx, g } = setup();
  const p = g.picker;
  g.onInput(p, { type: 'pick', col: 0, row: 3 });
  const q = cellQ(g, 0, 3);
  const wrong = (q.correct + 1) % 4;
  g.onInput(p, { type: 'answer', choice: wrong });
  assert.equal(g.phase, 'steal');
  assert.equal(g.scores[p], -400);
  g.onInput(p, { type: 'answer', choice: q.correct }); // (no second go)
  g.onInput(1 - p, { type: 'answer', choice: wrong }); // (crossed off)
  assert.equal(g.phase, 'steal');
  g.onInput(1 - p, { type: 'answer', choice: q.correct });
  assert.equal(g.scores[1 - p], 400);
  assert.equal(g.picker, 1 - p);
  ctx.advance(TIMING.revealMs);
  assert.equal(g.phase, 'pick');
});

test('nobody answers: the clue goes, and slow pickers get the cheapest clue', () => {
  const { ctx, g } = setup();
  ctx.advance(TIMING.pickMs);
  assert.equal(g.phase, 'clue');
  assert.equal(g.clue.row, 0);
  ctx.advance(TIMING.clueMs);
  assert.equal(g.phase, 'reveal');
  assert.deepEqual(g.scores, [0, 0]);
});

test('the final: secret wagers up to your score, then secret answers', () => {
  const { ctx, g } = setup({ size: 3 });
  for (const c of g.cats) for (const cell of c.cells) cell.used = true;
  g.scores = [500, 200];
  g.nextPick();
  assert.equal(g.phase, 'wager');
  g.onInput(0, { type: 'wager', amount: 600 }); // (more than it has)
  g.onInput(0, { type: 'wager', amount: 1.5 });
  assert.deepEqual(g.wagers, [null, null]);
  g.onInput(0, { type: 'wager', amount: 300 });
  assert.equal(g.hostView().final.wagers, null);
  assert.deepEqual(g.hostView().final.wagered, [true, false]);
  assert.equal(g.playerView(0).myWager, 300);
  assert.equal(g.playerView(1).myWager, null);
  g.onInput(1, { type: 'wager', amount: 200 });
  assert.equal(g.phase, 'final');
  const right = g.finalQ.correct;
  g.onInput(0, { type: 'answer', choice: right });
  assert.equal(g.hostView().final.picks, null);
  g.onInput(1, { type: 'answer', choice: (right + 1) % 4 });
  assert.equal(g.phase, 'finalReveal');
  assert.deepEqual(g.scores, [800, 0]);
  ctx.advance(TIMING.finalRevealMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'countdown');
});

test('nothing to wager skips straight to the final question', () => {
  const { g } = setup({ size: 3 });
  for (const c of g.cats) for (const cell of c.cells) cell.used = true;
  g.scores = [-100, 0];
  g.nextPick();
  assert.equal(g.phase, 'final');
  assert.deepEqual(g.wagers, [0, 0]);
});

test('bad input is ignored', () => {
  const { g } = setup();
  for (const bad of [null, {}, { type: 'pick' }, { type: 'pick', col: 9, row: 0 }, { type: 'pick', col: 0, row: -1 },
    { type: 'answer', choice: 0 }, { type: 'wager', amount: 0 }, { type: 'rematch' }]) {
    g.onInput(g.picker, bad);
  }
  assert.equal(g.phase, 'pick');
  g.onInput(g.picker, { type: 'pick', col: 0, row: 0 });
  g.onInput(0, { type: 'answer', choice: 4 });
  g.onInput(0, { type: 'answer', choice: '1' });
  g.onInput(2, { type: 'answer', choice: 1 });
  assert.equal(g.phase, 'clue');
});

test('the computer: picks on its turn, answers what it knows, wagers to stay ahead', () => {
  const { g } = setup();
  g.picker = 1;
  const pick = quizBoardBot(g.playerView(1), 'hard', seeded(1));
  assert.equal(pick.type, 'pick');
  assert.equal(pick.row, 3); // (the big clue)
  assert.equal(quizBoardBot(g.playerView(1), 'none'), null);
  g.onInput(1, pick);
  const memory = {};
  let m = null;
  for (let s = 1; s < 20 && !m; s++) m = quizBoardBot(g.playerView(1), 'hard', seeded(s), 0, (memory.x = {}));
  assert.equal(m.type, 'answer');
  assert.equal(m.choice, cellQ(g, pick.col, pick.row).correct);
  for (const c of g.cats) for (const cell of c.cells) cell.used = true;
  g.scores = [300, 500];
  g.clue = null;
  g.nextPick();
  const w = quizBoardBot(g.playerView(1), 'hard', seeded(1));
  assert.deepEqual([w.type, w.amount], ['wager', 200]); // (300 doubled is 600: 500 + 200 stays ahead)
  assert.equal(quizBoardBot(g.playerView(0), 'hard', seeded(1)).amount, 300); // (behind: all in)
});
