import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SlapStack, TIMING, slappable } from '../server/games/slap-stack.js';
import { slapStackBot } from '../server/games/slap-stack-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = settings;
  const g = new SlapStack(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

test('the deal: 26 each; flips take turns and the clock flips for you', () => {
  const { ctx, g } = setup();
  assert.deepEqual(g.stacks.map((x) => x.length), [26, 26]);
  const s = g.turn;
  g.stacks[s].push('5h');
  g.onInput(1 - s, { type: 'flip' }); // not their turn
  assert.equal(g.pile.length, 0);
  g.onInput(s, { type: 'flip' });
  assert.deepEqual(g.pile, ['5h']);
  assert.equal(g.turn, 1 - s);
  g.stacks[1 - s].push('9c');
  ctx.advance(TIMING.flipMs);
  assert.deepEqual(g.pile, ['5h', '9c']);
  assert.equal(g.lastMove.late, true);
});

test('what can be slapped: a double, a sandwich (unless doubles only)', () => {
  assert.equal(slappable(['4h', '7s', '7d']), 'double');
  assert.equal(slappable(['7s', '4h', '7d']), 'sandwich');
  assert.equal(slappable(['7s', '4h', '7d'], 'doubles'), null);
  assert.equal(slappable(['7s', '4h', '8d']), null);
  assert.equal(slappable(['Q']), null);
});

test('a good slap takes the pile; a wrong one costs a card; a slap at a pile that\'s gone does nothing', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.stacks[s].push('7s');
  g.onInput(s, { type: 'flip' });
  const before = g.stacks[o].length;
  g.onInput(o, { type: 'slap', n: g.n }); // nothing to slap yet
  assert.equal(g.stacks[o].length, before - 1, 'a card under the pile');
  assert.equal(g.pile.length, 2);
  assert.equal(g.pile[1], '7s');
  ctx.advance(TIMING.badMs);
  g.stacks[o].push('7d');
  g.onInput(o, { type: 'flip' });
  const n = g.n;
  g.onInput(s, { type: 'slap', n });
  assert.equal(g.pile.length, 0);
  assert.equal(g.lastMove.why, 'double');
  assert.equal(g.stacks[s].length, 26 + 3);
  g.onInput(o, { type: 'slap', n }); // too late: that pile's gone
  assert.equal(g.stacks[o].length, before - 1);
  assert.equal(g.phase, 'taken');
  ctx.advance(TIMING.takenMs);
  assert.equal(g.turn, s, 'the slapper flips next');
});

test('a face card is a challenge: no face card in time and the pile goes to whoever played it', () => {
  const { ctx, g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.stacks[s].push('Qh');
  g.stacks[o].push('3c', '9d');
  g.onInput(s, { type: 'flip' });
  assert.deepEqual(g.challenge, { by: s, left: 2 });
  g.onInput(o, { type: 'flip' });
  assert.equal(g.turn, o, 'still them');
  g.onInput(o, { type: 'flip' });
  assert.equal(g.phase, 'claim');
  ctx.advance(TIMING.claimMs);
  assert.equal(g.lastMove.kind, 'collect');
  assert.equal(g.stacks[s].length, 26 + 3);
  // A face card in answer turns it round.
  ctx.advance(TIMING.takenMs);
  g.stacks[s].push('Jc');
  g.stacks[o].push('Ks');
  g.onInput(s, { type: 'flip' });
  g.onInput(o, { type: 'flip' });
  assert.deepEqual(g.challenge, { by: o, left: 3 });
  assert.equal(g.turn, s);
});

test('taking every card wins; rematch', () => {
  const { g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.stacks[o] = [];
  g.pile = ['8h', '8c'];
  g.onInput(s, { type: 'slap', n: g.n });
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, s);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'play');
  assert.deepEqual(g.stacks.map((x) => x.length), [26, 26]);
});

test('the computer slaps what it should, quicker on Hard; Easy beats a player who leaves it to the clock', () => {
  const base = { phase: 'play', you: 0, turn: 1, n: 7, counts: [20, 20], rule: 'both' };
  const hard = slapStackBot({ ...base, top: ['3h', '9s', '9c'] }, 'hard', seeded(1));
  const easy = slapStackBot({ ...base, top: ['3h', '9s', '9c'] }, 'easy', seeded(1));
  assert.deepEqual([hard.type, hard.n], ['slap', 7]);
  assert.ok(hard.botDelayMs < easy.botDelayMs);
  assert.equal(slapStackBot({ ...base, top: ['3h', '9s', '4c'] }, 'normal', seeded(1)), null, 'nothing to do');
  assert.equal(slapStackBot({ ...base, turn: 0, top: ['3h', '9s', '4c'] }, 'normal', seeded(1)).type, 'flip');
  for (let seed = 5; seed <= 8; seed++) {
    const cpu = seed % 2;
    assert.equal(play('slap-stack', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 }).view.winner, cpu, 'seed ' + seed);
  }
});
