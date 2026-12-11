(function () {
  Ark.loadCss('/games/timeline/style.css');
  const esc = Ark.escapeHtml;

  let root = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let listKey = '';

  function message(v) {
    const me = v.you;
    const left = Math.max(0, v.timeLeftMs - (Date.now() - gotAt));
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'place') return (v.turn === me ? 'Your go: tap where it fits' : 'Their go…') + (left > 0 ? ' · ⏱ ' + Math.ceil(left / 1000) + ' s' : '');
    if (v.phase === 'show') return '✓ Right! It was ' + v.last.card.year;
    const l = v.last;
    return (l.timeUp ? '⏱ Out of time: ' : '✗ ') + 'it was ' + l.card.year + '. ' + (v.roundWinner === me ? '<span class="won">Your round!</span>' : '<span class="lost">Their round</span>');
  }

  function render() {
    const v = view;
    if (!v || !root) return;
    const me = v.you;
    root.querySelector('.tl-ptop').innerHTML = '<span>Round ' + v.round + ' · first to ' + v.need + '</span><span>You <b>' + v.wins[me] + '</b> · Them <b>' + v.wins[1 - me] + '</b></span>';
    root.querySelector('.tl-msg').innerHTML = message(v);
    const mine = v.phase === 'place' && v.turn === me;
    const nw = root.querySelector('.tl-card.new');
    nw.style.display = v.phase === 'place' ? '' : 'none';
    if (v.card) nw.textContent = v.card.text;
    const key = JSON.stringify([v.row.map(function (c) { return c.id; }), mine, v.phase, v.last && v.last.at]);
    if (key !== listKey) {
      listKey = key;
      let html = '';
      v.row.forEach(function (c, i) {
        if (mine) html += '<button class="ghost here" data-at="' + i + '">▸ Here</button>';
        const last = v.last && v.phase !== 'place' && v.last.at === i ? (v.last.ok ? ' ok' : ' bad') : '';
        html += '<div class="tl-card' + last + '"><span class="y">' + c.year + '</span><span>' + esc(c.text) + '</span></div>';
      });
      if (mine) html += '<button class="ghost here" data-at="' + v.row.length + '">▸ Here</button>';
      root.querySelector('.tl-list').innerHTML = html;
    }
    root.querySelector('.rematch').style.display = v.phase === 'over' ? '' : 'none';
  }

  Ark.register('player', 'timeline', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'tl-phone';
      root.innerHTML = '<div class="tl-ptop"></div><div class="tl-card new"></div><p class="tl-msg"></p><div class="tl-list"></div>' +
        '<button class="primary rematch" style="display:none">Rematch</button>';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (!view) return;
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        const b = e.target.closest('[data-at]');
        if (b && view.phase === 'place' && view.turn === view.you) {
          api.send({ type: 'place', at: Number(b.getAttribute('data-at')) });
          api.vibrate(10);
        }
      });
      tick = setInterval(render, 1000);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; listKey = ''; },
  });
})();
