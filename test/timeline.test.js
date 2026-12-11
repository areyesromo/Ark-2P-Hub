import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timeline, TIMING } from '../server/games/timeline.js';
import { EVENTS } from '../server/games/timeline-events.js';
import { timelineBot } from '../server/games/timeline-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new Timeline(ctx, seeded(3));
  g.start();
  return { ctx, g };
}
const year = (id) => EVENTS[id].year;
const rightGap = (g) => g.row.filter((id) => year(id) < year(g.card)).length;
const wrongGap = (g) => [...Array(g.row.length + 1).keys()].find((at) => !g.fits(g.card, at));

test('the cards: all different, with sensible years', () => {
  assert.ok(EVENTS.length >= 120);
  assert.equal(new Set(EVENTS.map((e) => e.text)).size, EVENTS.length);
  for (const e of EVENTS) assert.ok(Number.isInteger(e.year) && e.year > 0 && e.year <= 2025, e.text);
});

test('the card to place never shows its year; the row does', () => {
  const { g } = setup();
  const v = g.playerView(0);
  assert.equal(v.row.length, 1);
  assert.equal(typeof v.row[0].year, 'number');
  assert.equal(v.card.year, undefined);
  assert.deepEqual(Object.keys(g.hostView().card), ['id', 'text']);
});

test('right: it stays and the turn passes; only the player whose turn it is can place', () => {
  const { ctx, g } = setup();
  assert.equal(g.turn, 0);
  g.onInput(1, { type: 'place', at: 0 });
  assert.equal(g.phase, 'place');
  g.onInput(0, { type: 'place', at: 9 });
  g.onInput(0, { type: 'place', at: 1.5 });
  assert.equal(g.phase, 'place');
  g.onInput(0, { type: 'place', at: rightGap(g) });
  assert.equal(g.phase, 'show');
  assert.equal(g.row.length, 2);
  assert.equal(g.last.ok, true);
  ctx.advance(TIMING.showMs);
  assert.equal(g.turn, 1);
  assert.equal(g.phase, 'place');
  const years = g.row.map(year);
  assert.deepEqual(years, years.slice().sort((a, b) => a - b));
});

test('wrong: it goes where it belongs and the round is the other\'s; first to the wins needed', () => {
  const { ctx, g } = setup({ wins: 2 });
  // Make sure there is a wrong gap: a row of two cards far apart.
  for (let r = 0; r < 2; r++) {
    while (wrongGap(g) === undefined) {
      g.onInput(g.turn, { type: 'place', at: rightGap(g) });
      ctx.advance(TIMING.showMs);
    }
    const by = g.turn;
    g.onInput(by, { type: 'place', at: wrongGap(g) });
    assert.equal(g.last.ok, false);
    assert.equal(g.roundWinner, 1 - by);
    const years = g.row.map(year);
    assert.deepEqual(years, years.slice().sort((a, b) => a - b));
    if (g.phase === 'roundOver') ctx.advance(TIMING.roundMs);
  }
  assert.ok(g.phase === 'over' || g.phase === 'place');
  while (g.phase !== 'over') {
    while (wrongGap(g) === undefined) { g.onInput(g.turn, { type: 'place', at: rightGap(g) }); ctx.advance(TIMING.showMs); }
    g.onInput(g.turn, { type: 'place', at: wrongGap(g) });
    if (g.phase === 'roundOver') ctx.advance(TIMING.roundMs);
  }
  assert.equal(g.wins[g.winner], 2);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.round, 1);
});

test('with the clock on, running out of time counts as wrong', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  ctx.advance(TIMING.turnMs);
  assert.equal(g.last.timeUp, true);
  assert.equal(g.roundWinner, 1);
});

test('the computer places by its guess at the year, and Easy beats an idle player', () => {
  const { g } = setup();
  const m = timelineBot(g.playerView(0), 'hard', () => 0.5);
  assert.equal(m.at, rightGap(g));
  assert.equal(timelineBot(g.playerView(1), 'hard'), null);
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('timeline', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 3600 * 1000 });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
