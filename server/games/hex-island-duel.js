// Hex Island Duel: each player builds their own small realm on the island, racing to 7 points.
//
// Your realm is a row of villages. Each village has lands beside it, and each land makes one
// resource (🌾 grain, 🐑 wool, 🪵 timber, 🧱 brick, ⛰️ ore, 🪙 gold) and has a number from 1 to 6.
// A land holds up to 3 of its resource. Each turn the player whose turn it is rolls two dice:
//   the production die: every land with that number, in both realms, makes 1 (more with a booster);
//   the event die: 1–3 a quiet day; 4 bandits (anyone holding more than 7 loses half, unless they
//   have a Watchtower); 5 trade winds (the Trade banner's holder takes 1 from the other); 6 a
//   tournament (the Strength banner's holder takes 1 from the other).
// Then they take any one resource they like (not on the first player's first turn), build as much
// as they can pay for, and end their turn:
//   Road (🧱🪵): room for one more village.  Village (🌾🐑🧱🪵 and a spare road): +1 point, two new
//   lands and a building slot.  Town (🌾🌾⛰️⛰️, on a village): +1 point and two more slots.
//   A building from the market (4 face up, shared, refilled from the deck): boosters (a land of its
//   kind makes 2), heroes (strength), trade halls (trade points, and a Market makes bank trades 2:1),
//   a Chapel or Library (+1 point) or a Watchtower (safe from bandits, and 1 strength).
//   Trade with the bank: 3 of one resource for 1 of another (2 with a Market; gold is always 2).
// Banners: the most strength (at least 3) holds the Strength banner, the most trade points (at
// least 3) the Trade banner; each is a point (a tie leaves it where it is). First to 7 points wins
// (or 5, or 9); if 30 rounds go by, the most points wins. With the timer on, a turn is 60 seconds:
// when it runs out the dice are rolled (if they weren't) and the turn ends.
//
// Everything in a realm is on the table, so both phones and the TV see it all. The server lists
// the moves the player can make (`actions`), and phones and controllers pick from that list.

import { settingOf } from './options.js';

export const RES = ['grain', 'wool', 'timber', 'brick', 'ore', 'gold'];
export const MAX_STOCK = 3;
export const WIN_POINTS = 7;
export const MAX_ROUNDS = 30;
export const MARKET_SIZE = 4;
export const BANNER_MIN = 3;
export const TIMING = { turnMs: 60000 };

export const COSTS = {
  road: { brick: 1, timber: 1 },
  village: { grain: 1, wool: 1, brick: 1, timber: 1 },
  town: { grain: 2, ore: 2 },
};

// The building deck: [kind, name, cost, copies, extras]
const CARD_LIST = [
  ['mill', 'Mill', { timber: 1, brick: 1 }, 2, { boost: 'grain' }],
  ['weavery', 'Weavery', { timber: 1, grain: 1 }, 2, { boost: 'wool' }],
  ['sawmill', 'Sawmill', { brick: 1, ore: 1 }, 2, { boost: 'timber' }],
  ['brickworks', 'Brickworks', { timber: 1, ore: 1 }, 2, { boost: 'brick' }],
  ['foundry', 'Foundry', { brick: 1, timber: 1, grain: 1 }, 2, { boost: 'ore' }],
  ['market', 'Market', { wool: 1, gold: 1 }, 2, { trade: 1, market: true }],
  ['post', 'Trading Post', { timber: 1, wool: 1 }, 2, { trade: 1 }],
  ['guildhall', 'Guildhall', { ore: 1, gold: 1, wool: 1 }, 1, { trade: 2, pts: 1 }],
  ['squire', 'Squire', { grain: 1, wool: 1 }, 3, { strength: 1 }],
  ['knight', 'Knight', { ore: 1, grain: 1, wool: 1 }, 2, { strength: 2 }],
  ['champion', 'Champion', { ore: 2, gold: 1 }, 1, { strength: 3 }],
  ['chapel', 'Chapel', { brick: 1, ore: 1, wool: 1 }, 2, { pts: 1 }],
  ['library', 'Library', { timber: 1, ore: 1, gold: 1 }, 2, { pts: 1 }],
  ['watchtower', 'Watchtower', { brick: 1, timber: 1, ore: 1 }, 2, { strength: 1, watch: true }],
];

export const CARDS = {};
for (const [kind, name, cost, , extra] of CARD_LIST) CARDS[kind] = { kind, name, cost, pts: 0, strength: 0, trade: 0, ...extra };

