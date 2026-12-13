// Road Crossing Race on the TV (server/games/road-crossing.js): the field big in the middle, each
// frog's crossings above it, and a banner for the countdown and the finish.
(function () {
  Ark.loadCss('/games/road-crossing/style.css');
  const ready = Ark.loadScript('/games/road-crossing/draw.js');
  const esc = Ark.escapeHtml;
  const DIRS = { UP: 'up', DOWN: 'down', LEFT: 'left', RIGHT: 'right' };

  let root = null;
  let field = null;
  let raf = null;
  let view = null;
  let topKey = '';
  let bannerKey = '';

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  function top(v) {
    const side = function (slot) {
      let pips = '';
      for (let i = 0; i < v.target; i++) pips += '<span class="rc-pip' + (i < v.crossings[slot] ? ' on' : '') + '"></span>';
      return '<div class="rc-side p' + (slot + 1) + '"><div class="rc-name">' + nameOf(v, slot) + '</div>' +
        '<div class="rc-count">' + v.crossings[slot] + '</div><div class="rc-pips">' + pips + '</div></div>';
    };
    const secs = Math.ceil(v.leftMs / 1000);
    const clock = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
    return side(0) + '<div class="rc-mid"><div class="rc-label">First to ' + v.target + '</div><div class="rc-clock">' + clock + '</div></div>' + side(1);
  }

  function banner(v) {
    if (v.phase === 'countdown') return '<div class="big">' + v.countdown + '</div><div class="sub">Hop across the road and the river · first to ' + v.target + (v.target === 1 ? ' crossing' : ' crossings') + '</div>';
    if (v.phase === 'over') {
      const result = v.winner === null ? '<span class="ark-result draw">A draw!</span>' : '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins!</span>';
      return '<div class="mid">' + result + '</div><div class="sub">' + v.crossings[0] + ' – ' + v.crossings[1] + ' crossings · Rematch or head back from your phones or controllers.</div>';
    }
    return '';
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    if (field) field.draw();
  }

  Ark.register('host', 'road-crossing', {
    // Sound: a hop ticks, a car crashes, the river splashes, a crossing is a point.
    sounds: function (prev, v) {
      const out = [];
      if (v.phase === 'countdown' && (prev.phase !== 'countdown' || prev.countdown !== v.countdown)) out.push('tick');
      if (v.phase === 'play' && prev.phase === 'countdown') out.push('go');
      v.frogs.forEach(function (f, i) {
        const p = prev.frogs[i];
        if (f.death && (!p.death || f.death.n !== p.death.n)) out.push(f.death.how === 'water' ? 'splash' : 'crash');
        else if (v.crossings[i] > prev.crossings[i]) out.push('point');
        else if (f.state === 'ok' && p.state === 'ok' && f.row !== p.row) out.push('tick');
      });
      if (v.phase === 'over' && prev.phase !== 'over') out.push('fanfare');
      return out;
    },
    padHint: 'D-pad / stick / arrows hop · A: rematch at the end',
    pad: function (btn, v) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      return DIRS[btn] ? { type: 'hop', dir: DIRS[btn] } : null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'rc-host';
      root.innerHTML = '<div class="rc-top"></div><div class="rc-arena"><canvas></canvas><div class="rc-banner"></div></div>';
      el.appendChild(root);
      const mounted = root;
      ready.then(function () {
        if (root !== mounted) return;
        field = window.ArkCrossing.create(root.querySelector('canvas'), { fitHeight: true });
        if (view) field.set(view);
      });
      raf = requestAnimationFrame(frame);
    },
    update: function (v) {
      view = v;
      if (field) field.set(v);
      const tk = top(v);
      if (tk !== topKey) {
        topKey = tk;
        root.querySelector('.rc-top').innerHTML = tk;
      }
      const bk = banner(v);
      if (bk !== bannerKey) {
        bannerKey = bk;
        const b = root.querySelector('.rc-banner');
        if (bk) b.innerHTML = bk; // (keeps its last words while it fades out)
        b.classList.toggle('show', !!bk);
      }
    },
    unmount: function () {
      cancelAnimationFrame(raf);
      root = field = view = null;
      topKey = bannerKey = '';
    },
  });
})();
