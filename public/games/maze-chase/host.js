// Maze Chase on the TV (server/games/maze-chase.js): the maze big in the middle, both scores and
// who's running above it, and the round's story in a banner.
(function () {
  Ark.loadCss('/games/maze-chase/style.css');
  const ready = Ark.loadScript('/games/maze-chase/draw.js');
  const esc = Ark.escapeHtml;
  // Controller: D-pad / stick steer; the face buttons work as a diamond too.
  const PAD_DIRS = { UP: 'up', DOWN: 'down', LEFT: 'left', RIGHT: 'right', Y: 'up', A: 'down', X: 'left', B: 'right' };

  let root = null;
  let maze = null;
  let raf = null;
  let view = null;
  let topKey = '';
  let bannerKey = '';

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  function secs(ms) {
    return Math.ceil(ms / 1000);
  }

  function top(v) {
    const side = function (slot) {
      const runs = slot === v.runnerSlot;
      return '<div class="mc-side p' + (slot + 1) + '"><div class="mc-name">' + nameOf(v, slot) + '</div>' +
        '<div class="mc-score">' + v.scores[slot] + '</div>' +
        '<div class="mc-role">' + (v.phase === 'over' ? '' : runs ? '🟡 running' : '👻 the ghost') + '</div></div>';
    };
    const mid = v.phase === 'over' ? '<div class="mc-round">Final score</div>' :
      '<div class="mc-round">Round ' + v.round + ' of ' + v.rounds + '</div>' +
      '<div class="mc-clock">' + secs(v.leftMs) + '</div>' +
      '<div class="mc-run">This run: <b>' + v.roundPts + '</b> · ' + v.dotsLeft + ' dots left</div>';
    return side(0) + '<div class="mc-mid">' + mid + '</div>' + side(1);
  }

  function banner(v) {
    const runner = v.runnerSlot;
    if (v.phase === 'countdown') {
      return '<div class="big">' + v.countdown + '</div><div class="sub">' + nameOf(v, runner) + ' eats the dots · ' + nameOf(v, 1 - runner) + ' is the ghost</div>';
    }
    if (v.phase === 'result' && v.result) {
      const r = v.result;
      const how = r.how === 'caught' ? '👻 Caught! +' + r.ghostPts + ' to ' + nameOf(v, 1 - r.runner) :
        r.how === 'clear' ? '✨ Every dot eaten! +500' : "⏱️ Time's up!";
      return '<div class="mid">' + how + '</div><div class="sub">' + nameOf(v, r.runner) + ' scored ' + r.pts + ' this run' +
        (r.eaten ? ' (ate the ghost ' + (r.eaten === 1 ? 'once' : r.eaten + ' times') + ')' : '') + '. Swap!</div>';
    }
    if (v.phase === 'over') {
      const result = v.winner === null ? '<span class="ark-result draw">A draw!</span>' :
        '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins!</span>';
      return '<div class="mid">' + result + '</div><div class="sub">' + v.scores[0] + ' – ' + v.scores[1] + ' · Rematch or head back from your phones or controllers.</div>';
    }
    return '';
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (maze) maze.draw(now);
  }

  Ark.register('host', 'maze-chase', {
    // Sound: chomping now and then, a whoosh for a power pellet, a point for eating the ghost.
    sounds: function (prev, v) {
      const out = [];
      if (v.phase === 'countdown' && (prev.phase !== 'countdown' || prev.countdown !== v.countdown)) out.push('tick');
      if (v.phase === 'play' && prev.phase === 'countdown') out.push('go');
      if (v.round === prev.round && v.dotsLeft < prev.dotsLeft) {
        if (v.ghost.state === 'scared' && prev.ghost.state !== 'scared') out.push('whoosh');
        else if (v.dotsLeft % 3 === 0) out.push('eat');
      }
      if (v.ghost.state === 'eyes' && prev.ghost.state !== 'eyes') out.push('point');
      if (v.phase !== prev.phase && v.result) out.push(v.result.how === 'caught' ? 'crash' : v.result.how === 'clear' ? 'fanfare' : 'close');
      return out;
    },
    padHint: 'D-pad or stick to steer (Y↑ A↓ X← B→ work too) · press a turn early and it waits for the opening · A: rematch at the end',
    pad: function (btn, v) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      return PAD_DIRS[btn] ? { type: 'turn', dir: PAD_DIRS[btn] } : null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'mc-host';
      root.innerHTML = '<div class="mc-top"></div><div class="mc-arena"><canvas></canvas><div class="mc-banner"></div></div>';
      el.appendChild(root);
      const mounted = root;
      ready.then(function () {
        if (root !== mounted) return;
        maze = window.ArkMaze.create(root.querySelector('canvas'), { fitHeight: true });
        if (view) maze.set(view);
      });
      raf = requestAnimationFrame(frame);
    },
    update: function (v) {
      view = v;
      if (maze) maze.set(v);
      const tk = top(v);
      if (tk !== topKey) {
        topKey = tk;
        root.querySelector('.mc-top').innerHTML = tk;
      }
      const bk = banner(v);
      if (bk !== bannerKey) {
        bannerKey = bk;
        const b = root.querySelector('.mc-banner');
        if (bk) b.innerHTML = bk; // (keeps its last words while it fades out)
        b.classList.toggle('show', !!bk);
      }
    },
    unmount: function () {
      cancelAnimationFrame(raf);
      root = maze = view = null;
      topKey = bannerKey = '';
    },
  });
})();
