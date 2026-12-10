(function () {
  Ark.loadCss('/games/slots/style.css');
  const ready = Ark.loadScript('/games/slots/reels.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;
  let reelsKey = '';
  // Holds picked with a gamepad on the TV (the phones keep their own), cleared each pull.
  let padHeld = [false, false, false];
  let padN = -1;
  const SPIN = [800, 1050, 1300]; // each reel stops a beat after the one before

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function side(v, s) {
    const on = v.phase !== 'over' && v.turn === s;
    return '<div class="sl-side' + (on ? ' on' : '') + '"><span>' + nameOf(v, s) + '</span><span class="chips">' + v.chips[s] + '</span>' +
      '<span class="left">' + v.left[s] + (v.left[s] === 1 ? ' pull' : ' pulls') + ' left</span></div>';
  }

  function say(v) {
    const who = nameOf(v, v.turn);
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>';
    if (v.phase === 'pull') return who + ', pull!';
    if (v.phase === 'spinning') return '…';
    if (v.phase === 'hold') {
      if (v.bonus) return '🎁🎁🎁 Collect for the bonus round!';
      return (v.pays ? 'Showing <b>' + v.pays + '</b>. Collect, or hold and spin the rest?' : 'Nothing yet. Hold some reels and spin the rest!');
    }
    if (v.phase === 'bonus') return who + ', pick a box!';
    if (v.phase === 'paid') return v.win ? '<span class="big">+' + v.win + '!</span>' + (v.win >= 50 ? ' 🎉' : '') : 'No win';
    return '';
  }

  function reels(v) {
    const W = ArkSlots;
    const spinning = v.phase === 'spinning';
    const holds = v.phase === 'hold' ? padHeld : v.held;
    return '<div class="sl-reels">' + [0, 1, 2].map(function (r) {
      const held = (spinning || v.phase === 'hold') && holds[r];
      return W.reel(r, v.stops[r], spinning && !v.held[r] ? SPIN[r] : 0, held ? 'held' : '');
    }).join('') + '</div>';
  }

  function boxes(v) {
    if (!v.boxes) return '';
    return '<div class="sl-boxes">' + v.boxes.map(function (b, i) {
      return b === null ? '<span class="sl-box">🎁</span>' : '<span class="sl-box open' + (i === v.picked ? ' mine' : '') + '">' + b + '</span>';
    }).join('') + '</div>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    if (v.n !== padN) { padN = v.n; padHeld = [false, false, false]; }
    // Rebuild the reels only when they change, so a spin isn't restarted by an unrelated update.
    const key = v.n + v.phase + (v.phase === 'spinning' ? '' : padHeld.join() + v.held.join());
    if (key !== reelsKey || !root.querySelector('.sl-mid')) {
      reelsKey = key;
      root.innerHTML = '<div class="sl-table">' + side(v, 0) + '<div class="sl-mid"><div class="sl-machine">' + reels(v) + '</div><div class="sl-extra"></div><div class="sl-say"></div></div>' + side(v, 1) + '</div>';
    } else {
      const sides = root.querySelectorAll('.sl-side');
      sides[0].outerHTML = side(v, 0);
      sides[1].outerHTML = side(v, 1);
    }
    const mid = root.querySelector('.sl-mid');
    mid.classList.toggle('sl-win', v.phase === 'paid' && v.win >= 30);
    root.querySelector('.sl-extra').innerHTML = v.boxes ? boxes(v) : '<div class="sl-paytv">' + ArkSlots.payTable() + '</div>';
    root.querySelector('.sl-say').innerHTML = say(v);
  }

  const REEL = { X: 0, LEFT: 0, Y: 1, UP: 1, B: 2, RIGHT: 2 };

  Ark.register('host', 'slots', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'spinning' && v.n !== prev.n) return ['whoosh'];
      if (v.phase === 'hold' && prev.phase === 'spinning') return [v.bonus ? 'reveal' : v.pays ? 'point' : 'drop'];
      if (v.phase === 'bonus' && prev.phase !== 'bonus') return ['reveal'];
      if (v.phase === 'paid' && prev.phase !== 'paid') return [v.win >= 30 ? 'correct' : v.win ? 'point' : 'drop'];
      return [];
    },
    padHint: 'A pull / collect · X Y B (or ◀ ▲ ▶) hold a reel, or pick a box · ▼ spin the rest · A: rematch at the end',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (slot !== v.turn) return null;
      if (v.phase === 'pull') return btn === 'A' || btn === 'DOWN' ? { type: 'pull' } : null;
      if (v.phase === 'bonus') return btn in REEL ? { type: 'box', i: REEL[btn] } : null;
      if (v.phase !== 'hold') return null;
      if (btn === 'A') return { type: 'collect' };
      if (btn === 'DOWN') return padHeld.every(Boolean) ? null : { type: 'respin', held: padHeld.slice() };
      if (btn in REEL) { padHeld[REEL[btn]] = !padHeld[REEL[btn]]; render(); }
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'sl-host';
      el.appendChild(root);
      reelsKey = '';
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) { view = v; render(); },
    unmount: function () { root = view = null; },
  });
})();
