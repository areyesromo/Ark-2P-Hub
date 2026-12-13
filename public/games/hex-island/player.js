// Hex Island on the phone (server/games/hex-island.js): your cards and scrolls (secret), the island
// with the corners and sides you can build on lit up (tap one), and a button for every other move:
// roll, buy, play a scroll, trade with the bank, end your turn.
(function () {
  Ark.loadCss('/games/hex-island/style.css');
  const ready = Ark.loadScript('/games/hex-island/island.js');

  let root = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;
  const ON_MAP = /^(village|town|road|bandit):/;

  function secsLeft() {
    if (!view || !view.timed || !view.timeLeftMs) return null;
    return Math.max(0, Math.ceil((view.timeLeftMs - (Date.now() - gotAt)) / 1000));
  }

  const HINT = {
    settle: (v) => (v.placing === 'village' ? 'Tap a corner for your village' : 'Tap a side for its road'),
    roll: () => 'Roll the dice',
    bandit: () => 'Tap a land for the bandit',
    build: () => 'Build, trade, or end your turn',
    roads: () => 'Tap a side for a free road',
    harvest: () => 'Take any card',
    market: () => 'Which kind do you take from them?',
  };

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const I = window.ArkHexIsle;
    const me = v.you;
    const them = 1 - me;
    const mine = v.turn === me && v.phase !== 'over';
    const nameOf = function (s) { return s === me ? 'You' : 'They'; };
    let head;
    if (v.phase === 'over') {
      head = '<div class="hx-big ark-result ' + (v.winner === null ? 'draw' : v.winner === me ? 'won' : 'lost') + '">' +
        (v.winner === null ? 'A draw!' : v.winner === me ? 'You win! 🏆' : 'You lose') + '</div>';
    } else {
      const secs = secsLeft();
      head = '<div class="hx-phone-turn' + (mine ? ' mine' : '') + '">' + (mine ? HINT[v.phase](v) : 'Their turn…') + (secs !== null ? ' · <span class="hx-secs">' + secs + 's</span>' : '') + '</div>';
    }
    const onMap = v.actions.filter(function (a) { return ON_MAP.test(a.id); }).map(function (a) { return a.id; });
    const trades = v.actions.filter(function (a) { return a.id.startsWith('trade:'); });
    const buttons = v.actions.filter(function (a) { return !ON_MAP.test(a.id) && !a.id.startsWith('trade:'); });
    const btn = function (a) {
      return '<button class="' + (a.id === 'end' || a.id === 'roll' ? 'primary' : '') + '" data-id="' + Ark.escapeHtml(a.id) + '">' + I.action(a) + '</button>';
    };
    // Trades in rows: what you give, then a button for each thing you could get.
    const gives = [];
    trades.forEach(function (a) { const g = a.id.split(':')[1]; if (!gives.includes(g)) gives.push(g); });
    const tradeHtml = gives.length ? '<div class="hx-trades"><div class="muted hx-label">Trade with the bank</div>' + gives.map(function (g) {
      const row = trades.filter(function (a) { return a.id.split(':')[1] === g; });
      return '<div class="hx-trade"><span>' + row[0].rate + ' ' + I.EMOJI[g] + ' →</span>' + row.map(function (a) {
        return '<button data-id="' + Ark.escapeHtml(a.id) + '">' + I.EMOJI[a.id.split(':')[2]] + '</button>';
      }).join('') + '</div>';
    }).join('') + '</div>' : '';
    const scrolls = (v.scrolls || []).map(function (c) {
      const s = I.SCROLL[c.kind];
      return '<span class="hx-scroll' + (c.fresh ? ' fresh' : '') + '" title="' + s[2] + '">' + s[0] + ' ' + s[1] + '</span>';
    }).join('');
    // Keep the island and the page scrolled where they were (centred the first time).
    const box = root.querySelector('.hx-phone-board');
    const left = box ? box.scrollLeft : null;
    const top = root.scrollTop;
    root.innerHTML = head +
      '<div class="hx-phone-stats"><span>You <b>' + v.myPoints + '</b></span>' + I.stats(v, me) + '<span class="hx-them">Them <b>' + v.points[them] + '</b> 🃏 ' + v.cardCounts[them] + ' 📜 ' + v.scrollCounts[them] + '</span></div>' +
      '<div class="hx-hand">' + I.hand(v.hand) + '</div>' +
      (scrolls ? '<div class="hx-scrolls">' + scrolls + '</div>' : '') +
      (v.stolen ? '<div class="hx-event">' + (v.stolen.by === me ? 'The bandit took ' + I.EMOJI[v.stolen.res] + ' for you' : 'The bandit took your ' + I.EMOJI[v.stolen.res]) + '</div>' : '') +
      (v.dice ? '<div class="hx-event">' + I.dice(v, nameOf) + '</div>' : '') +
      (buttons.length ? '<div class="hx-phone-moves">' + buttons.map(btn).join('') + '</div>' : '') +
      '<div class="hx-phone-board">' + I.board(v, { pick: mine ? onMap : [] }) + '</div>' +
      tradeHtml +
      (v.phase === 'over' ? '<button class="primary rematch">Rematch</button>' : I.costs());
    const nbox = root.querySelector('.hx-phone-board');
    nbox.scrollLeft = left === null ? (nbox.scrollWidth - nbox.clientWidth) / 2 : left;
    root.scrollTop = top;
  }

  Ark.register('player', 'hex-island', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'hx-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        const b = e.target.closest('[data-id]');
        if (!b || !view) return;
        api.send({ type: 'act', id: b.getAttribute('data-id') });
        api.vibrate(8);
      });
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        const s = secsLeft();
        if (root && s !== null) root.querySelectorAll('.hx-secs').forEach(function (c) { c.textContent = s + 's'; });
      }, 250);
    },
    update: function (v) {
      view = v;
      gotAt = Date.now();
      render();
    },
    unmount: function () {
      clearInterval(tick);
      root = view = null;
    },
  });
})();
