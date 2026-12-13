import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WormArtillery, HP, WALK, TIMING, RISE_AFTER, RISE } from '../server/games/worm-artillery.js';
import { W, H, WATER, runs, fromRuns, solid, flight } from '../server/games/worm-artillery-world.js';
import { wormArtilleryBot } from '../server/games/worm-artillery-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new WormArtillery(ctx, seeded(5));
  g.start();
  return { ctx, g };
}

/** Flat ground from row `top` down, one worm a side at the x given, team 0 to play. */
function flat(g, xs = [60, 140], top = 60) {
  g.grid = new Array(W * H).fill(0);
  for (let y = top; y < H; y++) for (let x = 5; x < W - 5; x++) g.grid[y * W + x] = 1;
  g.ground++;
  g.worms = xs.map((x, i) => ({ team: i % 2, name: 'W' + i, x, y: top - 1, hp: HP, alive: true, face: 1 }));
  g.next = [0, 1];
  g.side = 1;
  g.nextTurn();
  assert.equal(g.side, 0);
}

const fire = (g, ctx, w, angle, power = 60) => {
  g.onInput(g.side, { type: 'weapon', w });
  g.onInput(g.side, { type: 'aim', angle, power });
  g.onInput(g.side, { type: 'fire' });
  assert.equal(g.phase, 'flying');
  ctx.advance(g.shot.ms);
};

test('the island: worms of both teams on dry land, full health, and one of them to play', () => {
  const { g } = setup();
  const v = g.hostView();
  assert.equal(v.worms.length, 6);
  assert.deepEqual([0, 1].map((t) => v.worms.filter((w) => w.team === t).length), [3, 3]);
  for (const w of v.worms) {
    assert.equal(w.hp, HP);
    assert.ok(w.y < WATER && solid(g.grid, w.x, w.y + 1) && !solid(g.grid, w.x, w.y), 'stands on the ground');
  }
  assert.equal(v.phase, 'aim');
  assert.equal(v.worms[v.current].team, v.turn);
  assert.ok(v.wind >= -1 && v.wind <= 1);
  // The ground the screens get is the same ground.
  assert.deepEqual(fromRuns(v.terrain), g.grid);
  assert.deepEqual(runs(fromRuns(v.terrain)), v.terrain);
  const two = setup({ worms: 2 }).g;
  assert.equal(two.worms.length, 4);
});

test('walking: a step at a time, up small steps, only on your turn, and only so far', () => {
  const { g } = setup();
  flat(g);
  const me = g.worms[g.current];
  g.onInput(1, { type: 'walk', dir: 1 });
  assert.equal(me.x, 60, 'not your turn');
  g.onInput(0, { type: 'walk', dir: 2 });
  assert.equal(me.x, 60, 'a bad direction');
  g.onInput(0, { type: 'walk', dir: 1 });
  assert.equal(me.x, 61);
  // A step up of 2 cells is climbed; a wall of 6 is not.
  for (let y = 57; y < 60; y++) g.grid[y * W + 62] = 1;
  g.grid[57 * W + 62] = 0;
  g.onInput(0, { type: 'walk', dir: 1 });
  assert.deepEqual([me.x, me.y], [62, 57]);
  for (let y = 53; y < 57; y++) g.grid[y * W + 63] = 1;
  g.onInput(0, { type: 'walk', dir: 1 });
  assert.equal(me.x, 62, 'a wall');
  // A hop gets over it.
  g.onInput(0, { type: 'jump', dir: 1 });
  assert.equal(me.x, 68);
  assert.equal(me.y, 59);
  for (let k = 0; k < WALK; k++) g.onInput(0, { type: 'walk', dir: 1 });
  assert.equal(g.steps, 0);
  assert.equal(me.x, 68 + WALK - 2 - 8, 'stops when the steps run out');
});

test('aiming takes whole angles 0 to 180 and powers 10 to 100; anything else is ignored', () => {
  const { g } = setup();
  flat(g);
  g.onInput(0, { type: 'aim', angle: 30, power: 80 });
  assert.deepEqual([g.angle, g.power], [30, 80]);
  for (const bad of [{ angle: -1 }, { angle: 181 }, { angle: 4.5 }, { power: 9 }, { power: 101 }, { power: '50' }]) {
    g.onInput(0, { type: 'aim', ...bad });
    assert.deepEqual([g.angle, g.power], [30, 80]);
  }
  g.onInput(0, { type: 'weapon', w: 'laser' });
  assert.equal(g.weapon, 'bazooka');
  // Walking the other way turns the aim round; a fire can carry its aim, and a bad one doesn't fire.
  g.onInput(0, { type: 'walk', dir: -1 });
  assert.equal(g.angle, 150);
  g.onInput(0, { type: 'fire', angle: 200 });
  assert.equal(g.phase, 'aim');
  g.onInput(0, { type: 'fire', angle: 100, power: 40 });
  assert.equal(g.phase, 'flying');
  assert.deepEqual([g.angle, g.power], [100, 40]);
});

