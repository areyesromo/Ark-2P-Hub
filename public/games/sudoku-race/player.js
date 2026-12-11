(function () {
  Ark.loadCss('/games/sudoku/style.css');
  Ark.loadCss('/games/sudoku-race/style.css');
  const ready = Ark.loadScript('/games/sudoku/board.js');

  let root = null;
  let field = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let selected = 40;
  let noteMode = false;
  let boardKey = '';

  const lockLeft = () => (view ? Math.max(0, view.lockLeftMs[view.you] - (Date.now() - gotAt)) : 0);
  const toFill = (v) => v.given.filter(function (x) { return !x; }).length;

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'between') return v.result.winner === null ? 'Time! Nobody takes it' : v.result.winner === me ? '<span class="won">You take this one!</span>' : '<span class="lost">They take this one</span>';
    return '⏱ ' + Ark.clock(v.elapsedMs + (Date.now() - gotAt));
  }

  function render() {
    const v = view;
    if (!v || !window.ArkSudoku || !root) return;
    const me = v.you;
    const mine = v.done[me].filter(Boolean).length;
    const theirs = v.done[1 - me].filter(Boolean).length;
    root.querySelector('.sr-ptop').innerHTML = '<span>You <b>' + mine + '</b>/' + toFill(v) + (v.need > 1 ? ' · wins ' + v.wins[me] : '') + '</span><span>Them <b>' + theirs + '</b>/' + toFill(v) + (v.need > 1 ? ' · wins ' + v.wins[1 - me] : '') + '</span>';
    root.querySelector('.sr-msg').innerHTML = message(v);
    const left = lockLeft();
    const key = JSON.stringify([v.grid, v.notes, selected, v.phase, v.puzzleNo, left > 0]);
    if (key !== boardKey) {
      boardKey = key;
      field.innerHTML = window.ArkSudoku.html({ grid: v.grid, given: v.given, notes: v.notes, clashes: [], selected: selected }) +
        (left > 0 ? '<div class="sr-locked">✗ Wrong: <span class="sr-secs"></span></div>' : '');
    }
    const secs = field.querySelector('.sr-secs');
    if (secs) secs.textContent = Math.ceil(left / 1000) + 's';
    root.querySelector('.notes-btn').classList.toggle('on', noteMode);
    root.querySelector('.notes-btn').textContent = noteMode ? '✏️ Pencil on' : '✏️ Pencil';
    const play = v.phase === 'play';
    root.querySelectorAll('.sdk-keys button, .sdk-tools button').forEach(function (b) { b.disabled = !play; });
    root.querySelector('.rematch').style.display = v.phase === 'over' ? '' : 'none';
  }

  Ark.register('player', 'sudoku-race', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'sr-phone';
      let keys = '';
      for (let n = 1; n <= 9; n++) keys += '<button data-n="' + n + '">' + n + '</button>';
      root.innerHTML = '<div class="sr-ptop"></div><p class="sr-msg"></p><div class="sdk-field"></div>' +
        '<div class="sdk-keys">' + keys + '</div>' +
        '<div class="sdk-tools"><button class="notes-btn ghost">✏️ Pencil</button><button data-n="0" class="ghost">⌫ Clear</button></div>' +
        '<button class="primary rematch" style="display:none">Rematch</button>';
      el.appendChild(root);
      field = root.querySelector('.sdk-field');
      field.addEventListener('click', function (e) {
        const cell = e.target.closest('[data-cell]');
        if (!cell) return;
        selected = Number(cell.getAttribute('data-cell'));
        api.vibrate(5);
        render();
      });
      root.addEventListener('click', function (e) {
        if (!view) return;
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        const key = e.target.closest('[data-n]');
        if (!key || view.phase !== 'play' || view.given[selected]) return;
        const n = Number(key.getAttribute('data-n'));
        api.send(noteMode && n ? { type: 'note', cell: selected, n: n } : { type: 'set', cell: selected, n: n });
        api.vibrate(8);
      });
      root.querySelector('.notes-btn').addEventListener('click', function () { noteMode = !noteMode; render(); });
      tick = setInterval(render, 500);
      ready.then(render);
    },
    update: function (v) {
      const prev = view;
      view = v;
      gotAt = Date.now();
      if (prev && v.mistakes[v.you] > prev.mistakes[v.you]) api.vibrate([60, 40, 60]);
      if (prev && prev.puzzleNo !== v.puzzleNo) selected = 40;
      render();
    },
    unmount: function () { clearInterval(tick); root = field = view = null; boardKey = ''; noteMode = false; },
  });
})();
