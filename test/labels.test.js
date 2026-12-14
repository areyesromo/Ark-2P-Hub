// Lobby labels: 📱 No TV needed (a game you can play on the phones alone) and 🤸 Motion (one you
// can play by tilting or moving the phone).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { listGames } from '../server/games/index.js';

test('📱 No TV needed: the games whose phones show everything (Dice Party with its Handheld screen)', () => {
  const handheld = listGames().filter((g) => g.handheld).map((g) => g.id).sort();
  assert.deepEqual(handheld, [
    'air-hockey', 'anagram-duel', 'baccarat', 'backgammon', 'battleship', 'blackjack', 'bluff-court', 'bomb-cards', 'bomb-squad', 'brick-duel', 'build-piles', 'canasta', 'card-golf', 'cheat', 'checkers', 'chess', 'chinese-checkers', 'code-breaker', 'colour-clash', 'connect-four', 'crazy-eights',
    'cribbage', 'dice-party', 'dodgeball', 'dominoes', 'dots-boxes', 'double-match', 'draw-duel', 'expeditions', 'fake-out', 'farkle', 'five-in-a-row', 'five-letters', 'gem-market', 'gin-rummy', 'go', 'go-fish', 'hangman', 'hearts', 'hex', 'hidden-ranks', 'holdem', 'liars-dice', 'lineup', 'lucky-seven', 'ludo', 'make-24', 'mancala', 'market-trade', 'maze-chase', 'memory-match', 'mind-meld', 'mine-duel', 'mini-golf', 'morris',
    'number-tiles', 'odd-even', 'old-maid', 'palace-letters', 'pawn-race', 'picnic-draft', 'pinochle', 'pong', 'price-guess', 'property-deal', 'quiz', 'reaction-duel', 'red-dog', 'reversi', 'road-crossing', 'road-race', 'rock-paper-scissors', 'shut-the-box', 'sketch-guess', 'slap-stack', 'slots', 'snake', 'snakes-ladders', 'spades', 'speed', 'ten-phases', 'tower-duel', 'trivia-quest', 'tron', 'ultimate-ttt', 'video-poker', 'wall-race', 'war', 'which-box', 'who-is-it', 'wild-crowns', 'word-hunt',
    'word-race', 'word-tiles',
  ]);
});

test('🤸 Motion: every game whose phone controls can use tilt or movement', () => {
  const motion = listGames().filter((g) => g.motion).map((g) => g.id).sort();
  assert.deepEqual(motion, ['asteroid-duel', 'basketball', 'dodgeball', 'dungeon-duo', 'kart-race', 'kart-race-3d', 'kitchen-rush', 'marble-maze', 'micro-mayhem', 'party-board', 'party-minis', 'starship-crew', 'sumo', 'tanks', 'ten-pin']);
  // ...and every game whose phone renderer loads the tilt, motion or move-pad helpers is labelled,
  // directly or through a script it loads (the minigames' mini.js) or a renderer it borrows.
  const MOTION = /\/(tilt|motion|move-pad)\.js/;
  const loads = (file, seen = new Set()) => {
    if (seen.has(file) || !fs.existsSync(file)) return false;
    seen.add(file);
    const src = fs.readFileSync(file, 'utf8');
    if (MOTION.test(src)) return true;
    const scripts = [...src.matchAll(/loadScript\('\/(games\/[^']+\.js)'\)/g)].map((m) => 'public/' + m[1]);
    const borrowed = [...src.matchAll(/loadRenderer\('player', '([^']+)'\)/g)].map((m) => 'public/games/' + m[1] + '/player.js');
    return scripts.concat(borrowed).some((f) => loads(f, seen));
  };
  const usesMotion = (id) => loads('public/games/' + id + '/player.js');
  for (const id of ['party-minis', 'micro-mayhem', 'kart-race-3d']) assert.ok(usesMotion(id), id + ' found through what it loads');
  // (a game's 1 player entry draws with its own solo screens: the label is the 2 player game's)
  for (const g of listGames().filter((x) => !x.solo)) if (usesMotion(g.id)) assert.ok(g.motion, g.id + ' uses motion but has no label');
});

test('the labels are booleans on every game', () => {
  for (const g of listGames()) {
    assert.equal(typeof g.handheld, 'boolean', g.id);
    assert.equal(typeof g.motion, 'boolean', g.id);
  }
});
