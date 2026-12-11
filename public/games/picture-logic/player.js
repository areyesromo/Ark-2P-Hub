(function () {
  Ark.loadCss('/games/nonogram/style.css');
  Ark.loadCss('/games/picture-logic/style.css');
  const ready = Ark.loadScript('/games/nonogram/board.js');

  let root = null;
  let board = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let cross = false; // tapping crosses out instead of filling
  let drag = null; // { mark, last }: a finger dragged across squares marks them all the same way
  let selected = -1;

  const lockLeft = () => (view ? Math.max(0, view.lockLeftMs[view.you] - (Date.now() - gotAt)) : 0);

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'between') return v.result.winner === null ? 'Time! Nobody takes it' : v.result.winner === me ? '<span class="won">You take this one!</span>' : '<span class="lost">They take this one</span>';
    return '⏱ ' + Ark.clock(v.elapsedMs + (Date.now() - gotAt));
  }

  function render() {
    const v = view;
    if (!v || !root || !window.ArkNono) return;
    const me = v.you;
    root.querySelector('.pl-ptop').innerHTML = '<span>You <b>' + v.filled[me] + '</b>/' + v.total + (v.need > 1 ? ' · wins ' + v.wins[me] : '') + '</span><span>Them <b>' + v.filled[1 - me] + '</b>/' + v.total + (v.need > 1 ? ' · wins ' + v.wins[1 - me] : '') + '</span>';
    root.querySelector('.pl-msg').innerHTML = message(v);
    const area = root.querySelector('.nn-board');
    if (!board) board = window.ArkNono.create(area);
    // Once the puzzle's over you see the whole picture.
    const cells = v.result ? v.result.picture : v.cells;
    board.update({ n: v.n, rows: v.rows, cols: v.cols, cells: cells, rowsDone: v.rowsDone, colsDone: v.colsDone, selected: selected, phase: v.phase === 'play' ? 'play' : 'over' });
    const left = lockLeft();
    let lock = area.querySelector('.pl-locked');
    if (left > 0 && v.phase === 'play') {
      if (!lock) {
        lock = document.createElement('div');
        lock.className = 'pl-locked';
        area.appendChild(lock);
      }
      lock.textContent = '✗ Wrong: ' + Math.ceil(left / 1000) + 's';
    } else if (lock) lock.remove();
    root.querySelector('.fill').classList.toggle('on', !cross);
    root.querySelector('.cross').classList.toggle('on', cross);
    root.querySelector('.pl-tools').style.display = v.phase === 'over' ? 'none' : '';
    root.querySelector('.rematch').style.display = v.phase === 'over' ? '' : 'none';
  }

  function mark(cell) {
    if (cell === null || !drag || cell === drag.last) return;
    drag.last = cell;
    selected = cell;
    api.send({ type: 'mark', cell: cell, mark: drag.mark });
  }

  Ark.register('player', 'picture-logic', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'pl-phone';
      root.innerHTML = '<div class="pl-ptop"></div><p class="pl-msg"></p><div class="nn-board"></div>' +
        '<div class="nn-tools pl-tools"><button class="mode fill ghost">■ Fill</button><button class="mode cross ghost">✕ Cross out</button></div>' +
        '<button class="primary rematch" style="display:none">Rematch</button>';
      el.appendChild(root);
      const area = root.querySelector('.nn-board');
      area.addEventListener('pointerdown', function (e) {
        if (!view || view.phase !== 'play' || !board) return;
        const cell = board.cellAt(e.clientX, e.clientY);
        if (cell === null) return;
        e.preventDefault();
        // The first square decides: marking a blank square marks the rest of the drag, a marked one clears them.
        const want = cross ? 2 : 1;
        drag = { mark: view.cells[cell] === want ? 'clear' : cross ? 'cross' : 'fill', last: null };
        mark(cell);
        api.vibrate(5);
      });
      area.addEventListener('pointermove', function (e) {
        if (drag && board) mark(board.cellAt(e.clientX, e.clientY));
      });
      const end = function () { drag = null; };
      area.addEventListener('pointerup', end);
      area.addEventListener('pointercancel', end);
      root.querySelector('.fill').addEventListener('click', function () { cross = false; render(); });
      root.querySelector('.cross').addEventListener('click', function () { cross = true; render(); });
      root.querySelector('.rematch').addEventListener('click', function () { api.send({ type: 'rematch' }); });
      tick = setInterval(render, 500);
      ready.then(render);
    },
    update: function (v) {
      const prev = view;
      view = v;
      gotAt = Date.now();
      if (prev && v.mistakes[v.you] > prev.mistakes[v.you]) api.vibrate([60, 40, 60]);
      if (prev && prev.puzzleNo !== v.puzzleNo) selected = -1;
      render();
    },
    unmount: function () {
      clearInterval(tick);
      root = board = view = drag = null;
      cross = false;
      selected = -1;
    },
  });
})();
