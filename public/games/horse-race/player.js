// Horse Race Bets on the phone (server/games/horse-race.js): your stable tips, the field with its
// odds (tap a horse), how much to stake, and Lock in. Then how your horse got on.
(function () {
  Ark.loadCss('/games/horse-race/style.css');
  const esc = Ark.escapeHtml;
  const FORMS = { '1': 'flying in training 🔥', '0': 'nothing special 😐', '-1': 'a bit lame 🤕' };

  let root = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let pick = null; // the horse you've tapped
  let stake = 50;
  let race = 0;

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') {
      if (v.winner === null) return '<span class="big ark-result draw">A draw!</span>';
      return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    }
    const left = Math.max(0, v.timeLeftMs - (Date.now() - gotAt));
    if (v.phase === 'bet') return (v.done[me] ? 'Locked in. Waiting for the off…' : 'Tap a horse, set your stake, lock in') + (v.timed && left > 0 ? ' · ⏱ ' + Math.ceil(left / 1000) + ' s' : '');
    const b = v.result && v.result.bets[me];
    if (v.phase === 'race') return b ? 'And they\'re off! Come on, ' + esc(v.horses[b.horse].name) + '!' : 'And they\'re off! (you sat this one out)';
    if (!b) return esc(v.horses[v.result.order[0]].name) + ' won. You sat this one out.';
    return v.result.won[me] ? '<span class="won">' + esc(v.horses[b.horse].name) + ' won! You get 🪙 ' + v.result.won[me] + '</span>' :
      '<span class="lost">' + esc(v.horses[v.result.order[0]].name) + ' won. You lose 🪙 ' + b.amount + '</span>';
  }

  function render() {
    const v = view;
    if (!v || !root) return;
    const me = v.you;
    if (v.race !== race) {
      race = v.race;
      pick = null;
    }
    const mine = v.coins[me];
    stake = Math.max(10, Math.min(stake, Math.floor(mine / 10) * 10));
    const can = v.phase === 'bet' && !v.done[me];
    const bet = v.myBet;
    root.querySelector('.hr-ptop').innerHTML = '<span>Race <b>' + v.race + '</b>/' + v.races + '</span><span>You 🪙 <b>' + mine + '</b> · Them 🪙 <b>' + v.coins[1 - me] + '</b></span>';
    root.querySelector('.hr-msg').innerHTML = message(v);
    const tips = v.phase === 'bet' && v.tips ? v.tips.map(function (t) {
      return '<li>🤫 <b>' + esc(v.horses[t.horse].name) + '</b> is ' + FORMS[t.form] + '</li>';
    }).join('') : '';
    root.querySelector('.hr-tips').innerHTML = tips ? '<div class="muted">The stables whisper…</div><ul>' + tips + '</ul>' : '';
    root.querySelector('.hr-tips').style.display = tips ? '' : 'none';
    const tipOf = {};
    (v.tips || []).forEach(function (t) { tipOf[t.horse] = t.form; });
    const chosen = pick !== null ? pick : bet ? bet.horse : null;
    root.querySelector('.hr-field').innerHTML = v.phase === 'bet' ? v.horses.map(function (h, i) {
      const tip = tipOf[i] === undefined ? '' : tipOf[i] > 0 ? ' 🔥' : tipOf[i] < 0 ? ' 🤕' : ' 😐';
      return '<button data-horse="' + i + '" class="' + (chosen === i ? 'on' : '') + (bet && bet.horse === i ? ' bet' : '') + '"' + (can ? '' : ' disabled') + '>' +
        '<span class="hr-silk" style="background:' + h.silk + '">' + (i + 1) + '</span><span class="hr-hname">' + esc(h.name) + tip + '</span><span class="hr-o">×' + h.odds + '</span></button>';
    }).join('') : bet && v.phase !== 'over' ? '<div class="hr-ticket"><div class="hr-big">🏇</div><span class="hr-silk" style="background:' + v.horses[bet.horse].silk + '">' + (bet.horse + 1) + '</span> <b>' + esc(v.horses[bet.horse].name) + '</b><div>🪙 ' + bet.amount + ' at ×' + v.horses[bet.horse].odds + '</div></div>' : '';
    const stakeEl = root.querySelector('.hr-stake');
    stakeEl.style.display = can ? '' : 'none';
    stakeEl.querySelector('.amt').innerHTML = '🪙 ' + stake + '<small>' + (chosen !== null ? 'wins ' + Math.round(stake * v.horses[chosen].odds) : '&nbsp;') + '</small>';
    const tools = root.querySelectorAll('.hr-tools button');
    tools[0].disabled = !can || chosen === null;
    tools[0].textContent = bet && pick === null ? '✓ Bet down: 🪙 ' + bet.amount + ' on ' + (bet.horse + 1) : 'Place bet';
    tools[1].disabled = !can;
    tools[1].textContent = bet ? '🔒 Lock in' : '🔒 Sit this one out';
    root.querySelector('.hr-tools').style.display = v.phase === 'bet' ? '' : 'none';
    root.querySelector('.rematch').style.display = v.phase === 'over' ? '' : 'none';
  }

  Ark.register('player', 'horse-race', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'hr-phone';
      root.innerHTML = '<div class="hr-ptop"></div><p class="hr-msg"></p><div class="hr-tips"></div><div class="hr-field"></div>' +
        '<div class="hr-stake"><button data-step="-50">−50</button><button data-step="-10">−10</button><span class="amt"></span><button data-step="10">+10</button><button data-step="50">+50</button><button data-step="all">All</button></div>' +
        '<div class="hr-tools"><button class="primary" data-do="bet">Place bet</button><button class="ghost" data-do="done">🔒 Lock in</button></div>' +
        '<button class="primary rematch" style="display:none">Rematch</button>';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (!view) return;
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        const h = e.target.closest('[data-horse]');
        if (h) {
          pick = Number(h.getAttribute('data-horse'));
          api.vibrate(6);
          return render();
        }
        const s = e.target.closest('[data-step]');
        if (s) {
          const step = s.getAttribute('data-step');
          const most = Math.floor(view.coins[view.you] / 10) * 10;
          stake = step === 'all' ? most : Math.max(10, Math.min(most, stake + Number(step)));
          return render();
        }
        const d = e.target.closest('[data-do]');
        if (!d) return;
        if (d.getAttribute('data-do') === 'bet') {
          const horse = pick !== null ? pick : view.myBet ? view.myBet.horse : null;
          if (horse === null) return;
          api.send({ type: 'bet', horse: horse, amount: stake });
          pick = null;
          api.vibrate(10);
        } else api.send({ type: 'done' });
      });
      tick = setInterval(render, 1000);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; pick = null; race = 0; },
  });
})();
