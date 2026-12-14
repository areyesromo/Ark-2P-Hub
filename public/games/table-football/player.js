// Table Football on the phone: two strips, one for each of your rods (the back rod in front of your
// goal on the left, the front rod up the other end on the right). Drag up and down a strip to slide
// that rod across the table: top of the strip is the far side of the table on the TV. Tap KICK
// under a strip, or flick sideways on it, to swing that rod's men.
(function () {
  Ark.loadCss('/games/table-football/style.css');
  const SEND_EVERY_MS = 33;
  const FLICK_PX = 40;
  const KINDS = ['back', 'front'];

  let root = null;
  let api = null;
  let view = null;
  let strips = null;
  let info = null;
  let lastKey = '';
  let lastSent = 0;
  let pending = {};
  let sendTimer = null;
  const drags = {}; // pointer id -> { kind, x0 }

  function send() {
    sendTimer = null;
    if (!Object.keys(pending).length) return;
    api.send(Object.assign({ type: 'move' }, pending));
    lastSent = Date.now();
    pending = {};
  }

  function kick(kind) {
    if (!view || view.phase === 'over') return;
    api.send({ type: 'kick', rod: kind });
    api.vibrate(25);
  }

  /** My rods' views: [back, front]. */
  function myRods(v) {
    return KINDS.map(function (k) { return v.rods.find(function (r) { return r.slot === v.you && r.kind === k; }); });
  }

  function onPointer(e) {
    if (!view) return;
    const strip = e.currentTarget;
    const kind = strip.dataset.kind;
    e.preventDefault();
    if (e.type === 'pointerdown') {
      if (strip.setPointerCapture) strip.setPointerCapture(e.pointerId);
      drags[e.pointerId] = { kind: kind, x0: e.clientX };
    }
    const d = drags[e.pointerId];
    if (!d) return;
    if (e.type === 'pointerup' || e.type === 'pointercancel') {
      delete drags[e.pointerId];
      return;
    }
    // A sideways flick kicks (once per flick: it re-arms when the finger comes back).
    if (Math.abs(e.clientX - d.x0) > FLICK_PX) {
      kick(kind);
      d.x0 = e.clientX;
    }
    const r = strip.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    pending[kind] = Math.round(u * view.field.h * 100) / 100;
    const wait = SEND_EVERY_MS - (Date.now() - lastSent);
    if (wait <= 0) send();
    else if (!sendTimer) sendTimer = setTimeout(send, wait);
  }

  /** Each strip shows its rod's men and where the ball is across the table (bright when it's near). */
  function draw(v) {
    const rods = myRods(v);
    const f = v.field;
    rods.forEach(function (rod, j) {
      const s = strips[j];
      rod.men.forEach(function (y, i) { s.men[i].style.top = ((y / f.h) * 100).toFixed(2) + '%'; });
      s.ball.style.top = ((v.ball.y / f.h) * 100).toFixed(2) + '%';
      const near = Math.abs(v.ball.x - rod.x);
      s.ball.style.opacity = (Math.max(0.25, 1 - near / 4)).toFixed(2);
      s.el.classList.toggle('kicking', rod.kicking);
    });
  }

  function renderInfo(v) {
    const you = v.you;
    const score = 'You ' + v.scores[you] + ' – ' + v.scores[1 - you] + ' Them · first to ' + v.winScore;
    let status = '';
    let cls = '';
    if (v.phase === 'countdown') status = 'Kick-off in ' + v.countdown + '…';
    else if (v.phase === 'goal') status = v.lastScorer === you ? 'GOAL! 🎉' : 'They scored';
    else if (v.phase === 'play') status = 'Drag to slide · KICK to shoot';
    else if (v.phase === 'over') {
      cls = 'ark-result ' + (v.winner === you ? 'won' : 'lost');
      status = v.winner === you ? 'You win! 🏆' : 'You lose';
    }
    const key = score + status;
    if (key === lastKey) return;
    if (v.phase === 'goal' && v.lastScorer === you && lastKey.indexOf('GOAL') === -1) api.vibrate([60, 40, 60]);
    lastKey = key;
    info.innerHTML = '<div class="score">' + score + '</div><div class="status ' + cls + '">' + status + '</div>';
    root.querySelector('.rematch').classList.toggle('hidden', v.phase !== 'over');
    root.querySelector('.tf-strips').classList.toggle('hidden', v.phase === 'over');
  }

  function stripHtml(kind, n) {
    let men = '';
    for (let i = 0; i < n; i++) men += '<i class="man"></i>';
    return '<div class="tf-col"><div class="tf-label">' + (kind === 'back' ? 'Back · defend' : 'Front · attack') + '</div>' +
      '<div class="tf-strip" data-kind="' + kind + '"><div class="tf-rod"></div>' + men + '<i class="ball"></i></div>' +
      '<button class="tf-kick" data-kind="' + kind + '">KICK</button></div>';
  }

  Ark.register('player', 'table-football', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'tf-phone';
      el.appendChild(root);
    },
    update: function (v) {
      view = v;
      if (!strips) {
        const rods = myRods(v);
        root.innerHTML = '<div class="info"></div><div class="tf-strips">' + stripHtml('back', rods[0].men.length) + stripHtml('front', rods[1].men.length) + '</div>' +
          '<button class="primary rematch hidden">Rematch</button>';
        info = root.querySelector('.info');
        strips = Array.prototype.map.call(root.querySelectorAll('.tf-strip'), function (s) {
          ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (t) { s.addEventListener(t, onPointer); });
          return { el: s, men: s.querySelectorAll('.man'), ball: s.querySelector('.ball') };
        });
        root.querySelectorAll('.tf-kick').forEach(function (b) {
          b.addEventListener('pointerdown', function (e) {
            e.preventDefault();
            kick(b.dataset.kind);
          });
        });
        root.querySelector('.rematch').addEventListener('click', function () { api.send({ type: 'rematch' }); });
      }
      renderInfo(v);
      draw(v);
    },
    unmount: function () {
      clearTimeout(sendTimer);
      root = view = strips = info = null;
      lastKey = '';
      pending = {};
      Object.keys(drags).forEach(function (k) { delete drags[k]; });
    },
  });
})();
