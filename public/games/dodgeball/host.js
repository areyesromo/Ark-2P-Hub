// Dodgeball on the TV (server/games/dodgeball.js): the scoreboard, lives and the clock, the court
// big below, and the countdown and each round's end over it.
(function () {
  Ark.loadCss('/games/dodgeball/style.css');
  const ready = Ark.loadScript('/games/dodgeball/court.js');
  const esc = Ark.escapeHtml;
  const DEADZONE = 0.2;
  const ACT_BUTTONS = ['A', 'RT', 'RB', 'X'];

  let root = null;
  let court = null;
  let raf = null;
  let view = null;
  let boardKey = '';
  let statsKey = '';
  let overlayKey = '';

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  function hearts(n, max) {
    let s = '';
    for (let i = 0; i < max; i++) s += i < n ? '❤️' : '🤍';
    return s;
  }

  function clock(sec) {
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }

  function stats(v) {
    const holder = v.ball.state === 'held' ? v.ball.owner : null;
    const side = function (slot) {
      const ball = holder === slot ? '<span class="db-has">🔴</span>' : '';
      return '<span class="db-lives">' + (slot === 1 ? ball : '') + hearts(v.lives[slot], v.maxLives) + (slot === 0 ? ball : '') + '</span>';
    };
    return side(0) + '<span class="clock' + (v.timeLeft <= 10 && v.phase === 'play' ? ' low' : '') + '">' + clock(v.timeLeft) + '</span>' + side(1);
  }

  function overlay(v) {
    if (v.phase === 'countdown') return '<div class="big">' + v.countdown + '</div><div class="sub">Round ' + v.round + ' · pick up the ball, throw, dodge, catch!</div>';
    if (v.phase === 'play' && v.last) {
      const who = nameOf(v, v.last.slot);
      return v.last.kind === 'catch' ? '<div class="flash">🧤 ' + who + ' caught it!</div>' : '<div class="flash">💥 ' + who + ' is hit!</div>';
    }
    if (v.phase === 'roundEnd' && v.result) {
      const r = v.result;
      if (r.winner === null) return '<div class="sub"><strong>Time!</strong> Level on lives: nobody takes the round.</div>';
      return '<div class="sub"><strong>' + nameOf(v, r.winner) + ' takes round ' + v.round + '</strong>' + (r.how === 'time' ? ' (more lives at the whistle)' : '') + '</div>';
    }
    if (v.phase === 'over') {
      return '<div class="big"><span class="ark-result won">' + nameOf(v, v.winner) + ' wins!</span></div><div class="sub">Rematch or head back from your phones.</div>';
    }
    return '';
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (court && view) court.draw(now);
  }

  Ark.register('host', 'dodgeball', {
    // Sound: a throw whooshes, a hit booms, a catch is a smack; the round's end is a fanfare.
    sounds: function (prev, v) {
      const out = [];
      if (v.throws > prev.throws) out.push('whoosh');
      if (v.last && (!prev.last || prev.last.kind !== v.last.kind || prev.last.slot !== v.last.slot)) out.push(v.last.kind === 'catch' ? 'paddle' : 'boom');
      if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd') out.push('point');
      if (v.phase === 'over' && prev.phase !== 'over') out.push('fanfare');
      if (v.phase === 'play' && prev.phase === 'countdown') out.push('go');
      return out;
    },
    padHint: 'Stick or D-pad to move (up / down bends a throw) · A / RT throws, or catches when it\'s coming · A: rematch at the end',
    pad: function (btn, v) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      return ACT_BUTTONS.indexOf(btn) !== -1 ? { type: 'act' } : null;
    },
    padPoll: function (pad) {
      function dz(a) {
        return Math.abs(a) < DEADZONE ? 0 : (a - Math.sign(a) * DEADZONE) / (1 - DEADZONE);
      }
      let x = dz(pad.stick.x);
      let y = dz(pad.stick.y);
      if (pad.held.indexOf('LEFT') !== -1 && Math.abs(pad.stick.x) < 0.6) x = -1;
      if (pad.held.indexOf('RIGHT') !== -1 && Math.abs(pad.stick.x) < 0.6) x = 1;
      if (pad.held.indexOf('UP') !== -1 && Math.abs(pad.stick.y) < 0.6) y = -1;
      if (pad.held.indexOf('DOWN') !== -1 && Math.abs(pad.stick.y) < 0.6) y = 1;
      return { type: 'move', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'db-host';
      root.innerHTML = '<div class="db-board"></div><div class="db-stats"></div><div class="db-arena"><canvas></canvas><div class="db-overlay"></div></div>';
      el.appendChild(root);
      const mounted = root;
      ready.then(function () {
        if (root !== mounted) return;
        court = window.ArkDodge.create(root.querySelector('canvas'), {});
        if (view) court.set(view);
      });
      raf = requestAnimationFrame(frame);
    },
    update: function (v) {
      view = v;
      if (court) court.set(v);
      if (!root) return;
      const bk = v.scores.join(':') + v.round + v.players.map(function (p) { return p.name; }).join('|');
      if (bk !== boardKey) {
        boardKey = bk;
        root.querySelector('.db-board').innerHTML = Ark.scoreboardHtml(v.players, v.scores, v.winRounds, v.round);
      }
      const sk = stats(v);
      if (sk !== statsKey) {
        statsKey = sk;
        root.querySelector('.db-stats').innerHTML = sk;
      }
      const ok = overlay(v);
      if (ok !== overlayKey) {
        overlayKey = ok;
        root.querySelector('.db-overlay').innerHTML = ok;
      }
    },
    unmount: function () {
      cancelAnimationFrame(raf);
      root = court = view = null;
      boardKey = statsKey = overlayKey = '';
    },
  });
})();
