(function () {
  Ark.loadCss('/games/slots/style.css');
  const ready = Ark.loadScript('/games/slots/reels.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let held = [false, false, false]; // the holds you've picked, cleared each pull
  let heldN = -1;
  let reelsKey = '';
  const SPIN = [800, 1050, 1300];

  const myGo = (v) => v.phase !== 'over' && v.turn === v.you && ['pull', 'hold', 'bonus'].includes(v.phase);

  function onClick(e) {
    if (!view) return;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    const b = e.target.closest('button');
    if (!b || b.disabled || !myGo(view)) return;
    const v = view;
    api.vibrate(16);
    if (b.dataset.act === 'pull') return api.send({ type: 'pull' });
    if (b.dataset.act === 'collect') return api.send({ type: 'collect' });
    if (b.dataset.act === 'respin') return api.send({ type: 'respin', held: held.slice() });
    if (b.dataset.hold && v.phase === 'hold') { const r = Number(b.dataset.hold); held[r] = !held[r]; return render(); }
    if (b.dataset.box && v.phase === 'bonus') return api.send({ type: 'box', i: Number(b.dataset.box) });
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    const mine = v.turn === me;
    if (v.phase === 'paid') return v.win ? (mine ? '<span class="won big">+' + v.win + '!</span>' : 'They won ' + v.win) : mine ? 'No win this time' : 'They won nothing';
    if (!mine) return 'Their pull…';
    if (v.phase === 'pull') return 'Your pull!';
    if (v.phase === 'spinning') return '…';
    if (v.phase === 'bonus') return '🎁 Bonus! Pick a box';
    if (v.bonus) return '🎁🎁🎁 Collect for the bonus round!';
    return v.pays ? 'Showing <b>' + v.pays + '</b>. Collect, or hold and spin?' : 'Hold the reels you like and spin the rest';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const W = ArkSlots;
    const me = v.you;
    if (v.n !== heldN) { heldN = v.n; held = [false, false, false]; }
    const mine = v.turn === me;
    const spinning = v.phase === 'spinning';
    const holds = v.phase === 'hold' && mine ? held : v.held;
    const key = v.n + v.phase + (spinning ? '' : holds.join());
    const was = root.querySelector('.sl-reels');
    const same = key === reelsKey && was;
    reelsKey = key;
    const reels = '<div class="sl-reels">' + [0, 1, 2].map(function (r) {
      return W.reel(r, v.stops[r], spinning && !v.held[r] ? SPIN[r] : 0, (spinning || v.phase === 'hold') && holds[r] ? 'held' : '');
    }).join('') + '</div>';
    let html = '<div class="sl-ptop"><span>You <b>' + v.chips[me] + '</b> · ' + v.left[me] + ' left</span><span>Them <b>' + v.chips[1 - me] + '</b> · ' + v.left[1 - me] + ' left</span></div>';
    html += '<p class="sl-msg">' + message(v) + '</p>';
    html += '<div class="sl-machine' + (v.phase === 'paid' && v.win >= 30 ? ' sl-win' : '') + '">' + reels + '</div>';
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    else if (v.phase === 'bonus') {
      html += '<div class="sl-boxes">' + v.boxes.map(function (b, i) { return '<button type="button" class="sl-box" data-box="' + i + '"' + (mine ? '' : ' disabled') + '>🎁</button>'; }).join('') + '</div>';
    } else if (v.boxes && v.phase === 'paid') {
      html += '<div class="sl-boxes">' + v.boxes.map(function (b, i) { return '<span class="sl-box open' + (i === v.picked ? ' mine' : '') + '">' + b + '</span>'; }).join('') + '</div>';
    } else if (v.phase === 'hold' && mine) {
      html += '<div class="sl-holds">' + [0, 1, 2].map(function (r) { return '<button type="button" data-hold="' + r + '" class="' + (held[r] ? 'on' : '') + '">' + (held[r] ? 'HELD' : 'Hold') + '</button>'; }).join('') + '</div>';
      html += '<div class="sl-acts"><button type="button" data-act="respin"' + (held.every(Boolean) ? ' disabled' : '') + '>🔄 Spin ' + (held.some(Boolean) ? 'the rest' : 'all three') + '</button>' +
        '<button type="button" class="primary" data-act="collect">' + (v.bonus ? '🎁 Bonus' : v.pays ? 'Collect ' + v.pays : 'Take nothing') + '</button></div>';
    } else {
      html += '<button type="button" class="sl-pull" data-act="pull"' + (mine && v.phase === 'pull' ? '' : ' disabled') + '>PULL</button>';
    }
    // Keep the spinning reels' element, so their animation isn't restarted.
    root.innerHTML = html;
    if (same) root.querySelector('.sl-reels').replaceWith(was);
  }

  Ark.register('player', 'slots', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'sl-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      reelsKey = '';
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(20);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; },
  });
})();
