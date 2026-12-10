import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ColourClues, TIMING } from '../server/games/colour-clues.js';
import { WORDS, COLS, ROWS, distance, readClue } from '../server/games/colour-clues-words.js';
import { colourCluesBot } from '../server/games/colour-clues-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new ColourClues(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('the chart: distance wraps round the hues, and clues are read with their shade words', () => {
  assert.equal(distance([0, 3], [19, 3]), 1);
  assert.equal(distance([2, 0], [4, 5]), 5);
  assert.deepEqual(readClue('Blue'), WORDS.blue);
  assert.deepEqual(readClue('darkblue'), [WORDS.blue[0], WORDS.blue[1] + 2]);
  assert.deepEqual(readClue('palepink'), [WORDS.pink[0], 0]);
  assert.equal(readClue('zzz'), null);
  for (const [c, r] of Object.values(WORDS)) assert.ok(c >= 0 && c < COLS && r >= 0 && r < ROWS);
});

test('only the clue-giver sees the secret colour before the reveal', () => {
  const { g } = setup();
  const giver = g.giver;
  assert.deepEqual(g.playerView(giver).target, g.target);
  assert.equal(g.playerView(giver).suggest.length, 8);
  assert.equal(g.playerView(1 - giver).target, undefined);
  assert.equal(g.playerView(1 - giver).suggest, undefined);
  assert.equal(g.hostView().target, undefined);
  assert.equal(g.hostView().result, null);
});

test('a round: clue, guess, and both score by how close', () => {
  const { ctx, g } = setup();
  const giver = g.giver;
  const guesser = 1 - giver;
  g.target = [13, 4]; // blue, on the chart
  g.onInput(guesser, { type: 'clue', word: 'blue' }); // not theirs to give
  g.onInput(giver, { type: 'clue', word: 'two words' });
  g.onInput(giver, { type: 'clue', word: 'x' });
  assert.equal(g.phase, 'clue');
  g.onInput(giver, { type: 'clue', word: ' Blue ' });
  assert.equal(g.clue, 'blue');
  assert.equal(g.phase, 'guess');
  g.onInput(giver, { type: 'guess', c: 13, r: 4 }); // the giver can't guess
  g.onInput(guesser, { type: 'guess', c: 20, r: 0 });
  g.onInput(guesser, { type: 'guess', c: 1.5, r: 0 });
  assert.equal(g.phase, 'guess');
  g.onInput(guesser, { type: 'guess', c: 14, r: 5 }); // one step off
  assert.equal(g.phase, 'reveal');
  assert.equal(g.scores[guesser], 2);
  assert.equal(g.scores[giver], 3); // "blue" sits right on it
  assert.deepEqual(g.hostView().result.target, [13, 4]);
  ctx.advance(TIMING.revealMs);
  assert.equal(g.giver, guesser); // swap
});

test('a word the hub doesn\'t know scores what the guess scored; no clue in time scores nothing', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  const giver = g.giver;
  g.target = [5, 5];
  g.onInput(giver, { type: 'clue', word: 'smurf' });
  g.onInput(1 - giver, { type: 'guess', c: 7, r: 5 });
  assert.deepEqual(g.result.points.slice().sort(), [1, 1]);
  ctx.advance(TIMING.revealMs);
  const giver2 = g.giver;
  ctx.advance(TIMING.clueMs);
  assert.equal(g.phase, 'guess');
  assert.equal(g.clue, null);
  ctx.advance(TIMING.guessMs);
  assert.deepEqual(g.result.points, [0, 0]);
  assert.equal(g.giver, giver2);
});

test('the match: clues each way, most points wins, rematch starts again', () => {
  const { ctx, g } = setup({ rounds: 2 });
  for (let i = 0; i < 4; i++) {
    g.onInput(g.giver, { type: 'clue', word: 'red' });
    g.onInput(1 - g.giver, { type: 'guess', c: 0, r: 4 });
    ctx.advance(TIMING.revealMs);
  }
  assert.equal(g.phase, 'over');
  assert.equal(g.round, 4);
  assert.equal(g.winner, g.scores[0] === g.scores[1] ? null : g.scores[0] > g.scores[1] ? 0 : 1);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'clue');
});

test('the computer: Hard clues with the nearest word and reads it spot on; Easy beats an idle player', () => {
  const { g } = setup();
  g.target = [13, 7]; // navy
  const clue = colourCluesBot(g.playerView(g.giver), 'hard', seeded(1));
  assert.equal(clue.word, 'navy');
  g.onInput(g.giver, clue);
  const guess = colourCluesBot(g.playerView(1 - g.giver), 'hard', seeded(1));
  assert.deepEqual([guess.c, guess.r], [13, 7]);
  assert.equal(colourCluesBot(g.playerView(g.giver), 'hard', seeded(1)), null);
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('colour-clues', cpu ? [null, 'easy'] : ['easy', null], { seed });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});

test('the TV and phones draw the same colours as the server', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const { cellColour } = await import('../server/games/colour-clues-words.js');
  const sandbox = { window: {} };
  runInNewContext(readFileSync(new URL('../public/games/colour-clues/grid.js', import.meta.url), 'utf8'), sandbox);
  const C = sandbox.window.ArkColours;
  assert.equal(C.COLS, COLS);
  assert.equal(C.ROWS, ROWS);
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) assert.equal(C.cellColour(c, r), cellColour(c, r));
});
