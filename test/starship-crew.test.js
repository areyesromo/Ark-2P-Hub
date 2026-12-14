import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StarshipCrew, waveOf, SHIP, FIX_MS, SHIELD, DASH, TIMING, FIELD } from '../server/games/starship-crew.js';
import { fakeCtx } from './helpers.js';
import { play, seeded } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new StarshipCrew(ctx, seeded(2));
  g.start();
  return { ctx, g };
}

/** Into the first wave, with nothing about yet. */
function flying(settings) {
  const { ctx, g } = setup(settings);
  ctx.advance(TIMING.countdownMs + 50);
  assert.equal(g.phase, 'play');
  return { ctx, g };
}

test('the waves grow: more drones each time, gunships from the first, rocks from the third', () => {
  assert.deepEqual([1, 2, 3, 5].map((n) => waveOf(n).drone), [3, 4, 5, 7]);
  assert.equal(waveOf(1).gunship, 1);
  assert.equal(waveOf(2).rock, 0);
  assert.equal(waveOf(3).rock, 1);
  assert.ok(waveOf(5).everyMs < waveOf(1).everyMs);
});

test('the setup: who flies, and how many waves', () => {
  assert.equal(setup().g.pilotSlot, 0);
  assert.equal(setup({ pilot: 2 }).g.pilotSlot, 1);
  assert.equal(setup({ waves: 8 }).g.waves, 8);
  assert.equal(setup({ waves: 99 }).g.waves, 5);
  const { g } = setup({ pilot: 2 });
  assert.equal(g.playerView(1).role, 'pilot');
  assert.equal(g.playerView(0).role, 'gunner');
});

test('a countdown, then the first wave comes in from the edges', () => {
  const { ctx, g } = setup();
  assert.equal(g.phase, 'countdown');
  assert.equal(g.hostView().countdown, 3);
  ctx.advance(TIMING.countdownMs + 600);
  assert.equal(g.phase, 'play');
  assert.equal(g.foes.length, 1);
  const f = g.foes[0];
  assert.ok(f.x < 0 || f.y < 0 || f.x > FIELD.w || f.y > FIELD.h);
});

test('the pilot flies: the ship heads where the stick points, and stays on the field', () => {
  const { ctx, g } = flying();
  g.foes = [];
  g.queue = [];
  g.onInput(0, { type: 'move', x: 1, y: 0 });
  ctx.advance(300);
  assert.ok(g.ship.x > FIELD.w / 2 + 0.5);
  g.onInput(0, { type: 'move', x: 5, y: 0 }); // (longer than 1: cut down to full speed)
  assert.deepEqual(g.stick, { x: 1, y: 0 });
  g.queue = ['drone'];
  g.spawnAt = Infinity; // (keep the wave going: no foes)
  ctx.advance(4000);
  assert.ok(Math.abs(g.ship.x - (FIELD.w - SHIP.r)) < 1e-9);
  // The gunner's stick doesn't fly the ship.
  g.onInput(1, { type: 'move', x: -1, y: 0 });
  assert.deepEqual(g.stick, { x: 1, y: 0 });
  for (const bad of [{ x: 'a', y: 0 }, { x: NaN, y: 1 }, { x: 1 }]) g.onInput(0, { type: 'move', ...bad });
  assert.deepEqual(g.stick, { x: 1, y: 0 });
});

test('Dash: a quick burst, then a wait before the next; not with the engines broken', () => {
  const { ctx, g } = flying();
  g.queue = ['drone'];
  g.spawnAt = Infinity;
  g.onInput(0, { type: 'move', x: -1, y: 0 });
  const x = g.ship.x;
  g.onInput(0, { type: 'dash' });
  ctx.advance(DASH.ms);
  assert.ok(x - g.ship.x > 2);
  assert.equal(g.hostView().dash, false);
  const until = g.dashUntil;
  g.onInput(0, { type: 'dash' });
  assert.equal(g.dashUntil, until);
  ctx.advance(DASH.cooldownMs);
  g.broken.engine = true;
  assert.equal(g.hostView().dash, false);
  g.onInput(0, { type: 'dash' });
  assert.equal(g.dashUntil, until);
});

test('the gunner aims and fires; a shot that hits brings a foe down', () => {
  const { ctx, g } = flying();
  g.queue = ['drone'];
  g.spawnAt = Infinity;
  g.foes = [{ id: 99, kind: 'drone', x: g.ship.x + 3, y: g.ship.y, vx: 0, vy: 0, hp: 1, born: 0, fireAt: Infinity, hitAt: -Infinity }];
  g.onInput(1, { type: 'move', x: 1, y: 0, fire: true });
  ctx.advance(100);
  assert.equal(g.ship.turret, 0);
  ctx.advance(200);
  assert.equal(g.foes.length, 0);
  assert.equal(g.kills, 1);
  g.onInput(1, { type: 'trigger', on: false });
  assert.equal(g.firing, false);
  // The pilot can't fire.
  g.onInput(0, { type: 'trigger', on: true });
  assert.equal(g.firing, false);
});

