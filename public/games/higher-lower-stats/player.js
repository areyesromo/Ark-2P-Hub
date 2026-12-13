// Higher or Lower Stats on the phone: the known number, the hidden thing's name, and two big
// buttons, ▲ Higher and ▼ Lower. One pick a round; quicker scores more.
(function () {
  Ark.loadCss('/games/higher-lower-stats/style.css');
  const esc = Ark.escapeHtml;

  let root = null;
  let api = null;
  let view = null;
  let key = '';

  function fmt(value, unit) {
    if (unit === 'million') return value >= 1000 ? (value / 1000).toFixed(2).replace(/0$/, '') + ' billion' : value.toLocaleString('en-US') + ' million';
    return value.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + unit;
  }

  function draw() {
    const v = view;
    if (!v || !root) return;
    const me = v.you;
    let html = '<div class="hs-ptop"><span>You <b>' + v.scores[me] + '</b></span><span>Them <b>' + v.scores[1 - me] + '</b></span></div>';
    const p = v.pair;
    if (v.phase === 'countdown') html += '<div class="hs-pmsg">Get ready…</div>';
    else if (v.phase === 'over') {
      html += v.winner === null ? '<div class="hs-big ark-result draw">A draw!</div>' : v.winner === me ? '<div class="hs-big ark-result won">You win! 🏆</div>' : '<div class="hs-big ark-result lost">You lose</div>';
      html += '<button class="primary rematch">Rematch</button>';
    } else if (p) {
      const open = v.phase === 'guess' && v.myPick === null;
      html += '<div class="hs-pcat">' + p.icon + ' ' + esc(p.cat) + '</div>' +
        '<div class="hs-pknown">' + esc(p.a.name) + ': <b>' + fmt(p.a.value, p.unit) + '</b></div>' +
        '<div class="hs-pq">' + esc(p.b.name) + (p.b.value !== null ? ': <b>' + fmt(p.b.value, p.unit) + '</b>' : ' is…') + '</div>';
      const btn = function (higher, label) {
        let cls = 'hs-pbtn';
        if (v.myPick === higher) cls += ' mine';
        if (p.higher === higher) cls += ' right';
        return '<button class="' + cls + '" data-higher="' + higher + '"' + (open ? '' : ' disabled') + '>' + label + '</button>';
      };
      html += '<div class="hs-pbtns">' + btn(true, '▲ Higher') + btn(false, '▼ Lower') + '</div>';
      if (v.phase === 'reveal' && v.gained) html += '<div class="hs-pmsg">' + (v.gained[me] ? '<span class="good">Right! +' + v.gained[me] + '</span>' : '<span class="bad">' + (v.myPick === null ? 'Too slow' : 'Wrong') + '</span>') + '</div>';
      else if (!open) html += '<div class="hs-pmsg">Locked in. Waiting…</div>';
      else html += '<div class="hs-pmsg muted">Quicker scores more</div>';
    }
    root.innerHTML = html;
  }

  Ark.register('player', 'higher-lower-stats', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'hs-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        const b = e.target.closest('button');
        if (!b || b.disabled || !view) return;
        if (b.classList.contains('rematch')) return api.send({ type: 'rematch' });
        if (b.hasAttribute('data-higher')) {
          if (api.vibrate) api.vibrate(10);
          api.send({ type: 'pick', higher: b.getAttribute('data-higher') === 'true' });
        }
      });
    },
    update: function (v) {
      view = v;
      const k = JSON.stringify([v.phase, v.round, v.pair, v.scores, v.myPick, v.gained, v.winner]);
      if (k === key) return;
      key = k;
      draw();
    },
    unmount: function () { root = view = null; key = ''; },
  });
})();
