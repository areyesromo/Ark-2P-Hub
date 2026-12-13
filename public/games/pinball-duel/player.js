// Pinball Duel on the phone (server/games/pinball-duel.js): two big flipper buttons, left and right
// as you face up the table from your end. Hold to keep a flipper up; let go to drop it.
(function () {
  Ark.loadCss('/games/pinball-duel/style.css');

  let root = null;
  let api = null;
  let view = null;
  let info = null;
  let lastKey = '';

  function press(side, down) {
    if (!view || view.phase === 'over') return;
    api.send({ type: 'flip', side: side, down: down });
    if (down) api.vibrate(10);
  }

  function wire(btn, side) {
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (btn.setPointerCapture) btn.setPointerCapture(e.pointerId);
      btn.classList.add('held');
      press(side, true);
    });
    const up = function () {
      if (!btn.classList.contains('held')) return;
      btn.classList.remove('held');
      press(side, false);
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
  }

  function render(v) {
    view = v;
    if (!info) return;
    const me = v.you;
    const score = 'You ' + v.scores[me] + ' – ' + v.scores[1 - me] + ' Them · first to ' + v.winScore;
    let status = '';
    let cls = '';
    const end = me === 0 ? 'left' : 'right';
    if (v.phase === 'countdown') status = 'Your drain is the ' + end + ' end of the table · ' + v.countdown + '…';
    else if (v.phase === 'play') {
      const half = v.table.w / 2;
      const coming = v.ball && (me === 0 ? v.ball.x < half : v.ball.x > half);
      status = coming ? '⚠️ It\'s on your side: flip!' : 'It\'s on their side…';
    } else if (v.phase === 'serve') status = v.lastScorer === me ? 'Point to you! 🎉' : 'It got past you!';
    else if (v.phase === 'over') {
      cls = 'ark-result ' + (v.winner === me ? 'won' : 'lost');
      status = v.winner === me ? 'You win! 🏆' : 'You lose';
    }
    const key = score + status + v.phase;
    if (key === lastKey) return;
    lastKey = key;
    info.innerHTML = '<div class="score">' + score + '</div><div class="status ' + cls + '">' + status + '</div>';
    const over = v.phase === 'over';
    root.querySelector('.pb-flips').classList.toggle('hidden', over);
    root.querySelector('.rematch').classList.toggle('hidden', !over);
  }

  Ark.register('player', 'pinball-duel', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'pb-phone';
      root.innerHTML = '<div class="info"></div>' +
        '<div class="pb-flips"><button class="pb-flip" data-side="left">◀<span>LEFT</span></button><button class="pb-flip" data-side="right">▶<span>RIGHT</span></button></div>' +
        '<button class="primary rematch hidden">Rematch</button>';
      el.appendChild(root);
      info = root.querySelector('.info');
      root.querySelectorAll('.pb-flip').forEach(function (b) { wire(b, b.getAttribute('data-side')); });
      root.querySelector('.rematch').addEventListener('click', function () { api.send({ type: 'rematch' }); });
      if (view) render(view);
    },
    update: render,
    unmount: function () {
      root = info = view = null;
      lastKey = '';
    },
  });
})();
