// Train Routes on the phone (server/games/train-routes.js): the map (tap a route to claim it), the
// face-up cards and the deck to draw from, your hand, and your tickets, with the towns on them
// ringed on the map. Picking tickets shows them as cards to tick.
(function () {
  Ark.loadCss('/games/train-routes/style.css');
  const ready = Ark.loadScript('/games/train-routes/map.js');
  const esc = Ark.escapeHtml;
  const COLOURS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'black', 'white'];

  let root = null;
  let api = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  let loaded = false;
  let pick = null; // the route tapped
  let keep = null; // ticks on the tickets on offer
  let keepKey = '';

  const town = (v, k) => esc(v.cities[k].name);

  /** The colours this hand could pay for a route in. */
  function payOptions(hand, r) {
    const len = r[2];
    const wild = hand.wild || 0;
    const cols = r[3] === 'grey' ? COLOURS : [r[3]];
    const out = cols.filter(function (c) { return (hand[c] || 0) > 0 && (hand[c] || 0) + wild >= len; });
    if (r[3] === 'grey' && !out.length && wild >= len) out.push('wild');
    if (r[3] !== 'grey' && !out.length && wild >= len) out.push(r[3]);
    return out;
  }

  function claimBar(v) {
    if (pick === null) return '<div class="tr-hint muted">Tap a route on the map to claim it</div>';
    const r = v.routes[pick];
    const what = town(v, r[0]) + ' – ' + town(v, r[1]) + ' · ' + r[2] + ' ' + (r[3] === 'grey' ? 'of any one colour' : r[3]);
    if (v.owner[pick] !== null) return '<div class="tr-claim">' + what + '<div class="muted">Already taken</div></div>';
    if (v.trains[v.you] < r[2]) return '<div class="tr-claim">' + what + '<div class="muted">Not enough trains left</div></div>';
    const opts = payOptions(v.hand, r);
    if (!opts.length) return '<div class="tr-claim">' + what + '<div class="muted">You can\'t pay for it yet</div></div>';
    return '<div class="tr-claim">' + what + '<div class="tr-pay">' + opts.map(function (c) {
      return '<button class="primary" data-claim="' + c + '">Claim' + (r[3] === 'grey' ? ' with ' + window.ArkTrains.cardHtml(c, undefined, 'tiny') : '') + '</button>';
    }).join('') + '</div></div>';
  }

  function render() {
    const v = view;
    if (!v || !root || !loaded) return;
    const T = window.ArkTrains;
    const me = v.you;
    const mine = v.turn === me && v.phase === 'play';
    if (v.offer) {
      const k = v.offer.map(function (t) { return t.id; }).join(',');
      if (k !== keepKey) { keepKey = k; keep = v.offer.map(function () { return true; }); }
    }
    let head;
    if (v.phase === 'over') {
      const r = v.result;
      head = '<div class="tr-big ark-result ' + (v.winner === null ? 'draw' : v.winner === me ? 'won' : 'lost') + '">' +
        (v.winner === null ? 'A draw!' : v.winner === me ? 'You win! 🏆' : 'You lose') + '</div>' +
        '<div class="tr-tally">You <b>' + r.total[me] + '</b> · Them <b>' + r.total[1 - me] + '</b></div>';
    } else if (v.offer) {
      head = '<div class="tr-big">Keep at least ' + v.need + (v.need === 1 ? ' ticket' : ' tickets') + '</div>';
    } else if (v.phase === 'tickets') {
      head = '<div class="tr-big muted">Waiting for them to pick tickets…</div>';
    } else if (!mine) {
      head = '<div class="tr-big muted">Their turn…</div>';
    } else {
      head = '<div class="tr-big">' + (v.drawn ? 'Draw one more card' : 'Your turn: draw, claim or take tickets') + '</div>';
    }
    const secs = v.timed && v.phase !== 'over' ? ' · <span class="tr-secs">' + Math.ceil(Math.max(0, v.timeLeftMs - (Date.now() - gotAt)) / 1000) + 's</span>' : '';
    const stats = '<div class="tr-tally"><span>You <b>' + v.points[me] + '</b> · 🚂' + v.trains[me] + '</span><span class="muted">Them <b>' + v.points[1 - me] + '</b> · 🚂' + v.trains[1 - me] + '</span>' + secs + '</div>' +
      (v.lastTurns !== null && v.phase !== 'over' ? '<div class="tr-last">Last turns!</div>' : '');
    const tickets = (v.phase === 'over' ? v.result.tickets[me] : v.tickets) || [];
    const mark = [];
    tickets.forEach(function (t) { if (!t.done) mark.push(t.a, t.b); });
    let body = '';
    if (v.offer) {
      body = '<div class="tr-offer">' + v.offer.map(function (t, i) {
        return '<button class="tr-ticket' + (keep[i] ? ' on' : '') + '" data-keep="' + i + '">' + (keep[i] ? '☑' : '☐') + ' ' + town(v, t.a) + ' – ' + town(v, t.b) + ' <b>' + t.pts + '</b></button>';
      }).join('') + '<button class="primary" data-act="keep"' + (keep.filter(Boolean).length < v.need ? ' disabled' : '') + '>Keep these</button></div>';
      v.offer.forEach(function (t) { mark.push(t.a, t.b); });
    }
    const map = '<div class="tr-phone-map">' + T.map(v, { mark: mark, pick: pick }) + '</div>';
    let market = '';
    if (v.phase === 'play' || v.phase === 'keep') {
      market = '<div class="tr-market phone">' + v.market.map(function (c, i) {
        const off = !mine || (v.drawn && c === 'wild');
        return '<button class="tr-cardbtn" data-draw="' + i + '"' + (off ? ' disabled' : '') + '>' + T.cardHtml(c) + '</button>';
      }).join('') + '<button class="tr-cardbtn" data-draw="-1"' + (!mine || !v.deckLeft ? ' disabled' : '') + '><span class="tr-deck">🂠<small>' + v.deckLeft + '</small></span></button></div>';
    }
    const hand = v.hand ? '<div class="tr-hand">' + COLOURS.concat(['wild']).filter(function (c) { return v.hand[c]; }).map(function (c) { return T.cardHtml(c, v.hand[c]); }).join('') + (Object.values(v.hand).some(Boolean) ? '' : '<span class="muted">No cards yet</span>') + '</div>' : '';
    const tix = '<div class="tr-tickets">' + tickets.map(function (t) {
      return '<div class="tr-tix ' + (t.done ? 'done' : '') + '">' + (t.done ? '✓' : '🎫') + ' ' + town(v, t.a) + ' – ' + town(v, t.b) + ' <b>' + t.pts + '</b></div>';
    }).join('') + '</div>';
    const actions = mine && !v.drawn ? claimBar(v) + (v.ticketsLeft ? '<button data-act="tickets">🎫 Take 3 tickets (keep 1+)</button>' : '') : '';
    const box = root.querySelector('.tr-phone-map');
    const scroll = box ? box.scrollLeft : null; // (keep where they'd scrolled the map to)
    root.innerHTML = head + stats + body + map + actions + market + hand + tix + (v.phase === 'over' ? '<button class="primary rematch">Rematch</button>' : '');
    if (scroll !== null) root.querySelector('.tr-phone-map').scrollLeft = scroll;
  }

  Ark.register('player', 'train-routes', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'tr-phone';
      el.appendChild(root);
      root.addEventListener('click', function (e) {
        const v = view;
        if (!v) return;
        if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
        const k = e.target.closest('[data-keep]');
        if (k) { const i = Number(k.getAttribute('data-keep')); keep[i] = !keep[i]; return render(); }
        if (e.target.closest('[data-act="keep"]')) return api.send({ type: 'keep', keep: keep.slice() });
        if (e.target.closest('[data-act="tickets"]')) return api.send({ type: 'tickets' });
        const d = e.target.closest('[data-draw]');
        if (d && !d.disabled) { api.vibrate(6); return api.send({ type: 'draw', i: Number(d.getAttribute('data-draw')) }); }
        const c = e.target.closest('[data-claim]');
        if (c && pick !== null) {
          const r = v.routes[pick];
          api.send({ type: 'claim', route: pick, colour: r[3] === 'grey' ? c.getAttribute('data-claim') : undefined });
          pick = null;
          return api.vibrate(12);
        }
        const route = e.target.closest('.tr-route');
        if (route) { pick = Number(route.getAttribute('data-r')); render(); }
      });
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (!root || !view || !view.timed || view.phase === 'over') return;
        const s = Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000);
        root.querySelectorAll('.tr-secs').forEach(function (x) { x.textContent = s + 's'; });
      }, 250);
    },
    update: function (v) {
      if (view && v.turn !== view.turn) pick = null;
      view = v;
      gotAt = Date.now();
      render();
    },
    unmount: function () {
      clearInterval(tick);
      root = view = null;
      pick = null;
    },
  });
})();
