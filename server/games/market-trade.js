// Market Trade: a trading card game for two. Six goods (gems, gold, silver, silk, spice, leather)
// and camels: 55 cards. Five lie face up in the market (three camels to start); you each hold five
// (secret, on your phone; any camels go straight into your herd, face up). On your turn, one of:
//   take one good from the market (you may hold seven at most);
//   take every camel from the market into your herd;
//   swap: take two or more goods from the market and give back as many cards (goods from your hand,
//     camels from your herd), never the same kind you take;
//   sell: any number of one good (gems, gold and silver: two or more), taking that many tokens from
//     its pile, highest first. Selling three, four, or five or more also earns a bonus token (3 to
//     10 coins; you see your own, the other sees how many).
// The market refills from the deck. The round ends when three goods' token piles are empty or the
// market can't be refilled; the bigger herd earns 5 coins. More coins wins the round (a tie goes to
// more bonus tokens, then more goods tokens). First to win two rounds wins.
// Out of time: you take the camels, or a good, or sell your biggest set.

import { settingOf } from './options.js';

export const GOODS = ['gem', 'gold', 'silver', 'silk', 'spice', 'leather'];
export const PRECIOUS = new Set(['gem', 'gold', 'silver']); // sold two at a time or more
export const COUNTS = { gem: 6, gold: 6, silver: 6, silk: 8, spice: 8, leather: 10, camel: 11 };
// Each good's tokens, taken from the front.
export const TOKENS = {
  gem: [7, 7, 5, 5, 5],
  gold: [6, 6, 5, 5, 5],
  silver: [5, 5, 5, 5, 5],
  silk: [5, 3, 3, 2, 2, 1, 1],
  spice: [5, 3, 3, 2, 2, 1, 1],
  leather: [4, 3, 2, 1, 1, 1, 1, 1, 1],
};
export const BONUS = { 3: [1, 1, 2, 2, 2, 3, 3], 4: [4, 4, 5, 5, 6, 6], 5: [8, 8, 9, 10, 10] };
export const CAMEL_BONUS = 5;
export const HAND_MAX = 7;
export const MARKET = 5;
export const WIN_ROUNDS = 2;
export const TIMING = { turnMs: 40000, roundEndMs: 8000 };

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const count = (list, kind) => list.filter((c) => c === kind).length;

/** Is this a legal move for a player with `hand` and `herd` camels, at this market? (null if fine, else why not) */
export function checkMove(move, hand, herd, market) {
  if (!move || typeof move !== 'object') return 'bad';
  if (move.type === 'take') {
    if (!Number.isInteger(move.at) || move.at < 0 || move.at >= market.length) return 'bad';
    if (market[move.at] === 'camel') return 'Take camels all at once';
    if (hand.length >= HAND_MAX) return 'Your hand is full (7)';
    return null;
  }
  if (move.type === 'camels') return market.includes('camel') ? null : 'No camels in the market';
  if (move.type === 'sell') {
    if (!GOODS.includes(move.good) || !Number.isInteger(move.count) || move.count < 1) return 'bad';
    if (count(hand, move.good) < move.count) return 'bad';
    if (PRECIOUS.has(move.good) && move.count < 2) return 'Gems, gold and silver sell two at a time';
    return null;
  }
  if (move.type === 'swap') {
    const { take, give } = move;
    const camels = move.camels === undefined ? 0 : move.camels;
    if (!Array.isArray(take) || !Array.isArray(give) || !Number.isInteger(camels) || camels < 0 || camels > herd) return 'bad';
    if (take.length < 2 || new Set(take).size !== take.length) return 'Swap two cards or more';
    if (!take.every((i) => Number.isInteger(i) && i >= 0 && i < market.length && market[i] !== 'camel')) return 'bad';
    if (give.length + camels !== take.length) return 'Give back as many as you take';
    if (!give.every((g) => GOODS.includes(g))) return 'bad';
    const left = hand.slice();
    for (const g of give) {
      const i = left.indexOf(g);
      if (i < 0) return 'bad';
      left.splice(i, 1);
    }
    const taking = new Set(take.map((i) => market[i]));
    if (give.some((g) => taking.has(g))) return "You can't give back what you take";
    if (left.length + take.length > HAND_MAX) return 'Your hand would be over 7';
    return null;
  }
  return 'bad';
}

