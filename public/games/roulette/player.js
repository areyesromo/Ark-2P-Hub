(function () {
  Ark.loadCss('/games/roulette/style.css');
  const ready = Ark.loadScript('/games/roulette/table.js');

  let root = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let chip = 10;
  let feltKey = '';

  const total = (b) => Object.keys(b).reduce(function (a, k) { return a + b[k]; }, 0);

  function message(v) {
    const me = v.you;
    const left = Math.max(0, v.timeLeftMs - (Date.now() - gotAt));
    if (v.phase === 'over') {
      if (v.winner === null) return '<span class="big ark-result draw">A draw!</span>';
      return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    }
    if (v.phase === 'bet') return (v.done[me] ? 'Bets down. Waiting…' : 'Pick a chip, tap where to bet') + (left > 0 ? ' · ⏱ ' + Math.ceil(left / 1000) + ' s' : '');
    if (v.phase === 'spin') return 'No more bets! The ball\'s rolling…';
    const r = v.result;
    const net = r.net[me];
    return 'It\'s ' + r.n + '. ' + (!r.staked[me] ? 'You sat this one out' : net >= 0 ? '<span class="won">You win ' + r.won[me] + '!</span>' : '<span class="lost">You lose ' + -net + '</span>');
  }

  function felt(v, bets, hitN) {
    const R = window.ArkRoulette;
    const spotBtn = function (spot, label, cls) {
      const amt = bets[spot];
      return '<button data-spot="' + spot + '" class="' + cls + (hitN === spot ? ' hit' : '') + '">' + label + (amt ? '<i>' + amt + '</i>' : '') + '</button>';
    };
    let html = spotBtn('n0', '0', 'zero');
    for (let n = 1; n <= 36; n++) html += spotBtn('n' + n, n, 'n ' + R.colour(n));
    ['c1', 'c2', 'c3'].forEach(function (s, i) { html += spotBtn(s, '2:1 col ' + (i + 1), 'wide'); });
    ['d1', 'd2', 'd3'].forEach(function (s) { html += spotBtn(s, R.name(s), 'wide'); });
    ['low', 'even', 'red', 'black', 'odd', 'high'].forEach(function (s) { html += spotBtn(s, R.name(s), 'wide' + (s === 'red' || s === 'black' ? ' ' + s : '')); });
    return html;
  }

  function render() {
    const v = view;
    if (!v || !root || !window.ArkRoulette) return;
    const me = v.you;
    const bets = v.phase === 'bet' ? v.myBets : v.result ? v.result.bets[me] : {};
    const staked = total(bets);
    root.querySelector('.rl-ptop').innerHTML = '<span>Spin <b>' + v.spin + '</b>/' + v.spins + '</span><span>You 🪙 <b>' + (v.chips[me] - (v.phase === 'bet' ? staked : 0)) + '</b>' + (staked && v.phase === 'bet' ? ' (+' + staked + ' bet)' : '') + ' · Them 🪙 <b>' + v.chips[1 - me] + '</b></span>';
    root.querySelector('.rl-msg').innerHTML = message(v);
    const hitN = v.phase === 'paid' && v.result ? 'n' + v.result.n : '';
    const key = JSON.stringify([bets, hitN]);
    if (key !== feltKey) { feltKey = key; root.querySelector('.rl-felt').innerHTML = felt(v, bets, hitN); }
    const can = v.phase === 'bet' && !v.done[me];
    root.querySelectorAll('.rl-felt button').forEach(function (b) { b.disabled = !can; });
    root.querySelectorAll('.rl-chipsel button').forEach(function (b) { b.classList.toggle('on', Number(b.getAttribute('data-chip')) === chip); b.disabled = !can; });
    const tools = root.querySelectorAll('.rl-tools button');
    tools[0].disabled = !can || !staked;
    tools[1].disabled = !can || !!staked || !total(v.lastBets || {});
    tools[2].disabled = !can;
    tools[2].textContent = staked ? '✓ Bets done' : '✓ Sit this out';
    root.querySelector('.rl-tools').style.display = v.phase === 'over' ? 'none' : '';
    root.querySelector('.rematch').style.display = v.phase === 'over' ? '' : 'none';
  }

  Ark.register('player', 'roulette', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'rl-phone';
      root.innerHTML = '<div class="rl-ptop"></div><p class="rl-msg"></p>' +
        '<div class="rl-chipsel"><button data-chip="10">10</button><button data-chip="50">50</button><button data-chip="100">100</button><button data-chip="500">500</button></div>' +
        '<div class="rl-felt"></div>' +
        '<div class="rl-tools"><button class="ghost" data-do="clear">✕ Clear</button><button class="ghost" data-do="rebet">↻ Same again</button><button class="primary" data-do="done">✓ Bets done</button></div>' +
        '<button class="primary rematch" style="display:none">Rematch</button>';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (!view) return;
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        const c = e.target.closest('[data-chip]');
        if (c) { chip = Number(c.getAttribute('data-chip')); return render(); }
        const s = e.target.closest('[data-spot]');
        if (s) {
          const left = view.chips[view.you] - total(view.myBets || {});
          api.send({ type: 'bet', spot: s.getAttribute('data-spot'), amount: Math.min(chip, Math.floor(left / 10) * 10) || chip });
          api.vibrate(6);
          return;
        }
        const d = e.target.closest('[data-do]');
        if (d) api.send({ type: d.getAttribute('data-do') });
      });
      tick = setInterval(render, 1000);
      ready.then(render);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; feltKey = ''; },
  });
})();
