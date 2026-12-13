// Higher or Lower Stats on the TV (server/games/higher-lower-stats.js): the known number on the
// left, the hidden one on the right. Who has picked shows straight away, what they picked at the
// reveal. Players with a controller pick here: ▲ higher, ▼ lower.
(function () {
  Ark.loadCss('/games/higher-lower-stats/style.css');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let viewAt = 0;
  let tick = null;

  /** A number in its unit: 1,430 million reads as 1.43 billion. */
  function fmt(value, unit) {
    if (unit === 'million') return value >= 1000 ? (value / 1000).toFixed(2).replace(/0$/, '') + ' billion' : value.toLocaleString('en-US') + ' million';
    return value.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + unit;
  }

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  function draw() {
    const v = view;
    if (!v || !root) return;
    let html = '<div class="hs-top"><span>' + nameOf(v, 0) + ' <b>' + v.scores[0] + '</b></span><span class="muted">' +
      (v.round ? 'Round ' + v.round + ' of ' + v.rounds : '') + '</span><span>' + nameOf(v, 1) + ' <b>' + v.scores[1] + '</b></span></div>';
    const p = v.pair;
    if (v.phase === 'countdown') html += '<div class="hs-say">📊 One number shown, one hidden: higher or lower?</div>';
    else if (p) {
      const shown = p.b.value !== null;
      const tags = function (higher) {
        if (!v.picks) return '';
        return [0, 1].filter(function (s) { return v.picks[s] === higher; }).map(function (s) {
          return '<span class="hs-tag p' + (s + 1) + '">' + esc(v.players[s].name) + (v.gained && v.gained[s] ? ' +' + v.gained[s] : '') + '</span>';
        }).join('');
      };
      html += '<div class="hs-cat">' + p.icon + ' ' + esc(p.cat) + ' · ' + esc(p.ask) + '</div><div class="hs-pair">' +
        '<div class="hs-card"><div class="hs-name">' + esc(p.a.name) + '</div><div class="hs-val">' + fmt(p.a.value, p.unit) + '</div></div>' +
        '<div class="hs-arrows"><div class="hs-arrow' + (p.higher === true ? ' right' : '') + '">▲ Higher' + tags(true) + '</div>' +
        '<div class="hs-arrow' + (p.higher === false ? ' right' : '') + '">▼ Lower' + tags(false) + '</div></div>' +
        '<div class="hs-card hidden-val' + (shown ? ' open' : '') + '"><div class="hs-name">' + esc(p.b.name) + '</div><div class="hs-val">' + (shown ? fmt(p.b.value, p.unit) : '?') + '</div></div></div>';
      if (v.phase === 'guess') html += '<div class="hs-say">' + [0, 1].map(function (s) { return nameOf(v, s) + (v.picked[s] ? ' ✅' : ' …'); }).join(' · ') + ' <span class="hs-clock muted"></span></div>';
    }
    if (v.phase === 'over') {
      html += (v.winner === null ? '<div class="hs-big ark-result draw">A draw!</div>' : '<div class="hs-big ark-result won">' + nameOf(v, v.winner) + ' wins!</div>') +
        '<p class="muted">Rematch from a phone, or A on a controller.</p>';
    }
    root.innerHTML = html;
    clock();
  }

  function clock() {
    const el = root && root.querySelector('.hs-clock');
    if (!el || !view) return;
    el.textContent = Math.ceil(Math.max(0, view.leftMs - (performance.now() - viewAt)) / 1000) + ' s';
  }

  Ark.register('host', 'higher-lower-stats', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === prev.phase) return v.picked && prev.picked && v.picked.some(function (x, i) { return x && !prev.picked[i]; }) ? ['lock'] : [];
      if (v.phase === 'guess') return ['reveal'];
      if (v.phase === 'reveal') return v.gained && v.gained.some(function (g) { return g > 0; }) ? ['correct'] : ['wrong'];
      return [];
    },
    padHint: '▲ higher · ▼ lower · A: rematch at the end',
    pad: function (btn, v) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (v.phase !== 'guess') return null;
      if (btn === 'UP' || btn === 'Y') return { type: 'pick', higher: true };
      if (btn === 'DOWN' || btn === 'B') return { type: 'pick', higher: false };
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'hs-host';
      el.appendChild(root);
      tick = setInterval(clock, 250);
    },
    update: function (v) {
      view = v;
      viewAt = performance.now();
      draw();
    },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
