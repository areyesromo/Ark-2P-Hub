import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GemMarket, TIMING, CARDS, PATRONS, COLOURS, GOLD, priceFor } from '../server/games/gem-market.js';
import { gemMarketBot } from '../server/games/gem-market-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new GemMarket(ctx, seeded(3));
  g.start();
  return { ctx, g };
}
const chips = (o = {}) => ({ r: 0, b: 0, g: 0, w: 0, k: 0, gold: 0, ...o });

test('the set-up: 90 cards in three tiers, four on show in each, three patrons, four chips a colour', () => {
  assert.equal(CARDS.length, 90);
  assert.deepEqual([0, 1, 2].map((t) => CARDS.filter((c) => c.tier === t).length), [40, 30, 20]);
  for (const c of COLOURS) assert.equal(CARDS.filter((x) => x.colour === c).length, 18);
  const { g } = setup();
  assert.deepEqual(g.rows.map((r) => r.length), [4, 4, 4]);
  assert.equal(g.patrons.length, 3);
  assert.deepEqual(g.supply, { r: 4, b: 4, g: 4, w: 4, k: 4, gold: 5 });
});

test('taking chips: three different, or two of one with four there; ten at most', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  g.onInput(s, { type: 'take', gems: ['r', 'r', 'b'] }); // not allowed
  g.onInput(s, { type: 'take', gems: ['r', 'b', 'g'] });
  assert.deepEqual([g.players[s].chips.r, g.supply.r], [1, 3]);
  ctx.advance(TIMING.playedMs);
  const o = 1 - s;
  g.onInput(o, { type: 'take', gems: ['r', 'r'] }); // only three red left
  assert.equal(g.players[o].chips.r, 0);
  g.onInput(o, { type: 'take', gems: ['w', 'w'] });
  assert.equal(g.players[o].chips.w, 2);
  ctx.advance(TIMING.playedMs);
  g.players[s].chips = chips({ r: 3, b: 3, g: 3 });
  g.onInput(s, { type: 'take', gems: ['k', 'w'] });
  assert.equal(g.phase, 'return');
  g.onInput(s, { type: 'return', gems: ['r'] });
  assert.equal(g.phase, 'played');
  assert.equal(g.players[s].chips.r, 2);
});

test('buying: your cards\' gems first, then chips, gold for what\'s short; a patron visits', () => {
  const c = CARDS.find((x) => x.tier === 0 && x.cost.b === 1 && x.cost.g === 1 && x.cost.w === 1 && x.cost.k === 1);
  const p = { gems: { r: 0, b: 1, g: 0, w: 0, k: 0 }, chips: chips({ g: 1, w: 1, gold: 1 }) };
  assert.deepEqual(priceFor(p, c), { pay: { b: 0, g: 1, w: 1, k: 0 }, gold: 1 });
  assert.equal(priceFor({ ...p, chips: chips({ g: 1 }) }, c), null);
  const { g } = setup();
  const s = g.turn;
  const patron = PATRONS[g.patrons[0]];
  const col = Object.keys(patron.need)[0];
  for (const [c2, n] of Object.entries(patron.need)) g.players[s].gems[c2] = n;
  g.players[s].gems[col]--; // one card short of the patron
  const id = CARDS.find((x) => x.tier === 0 && x.colour === col && x.points === 0).id;
  g.rows[0][0] = id;
  g.players[s].chips = chips({ r: 2, b: 2, g: 2, w: 2, k: 2 }); // (ten: none to give back)
  g.onInput(s, { type: 'buy', tier: 0, slot: 0 });
  assert.equal(g.players[s].cards.at(-1), id);
  assert.deepEqual(g.players[s].patrons, [patron.id]);
  assert.equal(g.players[s].points, 3);
});

test('reserving: up to three, with a gold; theirs from the deck stays hidden', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  g.onInput(s, { type: 'reserve', tier: 2, slot: -1 });
  assert.equal(g.players[s].reserved.length, 1);
  assert.equal(g.players[s].chips[GOLD], 1);
  assert.equal(g.playerView(1 - s).seats[s].reserved[0], null);
  assert.notEqual(g.playerView(s).seats[s].reserved[0], null);
  assert.equal(g.hostView().seats[s].reserved[0], null);
  ctx.advance(TIMING.playedMs);
  ctx.advance(TIMING.turnMs); // (their turn runs out: they take chips)
  ctx.advance(TIMING.playedMs);
  g.players[s].reserved.push({ id: 0, open: true }, { id: 1, open: true });
  g.onInput(s, { type: 'reserve', tier: 0, slot: 0 });
  assert.equal(g.players[s].reserved.length, 3, 'three at most');
});

test('reaching 15 ends it when the round is done; most points wins', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.players[s].points = 15;
  g.onInput(s, { type: 'take', gems: ['r', 'b', 'g'] });
  assert.equal(g.phase, 'played', 'the other still has a turn');
  ctx.advance(TIMING.playedMs);
  g.players[o].points = 16;
  g.onInput(o, { type: 'pass' });
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, o);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'play');
});

test('the computer buys what it can, and Easy beats a player who leaves it to the clock', () => {
  const { g } = setup();
  const s = g.turn;
  g.players[s].chips = chips({ r: 4, b: 4, g: 4, w: 4, k: 4 });
  const move = gemMarketBot(g.playerView(s), 'normal', seeded(1));
  assert.equal(move.type, 'buy');
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('gem-market', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});

test('the phones and TV draw the same cards and patrons as the server deals', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const window = {};
  runInNewContext(readFileSync(new URL('../public/games/gem-market/gems.js', import.meta.url), 'utf8'), { window });
  assert.deepEqual(JSON.parse(JSON.stringify(window.ArkGems.CARDS)), CARDS);
  assert.deepEqual(JSON.parse(JSON.stringify(window.ArkGems.PATRONS)), PATRONS);
});

test('giving chips back: only real colours count (no way round the ten-chip limit)', () => {
  const { g } = setup();
  const s = g.turn;
  g.players[s].chips = chips({ r: 3, b: 3, g: 3 });
  g.onInput(s, { type: 'take', gems: ['w', 'k', 'r'] });
  assert.equal(g.phase, 'return');
  g.onInput(s, { type: 'return', gems: ['__proto__', '__proto__'] });
  g.onInput(s, { type: 'return', gems: ['constructor', 'toString'] });
  assert.equal(g.phase, 'return');
  g.onInput(s, { type: 'return', gems: ['r', 'b'] });
  assert.equal(g.phase, 'played');
});
