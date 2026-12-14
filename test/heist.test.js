import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Heist, plan, COST, POWER, LOOP_TICKS, MAX_ALARMS, SUNRISE, SIGHT, DIRS } from '../server/games/heist.js';
import { MAP_LIST } from '../server/games/heist-maps.js';
import { fakeCtx } from './helpers.js';
import { play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new Heist(ctx, () => 0.5);
  g.start();
  return { ctx, g };
}

/** An empty building: no guards, no cameras, so a test sees only what it sets up. */
function empty(g, { beats = [], cameras = [] } = {}) {
  g.map = { ...g.map, beats, cameras };
  g.guards = beats.map(() => ({ step: 0 }));
  g.loops = cameras.map(() => 0);
  g.camWait = cameras.map(() => 0);
}

const UP = 0;
const RIGHT = 1;
const DOWN = 2;
const LEFT = 3;

/** Every cell you can walk to from a cell, with every door open. */
function reach(m, from) {
  const seen = new Set([from.join()]);
  const queue = [from];
  while (queue.length) {
    const c = queue.shift();
    for (const [dx, dy] of DIRS) {
      const n = [c[0] + dx, c[1] + dy];
      if (m.cell(...n) === '#' || seen.has(n.join())) continue;
      seen.add(n.join());
      queue.push(n);
    }
  }
  return seen;
}

test('the buildings: a start, loot and a way out, all joined up; every guard beat is a walk round', () => {
  for (const key of MAP_LIST) {
    const m = plan(key);
    assert.ok(m.start && m.exit && m.loot, key);
    assert.ok(m.rows.every((r) => r.length === m.w), key);
    const r = reach(m, m.start);
    assert.ok(r.has(m.loot.join()) && r.has(m.exit.join()), key);
    for (const beat of m.beats) {
      beat.forEach((c, i) => {
        const n = beat[(i + 1) % beat.length];
        assert.equal(Math.abs(c[0] - n[0]) + Math.abs(c[1] - n[1]), 1, key);
        assert.ok(!'#E'.includes(m.cell(...c)), key);
      });
    }
    for (const c of m.cameras) assert.equal(m.cell(c.x, c.y), '.', key);
  }
});

test('who sneaks in: Player 1 by default, Player 2 if the setup says so', () => {
  assert.equal(setup().g.thiefSlot, 0);
  assert.equal(setup({ thief: 2 }).g.thiefSlot, 1);
  assert.equal(setup({ map: 'museum' }).g.map.name, 'The Museum');
  assert.equal(setup({ map: 'nowhere' }).g.map.name, 'The Bank');
});

test('the thief and the TV see only what is close by; the hacker sees every guard, its beat and the cameras', () => {
  const { g } = setup();
  const thief = g.playerView(0);
  const tv = g.hostView();
  const hacker = g.playerView(1);
  assert.equal(hacker.guards.length, g.map.beats.length);
  assert.equal(hacker.cameras.length, g.map.cameras.length);
  assert.ok(hacker.guards.every((x) => Array.isArray(x.beat) && x.next.length === 4));
  assert.ok(hacker.cameras.every((c) => Array.isArray(c.dirs)));
  for (const v of [thief, tv]) {
    assert.equal(v.all, false);
    assert.ok(v.guards.length < g.map.beats.length);
    assert.ok(v.guards.every((x) => x.beat === undefined && x.next === undefined));
    assert.ok(v.cameras.every((c) => c.dirs === undefined));
    assert.ok(v.guards.every((x) => g.inView([x.x, x.y])));
  }
  assert.equal(thief.you, 0);
  assert.equal(hacker.you, 1);
});

test('the thief walks a step a tick; walls and shut doors stop it; the hacker opens doors with power', () => {
  const { g, ctx } = setup();
  empty(g);
  assert.deepEqual(g.pos, [2, 2]);
  g.onInput(0, { type: 'move', dir: RIGHT });
  assert.deepEqual(g.pos, [3, 2]);
  assert.equal(g.tick, 1);
  assert.equal(g.power, POWER.start + 1);
  g.onInput(0, { type: 'move', dir: UP });
  g.onInput(0, { type: 'move', dir: UP }); // a wall
  assert.deepEqual(g.pos, [3, 1]);
  assert.equal(g.tick, 2);
  // To the door at (6, 3): shut, so the thief can't go through.
  g.pos = [5, 3];
  const updates = ctx.updates;
  g.onInput(0, { type: 'move', dir: RIGHT });
  assert.deepEqual(g.pos, [5, 3]);
  assert.equal(ctx.updates, updates);
  const power = g.power;
  g.onInput(1, { type: 'open', x: 6, y: 3 });
  assert.equal(g.power, power - COST.door);
  g.onInput(0, { type: 'move', dir: RIGHT });
  assert.deepEqual(g.pos, [6, 3]);
  // Power builds up to the most it holds.
  for (let i = 0; i < 20; i++) g.onInput(0, { type: 'wait' });
  assert.equal(g.power, POWER.max);
});

