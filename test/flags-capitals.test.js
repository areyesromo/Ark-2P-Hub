import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FlagsCapitals, TIMING, makeQuestion } from '../server/games/flags-capitals.js';
import { COUNTRIES } from '../server/games/flags-capitals-data.js';
import { flagsCapitalsBot } from '../server/games/flags-capitals-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { ...settings };
  const g = new FlagsCapitals(ctx, seeded(2));
  g.start();
  ctx.advance(TIMING.countdownMs);
  return { ctx, g };
}
const right = (g) => g.questions[g.index].correct;

test('the countries: unique codes, names and capitals', () => {
  for (const f of ['code', 'name', 'capital']) assert.equal(new Set(COUNTRIES.map((c) => c[f])).size, COUNTRIES.length, f);
  assert.ok(COUNTRIES.filter((c) => c.flag).length >= 60);
});

test('a question: four different answers, one right, the wrong ones from nearby', () => {
  const fr = COUNTRIES.find((c) => c.code === 'fr');
  const q = makeQuestion(seeded(1), fr, 'capital');
  assert.equal(new Set(q.options).size, 4);
  assert.equal(q.options[q.correct], 'Paris');
  const europe = new Set(COUNTRIES.filter((c) => c.cont === 'Europe').map((c) => c.capital));
  assert.ok(q.options.every((o) => europe.has(o)));
  const f = makeQuestion(seeded(1), fr, 'flag');
  assert.equal(f.flag, 'fr');
  assert.equal(f.options[f.correct], 'France');
});

test('the answer stays secret until the reveal; no country twice', () => {
  const { g } = setup({ questions: 20 });
  assert.equal(g.phase, 'question');
  assert.equal(g.hostView().answer, null);
  assert.equal(JSON.stringify(g.playerView(0)).includes('"correct"'), false);
  assert.equal(new Set(g.questions.map((q) => q.options[q.correct])).size, 20);
});

test('first right answer takes the point; a wrong one locks you out and the other can still take it', () => {
  const { ctx, g } = setup();
  const r = right(g);
  const bad = (r + 1) % 4;
  g.onInput(0, { type: 'answer', choice: bad });
  assert.deepEqual(g.locked, [true, false]);
  g.onInput(0, { type: 'answer', choice: r }); // locked out
  g.onInput(1, { type: 'answer', choice: bad }); // already shown wrong
  g.onInput(1, { type: 'answer', choice: 7 });
  assert.equal(g.phase, 'question');
  g.onInput(1, { type: 'answer', choice: r });
  assert.equal(g.phase, 'reveal');
  assert.deepEqual(g.scores, [0, 1]);
  assert.equal(g.hostView().answer, r);
  ctx.advance(TIMING.revealMs);
  assert.equal(g.index, 1);
  // Both wrong: nobody.
  const r2 = right(g);
  g.onInput(0, { type: 'answer', choice: (r2 + 1) % 4 });
  g.onInput(1, { type: 'answer', choice: (r2 + 2) % 4 });
  assert.equal(g.phase, 'reveal');
  assert.equal(g.by, null);
});

test('time runs out, then the match ends with the most points; rematch', () => {
  const { ctx, g } = setup({ questions: 10, quiz: 'flags' });
  assert.ok(g.questions.every((q) => q.kind === 'flag'));
  for (let i = 0; i < 10; i++) {
    if (i < 3) g.onInput(0, { type: 'answer', choice: right(g) });
    else ctx.advance(TIMING.questionMs);
    ctx.advance(TIMING.revealMs);
  }
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  assert.equal(g.hostView().history.length, 10);
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'countdown');
});

test('capitals only: no flags', () => {
  const { g } = setup({ quiz: 'capitals' });
  assert.ok(g.questions.every((q) => q.kind !== 'flag' && q.subject));
});

test('the computer: right when it knows, sooner on Hard; it waits once it has answered', () => {
  const { g } = setup();
  const v = g.playerView(1);
  const hard = flagsCapitalsBot(v, 'hard', () => 0.4);
  assert.equal(hard.choice, right(g));
  const easy = flagsCapitalsBot(v, 'easy', () => 0.4);
  assert.ok(easy.botDelayMs > hard.botDelayMs);
  g.onInput(1, { type: 'answer', choice: (right(g) + 1) % 4 });
  assert.equal(flagsCapitalsBot(g.playerView(1), 'hard'), null);
  assert.equal(flagsCapitalsBot(g.playerView(1), 'none'), null);
});
