// Property Tycoon: roll round the board, buy streets, build houses and charge rent. Bankrupt the
// other player, or be the richer one when the rounds run out.
//
// You each start on Start with 1500. On your turn you roll two dice and move; passing Start pays
// you 200. Landing on:
//   a street, station or works nobody owns: buy it at its price, or leave it.
//   one the other player owns: pay rent. A street's rent doubles when they own its whole colour set
//   (and nothing in it is mortgaged), and goes up a lot with houses (1 to 4, then a hotel).
//   A station's rent is 25, 50, 100 or 200 for the 1 to 4 stations they own; a works charges
//   4 times the dice (10 times with both).
//   Luck or Fortune: take the card and do what it says.  A tax: pay it.  Go to Jail: go there.
// Doubles roll again; a third double in a row sends you to Jail. In Jail you try for doubles on
// each turn (three tries), pay 50 to get out, or use a Get out of Jail free card.
// At any point on your turn you can build a house on a street of a whole set (evenly: no street of
// the set more than one house ahead), sell houses back for half, mortgage a street with no houses
// in its set for half its price (no rent while mortgaged), or pay it off for that plus 10%.
// There's no haggling, but there is the buy-out: if you own every other street of a set, you can buy
// the last one from the other player for twice its price (as long as it isn't mortgaged).
// Owe more than you have and you must sell and mortgage to pay; if even that isn't enough, you're
// bankrupt and the other player wins. With a round limit (40 or 25; otherwise 200), after the last round
// the player worth more (cash, what they own at its price, half for mortgaged, and their houses)
// wins. With the timer on, a turn is 60 seconds: when it runs out, the game rolls, leaves an
// unowned street, raises what's owed and ends the turn.
//
// Everything is on the table, so both phones and the TV see it all. The server lists the moves the
// player can make (`actions`), and phones and controllers pick from that list.

import { settingOf } from './options.js';
import { SPACES, GROUPS, SETS, OWNABLE, JAIL, GO_MONEY, JAIL_FINE, LUCK, FORTUNE } from './property-tycoon-board.js';

export const START_CASH = 1500;
export const TIMING = { turnMs: 60000 };
export const ROUNDS = 0; // no limit: play until someone goes bust
export const MAX_ROUNDS = 200; // (even then, after 200 rounds the richer wins)

