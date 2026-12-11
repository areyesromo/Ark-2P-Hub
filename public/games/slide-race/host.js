(function () {
  Ark.loadCss('/games/slide/style.css');
  Ark.loadCss('/games/slide-race/style.css');
  const ready = Ark.loadScript('/games/slide/board.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let boards = [null, null];

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function say(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>';
    if (v.phase === 'between') {
      const r = v.result;
      if (r.winner === null) return 'Time! Level on tiles: nobody takes it';
      return nameOf(v, r.winner) + (r.how === 'time' ? ' had more tiles home' : ' solved it in ' + r.moves[r.winner] + ' slides') + '!';
    }
    return 'Slide the tiles back to 1, 2, 3…';
  }

  function render() {
    if (!root || !view) return;
    const v = view;
    if (window.ArkSlide && !boards[0]) boards = [0, 1].map(function (s) { return window.ArkSlide.create(root.querySelector('.s' + s + ' .slide-cells')); });
    [0, 1].forEach(function (s) {
      const side = root.querySelector('.s' + s);
      side.querySelector('header').innerHTML = nameOf(v, s) + (v.need > 1 ? ' <b>' + v.wins[s] + '</b>' : '');
      side.querySelector('.count').innerHTML = '<strong>' + v.moves[s] + '</strong> slides · <strong>' + v.inPlace[s] + '</strong>/' + (v.n * v.n - 1) + ' home';
      side.classList.toggle('won', !!v.result && v.result.winner === s);
      if (boards[s]) boards[s].update({ n: v.n, tiles: v.boards[s] });
    });
    const ms = v.phase === 'play' ? v.elapsedMs + (Date.now() - gotAt) : v.elapsedMs;
    root.querySelector('.sl-mid').innerHTML = '<span class="sl-note">' + v.n + ' × ' + v.n + (v.need > 1 ? ' · puzzle ' + v.puzzleNo : '') + '</span>' +
      '<span class="sl-clock">' + Ark.clock(ms) + '</span>' + (v.timed && v.phase === 'play' ? '<span class="sl-note">5 minutes a puzzle</span>' : '') +
      '<span class="sl-say">' + say(v) + '</span>';
  }

  Ark.register('host', 'slide-race', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'between' && prev.phase !== 'between') return ['correct'];
      return [];
    },
    padHint: 'D-pad slides a tile into the gap · A: rematch at the end',
    pad: function (btn, v) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      const dir = { UP: 'up', DOWN: 'down', LEFT: 'left', RIGHT: 'right' }[btn];
      return dir && v.phase === 'play' ? { type: 'move', dir: dir } : null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'sl-host';
      const side = function (s) { return '<div class="sl-side p' + (s + 1) + ' s' + s + '"><header></header><div class="slide-frame"><div class="slide-cells"></div></div><span class="count"></span></div>'; };
      root.innerHTML = side(0) + '<div class="sl-mid"></div>' + side(1);
      el.appendChild(root);
      tick = setInterval(render, 1000);
      ready.then(render);
    },
    update: function (v) {
      // A new size needs new boards.
      if (view && view.n !== v.n) boards = [null, null];
      view = v;
      gotAt = Date.now();
      render();
    },
    unmount: function () { clearInterval(tick); root = view = null; boards = [null, null]; },
  });
})();
