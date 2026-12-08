import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoadRace, TIMING, HAND, canPlay } from '../server/games/road-race.js';
import { roadRaceBot } from '../server/games/road-race-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new RoadRace(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

const car = (o = {}) => ({ km: 0, hazard: null, needGo: false, limit: false, safeties: [], counters: 0, twoHundreds: 0, ...o });

test('the deal: six each, and the one on turn draws a seventh; hands secret', () => {
  const { g } = setup();
  assert.equal(g.hands[g.turn].length, HAND + 1);
  assert.equal(g.hands[1 - g.turn].length, HAND);
  assert.equal(g.deck.length, 106 - 13);
  assert.equal(g.hostView().hand, null);
});

test('what can be played: a Green Light to start, limits, hazards only on a rolling car, safeties guard', () => {
  assert.equal(canPlay('d100', car({ needGo: true }), car()), false, 'not yet rolling');
  assert.equal(canPlay('go', car({ needGo: true }), car()), true);
  assert.equal(canPlay('d75', car({ limit: true }), car()), false);
  assert.equal(canPlay('d50', car({ limit: true }), car()), true);
  assert.equal(canPlay('d100', car({ km: 950 }), car()), false, 'no going past 1000');
  assert.equal(canPlay('d200', car({ twoHundreds: 2 }), car()), false);
  assert.equal(canPlay('flat', car(), car()), true);
  assert.equal(canPlay('flat', car(), car({ hazard: 'gas' })), false, 'already stopped');
  assert.equal(canPlay('flat', car(), car({ safeties: ['tough'] })), false);
  assert.equal(canPlay('stop', car(), car({ needGo: true, safeties: ['sirens'] })), false);
  assert.equal(canPlay('crash', car(), car({ needGo: true, safeties: ['sirens'] })), true, 'the Emergency Vehicle needs no Green Light');
  assert.equal(canPlay('repair', car({ hazard: 'crash' }), car()), true);
  assert.equal(canPlay('fuel', car({ hazard: 'crash' }), car()), false);
});

test('a turn: play a card (a hazard goes on them), the turn passes; a fix needs a Green Light after', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.cars[s].needGo = false;
  g.cars[o].needGo = false;
  g.hands[s] = ['flat', 'd100', 'go', 'd25', 'd50', 'd75', 'stop'];
  g.hands[o] = ['spare', 'd100', 'go', 'd25', 'd50', 'd75'];
  g.onInput(s, { type: 'play', i: 0 });
  assert.equal(g.cars[o].hazard, 'flat');
  ctx.advance(TIMING.playedMs);
  assert.equal(g.turn, o);
  g.onInput(o, { type: 'play', i: 1 }); // the 100: not while flat
  assert.equal(g.cars[o].km, 0);
  g.onInput(o, { type: 'play', i: 0 });
  assert.deepEqual([g.cars[o].hazard, g.cars[o].needGo], [null, true]);
});

test('a safety is an extra turn; holding it when its hazard comes is a counter (300)', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.cars[o].needGo = false;
  g.hands[s] = ['crash', 'ace', 'd25', 'd25', 'd25', 'd25', 'd25'];
  g.hands[o] = ['ace', 'd100', 'd25', 'd50', 'd75', 'd75'];
  g.hands[o][0] = 'ace';
  g.hands[s][1] = 'tank';
  g.onInput(s, { type: 'play', i: 0 }); // a Crash on them: they hold the Ace Driver
  assert.equal(g.lastMove.countered, 'ace');
  assert.equal(g.cars[o].hazard, null);
  assert.deepEqual(g.cars[o].safeties, ['ace']);
  assert.equal(g.cars[o].counters, 1);
  ctx.advance(TIMING.playedMs);
  assert.equal(g.turn, o);
  ctx.advance(TIMING.turnMs); // (out of time: a card thrown away)
  ctx.advance(TIMING.playedMs);
  g.onInput(s, { type: 'play', i: 0 }); // the Big Tank: an extra turn
  ctx.advance(TIMING.playedMs);
  assert.equal(g.turn, s);
});

test('1000 km ends the hand, with the bonuses; first to the target wins', () => {
  const { g } = setup({ target: 5000 });
  const s = g.turn;
  g.cars[s] = car({ km: 900, safeties: ['sirens'], counters: 1 });
  g.hands[s] = ['d100', 'd25', 'd25', 'd25', 'd25', 'd25', 'd25'];
  g.onInput(s, { type: 'play', i: 0 });
  assert.equal(g.phase, 'handEnd');
  const r = g.result.rows[s];
  assert.deepEqual([r.km, r.safeties, r.counters, r.trip, r.safe, r.shutout], [1000, 100, 300, 400, 300, 500]);
  assert.equal(r.total, 2600);
  assert.equal(g.totals[s], 2600);
  const h = setup({ target: 2500 });
  const t = h.g.turn;
  h.g.cars[t] = car({ km: 900, safeties: ['sirens', 'tank', 'tough', 'ace'] }); // 1000 + 700 + 1200 in bonuses
  h.g.hands[t] = ['d100'];
  h.g.onInput(t, { type: 'play', i: 0 });
  assert.equal(h.g.phase, 'over', 'past the target');
  assert.equal(h.g.winner, t);
});

test('the deck runs out: the hand plays on until both hands are empty', () => {
  const { ctx, g } = setup();
  g.deck = [];
  for (let k = 0; k < 40 && g.phase !== 'handEnd' && g.phase !== 'over'; k++) ctx.advance(TIMING.turnMs + TIMING.playedMs);
  assert.ok(g.phase === 'handEnd' || g.phase === 'over');
  assert.deepEqual(g.hands.map((h) => h.length), [0, 0]);
});

test('the computer fixes first and drives as far as it can, and Easy beats a player who leaves it to the clock', () => {
  const base = { phase: 'play', you: 0, turn: 0, round: 1, n: 4, deck: 50, discardTop: null };
  const cars = [car({ hazard: 'gas' }), car()];
  assert.equal(roadRaceBot({ ...base, cars, hand: ['d100', 'fuel', 'd200'] }, 'normal', seeded(1)).i, 1);
  const go = roadRaceBot({ ...base, cars: [car(), car({ hazard: 'stop' })], hand: ['d25', 'd100', 'stop'] }, 'normal', seeded(1));
  assert.equal(go.i, 1);
  const hit = roadRaceBot({ ...base, cars: [car(), car()], hand: ['d25', 'd100', 'crash'] }, 'hard', seeded(1));
  assert.equal(hit.i, 2, 'Hard hits first');
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('road-race', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});