export class PropertyTycoon {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const rounds = settingOf(ctx, 'rounds', ROUNDS);
    this.maxRounds = [0, 40, 25].includes(rounds) ? rounds : ROUNDS;
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
    this.firstNext = null;
  }

  start() {
    this.pos = [0, 0];
    this.cash = [START_CASH, START_CASH];
    this.owner = SPACES.map(() => null);
    this.houses = SPACES.map(() => 0); // 5 is a hotel
    this.mortgaged = SPACES.map(() => false);
    this.inJail = [false, false];
    this.jailTries = [0, 0];
    this.freeCards = [0, 0];
    this.luck = this.shuffled(LUCK.length);
    this.fortune = this.shuffled(FORTUNE.length);
    const first = this.firstNext === null ? (this.rng() < 0.5 ? 0 : 1) : this.firstNext;
    this.firstNext = 1 - first;
    this.starter = first;
    this.turn = first;
    this.round = 1;
    this.doubles = 0;
    this.dice = null;
    this.card = null; // the last card taken: { deck, i }
    this.resume = null; // where a turn goes back to once a debt is paid
    this.log = [];
    this.winner = null;
    this.reason = null;
    this.phase = 'roll';
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  shuffled(n) {
    const list = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // ---- what's owned ----

  /** Whether a player owns every street of a set. */
  ownsSet(s, group) {
    return SETS[group].every((i) => this.owner[i] === s);
  }

  /** The rent for landing on space i (dice for the works; double for a card's station trip). */
  rent(i, diceTotal, double = false) {
    const sp = SPACES[i];
    const o = this.owner[i];
    if (o === null || this.mortgaged[i]) return 0;
    let r = 0;
    if (sp.kind === 'street') {
      if (this.houses[i]) r = sp.rent[this.houses[i]];
      else r = sp.rent[0] * (this.ownsSet(o, sp.group) && SETS[sp.group].every((j) => !this.mortgaged[j]) ? 2 : 1);
    } else if (sp.kind === 'station') {
      const n = OWNABLE.filter((j) => SPACES[j].kind === 'station' && this.owner[j] === o).length;
      r = 25 * 2 ** (n - 1);
    } else if (sp.kind === 'works') {
      const n = OWNABLE.filter((j) => SPACES[j].kind === 'works' && this.owner[j] === o).length;
      r = diceTotal * (n === 2 ? 10 : 4);
    }
    return double ? r * 2 : r;
  }

  canBuild(s, i) {
    const sp = SPACES[i];
    if (sp.kind !== 'street' || this.owner[i] !== s || this.houses[i] >= 5) return false;
    const set = SETS[sp.group];
    if (!this.ownsSet(s, sp.group) || set.some((j) => this.mortgaged[j])) return false;
    return this.houses[i] <= Math.min(...set.map((j) => this.houses[j])) && this.cash[s] >= GROUPS[sp.group].house;
  }

  canSell(s, i) {
    const sp = SPACES[i];
    if (sp.kind !== 'street' || this.owner[i] !== s || !this.houses[i]) return false;
    return this.houses[i] >= Math.max(...SETS[sp.group].map((j) => this.houses[j]));
  }

  canMortgage(s, i) {
    if (this.owner[i] !== s || this.mortgaged[i]) return false;
    const sp = SPACES[i];
    return sp.kind !== 'street' || SETS[sp.group].every((j) => !this.houses[j]);
  }

  /** Whether a player may buy street i out from the other player (they own the rest of its set). */
  canBuyOut(s, i) {
    const sp = SPACES[i];
    if (sp.kind !== 'street' || this.owner[i] !== 1 - s || this.mortgaged[i] || this.houses[i]) return false;
    return SETS[sp.group].every((j) => j === i || this.owner[j] === s) && this.cash[s] >= sp.price * 2;
  }

  payOff(i) {
    return Math.ceil((SPACES[i].price / 2) * 1.1);
  }

  /** All a player could raise by selling every house and mortgaging everything. */
  raisable(s) {
    let n = 0;
    for (const i of OWNABLE) {
      if (this.owner[i] !== s) continue;
      if (this.houses[i]) n += (this.houses[i] * GROUPS[SPACES[i].group].house) / 2;
      if (!this.mortgaged[i]) n += SPACES[i].price / 2;
    }
    return n;
  }

  /** What a player is worth: cash, what they own at its price (half if mortgaged), houses at cost. */
  worth(s) {
    let n = this.cash[s];
    for (const i of OWNABLE) {
      if (this.owner[i] !== s) continue;
      n += this.mortgaged[i] ? SPACES[i].price / 2 : SPACES[i].price;
      if (this.houses[i]) n += this.houses[i] * GROUPS[SPACES[i].group].house;
    }
    return n;
  }

  // ---- the moves ----

  /** Building, selling and mortgaging, open at any point of your turn (only selling and mortgaging when in debt). */
  manage(s, debt = false) {
    const out = [];
    for (const i of OWNABLE) {
      if (this.owner[i] !== s) continue;
      if (!debt && this.canBuild(s, i)) out.push({ id: 'build:' + i });
      if (this.canSell(s, i)) out.push({ id: 'sell:' + i });
      if (this.canMortgage(s, i)) out.push({ id: 'mortgage:' + i });
      if (!debt && this.mortgaged[i] && this.cash[s] >= this.payOff(i)) out.push({ id: 'unmortgage:' + i });
    }
    if (!debt) for (const i of OWNABLE) if (this.canBuyOut(s, i)) out.push({ id: 'buyout:' + i });
    return out;
  }

  actions() {
    const s = this.turn;
    if (this.phase === 'over') return [];
    if (this.phase === 'debt') return this.manage(s, true);
    const out = [];
    if (this.phase === 'roll') {
      if (this.inJail[s]) {
        if (this.freeCards[s]) out.push({ id: 'free' });
        if (this.cash[s] >= JAIL_FINE) out.push({ id: 'fine' });
      }
      out.push({ id: 'roll' });
    } else if (this.phase === 'buy') {
      if (this.cash[s] >= SPACES[this.pos[s]].price) out.push({ id: 'buy' });
      out.push({ id: 'pass' });
    } else if (this.phase === 'done') {
      out.push({ id: 'end' });
    }
    return out.concat(this.manage(s));
  }

  apply(s, id) {
    const [what, a] = id.split(':');
    const i = Number(a);
    if (what === 'roll') return this.roll(s);
    if (what === 'free' || what === 'fine') {
      if (what === 'free') this.freeCards[s]--;
      else this.cash[s] -= JAIL_FINE;
      this.inJail[s] = false;
      this.jailTries[s] = 0;
      this.note({ ev: what, slot: s });
      return;
    }
    if (what === 'buy') {
      const p = this.pos[s];
      this.cash[s] -= SPACES[p].price;
      this.owner[p] = s;
      this.note({ ev: 'buy', slot: s, space: p });
      return this.afterMove(s);
    }
    if (what === 'pass') return this.afterMove(s);
    if (what === 'end') return this.endTurn();
    if (what === 'build') {
      this.cash[s] -= GROUPS[SPACES[i].group].house;
      this.houses[i]++;
      this.note({ ev: 'build', slot: s, space: i, n: this.houses[i] });
    } else if (what === 'sell') {
      this.cash[s] += GROUPS[SPACES[i].group].house / 2;
      this.houses[i]--;
      this.note({ ev: 'sell', slot: s, space: i });
    } else if (what === 'mortgage') {
      this.cash[s] += SPACES[i].price / 2;
      this.mortgaged[i] = true;
      this.note({ ev: 'mortgage', slot: s, space: i });
    } else if (what === 'buyout') {
      this.cash[s] -= SPACES[i].price * 2;
      this.cash[1 - s] += SPACES[i].price * 2;
      this.owner[i] = s;
      this.note({ ev: 'buyout', slot: s, space: i, n: SPACES[i].price * 2 });
    } else if (what === 'unmortgage') {
      this.cash[s] -= this.payOff(i);
      this.mortgaged[i] = false;
      this.note({ ev: 'unmortgage', slot: s, space: i });
    }
    // Out of debt: on with the turn.
    if (this.phase === 'debt' && this.cash[s] >= 0) {
      const then = this.resume;
      this.resume = null;
      if (then === 'jailmove') this.move(s, this.dice.n); // (a jail fine paid off: now the move)
      else this.afterMove(s);
    }
  }

  roll(s) {
    const d = [1 + Math.floor(this.rng() * 6), 1 + Math.floor(this.rng() * 6)];
    const double = d[0] === d[1];
    this.dice = { d, n: d[0] + d[1], double };
    this.card = null;
    if (this.inJail[s]) {
      if (double) {
        this.inJail[s] = false;
        this.jailTries[s] = 0;
        this.doubles = -1; // out on a double: no roll again
      } else if (++this.jailTries[s] >= 3) {
        // Third miss: pay the fine and go.
        this.inJail[s] = false;
        this.jailTries[s] = 0;
        this.note({ ev: 'fine', slot: s });
        if (this.charge(s, JAIL_FINE, null, 'move')) return;
      } else {
        this.phase = 'done';
        return;
      }
    } else if (double && ++this.doubles >= 3) {
      this.note({ ev: 'speeding', slot: s });
      return this.toJail(s);
    }
    this.move(s, this.dice.n);
  }

  /** Move forward n spaces (paying 200 for passing Start), then see what's there. */
  move(s, n) {
    const to = (this.pos[s] + n) % 40;
    if (to < this.pos[s]) this.cash[s] += GO_MONEY;
    this.pos[s] = to;
    this.land(s);
  }

  /** Go straight to a space (forward, so passing Start pays). */
  goTo(s, to, double = false) {
    if (to < this.pos[s]) this.cash[s] += GO_MONEY;
    this.pos[s] = to;
    this.land(s, double);
  }

  toJail(s) {
    this.pos[s] = JAIL;
    this.inJail[s] = true;
    this.jailTries[s] = 0;
    this.doubles = 0;
    this.note({ ev: 'jail', slot: s });
    this.phase = 'done';
  }

  land(s, double = false) {
    const p = this.pos[s];
    const sp = SPACES[p];
    if (sp.price) {
      const o = this.owner[p];
      if (o === null) {
        this.phase = 'buy';
        return;
      }
      if (o !== s) {
        const r = this.rent(p, this.dice ? this.dice.n : 7, double);
        if (r) {
          this.note({ ev: 'rent', slot: s, space: p, n: r });
          if (this.charge(s, r, o)) return;
        }
      }
    } else if (sp.kind === 'tax') {
      this.note({ ev: 'tax', slot: s, n: sp.amount });
      if (this.charge(s, sp.amount, null)) return;
    } else if (sp.kind === 'gotojail') {
      return this.toJail(s);
    } else if (sp.kind === 'luck' || sp.kind === 'fortune') {
      return this.takeCard(s, sp.kind);
    }
    this.afterMove(s);
  }

  takeCard(s, deck) {
    const pile = this[deck];
    const i = pile.shift();
    const card = (deck === 'luck' ? LUCK : FORTUNE)[i];
    if (!card.free) pile.push(i); // (a Get out of Jail card stays with you until it's used)
    else this.freeCards[s]++;
    this.card = { deck, i };
    this.note({ ev: 'card', slot: s, deck, i });
    if (card.jail) return this.toJail(s);
    if (card.go !== undefined) return this.goTo(s, card.go);
    if (card.back) {
      this.pos[s] = (this.pos[s] + 37) % 40;
      return this.land(s);
    }
    if (card.station) {
      let to = this.pos[s];
      do to = (to + 1) % 40; while (SPACES[to].kind !== 'station');
      return this.goTo(s, to, true);
    }
    if (card.money > 0) this.cash[s] += card.money;
    else if (card.money < 0 && this.charge(s, -card.money, null)) return;
    if (card.gift && this.charge(1 - s, card.gift, s, null, true)) return;
    if (card.repairs) {
      let n = 0;
      for (const j of OWNABLE) if (this.owner[j] === s) n += this.houses[j] === 5 ? card.repairs[1] : this.houses[j] * card.repairs[0];
      if (n && this.charge(s, n, null)) return;
    }
    this.afterMove(s);
  }

  /**
   * Take money from a player (to the other player, or the bank when `to` is null). Returns true if it
   * left them in debt (the turn waits while they raise it), or ended the game in bankruptcy.
   * `then`: 'move' to roll on after a jail fine. `gift`: the other player pays during your turn.
   */
  charge(s, n, to, then = null, gift = false) {
    this.cash[s] -= n;
    if (to !== null) this.cash[to] += n;
    if (this.cash[s] >= 0) return false;
    if (this.cash[s] + this.raisable(s) < 0) {
      this.bankrupt(s);
      return true;
    }
    if (gift) {
      // The other player owes during your turn: their houses and streets go to pay it, cheapest first.
      this.autoRaise(s);
      return false;
    }
    this.resume = then === 'move' ? 'jailmove' : 'after';
    this.phase = 'debt';
    return true;
  }

  /** Raise money to clear a debt: sell houses, then mortgage, cheapest first. */
  autoRaise(s) {
    for (let guard = 0; guard < 200 && this.cash[s] < 0; guard++) {
      const sell = OWNABLE.filter((i) => this.canSell(s, i)).sort((a, b) => GROUPS[SPACES[a].group].house - GROUPS[SPACES[b].group].house)[0];
      if (sell !== undefined) {
        this.apply(s, 'sell:' + sell);
        continue;
      }
      const m = OWNABLE.filter((i) => this.canMortgage(s, i)).sort((a, b) => SPACES[a].price - SPACES[b].price)[0];
      if (m === undefined) break;
      this.apply(s, 'mortgage:' + m);
    }
  }

  bankrupt(s) {
    this.note({ ev: 'bankrupt', slot: s });
    this.finish(1 - s, 'bankrupt');
  }

  /** After the move's been dealt with: roll again on a double, else the turn's done. */
  afterMove(s) {
    if (this.phase === 'over') return;
    this.phase = this.dice && this.dice.double && this.doubles > 0 && !this.inJail[s] ? 'roll' : 'done';
    if (this.phase === 'roll') this.dice = { ...this.dice, again: true };
  }

  endTurn() {
    this.turn = 1 - this.turn;
    this.doubles = 0;
    if (this.turn === this.starter) this.round++;
    if (this.round > (this.maxRounds || MAX_ROUNDS)) {
      const [a, b] = [this.worth(0), this.worth(1)];
      return this.finish(a === b ? null : a > b ? 0 : 1, 'rounds');
    }
    this.phase = 'roll';
    this.dice = null;
    this.card = null;
    this.arm(TIMING.turnMs, 'turnTimeUp');
  }

  finish(winner, reason) {
    this.winner = winner;
    this.reason = reason;
    this.phase = 'over';
    this.clearTimer();
    this.after = null;
  }

  /** Out of time: roll (as often as the dice say), leave what's for sale, pay what's owed, end. */
  turnTimeUp() {
    if (this.phase === 'over') return;
    const s = this.turn;
    for (let guard = 0; guard < 12 && this.phase !== 'over' && this.turn === s; guard++) {
      if (this.phase === 'debt') {
        this.autoRaise(s);
        if (this.phase === 'debt') this.bankrupt(s);
      } else if (this.phase === 'buy') this.apply(s, 'pass');
      else if (this.phase === 'roll') this.apply(s, 'roll');
      else this.apply(s, 'end');
    }
    this.ctx.update();
  }

  note(line) {
    this.log.push(line);
    if (this.log.length > 6) this.log.shift();
  }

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

  onInput(slot, input) {
    if (!input || typeof input !== 'object' || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (input.type !== 'act' || typeof input.id !== 'string' || slot !== this.turn || this.phase === 'over') return;
    if (!this.actions().some((a) => a.id === input.id)) return;
    this.apply(slot, input.id);
    this.ctx.update();
  }

  view() {
    return {
      phase: this.phase,
      turn: this.turn,
      round: this.round,
      maxRounds: this.maxRounds,
      pos: this.pos.slice(),
      cash: this.cash.slice(),
      owner: this.owner.slice(),
      houses: this.houses.slice(),
      mortgaged: this.mortgaged.slice(),
      inJail: this.inJail.slice(),
      freeCards: this.freeCards.slice(),
      worth: [0, 1].map((s) => this.worth(s)),
      dice: this.dice,
      card: this.card ? { deck: this.card.deck, text: (this.card.deck === 'luck' ? LUCK : FORTUNE)[this.card.i].text } : null,
      log: this.log,
      timed: this.clock,
      timeLeftMs: this.due ? Math.max(0, this.due - this.ctx.now()) : 0,
      actions: this.actions(),
      winner: this.winner,
      reason: this.reason,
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
  id: 'property-tycoon',
  name: 'Property Tycoon',
  tagline: 'Roll round the town, buy streets, build houses and charge rent until one of you goes bust.',
  category: 'board',
  music: 'casual',
  create: (ctx) => new PropertyTycoon(ctx),
};
