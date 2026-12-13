// Money Ladder on the TV (server/games/money-ladder.js): each player's ladder at the sides, the
// question in the middle. Who has answered shows, but not what, until the reveal.
(function () {
  Ark.loadCss('/games/money-ladder/style.css');
  const esc = Ark.escapeHtml;
  const KEYS = ['A', 'B', 'C', 'D'];
  const STATE = { walked: '🚶 Walked away', out: '❌ Out', top: '🏆 Top of the ladder' };

  let root = null;
  let view = null;
  let viewAt = 0;
  let tick = null;

  function money(n) { return n.toLocaleString('en-US'); }
  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  function ladder(v, slot) {
    const c = v.climbers[slot];
    let html = '<div class="ml-ladder p' + (slot + 1) + '"><div class="ml-who">' + nameOf(v, slot) + '</div>' +
      '<div class="ml-bank">' + money(c.bank) + '</div><div class="ml-state">' + (STATE[c.state] || (c.answered && v.phase === 'question' ? '✅ Locked in' : '&nbsp;')) + '</div>' +
      '<div class="ml-life">' + (c.lifelines.half ? '<span>50:50</span>' : '<span class="used">50:50</span>') + (c.lifelines.crowd ? '<span>👥</span>' : '<span class="used">👥</span>') + '</div><ol class="ml-rungs">';
    for (let i = v.values.length - 1; i >= 0; i--) {
      let cls = '';
      if (v.safe.includes(i)) cls += ' safe';
      if (i < c.rung) cls += ' done';
      if (i === c.rung - 1) cls += ' here';
      if (i === c.rung && c.state === 'in') cls += ' next';
      html += '<li class="' + cls + '"><span>' + (i + 1) + '</span>' + money(v.values[i]) + '</li>';
    }
    return html + '</ol></div>';
  }

  function middle(v) {
    const q = v.question;
    if (v.phase === 'countdown') return '<div class="ml-say">💰 Money Ladder: climb one question at a time. Walk away any time; a wrong answer drops you to the last ⭐ safe rung.</div>';
    if (v.phase === 'over') {
      const res = v.winner === null ? '<div class="ml-big ark-result draw">A draw!</div>' : '<div class="ml-big ark-result won">' + nameOf(v, v.winner) + ' wins with ' + money(v.climbers[v.winner].bank) + '!</div>';
      return res + '<p class="muted">Play again from a phone or with A.</p>';
    }
    if (!q) return '';
    const marks = v.picks || [null, null];
    const list = q.answers.map(function (a, i) {
      let cls = 'ml-ans';
      if (q.correct === i) cls += ' right';
      else if (q.correct !== null && marks.includes(i)) cls += ' wrong';
      let tags = '';
      marks.forEach(function (m, s) { if (m === i) tags += '<span class="ml-tag p' + (s + 1) + '">' + esc(v.players[s].name) + '</span>'; });
      return '<div class="' + cls + '"><b>' + KEYS[i] + '</b> ' + esc(a) + tags + '</div>';
    }).join('');
    let say = 'Answer, use a lifeline or walk away on your phone';
    if (v.phase === 'reveal') {
      say = [0, 1].map(function (s) {
        const m = marks[s];
        if (m === null) return '';
        if (m === 'walk') return nameOf(v, s) + ' walks away';
        return nameOf(v, s) + (m === q.correct ? ' <span class="good">climbs!</span>' : ' <span class="bad">falls</span>');
      }).filter(Boolean).join(' · ');
    }
    return '<div class="ml-card"><div class="ml-cat">Question ' + v.round + ' · ' + esc(q.cat) + '</div><div class="ml-q">' + esc(q.q) + '</div>' +
      '<div class="ml-answers">' + list + '</div></div><div class="ml-say">' + say + '</div><div class="ml-clock muted"></div>';
  }

  function clock() {
    const el = root && root.querySelector('.ml-clock');
    if (!el || !view) return;
    el.textContent = view.phase === 'question' ? Math.ceil(Math.max(0, view.leftMs - (performance.now() - viewAt)) / 1000) + ' s' : '';
  }

  function draw() {
    const v = view;
    if (!v || !root) return;
    root.innerHTML = ladder(v, 0) + '<div class="ml-mid">' + middle(v) + '</div>' + ladder(v, 1);
    clock();
  }

  Ark.register('host', 'money-ladder', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === prev.phase) {
        const locked = v.climbers.some(function (c, i) { return c.answered && !prev.climbers[i].answered; });
        return locked ? ['lock'] : [];
      }
      if (v.phase === 'question') return ['reveal'];
      if (v.phase === 'reveal' && v.question && v.picks) {
        const right = v.picks.some(function (p) { return p === v.question.correct; });
        const wrong = v.picks.some(function (p) { return typeof p === 'number' && p !== v.question.correct; });
        return wrong ? ['wrong'] : right ? ['correct'] : ['close'];
      }
      return [];
    },
    padHint: 'Money Ladder plays on phones (answers and lifelines are secret) · A: rematch at the end',
    pad: function (btn, v) {
      return v.phase === 'over' && (btn === 'A' || btn === 'START') ? { type: 'rematch' } : null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'ml-host';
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