const EVENTS = { 1: 'quiet', 2: 'quiet', 3: 'quiet', 4: 'bandits', 5: 'winds', 6: 'tournament' };

export class HexIslandDuel {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.goal = settingOf(ctx, 'points', WIN_POINTS);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
    this.firstNext = null;
  }

  start() {
    const rng = this.rng;
    this.deck = [];
    for (const [kind, , , copies] of CARD_LIST) for (let i = 0; i < copies; i++) this.deck.push(kind);
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
    this.market = this.deck.splice(0, MARKET_SIZE);
    // Each realm: two villages, three lands each (one of every resource between them, numbers 1–6).
    this.realms = [0, 1].map(() => {
      const nums = [1, 2, 3, 4, 5, 6];
      for (let i = nums.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [nums[i], nums[j]] = [nums[j], nums[i]];
      }
      const lands = RES.map((res, i) => ({ res, num: nums[i], stock: 1 }));
      return {
        villages: [
          { town: false, lands: lands.slice(0, 3), slots: [null] },
          { town: false, lands: lands.slice(3), slots: [null] },
        ],
        roads: 0, // spare roads, each room for one more village
      };
    });
    this.banners = { strength: null, trade: null };
    this.turn = this.firstNext === null ? (rng() < 0.5 ? 0 : 1) : this.firstNext;
    this.firstNext = 1 - this.turn; // (a rematch starts with the other player)
    this.starter = this.turn;
    this.round = 1;
    this.phase = 'roll';
    this.dice = null;
    this.trading = null; // the resource the player is giving in a bank trade they've started
    this.log = [];
    this.winner = null;
    this.beginTurn();
  }

  beginTurn() {
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  /** Out of time: roll if they hadn't, and that's the turn. */
  turnTimeUp() {
    if (this.phase === 'over') return;
    if (this.phase === 'roll') this.roll();
    if (this.phase === 'pick') this.apply(this.turn, this.actions()[0].id); // (the first that has room)
    this.note({ ev: 'late', slot: this.turn });
    this.endTurn();
    this.ctx.update();
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.due = null;
    if (this.clock || !/TimeUp$/.test(then)) {
      this.due = this.ctx.now() + ms;
      this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
    }
    this.ctx.update();
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  /** After a restart: push the turn's deadline back by the time the hub was down, and arm it again. */
  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    if (!this.clock && /TimeUp$/.test(this.after)) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  // ---- what a realm has ----

  lands(slot) {
    return this.realms[slot].villages.flatMap((v) => v.lands);
  }

  have(slot, res) {
    return this.lands(slot).filter((l) => l.res === res).reduce((a, l) => a + l.stock, 0);
  }

  room(slot, res) {
    return this.lands(slot).filter((l) => l.res === res).reduce((a, l) => a + MAX_STOCK - l.stock, 0);
  }

  cards(slot) {
    return this.realms[slot].villages.flatMap((v) => v.slots).filter(Boolean).map((k) => CARDS[k]);
  }

  stat(slot, key) {
    return this.cards(slot).reduce((a, c) => a + (c[key] || 0), 0);
  }

  freeSlot(slot) {
    for (const v of this.realms[slot].villages) {
      const i = v.slots.indexOf(null);
      if (i !== -1) return { v, i };
    }
    return null;
  }

  points(slot) {
    const r = this.realms[slot];
    return r.villages.reduce((a, v) => a + (v.town ? 2 : 1), 0) + this.stat(slot, 'pts') +
      (this.banners.strength === slot ? 1 : 0) + (this.banners.trade === slot ? 1 : 0);
  }

  canPay(slot, cost) {
    return Object.entries(cost).every(([res, n]) => this.have(slot, res) >= n);
  }

  /** Pay from the fullest lands of each kind first. */
  pay(slot, cost) {
    for (const [res, n] of Object.entries(cost)) {
      for (let k = 0; k < n; k++) {
        const land = this.lands(slot).filter((l) => l.res === res && l.stock > 0).sort((a, b) => b.stock - a.stock)[0];
        land.stock--;
      }
    }
  }

  /** Add one of `res` to the emptiest land of that kind with room (lost if every one is full). */
  gain(slot, res, n = 1) {
    let got = 0;
    for (let k = 0; k < n; k++) {
      const land = this.lands(slot).filter((l) => l.res === res && l.stock < MAX_STOCK).sort((a, b) => a.stock - b.stock)[0];
      if (!land) break;
      land.stock++;
      got++;
    }
    return got;
  }

  rate(slot, res) {
    if (res === 'gold') return 2;
    return this.cards(slot).some((c) => c.market) ? 2 : 3;
  }

  // ---- the turn ----

  roll() {
    const prod = 1 + Math.floor(this.rng() * 6);
    const event = 1 + Math.floor(this.rng() * 6);
    this.dice = { prod, event, what: EVENTS[event] };
    const lines = [];
    // Production: both realms.
    for (const slot of [0, 1]) {
      const boosts = new Set(this.cards(slot).map((c) => c.boost).filter(Boolean));
      for (const land of this.lands(slot)) {
        if (land.num !== prod) continue;
        land.stock = Math.min(MAX_STOCK, land.stock + (boosts.has(land.res) ? 2 : 1));
      }
    }
    const kind = EVENTS[event];
    if (kind === 'bandits') {
      for (const slot of [0, 1]) {
        const held = RES.reduce((a, r) => a + this.have(slot, r), 0);
        if (held <= 7 || this.cards(slot).some((c) => c.watch)) continue;
        let lose = Math.floor(held / 2);
        while (lose > 0) {
          const land = this.lands(slot).filter((l) => l.stock > 0).sort((a, b) => b.stock - a.stock)[0];
          land.stock--;
          lose--;
        }
        lines.push({ ev: 'bandits', slot, n: Math.floor(held / 2) });
      }
    } else if (kind === 'winds' || kind === 'tournament') {
      const holder = this.banners[kind === 'winds' ? 'trade' : 'strength'];
      if (holder !== null) {
        const other = 1 - holder;
        // (from their fullest land, into one of yours of that kind)
        const land = this.lands(other).filter((l) => l.stock > 0).sort((a, b) => b.stock - a.stock)[0];
        if (land) {
          land.stock--;
          this.gain(holder, land.res);
          lines.push({ ev: kind, slot: holder, res: land.res });
        }
      }
    }
    this.dice.lines = lines;
    // Then a pick of any one resource, except on the very first turn (going first is enough of a start).
    const first = this.round === 1 && this.turn === this.starter;
    this.phase = first || RES.every((res) => this.room(this.turn, res) === 0) ? 'build' : 'pick';
  }

  endTurn() {
    this.trading = null;
    this.turn = 1 - this.turn;
    if (this.turn === this.starter) this.round++;
    if (this.round > MAX_ROUNDS) {
      const [a, b] = [this.points(0), this.points(1)];
      return this.finish(a === b ? null : a > b ? 0 : 1);
    }
    this.phase = 'roll';
    this.dice = null;
    this.beginTurn();
  }

  updateBanners() {
    for (const [banner, key] of [['strength', 'strength'], ['trade', 'trade']]) {
      const s = [this.stat(0, key), this.stat(1, key)];
      const holder = this.banners[banner];
      for (const slot of [0, 1]) {
        if (s[slot] >= BANNER_MIN && s[slot] > s[1 - slot] && holder !== slot) {
          this.banners[banner] = slot;
          this.note({ ev: 'banner', banner, slot });
        }
      }
    }
  }

  note(line) {
    this.log.push(line);
    if (this.log.length > 6) this.log.shift();
  }

  finish(winner) {
    this.winner = winner;
    this.phase = 'over';
    this.clearTimer();
    this.after = null;
  }

  checkWin() {
    if (this.points(this.turn) >= this.goal) this.finish(this.turn);
  }

  // ---- the moves the player whose turn it is can make ----

  actions() {
    const s = this.turn;
    if (this.phase === 'roll') return [{ id: 'roll', label: '🎲 Roll the dice' }];
    if (this.phase === 'pick') return RES.filter((res) => this.room(s, res) > 0).map((res) => ({ id: 'pick:' + res, label: 'Take ' + res, res }));
    if (this.phase !== 'build') return [];
    const out = [];
    if (this.trading) {
      const give = this.trading;
      for (const res of RES) if (res !== give && this.room(s, res) > 0) out.push({ id: 'get:' + res, label: 'Take ' + res, res });
      out.push({ id: 'cancel', label: '✖ Cancel the trade' });
      return out;
    }
    const r = this.realms[s];
    const villages = r.villages.length;
    if (this.canPay(s, COSTS.town)) r.villages.forEach((v, i) => { if (!v.town) out.push({ id: 'town:' + i, label: '🏰 Village ' + (i + 1) + ' → town', cost: COSTS.town }); });
    if (r.roads > 0 && villages < 6 && this.canPay(s, COSTS.village)) out.push({ id: 'village', label: '🏠 New village', cost: COSTS.village });
    const free = this.freeSlot(s);
    if (free) {
      this.market.forEach((k, i) => {
        if (this.canPay(s, CARDS[k].cost)) out.push({ id: 'buy:' + i, label: '🛒 ' + CARDS[k].name, cost: CARDS[k].cost, card: k });
      });
    }
    if (r.roads === 0 && villages < 6 && this.canPay(s, COSTS.road)) out.push({ id: 'road', label: '🛤️ Road', cost: COSTS.road });
    for (const res of RES) if (this.have(s, res) >= this.rate(s, res)) out.push({ id: 'give:' + res, label: 'Trade ' + this.rate(s, res) + ' ' + res, res, rate: this.rate(s, res) });
    out.push({ id: 'end', label: '✅ End turn' });
    return out;
  }

  onInput(slot, input) {
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'act' || typeof input.id !== 'string' || slot !== this.turn) return;
    const legal = this.actions().find((a) => a.id === input.id);
    if (!legal) return;
    this.apply(slot, input.id);
    this.ctx.update();
  }

  apply(s, id) {
    const r = this.realms[s];
    const [what, arg] = id.split(':');
    if (what === 'roll') return this.roll();
    if (what === 'pick') {
      this.gain(s, arg);
      this.phase = 'build';
      return;
    }
    if (what === 'end') return this.endTurn();
    if (what === 'give') {
      this.trading = arg;
      return;
    }
    if (what === 'cancel') {
      this.trading = null;
      return;
    }
    if (what === 'get') {
      const give = this.trading;
      this.pay(s, { [give]: this.rate(s, give) });
      this.gain(s, arg);
      this.trading = null;
      this.note({ ev: 'trade', slot: s, give, get: arg });
      return;
    }
    if (what === 'road') {
      this.pay(s, COSTS.road);
      r.roads++;
      this.note({ ev: 'road', slot: s });
    } else if (what === 'village') {
      this.pay(s, COSTS.village);
      r.roads--;
      // Two new lands from the wilds: random kinds and numbers.
      const lands = [0, 1].map(() => ({ res: RES[Math.floor(this.rng() * RES.length)], num: 1 + Math.floor(this.rng() * 6), stock: 1 }));
      r.villages.push({ town: false, lands, slots: [null] });
      this.note({ ev: 'village', slot: s });
    } else if (what === 'town') {
      const v = r.villages[Number(arg)];
      this.pay(s, COSTS.town);
      v.town = true;
      v.slots.push(null, null);
      this.note({ ev: 'town', slot: s, village: Number(arg) });
    } else if (what === 'buy') {
      const i = Number(arg);
      const kind = this.market[i];
      this.pay(s, CARDS[kind].cost);
      const free = this.freeSlot(s);
      free.v.slots[free.i] = kind;
      // (the market refills from the deck; when the deck's out, the gap stays)
      if (this.deck.length) this.market[i] = this.deck.shift();
      else this.market.splice(i, 1);
      this.note({ ev: 'buy', slot: s, card: kind });
      this.updateBanners();
    }
    this.checkWin();
  }

  // ---- views ----

  view() {
    return {
      phase: this.phase,
      turn: this.turn,
      round: this.round,
      maxRounds: MAX_ROUNDS,
      goal: this.goal,
      realms: this.realms.map((r, slot) => ({
        villages: r.villages,
        roads: r.roads,
        points: this.points(slot),
        strength: this.stat(slot, 'strength'),
        trade: this.stat(slot, 'trade'),
        held: Object.fromEntries(RES.map((res) => [res, this.have(slot, res)])),
      })),
      banners: this.banners,
      market: this.market,
      deckLeft: this.deck.length,
      dice: this.dice,
      trading: this.trading,
      log: this.log,
      // The moves on offer to whoever's turn it is (everything here is public).
      actions: this.actions(),
      cards: CARDS,
      costs: COSTS,
      timed: this.clock,
      timeLeftMs: this.phase !== 'over' && this.timer && this.due ? Math.max(0, this.due - this.ctx.now()) : 0,
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    return Object.assign(this.view(), { you: slot });
  }
}

export default {
  id: 'hex-island-duel',
  category: 'board',
  music: 'casual',
  name: 'Hex Island Duel',
  tagline: 'Build your own realm on the island: roll for resources, raise villages and towns, hire heroes and race to 7 points.',
  create: (ctx) => new HexIslandDuel(ctx),
};
