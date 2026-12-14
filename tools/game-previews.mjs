// game-previews.mjs: take a picture of every game on the TV for its setup screen's preview
// (public/games/<id>/preview.jpg). It starts a hub on a spare port, seats two players, starts each
// game in turn past its setup screen and photographs the TV a few seconds in.
//   node tools/game-previews.mjs            every game
//   node tools/game-previews.mjs pong tron  just these
// Needs Playwright with Chromium (npm i --no-save playwright && npx playwright install chromium);
// the pictures are committed, so the hub itself never needs it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { io as connect } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { listGames } from '../server/games/index.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const emit = (s, ev, data) => new Promise((resolve) => s.emit(ev, data, resolve));
// The 3D games take a moment longer to build their scene.
const WAIT = { 'kart-race-3d': 9000, 'ten-pin': 7000, 'tower-stack': 7000, 'dungeon-duo': 8000, 'marble-maze': 7000, 'party-board': 8000, 'which-box': 900, 'odd-even': 900, 'video-poker': 900, 'red-dog': 900, baccarat: 1500, 'flags-capitals': 1200, craps: 500, 'map-pin': 300, 'quiz-board': 300, darts: 300, 'bubble-duel': 300, 'lander-duel': 100, 'money-ladder': 300, 'higher-lower-stats': 300, 'gem-swap-duel': 300, 'maze-chase': 200, 'road-crossing': 200, 'horse-race': 100, dodgeball: 50, 'pinball-duel': 50, 'hex-island-duel': 50, 'spot-change': 50, 'castles-roads': 50, 'train-routes': 50, 'hex-island': 50, 'property-tycoon': 50, 'worm-artillery': 50, outbreak: 50, heist: 50, 'starship-crew': 50 };