test('a vault door costs more, and there has to be enough power', () => {
  const { g } = setup();
  empty(g);
  const v = g.map.doors.findIndex((d) => d.vault);
  const { x, y } = g.map.doors[v];
  g.power = COST.vault - 1;
  g.onInput(1, { type: 'open', x, y });
  assert.equal(g.open[v], false);
  g.power = COST.vault;
  g.onInput(1, { type: 'open', x, y });
  assert.equal(g.open[v], true);
  assert.equal(g.power, 0);
  // Not a door, already open, out of the building: nothing happens.
  g.power = POWER.max;
  for (const bad of [{ x: 2, y: 2 }, { x, y }, { x: -1, y: 0 }, { x: 1.5, y: 2 }, { x: '6', y: 3 }]) g.onInput(1, { type: 'open', ...bad });
  assert.equal(g.power, POWER.max);
});

test('a guard sees straight ahead (up to a wall or a shut door) and right beside it', () => {
  // A guard pacing along the corridor (row 7) from (10, 7) to the right.
  const beat = [[10, 7], [11, 7], [12, 7], [13, 7], [12, 7], [11, 7]];
  {
    const { g } = setup();
    empty(g, { beats: [beat] });
    g.pos = [10 + SIGHT + 2, 7];
    g.onInput(0, { type: 'wait' }); // the guard steps to (11, 7): it sees up to (15), not (16)
    assert.equal(g.phase, 'play');
    g.onInput(0, { type: 'wait' });
    assert.equal(g.phase, 'over');
    assert.equal(g.reason, 'caught');
    assert.deepEqual(g.hostView().seenBy, { kind: 'guard', i: 0 });
    assert.equal(g.hostView().stars, 0);
    // At the end everyone sees the whole building.
    assert.equal(g.hostView().guards.length, 1);
    assert.equal(g.hostView().all, true);
  }
  {
    // A guard standing still (looking nowhere) still hears you right beside it.
    const { g } = setup();
    empty(g, { beats: [[[12, 7]]] });
    g.pos = [10, 7];
    g.onInput(0, { type: 'wait' });
    assert.equal(g.phase, 'play');
    g.onInput(0, { type: 'move', dir: RIGHT });
    assert.equal(g.reason, 'caught');
  }
});

test('a camera that sees the thief sounds the alarm; a looped one sees nothing; the third alarm locks down', () => {
  const cam = { x: 11, y: 7, dirs: [LEFT] };
  const { g } = setup();
  empty(g, { cameras: [cam] });
  g.pos = [8, 7];
  g.onInput(0, { type: 'wait' });
  assert.equal(g.alarms, 1);
  assert.equal(g.phase, 'play');
  assert.deepEqual(g.hostView().flash, { i: 0, tick: 1 });
  // It waits a little before it can ring again; a loop stops it altogether.
  g.power = POWER.max;
  g.onInput(1, { type: 'loop', cam: 0 });
  assert.equal(g.power, POWER.max - COST.loop);
  assert.equal(g.loops[0], LOOP_TICKS);
  for (let i = 0; i < LOOP_TICKS - 1; i++) g.onInput(0, { type: 'wait' });
  assert.equal(g.alarms, 1);
  g.onInput(1, { type: 'loop', cam: 0 }); // still looped: no second loop
  assert.equal(g.power, POWER.max);
  for (let i = 0; i < 20 && g.phase === 'play'; i++) g.onInput(0, { type: 'wait' });
  assert.equal(g.alarms, MAX_ALARMS);
  assert.equal(g.reason, 'lockdown');
});

