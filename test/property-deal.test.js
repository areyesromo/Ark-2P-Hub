import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PropertyDeal, TIMING, START_HAND, rentFor, autoPay } from '../server/games/property-deal.js';
import { buildDeck, cardInfo, COLOUR_LIST } from '../server/games/property-deal-cards.js';
import { propertyDealBot } from '../server/games/property-deal-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new PropertyDeal(ctx, seeded(5));
  g.start();
  return { ctx, g };
}
const empty = () => Object.fromEntries(COLOUR_LIST.map((c) => [c, []]));

/** A turn of player s with this hand and nothing else on the table. */
function turnOf(g, s, hand) {
  g.turn = s;
  g.hands[s] = hand.slice();
  g.plays = 3;
  g.phase = 'play';
}

test('the decks, the cards and rent', () => {
  const classic = buildDeck('classic');
  const cut = buildDeck('cutthroat');
  assert.equal(new Set(classic).size, classic.length);
  const count = (deck, kind) => deck.filter((id) => id.startsWith(kind)).length;
  assert.ok(count(cut, 'A:swipe') > count(classic, 'A:swipe'));
  assert.ok(count(cut, 'A:grab') > count(classic, 'A:grab'));
  assert.deepEqual(cardInfo('W:red/yellow:1'), { type: 'wild', colours: ['red', 'yellow'], any: false, value: 3 });
  assert.equal(cardInfo('W:any:1').value, 0);
  const props = { ...empty(), red: ['P:red:1', 'P:red:2'] };
  assert.equal(rentFor(props, empty(), 'red'), 3);
  props.red.push('P:red:3');
  assert.equal(rentFor(props, { ...empty(), red: ['A:house:1', 'A:hotel:1'] }, 'red'), 6 + 3 + 4);
  assert.deepEqual(autoPay(['M:1:1', 'M:5:1', 'M:2:1'], empty(), empty(), 3).sort(), ['M:1:1', 'M:2:1']);
  const pay = autoPay(['M:1:1', 'M:2:1'], { ...empty(), sky: ['P:sky:1'] }, empty(), 4);
  assert.ok(pay.includes('P:sky:1') && pay.length === 3, 'money first, then a property');
});

test('a turn: draw two, three plays (bank, lay, act), then the other draws', () => {
  const { g } = setup();
  const s = g.turn;
  assert.equal(g.hands[s].length, START_HAND + 2);
  assert.equal(g.hands[1 - s].length, START_HAND);
  assert.equal(g.hostView().hand, null);
  turnOf(g, s, ['M:5:1', 'P:red:1', 'W:any:1', 'A:bonus:1']);
  g.onInput(1 - s, { type: 'bank', card: 'M:5:1' }); // not their turn
  g.onInput(s, { type: 'bank', card: 'P:red:1' }); // properties don't go in the bank
  g.onInput(s, { type: 'property', card: 'P:red:1', colour: 'blue' });
  assert.equal(g.plays, 3);
  g.onInput(s, { type: 'bank', card: 'M:5:1' });
  g.onInput(s, { type: 'property', card: 'P:red:1', colour: 'red' });
  assert.deepEqual(g.props[s].red, ['P:red:1']);
  assert.equal(g.plays, 1);
  const hand = g.hands[s].length;
  g.onInput(s, { type: 'action', card: 'A:bonus:1' });
  assert.equal(g.turn, 1 - s, 'three plays and the turn passes');
  assert.equal(g.hands[s].length, hand - 1 + 2);
});

test('rent: they pay with what they choose (enough, or all they have), or say No Deal', () => {
  const { g } = setup();
  const s = 0;
  turnOf(g, s, ['R:red/yellow:1', 'A:double:1', 'A:no:1']);
  g.props[s].red = ['P:red:1', 'P:red:2'];
  g.banks[1] = ['M:1:1', 'M:5:1'];
  g.props[1].sky = ['P:sky:1'];
  g.onInput(s, { type: 'rent', card: 'R:red/yellow:1', colour: 'yellow' }); // owns no yellow
  assert.equal(g.phase, 'play');
  g.onInput(s, { type: 'rent', card: 'R:red/yellow:1', colour: 'red', double: 'A:double:1' });
  assert.equal(g.phase, 'respond');
  assert.equal(g.pending.amount, 6);
  assert.equal(g.plays, 1);
  g.onInput(1, { type: 'pay', cards: ['M:5:1'] }); // not enough
  assert.equal(g.phase, 'respond');
  g.onInput(1, { type: 'pay', cards: ['M:5:1', 'P:sky:1'] });
  assert.deepEqual(g.banks[0], ['M:5:1']);
  assert.deepEqual(g.props[0].sky, ['P:sky:1']);
  assert.equal(g.phase, 'play');
  // A party: they have 1 left, so that's all they hand over.
  g.hands[0].push('A:party:1');
  g.plays = 2;
  g.onInput(0, { type: 'action', card: 'A:party:1' });
  g.onInput(1, { type: 'pay', cards: [] });
  assert.equal(g.phase, 'respond');
  g.onInput(1, { type: 'pay', cards: ['M:1:1'] });
  assert.equal(g.banks[1].length, 0);
});

