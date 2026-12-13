import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TrainRoutes, TRAINS, POINTS, TIMING, payment, linked, longestLine } from '../server/games/train-routes.js';
import { ROUTES, TICKETS, CITIES, shortest } from '../server/games/train-routes-map.js';
import { trainRoutesBot, plan } from '../server/games/train-routes-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

const routeOf = (a, b) => ROUTES.findIndex(([p, q]) => (p === a && q === b) || (p === b && q === a));

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new TrainRoutes(ctx, seeded(3));
  g.start();
  return { ctx, g };
}
/** Both keep their first two tickets: on to play. */
function begin(g) {
  for (const s of [0, 1]) g.onInput(s, { type: 'keep', keep: [true, true, false] });
}

test('the map: every route joins two real towns, every town has a route, tickets are worth the shortest line', () => {
  for (const [a, b, len, c] of ROUTES) {
    assert.ok(CITIES[a] && CITIES[b]);
    assert.ok(len >= 1 && len <= 6);
    assert.ok(c);
  }
  for (const k of Object.keys(CITIES)) assert.ok(ROUTES.some(([a, b]) => a === k || b === k), k);
  for (const t of TICKETS) assert.equal(t.pts, shortest(t.a, t.b));
  assert.deepEqual(POINTS, [0, 1, 2, 4, 7, 10, 15]);
});

test('the start: 4 cards each, 5 face up, 30 trains; both choose tickets (keep 2 of 3), hidden from the other', () => {
  const { g } = setup();
  assert.equal(g.phase, 'tickets');
  assert.equal(g.handSize(0), 4);
  assert.equal(g.market.length, 5);
  assert.deepEqual(g.trains, [TRAINS, TRAINS]);
  const v1 = g.playerView(1);
  assert.equal(v1.offer.length, 3);
  assert.ok(!('hand' in g.hostView()) && !('tickets' in g.hostView()));
  assert.ok(!('offer' in g.hostView()) && g.playerView(0).offer.every((t) => !g.offer[1].includes(t.id)));
  assert.equal(g.playerView(0).hand.wild ?? 0, g.hands[0].wild ?? 0);
  g.onInput(0, { type: 'keep', keep: [true, false, false] }); // too few
  assert.ok(g.offer[0]);
  g.onInput(0, { type: 'keep', keep: [true, true, true] });
  assert.equal(g.held[0].length, 3);
  assert.equal(g.phase, 'tickets', 'still waiting for the other');
  assert.equal(g.hostView().choosing[1], true);
  g.onInput(1, { type: 'keep', keep: [false, true, true] });
  assert.equal(g.phase, 'play');
  assert.equal(g.playerView(1).tickets.length, 2);
  assert.equal(g.playerView(0).ticketCounts[1], 2);
});

test('drawing: two cards a turn; a face-up wild is the whole draw and can\'t be the second card', () => {
  const { g } = setup();
  begin(g);
  const t = g.turn;
  g.market = ['red', 'wild', 'blue', 'green', 'wild'];
  g.onInput(t, { type: 'draw', i: 0 });
  assert.equal(g.drawn, 1);
  g.onInput(t, { type: 'draw', i: 0 }); // the wild, now first: not as a second card
  assert.equal(g.drawn, 1);
  g.onInput(t, { type: 'claim', route: 0, colour: 'red' }); // no claiming mid-draw
  assert.equal(g.owner[0], null);
  g.onInput(t, { type: 'draw', i: -1 });
  assert.equal(g.turn, 1 - t);
  g.market = ['wild', 'red', 'blue', 'green', 'white'];
  const before = g.hands[1 - t].wild || 0;
  g.onInput(1 - t, { type: 'draw', i: 0 });
  assert.equal(g.hands[1 - t].wild, before + 1);
  assert.equal(g.turn, t, 'a face-up wild ends the turn');
});

test('claiming: pay the colour (wilds fill in, grey takes any one colour), score by length, trains go down', () => {
  assert.deepEqual(payment({ red: 1, wild: 1 }, routeOf('westmarch', 'ashford')), { colour: 'red', n: 1, wilds: 1 });
  assert.equal(payment({ red: 1 }, routeOf('westmarch', 'ashford')), null);
  assert.deepEqual(payment({ blue: 2 }, routeOf('westmarch', 'glenrock'), 'blue'), { colour: 'blue', n: 2, wilds: 0 });
  assert.equal(payment({ blue: 2 }, routeOf('westmarch', 'glenrock'), 'grey'), null);
  const { g } = setup();
  begin(g);
  const t = g.turn;
  const r = routeOf('queensport', 'juniper'); // 6 black
  g.hands[t] = { black: 5, wild: 1 };
  g.onInput(t, { type: 'claim', route: r });
  assert.equal(g.owner[r], t);
  assert.equal(g.points[t], 15);
  assert.equal(g.trains[t], TRAINS - 6);
  assert.deepEqual(g.hands[t], { black: 0, wild: 0 });
  g.hands[1 - t] = { black: 6 };
  g.onInput(1 - t, { type: 'claim', route: r }); // taken
  assert.equal(g.owner[r], t);
  assert.equal(g.turn, 1 - t);
});