// A few games need more than "go" to show something worth seeing: both ready up, a word picked
// and drawn, the gas held.
const both = (players, input) => players.forEach((p) => p.emit('game:input', input));
const race = async (players) => {
  players[1].emit('game:input', { type: 'go' }); // (the other racer readies up too: Ana did with "go")
  await sleep(5000);
  for (let i = 0; i < 12; i++) { both(players, { type: 'drive', gas: true, steer: i % 4 === 0 ? 0.3 : 0 }); await sleep(250); }
};
const HOUSE = [[0.25, 0.85, 0.25, 0.45, 0.75, 0.45, 0.75, 0.85, 0.25, 0.85], [0.2, 0.47, 0.5, 0.15, 0.8, 0.47], [0.44, 0.85, 0.44, 0.65, 0.56, 0.65, 0.56, 0.85]];
// The card games with secret hands: the computer plays both seats for a few moves (straight on the
// room's game, as the phones would), so the table has something on it.
let liveRoom = null;
const botMoves = (count, gap = 60) => async () => {
  for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100); // (past the setup screen)
  for (let k = 0; k < count; k++) {
    const g = liveRoom.game && liveRoom.game.game;
    if (!g) return;
    for (const slot of [0, 1]) {
      const move = liveRoom.gameDef.bot(g.playerView(slot), 'normal');
      if (move) g.onInput(slot, move);
    }
    await sleep(gap);
  }
};
const NUDGE = {
  expeditions: botMoves(24),
  'market-trade': botMoves(10),
  'bomb-cards': botMoves(5),
  cheat: botMoves(3),
  'card-golf': botMoves(8),
  'palace-letters': botMoves(4),
  'build-piles': botMoves(30),
  'picnic-draft': botMoves(6, 1900), // (past each pick's reveal)
  'bluff-court': botMoves(5, 2800), // (past each move's pause)
  'road-race': botMoves(10, 1400),
  'ten-phases': botMoves(40, 1200),
  'lineup': botMoves(24, 1000),
  'slap-stack': botMoves(12, 700),
  'gem-market': botMoves(22, 1000),
  'wild-crowns': botMoves(14, 1000),
  'double-match': botMoves(6, 1000),
  'old-maid': botMoves(8, 1000),
  'canasta': botMoves(16, 1000),
  'war': botMoves(6, 1000),
  'slots': botMoves(5, 1200),
  'price-guess': botMoves(3, 1000),
  'colour-clues': botMoves(2, 1000),
  'pinochle': botMoves(9, 1000),
  // Sudoku Race: both well into the puzzle (some squares filled from the answer).
  'sudoku-race': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    g.solution.forEach((n, i) => {
      if (!g.given[i] && i % 3 !== 1) g.grids[0][i] = n;
      if (!g.given[i] && i % 2 === 0 && i < 60) g.grids[1][i] = n;
    });
    g.ctx.update();
  },
  // Picture Logic: both some way in (the TV shows only how far).
  'picture-logic': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    g.picture.forEach((on, i) => {
      if (on && i < 62) g.cells[0][i] = 1;
      if (on && i < 35) g.cells[1][i] = 1;
    });
    g.ctx.update();
  },
  // Numbers Round: the numbers picked and both at work.
  'numbers-round': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    g.onInput(0, { type: 'big', n: 2 });
    g.onInput(1, { type: 'done' });
  },
  // Timeline: a row a few cards long.
  timeline: async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let k = 0; k < 6; k++) {
      let at = 0;
      while (at < g.row.length && !g.fits(g.card, at)) at++;
      g.onInput(g.turn, { type: 'place', at });
      g.nextTurn();
    }
  },
  // Roulette: a spin landed, both bets showing.
  roulette: async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    g.chips = [1150, 880];
    g.spin = 4;
    g.history = [17, 0, 32];
    g.onInput(0, { type: 'bet', spot: 'n17', amount: 50 });
    g.onInput(0, { type: 'bet', spot: 'red', amount: 100 });
    g.onInput(1, { type: 'bet', spot: 'odd', amount: 100 });
    g.onInput(0, { type: 'done' });
    g.onInput(1, { type: 'done' });
    await sleep(6500);
  },
  // Slide Puzzle Race: both a few slides in.
  'slide-race': botMoves(8, 200),
  // Craps: the point's on, both bets showing, one backed with odds.
  craps: async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    g.chips = [1120, 940];
    g.round = 3;
    g.onInput(0, { type: 'bet', side: 'pass', amount: 100 });
    g.onInput(1, { type: 'bet', side: 'dont', amount: 50 });
    const seq = [0.5, 0.2, 0.8, 0.4];
    g.rng = () => seq.shift() ?? 0.5;
    g.onInput(g.shooter, { type: 'roll' });
    await sleep(1800);
    g.onInput(0, { type: 'odds', times: 1 });
    g.onInput(1, { type: 'odds', times: 0 });
    g.onInput(g.shooter, { type: 'roll' });
    await sleep(1800);
  },
  // Lander Duel: both landers on their way down, engines lit.
  'lander-duel': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'play'; w++) await sleep(100);
    const memory = [{}, {}];
    for (let k = 0; k < 120; k++) {
      for (const slot of [0, 1]) {
        const move = liveRoom.gameDef.bot(g.botView(slot), slot ? 'easy' : 'hard', Math.random, 0, memory[slot]);
        if (move) g.onInput(slot, k > 110 ? { ...move, thrust: true } : move);
      }
      await sleep(33);
    }
  },
  // Bubble Duel: a few shots in on both boards.
  'bubble-duel': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'play'; w++) await sleep(100);
    for (let k = 0; k < 7; k++) {
      for (const slot of [0, 1]) {
        const move = liveRoom.gameDef.bot(g.playerView(slot), 'hard');
        if (move) g.onInput(slot, move);
      }
      await sleep(450);
    }
    await sleep(900);
  },
  // Darts: mid-turn, two darts in, aiming at the treble 20.
  darts: async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'aim'; w++) await sleep(100);
    g.left = g.turn === 0 ? [121, 160] : [160, 121];
    g.last[1 - g.turn] = [{ x: 0.02, y: -0.6, n: 20, mult: 3, score: 60, label: 'T20', good: true }, { x: -0.1, y: -0.45, n: 5, mult: 1, score: 5, label: '5', good: true }, { x: 0.05, y: -0.4, n: 20, mult: 1, score: 20, label: '20', good: true }];
    g.darts = [{ x: 0.01, y: -0.61, n: 20, mult: 3, score: 60, label: 'T20', good: true }, { x: 0.08, y: -0.5, n: 1, mult: 1, score: 1, label: '1', good: true }];
    g.aim = { x: 0, y: -0.6 };
    g.ctx.update();
    await sleep(500);
  },
  // Outbreak: a few turns in, cubes spreading and the two of you out on the map.
  outbreak: async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let k = 0; k < 400 && g.turnNo < 7 && g.phase !== 'over'; k++) {
      const slot = g.phase === 'discard' ? g.discarder : g.turn;
      const move = liveRoom.gameDef.bot(g.playerView(slot), 'hard', Math.random, 0, {});
      if (move) g.onInput(slot, move);
    }
    g.ctx.update();
    await sleep(300);
  },
  // Heist: a dozen steps in, a door open and a guard in sight of the thief.
  heist: async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    const memory = [{}, {}];
    for (let k = 0; k < 300 && g.tick < 34 && g.phase === 'play'; k++) {
      for (const slot of [g.hackerSlot, g.thiefSlot]) {
        const move = liveRoom.gameDef.bot(g.playerView(slot), 'hard', Math.random, 0, memory[slot]);
        if (move) g.onInput(slot, move);
      }
    }
    g.ctx.update();
    await sleep(300);
  },
  // Starship Crew: mid-wave, a drone and a gunship closing in, shots flying, the shield up.
  'starship-crew': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 60 && g.phase !== 'play'; w++) await sleep(100);
    const now = g.ctx.now();
    g.wave = 3;
    g.kills = 14;
    g.ship.hull = 4;
    g.broken.engine = true;
    g.queue = ['drone', 'drone', 'rock'];
    g.spawnAt = Infinity;
    g.ship.x = 7;
    g.ship.y = 5;
    g.ship.turret = -0.5;
    const foe = (kind, x, y, vx, vy, hp) => ({ id: ++g.ids, kind, x, y, vx, vy, hp, born: now, fireAt: Infinity, hitAt: -Infinity });
    g.foes = [foe('drone', 11, 2.6, -1.8, 0.9, 1), foe('drone', 3, 7.6, 1.5, -1, 1), foe('gunship', 12.5, 6.5, 0, 0, 2), foe('rock', 2.5, 2, 0.5, 0.3, 3)];
    g.foeShots = [{ x: 10.5, y: 6, vx: -3.5, vy: -1, born: now }];
    g.shots = [{ x: 8.2, y: 4.35, vx: 10.5, vy: -5.7, born: now }, { x: 9.3, y: 3.75, vx: 10.5, vy: -5.7, born: now }];
    // (frozen there for the picture)
    g.steer = () => {};
    g.step = () => {};
    g.ctx.update();
    await sleep(300);
  },
  // Worm Artillery: four shots in, a few holes dug, the next worm taking aim.
  'worm-artillery': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let k = 0; k < 400 && g.shots < 4 && g.phase !== 'over'; k++) {
      if (g.phase === 'flying') { g.clearTimer(); g.land(); continue; }
      if (g.phase === 'after') { g.clearTimer(); g.afterShot(); continue; }
      const move = liveRoom.gameDef.bot(g.playerView(g.side), 'easy', Math.random, 0, {});
      if (move) g.onInput(g.side, move);
    }
    if (g.phase === 'flying') { g.clearTimer(); g.land(); }
    if (g.phase === 'after') { g.clearTimer(); g.afterShot(); }
    g.ctx.update();
    await sleep(300);
  },
  // Property Tycoon: a dozen rounds in, streets bought and the first houses up.
  'property-tycoon': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let k = 0; k < 3000 && g.round < 16 && g.phase !== 'over'; k++) {
      const move = liveRoom.gameDef.bot(g.playerView(g.turn), 'hard', Math.random, 0, {});
      if (move) g.onInput(g.turn, move);
    }
    g.ctx.update();
    await sleep(300);
  },
  // Hex Island: set out and a few turns in, roads and villages spread over the island.
  'hex-island': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let k = 0; k < 2000 && !(g.turns >= 24 && g.phase === 'build') && g.phase !== 'over'; k++) {
      const move = liveRoom.gameDef.bot(g.playerView(g.turn), 'hard', Math.random, 0, {});
      if (move) g.onInput(g.turn, move);
    }
    g.ctx.update();
    await sleep(300);
  },
  // Train Routes: tickets chosen and a few routes claimed.
  'train-routes': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (const s of [0, 1]) if (g.offer[s]) g.keep(s, [true, true, false]);
    for (let k = 0; k < 400 && g.owner.filter((o) => o !== null).length < 12 && g.phase !== 'over'; k++) {
      const move = liveRoom.gameDef.bot(g.playerView(g.turn), 'hard', Math.random, 0, {});
      if (move) g.onInput(g.turn, move);
    }
    g.ctx.update();
    await sleep(300);
  },
  // Castles & Roads: a dozen tiles down, followers out, a tile in hand.
  'castles-roads': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let k = 0; k < 60 && !(g.order.length >= 16 && g.phase === 'place') && g.phase !== 'over'; k++) {
      const move = liveRoom.gameDef.bot(g.playerView(g.turn), 'hard', Math.random, 0, {});
      if (move) g.onInput(g.turn, move);
    }
    g.ctx.update();
    await sleep(300);
  },
  // Spot the Change: the hunt under way, a change found by each.
  'spot-change': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'play'; w++) await sleep(100);
    g.onInput(0, { type: 'tap', cell: g.changes[0].cell });
    g.onInput(1, { type: 'tap', cell: g.changes[1].cell });
    g.onInput(0, { type: 'tap', cell: g.changes[2].cell });
    await sleep(300);
  },
  // Hex Island Duel: a few rounds in, both realms grown, mid-turn after the roll.
  'hex-island-duel': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let k = 0; k < 400 && g.phase !== 'over'; k++) {
      if (g.round >= 5 && g.phase === 'build' && !g.trading && Math.max(g.points(0), g.points(1)) < g.goal - 1) break;
      const move = liveRoom.gameDef.bot(g.playerView(g.turn), 'hard', Math.random, 0, {});
      if (move) g.onInput(g.turn, move);
    }
    g.ctx.update();
    await sleep(300);
  },
  // Pinball Duel: a rally under way, the ball up the table and a flipper just swung.
  'pinball-duel': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'play'; w++) await sleep(100);
    const memory = [{}, {}];
    for (let k = 0; k < 250 && g.phase === 'play'; k++) {
      for (const slot of [0, 1]) {
        const move = liveRoom.gameDef.bot(g.playerView(slot), 'hard', Math.random, 0, memory[slot]);
        if (move) g.onInput(slot, move);
      }
      if (k > 40 && g.hits > 0 && g.ball && Math.abs(g.ball.x - 8) < 3.5) break;
      await sleep(30);
    }
  },
  // Dodgeball: a rally under way, the ball in the air.
  dodgeball: async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'play'; w++) await sleep(100);
    const memory = [{}, {}];
    for (let k = 0; k < 200 && g.phase === 'play'; k++) {
      for (const slot of [0, 1]) {
        const move = liveRoom.gameDef.bot(g.playerView(slot), 'hard', Math.random, 0, memory[slot]);
        if (move) g.onInput(slot, move);
      }
      if (k > 60 && g.ball.state === 'flying' && Math.abs(g.ball.x - 8) < 2) break;
      await sleep(40);
    }
    g.onInput(0, { type: 'move', x: 0, y: 0 });
    g.onInput(1, { type: 'move', x: 0, y: 0 });
  },
  // Horse Race Bets: both bets down and the field halfway down the track.
  'horse-race': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'bet'; w++) await sleep(100);
    g.onInput(0, { type: 'bet', horse: 2, amount: 100 });
    g.onInput(1, { type: 'bet', horse: 4, amount: 60 });
    g.onInput(0, { type: 'done' });
    g.onInput(1, { type: 'done' });
    await sleep(6500);
  },
  // Road Crossing Race: both frogs on their way up, one on the road and one out on the logs.
  'road-crossing': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'play'; w++) await sleep(100);
    g.crossings = [2, 1];
    for (let k = 0; k < 70 && g.phase === 'play'; k++) {
      for (const slot of [0, 1]) {
        const move = liveRoom.gameDef.bot(g.playerView(slot), 'hard');
        if (move && (slot === 0 || k % 2)) g.onInput(slot, move);
      }
      if (g.frogs[0].row <= 3) break;
      await sleep(90);
    }
  },
  // Maze Chase: a run under way, a lane of dots eaten and the ghost out hunting.
  'maze-chase': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'play'; w++) await sleep(100);
    g.ghost.until = 0;
    const memory = [{}, {}];
    for (let k = 0; k < 90 && g.phase === 'play'; k++) {
      for (const slot of [0, 1]) {
        const move = liveRoom.gameDef.bot(g.playerView(slot), slot === g.runnerSlot ? 'hard' : 'easy', Math.random, 0, memory[slot]);
        if (move) g.onInput(slot, move);
      }
      await sleep(50);
    }
  },
  // Gem Swap Duel: half a minute in, a few stones on each board.
  'gem-swap-duel': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'play'; w++) await sleep(100);
    for (let k = 0; k < 8; k++) {
      for (const slot of [0, 1]) {
        const move = liveRoom.gameDef.bot(g.playerView(slot), 'hard');
        if (move) g.onInput(slot, move);
      }
      await sleep(250);
    }
    g.boards[0].drop(3);
    g.boards[1].drop(2);
    g.endsAt = Date.now() + 47000;
    await sleep(1500);
  },
  // Higher or Lower Stats: a reveal, both picks shown.
  'higher-lower-stats': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'guess'; w++) await sleep(100);
    g.scores = [340, 290];
    g.round = 4;
    g.onInput(0, { type: 'pick', higher: g.pair.higher });
    await sleep(700);
    g.onInput(1, { type: 'pick', higher: !g.pair.higher });
    await sleep(400);
  },
  // Money Ladder: a few rungs up, a lifeline used, Ben locked in.
  'money-ladder': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'question'; w++) await sleep(100);
    Object.assign(g.players[0], { rung: 6, peak: 6, bank: 2000 });
    Object.assign(g.players[1], { rung: 5, peak: 5, bank: 1000, lifelines: { half: false, crowd: true } });
    g.round = 7;
    g.onInput(1, { type: 'answer', choice: g.question.correct });
    await sleep(500);
  },
  // Quiz Board: a clue up, Ana's wrong answer crossed off, Ben to steal.
  'quiz-board': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'pick'; w++) await sleep(100);
    g.cats.forEach((c, i) => { c.cells[0].used = true; c.cells[0].by = i % 2; if (i < 2) { c.cells[1].used = true; c.cells[1].by = 1 - (i % 2); } });
    g.scores = [300, 400];
    g.onInput(g.picker, { type: 'pick', col: 2, row: 2 });
    const q = g.cats[2].cells[2].q;
    g.onInput(0, { type: 'answer', choice: (q.correct + 1) % 4 });
    await sleep(600);
  },
  // Map Pin: a reveal, both pins and the real spot.
  'map-pin': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    for (let w = 0; w < 50 && g.phase !== 'aim'; w++) await sleep(100);
    const p = g.places[0];
    g.onInput(0, { type: 'pin', lat: Math.min(80, p.lat + 4), lon: p.lon - 6, lock: true });
    g.onInput(1, { type: 'pin', lat: Math.max(-55, p.lat - 9), lon: p.lon + 14, lock: true });
    await sleep(900);
  },
  // Flags and Capitals: a flag up, Ben's wrong answer crossed off.
  'flags-capitals': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    const k = g.questions.findIndex((q) => q.kind === 'flag');
    [g.questions[0], g.questions[k]] = [g.questions[k], g.questions[0]];
    await sleep(3000);
    g.onInput(1, { type: 'answer', choice: (g.questions[g.index].correct + 1) % 4 });
  },
  // Fireworks Show: a few turns in, some fireworks going up.
  'fireworks-show': botMoves(10, 200),
  // Silent Count: level 4, a few cards down in order.
  'silent-count': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    g.nextLevel(); g.nextLevel(); g.nextLevel();
    g.onInput(0, { type: 'ready' });
    g.onInput(1, { type: 'ready' });
    for (let i = 0; i < 3; i++) g.onInput(g.hands[0][0] < g.hands[1][0] ? 0 : 1, { type: 'play' });
    await sleep(600);
  },
  // Number Tiles: a few sets already down (taken from the pool), then a couple of turns.
  'number-tiles': async () => {
    for (let w = 0; w < 30 && !(liveRoom.game && liveRoom.game.game); w++) await sleep(100);
    const g = liveRoom.game.game;
    const sets = [['R3a', 'R4a', 'R5a', 'R6a'], ['B9a', 'O9a', 'K9a'], ['K10a', 'K11a', 'K12a', 'K13a'], ['O1a', 'O2a', 'O3a'], ['R8b', 'B8b', 'O8b', 'K8b'], ['B4b', 'B5b', 'B6b', 'B7b', 'B8a']];
    const used = new Set(sets.flat());
    g.pool = g.pool.filter((t) => !used.has(t));
    g.racks = g.racks.map((r) => r.filter((t) => !used.has(t)));
    g.table = sets;
    g.melded = [true, true];
    g.lastMove = { by: 1, kind: 'play', tiles: sets[5], n: ++g.n };
    g.ctx.update();
  },
  'property-deal': botMoves(14),
  // A solo game a little way in: Dog Park with a few balls and a dog down.
  dogpark: async (players) => {
    for (const cell of [0, 1, 5, 6]) { players[0].emit('game:input', { type: 'mark', cell, mark: 1 }); await sleep(120); }
    players[0].emit('game:input', { type: 'mark', cell: 4, mark: 2 });
  },
  // The new puzzles a little way in (a few hints put right squares down).
  tango: async (players) => {
    for (let i = 0; i < 8; i++) { players[0].emit('game:input', { type: 'hint' }); await sleep(120); }
  },
  zip: async (players) => {
    for (let i = 0; i < 9; i++) { players[0].emit('game:input', { type: 'hint' }); await sleep(120); }
  },
  traffic: async (players) => {
    players[0].emit('game:input', { type: 'hint' });
  },
  pipes: async (players) => {
    for (let i = 0; i < 12; i++) { players[0].emit('game:input', { type: 'hint' }); await sleep(100); }
  },
  futoshiki: async (players) => {
    for (let i = 0; i < 6; i++) { players[0].emit('game:input', { type: 'hint' }); await sleep(100); }
  },
  peg: async (players) => {
    // The four opening jumps go into the middle; one of them, then a hint shown.
    players[0].emit('game:input', { type: 'jump', from: 10, to: 24 });
    await sleep(200);
    players[0].emit('game:input', { type: 'hint' });
  },
  hashi: async (players) => {
    for (let i = 0; i < 4; i++) { players[0].emit('game:input', { type: 'hint' }); await sleep(100); }
  },
  slither: async (players) => {
    for (let i = 0; i < 10; i++) { players[0].emit('game:input', { type: 'hint' }); await sleep(100); }
  },
  // Mid-game boards: some squares dug, a hand dealt, a few guesses in.
  'mine-duel': async (players) => {
    for (const cell of [65, 30, 101, 77, 12, 118]) { both(players, { type: 'dig', cell }); await sleep(250); }
  },
  blackjack: async (players) => {
    both(players, { type: 'bet', amount: 100 });
    await sleep(2200);
    players[0].emit('game:input', { type: 'hit' });
  },
  // (each tries every tile: only the one whose turn it is, holding a tile that fits, gets one down)
  dominoes: async (players) => {
    const tiles = [];
    for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) tiles.push(a + '-' + b);
    for (let round = 0; round < 4; round++) {
      for (const p of players) for (const tile of tiles) for (const end of ['L', 'R']) p.emit('game:input', { type: 'play', tile, end });
      await sleep(300);
    }
  },
  'five-letters': async (players) => {
    for (const word of ['slate', 'crown']) { players[0].emit('game:input', { type: 'guess', word }); await sleep(300); }
    players[1].emit('game:input', { type: 'guess', word: 'pious' });
  },
  // (moves sent by both: only the one whose turn it is counts)
  'five-in-a-row': async (players) => {
    for (const [x, y] of [[7, 7], [8, 8], [8, 7], [9, 7], [6, 7], [5, 7], [7, 8], [7, 6], [9, 9]]) { both(players, { type: 'place', cell: y * 15 + x }); await sleep(200); }
  },
  morris: async (players) => {
    for (const at of [0, 9, 2, 17, 19, 12, 22, 6, 14]) { both(players, { type: 'place', at }); await sleep(200); }
  },
  'code-breaker': async (players) => {
    players[0].emit('game:input', { type: 'code', code: '4071' });
    players[1].emit('game:input', { type: 'code', code: '9265' });
    await sleep(400);
    for (const guess of ['1234', '5678', '2591', '4017']) { both(players, { type: 'guess', guess }); await sleep(300); }
  },
  hangman: async (players) => {
    players[0].emit('game:input', { type: 'word', word: 'garden' });
    players[1].emit('game:input', { type: 'word', word: 'puzzle' });
    await sleep(400);
    for (const letter of 'eatsr') { players[0].emit('game:input', { type: 'letter', letter }); await sleep(150); }
    for (const letter of 'eaorn') { players[1].emit('game:input', { type: 'letter', letter }); await sleep(150); }
  },
  // The new card games a little way in.
  holdem: async (players) => {
    for (let k = 0; k < 4; k++) { both(players, { type: 'act', action: 'call' }); await sleep(150); both(players, { type: 'act', action: 'check' }); await sleep(1400); }
  },
  speed: async () => { await sleep(500); }, // (before the idle flip turns the spares over)
  cribbage: async (players) => {
    both(players, { type: 'discard', cards: [0, 1] });
    await sleep(2200);
    for (let k = 0; k < 3; k++) { for (const p of players) for (let i = 0; i < 4; i++) p.emit('game:input', { type: 'lay', card: i }); await sleep(400); }
  },
  'lucky-seven': async (players) => {
    for (let k = 0; k < 5; k++) { both(players, { type: 'flip' }); await sleep(300); }
  },
  'video-poker': async (players) => {
    players[0].emit('game:input', { type: 'hold', hold: [true, true, false, false, false] });
    players[1].emit('game:input', { type: 'hold', hold: [false, false, true, true, true] });
  },
  spades: async (players) => {
    for (let k = 0; k < 10; k++) { both(players, { type: 'draw', keep: k % 3 > 0 }); await sleep(250); }
  },
  hearts: async (players) => {
    for (let k = 0; k < 10; k++) { both(players, { type: 'draw', keep: k % 3 > 0 }); await sleep(250); }
  },
  hex: async (players) => {
    for (const cell of [40, 31, 49, 39, 58, 48, 67, 41, 22, 50]) { both(players, { type: 'place', cell }); await sleep(250); }
  },
  'ultimate-ttt': async (players) => {
    for (const cell of [40, 36, 4, 44, 76, 41, 49, 0, 8]) { both(players, { type: 'place', cell }); await sleep(250); }
  },
  'red-dog': async (players) => {
    for (let k = 0; k < 4; k++) { both(players, { type: 'raise', raise: k % 3 }); await sleep(1500); }
  },
  baccarat: async (players) => {
    players[0].emit('game:input', { type: 'bet', side: 'banker', amount: 200 });
    players[1].emit('game:input', { type: 'bet', side: 'player', amount: 100 });
  },
  'shut-the-box': async (players) => {
    both(players, { type: 'roll', dice: 2 });
    await sleep(400);
  },
  farkle: async (players) => { both(players, { type: 'roll' }); },
  go: async (players) => {
    for (const cell of [40, 30, 22, 32, 50, 58, 48, 49, 39, 31, 20, 60]) { both(players, { type: 'place', cell }); await sleep(250); }
  },
  'wall-race': async (players) => {
    both(players, { type: 'step', cell: 67 });
    await sleep(250);
    both(players, { type: 'wall', dir: 'h', k: 51 });
    await sleep(250);
    both(players, { type: 'wall', dir: 'v', k: 19 });
    await sleep(250);
    both(players, { type: 'step', cell: 13 });
  },
  'chinese-checkers': async (players) => {
    for (const [from, to] of [[115, 102], [3, 16], [120, 104], [0, 14], [111, 89], [4, 17]]) { both(players, { type: 'move', from, to }); await sleep(300); }
  },
  'who-is-it': async (players) => {
    for (const q of ['glasses', 'hat', 'long', 'beard']) { both(players, { type: 'ask', q }); await sleep(300); }
  },
  'snakes-ladders': async (players) => {
    for (let k = 0; k < 6; k++) { both(players, { type: 'roll' }); await sleep(200); both(players, { type: 'move', die: k % 2 }); await sleep(1600); }
  },
  'pawn-race': async (players) => {
    for (let k = 0; k < 6; k++) { both(players, { type: 'move', option: 0 }); await sleep(1700); }
  },
  'hidden-ranks': async (players) => {
    both(players, { type: 'ready' });
    await sleep(600);
  },
  'word-tiles': async (players) => {
    both(players, { type: 'pass' }); // (a turn for the other to show the board; the real plays need racks)
  },
  // The guessing games at a reveal.
  'which-box': async (players) => { both(players, { type: 'pick', box: 1 }); },
  'odd-even': async (players) => {
    players[0].emit('game:input', { type: 'pick', fingers: 3 });
    players[1].emit('game:input', { type: 'pick', fingers: 4 });
  },
  'kart-race': race,
  'kart-race-3d': race,
  'sketch-guess': async (players) => {
    both(players, { type: 'choose', index: 0 }); // (only the drawer's counts)
    await sleep(800);
    HOUSE.forEach((pts) => both(players, { type: 'draw', newStroke: true, color: 0, pts }));
  },
};

