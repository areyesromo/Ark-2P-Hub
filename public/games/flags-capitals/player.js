(function () {
  Ark.loadCss('/games/flags-capitals/style.css');
  const ready = Ark.loadScript('/games/flags-capitals/flags.js');
  const esc = Ark.escapeHtml;
  const LABELS = ['A', 'B', 'X', 'Y'];

  let root = null;
  let api = null;
  let view = null;
  let key = '';

  function draw() {
    const v = view;
    const F = window.ArkFlags;
    if (!v || !root || !F) return;
    const me = v.you;
    const top = '<div class="fc-ptop"><span>You <b>' + v.scores[me] + '</b></span><span class="muted">' + (v.index >= 0 ? (v.index + 1) + ' / ' + v.total : '') + '</span><span>Them <b>' + v.scores[1 - me] + '</b></span></div>';
    if (v.phase === 'over') {
      const res = v.winner === null ? '<div class="fc-big ark-result draw">A draw!</div>' : v.winner === me ? '<div class="fc-big ark-result won">You win! 🏆</div>' : '<div class="fc-big ark-result lost">You lose</div>';
      root.innerHTML = top + res + '<button class="primary rematch">Rematch</button>';
      return;
    }
    if (v.phase === 'countdown' || !v.q) {
      root.innerHTML = top + '<div class="fc-big">🌍 Get ready!</div><p class="muted">First right answer scores. A wrong one locks you out of that question.</p>';
      return;
    }
    const q = v.q;
    const reveal = v.phase === 'reveal';
    const out = v.locked[me] && !reveal;
    let msg = q.prompt;
    if (reveal) msg = v.by === me ? '<span class="good">You got it! ✔</span>' : v.by === null ? 'Nobody got it' : '<span class="bad">They got it first</span>';
    else if (out) msg = '<span class="bad">✗ Wrong: you\'re out of this one</span>';
    root.innerHTML = top + (q.flag ? '<div class="fc-pflag">' + F.svg(q.flag) + '</div>' : '<div class="fc-psubject">' + esc(q.subject) + '</div>') +
      '<p class="fc-pmsg">' + msg + '</p><div class="fc-popts">' + q.options.map(function (o, i) {
        let cls = 'fc-opt l' + i;
        if (reveal && i === v.answer) cls += ' right';
        else if (v.wrong.indexOf(i) !== -1) cls += ' wrong';
        const off = reveal || out || v.wrong.indexOf(i) !== -1;
        return '<button class="' + cls + '" data-choice="' + i + '"' + (off ? ' disabled' : '') + '><span class="fc-key">' + LABELS[i] + '</span><span class="fc-text">' + esc(o) + '</span></button>';
      }).join('') + '</div>';
  }

  Ark.register('player', 'flags-capitals', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'fc-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        if (b.classList.contains('rematch')) return api.send({ type: 'rematch' });
        if (b.hasAttribute('data-choice')) { api.send({ type: 'answer', choice: Number(b.getAttribute('data-choice')) }); api.vibrate(12); }
      });
      ready.then(draw);
    },
    update: function (v) {
      view = v;
      const k = JSON.stringify([v.phase, v.index, v.wrong, v.locked, v.scores, v.by]);
      if (k === key) return;
      key = k;
      draw();
    },
    unmount: function () { root = view = null; key = ''; },
  });
})();
