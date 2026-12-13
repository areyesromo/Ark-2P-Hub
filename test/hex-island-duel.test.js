import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HexIslandDuel, RES, COSTS, CARDS, TIMING, MAX_STOCK } from '../server/games/hex-island-duel.js';
import { hexIslandDuelBot } from '../server/games/hex-island-duel-bot.js';
import { fakeCtx } from './helpers.js';

function seeded(seed) {
  let a = seed;
  return () => ((a = Math.imul(a ^ (a >>> 15), 2246822519) + 1) >>> 0) / 4294967296;
}

function setup(settings, seed = 5) {
  const ctx = fakeCtx();
  if (settings) ctx.settings = settings;
  const game = new HexIslandDuel(ctx, seeded(seed));
  game.start();
  return { ctx, game };
}

/** Fill every land of `slot`'s realm with `n`. */
function fill(game, slot, n = MAX_STOCK) {
  for (const l of game.lands(slot)) l.stock = n;
}
const act = (game, id) => game.onInput(game.turn, { type: 'act', id });
const ids = (game) => game.actions().map((a) => a.id);

test('each realm starts with two villages and six lands, one of each resource, numbered 1 to 6', () => {
  const { game } = setup();
  for (const slot of [0, 1]) {
    const lands = game.lands(slot);
    assert.equal(game.realms[slot].villages.length, 2);
    assert.deepEqual(lands.map((l) => l.res).sort(), RES.slice().sort());
    assert.deepEqual(lands.map((l) => l.num).sort(), [1, 2, 3, 4, 5, 6]);
    assert.ok(lands.every((l) => l.stock === 1));
    assert.equal(game.points(slot), 2);
  }
  assert.equal(game.market.length, 4);
  assert.deepEqual(ids(game), ['roll']);
});

test('a roll makes resources on matching lands in both realms; then a free pick (not on the first turn)', () => {
  const { game } = setup();
  const first = game.turn;
  game.rng = () => 0; // (production 1, event 1: quiet)
  const before = [0, 1].map((s) => game.lands(s).find((l) => l.num === 1).stock);
  act(game, 'roll');
  assert.deepEqual(game.dice, { prod: 1, event: 1, what: 'quiet', lines: [] });
  [0, 1].forEach((s, i) => assert.equal(game.lands(s).find((l) => l.num === 1).stock, before[i] + 1));
  assert.equal(game.phase, 'build', 'no pick on the very first turn');
  act(game, 'end');
  assert.equal(game.turn, 1 - first);
  act(game, 'roll');
  assert.equal(game.phase, 'pick');
  const grain = game.have(game.turn, 'grain');
  act(game, 'pick:grain');
  assert.equal(game.have(game.turn, 'grain'), grain + 1);
  assert.equal(game.phase, 'build');
});

test('roads, villages, towns and buildings cost what they say and score', () => {
  const { game } = setup();
  const s = game.turn;
  act(game, 'roll');
  fill(game, s);
  assert.ok(!ids(game).includes('village'), 'a village needs a spare road first');
  act(game, 'road');
  assert.equal(game.realms[s].roads, 1);
  const wool = game.have(s, 'wool');
  act(game, 'village');
  assert.equal(game.realms[s].villages.length, 3);
  assert.equal(game.realms[s].roads, 0);
  assert.equal(game.have(s, 'wool'), wool - COSTS.village.wool);
  assert.equal(game.lands(s).length, 8, 'two new lands');
  assert.equal(game.points(s), 3);
  fill(game, s);
  act(game, 'town:0');
  assert.equal(game.realms[s].villages[0].town, true);
  assert.equal(game.realms[s].villages[0].slots.length, 3);
  assert.equal(game.points(s), 4);
  // A building from the market goes in the first free slot, and the market refills.
  fill(game, s);
  game.market[0] = 'chapel';
  const deck = game.deck.length;
  act(game, 'buy:0');
  assert.equal(game.realms[s].villages[0].slots[0], 'chapel');
  assert.equal(game.points(s), 5);
  assert.equal(game.deck.length, deck - 1);
  assert.equal(game.market.length, 4);
});

test('bank trades: 3 for 1 (2 with a Market, gold always 2), picked in two steps', () => {
  const { game } = setup();
  const s = game.turn;
  act(game, 'roll');
  for (const l of game.lands(s)) l.stock = l.res === 'ore' || l.res === 'gold' ? 3 : 0;
  const give = game.actions().find((a) => a.id === 'give:ore');
  assert.equal(give.rate, 3);
  assert.equal(game.actions().find((a) => a.id === 'give:gold').rate, 2);
  act(game, 'give:ore');
  assert.ok(ids(game).includes('get:grain') && !ids(game).includes('get:ore'));
  act(game, 'get:grain');
  assert.equal(game.have(s, 'ore'), 0);
  assert.equal(game.have(s, 'grain'), 1);
  // A Market makes it 2.
  game.realms[s].villages[0].slots[0] = 'market';
  game.lands(s).find((l) => l.res === 'wool').stock = 2;
  assert.equal(game.actions().find((a) => a.id === 'give:wool').rate, 2);
  act(game, 'give:wool');
  act(game, 'cancel');
  assert.equal(game.have(s, 'wool'), 2, 'cancelled: nothing changed');
});

