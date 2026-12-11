(function () {
  Ark.loadCss('/games/slide/style.css');
  Ark.loadCss('/games/slide-race/style.css');
  const ready = Ark.loadScript('/games/slide/board.js');
  const SWIPE_PX = 24;

  let root = null;
  let board = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let swipe = null;

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'between') return v.result.winner === null ? 'Time! Nobody takes it' : v.result.winner === me ? '<span class="won">You take this one!</span>' : '<span class="lost">They take this one</span>';
    return '⏱ ' + Ark.clock(v.elapsedMs + (Date.now() - gotAt));
  }

  function render() {
    const v = view;
    if (!v || !root) return;
    const me = v.you;
    const all = v.n * v.n - 1;
    root.querySelector('.sl-ptop').innerHTML = '<span>You <b>' + v.inPlace[me] + '</b>/' + all + ' home' + (v.need > 1 ? ' · wins ' + v.wins[me] : '') + '</span><span>Them <b>' + v.inPlace[1 - me] + '</b>/' + all + (v.need > 1 ? ' · wins ' + v.wins[1 - me] : '') + '</span>';
    root.querySelector('.sl-msg').innerHTML = message(v);
    if (board) board.update({ n: v.n, tiles: v.boards[me] });
    root.querySelector('.rematch').style.display = v.phase === 'over' ? '' : 'none';
  }

  function down(e) { swipe = { x: e.clientX, y: e.clientY, cell: e.target.closest('[data-cell]') }; }
  function up(e) {
    if (!swipe || !view || view.phase !== 'play') { swipe = null; return; }
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    const tile = swipe.cell;
    swipe = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= SWIPE_PX) api.send({ type: 'move', dir: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up' });
    else if (tile) api.send({ type: 'tap', cell: Number(tile.getAttribute('data-cell')) });
    else return;
    api.vibrate(8);
  }

  Ark.register('player', 'slide-race', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'sl-phone';
      root.innerHTML = '<div class="sl-ptop"></div><p class="sl-msg"></p><div class="slide-frame"><div class="slide-cells"></div></div>' +
        '<button class="primary rematch" style="display:none">Rematch</button>';
      el.appendChild(root);
      const frame = root.querySelector('.slide-frame');
      frame.addEventListener('pointerdown', down);
      frame.addEventListener('pointerup', up);
      frame.addEventListener('pointercancel', function () { swipe = null; });
      root.querySelector('.rematch').addEventListener('click', function () { api.send({ type: 'rematch' }); });
      tick = setInterval(render, 1000);
      ready.then(function () {
        if (!root) return;
        board = window.ArkSlide.create(root.querySelector('.slide-cells'));
        render();
      });
    },
    update: function (v) {
      if (view && view.n !== v.n && root) { root.querySelector('.slide-cells').innerHTML = ''; board = window.ArkSlide ? window.ArkSlide.create(root.querySelector('.slide-cells')) : null; }
      view = v;
      gotAt = Date.now();
      render();
    },
    unmount: function () { clearInterval(tick); root = board = view = swipe = null; },
  });
})();
