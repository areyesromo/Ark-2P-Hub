import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MoneyLadder, TIMING, LADDERS } from '../server/games/money-ladder.js';
import { moneyLadderBot } from '../server/games/money-ladder-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(settings, rng = seeded(5)) {
  const ctx = fakeCtx();
  if (settings) ctx.settings = settings;
  const game = new MoneyLadder(ctx, rng);
  game.start();
  ctx.advance(TIMING.countdownMs + 10);
  return { ctx, game };
}
const right = (g) => g.question.correct;
const wrong = (g) => (g.question.correct + 1) % 4;

test('both get the same question; answers stay secret until both are in, then the reveal', () => {
  const { game } = setup();
  assert.equal(game.phase, 'question');
  assert.equal(game.round, 1);
  const v0 = game.playerView(0);
  assert.deepEqual(v0.question.answers, game.playerView(1).question.answers);
  assert.equal(v0.question.correct, null);
  game.onInput(0, { type: 'answer', choice: right(game) });
  assert.equal(game.phase, 'question');
  assert.equal(game.hostView().picks, null);
  assert.equal(game.hostView().climbers[0].answered, true);
  assert.equal(game.playerView(1).myPick, null);
  game.onInput(1, { type: 'answer', choice: wrong(game) });
  assert.equal(game.phase, 'reveal');
  const v = game.hostView();
  assert.equal(v.question.correct, game.question.correct);
  assert.deepEqual(v.climbers.map((c) => [c.rung, c.state]), [[1, 'in'], [0, 'out']]);
});

test('a wrong answer drops you to the last safe rung; walking keeps what you have', () => {
  const { ctx, game } = setup();
  const L = LADDERS[15];
  // Player 0 climbs six rungs (past the first safe one), player 1 three.
  for (let r = 0; r < 6; r++) {
    game.onInput(0, { type: 'answer', choice: right(game) });
    game.onInput(1, { type: r < 3 ? 'answer' : 'walk', choice: right(game) });
    if (r === 3) assert.equal(game.players[1].state, 'walked');
    ctx.advance(TIMING.revealMs + 10);
  }
  assert.equal(game.players[1].bank, L.values[2]);
  assert.equal(game.players[0].rung, 6);
  assert.equal(game.playerView(0).fallValue, L.values[L.safe[0]]);
  game.onInput(0, { type: 'answer', choice: wrong(game) });
  assert.equal(game.players[0].state, 'out');
  assert.equal(game.players[0].bank, L.values[L.safe[0]]);
  ctx.advance(TIMING.revealMs + 10);
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, 0);
});

test('no answer in time counts as walking away', () => {
  const { ctx, game } = setup();
  game.onInput(0, { type: 'answer', choice: right(game) });
  game.onInput(1, { type: 'answer', choice: right(game) });
  ctx.advance(TIMING.revealMs + 10);
  game.onInput(0, { type: 'answer', choice: right(game) });
  ctx.advance(TIMING.questionMs + 10);
  assert.equal(game.players[1].state, 'walked');
  assert.equal(game.players[1].bank, LADDERS[15].values[0]);
  assert.equal(game.hostView().picks[1], 'walk');
});

test('the one still climbing plays on alone; the top of the ladder ends it', () => {
  const { ctx, game } = setup({ rungs: 10 });
  game.onInput(1, { type: 'walk' });
  for (let r = 0; r < 10; r++) {
    assert.equal(game.phase, 'question');
    game.onInput(0, { type: 'answer', choice: right(game) });
    ctx.advance(TIMING.revealMs + 10);
  }
  assert.equal(game.players[0].state, 'top');
  assert.equal(game.players[0].bank, 100000);
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, 0);
});

test('lifelines: 50:50 and the crowd show on your phone only, once a game each', () => {
  const { ctx, game } = setup();
  game.onInput(0, { type: 'lifeline', which: 'half' });
  const v = game.playerView(0);
  assert.equal(v.half.length, 2);
  assert.ok(!v.half.includes(game.question.correct));
  assert.equal(game.playerView(1).half, null);
  assert.equal(game.hostView().half, undefined);
  assert.equal(game.hostView().climbers[0].lifelines.half, false);
  // A struck-out answer can't be picked.
  game.onInput(0, { type: 'answer', choice: v.half[0] });
  assert.equal(game.picks[0], null);
  game.onInput(0, { type: 'lifeline', which: 'crowd' });
  const poll = game.playerView(0).crowd;
  assert.equal(poll.reduce((s, x) => s + x, 0), 100);
  v.half.forEach((i) => assert.equal(poll[i], 0));
  game.onInput(0, { type: 'answer', choice: right(game) });
  game.onInput(1, { type: 'answer', choice: right(game) });
  ctx.advance(TIMING.revealMs + 10);
  assert.equal(game.playerView(0).half, null, 'help is for one question');
  game.onInput(0, { type: 'lifeline', which: 'half' });
  assert.equal(game.playerView(0).half, null, 'used up');
});

test('level banks: the one who climbed higher wins; bad input is ignored; rematch', () => {
  const { ctx, game } = setup();
  game.onInput(0, { type: 'answer', choice: right(game) });
  game.onInput(1, { type: 'answer', choice: right(game) });
  ctx.advance(TIMING.revealMs + 10);
  // Both wrong before the first safe rung: both bank nothing, but both climbed one. Level.
  game.onInput(0, { type: 'answer', choice: wrong(game) });
  game.onInput(1, { type: 'answer', choice: wrong(game) });
  ctx.advance(TIMING.revealMs + 10);
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, null);
  for (const bad of [null, {}, { type: 'answer', choice: 7 }, { type: 'answer', choice: '1' }, { type: 'lifeline', which: 'phone' }]) game.onInput(0, bad);
  game.onInput(9, { type: 'rematch' });
  assert.equal(game.phase, 'over');
  game.onInput(0, { type: 'rematch' });
  assert.equal(game.phase, 'countdown');
  assert.deepEqual(game.players.map((p) => p.rung), [0, 0]);
});

test('the computer answers, uses a lifeline when unsure, and never acts once it is out', () => {
  const { game } = setup();
  let saw = new Set();
  for (let s = 0; s < 40; s++) {
    const move = moneyLadderBot(game.playerView(0), 'easy', seeded(s), 0, {});
    saw.add(move.type);
  }
  assert.ok(saw.has('answer') && saw.has('lifeline'));
  game.players[0].state = 'walked';
  assert.equal(moneyLadderBot(game.playerView(0), 'hard', seeded(1), 0, {}), null);
});

test('hard walks once it is sure to win against a finished rival', () => {
  const { game } = setup();
  Object.assign(game.players[0], { rung: 6, bank: 2000, lifelines: { half: false, crowd: false } });
  Object.assign(game.players[1], { state: 'out', bank: 1000 });
  // (a question it doesn't know: memory says so)
  const memory = { ml: { key: 'r1', knows: false, at: 5000, rash: false, pick: 0 } };
  const move = moneyLadderBot(game.playerView(0), 'hard', seeded(1), 0, memory);
  assert.equal(move.type, 'walk');
});