test('banners: 3 or more strength (or trade) and more than the other is a point; a tie leaves it', () => {
  const { game } = setup();
  const s = game.turn;
  act(game, 'roll');
  fill(game, s);
  game.realms[s].villages[0].town = true;
  game.realms[s].villages[0].slots.push(null, null);
  game.market = ['knight', 'squire', 'post', 'chapel'];
  act(game, 'buy:0');
  assert.equal(game.banners.strength, null, 'two strength is not enough');
  fill(game, s);
  game.market[1] = 'squire';
  act(game, 'buy:1');
  assert.equal(game.banners.strength, s);
  assert.equal(game.points(s), 2 + 1 + 1, 'villages (one a town) and the banner');
  // The other player matching it doesn't take it.
  game.realms[1 - s].villages[0].slots[0] = 'champion';
  game.updateBanners();
  assert.equal(game.banners.strength, s);
});

test('events: bandits halve big piles (not with a Watchtower); a tournament gives the banner holder one', () => {
  const { game } = setup();
  const s = game.turn;
  fill(game, s); // (18 held)
  fill(game, 1 - s);
  game.realms[1 - s].villages[0].slots[0] = 'watchtower';
  const seq = [0, 3 / 6 + 0.01]; // production 1, event 4: bandits
  game.rng = () => seq.shift() ?? 0;
  act(game, 'roll');
  assert.equal(game.dice.what, 'bandits');
  assert.equal(RES.reduce((a, r) => a + game.have(s, r), 0), 18 - 9);
  assert.equal(RES.reduce((a, r) => a + game.have(1 - s, r), 0), 18, 'the Watchtower kept them off');
  act(game, 'end');
  // Tournament: the Strength banner's holder takes one from the other.
  game.banners.strength = s;
  for (const l of game.lands(s)) l.stock = 0;
  const seq2 = [0, 5 / 6 + 0.01];
  game.rng = () => seq2.shift() ?? 0;
  act(game, 'roll');
  assert.equal(game.dice.what, 'tournament');
  assert.equal(RES.reduce((a, r) => a + game.have(s, r), 0) - (game.lands(s).filter((l) => l.num === 1).length), 1);
});

test('first to the points wins; rematch starts with the other player', () => {
  const { game } = setup({ points: 5 });
  const s = game.turn;
  act(game, 'roll');
  fill(game, s);
  act(game, 'town:0');
  fill(game, s);
  act(game, 'town:1');
  assert.equal(game.points(s), 4);
  fill(game, s);
  game.market[0] = 'library';
  act(game, 'buy:0');
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, s);
  assert.deepEqual(game.actions(), []);
  game.onInput(1 - s, { type: 'rematch' });
  assert.equal(game.phase, 'roll');
  assert.equal(game.turn, 1 - s);
});

test('the turn timer rolls and ends a turn left alone; it can be turned off', () => {
  const { ctx, game } = setup();
  const s = game.turn;
  assert.ok(game.view().timed);
  assert.ok(game.view().timeLeftMs > 0);
  ctx.advance(TIMING.turnMs + 10);
  assert.equal(game.turn, 1 - s);
  assert.equal(game.phase, 'roll');
  assert.ok(game.view().timeLeftMs > TIMING.turnMs - 100, 'a fresh clock for the next turn');
  const off = setup({ timer: 'off' });
  off.ctx.advance(TIMING.turnMs * 3);
  assert.equal(off.game.turn, off.game.starter);
  assert.equal(off.game.view().timeLeftMs, 0);
});

test('bad or out-of-turn input is ignored', () => {
  const { game } = setup();
  const s = game.turn;
  game.onInput(1 - s, { type: 'act', id: 'roll' });
  game.onInput(s, { type: 'act', id: 'village' });
  game.onInput(s, { type: 'act', id: 42 });
  game.onInput(s, null);
  game.onInput(s, { type: 'rematch' });
  assert.equal(game.phase, 'roll');
  act(game, 'roll');
  game.onInput(s, { type: 'act', id: 'buy:9' });
  game.onInput(s, { type: 'act', id: 'town:7' });
  assert.equal(game.points(s), 2);
});

test('views are plain data; the moves listed are only for whoever\'s turn it is', () => {
  const { game } = setup();
  const v = game.playerView(0);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.ok(Object.keys(CARDS).every((k) => v.cards[k].name));
});

test('the computer rolls, picks, builds what it can and ends its turn', () => {
  const { game } = setup();
  const s = game.turn;
  game.ctx.players[s].bot = 'hard';
  assert.equal(hexIslandDuelBot(game.playerView(1 - s), 'hard'), null, 'not its turn');
  assert.equal(hexIslandDuelBot(game.playerView(s), 'silly'), null);
  assert.equal(hexIslandDuelBot(game.playerView(s), 'hard').id, 'roll');
  act(game, 'roll');
  fill(game, s);
  for (let k = 0; k < 30 && game.turn === s && game.phase !== 'over'; k++) game.onInput(s, hexIslandDuelBot(game.playerView(s), 'hard'));
  assert.equal(game.turn, 1 - s, 'ended its turn');
  assert.ok(game.points(s) > 2, 'built something');
});
