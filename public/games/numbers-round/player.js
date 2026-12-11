(function () {
  Ark.loadCss('/games/numbers-round/style.css');
  const SIGN = { '+': '+', '-': '−', '*': '×', '/': '÷' };

  let root = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let selA = -1; // the first number picked for a sum
  let op = null; // then the sign
  let tilesHtml = '';

  const stepText = (s) => s.a + ' ' + SIGN[s.op] + ' ' + s.b + ' = ' + s.r;

  function message(v) {
    const me = v.you;
    const left = Math.max(0, v.timeLeftMs - (Date.now() - gotAt));
    const secs = left > 0 ? ' · ⏱ ' + Math.ceil(left / 1000) + ' s' : '';
    if (v.phase === 'over') {
      if (v.winner === null) return '<span class="big ark-result draw">A draw!</span>';
      return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    }
    if (v.phase === 'pick') return (v.chooser === me ? 'How many big numbers?' : 'They\'re picking the numbers…') + secs;
    if (v.phase === 'reveal') {
      const r = v.result;
      const mine = r.points[me];
      return (mine ? '<span class="won">+' + mine + '</span> · ' : '') + 'They got ' + r.values[1 - me] + (r.off[1 - me] ? ' (' + r.off[1 - me] + ' away)' : ' (spot on)');
    }
    if (v.done[me]) return 'Done. Waiting for them…' + secs;
    return 'Number, sign, number' + secs;
  }

  function render() {
    const v = view;
    if (!v || !root) return;
    const me = v.you;
    root.querySelector('.nr-ptop').innerHTML = '<span>Round <b>' + v.round + '</b>/' + v.rounds + '</span><span>You <b>' + v.scores[me] + '</b> · Them <b>' + v.scores[1 - me] + '</b></span>';
    root.querySelector('.nr-msg').innerHTML = message(v);
    const target = root.querySelector('.nr-target');
    target.textContent = v.target || '???';
    target.style.display = v.phase === 'over' ? 'none' : '';
    const pick = root.querySelector('.nr-pick');
    pick.style.display = v.phase === 'pick' && v.chooser === me ? '' : 'none';
    const work = root.querySelector('.nr-work');
    const working = (v.phase === 'play' || v.phase === 'reveal') && v.tiles;
    work.style.display = working ? '' : 'none';
    root.querySelector('.rematch').style.display = v.phase === 'over' ? '' : 'none';
    if (!working) return;
    const can = v.phase === 'play' && !v.done[me];
    let tiles = '';
    v.tiles.forEach(function (n, i) {
      tiles += '<button data-tile="' + i + '" class="' + (i === selA ? 'sel' : '') + (n === v.best ? ' near' : '') + '"' + (can ? '' : ' disabled') + '>' + n + '</button>';
    });
    if (tiles !== tilesHtml) root.querySelector('.nr-ptiles').innerHTML = tilesHtml = tiles; // (only when changed, so a tap isn't lost)
    root.querySelectorAll('.nr-ops button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-op') === op);
      b.disabled = !can;
    });
    root.querySelector('.nr-psteps').textContent = v.steps.map(stepText).join(' · ');
    const off = Math.abs(v.best - v.target);
    root.querySelector('.nr-best').innerHTML = 'Closest: <b>' + v.best + '</b> ' + (off ? '(' + off + ' away)' : '🎯 spot on!');
    root.querySelectorAll('.nr-tools button').forEach(function (b) { b.disabled = !can; });
  }

  Ark.register('player', 'numbers-round', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'nr-phone';
      let pick = '';
      for (let n = 0; n <= 4; n++) pick += '<button data-big="' + n + '">' + n + '</button>';
      root.innerHTML = '<div class="nr-ptop"></div><div class="nr-target"></div><p class="nr-msg"></p>' +
        '<div class="nr-pick">' + pick + '</div>' +
        '<div class="nr-work"><p class="nr-best"></p><div class="nr-ptiles"></div>' +
        '<div class="nr-ops" style="margin-top:8px"><button data-op="+">+</button><button data-op="-">−</button><button data-op="*">×</button><button data-op="/">÷</button></div>' +
        '<p class="nr-psteps"></p>' +
        '<div class="nr-tools"><button class="ghost" data-do="undo">↶ Undo</button><button class="ghost" data-do="reset">⟲ Reset</button><button class="primary" data-do="done">✓ Done</button></div></div>' +
        '<button class="primary rematch" style="display:none">Rematch</button>';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (!view) return;
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        const big = e.target.closest('[data-big]');
        if (big) return api.send({ type: 'big', n: Number(big.getAttribute('data-big')) });
        const t = e.target.closest('[data-tile]');
        if (t) {
          const i = Number(t.getAttribute('data-tile'));
          if (selA < 0 || i === selA) { selA = i === selA ? -1 : i; op = null; }
          else if (!op) selA = i;
          else {
            api.send({ type: 'op', a: selA, b: i, op: op });
            selA = -1;
            op = null;
          }
          api.vibrate(5);
          return render();
        }
        const o = e.target.closest('[data-op]');
        if (o && selA >= 0) { op = o.getAttribute('data-op'); return render(); }
        const d = e.target.closest('[data-do]');
        if (d) {
          selA = -1;
          op = null;
          api.send({ type: d.getAttribute('data-do') });
        }
      });
      tick = setInterval(render, 500);
    },
    update: function (v) {
      const prev = view;
      view = v;
      gotAt = Date.now();
      if (!prev || prev.round !== v.round || prev.phase !== v.phase) { selA = -1; op = null; }
      if (prev && prev.tiles && v.tiles && prev.tiles.length !== v.tiles.length) { selA = -1; op = null; } // (my board changed)
      render();
    },
    unmount: function () { clearInterval(tick); root = view = null; selA = -1; op = null; tilesHtml = ''; },
  });
})();