test('linked towns, the longest line, and the end: tickets plus or minus, 10 for the longest line', () => {
  const rs = [routeOf('westmarch', 'ashford'), routeOf('ashford', 'northgate'), routeOf('northgate', 'pinecrest')];
  assert.ok(linked(rs, 'westmarch', 'pinecrest'));
  assert.ok(!linked(rs, 'westmarch', 'juniper'));
  assert.equal(longestLine(rs), 8);
  const { g } = setup();
  begin(g);
  g.owner = ROUTES.map(() => null);
  for (const r of rs) g.owner[r] = 0;
  g.points = [10, 0];
  g.held = [[TICKETS.findIndex((t) => t.a === 'westmarch' && t.b === 'pinecrest')], [0]];
  g.endGame();
  const res = g.hostView().result;
  assert.equal(res.ticketPts[0], 8);
  assert.equal(res.ticketPts[1], -TICKETS[0].pts);
  assert.deepEqual(res.bonus, [10, 0]);
  assert.equal(res.total[0], 28);
  assert.equal(g.winner, 0);
});

test('two trains or fewer: one more turn each, then it ends; tickets mid-game keep at least one', () => {
  const { g } = setup();
  begin(g);
  const t = g.turn;
  g.onInput(t, { type: 'tickets' });
  assert.equal(g.phase, 'keep');
  g.onInput(t, { type: 'keep', keep: [false, false, false] });
  assert.equal(g.phase, 'keep');
  g.onInput(t, { type: 'keep', keep: [false, true, false] });
  assert.equal(g.held[t].length, 3);
  assert.equal(g.turn, 1 - t);
  g.trains[1 - t] = 2;
  g.onInput(1 - t, { type: 'draw', i: -1 });
  g.onInput(1 - t, { type: 'draw', i: -1 });
  assert.equal(g.lastTurns, 2);
  g.onInput(t, { type: 'draw', i: -1 });
  g.onInput(t, { type: 'draw', i: -1 });
  assert.notEqual(g.phase, 'over');
  g.onInput(1 - t, { type: 'draw', i: -1 });
  g.onInput(1 - t, { type: 'draw', i: -1 });
  assert.equal(g.phase, 'over');
  assert.ok(g.playerView(0).result.tickets[1].length >= 2, 'tickets shown at the end');
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'tickets');
});

test('out of time: tickets are kept for you, and a turn draws from the deck', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  ctx.advance(TIMING.turnMs);
  assert.equal(g.phase, 'play');
  assert.deepEqual(g.held.map((h) => h.length), [2, 2]);
  const t = g.turn;
  const n = g.handSize(t);
  ctx.advance(TIMING.turnMs);
  assert.equal(g.handSize(t), n + 2);
  assert.equal(g.turn, 1 - t);
  for (const bad of [null, { type: 'draw', i: 9 }, { type: 'draw', i: 'x' }, { type: 'claim', route: 99 }, { type: 'claim', route: 0, colour: 5 }, { type: 'keep', keep: [true] }]) g.onInput(1 - t, bad);
  assert.equal(g.turn, 1 - t);
});

test('the computer plans a line, claims what it can pay for, and Easy beats an idle player', () => {
  const { g } = setup();
  begin(g);
  const v = g.playerView(g.turn);
  const p = plan(v, 'westmarch', 'northgate');
  assert.ok(p.length >= 2);
  g.held[g.turn] = [TICKETS.findIndex((t) => t.a === 'westmarch' && t.b === 'kingsbridge')];
  const r = routeOf('westmarch', 'ashford');
  g.hands[g.turn] = { red: 2 };
  const v2 = g.playerView(g.turn);
  const line = plan(v2, 'westmarch', 'kingsbridge');
  const m = trainRoutesBot(v2, 'hard', () => 0.5);
  if (line.includes(r)) assert.deepEqual([m.type, m.route], ['claim', r]);
  else assert.equal(m.type, 'draw');
  for (let seed = 5; seed <= 6; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('train-routes', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
