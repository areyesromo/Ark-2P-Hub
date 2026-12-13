// Money Ladder on the phone: the question and four answers, the two lifelines (their help shows
// here only) and Walk away. Your rung, what walking keeps and where a wrong answer drops you.
(function () {
  Ark.loadCss('/games/money-ladder/style.css');
  const esc = Ark.escapeHtml;
  const KEYS = ['A', 'B', 'C', 'D'];

  let root = null;
  let api = null;
  let view = null;
  let key = '';

  function money(n) { return n.toLocaleString('en-US'); }

  function draw() {
    const v = view;
    if (!v || !root) return;
    const me = v.you;
    const c = v.climbers[me];
    const them = v.climbers[1 - me];
    let html = '<div class="ml-ptop"><span>You <b>' + money(c.bank) + '</b></span><span>Them <b>' + money(them.bank) + '</b></span></div>';
    const q = v.question;
    if (v.phase === 'countdown') html += '<div class="ml-pmsg">Get ready to climb…</div>';
    else if (v.phase === 'over') {
      html += v.winner === null ? '<div class="ml-big ark-result draw">A draw!</div>' : v.winner === me ? '<div class="ml-big ark-result won">You win! 🏆</div>' : '<div class="ml-big ark-result lost">You lose</div>';
      html += '<button class="primary rematch">Rematch</button>';
    } else if (q) {
      const playing = c.state === 'in' && v.phase === 'question';
      const open = playing && v.myPick === null;
      const out = v.half || [];
      html += '<div class="ml-pcat">Question ' + v.round + (c.state === 'in' ? ' · for ' + money(v.values[Math.min(c.rung, v.values.length - 1)]) : '') + '</div><div class="ml-pq">' + esc(q.q) + '</div><div class="ml-pans">';
      q.answers.forEach(function (a, i) {
        let cls = 'ml-pan';
        if (out.includes(i)) cls += ' out';
        if (v.myPick === i) cls += ' mine';
        if (q.correct === i) cls += ' right';
        const bar = v.crowd ? '<i class="ml-poll" style="width:' + v.crowd[i] + '%"></i><em>' + v.crowd[i] + '%</em>' : '';
        html += '<button class="' + cls + '" data-choice="' + i + '"' + (!open || out.includes(i) ? ' disabled' : '') + '>' + bar + '<b>' + KEYS[i] + '</b> ' + esc(a) + '</button>';
      });
      html += '</div>';
      if (open) {
        html += '<div class="ml-pacts"><button data-life="half"' + (c.lifelines.half ? '' : ' disabled') + '>50:50</button>' +
          '<button data-life="crowd"' + (c.lifelines.crowd ? '' : ' disabled') + '>👥 Ask the crowd</button></div>' +
          '<button class="ml-walk" data-walk="1">🚶 Walk away with ' + money(v.walkValue) + '</button>' +
          '<div class="ml-pmsg muted">Wrong drops you to ' + money(v.fallValue) + '</div>';
      } else if (playing) html += '<div class="ml-pmsg">' + (v.myPick === 'walk' ? 'Walking away…' : 'Locked in. Waiting…') + '</div>';
      else if (v.phase === 'reveal' && v.picks && v.picks[me] !== null) {
        const m = v.picks[me];
        html += '<div class="ml-pmsg">' + (m === 'walk' ? '🚶 You walk away with ' + money(c.bank) : m === q.correct ? '<span class="good">Right! Up a rung</span>' : '<span class="bad">Wrong: you keep ' + money(c.bank) + '</span>') + '</div>';
      } else html += '<div class="ml-pmsg">' + (c.state === 'top' ? '🏆 Top of the ladder!' : 'You\'re done with ' + money(c.bank) + '. Watching them climb…') + '</div>';
    }
    root.innerHTML = html;
  }

  Ark.register('player', 'money-ladder', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'ml-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        const b = e.target.closest('button');
        if (!b || b.disabled || !view) return;
        if (b.classList.contains('rematch')) return api.send({ type: 'rematch' });
        if (b.hasAttribute('data-choice')) {
          if (api.vibrate) api.vibrate(10);
          return api.send({ type: 'answer', choice: Number(b.getAttribute('data-choice')) });
        }
        if (b.hasAttribute('data-life')) return api.send({ type: 'lifeline', which: b.getAttribute('data-life') });
        if (b.hasAttribute('data-walk')) api.send({ type: 'walk' });
      });
    },
    update: function (v) {
      view = v;
      const k = JSON.stringify([v.phase, v.round, v.question, v.climbers, v.myPick, v.half, v.crowd, v.picks, v.winner]);
      if (k === key) return;
      key = k;
      draw();
    },
    unmount: function () { root = view = null; key = ''; },
  });
})();
