(function () {
  Ark.loadCss('/shared/dice.css');
  Ark.loadCss('/games/craps/style.css');
  const ready = Ark.loadScript('/shared/dice.js');
  const AMOUNTS = [20, 50, 100, 200];

  let root = null;
  let api = null;
  let view = null;
  let side = 'pass';
  let key = '';

  function draw() {
    const v = view;
    if (!v || !root || !window.ArkDice) return;
    const me = v.you;
    const mine = v.chips[me];
    let html = '<div class="cr-ptop"><span>You <b>' + mine + '</b></span><span class="muted">Round ' + v.round + '/' + v.rounds + '</span><span>Them <b>' + v.chips[1 - me] + '</b></span></div>';
    if (v.phase === 'over') {
      html += v.winner === null ? '<div class="cr-big ark-result draw">A draw!</div>' : v.winner === me ? '<div class="cr-big ark-result won">You win! 🏆</div>' : '<div class="cr-big ark-result lost">You lose</div>';
      root.innerHTML = html + '<button class="primary rematch">Rematch</button>';
      return;
    }
    html += '<div class="cr-pdice">' + (v.dice ? ArkDice.html(v.dice[0], v.phase === 'rolling' ? 'rolling' : '') + ArkDice.html(v.dice[1], v.phase === 'rolling' ? 'rolling' : '') : '') +
      (v.point ? '<span class="cr-ppoint">Point <b>' + v.point + '</b></span>' : '') + '</div>';
    if (v.phase === 'bet' && !v.locked[me]) {
      html += '<p>Bet on the dice, or sit this round out</p><div class="cr-sides">' +
        ['pass', 'dont'].map(function (s) {
          return '<button class="cr-side' + (side === s ? ' on' : '') + '" data-side="' + s + '">' + (s === 'pass' ? '✅ Pass<small>wins on 7 or 11, then the point</small>' : '🚫 Don\'t Pass<small>wins on 2 or 3, then a 7</small>') + '</button>';
        }).join('') + '</div><div class="cr-amts">' +
        AMOUNTS.map(function (a) { return '<button class="primary" data-amount="' + a + '"' + (a > mine ? ' disabled' : '') + '>' + a + '</button>'; }).join('') +
        '</div><button class="cr-sit" data-amount="0">Sit this round out</button>';
    } else if (v.phase === 'odds' && !v.locked[me] && v.mine) {
      const b = v.mine;
      html += '<p>The point is <b>' + v.point + '</b>. Back your ' + b.amount + ' with odds? (They pay fair, no house edge.)</p><div class="cr-amts">' +
        [0, 1, 2].map(function (t) { return '<button class="primary" data-odds="' + t + '"' + (b.amount * (1 + t) > mine ? ' disabled' : '') + '>' + (t ? '+' + b.amount * t : 'No odds') + '</button>'; }).join('') + '</div>';
    } else if ((v.phase === 'comeout' || v.phase === 'point') && v.shooter === me) {
      html += '<button class="primary cr-roll" data-roll="1">🎲 Roll the dice</button>';
    } else {
      const b = v.mine;
      let msg = b ? 'Your bet: <b>' + b.amount + '</b> on ' + (b.side === 'pass' ? 'Pass' : 'Don\'t Pass') + (b.odds ? ' + ' + b.odds + ' odds' : '') : (v.phase === 'bet' || v.phase === 'odds' ? 'Locked in' : 'Sitting this round out');
      if (v.phase === 'roundOver' && v.result) {
        const d = v.result.delta[me];
        msg = d > 0 ? '<span class="good">+' + d + ' chips!</span>' : d < 0 ? '<span class="bad">' + d + ' chips</span>' : (b ? 'A tie' : 'You sat it out');
      } else if (v.phase === 'comeout' || v.phase === 'point') msg += '<br><span class="muted">Waiting for the shooter…</span>';
      html += '<p class="cr-pmsg">' + msg + '</p>';
    }
    root.innerHTML = html;
  }

  Ark.register('player', 'craps', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'cr-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        if (b.classList.contains('rematch')) return api.send({ type: 'rematch' });
        if (b.hasAttribute('data-side')) { side = b.getAttribute('data-side'); return draw(); }
        if (b.hasAttribute('data-amount')) api.send({ type: 'bet', side: side, amount: Number(b.getAttribute('data-amount')) });
        else if (b.hasAttribute('data-odds')) api.send({ type: 'odds', times: Number(b.getAttribute('data-odds')) });
        else if (b.hasAttribute('data-roll')) api.send({ type: 'roll' });
        else return;
        api.vibrate(15);
      });
      ready.then(draw);
    },
    update: function (v) {
      view = v;
      const k = JSON.stringify([v.phase, v.round, v.rollNo, v.locked, v.chips, v.mine, v.point]);
      if (k === key) return;
      key = k;
      draw();
    },
    unmount: function () { root = view = null; key = ''; },
  });
})();
