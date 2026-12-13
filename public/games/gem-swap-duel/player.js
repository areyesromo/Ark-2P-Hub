// Gem Swap Duel on the phone: your own board (Gem Swap's), the scores and the clock. Swipe a gem
// into its neighbour, or tap one then the other. The phone buzzes when stones land on you.
(function () {
  Ark.loadCss('/games/gems/style.css');
  Ark.loadCss('/games/gem-swap-duel/style.css');
  const ready = Ark.loadScript('/games/gems/board.js');
  const SWIPE_PX = 18;

  let root = null;
  let board = null;
  let api = null;
  let view = null;
  let viewAt = 0;
  let tick = null;
  let picked = null;
  let touch = null;
  let hit = null;

  function render() {
    if (!view || !root) return;
    const v = view;
    const me = v.boards[v.you];
    const them = v.boards[1 - v.you];
    if (board) board.show(me, { selected: picked, cursor: null });
    let status = '';
    if (v.phase === 'countdown') status = 'Get ready… ' + v.countdown;
    else if (v.phase === 'over') {
      status = v.winner === null ? '<span class="ark-result draw">A draw!</span>' : v.winner === v.you ? '<span class="ark-result won">You win! 🏆</span>' : '<span class="ark-result lost">You lose</span>';
    }
    root.querySelector('.gd-pinfo').innerHTML = '<span>You <b>' + me.score.toLocaleString('en-US') + '</b></span><span class="gd-pclock"></span><span>Them <b>' + them.score.toLocaleString('en-US') + '</b></span>';
    root.querySelector('.gd-pstatus').innerHTML = status;
    root.querySelector('.rematch').classList.toggle('hidden', v.phase !== 'over');
    clock();
  }

  function clock() {
    const el = root && root.querySelector('.gd-pclock');
    if (!el || !view) return;
    const left = Math.ceil(Math.max(0, view.leftMs - (view.phase === 'play' ? performance.now() - viewAt : 0)) / 1000);
    el.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  }

  const cellAt = function (e) {
    const el = e.target.closest && e.target.closest('[data-cell]');
    return el ? Number(el.getAttribute('data-cell')) : null;
  };
  function swap(a, b) {
    picked = null;
    api.send({ type: 'swap', a: a, b: b });
    if (api.vibrate) api.vibrate(10);
    render();
  }
  function down(e) {
    const cell = cellAt(e);
    if (cell === null || !view || view.phase !== 'play') return;
    e.preventDefault();
    touch = { cell: cell, x: e.clientX, y: e.clientY, done: false };
  }
  function move(e) {
    if (!touch || touch.done) return;
    const dx = e.clientX - touch.x;
    const dy = e.clientY - touch.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    const n = view.boards[view.you].size;
    const x = (touch.cell % n) + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0);
    const y = Math.floor(touch.cell / n) + (Math.abs(dx) > Math.abs(dy) ? 0 : Math.sign(dy));
    touch.done = true;
    if (x >= 0 && y >= 0 && x < n && y < n) swap(touch.cell, y * n + x);
  }
  function up() {
    if (!touch) return;
    const t = touch;
    touch = null;
    if (t.done) return;
    const n = view.boards[view.you].size;
    const near = picked !== null && Math.abs((picked % n) - (t.cell % n)) + Math.abs(Math.floor(picked / n) - Math.floor(t.cell / n)) === 1;
    if (near) return swap(picked, t.cell);
    picked = picked === t.cell ? null : t.cell;
    render();
  }

  Ark.register('player', 'gem-swap-duel', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'gems-phone gd-phone';
      root.innerHTML = '<div class="gd-pinfo"></div><div class="gd-pstatus"></div><div class="gems-frame"><div class="gems-cells"></div></div>' +
        '<p class="muted hint">Swipe a gem into its neighbour, or tap one then the other. Chains send 🪨 stones.</p><button class="primary rematch hidden">Rematch</button>';
      el.appendChild(root);
      const frame = root.querySelector('.gems-frame');
      frame.addEventListener('pointerdown', down);
      frame.addEventListener('pointermove', move);
      frame.addEventListener('pointerup', up);
      frame.addEventListener('pointercancel', function () { touch = null; });
      root.querySelector('.rematch').addEventListener('click', function () { api.send({ type: 'rematch' }); });
      const mounted = root;
      ready.then(function () {
        if (root !== mounted) return;
        board = window.ArkGems.create(root.querySelector('.gems-cells'));
        render();
      });
      tick = setInterval(clock, 250);
    },
    update: function (v) {
      const me = v.boards[v.you];
      const n = me.incoming ? me.incoming.n : 0;
      if (hit !== null && n > hit && api.vibrate) api.vibrate([60, 40, 60]);
      hit = v.phase === 'over' ? null : n;
      view = v;
      viewAt = performance.now();
      render();
    },
    unmount: function () {
      clearInterval(tick);
      if (board) board.stop();
      root = board = view = touch = null;
      picked = hit = null;
    },
  });
})();
