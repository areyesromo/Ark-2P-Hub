// Bluff Court: two secret role cards each, and you're out when both are turned face up. A court of 15
// cards, three each of five roles. On your turn take one action:
//   Income: take 1 coin.        Aid: take 2 (the Banker can block it).
//   Overthrow: pay 7, they turn a card up (with 10 coins you must).
//   Banker: take 3.             Rogue: pay 3, they turn a card up (the Lady blocks it).
//   Pirate: steal 2 from them (a Pirate or an Envoy blocks it).
//   Envoy: draw two from the court, keep the cards you want, put two back.
// You may claim any role, whatever you hold. The other may let it go, block it (claiming a role too)
// or call your bluff: a bluff caught turns one of the liar's cards up and the move fails; an honest
// claim turns one of the doubter's cards up, and the honest card is shuffled back for a new one.
// The last with a card face down wins the hand; win two hands (or one, or three). The first player
// starts with 1 coin, the other with 2. A hand that runs to 100 turns goes to the player with more
// cards face down (then more coins). Out of time: Income, letting it go, or the first card.

import { settingOf } from './options.js';

export const ROLES = ['banker', 'rogue', 'pirate', 'envoy', 'lady'];
export const WINS = 2;
export const MAX_TURNS = 100; // a hand that runs this long goes to the more cards face down, then the more coins
export const TIMING = { turnMs: 30000, showMs: 2600, handEndMs: 6000 };

// Which roles an action claims, and which roles can block it.
export const CLAIM = { tax: 'banker', rogue: 'rogue', steal: 'pirate', exchange: 'envoy' };
export const BLOCKS = { aid: ['banker'], rogue: ['lady'], steal: ['pirate', 'envoy'] };
export const ACTIONS = ['income', 'aid', 'coup', 'tax', 'rogue', 'steal', 'exchange'];

