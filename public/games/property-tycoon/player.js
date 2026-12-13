// Property Tycoon on the phone (server/games/property-tycoon.js): your money and the other's, the
// dice and the card, a big button for each move of the turn (roll, buy, leave it, end), and your
// streets with their own buttons (build, sell, mortgage, pay off), plus any buy-out you can make.
(function () {
  Ark.loadCss('/games/property-tycoon/style.css');
  const ready = Ark.loadScript('/games/property-tycoon/board.js');

  let root = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;
  const MAIN = /^(roll|buy|pass|end|free|fine)$/;

  function secsLeft() {
    if (!view || !view.timed || !view.timeLeftMs) return null;
    return Math.max(0, Math.ceil((view.timeLeftMs - (Date.now() - gotAt)) / 1000));
  }

  const HINT = { roll: 'Your roll', buy: 'Buy it?', debt: 'You owe more than you have: sell or mortgage', done: 'Build, or end your turn' };

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const T = window.ArkTycoon;
    const me = v.you;
    const them = 1 - me;
    const mine = v.turn === me && v.phase !== 'over';
    let head;
    if (v.phase === 'over') {
      head = '<div class="pt-big ark-result ' + (v.winner === null ? 'draw' : v.winner === me ? 'won' : 'lost') + '">' +
        (v.winner === null ? 'A draw!' : v.winner === me ? 'You win! 🏆' : 'You lose') + '</div>' +
        '<div class="muted pt-center">' + (v.reason === 'bankrupt' ? (v.winner === me ? 'They went bust' : 'You went bust') : 'Worth ' + T.money(v.worth[me]) + ' to ' + T.money(v.worth[them])) + '</div>';
    } else {
      const secs = secsLeft();
      head = '<div class="pt-phone-turn' + (mine ? ' mine' : '') + '">' + (mine ? (v.phase === 'roll' && v.inJail[me] ? 'You\'re in Jail' : HINT[v.phase]) : 'Their turn…') +
        (secs !== null ? ' · <span class="pt-secs">' + secs + 's</span>' : '') + '</div>';
    }
    const acts = mine ? v.actions : [];
    const main = acts.filter(function (a) { return MAIN.test(a.id); });
    const byStreet = {};
    acts.forEach(function (a) {
      const p = a.id.split(':');
      if (p.length === 2) (byStreet[p[1]] = byStreet[p[1]] || []).push(a);
    });
    const here = v.pos[me];
    const landed = mine && v.phase === 'buy' ? '<div class="pt-deed">' + deed(T, here) + '</div>' : '';
    // Your streets, by set, each with the moves you can make on it.
    const mineList = v.owner.map(function (o, i) { return o === me ? i : -1; }).filter(function (i) { return i >= 0; });
    const outs = acts.filter(function (a) { return a.id.startsWith('buyout:'); });
    const streets = mineList.map(function (i) {
      const sp = T.SPACES[i];
      const btns = (byStreet[i] || []).map(function (a) {
        const kind = a.id.split(':')[0];
        const label = { build: '🏠+', sell: '🏠−', mortgage: 'Mortgage', unmortgage: 'Pay off' }[kind];
        return '<button data-id="' + a.id + '" title="' + T.action(a, v) + '">' + label + '</button>';
      }).join('');
      return '<div class="pt-street' + (v.mortgaged[i] ? ' mort' : '') + '"><i style="background:' + (sp[1] === 'street' ? T.COLOURS[sp[2]] : 'transparent') + '">' + (sp[1] === 'street' ? '' : sp[2]) + '</i>' +
        '<span>' + sp[0] + (v.houses[i] ? ' ' + (v.houses[i] === 5 ? '🏨' : '🏠×' + v.houses[i]) : '') + (v.mortgaged[i] ? ' <small>(mortgaged)</small>' : '') + '</span>' + btns + '</div>';
    }).join('');
    root.innerHTML = head +
      '<div class="pt-money"><span class="p' + (me + 1) + '-text">You <b>' + T.money(v.cash[me]) + '</b></span><span class="muted">Them <b>' + T.money(v.cash[them]) + '</b></span></div>' +
      '<div class="pt-where muted">You\'re on ' + T.name(here) + (v.inJail[me] ? ' 🔒' : '') + (v.freeCards[me] ? ' · 🎫 ' + v.freeCards[me] : '') + '</div>' +
      (v.dice ? '<div class="pt-center">' + T.dice(v) + '</div>' : '') +
      (v.card ? '<div class="pt-card ' + v.card.deck + '"><b>' + (v.card.deck === 'luck' ? '❓ Luck' : '💰 Fortune') + '</b> ' + Ark.escapeHtml(v.card.text) + '</div>' : '') +
      landed +
      (main.length ? '<div class="pt-main">' + main.map(function (a) {
        return '<button class="' + (a.id === 'roll' || a.id === 'buy' || a.id === 'end' ? 'primary' : '') + '" data-id="' + a.id + '">' + T.action(a, v) + '</button>';
      }).join('') + '</div>' : '') +
      (outs.length ? '<div class="pt-main">' + outs.map(function (a) { return '<button data-id="' + a.id + '">' + T.action(a, v) + '</button>'; }).join('') + '</div>' : '') +
      (streets ? '<div class="muted pt-label">Your streets</div><div class="pt-streets">' + streets + '</div>' : '<div class="muted pt-center">You don\'t own anything yet.</div>') +
      '<div class="pt-phone-board">' + T.board(v, '') + '</div>' +
      (v.phase === 'over' ? '<button class="primary rematch">Rematch</button>' : '');
  }

  /** The card for a street you could buy: its rents and house cost. */
  function deed(T, i) {
    const sp = T.SPACES[i];
    const n = window.ArkTycoon.name(i);
    if (sp[1] === 'station') return '<b>' + n + '</b><div>Rent 25 · 50 · 100 · 200 for 1–4 stations</div>';
    if (sp[1] === 'works') return '<b>' + n + '</b><div>Rent 4 × the dice (10 × with both works)</div>';
    return '<b style="border-bottom:4px solid ' + T.COLOURS[sp[2]] + '">' + n + '</b><div>' + DEEDS[i] + '</div><div class="muted">Houses ' + T.money(T.HOUSE[sp[2]]) + ' each</div>';
  }

  // Rents (bare / 1–4 houses / hotel), to show before buying.
  const DEEDS = {
    1: '2 · 10 · 30 · 90 · 160 · 250', 3: '4 · 20 · 60 · 180 · 320 · 450', 6: '6 · 30 · 90 · 270 · 400 · 550', 8: '6 · 30 · 90 · 270 · 400 · 550',
    9: '8 · 40 · 100 · 300 · 450 · 600', 11: '10 · 50 · 150 · 450 · 625 · 750', 13: '10 · 50 · 150 · 450 · 625 · 750', 14: '12 · 60 · 180 · 500 · 700 · 900',
    16: '14 · 70 · 200 · 550 · 750 · 950', 18: '14 · 70 · 200 · 550 · 750 · 950', 19: '16 · 80 · 220 · 600 · 800 · 1000', 21: '18 · 90 · 250 · 700 · 875 · 1050',
    23: '18 · 90 · 250 · 700 · 875 · 1050', 24: '20 · 100 · 300 · 750 · 925 · 1100', 26: '22 · 110 · 330 · 800 · 975 · 1150', 27: '22 · 110 · 330 · 800 · 975 · 1150',
    29: '24 · 120 · 360 · 850 · 1025 · 1200', 31: '26 · 130 · 390 · 900 · 1100 · 1275', 32: '26 · 130 · 390 · 900 · 1100 · 1275', 34: '28 · 150 · 450 · 1000 · 1200 · 1400',
    37: '35 · 175 · 500 · 1100 · 1300 · 1500', 39: '50 · 200 · 600 · 1400 · 1700 · 2000',
  };

  Ark.register('player', 'property-tycoon', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'pt-phone';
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
        if (root && s !== null) root.querySelectorAll('.pt-secs').forEach(function (c) { c.textContent = s + 's'; });
      }, 250);
    },
    update: function (v) {
      view = v;
      gotAt = Date.now();
      const top = root ? root.scrollTop : 0;
      render();
      if (root) root.scrollTop = top;
    },
    unmount: function () {
      clearInterval(tick);
      root = view = null;
    },
  });
})();
