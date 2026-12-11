(function () {
  Ark.loadCss('/games/nonogram/style.css');
  Ark.loadCss('/games/picture-logic/style.css');
  const ready = Ark.loadScript('/games/nonogram/board.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let board = null;
  let view = null;
  let gotAt = 0;
  let tick = null;

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  // How far each of you has got: a count and a bar, never where (that's the answer).
  function side(v, s) {
    const lock = v.phase === 'play' && v.lockLeftMs[s] - (Date.now() - gotAt) > 0;
    const pct = Math.round((100 * v.filled[s]) / v.total);
    return '<header>' + nameOf(v, s) + (v.need > 1 ? ' <b>' + v.wins[s] + '</b>' : '') + '</header>' +
      '<span class="big">' + pct + '<small>%</small></span>' +
      '<div class="pl-bar"><i class="p' + (s + 1) + '" style="width:' + pct + '%"></i></div>' +
      '<span class="count">' + v.filled[s] + ' / ' + v.total + ' squares · ' + v.mistakes[s] + (v.mistakes[s] === 1 ? ' slip' : ' slips') + '</span>' +
      '<span class="lock">' + (lock ? '✗ Wrong square: waiting…' : '') + '</span>';
  }

  function say(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>';
    if (v.phase === 'between') {
      const r = v.result;
      if (r.winner === null) return 'Time! Level on squares: nobody takes it';
      return nameOf(v, r.winner) + (r.how === 'time' ? ' filled more' : ' finished the picture') + '!';
    }
    return 'Fill the squares the numbers ask for';
  }

  function render() {
    if (!root || !view) return;
    const v = view;
    const ms = v.phase === 'play' ? v.elapsedMs + (Date.now() - gotAt) : v.elapsedMs;
    root.querySelector('.s0').innerHTML = side(v, 0);
    root.querySelector('.s1').innerHTML = side(v, 1);
    root.querySelector('.pl-top').innerHTML = '<span class="pl-note">' + v.n + ' × ' + v.n + (v.need > 1 ? ' · puzzle ' + v.puzzleNo : '') + '</span>' +
      '<span class="pl-clock">' + Ark.clock(ms) + '</span>' + (v.timed && v.phase === 'play' ? '<span class="pl-note">15 minutes a puzzle</span>' : '');
    root.querySelector('.pl-say').innerHTML = say(v);
  }

  function drawBoard() {
    if (!view || !window.ArkNono || !root) return;
    const v = view;
    if (!board) board = window.ArkNono.create(root.querySelector('.nn-board'));
    const none = Array(v.n).fill(false);
    // The clues only while you play; the picture once someone's finished it.
    board.update({ n: v.n, rows: v.rows, cols: v.cols, cells: v.result ? v.result.picture : Array(v.n * v.n).fill(0), rowsDone: none, colsDone: none, selected: -1, phase: v.result ? 'over' : 'play' });
  }

  Ark.register('host', 'picture-logic', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'between' && prev.phase !== 'between') return ['correct'];
      if (v.mistakes[0] + v.mistakes[1] > prev.mistakes[0] + prev.mistakes[1]) return ['wrong'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'pl-host';
      root.innerHTML = '<div class="pl-side s0"></div><div class="pl-mid"><div class="pl-top"></div><div class="nn-board"></div><span class="pl-say"></span></div><div class="pl-side s1"></div>';
      el.appendChild(root);
      tick = setInterval(render, 1000);
      ready.then(drawBoard);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); drawBoard(); },
    unmount: function () { clearInterval(tick); root = board = view = null; },
  });
})();
