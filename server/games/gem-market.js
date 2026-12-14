// Gem Market: collect gem chips and buy cards. Every card you own is a gem of its colour for good
// (a discount on every later card), and the better ones carry points. Five colours of chips (four
// of each for two players) and five gold wilds.
//   - On your turn do one thing: take three chips of different colours, take two of one colour (if
//     four of it are left), reserve a card (into your hand, up to three, and take a gold), or buy a
//     card from the table or your hand (your cards' gems first, then chips, gold for any colour).
//   - Hold ten chips at most: give back the rest.
//   - A patron visits whoever first owns the cards they ask for: 3 points.
//   - First to 15 points (or 10) ends it once the round is done: most points wins, then fewer cards.
//   - Nothing you can do? Pass.

import { settingOf } from './options.js';

export const COLOURS = ['r', 'b', 'g', 'w', 'k']; // ruby, sapphire, emerald, diamond, onyx
export const GOLD = 'gold';
export const CHIPS = 4; // of each colour, for two
export const GOLDS = 5;
export const MAX_CHIPS = 10;
export const MAX_RESERVED = 3;
export const ROW = 4;
export const MAX_TURNS = 200;
export const TIMING = { turnMs: 45000, playedMs: 900 };

// The cards, by tier: for each colour, cost patterns over the other four colours (o1..o4, counted
// round from it) and itself (s). Our own set: the same shape for every colour.
const PATTERNS = [
  [
    [{ o1: 1, o2: 1, o3: 1, o4: 1 }, 0], [{ o1: 1, o2: 1, o3: 2, o4: 1 }, 0], [{ o1: 2, o3: 2 }, 0],
    [{ o2: 2, o4: 1 }, 0], [{ o3: 3 }, 0], [{ o1: 1, o4: 3, s: 1 }, 0], [{ o2: 1, o3: 2, o4: 2 }, 0], [{ o4: 4 }, 1],
  ],
  [
    [{ o1: 2, o2: 2, o3: 3 }, 1], [{ o2: 3, o4: 2, s: 2 }, 1], [{ o1: 4, o3: 1, o4: 2 }, 2],
    [{ o3: 5 }, 2], [{ o2: 5, o4: 3 }, 2], [{ s: 6 }, 3],
  ],
  [
    [{ o1: 3, o2: 3, o3: 5, o4: 3 }, 3], [{ o4: 7 }, 4], [{ o3: 6, o4: 3, s: 3 }, 4], [{ o4: 7, s: 3 }, 5],
  ],
];
export const CARDS = (() => {
  const out = [];
  PATTERNS.forEach((pats, tier) => {
    COLOURS.forEach((colour, ci) => {
      pats.forEach(([pat, points]) => {
        const cost = {};
        for (const [k, n] of Object.entries(pat)) cost[k === 's' ? colour : COLOURS[(ci + Number(k[1])) % 5]] = n;
        out.push({ id: out.length, tier, colour, points, cost });
      });
    });
  });
  return out;
})();
// Patrons: two colours of four cards each, or three of three.
export const PATRONS = (() => {
  const out = [];
  COLOURS.forEach((c, i) => out.push({ id: out.length, need: { [c]: 4, [COLOURS[(i + 1) % 5]]: 4 } }));
  COLOURS.forEach((c, i) => out.push({ id: out.length, need: { [c]: 3, [COLOURS[(i + 2) % 5]]: 3, [COLOURS[(i + 4) % 5]]: 3 } }));
  return out;
})();
export const PATRON_POINTS = 3;

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const count = (o) => Object.values(o).reduce((t, n) => t + n, 0);

/** What player p pays for card c: { pay: chips by colour, gold } or null if they can't. */
export function priceFor(p, c) {
  const pay = {};
  let gold = 0;
  for (const [col, n] of Object.entries(c.cost)) {
    const owe = Math.max(0, n - (p.gems[col] || 0));
    const have = p.chips[col] || 0;
    pay[col] = Math.min(owe, have);
    gold += owe - pay[col];
  }
  return gold <= (p.chips[GOLD] || 0) ? { pay, gold } : null;
}

