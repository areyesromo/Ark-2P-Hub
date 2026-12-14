// Outbreak: a co-op race to cure four diseases before they spread round the world.
//
// The map has 24 cities in four regions, each home to one strain (Teal, Amber, Violet, Crimson).
// A city holds up to 3 cubes of a strain; a 4th makes it break out instead, putting a cube in every
// neighbouring city (which can break out in turn, though no city twice in one chain). You lose if
// there are 8 outbreaks, if a strain's 16 cubes run out, or if the city cards run out when you
// have to draw. You win the moment all four strains are cured.
//
// You take turns. On your turn you have 4 actions, each one of:
//   drive to a neighbouring city;  fly to a city by playing its card;  charter a flight anywhere by
//   playing the card of the city you're in;  shuttle between two labs;  treat (take a cube off your
//   city, or all of that strain once it's cured);  build a lab (play your city's card);  cure a
//   strain at a lab by playing 5 cards of its colour;  give or take the card of the city you're both
//   in;  or end your actions early.
// Then you draw 2 city cards (hold 7 at most: throw away the rest) and the infection spreads: that
// many cities (2, then 3, then 4 as the epidemics come) get a cube each. An epidemic card in the
// draw speeds the spread, gives the bottom city of the infection pile 3 cubes, and puts the cities
// already hit back on top, so they get hit again.
//
// Player 1 is the Medic: treating takes every cube of the strain, and once a strain is cured the
// Medic clears it from any city just by being there (and stops it coming back there). Player 2 is
// the Scientist: a cure takes only 4 cards. A cured strain with no cubes left is wiped out: it never
// spreads again. Stars: a win is 3; a loss with 3 cures 2, with 2 cures 1.
//
// Everything is on the table (in the real thing you'd show each other your cards), so the TV and
// both phones see it all. The server lists the moves the player can make (`actions`).

import { settingOf } from './options.js';
import { CITIES, LINKS, STRAINS, START_CITY } from './outbreak-map.js';

export const RATES = [2, 2, 2, 3, 3, 4, 4];
export const CUBES = 16; // of each strain
export const MAX_OUTBREAKS = 8;
export const HAND = 7;
export const START_HAND = 4;
export const ACTIONS = 4;
export const EPIDEMICS = 4; // (5 or 6 in the setup)
export const MAX_LABS = 6;
export const EPIDEMIC = -1; // the epidemic card, in a draw pile of city indexes
export const ROLES = ['medic', 'scientist'];
export const TIMING = { turnMs: 90000 };

