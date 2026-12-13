// Castles & Roads on the phone (server/games/castles-roads.js): your tile, a button to turn it, and
// the map with the places it fits lit up: tap one to lay it. Then tap where a follower goes (or not).
// A big map shows the part round the last tile, with arrows to look about.
(function () {
  Ark.loadCss('/games/castles-roads/style.css');
  const ready = Ark.loadScript('/games/castles-roads/tiles.js');

  const WIN = 7; // the most squares across the phone shows at once
  let root = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;
  let rot = 0;
  let rotKey = '';
  let centre = null; // the middle of the part of a big map on show

  function spotsFor(v, r) {
    return v.legal.filter(function (l) { return l[2] === r; }).map(function (l) { return [l[0], l[1]]; });
  }

  function bounds(v) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    v.board.forEach(function (t) { x0 = Math.min(x0, t.x - 1); y0 = Math.min(y0, t.y - 1); x1 = Math.max(x1, t.x + 1); y1 = Math.max(y1, t.y + 1); });
    return { x0: x0, y0: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  function windowOf(v) {
    const b = bounds(v);
    if (b.w <= WIN && b.h <= WIN) return null;
    const w = Math.min(WIN, b.w);
    const h = Math.min(WIN, b.h);
    const c = centre || v.last.split(',').map(Number);
    const x0 = Math.max(b.x0, Math.min(b.x0 + b.w - w, c[0] - Math.floor(w / 2)));
    const y0 = Math.max(b.y0, Math.min(b.y0 + b.h - h, c[1] - Math.floor(h / 2)));
    centre = [x0 + Math.floor(w / 2), y0 + Math.floor(h / 2)];
    return { x0: x0, y0: y0, w: w, h: h };
  }

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const A = window.ArkCastles;
    const me = v.you;
    const mine = v.turn === me && v.phase !== 'over';
    const key = v.phase + ':' + v.bagLeft;
    if (key !== rotKey) {
      rotKey = key;
      centre = null;
      rot = 0;
      if (mine && v.phase === 'place') for (let r = 0; r < 4; r++) if (spotsFor(v, r).length) { rot = r; break; }
    }
    let head;
    if (v.phase === 'over') {
      head = '<div class="cr-big ark-result ' + (v.winner === null ? 'draw' : v.winner === me ? 'won' : 'lost') + '">' +
        (v.winner === null ? 'A draw!' : v.winner === me ? 'You win! 🏆' : 'You lose') + '</div>';
    } else if (!mine) {
      head = '<div class="cr-big muted">Their turn…</div>';
    } else if (v.phase === 'place') {
      head = '<div class="cr-big">Lay your tile: tap a lit square</div>';
    } else {
      head = '<div class="cr-big">Put down a follower?</div>';
    }
    const secs = v.timed && v.phase !== 'over' ? ' · <span class="cr-secs">' + Math.ceil(Math.max(0, v.timeLeftMs - (Date.now() - gotAt)) / 1000) + 's</span>' : '';
    const stats = '<div class="cr-tally"><span>You <b>' + v.scores[me] + '</b> · 👤' + v.left[me] + '</span><span class="muted">Them <b>' + v.scores[1 - me] + '</b> · 👤' + v.left[1 - me] + '</span><span class="muted">' + v.bagLeft + ' left' + secs + '</span></div>';
    const opts = { win: windowOf(v) };
    let controls = '';
    if (mine && v.phase === 'place') {
      opts.spots = spotsFor(v, rot);
      controls = '<div class="cr-handrow"><svg class="cr-hand" viewBox="0 0 100 100">' + A.tile(v.tile, rot, v.types) + '</svg>' +
        '<button class="cr-turn" data-act="turn">⟳ Turn it</button>' +
        (opts.spots.length ? '' : '<span class="muted">Doesn\'t fit this way</span>') + '</div>';
    } else if (mine && v.phase === 'claim') {
      opts.claim = v.claimable;
      const t = v.board.find(function (b) { return b.x === v.placed.x && b.y === v.placed.y; });
      controls = '<div class="cr-claims">' + v.claimable.map(function (f) {
        return '<button data-f="' + f + '">👤 On ' + A.featLabel(t.type, f, v.types) + '</button>';
      }).join('') + '<button class="primary" data-f="-1">No follower</button></div>';
    } else if (v.tile) {
      controls = '<div class="cr-handrow"><svg class="cr-hand small" viewBox="0 0 100 100">' + A.tile(v.tile, 0, v.types) + '</svg><span class="muted">Their tile</span></div>';
    }
    const pan = opts.win ? '<div class="cr-pan"><button data-pan="-1,0">◀</button><button data-pan="0,-1">▲</button><button data-pan="0,1">▼</button><button data-pan="1,0">▶</button></div>' : '';
    root.innerHTML = head + stats + controls + '<div class="cr-phone-map">' + A.board(v, opts) + '</div>' + pan +
      (v.phase === 'over' ? '<button class="primary rematch">Rematch</button>' : '');
  }

  Ark.register('player', 'castles-roads', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'cr-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        if (!view) return;
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        if (e.target.closest('[data-act="turn"]')) {
          // Turn to the next way it fits somewhere.
          for (let i = 1; i <= 4; i++) if (spotsFor(view, (rot + i) % 4).length) { rot = (rot + i) % 4; break; }
          api.vibrate(5);
          return render();
        }
        const pan = e.target.closest('[data-pan]');
        if (pan && centre) {
          const d = pan.getAttribute('data-pan').split(',').map(Number);
          centre = [centre[0] + d[0] * 2, centre[1] + d[1] * 2];
          return render();
        }
        const spot = e.target.closest('.cr-spot');
        if (spot) {
          api.send({ type: 'place', x: Number(spot.getAttribute('data-x')), y: Number(spot.getAttribute('data-y')), rot: rot });
          return api.vibrate(10);
        }
        const f = e.target.closest('[data-f]');
        if (f) {
          api.send({ type: 'claim', f: Number(f.getAttribute('data-f')) });
          api.vibrate(10);
        }
      });
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (!root || !view || !view.timed || view.phase === 'over') return;
        const s = Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000);
        root.querySelectorAll('.cr-secs').forEach(function (c) { c.textContent = s + 's'; });
      }, 250);
    },
    update: function (v) {
      view = v;
      gotAt = Date.now();
      render();
    },
    unmount: function () {
      clearInterval(tick);
      root = view = null;
    },
  });
})();
