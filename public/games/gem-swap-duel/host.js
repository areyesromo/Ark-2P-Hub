// Gem Swap Duel on the TV (server/games/gem-swap-duel.js): both boards side by side, drawn by Gem
// Swap's board (public/games/gems/board.js), with the scores and the clock between. A player on a
// controller gets a cursor on their board: the D-pad moves it, A picks a gem, a direction swaps it.
(function () {
  Ark.loadCss('/games/gems/style.css');
  Ark.loadCss('/games/gem-swap-duel/style.css');
  const ready = Ark.loadScript('/games/gems/board.js');
  const esc = Ark.escapeHtml;
  const STEP = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };

  let root = null;
  let boards = [null, null];
  let view = null;
  let viewAt = 0;
  let tick = null;
  let hits = [0, 0];
  const pads = [{ cursor: 27, picked: null }, { cursor: 27, picked: null }];

  function marks(slot) {
    const p = view && view.players[slot];
    const local = p && p.local && !p.bot && view.phase === 'play'; // (the computer's seat is local too)
    return local ? { cursor: pads[slot].cursor, selected: pads[slot].picked } : { cursor: null, selected: null };
  }

  function render() {
    if (!view || !root) return;
    const v = view;
    [0, 1].forEach(function (s) {
      const b = v.boards[s];
      if (boards[s]) boards[s].show(b, marks(s));
      const side = root.querySelector('.gd-side.p' + (s + 1));
      side.querySelector('.gd-score').textContent = b.score.toLocaleString('en-US');
      side.querySelector('.gd-sent').textContent = b.sent ? '🪨 ' + b.sent + ' sent' : '';
      const n = b.incoming ? b.incoming.n : 0;
      if (n !== hits[s]) {
        const frame = side.querySelector('.gems-frame');
        if (hits[s] !== null && n > hits[s]) {
          frame.classList.remove('hit');
          void frame.offsetWidth; // (restart the shake)
          frame.classList.add('hit');
          const flash = side.querySelector('.gd-flash');
          flash.textContent = '+' + b.incoming.cells.length + ' 🪨';
          flash.classList.remove('show');
          void flash.offsetWidth;
          flash.classList.add('show');
        }
        hits[s] = n;
      }
    });
    let mid;
    if (v.phase === 'countdown') mid = '<div class="gd-count">' + v.countdown + '</div>';
    else if (v.phase === 'over') {
      mid = (v.winner === null ? '<div class="gd-big ark-result draw">A draw!</div>' : '<div class="gd-big ark-result won"><span class="p' + (v.winner + 1) + '-text">' + esc(v.players[v.winner].name) + '</span> wins!</div>') +
        '<p class="muted">Rematch from a phone, or A on a controller.</p>';
    } else mid = '<div class="gd-clock"></div><div class="muted">Chains and lines of 4 or 5 send stones</div>';
    const m = root.querySelector('.gd-mid');
    if (m.getAttribute('data-k') !== v.phase + v.countdown + v.winner) {
      m.setAttribute('data-k', v.phase + v.countdown + v.winner);
      m.innerHTML = mid;
    }
    clock();
  }

  function clock() {
    const el = root && root.querySelector('.gd-clock');
    if (!el || !view) return;
    const left = Math.ceil(Math.max(0, view.leftMs - (performance.now() - viewAt)) / 1000);
    el.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    el.classList.toggle('low', left <= 10);
  }

  Ark.register('host', 'gem-swap-duel', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'play' && prev.phase === 'countdown') return ['go'];
      if (v.phase === 'countdown' && v.countdown !== prev.countdown) return ['tick'];
      const out = [];
      v.boards.forEach(function (b, s) {
        const was = prev.boards[s];
        if (b.swaps > was.swaps) out.push(b.last.steps.length > 1 ? 'correct' : 'drop');
        if (b.nope > was.nope) out.push('wrong');
        if ((b.incoming ? b.incoming.n : 0) > (was.incoming ? was.incoming.n : 0)) out.push('drop');
      });
      return out;
    },
    padHint: 'D-pad moves · A picks a gem, then a direction swaps it · B lets go · A: rematch at the end',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (v.phase !== 'play' || (slot !== 0 && slot !== 1)) return null;
      const pad = pads[slot];
      const n = v.boards[slot].size;
      const step = STEP[btn];
      if (step) {
        const x = (pad.cursor % n) + step[0];
        const y = Math.floor(pad.cursor / n) + step[1];
        if (x < 0 || y < 0 || x >= n || y >= n) return null;
        const to = y * n + x;
        if (pad.picked !== null) {
          const from = pad.picked;
          pad.picked = null;
          pad.cursor = to;
          render();
          return { type: 'swap', a: from, b: to };
        }
        pad.cursor = to;
        render();
        return null;
      }
      if (btn === 'A') pad.picked = pad.picked === pad.cursor ? null : pad.cursor;
      else if (btn === 'B') pad.picked = null;
      render();
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'gd-host';
      const side = function (s) {
        return '<div class="gd-side p' + (s + 1) + '"><div class="gd-head"><span class="gd-name p' + (s + 1) + '-text"></span><span class="gd-score">0</span></div>' +
          '<div class="gd-wrap"><div class="gems-frame"><div class="gems-cells"></div></div><div class="gd-flash"></div></div><div class="gd-sent muted"></div></div>';
      };
      root.innerHTML = side(0) + '<div class="gd-mid"></div>' + side(1);
      el.appendChild(root);
      const mounted = root;
      ready.then(function () {
        if (root !== mounted) return;
        boards = [0, 1].map(function (s) { return window.ArkGems.create(root.querySelector('.gd-side.p' + (s + 1) + ' .gems-cells')); });
        render();
      });
      tick = setInterval(clock, 250);
    },
    update: function (v) {
      if (!view || view.phase === 'over') hits = [null, null];
      view = v;
      viewAt = performance.now();
      if (root) {
        [0, 1].forEach(function (s) { root.querySelector('.gd-side.p' + (s + 1) + ' .gd-name').textContent = v.players[s].name; });
      }
      render();
    },
    unmount: function () {
      clearInterval(tick);
      boards.forEach(function (b) { if (b) b.stop(); });
      root = view = null;
      boards = [null, null];
      hits = [0, 0];
      pads.forEach(function (p) { p.cursor = 27; p.picked = null; });
    },
  });
})();