test('a shut door hides you from a camera; walls too', () => {
  const { g } = setup();
  empty(g, { cameras: [{ x: 9, y: 4, dirs: [LEFT] }] });
  g.pos = [5, 4]; // in the first room, behind the wall
  for (let i = 0; i < 5; i++) g.onInput(0, { type: 'wait' });
  assert.equal(g.alarms, 0);
});

test('take the loot and get out: 3 stars with no alarm, 2 with one', () => {
  for (const alarms of [0, 1]) {
    const { g } = setup();
    empty(g);
    g.alarms = alarms;
    g.onInput(0, { type: 'move', dir: DOWN }); // nothing to take yet: the way out needs the loot
    g.pos = [g.map.loot[0] - 1, g.map.loot[1]];
    g.onInput(0, { type: 'move', dir: RIGHT });
    assert.equal(g.loot, true);
    g.pos = [g.map.exit[0] + 1, g.map.exit[1]];
    g.onInput(0, { type: 'move', dir: LEFT });
    assert.equal(g.reason, 'escaped');
    assert.equal(g.hostView().stars, alarms ? 2 : 3);
    assert.equal(g.hostView().winner, null);
  }
  // Without the loot the way out is just a doorway.
  const { g } = setup();
  empty(g);
  g.pos = [g.map.exit[0] + 1, g.map.exit[1]];
  g.onInput(0, { type: 'move', dir: LEFT });
  assert.equal(g.phase, 'play');
});

test('at sunrise the job is off', () => {
  const { g } = setup();
  empty(g);
  for (let i = 0; i < SUNRISE; i++) g.onInput(0, { type: 'wait' });
  assert.equal(g.reason, 'sunrise');
  g.onInput(0, { type: 'wait' });
  assert.equal(g.tick, SUNRISE);
});

test('markers: the hacker drops up to three, a go marker clears when the thief gets there', () => {
  const { g } = setup();
  empty(g);
  g.onInput(1, { type: 'ping', x: 3, y: 2, kind: 'go' });
  g.onInput(1, { type: 'ping', x: 4, y: 2, kind: 'wait' });
  g.onInput(1, { type: 'ping', x: 5, y: 2, kind: 'danger' });
  g.onInput(1, { type: 'ping', x: 5, y: 3, kind: 'danger' });
  assert.equal(g.playerView(0).pings.length, 3);
  g.onInput(1, { type: 'ping', x: 0, y: 0, kind: 'go' }); // a wall
  g.onInput(1, { type: 'ping', x: 3, y: 3, kind: 'boom' });
  assert.equal(g.pings.length, 3);
  g.onInput(1, { type: 'ping', x: 3, y: 2, kind: 'go' });
  g.onInput(0, { type: 'move', dir: RIGHT });
  assert.ok(!g.pings.some((p) => p.x === 3 && p.y === 2));
  g.onInput(1, { type: 'unping' });
  assert.equal(g.pings.length, 0);
});

test('each does only their own job; bad input is ignored', () => {
  const { g, ctx } = setup();
  empty(g);
  const before = ctx.updates;
  g.onInput(1, { type: 'move', dir: RIGHT });
  g.onInput(1, { type: 'wait' });
  g.onInput(0, { type: 'open', x: 6, y: 3 });
  g.onInput(0, { type: 'loop', cam: 0 });
  g.onInput(0, { type: 'ping', x: 3, y: 2, kind: 'go' });
  for (const dir of [-1, 4, 1.5, '1', null]) g.onInput(0, { type: 'move', dir });
  g.onInput(0, null);
  g.onInput(2, { type: 'wait' });
  g.onInput(1, { type: 'loop', cam: 9 });
  assert.equal(ctx.updates, before);
  assert.equal(g.tick, 0);
  assert.deepEqual(g.pos, [2, 2]);
});

test('rematch only at the end, and it starts a fresh job', () => {
  const { g } = setup();
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'play');
  g.finish('sunrise');
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.phase, 'play');
  assert.equal(g.tick, 0);
  assert.equal(g.reason, null);
});

test('the computer pair pulls off the job on Hard, on both buildings, either way round', () => {
  for (const map of MAP_LIST) {
    for (const thief of [1, 2]) {
      const { view } = play('heist', ['hard', 'hard'], { seed: 3, settings: { map, thief } });
      assert.equal(view.reason, 'escaped', map + ' ' + thief);
    }
  }
});
