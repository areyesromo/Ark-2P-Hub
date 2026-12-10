(function () {
  Ark.loadCss('/games/price-guess/style.css');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  // A gamepad guess on the TV: a number and the step ▲ ▼ change it by.
  const pads = { amount: 0, step: 10, key: '' };

  const money = (n) => '$' + Number(n).toLocaleString('en-US');
  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function item(v) {
    const it = v.item;
    return '<div class="pg-item"><span class="pg-emoji">' + it.emoji + '</span><span class="pg-name">' + esc(it.name) + '</span>' +
      '<span class="pg-extras">with <b>' + esc(it.extras[0]) + '</b> and <b>' + esc(it.extras[1]) + '</b></span></div>';
  }

  function tag(v, s) {
    const g = v.guesses[s];
    const r = v.result;
    if (g === null) {
      if (v.phase === 'guess' && v.turn === s && pads.key === v.round + ':' + s && pads.amount) return '<span class="pg-tag none">' + money(pads.amount) + '</span>';
      return '<span class="pg-tag none">' + (r ? 'no guess' : '?') + '</span>';
    }
    const cls = r ? (g > r.price ? ' over' : r.won === s ? ' won' : '') : '';
    return '<span class="pg-tag' + cls + '">' + money(g) + '</span>';
  }

  function seat(v, s) {
    const on = v.phase === 'guess' && v.turn === s;
    let hint = '';
    if (on) hint = v.order[0] === s ? 'guesses first' : 'guessing…';
    else if (v.result && v.result.won === s) hint = '+' + v.result.points + (v.result.points === 2 ? ' (within 10%!)' : '');
    return '<div class="pg-seat' + (on ? ' on' : '') + '"><span>' + nameOf(v, s) + '</span><span class="score">' + v.scores[s] + '</span>' + tag(v, s) +
      '<span class="hint">' + hint + '</span></div>';
  }

  function say(v) {
    if (v.phase === 'over') return v.winner === null ? '<span class="ark-result draw">A draw!</span>' : '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>';
    if (v.phase === 'reveal') {
      const r = v.result;
      if (r.won === null) return 'Both over: nobody scores';
      return nameOf(v, r.won) + ' takes it' + (r.points === 2 ? ', within 10%! +2' : ' +1');
    }
    const first = v.order[0] === v.turn;
    return nameOf(v, v.turn) + (first ? ', what does it cost?' : ', you’ve seen their guess. Yours?');
  }

  function render() {
    if (!root || !view) return;
    const v = view;
    let centre = item(v);
    if (v.result) {
      const p = v.result.prices;
      centre += '<div class="pg-price">' + money(v.result.price) + '</div><div class="pg-sum">' + money(p[0]) + ' + ' + money(p[1]) + ' + ' + money(p[2]) + '</div>';
    }
    const hist = v.history.map(function (h) {
      const who = h.won === null ? '—' : nameOf(v, h.won);
      return '<span>' + h.emoji + ' ' + money(h.price) + ' ' + who + '</span>';
    }).join('');
    root.innerHTML = '<div class="pg-top"><span>Item ' + Math.min(v.round, v.rounds) + ' of ' + v.rounds + '</span><span>Nearest without going over</span></div>' +
      '<div class="pg-stage">' + seat(v, 0) + '<div class="pg-centre">' + centre + '<div class="pg-say">' + say(v) + '</div></div>' + seat(v, 1) + '</div>' +
      '<div class="pg-history">' + hist + '</div>';
  }

  const STEPS = [1, 10, 100, 1000, 10000];

  Ark.register('host', 'price-guess', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'reveal' && prev.phase !== 'reveal') return [v.result.won === null ? 'wrong' : 'reveal'];
      if (v.phase === 'guess' && v.turn !== prev.turn) return ['lock'];
      return [];
    },
    padHint: '▲ ▼ change your guess · ◀ ▶ by 1, 10, 100… · A lock it in · A: rematch at the end',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (v.phase !== 'guess' || slot !== v.turn) return null;
      const key = v.round + ':' + slot;
      if (pads.key !== key) {
        // Start from their guess if there is one, else from nothing.
        const theirs = v.guesses[1 - slot];
        pads.key = key;
        pads.amount = theirs || 0;
        pads.step = 10;
      }
      const i = STEPS.indexOf(pads.step);
      if (btn === 'UP') pads.amount = Math.min(999999, pads.amount + pads.step);
      else if (btn === 'DOWN') pads.amount = Math.max(0, pads.amount - pads.step);
      else if (btn === 'RIGHT') pads.step = STEPS[Math.max(0, i - 1)];
      else if (btn === 'LEFT') pads.step = STEPS[Math.min(STEPS.length - 1, i + 1)];
      else if (btn === 'A' && pads.amount > 0) return { type: 'guess', amount: pads.amount };
      render();
      const hint = root && root.querySelectorAll('.pg-seat .hint')[slot];
      if (hint) hint.textContent = '±' + pads.step.toLocaleString('en-US') + ' · A to lock in';
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'pg-host';
      el.appendChild(root);
    },
    update: function (v) { view = v; render(); },
    unmount: function () { root = view = null; },
  });
})();