test('a bazooka shell flies, digs a hole, hurts the worm it hits and passes the turn', () => {
  const { ctx, g } = setup();
  flat(g, [60, 90]);
  g.wind = 0;
  // Find a shot that hits the other worm, with the game's own physics.
  let aim = null;
  for (let a = 20; a < 80 && !aim; a++) {
    for (let p = 20; p <= 100 && !aim; p += 2) {
      const r = flight(g.grid, g.worms, 0, 60, g.worms[0].y - 2, a, p, 'bazooka', 0);
      if (r.worm === 1) aim = [a, p];
    }
  }
  assert.ok(aim);
  const ground = g.ground;
  fire(g, ctx, 'bazooka', ...aim);
  assert.equal(g.phase, 'after');
  assert.ok(g.worms[1].hp < HP && g.worms[1].hp > 0);
  assert.equal(g.worms[0].hp, HP);
  assert.equal(g.ground, ground + 1);
  assert.equal(g.hits[0].worm, 1);
  ctx.advance(TIMING.afterMs);
  assert.equal(g.phase, 'aim');
  assert.equal(g.side, 1);
});

test('the shotgun hits the first worm along the aim; the dynamite is one stick a team', () => {
  const { ctx, g } = setup();
  flat(g, [60, 80]);
  fire(g, ctx, 'shotgun', 0);
  assert.equal(g.worms[1].hp, HP - 25);
  ctx.advance(TIMING.afterMs);
  // Team 1 has its stick; once used it's gone.
  g.onInput(1, { type: 'weapon', w: 'dynamite' });
  assert.equal(g.weapon, 'dynamite');
  fire(g, ctx, 'dynamite', 30, 60);
  assert.equal(g.uses[1].dynamite, 0);
  assert.equal(g.uses[0].dynamite, 1);
  ctx.advance(TIMING.afterMs);
  g.onInput(0, { type: 'skip' });
  assert.equal(g.side, 1);
  g.onInput(1, { type: 'weapon', w: 'dynamite' });
  assert.equal(g.weapon, 'bazooka');
});

test('the sea: walking in drowns you, and it rises after enough turns', () => {
  const { ctx, g } = setup();
  flat(g, [60, 140, 7], 60);
  // A third worm (team 0) at the island's edge walks off into the sea.
  g.current = 2;
  g.onInput(0, { type: 'walk', dir: -1 });
  g.onInput(0, { type: 'walk', dir: -1 });
  g.onInput(0, { type: 'walk', dir: -1 });
  assert.equal(g.worms[2].alive, false);
  assert.equal(g.phase, 'after');
  ctx.advance(TIMING.afterMs);
  assert.equal(g.side, 1);
  g.turnNo = RISE_AFTER;
  g.water = 59 + RISE;
  g.onInput(1, { type: 'skip' });
  assert.equal(g.water, 59);
  assert.equal(g.phase, 'over', 'everyone stood below the new sea');
});

test('knocking out the last worm of a team wins; rematch starts afresh with the other team first', () => {
  const { ctx, g } = setup();
  flat(g, [60, 80]);
  g.worms[1].hp = 10;
  fire(g, ctx, 'shotgun', 0);
  assert.equal(g.phase, 'after', 'the blast shows first');
  ctx.advance(TIMING.afterMs);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 0);
  const firstWas = g.firstNext;
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'aim');
  assert.equal(g.side, firstWas);
  assert.ok(g.worms.every((w) => w.hp === HP));
});

test('with the timer on, a turn passes after 45 seconds; with it off it waits', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  const side = g.side;
  ctx.advance(TIMING.turnMs - 10);
  assert.equal(g.side, side);
  assert.ok(g.hostView().timeLeftMs > 0);
  ctx.advance(20);
  assert.equal(g.side, 1 - side);
  const off = setup();
  off.ctx.advance(TIMING.turnMs * 3);
  assert.equal(off.g.turnNo, 1);
});

test('the computer: only acts on its own turn, and even the easy one beats a player who does nothing', () => {
  const { g } = setup();
  const v = g.playerView(1 - g.side);
  assert.equal(wormArtilleryBot(v, 'hard', seeded(1), 0, {}), null);
  const mine = g.playerView(g.side);
  const move = wormArtilleryBot(mine, 'normal', seeded(1), 0, {});
  assert.ok(['walk', 'weapon', 'aim', 'fire'].includes(move.type));
  for (const seed of [1, 2, 3]) {
    const { view } = play('worm-artillery', ['easy', null], { seed, limitMs: 3 * 3600 * 1000 });
    assert.equal(view.phase, 'over');
    assert.equal(view.winner, 0);
  }
});
