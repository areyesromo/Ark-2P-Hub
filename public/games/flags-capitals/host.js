(function () {
  Ark.loadCss('/games/flags-capitals/style.css');
  const ready = Ark.loadScript('/games/flags-capitals/flags.js');
  const esc = Ark.escapeHtml;
  const LABELS = ['A', 'B', 'X', 'Y'];

  let root = null;
  let view = null;
  let viewAt = 0;
  let tick = null;

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  function clock() {
    const el = root && root.querySelector('.fc-clock');
    if (!el || !view) return;
    const left = Math.max(0, view.leftMs - (performance.now() - viewAt));
    el.textContent = view.phase === 'question' ? Math.ceil(left / 1000) : '';
    const bar = root.querySelector('.fc-bar i');
    if (bar && view.phase === 'question') bar.style.width = (100 * left) / 10000 + '%';
  }

  function scores(v) {
    return '<div class="fc-top"><span class="fc-score p1">' + nameOf(v, 0) + ' <b>' + v.scores[0] + '</b>' + (v.locked[0] && v.phase === 'question' ? ' <span class="fc-out">✗ out</span>' : '') + '</span>' +
      '<span class="muted">' + (v.index >= 0 ? 'Question ' + (v.index + 1) + ' / ' + v.total : '') + '</span>' +
      '<span class="fc-score p2">' + (v.locked[1] && v.phase === 'question' ? '<span class="fc-out">✗ out</span> ' : '') + nameOf(v, 1) + ' <b>' + v.scores[1] + '</b></span></div>';
  }

  function draw() {
    const v = view;
    const F = window.ArkFlags;
    if (!v || !root || !F) return;
    if (v.phase === 'over') {
      const res = v.winner === null ? '<div class="fc-big ark-result draw">A draw!</div>' : '<div class="fc-big ark-result won">' + nameOf(v, v.winner) + ' wins!</div>';
      root.innerHTML = scores(v) + res + '<div class="fc-recap">' + v.history.map(function (h) {
        const who = h.by === null ? '<span class="muted">nobody</span>' : nameOf(v, h.by);
        return '<div class="fc-rc">' + (h.flag ? F.svg(h.flag) : '<span class="fc-rc-q">' + esc(h.subject) + '</span>') + '<span>' + esc(h.answer) + '</span><small>' + who + '</small></div>';
      }).join('') + '</div><p class="muted">Play again from a phone or with A.</p>';
      return;
    }
    if (v.phase === 'countdown' || !v.q) {
      root.innerHTML = scores(v) + '<div class="fc-big">🌍 Get ready!</div><p>Answer with A, B, X or Y. First right answer takes the point; a wrong one locks you out.</p>';
      return;
    }
    const q = v.q;
    const reveal = v.phase === 'reveal';
    const head = q.flag ? '<div class="fc-flagbox">' + F.svg(q.flag) + '</div>' : '<div class="fc-subject">' + esc(q.subject) + '</div>';
    const opts = q.options.map(function (o, i) {
      let cls = 'fc-opt l' + i;
      if (reveal && i === v.answer) cls += ' right';
      else if (v.wrong.indexOf(i) !== -1) cls += ' wrong';
      const who = [0, 1].filter(function (s) { return v.wrong[s] === i || (reveal && v.by === s && i === v.answer); }).map(function (s) { return '<em class="p' + (s + 1) + '">' + esc(v.players[s].name) + '</em>'; }).join('');
      return '<div class="' + cls + '"><span class="fc-key">' + LABELS[i] + '</span><span class="fc-text">' + esc(o) + '</span>' + who + '</div>';
    }).join('');
    let say = '<span class="fc-clock"></span>';
    if (reveal) say = v.by === null ? 'Nobody got it' : nameOf(v, v.by) + ' takes it! ✔';
    root.innerHTML = scores(v) + '<div class="fc-prompt">' + esc(q.prompt) + '</div>' + head +
      '<div class="fc-bar"><i></i></div><div class="fc-opts">' + opts + '</div><div class="fc-say">' + say + '</div>';
    clock();
  }

  Ark.register('host', 'flags-capitals', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'reveal' && prev.phase !== 'reveal') return v.by === null ? ['wrong'] : ['correct'];
      if (v.phase === 'question' && (prev.phase !== 'question' || prev.index !== v.index)) return ['reveal'];
      if (v.phase === 'question' && JSON.stringify(v.wrong) !== JSON.stringify(prev.wrong)) return ['wrong'];
      return [];
    },
    padHint: 'A, B, X or Y answers · first right answer scores',
    pad: function (btn, v) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      // (or the D-pad as a diamond: ↓ A, → B, ← X, ↑ Y)
      const i = LABELS.indexOf({ DOWN: 'A', RIGHT: 'B', LEFT: 'X', UP: 'Y' }[btn] || btn);
      return i !== -1 && v.phase === 'question' ? { type: 'answer', choice: i } : null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'fc-host';
      el.appendChild(root);
      tick = setInterval(clock, 100);
      ready.then(draw);
    },
    update: function (v) {
      const again = view && view.phase === v.phase && view.index === v.index && JSON.stringify(view.wrong) === JSON.stringify(v.wrong) && JSON.stringify(view.scores) === JSON.stringify(v.scores);
      view = v;
      viewAt = performance.now();
      if (!again) draw();
    },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
