(function () {
  Ark.loadCss('/games/numbers-round/style.css');
  const esc = Ark.escapeHtml;
  const SIGN = { '+': '+', '-': '−', '*': '×', '/': '÷' };

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';
  const stepText = (s) => s.a + ' ' + SIGN[s.op] + ' ' + s.b + ' = ' + s.r;

  function player(v, s) {
    let body = '';
    if (v.phase === 'pick') body = '<span class="state">' + (v.chooser === s ? 'Picking the numbers…' : '') + '</span>';
    else if (v.phase === 'play') body = '<span class="state">' + (v.done[s] ? '✓ Done' : '✏️ Working it out…') + (v.stepCount[s] ? ' · ' + v.stepCount[s] + (v.stepCount[s] === 1 ? ' sum' : ' sums') : '') + '</span>';
    else if (v.result) {
      const r = v.result;
      body = '<span class="val">' + r.values[s] + ' <small>' + (r.off[s] === 0 ? 'spot on!' : r.off[s] + ' away') + '</small></span>' +
        '<span class="nr-steps">' + (r.steps[s].length ? r.steps[s].map(stepText).join('<span>·</span>') : 'no sums') + '</span>' +
        '<span class="pts">' + (r.points[s] ? '+' + r.points[s] : '') + '</span>';
    }
    return '<div class="nr-player"><header>' + nameOf(v, s) + '<span>' + v.scores[s] + '</span></header>' + body + '</div>';
  }

  function render() {
    if (!root || !view) return;
    const v = view;
    const left = Math.max(0, v.timeLeftMs - (Date.now() - gotAt));
    let tiles = '';
    for (let i = 0; i < 6; i++) {
      const n = v.numbers ? v.numbers[i] : null;
      tiles += '<span class="nr-tile' + (n === null ? ' blank' : n >= 25 ? ' big' : '') + '">' + (n === null ? '?' : n) + '</span>';
    }
    let say = '';
    if (v.phase === 'pick') say = nameOf(v, v.chooser) + ' picks how many big numbers (25, 50, 75, 100)';
    else if (v.phase === 'play') say = 'Get as close as you can with + − × ÷';
    else if (v.phase === 'reveal' && v.result.way) say = '<span class="nr-way">One way: <b>' + esc(v.result.way) + '</b></span>';
    else if (v.phase === 'over') say = v.winner === null ? '<span class="ark-result draw">Level on points: a draw!</span>' : '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>';
    root.innerHTML = '<div class="nr-top"><span>Round <b>' + v.round + '</b> of ' + v.rounds + '</span></div>' +
      '<div class="nr-target' + (v.target ? '' : ' wait') + '">' + (v.target || '???') + '</div>' +
      '<div class="nr-tiles">' + tiles + '</div>' +
      '<div class="nr-clock">' + (left > 0 && v.phase !== 'reveal' ? '⏱ ' + Math.ceil(left / 1000) + ' s' : '') + '</div>' +
      '<div class="nr-players">' + player(v, 0) + player(v, 1) + '</div>' +
      '<div class="nr-say">' + say + '</div>';
  }

  Ark.register('host', 'numbers-round', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'reveal' && prev.phase !== 'reveal') return [v.result.off.indexOf(0) >= 0 ? 'correct' : 'reveal'];
      if (v.phase === 'play' && prev.phase !== 'play') return ['deal'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'nr-host';
      el.appendChild(root);
      tick = setInterval(render, 500);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
