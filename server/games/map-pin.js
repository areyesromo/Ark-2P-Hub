// Map Pin, a geography game for two. Each round names a city or a landmark (with its country), and
// you both drop a pin on the world map where you think it is, on your phone. Pins stay secret until you've both locked in (or time's up). Then the
// TV shows the real spot and how far off each of you was: the nearer pin takes the round. Most
// rounds wins.

import { settingOf } from './options.js';
import { PLACES, km } from './map-pin-places.js';

export const TIMING = { countdownMs: 2500, aimMs: 20000, revealMs: 5500 };
export const ROUNDS = [8, 5, 12];
export const KINDS = ['mix', 'city', 'landmark'];
/** The map: latitudes 84°N to 58°S (Antarctica left off), all longitudes. */
export const MAP = { top: 84, bottom: -58 };

export class MapPin {
  constructor(ctx, rng = Math.random) {
    this.ctx = ctx;
    this.rng = rng;
    const rounds = settingOf(ctx, 'rounds', 8);
    this.rounds = ROUNDS.includes(rounds) ? rounds : 8;
    const kind = settingOf(ctx, 'places', 'mix');
    this.kind = KINDS.includes(kind) ? kind : 'mix';
    this.timer = null;
  }

  start() {
    this.scores = [0, 0];
    this.round = 0;
    this.history = [];
    this.winner = null;
    this.places = this.pick();
    this.runPhase('countdown', TIMING.countdownMs, 'ask');
  }

  /** The match's places: none within 500 km of another, so each round is somewhere new. */
  pick() {
    const pool = PLACES.filter((p) => this.kind === 'mix' || p.kind === this.kind);
    const out = [];
    while (out.length < this.rounds && pool.length) {
      const p = pool.splice(Math.floor(this.rng() * pool.length), 1)[0];
      if (out.every((q) => km(p, q) > 500)) out.push(p);
    }
    return out;
  }

  runPhase(phase, ms, then) {
    this.clearTimer();
    this.phase = phase;
    this.after = then;
    this.due = this.ctx.now() + ms;
    this.ctx.update();
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, ms);
  }

  clearTimer() {
    if (this.timer) this.ctx.clearTimeout(this.timer);
    this.timer = null;
  }

  resumed(downMs = 0) {
    this.timer = null;
    if (this.phase === 'over' || !this.after) return;
    this.due += downMs;
    const then = this.after;
    this.timer = this.ctx.setTimeout(() => { this.timer = null; this[then](); }, Math.max(0, this.due - this.ctx.now()));
  }

  ask() {
    this.round++;
    this.pins = [null, null];
    this.locked = [false, false];
    this.dist = [null, null];
    this.by = null;
    this.runPhase('aim', TIMING.aimMs, 'reveal');
  }

  reveal() {
    const place = this.places[this.round - 1];
    // A pin you moved but didn't lock still counts; no pin at all is a miss.
    this.dist = this.pins.map((p) => (p ? Math.round(km(p, place)) : null));
    const [a, b] = this.dist;
    if (a !== null && (b === null || a < b)) this.by = 0;
    else if (b !== null && (a === null || b < a)) this.by = 1;
    if (this.by !== null) this.scores[this.by]++;
    this.history.push({ name: place.name, dist: this.dist.slice(), by: this.by });
    this.runPhase('reveal', TIMING.revealMs, this.round >= this.places.length ? 'finish' : 'ask');
  }

  finish() {
    this.clearTimer();
    const [a, b] = this.scores;
    this.winner = a === b ? null : a > b ? 0 : 1;
    this.phase = 'over';
    this.after = null;
    this.ctx.update();
  }

  onInput(slot, input) {
    if (!input || (slot !== 0 && slot !== 1)) return;
    if (input.type === 'rematch' && this.phase === 'over') return this.start();
    if (this.phase !== 'aim' || this.locked[slot]) return;
    if (input.type === 'pin') {
      const { lat, lon } = input;
      if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
      if (lat > MAP.top || lat < MAP.bottom || lon < -180 || lon > 180) return;
      this.pins[slot] = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
      if (!input.lock) return; // (moving a pin is secret: nothing for the TV to show)
    }
    if ((input.type === 'pin' && input.lock) || input.type === 'lock') {
      if (!this.pins[slot]) return;
      this.locked[slot] = true;
      if (this.locked[0] && this.locked[1]) return this.reveal();
      this.ctx.update();
    }
  }

  view() {
    const place = this.places[this.round - 1];
    const showing = place && (this.phase === 'aim' || this.phase === 'reveal');
    const reveal = this.phase === 'reveal';
    return {
      phase: this.phase,
      round: this.round,
      rounds: this.places.length,
      kind: this.kind,
      scores: this.scores,
      place: showing ? { name: place.name, kind: place.kind, country: place.country } : null,
      // The real spot and both pins only once they're revealed.
      answer: reveal ? { lat: place.lat, lon: place.lon } : null,
      pins: reveal ? this.pins : null,
      dist: reveal ? this.dist : null,
      by: reveal ? this.by : null,
      locked: this.locked || [false, false],
      leftMs: this.phase === 'over' ? 0 : Math.max(0, this.due - this.ctx.now()),
      history: this.phase === 'over' ? this.history : undefined,
      winner: this.winner,
    };
  }

  hostView() {
    return Object.assign(this.view(), { players: this.ctx.players });
  }

  playerView(slot) {
    return Object.assign(this.view(), { you: slot, mine: this.phase === 'aim' ? this.pins[slot] : null });
  }
}

export default {
  id: 'map-pin',
  phoneOnly: true, // (your pin is secret until you've both locked in)
  music: 'thinking',
  name: 'Map Pin',
  tagline: 'A city or a landmark: drop your pin on the world map. Nearer pin takes the round.',
  create: (ctx) => new MapPin(ctx),
};