export class Outbreak {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const n = settingOf(ctx, 'epidemics', EPIDEMICS);
    this.epidemics = [4, 5, 6].includes(n) ? n : EPIDEMICS;
    this.clock = settingOf(ctx, 'timer', 'off') === 'timed';
    this.timer = null;
    this.firstNext = null;
  }

  start() {
    this.clearTimer();
    this.cubes = CITIES.map(() => [0, 0, 0, 0]);
    this.supply = [CUBES, CUBES, CUBES, CUBES];
    this.cured = [false, false, false, false];
    this.labs = [START_CITY];
    this.pos = [START_CITY, START_CITY];
    this.outbreaks = 0;
    this.rate = 0;
    this.lost = null; // why the game was lost
    this.news = []; // what the last turn's end brought: [{ kind, city, strain, n }]
    this.log = [];
    // The infection pile, and the first nine cities hit: three with 3 cubes, three with 2, three with 1.
    this.infectPile = this.shuffled(CITIES.map((_, i) => i));
    this.infectUsed = [];
    for (const n of [3, 3, 3, 2, 2, 2, 1, 1, 1]) {
      const c = this.infectPile.shift();
      this.infectUsed.push(c);
      this.infect(c, CITIES[c].strain, n, new Set());
    }
    // Two of each city card; deal 4 each, then hide one epidemic in each of the even piles left.
    const cards = this.shuffled([...CITIES.keys(), ...CITIES.keys()]);
    this.hands = [cards.splice(0, START_HAND), cards.splice(0, START_HAND)];
    const piles = [...Array(this.epidemics)].map(() => []);
    cards.forEach((c, i) => piles[i % this.epidemics].push(c));
    this.deck = piles.flatMap((p) => {
      p.splice(Math.floor(this.rng() * (p.length + 1)), 0, EPIDEMIC);
      return p;
    });
    this.discards = [];
    const first = this.firstNext === null ? (this.rng() < 0.5 ? 0 : 1) : this.firstNext;
    this.firstNext = 1 - first;
    this.turn = first;
    this.turnNo = 1;
    this.left = ACTIONS;
    this.discarder = null;
    this.then = null; // after a throw-away: 'act' (back to the turn) or 'infect' (on to the spread)
    this.phase = 'act';
    this.stars = 0;
    this.arm(TIMING.turnMs, 'timeUp');
  }

  shuffled(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---- the spread ----

  wiped(s) {
    return this.cured[s] && this.cubes.every((c) => !c[s]);
  }

  /** Is the Medic standing in this city, keeping a cured strain out? */
  guarded(city, s) {
    return this.cured[s] && this.pos[0] === city;
  }

  /** Put n cubes of a strain on a city; past 3 it breaks out instead. */
  infect(city, strainName, n, chain) {
    const s = STRAINS.indexOf(strainName);
    if (this.wiped(s) || this.guarded(city, s)) return;
    for (let k = 0; k < n && !this.lost; k++) {
      if (this.cubes[city][s] >= 3) {
        this.outbreak(city, s, chain);
        return;
      }
      if (!this.supply[s]) {
        this.lose('cubes', s);
        return;
      }
      this.cubes[city][s]++;
      this.supply[s]--;
    }
  }

  outbreak(city, s, chain) {
    if (chain.has(city)) return;
    chain.add(city);
    this.outbreaks++;
    this.news.push({ kind: 'outbreak', city, strain: s });
    if (this.outbreaks >= MAX_OUTBREAKS) {
      this.lose('outbreaks', s);
      return;
    }
    for (const n of LINKS[city]) if (!chain.has(n)) this.infect(n, STRAINS[s], 1, chain);
  }

  lose(why, s) {
    if (this.lost) return;
    this.lost = { why, strain: s };
  }

  // ---- what the player can do ----

  need(slot) {
    return ROLES[slot] === 'scientist' ? 4 : 5;
  }

  actions() {
    if (this.phase === 'discard') return this.hands[this.discarder].map((c, i) => ({ id: 'drop:' + i, card: c }));
    if (this.phase !== 'act') return [];
    const s = this.turn;
    const at = this.pos[s];
    const hand = this.hands[s];
    const out = [];
    for (const n of LINKS[at]) out.push({ id: 'drive:' + n });
    if (this.labs.includes(at)) for (const l of this.labs) if (l !== at) out.push({ id: 'shuttle:' + l });
    for (const c of new Set(hand)) if (c !== at && !LINKS[at].includes(c)) out.push({ id: 'fly:' + c });
    if (hand.includes(at)) {
      for (let c = 0; c < CITIES.length; c++) if (c !== at && !LINKS[at].includes(c) && !hand.includes(c)) out.push({ id: 'charter:' + c });
    }
    this.cubes[at].forEach((n, k) => { if (n) out.push({ id: 'treat:' + k }); });
    if (hand.includes(at) && !this.labs.includes(at) && this.labs.length < MAX_LABS) out.push({ id: 'lab' });
    if (this.labs.includes(at)) {
      STRAINS.forEach((name, k) => {
        if (!this.cured[k] && hand.filter((c) => CITIES[c].strain === name).length >= this.need(s)) out.push({ id: 'cure:' + k });
      });
    }
    if (this.pos[1 - s] === at) {
      if (hand.includes(at)) out.push({ id: 'give' });
      if (this.hands[1 - s].includes(at)) out.push({ id: 'take' });
    }
    out.push({ id: 'pass' });
    return out;
  }

  apply(s, id) {
    const [kind, arg] = id.split(':');
    const n = Number(arg);
    const hand = this.hands[s];
    const play = (c) => {
      hand.splice(hand.indexOf(c), 1);
      this.discards.push(c);
    };
    if (this.phase === 'discard') {
      const c = this.hands[this.discarder].splice(n, 1)[0];
      this.discards.push(c);
      if (this.hands[this.discarder].length <= HAND) this.afterDiscard();
      return;
    }
    switch (kind) {
      case 'drive':
      case 'shuttle':
        this.moveTo(s, n);
        break;
      case 'fly':
        play(n);
        this.moveTo(s, n);
        break;
      case 'charter':
        play(this.pos[s]);
        this.moveTo(s, n);
        break;
      case 'treat': {
        const at = this.pos[s];
        const take = ROLES[s] === 'medic' || this.cured[n] ? this.cubes[at][n] : 1;
        this.cubes[at][n] -= take;
        this.supply[n] += take;
        break;
      }
      case 'lab':
        play(this.pos[s]);
        this.labs.push(this.pos[s]);
        break;
      case 'cure': {
        // Play the cards of that strain you'd miss least: any spare beyond what's needed stays.
        const name = STRAINS[n];
        for (let k = 0; k < this.need(s); k++) play(hand.find((c) => CITIES[c].strain === name));
        this.cured[n] = true;
        this.say({ kind: 'cure', who: s, strain: n });
        this.medicSweep();
        if (this.cured.every(Boolean)) return this.finish();
        break;
      }
      case 'give':
      case 'take': {
        const from = kind === 'give' ? s : 1 - s;
        const c = this.pos[s];
        this.hands[from].splice(this.hands[from].indexOf(c), 1);
        this.hands[1 - from].push(c);
        break;
      }
      case 'pass':
        this.left = 1;
        break;
      default:
        return;
    }
    this.left--;
    // Taking a card can put someone over 7: they throw away first.
    for (const p of [s, 1 - s]) {
      if (this.hands[p].length > HAND) {
        this.discarder = p;
        this.then = this.left ? 'act' : 'draw';
        this.phase = 'discard';
        return;
      }
    }
    if (!this.left) this.endActions();
  }

  moveTo(s, city) {
    this.pos[s] = city;
    this.medicSweep();
  }

  /** The Medic clears every cured strain from the city it stands in. */
  medicSweep() {
    const at = this.pos[0];
    this.cured.forEach((c, k) => {
      if (c && this.cubes[at][k]) {
        this.supply[k] += this.cubes[at][k];
        this.cubes[at][k] = 0;
      }
    });
  }

  say(line) {
    this.log = [...this.log.slice(-7), line];
  }

  // ---- the end of a turn ----

  endActions() {
    this.news = [];
    this.drawCards();
  }

  drawCards() {
    const s = this.turn;
    for (let k = 0; k < 2; k++) {
      if (!this.deck.length) {
        this.lose('cards');
        return this.finish();
      }
      const c = this.deck.shift();
      if (c === EPIDEMIC) this.epidemic();
      else {
        this.hands[s].push(c);
        this.news.push({ kind: 'draw', city: c, who: s });
      }
      if (this.lost) return this.finish();
    }
    if (this.hands[s].length > HAND) {
      this.discarder = s;
      this.then = 'infect';
      this.phase = 'discard';
      this.arm(TIMING.turnMs, 'timeUp');
      return;
    }
    this.spread();
  }

  epidemic() {
    this.rate = Math.min(RATES.length - 1, this.rate + 1);
    if (!this.infectPile.length) {
      this.infectPile = this.shuffled(this.infectUsed);
      this.infectUsed = [];
    }
    const c = this.infectPile.pop();
    this.news.push({ kind: 'epidemic', city: c, strain: STRAINS.indexOf(CITIES[c].strain) });
    this.infect(c, CITIES[c].strain, 3, new Set());
    this.infectUsed.push(c);
    // The cities already hit go back on top, shuffled: they'll come up again soon.
    this.infectPile = [...this.shuffled(this.infectUsed), ...this.infectPile];
    this.infectUsed = [];
  }

  spread() {
    for (let k = 0; k < RATES[this.rate] && !this.lost; k++) {
      if (!this.infectPile.length) {
        this.infectPile = this.shuffled(this.infectUsed);
        this.infectUsed = [];
      }
      const c = this.infectPile.shift();
      this.infectUsed.push(c);
      const before = this.cubes[c].slice();
      this.infect(c, CITIES[c].strain, 1, new Set());
      const s = STRAINS.indexOf(CITIES[c].strain);
      this.news.push({ kind: 'infect', city: c, strain: s, held: before[s] === this.cubes[c][s] && !this.news.some((x) => x.kind === 'outbreak' && x.city === c) });
    }
    if (this.lost) return this.finish();
    this.turn = 1 - this.turn;
    this.turnNo++;
    this.left = ACTIONS;
    this.phase = 'act';
    this.arm(TIMING.turnMs, 'timeUp');
  }

  afterDiscard() {
    const then = this.then;
    this.discarder = null;
    this.then = null;
    if (then === 'act') {
      this.phase = 'act';
      return;
    }
    if (then === 'draw') {
      this.phase = 'act';
      return this.endActions();
    }
    this.spread();
  }

  finish() {
    this.phase = 'over';
    const cures = this.cured.filter(Boolean).length;
    this.won = !this.lost;
    this.stars = this.won ? 3 : cures >= 3 ? 2 : cures === 2 ? 1 : 0;
    this.clearTimer();
    this.after = null;
  }

  /** Out of time: the turn's actions end (or the throw-away takes the card it can spare most). */
  timeUp() {
    if (this.phase === 'act') {
      this.left = 1;
      this.apply(this.turn, 'pass');
    } else if (this.phase === 'discard') {
      while (this.phase === 'discard') this.apply(this.discarder, 'drop:' + this.spare(this.discarder));
    }
    this.ctx.update();
  }

  /** The card a hand can best spare: one of the strain it holds fewest of (a cured strain first). */
  spare(s) {
    const hand = this.hands[s];
    const count = (c) => (this.cured[STRAINS.indexOf(CITIES[c].strain)] ? -1 : hand.filter((d) => CITIES[d].strain === CITIES[c].strain).length);
    let best = 0;
    hand.forEach((c, i) => { if (count(c) < count(hand[best])) best = i; });
    return best;
  }

  // ---- input ----

  onInput(slot, input) {
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'act' || typeof input.id !== 'string' || this.phase === 'over') return;
    const who = this.phase === 'discard' ? this.discarder : this.turn;
    if (slot !== who || !this.actions().some((a) => a.id === input.id)) return;
    const turn = this.turnNo;
    const phase = this.phase;
    this.apply(slot, input.id);
    // A new turn or a throw-away starts its own clock (arm sends the update); otherwise send it now.
    if (this.phase !== 'over' && (this.turnNo !== turn || this.phase !== phase)) this.arm(TIMING.turnMs, 'timeUp');
    else this.ctx.update();
  }

  // ---- timers ----

  arm(ms, then) {
    this.clearTimer();
    this.after = then;
    this.due = null;
    if (this.clock) {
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
    if (this.phase === 'over' || !this.after || !this.clock) return;
    const ms = Math.max(0, (this.due || this.ctx.now()) + downMs - this.ctx.now());
    this.due = this.ctx.now() + ms;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  // ---- views ----

  view() {
    return {
      phase: this.phase,
      turn: this.turn,
      turnNo: this.turnNo,
      left: this.left,
      roles: ROLES,
      pos: this.pos.slice(),
      hands: this.hands.map((h) => h.slice()),
      cubes: this.cubes.map((c) => c.slice()),
      supply: this.supply.slice(),
      cured: this.cured.slice(),
      wiped: STRAINS.map((_, k) => this.wiped(k)),
      labs: this.labs.slice(),
      outbreaks: this.outbreaks,
      maxOutbreaks: MAX_OUTBREAKS,
      rate: RATES[this.rate],
      epidemicsLeft: this.deck.filter((c) => c === EPIDEMIC).length,
      epidemics: this.epidemics,
      deckLeft: this.deck.length,
      infectUsed: this.infectUsed.slice(),
      discarder: this.discarder,
      news: this.news,
      log: this.log,
      actions: this.actions(),
      timed: this.clock,
      timeLeftMs: this.due ? Math.max(0, this.due - this.ctx.now()) : 0,
      lost: this.lost,
      won: !!this.won && this.phase === 'over',
      // For the room's history (a co-op game: the team's stars).
      stars: this.phase === 'over' ? this.stars : 0,
      maxStars: 3,
      winner: null,
    };
  }

  hostView() {
    return { ...this.view(), players: this.ctx.players };
  }

  playerView(slot) {
    return { ...this.view(), you: slot };
  }
}

export default {
  id: 'outbreak',
  name: 'Outbreak',
  tagline: 'Co-op: travel the world treating four spreading diseases, and find all four cures before they break out.',
  category: 'casual',
  music: 'thinking',
  create: (ctx) => new Outbreak(ctx),
};
