// Spot the Change on the TV (server/games/spot-change.js): the two pictures side by side, each
// change ringed in the colour of whoever found it. A player on a controller moves a square
// cursor over the pictures and presses A to tap.
(function () {
  Ark.loadCss('/games/spot-change/style.css');
  const ready = Ark.loadScript('/games/spot-change/pictures.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;
  const pads = {}; // a controller player's cursor: { cell }

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';
  const since = () => Date.now() - gotAt;

  function locked(v) {
    return [0, 1].filter(function (s) { return v.phase === 'play' && v.lockLeftMs[s] - since() > 0; });
  }

  function cursors(v) {
    return [0, 1].filter(function (s) { return v.players[s].local && !v.players[s].bot && v.phase === 'play'; })
      .map(function (s) { return { slot: s, cell: (pads[s] || { cell: 0 }).cell }; });
  }

  function say(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>';
    if (v.phase === 'between') {
      const r = v.result;
      const how = r.how === 'time' ? 'Time! ' : 'All found! ';
      return how + (r.winner === null ? 'Level: nobody takes it' : nameOf(v, r.winner) + ' takes the round');
    }
    if (v.phase === 'ready') return 'Get ready… <b>' + v.count + '</b> changes to find';
    const secs = v.timed ? ' · <span class="sc-secs">' + Math.ceil(Math.max(0, v.timeLeftMs - since()) / 1000) + 's</span>' : '';
    const n = window.ArkSpot.left(v);
    return '<b>' + n + '</b> ' + (n === 1 ? 'change' : 'changes') + ' left' + secs;
  }

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const opts = { locked: locked(v), cursors: cursors(v) };
    const found = function (s) {
      return '<span class="sc-found">' + nameOf(v, s) + ' <b>' + v.found[s] + '</b>' + (opts.locked.indexOf(s) >= 0 ? ' <span class="sc-wait">✗ wait</span>' : '') + '</span>';
    };
    const hide = v.phase === 'ready' ? ' hide' : '';
    root.innerHTML = Ark.scoreboardHtml(v.players, v.wins, v.need, v.round) +
      '<div class="sc-say">' + say(v) + '</div>' +
      '<div class="sc-pics"><div class="sc-frame">' + window.ArkSpot.svg(v, 'left', opts) + '</div>' +
      '<div class="sc-frame' + hide + '">' + window.ArkSpot.svg(v, 'right', opts) + '</div></div>' +
      '<div class="sc-foot">' + found(0) + found(1) + '</div>';
  }

  Ark.register('host', 'spot-change', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'between' && prev.phase !== 'between') return ['point'];
      if (v.phase === 'play' && prev.phase === 'ready') return ['go'];
      if (v.found[0] + v.found[1] > prev.found[0] + prev.found[1]) return ['correct'];
      if (v.misses[0] + v.misses[1] > prev.misses[0] + prev.misses[1]) return ['wrong'];
      return [];
    },
    padHint: '✚ move your square over the pictures · A taps it · A: rematch at the end',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (v.phase !== 'play') return null;
      const pad = pads[slot] || (pads[slot] = { cell: Math.floor(v.rows / 2) * v.cols + (slot ? v.cols - 2 : 1) });
      const c = pad.cell % v.cols;
      const r = Math.floor(pad.cell / v.cols);
      if (btn === 'A') return { type: 'tap', cell: pad.cell };
      if (btn === 'LEFT') pad.cell = r * v.cols + Math.max(0, c - 1);
      else if (btn === 'RIGHT') pad.cell = r * v.cols + Math.min(v.cols - 1, c + 1);
      else if (btn === 'UP') pad.cell = Math.max(0, r - 1) * v.cols + c;
      else if (btn === 'DOWN') pad.cell = Math.min(v.rows - 1, r + 1) * v.cols + c;
      render();
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'sc-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      // The clock, and the cross for a miss going away when the wait is over.
      tick = setInterval(function () { if (view && view.phase === 'play') render(); }, 250);
    },
    update: function (v) {
      view = v;
      gotAt = Date.now();
      render();
    },
    unmount: function () {
      clearInterval(tick);
      root = view = null;
      delete pads[0];
      delete pads[1];
    },
  });
})();
