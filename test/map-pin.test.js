import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MapPin, TIMING } from '../server/games/map-pin.js';
import { PLACES, km } from '../server/games/map-pin-places.js';
import { mapPinBot } from '../server/games/map-pin-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { ...settings };
  const g = new MapPin(ctx, seeded(5));
  g.start();
  ctx.advance(TIMING.countdownMs);
  return { ctx, g };
}

test('the places are all different and on the map', () => {
  assert.equal(new Set(PLACES.map((p) => p.name)).size, PLACES.length);
  for (const p of PLACES) assert.ok(p.lat <= 84 && p.lat >= -58 && Math.abs(p.lon) <= 180, p.name);
  assert.equal(Math.round(km({ lat: 48.86, lon: 2.35 }, { lat: 51.51, lon: -0.13 })), 343);
});

test('a match picks places at least 500 km apart, of the chosen kind', () => {
  const { g } = setup({ rounds: 12, places: 'landmark' });
  assert.equal(g.places.length, 12);
  for (const p of g.places) assert.equal(p.kind, 'landmark');
  for (const p of g.places) for (const q of g.places) if (p !== q) assert.ok(km(p, q) > 500);
});

test('pins stay secret until both lock in, then the nearer pin scores', () => {
  const { ctx, g } = setup();
  assert.equal(g.phase, 'aim');
  const place = g.places[0];
  g.onInput(0, { type: 'pin', lat: place.lat + 1, lon: place.lon });
  g.onInput(1, { type: 'pin', lat: place.lat + 10, lon: place.lon });
  const host = JSON.stringify(g.hostView());
  assert.equal(g.hostView().pins, null);
  assert.ok(!host.includes(String(place.lat + 10)));
  assert.equal(g.playerView(1).mine.lat, Math.round((place.lat + 10) * 100) / 100);
  assert.equal(g.playerView(0).mine.lat, Math.round((place.lat + 1) * 100) / 100);
  assert.equal(g.playerView(0).answer, null);
  g.onInput(0, { type: 'lock' });
  assert.deepEqual(g.hostView().locked, [true, false]);
  g.onInput(0, { type: 'pin', lat: 0, lon: 0 }); // (locked: can't move it)
  assert.equal(g.pins[0].lat, Math.round((place.lat + 1) * 100) / 100);
  g.onInput(1, { type: 'lock' });
  assert.equal(g.phase, 'reveal');
  const v = g.hostView();
  assert.equal(v.by, 0);
  assert.deepEqual(v.scores, [1, 0]);
  assert.ok(v.dist[0] < v.dist[1]);
  ctx.advance(TIMING.revealMs);
  assert.equal(g.phase, 'aim');
  assert.equal(g.round, 2);
});

test('time up: an unlocked pin still counts, no pin is a miss', () => {
  const { ctx, g } = setup();
  g.onInput(1, { type: 'pin', lat: 0, lon: 0 });
  ctx.advance(TIMING.aimMs);
  assert.equal(g.phase, 'reveal');
  assert.equal(g.by, 1);
  assert.equal(g.dist[0], null);
});

test('nobody pins: nobody scores', () => {
  const { ctx, g } = setup();
  ctx.advance(TIMING.aimMs);
  assert.equal(g.by, null);
  assert.deepEqual(g.scores, [0, 0]);
});

test('bad input is ignored', () => {
  const { g } = setup();
  for (const bad of [null, {}, { type: 'pin' }, { type: 'pin', lat: '1', lon: 2 }, { type: 'pin', lat: 90, lon: 0 },
    { type: 'pin', lat: 0, lon: 200 }, { type: 'pin', lat: NaN, lon: 0 }, { type: 'lock' }, { type: 'rematch' }]) {
    g.onInput(0, bad);
  }
  g.onInput(2, { type: 'pin', lat: 0, lon: 0 });
  assert.deepEqual(g.pins, [null, null]);
  assert.deepEqual(g.locked, [false, false]);
});

test('the match ends after the rounds, and rematch starts again', () => {
  const { ctx, g } = setup({ rounds: 5 });
  for (let r = 0; r < 5; r++) {
    const p = g.places[r];
    g.onInput(1, { type: 'pin', lat: p.lat, lon: p.lon, lock: true });
    g.onInput(0, { type: 'pin', lat: 0, lon: 0, lock: true });
    ctx.advance(TIMING.revealMs);
  }
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 1);
  assert.equal(g.hostView().history.length, 5);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'countdown');
  assert.deepEqual(g.scores, [0, 0]);
});

test('the computer pins near the place and locks in', () => {
  const { g } = setup();
  const p = g.places[0];
  const m = mapPinBot(g.playerView(1), 'hard', seeded(2));
  assert.equal(m.type, 'pin');
  assert.equal(m.lock, true);
  assert.ok(km(m, p) < 2500);
  assert.equal(mapPinBot(g.playerView(1), 'none'), null);
  g.onInput(1, m);
  assert.equal(mapPinBot(g.playerView(1), 'hard', seeded(2)), null);
});
