(function () {
  Ark.loadCss('/games/sudoku-race/style.css');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';
  const toFill = (v) => v.given.filter(function (x) { return !x; }).length;

  // A player's progress: the given numbers, and their filled squares in their colour (no numbers).
  function mini(v, s) {
    const sol = v.result && v.result.solution;
    let html = '<div class="sr-mini">';
    for (let i = 0; i < 81; i++) {
      const r = Math.floor(i / 9);
      const c = i % 9;
      let cls = (c === 2 || c === 5 ? ' r' : '') + (r === 2 || r === 5 ? ' b' : '');
      let inner = '';
      if (v.given[i]) inner = v.grid[i];
      else if (v.done[s][i]) cls += ' on p' + (s + 1);
      else if (sol) { inner = sol[i]; cls += ' ans'; }
      html += '<span class="' + cls.trim() + '">' + inner + '</span>';
    }
    return html + '</div>';
  }

  function side(v, s) {
    const filled = v.done[s].filter(Boolean).length;
    const lock = v.phase === 'play' && v.lockLeftMs[s] - (Date.now() - gotAt) > 0;
    return '<div class="sr-side"><header>' + nameOf(v, s) + (v.need > 1 ? ' <b>' + v.wins[s] + '</b>' : '') + '</header>' +
      mini(v, s) + '<span class="count"><strong>' + filled + '</strong> / ' + toFill(v) + ' · ' + v.mistakes[s] + (v.mistakes[s] === 1 ? ' slip' : ' slips') + '</span>' +
      '<span class="lock">' + (lock ? '✗ Wrong number: waiting…' : '') + '</span></div>';
  }

  function say(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>';
    if (v.phase === 'between') {
      const r = v.result;
      if (r.winner === null) return 'Time! Level on squares: nobody takes it';
      return nameOf(v, r.winner) + (r.how === 'time' ? ' filled more' : ' solved it') + '!';
    }
    return 'Fill every row, column and box with 1 to 9';
  }

  function render() {
    if (!root || !view) return;
    const v = view;
    const ms = v.phase === 'play' ? v.elapsedMs + (Date.now() - gotAt) : v.elapsedMs;
    root.innerHTML = side(v, 0) + '<div class="sr-mid"><span class="sr-note">' + esc(v.level) + (v.need > 1 ? ' · puzzle ' + v.puzzleNo : '') + '</span>' +
      '<span class="sr-clock">' + Ark.clock(ms) + '</span>' + (v.timed && v.phase === 'play' ? '<span class="sr-note">15 minutes a puzzle</span>' : '') +
      '<span class="sr-say">' + say(v) + '</span></div>' + side(v, 1);
  }

  Ark.register('host', 'sudoku-race', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'between' && prev.phase !== 'between') return ['correct'];
      if (v.mistakes[0] + v.mistakes[1] > prev.mistakes[0] + prev.mistakes[1]) return ['wrong'];
      if (v.filled[0] + v.filled[1] > prev.filled[0] + prev.filled[1]) return ['tick'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'sr-host';
      el.appendChild(root);
      tick = setInterval(render, 1000);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