test('No Deal, and No Deal back', () => {
  const { g } = setup();
  turnOf(g, 0, ['A:grab:1', 'A:no:1']);
  g.props[1].navy = ['P:navy:1', 'P:navy:2'];
  g.hands[1] = ['A:no:2'];
  g.onInput(0, { type: 'action', card: 'A:grab:1', colour: 'red' }); // not a full set of theirs
  assert.equal(g.phase, 'play');
  g.onInput(0, { type: 'action', card: 'A:grab:1', colour: 'navy' });
  assert.equal(g.phase, 'respond');
  g.onInput(1, { type: 'no' });
  assert.equal(g.phase, 'counter');
  g.onInput(0, { type: 'no' });
  assert.equal(g.phase, 'respond');
  g.onInput(1, { type: 'no' }); // none left
  assert.equal(g.phase, 'respond');
  g.onInput(1, { type: 'accept' });
  assert.deepEqual(g.props[0].navy, ['P:navy:1', 'P:navy:2']);
  assert.deepEqual(g.props[1].navy, []);
});

test('Swipe and Swap leave full sets alone; houses follow a grabbed set; three sets win', () => {
  const { g } = setup();
  turnOf(g, 0, ['A:swipe:1', 'A:swap:1', 'A:house:1']);
  g.props[1].red = ['P:red:1', 'P:red:2', 'P:red:3'];
  g.props[1].sky = ['P:sky:1'];
  g.props[0].brown = ['P:brown:1'];
  g.onInput(0, { type: 'action', card: 'A:swipe:1', target: 'P:red:1' });
  assert.equal(g.phase, 'play');
  g.onInput(0, { type: 'action', card: 'A:swap:1', target: 'P:sky:1', give: 'P:brown:1' });
  g.onInput(1, { type: 'accept' });
  assert.deepEqual([g.props[0].sky, g.props[1].brown], [['P:sky:1'], ['P:brown:1']]);
  g.onInput(0, { type: 'build', card: 'A:house:1', colour: 'sky' }); // not full
  assert.ok(g.hands[0].includes('A:house:1'));
  // Two sets, then a third: the game is won at once.
  const { g: h } = setup();
  turnOf(h, 0, ['P:brown:2', 'M:1:1']);
  h.props[0].brown = ['P:brown:1'];
  h.props[0].navy = ['P:navy:1', 'P:navy:2'];
  h.props[0].utility = ['P:utility:1', 'P:utility:2'];
  h.onInput(0, { type: 'property', card: 'P:brown:2', colour: 'brown' });
  assert.equal(h.phase, 'over');
  assert.equal(h.winner, 0);
});

test('eight cards at the end of a turn: throw one away; out of time the turn ends', () => {
  const { ctx, g } = setup();
  turnOf(g, 0, ['M:1:1', 'M:1:2', 'M:2:1', 'M:2:2', 'M:3:1', 'M:3:2', 'M:4:1', 'M:4:2', 'M:5:1']);
  g.onInput(0, { type: 'end' });
  assert.equal(g.phase, 'discard');
  g.onInput(0, { type: 'discard', cards: ['M:1:1'] });
  assert.equal(g.phase, 'discard', 'two too many');
  g.onInput(0, { type: 'discard', cards: ['M:1:1', 'M:1:2'] });
  assert.equal(g.turn, 1);
  ctx.advance(TIMING.turnMs);
  assert.equal(g.turn, 0);
  // Asked to pay and out of time: the smallest cards that cover it.
  turnOf(g, 0, ['A:debt:1']);
  g.banks[1] = ['M:1:3', 'M:10:1', 'M:5:2'];
  g.onInput(0, { type: 'action', card: 'A:debt:1' });
  ctx.advance(TIMING.respondMs);
  assert.deepEqual(g.banks[1].sort(), ['M:10:1', 'M:1:3']);
});

test('the computer: legal moves; Easy beats a player who leaves it to the clock', () => {
  const { g } = setup();
  for (const level of ['easy', 'normal', 'hard']) {
    const v = g.playerView(g.turn);
    const m = propertyDealBot(v, level, seeded(1));
    assert.ok(m && m.type, level);
  }
  const v = { ...g.playerView(0), phase: 'respond', pending: { kind: 'grab', from: 1, to: 0, colour: 'red' }, hand: ['A:no:1'] };
  assert.equal(propertyDealBot(v, 'normal', seeded(1)).type, 'no');
  for (let seed = 1; seed <= 3; seed++) {
    const cpu = seed % 2;
    assert.equal(play('property-deal', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu);
  }
});
