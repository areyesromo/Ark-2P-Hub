// Road Crossing Race on the phone (server/games/road-crossing.js): the whole field, small, with
// your frog ringed, above four big hop buttons (or swipe anywhere on them).
(function () {
  Ark.loadCss('/games/road-crossing/style.css');
  const ready = Ark.loadScript('/games/road-crossing/draw.js');

  let root = null;
  let field = null;
  let info = null;
  let api = null;
  let view = null;
  let raf = null;
  let lastKey = '';
  let touch = null;

  function hop(dir) {
    if (!view || view.phase !== 'play') return;
    api.send({ type: 'hop', dir: dir });
    api.vibrate(10);
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    if (field) field.draw();
  }

  function render(v) {
    const prev = view;
    view = v;
    if (field) field.set(v);
    const me = v.frogs[v.you];
    if (prev && me.death && (!prev.frogs[v.you].death || me.death.n !== prev.frogs[v.you].death.n)) api.vibrate([50, 30, 90]);
    const score = 'You ' + v.crossings[v.you] + ' – ' + v.crossings[1 - v.you] + ' Them · first to ' + v.target;
    let status = '';
    let cls = '';
    if (v.phase === 'countdown') status = 'Get ready… ' + v.countdown;
    else if (v.phase === 'play') status = me.state === 'dead' ? (me.death && me.death.how === 'water' ? 'Splash! 💦 Back to the start…' : 'Squashed! 💥 Back to the start…') : 'Hop! · ' + Math.ceil(v.leftMs / 1000) + 's';
    else if (v.phase === 'over') {
      cls = 'ark-result ' + (v.winner === null ? 'draw' : v.winner === v.you ? 'won' : 'lost');
      status = v.winner === null ? 'A draw!' : v.winner === v.you ? 'You win! 🏆' : 'You lose';
    }
    const key = score + status;
    if (key === lastKey) return;
    lastKey = key;
    info.innerHTML = '<div class="score">' + score + '</div><div class="status ' + cls + '">' + status + '</div>';
    root.querySelector('.rc-pad').classList.toggle('hidden', v.phase === 'over');
    root.querySelector('.rematch').classList.toggle('hidden', v.phase !== 'over');
  }

  Ark.register('player', 'road-crossing', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'rc-phone';
      root.innerHTML = '<div class="info"></div><div class="rc-arena"><canvas></canvas></div>' +
        '<div class="rc-pad"><button class="up" data-dir="up">▲</button><button class="left" data-dir="left">◀</button>' +
        '<span class="hint">or swipe</span><button class="right" data-dir="right">▶</button><button class="down" data-dir="down">▼</button></div>' +
        '<button class="primary rematch hidden">Rematch</button>';
      el.appendChild(root);
      info = root.querySelector('.info');
      const pad = root.querySelector('.rc-pad');
      // A tap on a button hops that way; a swipe anywhere on the pad hops the way it went.
      pad.addEventListener('pointerdown', function (e) { touch = { x: e.clientX, y: e.clientY, dir: e.target.dataset && e.target.dataset.dir }; });
      pad.addEventListener('pointerup', function (e) {
        if (!touch) return;
        const dx = e.clientX - touch.x;
        const dy = e.clientY - touch.y;
        const dir = Math.max(Math.abs(dx), Math.abs(dy)) > 30 ? (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')) : touch.dir;
        touch = null;
        if (dir) hop(dir);
      });
      root.querySelector('.rematch').addEventListener('click', function () { api.send({ type: 'rematch' }); });
      const mounted = root;
      ready.then(function () {
        if (root !== mounted) return; // unmounted while loading
        field = window.ArkCrossing.create(root.querySelector('canvas'), { marks: false, ring: true });
        if (view) field.set(view);
      });
      raf = requestAnimationFrame(frame);
    },
    update: render,
    unmount: function () {
      cancelAnimationFrame(raf);
      root = field = info = view = null;
      lastKey = '';
    },
  });
})();
