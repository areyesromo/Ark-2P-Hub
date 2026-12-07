import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MarketTrade, TIMING, COUNTS, CAMEL_BONUS, checkMove } from '../server/games/market-trade.js';
import { marketTradeBot } from '../server/games/market-trade-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new MarketTrade(ctx, seeded(4));
  g.start();
  return { ctx, g };
}

test('the deal: 55 cards, a market with three camels, five cards each; hands stay secret', () => {
  const { g } = setup();
  assert.equal(Object.values(COUNTS).reduce((a, b) => a + b, 0), 55);
  assert.equal(g.market.filter((c) => c === 'camel').length >= 3, true);
  for (const s of [0, 1]) assert.equal(g.hands[s].length + g.herds[s], 5);
  assert.equal(g.deck.length, 55 - 5 - 10);
  assert.equal(g.hostView().hand, null);
  assert.equal(g.playerView(0).hand, g.hands[0]);
  assert.equal(g.playerView(1).myBonuses.length, 0);
  assert.equal(g.hostView().bonuses, null);
});

test('the rules of each move', () => {
  const market = ['camel', 'gem', 'silk', 'gold', 'camel'];
  const hand = ['gem', 'silk', 'spice', 'spice'];
  assert.equal(checkMove({ type: 'take', at: 1 }, hand, 2, market), null);
  assert.match(checkMove({ type: 'take', at: 0 }, hand, 2, market), /camels/);
  assert.match(checkMove({ type: 'take', at: 1 }, ['gem', 'gem', 'gem', 'gold', 'gold', 'silk', 'silk'], 0, market), /full/);
  assert.match(checkMove({ type: 'sell', good: 'gem', count: 1 }, hand, 0, market), /two at a time/);
  assert.equal(checkMove({ type: 'sell', good: 'spice', count: 1 }, hand, 0, market), null);
  assert.equal(checkMove({ type: 'sell', good: 'spice', count: 3 }, hand, 0, market), 'bad');
  assert.equal(checkMove({ type: 'swap', take: [1, 3], give: ['spice'], camels: 1 }, hand, 2, market), null);
  assert.match(checkMove({ type: 'swap', take: [1, 2], give: ['gem', 'spice'], camels: 0 }, hand, 2, market), /what you take/);
  assert.match(checkMove({ type: 'swap', take: [1], give: ['spice'], camels: 0 }, hand, 2, market), /two cards/);
  assert.equal(checkMove({ type: 'swap', take: [1, 3], give: [], camels: 3 }, hand, 2, market), 'bad');
  assert.equal(checkMove({ type: 'swap', take: [0, 1], give: ['spice', 'spice'] }, hand, 2, market), 'bad', 'no camels in a swap');
});

test('selling takes the top tokens and a bonus; camels go to the herd; the market refills', () => {
  const { g } = setup();
  const s = g.turn;
  g.hands[s] = ['leather', 'leather', 'leather', 'silk'];
  g.onInput(1 - s, { type: 'sell', good: 'silk', count: 1 }); // not their turn
  g.onInput(s, { type: 'sell', good: 'leather', count: 3 });
  assert.equal(g.coins[s], 4 + 3 + 2);
  assert.equal(g.bonuses[s].length, 1);
  assert.ok(g.bonuses[s][0] >= 1 && g.bonuses[s][0] <= 3);
  assert.deepEqual(g.tokens.leather, [1, 1, 1, 1, 1, 1]);
  assert.equal(g.playerView(1 - s).myBonuses.length, 0, "the other doesn't see its value");
  const t = g.turn;
  g.market = ['camel', 'camel', 'gem', 'gem', 'camel'];
  const herd = g.herds[t];
  const deck = g.deck.length;
  g.onInput(t, { type: 'camels' });
  assert.equal(g.herds[t], herd + 3);
  assert.equal(g.market.length, 5);
  assert.equal(g.deck.length, deck - 3);
});

test('a swap trades cards and camels for market goods', () => {
  const { g } = setup();
  const s = g.turn;
  g.hands[s] = ['leather', 'silk'];
  g.herds[s] = 2;
  g.market = ['gem', 'gold', 'silver', 'spice', 'camel'];
  g.onInput(s, { type: 'swap', take: [0, 1, 2], give: ['leather'], camels: 2 });
  assert.deepEqual(g.hands[s], ['gem', 'gold', 'silver', 'silk']);
  assert.equal(g.herds[s], 0);
  assert.deepEqual(g.market.slice().sort(), ['camel', 'camel', 'camel', 'leather', 'spice']);
});

test('the round ends when three piles are sold out; the bigger herd earns 5; two rounds win', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  g.tokens.gem = [];
  g.tokens.gold = [];
  g.tokens.silver = [5];
  g.hands[s] = ['silver', 'silver'];
  g.herds = [s === 0 ? 4 : 1, s === 0 ? 1 : 4];
  g.onInput(s, { type: 'sell', good: 'silver', count: 2 });
  assert.equal(g.phase, 'roundEnd');
  assert.equal(g.result.camelBonus, s);
  assert.equal(g.result.totals[s], 5 + CAMEL_BONUS);
  assert.deepEqual(g.seals, s === 0 ? [1, 0] : [0, 1]);
  assert.ok(g.hostView().bonuses, 'bonus values shown after the round');
  ctx.advance(TIMING.roundEndMs);
  assert.equal(g.round, 2);
  assert.equal(g.phase, 'play');
});

test('out of time: camels, then a good, then the biggest sale', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  g.market = ['camel', 'gem', 'gem', 'gem', 'gem'];
  ctx.advance(TIMING.turnMs);
  assert.equal(g.lastMove.kind, 'camels');
  const t = g.turn;
  g.market = ['gold', 'gem', 'gem', 'gem', 'gem'];
  g.hands[t] = ['silk'];
  ctx.advance(TIMING.turnMs);
  assert.equal(g.lastMove.kind, 'take');
  g.market = ['gold', 'gem', 'gem', 'gem', 'gem'];
  g.hands[s] = ['silk', 'silk', 'silk', 'leather', 'gold', 'gold', 'spice'];
  ctx.advance(TIMING.turnMs);
  assert.deepEqual([g.lastMove.kind, g.lastMove.good, g.lastMove.count], ['sell', 'silk', 3]);
});

test('the computer: a legal move every time; Easy beats a player who leaves it to the clock', () => {
  const { g } = setup();
  for (const level of ['easy', 'normal', 'hard']) {
    const v = g.playerView(g.turn);
    const m = marketTradeBot(v, level, seeded(2));
    assert.equal(checkMove(m, v.hand, v.herds[v.you], v.market), null, level);
  }
  for (let seed = 1; seed <= 3; seed++) {
    const cpu = seed % 2;
    assert.equal(play('market-trade', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu);
  }
});