export class GemMarket {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.target = settingOf(ctx, 'target', 15);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
    this.starter = 1;
  }

  start() {
    this.clearTimer();
    this.starter = 1 - this.starter;
    this.supply = Object.fromEntries([...COLOURS.map((c) => [c, CHIPS]), [GOLD, GOLDS]]);
    this.decks = [0, 1, 2].map((t) => shuffle(CARDS.filter((c) => c.tier === t).map((c) => c.id), this.rng));
    this.rows = this.decks.map((d) => d.splice(-ROW));
    this.patrons = shuffle(PATRONS.map((p) => p.id), this.rng).slice(0, 3);
    const blank = () => Object.fromEntries(COLOURS.map((c) => [c, 0]));
    this.players = [0, 1].map(() => ({ chips: { ...blank(), [GOLD]: 0 }, gems: blank(), cards: [], reserved: [], patrons: [], points: 0 }));
    this.turn = this.starter;
    this.lastRound = false;
    this.turns = 0;
    this.winner = null;
    this.lastMove = null;
    this.n = 0;
    this.beginTurn();
  }

  beginTurn() {
    this.phase = 'play';
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  /** Out of time: take what chips it can (or nothing), give back any over ten. */
  turnTimeUp() {
    const s = this.turn;
    if (this.phase === 'return') return this.giveBack(s, this.autoReturn(s), true);
    const gems = COLOURS.filter((c) => this.supply[c] > 0).slice(0, 3);
    if (gems.length) this.take(s, gems, true);
    else {
      this.log({ by: s, kind: 'pass', late: true });
      this.endTurn(s);
    }
  }

  /** The chips to give back when out of time: the colours it holds most of, gold last. */
  autoReturn(s) {
    const left = { ...this.players[s].chips };
    const out = [];
    for (let k = count(left) - MAX_CHIPS; k > 0; k--) {
      const c = [...COLOURS, GOLD].sort((a, b) => left[b] - left[a] || (a === GOLD) - (b === GOLD))[0];
      left[c]--;
      out.push(c);
    }
    return out;
  }

  log(move) {
    this.lastMove = { ...move, n: ++this.n };
  }

  take(s, gems, late) {
    const p = this.players[s];
    for (const c of gems) {
      this.supply[c]--;
      p.chips[c]++;
    }
    this.log({ by: s, kind: 'take', gems, late: !!late });
    this.afterAction(s);
  }

  cardAt(s, where) {
    if (where.reserved !== undefined) return this.players[s].reserved[where.reserved];
    return this.rows[where.tier][where.slot];
  }

  /** Fill the gap a card left on the table. */
  refill(tier, slot) {
    if (this.decks[tier].length) this.rows[tier][slot] = this.decks[tier].pop();
    else this.rows[tier].splice(slot, 1);
  }

  reserve(s, tier, slot) {
    const p = this.players[s];
    let id;
    let open = true;
    if (slot === -1) {
      id = this.decks[tier].pop();
      open = false;
    } else {
      id = this.rows[tier][slot];
      this.refill(tier, slot);
    }
    p.reserved.push({ id, open });
    const gold = this.supply[GOLD] > 0;
    if (gold) { this.supply[GOLD]--; p.chips[GOLD]++; }
    this.log({ by: s, kind: 'reserve', card: open ? id : null, tier, gold });
    this.afterAction(s);
  }

  buy(s, where) {
    const p = this.players[s];
    const id = where.reserved !== undefined ? p.reserved[where.reserved].id : this.rows[where.tier][where.slot];
    const c = CARDS[id];
    const price = priceFor(p, c);
    if (!price) return;
    for (const [col, n] of Object.entries(price.pay)) { p.chips[col] -= n; this.supply[col] += n; }
    p.chips[GOLD] -= price.gold;
    this.supply[GOLD] += price.gold;
    if (where.reserved !== undefined) p.reserved.splice(where.reserved, 1);
    else this.refill(where.tier, where.slot);
    p.cards.push(id);
    p.gems[c.colour]++;
    p.points += c.points;
    this.log({ by: s, kind: 'buy', card: id, fromHand: where.reserved !== undefined });
    this.afterAction(s);
  }

  afterAction(s) {
    if (count(this.players[s].chips) > MAX_CHIPS) {
      this.phase = 'return';
      this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
      return this.arm(TIMING.turnMs, 'turnTimeUp');
    }
    this.endTurn(s);
  }

  giveBack(s, gems, late) {
    const p = this.players[s];
    for (const c of gems) { p.chips[c]--; this.supply[c]++; }
    this.lastMove = { ...this.lastMove, returned: gems, late: this.lastMove.late || !!late };
    this.endTurn(s);
  }

  endTurn(s) {
    const p = this.players[s];
    // A patron visits (one a turn).
    const k = this.patrons.findIndex((id) => Object.entries(PATRONS[id].need).every(([c, n]) => p.gems[c] >= n));
    if (k >= 0) {
      const id = this.patrons.splice(k, 1)[0];
      p.patrons.push(id);
      p.points += PATRON_POINTS;
      this.lastMove = { ...this.lastMove, patron: id };
    }
    if (p.points >= this.target) this.lastRound = true;
    // The round ends when the one who didn't start has had their turn.
    if (this.lastRound && s !== this.starter) return this.finish();
    // A game that goes nowhere ends after MAX_TURNS.
    if (++this.turns >= MAX_TURNS) return this.finish();
    this.turn = 1 - s;
    this.phase = 'played';
    this.deadline = null;
    this.arm(TIMING.playedMs, 'beginTurn');
  }

  finish() {
    this.clearTimer();
    this.deadline = null;
    const [a, b] = this.players;
    if (a.points !== b.points) this.winner = a.points > b.points ? 0 : 1;
    else if (a.cards.length !== b.cards.length) this.winner = a.cards.length < b.cards.length ? 0 : 1;
    else this.winner = 1 - this.starter; // (still level: the one who didn't start)
    this.phase = 'over';
    this.turn = null;
    this.ctx.update();
  }

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.due = null;
    // (The deadline is set before the update goes out, so the screens get the new time left.)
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

  /** Is `where` a card on the table ({tier, slot}) or in s's hand ({reserved})? */
  validWhere(s, w, deckOk) {
    if (!w || typeof w !== 'object') return false;
    if (w.reserved !== undefined) return Number.isInteger(w.reserved) && w.reserved >= 0 && w.reserved < this.players[s].reserved.length;
    if (!Number.isInteger(w.tier) || w.tier < 0 || w.tier > 2 || !Number.isInteger(w.slot)) return false;
    if (w.slot === -1) return deckOk && this.decks[w.tier].length > 0;
    return w.slot >= 0 && w.slot < this.rows[w.tier].length;
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (slot !== this.turn) return;
    const p = this.players[slot];
    if (this.phase === 'return') {
      const g = input.gems;
      if (input.type !== 'return' || !Array.isArray(g) || g.length !== count(p.chips) - MAX_CHIPS) return;
      const need = Object.create(null);
      for (const c of g) {
        if (c !== GOLD && !COLOURS.includes(c)) return;
        need[c] = (need[c] || 0) + 1;
      }
      if (Object.entries(need).some(([c, n]) => p.chips[c] < n)) return;
      return this.giveBack(slot, g);
    }
    if (this.phase !== 'play') return;
    if (input.type === 'pass') {
      this.log({ by: slot, kind: 'pass' });
      return this.endTurn(slot);
    }
    if (input.type === 'take') {
      const g = input.gems;
      if (!Array.isArray(g) || !g.length || g.length > 3 || !g.every((c) => COLOURS.includes(c))) return;
      const distinct = new Set(g).size === g.length;
      const pair = g.length === 2 && g[0] === g[1];
      if (pair ? this.supply[g[0]] < 4 : !distinct || g.some((c) => this.supply[c] < 1)) return;
      return this.take(slot, g);
    }
    if (input.type === 'reserve') {
      if (p.reserved.length >= MAX_RESERVED || !this.validWhere(slot, input, true) || input.reserved !== undefined) return;
      return this.reserve(slot, input.tier, input.slot);
    }
    if (input.type === 'buy') {
      if (!this.validWhere(slot, input, false)) return;
      const w = input.reserved !== undefined ? { reserved: input.reserved } : { tier: input.tier, slot: input.slot };
      return this.buy(slot, w);
    }
  }

  view(viewer) {
    return {
      phase: this.phase,
      n: this.n,
      supply: this.supply,
      rows: this.rows,
      decks: this.decks.map((d) => d.length),
      patrons: this.patrons,
      seats: this.players.map((p, s) => ({
        chips: p.chips,
        gems: p.gems,
        cards: p.cards.length,
        points: p.points,
        patrons: p.patrons,
        // Your own hand in full; theirs shows the cards they took off the table.
        reserved: p.reserved.map((r) => (s === viewer || r.open ? r.id : null)),
      })),
      turn: this.turn,
      starter: this.starter,
      lastRound: this.lastRound,
      lastMove: this.lastMove,
      target: this.target,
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
  id: 'gem-market',
  category: 'board',
  phoneOnly: true, // (your reserved cards are secret)
  handheld: true,
  music: 'thinking',
  name: 'Gem Market',
  tagline: 'Collect gem chips, buy the cards that make every later one cheaper, and win the patrons over. First to 15.',
  create: (ctx) => new GemMarket(ctx),
};
