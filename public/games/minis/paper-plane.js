// Paper Plane (server/games/minis/paper-plane.js): two lanes on the TV, side on, 0 to 70 metres and
// up to 12 high, the wind drawn at its three heights. Phones swipe to throw (the swipe's angle and
// speed), then hold NOSE UP / NOSE DOWN (or tilt the phone, once switched on). Controllers: the stick
// sets the angle, hold A for the power, then the stick flies it.
(function () {
  const W = 70; // metres across the lane
  const H = 12; // metres up
  const FULL_SPEED = 3.6; // screen heights a second = full power
  const METER_MS = 1300;
  const pads = [null, null];
  const sx = function (x) { return (x / W) * 100; };
  const sy = function (y) { return 30 - (Math.min(H, y) / H) * 28; };

  function windText(w) {
    if (!w) return 'calm';
    return (w > 0 ? '→'.repeat(Math.min(3, w)) : '←'.repeat(Math.min(3, -w))) + ' ' + (w > 0 ? '+' : '') + w;
  }

  function lane(slot, mctx) {
    let ticks = '';
    for (let m = 10; m < W; m += 10) ticks += '<line x1="' + sx(m) + '" y1="30" x2="' + sx(m) + '" y2="31.2" class="tick"/><text x="' + sx(m) + '" y="32.6" class="num">' + m + 'm</text>';
    return '<div class="mi-pp-lane p' + (slot + 1) + '"><div class="who">' + ArkMini.nameOf({ players: mctx.players }, slot) + ' <b class="far"></b></div>' +
      '<svg viewBox="0 0 100 33" preserveAspectRatio="none">' +
      '<rect class="band b2" x="0" y="2" width="100" height="0"/><rect class="band b1" x="0" y="0" width="100" height="0"/><rect class="band b0" x="0" y="0" width="100" height="0"/>' +
      '<rect class="ground" x="0" y="30" width="100" height="3"/>' + ticks +
      '<polyline class="trail" points=""/><line class="land" x1="0" y1="27" x2="0" y2="30"/></svg>' +
      '<div class="winds"><span></span><span></span><span></span></div>' +
      '<div class="plane"><svg viewBox="0 0 40 20"><path d="M0 3 L40 10 L9 10 Z" fill="#fff" stroke="#334155" stroke-width="1"/><path d="M9 10 L40 10 L3 18 Z" fill="#cbd5e1" stroke="#334155" stroke-width="1"/></svg></div>' + '<div class="said"></div></div>';
  }

  function drawLane(box, s, slot) {
    const p = s.planes[slot];
    const svg = box.querySelector('svg');
    const edges = [0, s.bands[0], s.bands[1], H];
    [0, 1, 2].forEach(function (b) {
      const r = svg.querySelector('.b' + b);
      r.setAttribute('y', sy(edges[b + 1]));
      r.setAttribute('height', sy(edges[b]) - sy(edges[b + 1]));
      r.setAttribute('class', 'band b' + b + (s.winds[b] > 0 ? ' tail' : s.winds[b] < 0 ? ' head' : ''));
      const w = box.querySelectorAll('.winds span')[b];
      w.textContent = windText(s.winds[b]);
      w.style.top = ((sy((edges[b] + edges[b + 1]) / 2) / 33) * 100) + '%';
    });
    svg.querySelector('.trail').setAttribute('points', p.trail.map(function (q) { return sx(q[0]) + ',' + sy(q[1]); }).join(' ') + (p.state !== 'aim' ? ' ' + sx(p.x) + ',' + sy(p.y) : ''));
    const land = svg.querySelector('.land');
    land.style.display = p.state === 'landed' ? '' : 'none';
    land.setAttribute('x1', sx(p.x));
    land.setAttribute('x2', sx(p.x));
    const pl = box.querySelector('.plane');
    pl.style.left = sx(p.x) + '%';
    pl.style.top = (sy(p.y) / 33) * 100 + '%';
    pl.style.transform = 'translate(-50%, -50%) rotate(' + (-(p.th * 180) / Math.PI) + 'deg)';
    pl.classList.toggle('stall', !!p.stall);
    box.querySelector('.far').textContent = p.state === 'aim' ? '' : p.x.toFixed(1) + ' m';
    box.querySelector('.said').textContent = p.state === 'aim' ? 'Ready to throw…' : p.stall ? 'STALL!' : '';
  }

  function winnerSlot(s) {
    if (!s.planes.every(function (p) { return p.state === 'landed'; })) return null;
    const a = Math.round(s.planes[0].x * 10);
    const b = Math.round(s.planes[1].x * 10);
    return a === b ? -1 : a > b ? 0 : 1;
  }

  let phone = null;
  let hostEl = null;

  /** A swipe: its angle up from flat, and its speed. */
  function swipeThrow(pts, h) {
    const end = pts[pts.length - 1];
    let i = pts.length - 1;
    while (i > 0 && end.t - pts[i - 1].t < 140) i--;
    const a = pts[i];
    const dx = end.x - pts[0].x;
    const dy = pts[0].y - end.y;
    if (Math.hypot(dx, dy) < 40 || dy < -10) return null;
    const angle = Math.max(0, Math.min(60, (Math.atan2(dy, Math.abs(dx)) * 180) / Math.PI));
    const speed = Math.hypot(end.x - a.x, end.y - a.y) / Math.max(16, end.t - a.t);
    return { type: 'throw', angle: Math.round(angle), power: Math.round(Math.max(0, Math.min(1, (speed * 1000) / (h * FULL_SPEED))) * 100) / 100 };
  }

  function setDir(dir) {
    if (!phone || phone.dir === dir) return;
    phone.dir = dir;
    phone.mctx.send({ type: 'pitch', dir: dir });
  }

  ArkMini.register('paper-plane', {
    host: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-pp">' + lane(0, mctx) + lane(1, mctx) + '</div>';
        hostEl = el.querySelector('.mi-pp');
      },
      update: function (s) {
        const el = hostEl;
        if (!el) return;
        const win = winnerSlot(s);
        el.querySelectorAll('.mi-pp-lane').forEach(function (box, slot) {
          drawLane(box, s, slot);
          box.classList.toggle('won', win === slot);
          box.classList.toggle('charging', !!(pads[slot] && pads[slot].charging));
        });
      },
      unmount: function () { hostEl = null; pads[0] = pads[1] = null; },
    },
    phone: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-phone-stage mi-pp-phone"><div class="msg"></div>' +
          '<div class="mi-pp-throw"><span class="plane"><svg viewBox="0 0 40 20"><path d="M0 3 L40 10 L9 10 Z" fill="#fff" stroke="#334155" stroke-width="1"/><path d="M9 10 L40 10 L3 18 Z" fill="#cbd5e1" stroke="#334155" stroke-width="1"/></svg></span><span class="hint">↗️ Swipe up and away to throw<br><small>steeper = higher, faster = further</small></span></div>' +
          '<div class="mi-pp-fly"><button class="up">⬆️ NOSE UP</button><button class="down">⬇️ NOSE DOWN</button><button class="tilt">📱 Tilt to fly: off</button></div></div>';
        const p = { el: el, mctx: mctx, slot: mctx.slot, pts: null, dir: 0, tilt: false, base: null, stop: null };
        phone = p;
        const pad = el.querySelector('.mi-pp-throw');
        const at = function (e) { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp }; };
        pad.addEventListener('pointerdown', function (e) { pad.setPointerCapture(e.pointerId); p.pts = [at(e)]; });
        pad.addEventListener('pointermove', function (e) { if (p.pts) { p.pts.push(at(e)); if (p.pts.length > 80) p.pts.shift(); } });
        const up = function () {
          if (!p.pts) return;
          const pts = p.pts;
          p.pts = null;
          const m = pts.length > 2 && swipeThrow(pts, pad.clientHeight);
          if (m) { mctx.send(m); mctx.vibrate(25); }
        };
        pad.addEventListener('pointerup', up);
        pad.addEventListener('pointercancel', up);
        [['up', 1], ['down', -1]].forEach(function (b) {
          const btn = el.querySelector('.' + b[0]);
          btn.addEventListener('pointerdown', function (e) { btn.setPointerCapture(e.pointerId); btn.classList.add('held'); setDir(b[1]); });
          const off = function () { btn.classList.remove('held'); setDir(0); };
          btn.addEventListener('pointerup', off);
          btn.addEventListener('pointercancel', off);
        });
        el.querySelector('.tilt').addEventListener('click', function () {
          p.tilt = !p.tilt;
          p.base = null;
          this.textContent = '📱 Tilt to fly: ' + (p.tilt ? 'on' : 'off');
          if (p.tilt && !p.stop) {
            if (window.ArkMotion) ArkMotion.ask();
            Ark.loadScript('/shared/motion.js').then(function () {
              if (phone !== p || p.stop) return;
              ArkMotion.ask();
              p.stop = ArkMotion.on(function (r) {
                if (!p.tilt || !p.flying) return;
                // Tip the top of the phone away to dive, towards you to climb (from how you held it).
                if (p.base === null) p.base = r.tilt.top;
                const d = r.tilt.top - p.base;
                setDir(d > 0.15 ? -1 : d < -0.15 ? 1 : 0);
              });
            });
          }
        });
      },
      update: function (s) {
        if (!phone) return;
        const me = s.planes[phone.slot];
        const them = s.planes[1 - phone.slot];
        phone.flying = me.state === 'flying';
        if (!phone.flying) phone.base = null;
        phone.el.querySelector('.mi-pp-throw').style.display = me.state === 'aim' ? '' : 'none';
        phone.el.querySelector('.mi-pp-fly').style.display = me.state === 'aim' ? 'none' : '';
        phone.el.querySelectorAll('.mi-pp-fly button').forEach(function (b) { b.disabled = me.state !== 'flying'; });
        const wind = 'Wind: low ' + windText(s.winds[0]) + ' · mid ' + windText(s.winds[1]) + ' · high ' + windText(s.winds[2]);
        phone.el.querySelector('.msg').innerHTML = (me.state === 'aim' ? 'Throw it!' : me.stall ? '⚠️ STALL! Nose down!' : me.x.toFixed(1) + ' m' + (me.state === 'landed' ? ' · landed' : '')) +
          '<br><small class="muted">' + wind + (them.state !== 'aim' ? ' · them ' + them.x.toFixed(1) + ' m' : '') + '</small>';
      },
      unmount: function () { if (phone && phone.stop) phone.stop(); phone = null; },
    },
    // Controllers: before the throw the stick tilts the angle (up for steeper) and holding A swings
    // the power; let go to throw. In the air the stick flies it.
    padPoll: function (pad, s, slot) {
      if (!pads[slot]) pads[slot] = { angle: 20, charging: false, t0: 0, armed: false, dir: 0 };
      const p = pads[slot];
      const me = s.planes[slot];
      const held = pad.held.indexOf('A') !== -1 || pad.held.indexOf('RT') !== -1;
      if (!held) p.armed = true;
      if (me.state === 'flying') {
        p.charging = false;
        const dir = pad.stick.y < -0.4 ? 1 : pad.stick.y > 0.4 ? -1 : 0;
        if (dir === p.dir) return null;
        p.dir = dir;
        return { type: 'pitch', dir: dir };
      }
      p.dir = 0;
      if (me.state !== 'aim' || !p.armed) return null;
      p.angle = Math.round(20 - pad.stick.y * 20); // (up on the stick is negative)
      if (held) {
        if (!p.charging) { p.charging = true; p.t0 = performance.now(); }
        return null;
      }
      if (!p.charging) return null;
      p.charging = false;
      const u = ((performance.now() - p.t0) / METER_MS) % 2;
      return { type: 'throw', angle: p.angle, power: Math.round((u <= 1 ? u : 2 - u) * 100) / 100 };
    },
    sounds: function (prev, s) {
      const out = [];
      s.planes.forEach(function (p, i) {
        const q = prev.planes[i];
        if (p.state === 'flying' && q.state === 'aim') out.push('whoosh');
        if (p.stall && !q.stall) out.push('wrong');
        if (p.state === 'landed' && q.state === 'flying') out.push('drop');
      });
      if (winnerSlot(s) !== null && winnerSlot(prev) === null) out.push('fanfare');
      return out;
    },
  });
})();