const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export class BluffCourt {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    this.winsNeeded = settingOf(ctx, 'wins', WINS);
    this.clock = settingOf(ctx, 'timer', 'timed') === 'timed';
    this.timer = null;
  }

  start() {
    this.clearTimer();
    this.scores = [0, 0];
    this.hand = 0;
    this.starter = 1;
    this.winner = null;
    this.newHand();
  }

  newHand() {
    this.clearTimer();
    this.hand++;
    this.starter = 1 - this.starter;
    const deck = [];
    for (const r of ROLES) for (let i = 0; i < 3; i++) deck.push(r);
    this.deck = shuffle(deck, this.rng);
    // Each card: { role, up } (up: turned face up, lost).
    this.cards = [0, 1].map(() => [{ role: this.deck.pop(), up: false }, { role: this.deck.pop(), up: false }]);
    this.coins = [0, 0];
    this.coins[this.starter] = 1;
    this.coins[1 - this.starter] = 2;
    this.turn = this.starter;
    this.act = null; // the action in play: { by, kind, paid, challenged }
    this.block = null; // { by, role }
    this.losing = null; // { who, then, why }
    this.drawn = null; // the Envoy's two cards
    this.event = null; // the last thing that happened (for the screens)
    this.claims = [[], []]; // roles each has claimed this hand (and not been caught on)
    this.n = 0;
    this.turns = 0;
    this.handWinner = null;
    this.beginTurn();
  }

  alive(s) {
    return this.cards[s].filter((c) => !c.up).length;
  }

  log(e) {
    this.event = { ...e, n: ++this.n };
  }

  setPhase(phase, then) {
    this.phase = phase;
    this.deadline = this.clock ? this.ctx.now() + TIMING.turnMs : null;
    this.arm(TIMING.turnMs, then);
  }

  beginTurn() {
    this.act = null;
    this.block = null;
    this.drawn = null;
    this.setPhase('action', 'actionTimeUp');
  }

  /** Out of time: Income (or an Overthrow, with 10 coins). */
  actionTimeUp() {
    this.doAction(this.turn, this.coins[this.turn] >= 10 ? 'coup' : 'income', true);
  }

  doAction(s, kind, late) {
    const o = 1 - s;
    this.act = { by: s, kind, paid: 0, challenged: false };
    this.log({ kind: 'action', by: s, act: kind, late: !!late });
    if (kind === 'income') {
      this.coins[s] += 1;
      return this.show('endTurn');
    }
    if (kind === 'coup') {
      this.coins[s] -= 7;
      return this.loseCard(o, 'endTurn', 'coup');
    }
    if (kind === 'rogue') {
      this.coins[s] -= 3;
      this.act.paid = 3;
    }
    if (CLAIM[kind]) this.claims[s].push(CLAIM[kind]);
    this.setPhase('respond', 'respondTimeUp');
  }

  /** Can the other block this action now? */
  blockable() {
    return !!(this.act && BLOCKS[this.act.kind]);
  }

  respondTimeUp() {
    this.respond(1 - this.act.by, { answer: 'allow' });
  }

  respond(o, input) {
    const a = this.act;
    if (input.answer === 'allow') {
      this.log({ kind: 'allow', by: o });
      return this.resolve();
    }
    if (input.answer === 'challenge' && CLAIM[a.kind] && !a.challenged) {
      a.challenged = true;
      return this.challenge(a.by, CLAIM[a.kind], o, 'actionStands', 'actionFails');
    }
    if (input.answer === 'block' && this.blockable() && BLOCKS[a.kind].includes(input.role)) {
      this.block = { by: o, role: input.role };
      this.claims[o].push(input.role);
      this.log({ kind: 'block', by: o, role: input.role });
      return this.setPhase('blockRespond', 'blockTimeUp');
    }
  }

  blockTimeUp() {
    this.blockRespond(this.act.by, { answer: 'accept' });
  }

  blockRespond(s, input) {
    if (input.answer === 'accept') {
      this.log({ kind: 'blocked', by: s, role: this.block.role });
      return this.show('endTurn');
    }
    if (input.answer === 'challenge') return this.challenge(this.block.by, this.block.role, s, 'blockStands', 'blockFails');
  }

  /**
   * A bluff called: if the claimer holds the role, they show it (it goes back for a new card) and the
   * doubter loses a card; otherwise the claimer loses one. Then `honest` or `lied` carries on.
   */
  challenge(claimer, role, doubter, honest, lied) {
    const card = this.cards[claimer].find((c) => !c.up && c.role === role);
    if (card) {
      this.deck.push(card.role);
      shuffle(this.deck, this.rng);
      card.role = this.deck.pop();
      this.log({ kind: 'challenge', by: doubter, claimer, role, truth: true });
      return this.loseCard(doubter, honest, 'challenge');
    }
    this.claims[claimer] = this.claims[claimer].filter((r) => r !== role);
    this.log({ kind: 'challenge', by: doubter, claimer, role, truth: false });
    return this.loseCard(claimer, lied, 'caught');
  }

  /** The claim was true: the move goes ahead (they can still block it, if they're in). */
  actionStands() {
    const o = 1 - this.act.by;
    if (this.blockable() && this.alive(o)) return this.setPhase('respond', 'respondTimeUp');
    this.resolve();
  }

  actionFails() {
    if (this.act.paid) this.coins[this.act.by] += this.act.paid; // the Rogue's coins come back
    this.endTurn(); // (the lost card has had its pause)
  }

  blockStands() {
    this.endTurn();
  }

  blockFails() {
    this.block = null;
    this.resolve();
  }

  /** The action happens. */
  resolve() {
    const a = this.act;
    const s = a.by;
    const o = 1 - s;
    if (a.kind === 'aid') this.coins[s] += 2;
    else if (a.kind === 'tax') this.coins[s] += 3;
    else if (a.kind === 'steal') {
      const k = Math.min(2, this.coins[o]);
      this.coins[o] -= k;
      this.coins[s] += k;
      a.took = k;
    } else if (a.kind === 'rogue') {
      if (this.alive(o)) return this.loseCard(o, 'endTurn', 'rogue');
    } else if (a.kind === 'exchange') {
      this.drawn = [this.deck.pop(), this.deck.pop()];
      return this.setPhase('exchange', 'exchangeTimeUp');
    }
    this.log({ kind: 'done', by: s, act: a.kind, took: a.took });
    this.show('endTurn');
  }

  exchangeTimeUp() {
    // Keep the cards you had.
    this.exchange(this.act.by, { keep: this.cards[this.act.by].map((c, i) => (c.up ? null : i)).filter((i) => i !== null) });
  }

  /** The Envoy: `keep` indexes into your face-down cards followed by the two drawn (2 + 0..1 alive). */
  exchange(s, input) {
    const live = this.cards[s].filter((c) => !c.up);
    const pool = [...live.map((c) => c.role), ...this.drawn];
    const keep = input.keep;
    if (!Array.isArray(keep) || keep.length !== live.length || new Set(keep).size !== keep.length) return;
    if (!keep.every((i) => Number.isInteger(i) && i >= 0 && i < pool.length)) return;
    const back = pool.filter((_, i) => !keep.includes(i));
    live.forEach((c, k) => { c.role = pool[keep[k]]; });
    this.deck.push(...back);
    shuffle(this.deck, this.rng);
    this.drawn = null;
    this.log({ kind: 'done', by: s, act: 'exchange' });
    this.show('endTurn');
  }

  /** `who` turns a card face up (their choice, with two), then `then`. */
  loseCard(who, then, why) {
    const live = this.cards[who].filter((c) => !c.up);
    if (live.length <= 1) {
      if (live.length) live[0].up = true;
      return this.afterLoss(who, then, live[0] ? live[0].role : null, why);
    }
    this.losing = { who, then, why };
    this.setPhase('lose', 'loseTimeUp');
  }

  loseTimeUp() {
    this.choose(this.losing.who, { i: this.cards[this.losing.who].findIndex((c) => !c.up) });
  }

  choose(who, input) {
    const c = this.cards[who][input.i];
    if (!Number.isInteger(input.i) || !c || c.up) return;
    c.up = true;
    const { then, why } = this.losing;
    this.losing = null;
    this.afterLoss(who, then, c.role, why);
  }

  afterLoss(who, then, role, why) {
    this.log({ kind: 'lose', by: who, role, why });
    if (!this.alive(who)) return this.endHand(1 - who);
    this.show(then);
  }

  /** A short pause so the screens can show what happened, then `then`. */
  show(then) {
    this.phase = 'show';
    this.deadline = null;
    this.arm(TIMING.showMs, then);
  }

  endTurn() {
    if (++this.turns >= MAX_TURNS) {
      const by = (f) => (f(0) === f(1) ? null : f(0) > f(1) ? 0 : 1);
      const w = by((s) => this.alive(s)) ?? by((s) => this.coins[s]);
      return w === null ? this.newHand() : this.endHand(w);
    }
    this.turn = 1 - this.turn;
    this.beginTurn();
  }

  endHand(w) {
    this.clearTimer();
    this.deadline = null;
    this.scores[w]++;
    this.handWinner = w;
    this.act = null;
    this.block = null;
    this.losing = null;
    this.drawn = null;
    if (this.scores[w] >= this.winsNeeded) {
      this.winner = w;
      this.phase = 'over';
      return this.ctx.update();
    }
    this.phase = 'handEnd';
    this.arm(TIMING.handEndMs, 'newHand');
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

  /** Who must answer now. */
  waitingOn() {
    if (this.phase === 'action' || this.phase === 'blockRespond' || this.phase === 'exchange') return this.act ? this.act.by : this.turn;
    if (this.phase === 'respond') return 1 - this.act.by;
    if (this.phase === 'lose') return this.losing.who;
    return null;
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (slot !== this.waitingOn()) return;
    if (this.phase === 'action' && input.type === 'action') {
      const k = input.kind;
      if (!ACTIONS.includes(k)) return;
      const c = this.coins[slot];
      if (c >= 10 && k !== 'coup') return; // ten coins: you must Overthrow
      if ((k === 'coup' && c < 7) || (k === 'rogue' && c < 3)) return;
      return this.doAction(slot, k);
    }
    if (this.phase === 'respond' && input.type === 'respond') return this.respond(slot, input);
    if (this.phase === 'blockRespond' && input.type === 'blockRespond') return this.blockRespond(slot, input);
    if (this.phase === 'lose' && input.type === 'lose') return this.choose(slot, input);
    if (this.phase === 'exchange' && input.type === 'exchange') return this.exchange(slot, input);
  }

  view(viewer) {
    const ended = this.phase === 'handEnd' || this.phase === 'over';
    return {
      phase: this.phase,
      hand: this.hand,
      n: this.n,
      // Face-up cards for all to see; your own face-down ones for you (all of them at the end).
      cards: this.cards.map((cs, s) => cs.map((c) => (c.up || s === viewer || ended ? { role: c.role, up: c.up } : { role: null, up: false }))),
      coins: this.coins,
      deck: this.deck.length,
      turn: this.turn,
      act: this.act,
      block: this.block,
      losing: this.losing ? { who: this.losing.who, why: this.losing.why } : null,
      drawn: viewer !== null && this.act && viewer === this.act.by ? this.drawn : null,
      claims: this.claims,
      waiting: this.waitingOn(),
      canChallenge: this.phase === 'respond' && !!this.act && !!CLAIM[this.act.kind] && !this.act.challenged,
      blockWith: this.phase === 'respond' && this.blockable() ? BLOCKS[this.act.kind] : [],
      event: this.event,
      scores: this.scores,
      winsNeeded: this.winsNeeded,
      handWinner: this.handWinner,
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
  id: 'bluff-court',
  category: 'board',
  phoneOnly: true, // (your roles are secret)
  handheld: true,
  music: 'sneaky',
  name: 'Bluff Court',
  tagline: 'Two secret roles each. Claim any power you like, and call their bluff before they call yours.',
  create: (ctx) => new BluffCourt(ctx),
};
