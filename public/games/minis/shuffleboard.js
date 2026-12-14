// Shuffleboard (server/games/minis/shuffleboard.js): the far end of the table on the TV, seen from
// above (lengthways across the screen, drawn twice as wide as it is so the pucks read from the
// couch), with the 7, 8 and 10 zones. Phones swipe up to slide (the angle aims, the speed is the
// power); controllers aim with the stick and hold A for the power meter.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const FROM = 3; // the TV shows the table from here to the end
  const WIDE = 2; // across the table, drawn this much wider
  const MAX_ANGLE = 0.35;
  const FULL_SPEED = 5;
  const METER_MS = 1400;
  const pads = [null, null];

  function svgEl(tag, attrs) {
    const el = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }

  function build(svg, s) {
    const L = s.table.length;
    const H = s.table.half * WIDE;
    svg.setAttribute('viewBox', (FROM - 0.2) + ' ' + (-H - 0.25) + ' ' + (L - FROM + 0.6) + ' ' + (2 * H + 0.5));
    svg.appendChild(svgEl('rect', { class: 'gutter', x: FROM - 0.2, y: -H - 0.25, width: L - FROM + 0.6, height: 2 * H + 0.5, rx: 0.15 }));
    svg.appendChild(svgEl('rect', { class: 'wood', x: FROM - 0.2, y: -H, width: L - FROM + 0.2, height: 2 * H }));
    s.zones.forEach(function (z) {
      svg.appendChild(svgEl('rect', { class: 'zone z' + z.points, x: z.from, y: -H, width: z.to - z.from, height: 2 * H }));
      const t = svgEl('text', { class: 'zone-n', x: (z.from + z.to) / 2, y: 0.12 });
      t.textContent = z.points;
      svg.appendChild(t);
    });
    svg.appendChild(svgEl('line', { class: 'end', x1: L, y1: -H, x2: L, y2: H }));
    const g = svgEl('g');
    svg.appendChild(g);
    return g;
  }

  function drawPucks(g, s) {
    ArkMini.keyed(g, s.pucks, function (p) { return p.id; }, function (p) {
      return svgEl('circle', { class: 'puck p' + (p.slot + 1), r: s.puckR * 1.5 });
    }, function (el, p) {
      el.setAttribute('cx', Math.max(FROM - 0.1, p.z));
      el.setAttribute('cy', p.x * WIDE);
      el.classList.toggle('far', p.z < FROM);
    });
  }

  function left(s, slot) {
    let out = '';
    for (let i = 0; i < s.pucksEach - s.slid[slot]; i++) out += '●';
    return out || '–';
  }

  /** A swipe up the screen: its angle and speed (as Curling's). */
  function swipeSlide(pts, h) {
    const end = pts[pts.length - 1];
    let i = pts.length - 1;
    while (i > 0 && end.t - pts[i - 1].t < 140) i--;
    const a = pts[i];
    const start = pts[0];
    const cx = end.x - start.x;
    const cy = end.y - start.y;
    if (-cy < h * 0.15 || Math.hypot(cx, cy) < 40) return null;
    const speed = Math.hypot(end.x - a.x, end.y - a.y) / Math.max(16, end.t - a.t);
    const r2 = function (n) { return Math.round(n * 100) / 100; };
    return {
      type: 'slide',
      aim: r2(Math.max(-1, Math.min(1, Math.atan2(cx, -cy) / MAX_ANGLE))),
      power: r2(Math.max(0, Math.min(1, (speed * 1000) / (h * FULL_SPEED)))),
    };
  }

  let host = null;
  let phone = null;

  ArkMini.register('shuffleboard', {
    host: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-sb"><div class="top"><span class="who p1"></span><span class="note"></span><span class="who p2"></span></div><svg class="mi-sb-table"></svg><div class="mi-sb-meter hidden"><i></i></div></div>';
        host = { el: el, mctx: mctx, g: null };
        const h = host;
        (function frame() {
          if (host !== h) return;
          h.raf = requestAnimationFrame(frame);
          const pad = h.s && h.s.phase === 'aim' ? pads[h.s.turn] : null;
          const bar = h.el.querySelector('.mi-sb-meter');
          bar.classList.toggle('hidden', !(pad && pad.charging));
          if (pad && pad.charging) {
            const u = ((performance.now() - pad.t0) / METER_MS) % 2;
            bar.firstChild.style.width = Math.round((u <= 1 ? u : 2 - u) * 100) + '%';
          }
        })();
      },
      update: function (s) {
        if (!host) return;
        host.s = s;
        if (!host.g) host.g = build(host.el.querySelector('svg'), s);
        drawPucks(host.g, s);
        const P = host.mctx.players;
        host.el.querySelectorAll('.top .who').forEach(function (e, i) {
          e.innerHTML = ArkMini.nameOf({ players: P }, i) + ' <b>' + s.scores[i] + '</b> <small>' + left(s, i) + '</small>';
        });
        host.el.querySelector('.note').innerHTML = s.phase === 'aim' ? ArkMini.nameOf({ players: P }, s.turn) + ' to slide' : s.phase === 'sliding' ? 'Sliding…' : '';
      },
      unmount: function () { if (host) cancelAnimationFrame(host.raf); host = null; pads[0] = pads[1] = null; },
    },
    phone: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-phone-stage mi-sb-phone"><div class="msg"></div><div class="mi-sb-pad"><span class="puck"></span><span class="hint">⬆️ Swipe up to slide</span></div></div>';
        const p = { el: el, mctx: mctx, slot: mctx.slot, s: null, pts: null };
        phone = p;
        const pad = el.querySelector('.mi-sb-pad');
        const at = function (e) { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp }; };
        pad.addEventListener('pointerdown', function (e) {
          if (!p.s || p.s.phase !== 'aim' || p.s.turn !== p.slot) return;
          pad.setPointerCapture(e.pointerId);
          p.pts = [at(e)];
        });
        pad.addEventListener('pointermove', function (e) {
          if (!p.pts) return;
          p.pts.push(at(e));
          if (p.pts.length > 80) p.pts.shift();
        });
        const up = function () {
          if (!p.pts) return;
          const pts = p.pts;
          p.pts = null;
          const m = pts.length > 2 && swipeSlide(pts, pad.clientHeight);
          if (!m) return;
          mctx.send(m);
          mctx.vibrate(25);
        };
        pad.addEventListener('pointerup', up);
        pad.addEventListener('pointercancel', up);
      },
      update: function (s) {
        if (!phone) return;
        const p = phone;
        p.s = s;
        const mine = s.turn === p.slot && s.phase === 'aim';
        p.el.querySelector('.msg').innerHTML = (mine ? 'Your slide! Aim for the 10' : s.phase === 'aim' ? 'Their slide…' : 'Sliding…') +
          '<br><small class="muted">You ' + s.scores[p.slot] + ' · them ' + s.scores[1 - p.slot] + ' · ' + left(s, p.slot) + ' to go</small>';
        p.el.querySelector('.mi-sb-pad').classList.toggle('waiting', !mine);
      },
      unmount: function () { phone = null; },
    },
    // Controllers: the stick aims, hold A for power (the meter swings), let go to slide.
    padPoll: function (pad, s, slot) {
      if (!pads[slot]) pads[slot] = { aim: 0, charging: false, t0: 0, n: 0, armed: false };
      const p = pads[slot];
      const held = pad.held.indexOf('A') !== -1 || pad.held.indexOf('RT') !== -1;
      if (!held) p.armed = true; // (A still down from Ready: let go first)
      if (!p.armed || s.phase !== 'aim' || s.turn !== slot) {
        p.charging = false;
        return null;
      }
      if (held) {
        if (!p.charging) { p.charging = true; p.t0 = performance.now(); }
        return null;
      }
      if (p.charging) {
        p.charging = false;
        const u = ((performance.now() - p.t0) / METER_MS) % 2;
        p.n++;
        return { type: 'slide', aim: Math.round(p.aim * 100) / 100, power: Math.round((u <= 1 ? u : 2 - u) * 100) / 100, n: p.n };
      }
      const sx = Math.abs(pad.stick.x) > 0.2 ? pad.stick.x : 0;
      p.aim = Math.max(-1, Math.min(1, p.aim + sx * 0.02));
      return null;
    },
    sounds: function (prev, s) {
      if (s.pucks.length < prev.pucks.length) return ['splash'];
      if (s.phase === 'sliding' && prev.phase !== 'sliding') return ['whoosh'];
      if (s.scores[0] + s.scores[1] !== prev.scores[0] + prev.scores[1]) return ['point'];
      return [];
    },
  });
})();
