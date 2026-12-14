// Basket Shot (server/games/minis/basket-shot.js): a half court each on the TV, the five spots round
// the arc and the money ball from the top, the hoop sliding for that last one (hoopAt, from the
// minigame clock). Phones swipe up to shoot (the angle aims, the speed is the power); controllers
// aim with the stick and hold A for the power meter.
(function () {
  const MAX_ANGLE = 0.35;
  const FULL_SPEED = 4.2; // screen heights a second = full power
  const METER_MS = 1300;
  // Where the spots are on a court (share of its width, height), corner to corner, then the top.
  const AT = [[0.1, 0.78], [0.24, 0.6], [0.5, 0.52], [0.76, 0.6], [0.9, 0.78], [0.5, 0.52]];
  const SAY = { swish: 'SWISH! 🔥', in: 'In! 🏀', short: 'Short', long: 'Too long', left: 'Wide left', right: 'Wide right' };
  const pads = [null, null];

  function hoopAt(ms, hoop) { return hoop.amp * Math.sin((2 * Math.PI * Math.max(0, ms)) / hoop.period); }

  function court() {
    return '<div class="mi-bs-court"><span class="arc"></span><span class="board"><i class="hoop"></i></span>' +
      AT.slice(0, 5).map(function (a) { return '<span class="spot" style="left:' + a[0] * 100 + '%;top:' + a[1] * 100 + '%"></span>'; }).join('') +
      '<span class="ball"></span><span class="said"></span></div>';
  }

  /** The hoop's slide across the board: -1..1 of its travel (0 in the middle). */
  function hoopShift(s, p, t) {
    const sp = s.spots[Math.min(p.spot, s.spots.length - 1)];
    return sp.moving && s.moveAt !== null ? hoopAt(t - s.moveAt, s.hoop) / s.hoop.amp : 0;
  }

  function drawCourt(box, s, slot, t) {
    const p = s.players[slot];
    const hoop = box.querySelector('.hoop');
    hoop.style.setProperty('--x', hoopShift(s, p, t));
    const ball = box.querySelector('.ball');
    if (p.flying) {
      // Off towards where it was aimed (a full aim is about a board's width off).
      ball.classList.add('fly');
      ball.style.left = (50 + p.flying.aim * 22) + '%';
      ball.style.top = (p.flying.made ? 14 : p.flying.how === 'short' ? 24 : p.flying.how === 'long' ? 4 : 14) + '%';
    } else {
      ball.classList.remove('fly');
      const a = AT[Math.min(p.spot, AT.length - 1)];
      ball.style.left = a[0] * 100 + '%';
      ball.style.top = a[1] * 100 + '%';
    }
    ball.classList.toggle('gone', p.spot >= s.spots.length && !p.flying);
  }

  function said(p) {
    return p.last ? SAY[p.last.how] : '';
  }

  let host = null;
  let phone = null;

  function loop() {
    if (!host) return;
    host.raf = requestAnimationFrame(loop);
    if (!host.s) return;
    const t = host.mctx.t();
    host.el.querySelectorAll('.mi-bs-side').forEach(function (box, slot) {
      box.querySelector('.hoop').style.setProperty('--x', hoopShift(host.s, host.s.players[slot], t));
    });
  }

  /** A swipe up: its angle and speed (as Curling's). */
  function swipeShot(pts, h) {
    const end = pts[pts.length - 1];
    let i = pts.length - 1;
    while (i > 0 && end.t - pts[i - 1].t < 140) i--;
    const a = pts[i];
    const start = pts[0];
    const cx = end.x - start.x;
    const cy = end.y - start.y;
    if (-cy < h * 0.12 || Math.hypot(cx, cy) < 40) return null;
    const speed = Math.hypot(end.x - a.x, end.y - a.y) / Math.max(16, end.t - a.t);
    const r2 = function (n) { return Math.round(n * 100) / 100; };
    return { type: 'shoot', aim: r2(Math.max(-1, Math.min(1, Math.atan2(cx, -cy) / MAX_ANGLE))), power: r2(Math.max(0, Math.min(1, (speed * 1000) / (h * FULL_SPEED)))) };
  }

  ArkMini.register('basket-shot', {
    host: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-bs">' + [0, 1].map(function (slot) {
          return '<div class="mi-bs-side p' + (slot + 1) + '"><div class="who">' + ArkMini.nameOf({ players: mctx.players }, slot) + ' <b class="pts">0</b></div>' + court() + '<div class="where"></div></div>';
        }).join('') + '</div>';
        host = { el: el, mctx: mctx, s: null };
        loop();
      },
      update: function (s) {
        if (!host) return;
        host.s = s;
        const t = host.mctx.t();
        host.el.querySelectorAll('.mi-bs-side').forEach(function (box, slot) {
          const p = s.players[slot];
          box.querySelector('.pts').textContent = p.points;
          drawCourt(box, s, slot, t);
          const sd = box.querySelector('.said');
          const text = p.flying ? '' : said(p);
          if (sd.textContent !== text) { sd.textContent = text; sd.className = 'said' + (p.last && p.last.made ? ' made' : ''); }
          box.querySelector('.where').innerHTML = p.spot >= s.spots.length ? 'Done!' : s.spots[p.spot].name + (s.spots[p.spot].moving ? ' · 2 points, the hoop moves!' : '') +
            ' <span class="dots">' + s.spots.map(function (x, i) { return i < p.made.length ? (p.made[i] ? '●' : '○') : '·'; }).join(' ') + '</span>';
        });
        const pad = [0, 1].map(function (slot) { return pads[slot] && pads[slot].charging; });
        host.el.querySelectorAll('.mi-bs-side').forEach(function (box, slot) { box.classList.toggle('charging', pad[slot]); });
      },
      unmount: function () { if (host) cancelAnimationFrame(host.raf); host = null; pads[0] = pads[1] = null; },
    },
    phone: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-phone-stage mi-bs-phone"><div class="msg"></div><div class="mi-bs-pad"><span class="rim"></span><span class="ball"></span><span class="hint">⬆️ Swipe up to shoot</span></div></div>';
        const p = { el: el, mctx: mctx, slot: mctx.slot, s: null, pts: null };
        phone = p;
        const pad = el.querySelector('.mi-bs-pad');
        const at = function (e) { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp }; };
        pad.addEventListener('pointerdown', function (e) {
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
          const m = pts.length > 2 && swipeShot(pts, pad.clientHeight);
          if (!m) return;
          mctx.send(m);
          mctx.vibrate(20);
        };
        pad.addEventListener('pointerup', up);
        pad.addEventListener('pointercancel', up);
      },
      update: function (s) {
        if (!phone) return;
        const me = s.players[phone.slot];
        const them = s.players[1 - phone.slot];
        const spot = s.spots[Math.min(me.spot, s.spots.length - 1)];
        phone.el.querySelector('.msg').innerHTML = (me.spot >= s.spots.length ? 'All done!' : me.flying ? '…' : (me.last ? SAY[me.last.how] + ' · ' : '') + spot.name + (spot.moving ? ': the hoop moves!' : '')) +
          '<br><small class="muted">You ' + me.points + ' · them ' + them.points + '</small>';
        phone.el.querySelector('.mi-bs-pad').classList.toggle('waiting', me.spot >= s.spots.length || !!me.flying);
      },
      unmount: function () { phone = null; },
    },
    // Controllers: the stick aims, hold A for power (the meter swings), let go to shoot.
    padPoll: function (pad, s, slot) {
      if (!pads[slot]) pads[slot] = { aim: 0, charging: false, t0: 0, n: 0, armed: false };
      const p = pads[slot];
      const held = pad.held.indexOf('A') !== -1 || pad.held.indexOf('RT') !== -1;
      if (!held) p.armed = true;
      const me = s.players[slot];
      if (!p.armed || me.spot >= s.spots.length || me.flying) {
        p.charging = false;
        return null;
      }
      p.aim = Math.abs(pad.stick.x) > 0.15 ? pad.stick.x : 0;
      if (held) {
        if (!p.charging) { p.charging = true; p.t0 = performance.now(); }
        return null;
      }
      if (!p.charging) return null;
      p.charging = false;
      const u = ((performance.now() - p.t0) / METER_MS) % 2;
      p.n++;
      return { type: 'shoot', aim: Math.round(p.aim * 100) / 100, power: Math.round((u <= 1 ? u : 2 - u) * 100) / 100, n: p.n };
    },
    sounds: function (prev, s) {
      const out = [];
      s.players.forEach(function (p, i) {
        const q = prev.players[i];
        if (p.flying && !q.flying) out.push('whoosh');
        if (p.made.length > q.made.length) out.push(p.last.made ? (p.last.how === 'swish' ? 'correct' : 'point') : 'knock');
      });
      return out;
    },
  });
})();