const only = process.argv.slice(2);
const games = listGames().filter((g) => !only.length || only.includes(g.solo && g.bothModes ? 'solo:' + g.id : g.id)); // ('solo:snake': just a game's 1 player picture)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark-previews-'));
const hub = createApp({ port: 0, dataDir: dir, https: false });
const { port } = await hub.listen();
const base = `http://127.0.0.1:${port}`;
const browser = await chromium.launch();
// A smaller picture than the TV (a preview, not a wallpaper): 1280 x 800 drawn at 0.6.
const tv = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 0.6 });
await tv.goto(base + '/host/');
await tv.waitForFunction("/^[A-Z]{4}$/.test(document.getElementById('room-code').textContent)"); // (runs in the page)
const code = await tv.textContent('#room-code');
liveRoom = hub.rooms.get(code);
const players = [];
for (const name of ['Ana', 'Ben']) {
  const s = connect(base, { transports: ['websocket'], forceNew: true });
  await emit(s, 'player:join', { code, name });
  players.push(s);
}
for (const g of games) {
  await emit(players[0], 'lobby:mode', { mode: g.solo ? 'solo' : 'duo' }); // (the solo games are the 1 player lobby's)
  const res = await emit(players[0], 'lobby:start', { gameId: g.id });
  if (!res || !res.ok) { console.log(g.id, 'did not start:', res && res.error); continue; }
  await sleep(800);
  players[0].emit('game:input', { type: 'go' }); // (past the setup screen, on its usual settings)
  if (NUDGE[g.id]) await NUDGE[g.id](players);
  await sleep(WAIT[g.id] || 4500);
  // (a game for both modes: its 1 player picture is preview-solo.jpg)
  const out = path.join(ROOT, 'public', 'games', g.id, g.solo && g.bothModes ? 'preview-solo.jpg' : 'preview.jpg');
  await tv.locator('#stage').screenshot({ path: out, type: 'jpeg', quality: 72 });
  console.log(g.id, Math.round(fs.statSync(out).size / 1024) + ' KB');
  players[0].emit('lobby:return');
  await sleep(700);
}
players.forEach((s) => s.close());
await browser.close();
await hub.close();
fs.rmSync(dir, { recursive: true, force: true });