test('a hit: the shield soaks the first, then the hull takes it and a system breaks', () => {
  const { ctx, g } = flying();
  const now = () => ctx.now();
  g.hit(now());
  assert.equal(g.ship.hull, SHIP.hull);
  assert.equal(g.hostView().shield, false);
  ctx.advance(500);
  g.hit(now());
  assert.equal(g.ship.hull, SHIP.hull - 1);
  assert.equal(Object.values(g.broken).filter(Boolean).length, 1);
  assert.equal(g.hostView().hit, true);
  // Two things at once count once.
  g.hit(now());
  assert.equal(g.ship.hull, SHIP.hull - 1);
});

test('fixing takes a moment, stops the gun meanwhile, and a fixed shield has to charge', () => {
  const { ctx, g } = flying();
  g.queue = ['drone'];
  g.spawnAt = Infinity;
  g.broken.shield = true;
  g.onInput(1, { type: 'fix', sys: 'engine' }); // not broken
  assert.equal(g.fixing, null);
  g.onInput(0, { type: 'fix', sys: 'shield' }); // the pilot can't
  assert.equal(g.fixing, null);
  g.onInput(1, { type: 'fix', sys: 'shield' });
  g.onInput(1, { type: 'trigger', on: true });
  ctx.advance(FIX_MS - 100);
  assert.equal(g.shots.length, 0);
  assert.equal(g.broken.shield, true);
  ctx.advance(200);
  assert.equal(g.broken.shield, false);
  assert.equal(g.hostView().shield, false);
  assert.ok(g.shots.length > 0);
  ctx.advance(SHIELD.chargeMs);
  assert.equal(g.hostView().shield, true);
  // Letting go of a fix.
  g.broken.gun = true;
  g.onInput(1, { type: 'fix', sys: 'gun' });
  g.onInput(1, { type: 'unfix' });
  assert.equal(g.fixing, null);
});

test('a wave cleared: a short break, a point of hull back, then the next', () => {
  const { ctx, g } = flying();
  g.ship.hull = 3;
  g.queue = [];
  g.foes = [];
  ctx.advance(50);
  assert.equal(g.phase, 'break');
  assert.equal(g.cleared, 1);
  assert.equal(g.wave, 2);
  assert.equal(g.ship.hull, 4);
  ctx.advance(TIMING.breakMs + 50);
  assert.equal(g.phase, 'play');
});

test('stars by how far you got; the hull gone ends it, and so does the last wave', () => {
  {
    const { ctx, g } = flying();
    g.cleared = 3;
    g.ship.hull = 1;
    g.broken.shield = true;
    g.hit(ctx.now());
    assert.equal(g.phase, 'over');
    assert.equal(g.reason, 'destroyed');
    assert.equal(g.hostView().stars, 2);
    assert.equal(g.hostView().winner, null);
    // Nothing moves any more, and only a rematch does anything.
    const n = ctx.updates;
    ctx.advance(1000);
    g.onInput(0, { type: 'dash' });
    assert.equal(ctx.updates, n);
    g.onInput(1, { type: 'rematch' });
    assert.equal(g.phase, 'countdown');
    assert.equal(g.wave, 1);
    assert.equal(g.ship.hull, SHIP.hull);
  }
  {
    const { ctx, g } = flying();
    g.wave = 5;
    g.queue = [];
    g.foes = [];
    ctx.advance(50);
    assert.equal(g.reason, 'won');
    assert.equal(g.hostView().stars, 3);
  }
  for (const [cleared, stars] of [[0, 0], [1, 0], [2, 1], [3, 2], [4, 2]]) {
    const { g } = flying();
    g.cleared = cleared;
    g.finish('destroyed');
    assert.equal(g.stars, stars, String(cleared));
  }
});

test('the phones get the ship\'s state, not the field; the TV gets it all', () => {
  const { g } = flying();
  const p = g.playerView(0);
  assert.equal(p.foes, undefined);
  assert.equal(p.hull, SHIP.hull);
  assert.ok(Array.isArray(g.hostView().foes));
  assert.ok(Array.isArray(g.botView(1).foes));
});

test('the computer crew: Hard clears the five waves; Easy doesn\'t get as far', () => {
  let hard = 0;
  let easy = 0;
  for (let seed = 1; seed <= 3; seed++) {
    hard += play('starship-crew', ['hard', 'hard'], { seed }).view.cleared;
    easy += play('starship-crew', ['easy', 'easy'], { seed }).view.cleared;
  }
  assert.ok(hard >= 14, 'hard cleared ' + hard);
  assert.ok(easy < hard, 'easy ' + easy + ' hard ' + hard);
});