export class MarketTrade {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.winRounds = settingOf(ctx, 'wins', WIN_ROUNDS);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.seals = [0, 0];
    this.round = 0;
    this.starter = 1;
    this.winner = null;
    this.newRound();
  }

  newRound() {
    this.clearTimer();
    this.round++;
    this.starter = 1 - this.starter;
    const deck = [];
    for (const [kind, n] of Object.entries(COUNTS)) for (let i = 0; i < (kind === 'camel' ? n - 3 : n); i++) deck.push(kind);
    shuffle(deck, this.rng);
    this.deck = deck;
    this.market = ['camel', 'camel', 'camel', deck.pop(), deck.pop()];
    this.hands = [[], []];
    this.herds = [0, 0];
    for (const s of [0, 1]) {
      for (const c of deck.splice(-5)) {
        if (c === 'camel') this.herds[s]++;
        else this.hands[s].push(c);
      }
    }
    this.sortHands();
    this.tokens = {};
    for (const g of GOODS) this.tokens[g] = TOKENS[g].slice();
    this.bonus = {};
    for (const k of [3, 4, 5]) this.bonus[k] = shuffle(BONUS[k].slice(), this.rng);
    this.coins = [0, 0]; // goods tokens
    this.goodsTokens = [0, 0];
    this.bonuses = [[], []]; // each player's bonus tokens (values secret till the round ends)
    this.lastMove = null;
    this.n = 0;
    this.result = null;
    this.turn = this.starter;
    this.phase = 'play';
    this.armTurn();
  }

  sortHands() {
    for (const h of this.hands) h.sort((a, b) => GOODS.indexOf(a) - GOODS.indexOf(b));
  }

  armTurn() {
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  /** Out of time: the camels if there are any, else a good if there's room, else sell the biggest set. */
  turnTimeUp() {
    const s = this.turn;
    if (this.market.includes('camel')) return this.apply(s, { type: 'camels' });
    if (this.hands[s].length < HAND_MAX) return this.apply(s, { type: 'take', at: 0 });
    let best = null;
    for (const g of GOODS) {
      const n = count(this.hands[s], g);
      if (n >= (PRECIOUS.has(g) ? 2 : 1) && (!best || n > best[1])) best = [g, n];
    }
    this.apply(s, { type: 'sell', good: best[0], count: best[1] });
  }

  /** Make a checked move. */
  apply(s, move) {
    const hand = this.hands[s];
    let lm;
    if (move.type === 'take') {
      const good = this.market[move.at];
      hand.push(good);
      this.market.splice(move.at, 1);
      lm = { kind: 'take', good };
    } else if (move.type === 'camels') {
      const n = count(this.market, 'camel');
      this.herds[s] += n;
      this.market = this.market.filter((c) => c !== 'camel');
      lm = { kind: 'camels', count: n };
    } else if (move.type === 'swap') {
      const camels = move.camels || 0;
      const took = move.take.map((i) => this.market[i]);
      this.market = this.market.filter((_, i) => !move.take.includes(i));
      for (const g of move.give) hand.splice(hand.indexOf(g), 1);
      hand.push(...took);
      this.herds[s] -= camels;
      this.market.push(...move.give, ...new Array(camels).fill('camel'));
      lm = { kind: 'swap', took, gave: move.give.slice(), camels };
    } else {
      const { good } = move;
      for (let i = 0; i < move.count; i++) hand.splice(hand.indexOf(good), 1);
      const got = this.tokens[good].splice(0, move.count);
      const coins = got.reduce((t, c) => t + c, 0);
      this.coins[s] += coins;
      this.goodsTokens[s] += got.length;
      const size = Math.min(5, move.count);
      let bonus = false;
      if (size >= 3 && this.bonus[size].length) {
        this.bonuses[s].push(this.bonus[size].pop());
        bonus = true;
      }
      lm = { kind: 'sell', good, count: move.count, coins, bonus: bonus ? size : 0 };
    }
    this.sortHands();
    this.lastMove = { by: s, ...lm, n: ++this.n };
    // Refill the market; the round ends if the deck runs out, or three piles of goods tokens are gone.
    while (this.market.length < MARKET && this.deck.length) this.market.push(this.deck.pop());
    if (this.market.length < MARKET || GOODS.filter((g) => !this.tokens[g].length).length >= 3) return this.endRound();
    this.turn = 1 - s;
    this.armTurn();
  }

  endRound() {
    this.clearTimer();
    this.deadline = null;
    const camelBonus = this.herds[0] === this.herds[1] ? null : this.herds[0] > this.herds[1] ? 0 : 1;
    const totals = [0, 1].map((s) => this.coins[s] + this.bonuses[s].reduce((t, b) => t + b, 0) + (camelBonus === s ? CAMEL_BONUS : 0));
    const better = (a, b) => (a === b ? null : a > b ? 0 : 1);
    const w = better(totals[0], totals[1]) ?? better(this.bonuses[0].length, this.bonuses[1].length) ?? better(this.goodsTokens[0], this.goodsTokens[1]);
    if (w !== null) this.seals[w]++;
    this.result = { winner: w, totals, coins: this.coins.slice(), bonuses: this.bonuses.map((b) => b.slice()), camelBonus };
    this.turn = null;
    if (w !== null && this.seals[w] >= this.winRounds) {
      this.winner = w;
      this.phase = 'over';
      return this.ctx.update();
    }
    this.phase = 'roundEnd';
    this.arm(TIMING.roundEndMs, 'newRound');
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.ctx.update();
    if (!this.clock && /TimeUp$/.test(then)) return;
    this.due = this.ctx.now() + ms;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    if (this.deadline) this.deadline += downMs;
    if (!this.clock && /TimeUp$/.test(this.after)) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'play' || slot !== this.turn) return;
    if (checkMove(input, this.hands[slot], this.herds[slot], this.market) !== null) return;
    const move = { type: input.type, at: input.at, good: input.good, count: input.count, take: input.take, give: input.give, camels: input.camels };
    this.apply(slot, move);
  }

  view(viewer) {
    const done = this.phase !== 'play';
    return {
      phase: this.phase,
      round: this.round,
      n: this.n,
      market: this.market,
      deck: this.deck.length,
      hand: viewer === null ? null : this.hands[viewer],
      handSizes: this.hands.map((h) => h.length),
      herds: this.herds,
      tokens: this.tokens,
      bonusLeft: { 3: this.bonus[3].length, 4: this.bonus[4].length, 5: this.bonus[5].length },
      coins: this.coins,
      // Bonus tokens: how many each has; their values only to their owner, and to everyone after the round.
      bonusCounts: this.bonuses.map((b) => b.length),
      myBonuses: viewer === null ? null : this.bonuses[viewer],
      bonuses: done ? this.bonuses : null,
      lastMove: this.lastMove,
      turn: this.turn,
      result: this.result,
      seals: this.seals,
      winRounds: this.winRounds,
      timeLeftMs: this.deadline ? Math.max(0, this.deadline - this.ctx.now()) : 0,
      timed: this.clock,
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(null), { players: this.ctx.players });
  }

  playerView(slot) {
    return Object.assign(this.view(slot), { you: slot });
  }
}

export default {
  id: 'market-trade',
  category: 'board',
  phoneOnly: true, // (your hand is secret)
  handheld: true,
  music: 'thinking',
  name: 'Market Trade',
  tagline: 'Take goods from the market, sell sets for falling prices and bonus coins, and herd camels. Win two rounds.',
  create: (ctx) => new MarketTrade(ctx),
};
