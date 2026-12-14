// Golf Putt Off (server/games/minis/golf-putt-off.js): two copies of the green on the TV, the slope
// shown by arrows (they point downhill), and both balls rolling along their paths together (a point
// every 50 ms, by the minigame clock). The phone shows your green: pull back from the ball and let
// go to putt. Controllers: the stick turns the aim, hold A for the power meter.
(function () {
  const STEP_MS = 50; // the path's points
  const PULL = 0.55; // a full-power pull, as a share of the green's width on screen
  const METER_MS = 1600;
  const TURN = 1.4; // radians a second, turning the aim with the stick
  let host = null;
  let phone = null;
  const pads = [null, null];

  function greenSvg(s, extra) {
    const h = s.hole;
    const g = Math.hypot(h.slope[0], h.slope[1]);
    const ang = (Math.atan2(h.slope[1], h.slope[0]) * 180) / Math.PI;
    let arrows = '';
    for (let x = 3.4; x < s.green.w; x += 2.9) {
      for (let y = 1.3; y < s.green.h; y += 2.7) {
        arrows += '<path class="arrow" d="M -0.5 0 L 0.4 0 M 0.15 -0.25 L 0.45 0 L 0.15 0.25" transform="translate(' + x + ' ' + y + ') rotate(' + ang + ') scale(' + (0.7 + g * 0.6) + ')" style="opacity:' + (0.25 + g * 0.5) + '"/>';
      }
    }
    return '<svg viewBox="0 0 ' + s.green.w + ' ' + s.green.h + '"><rect class="turf" x="0" y="0" width="' + s.green.w + '" height="' + s.green.h + '" rx="0.6"/>' + arrows +
      '<circle class="cup" cx="' + h.cup[0] + '" cy="' + h.cup[1] + '" r="' + s.cupR + '"/><line class="flag" x1="' + h.cup[0] + '" y1="' + h.cup[1] + '" x2="' + h.cup[0] + '" y2="' + (h.cup[1] - 1.6) + '"/>' +
      '<path class="pennant" d="M ' + h.cup[0] + ' ' + (h.cup[1] - 1.6) + ' l 0.9 0.3 l -0.9 0.3 z"/>' + (extra || '') +
      '<circle class="ball" cx="' + s.tee[0] + '" cy="' + s.tee[1] + '" r="0.18"/></svg>';
  }

  /** Where a ball is along its path `ms` into the roll. */
  function along(path, ms) {
    const i = Math.min(path.length - 1, Math.max(0, ms / STEP_MS));
    const a = path[Math.floor(i)];
    const b = path[Math.min(path.length - 1, Math.floor(i) + 1)];
    const u = i - Math.floor(i);
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }

  function say(r) {
    return r.holed ? 'IN! ⛳' : r.off.toFixed(1) + ' m away';
  }

  function loop() {
    if (!host) return;
    host.raf = requestAnimationFrame(loop);
    const s = host.s;
    if (!s || (s.phase !== 'rolling' && s.phase !== 'result')) return;
    const t = host.mctx.t();
    s.results.forEach(function (r, slot) {
      if (!r) return;
      const ball = host.el.querySelectorAll('.mi-gp-side')[slot].querySelector('.ball');
      const at = s.phase === 'rolling' ? along(r.path, t - s.phaseAt) : [r.x, r.y];
      ball.setAttribute('cx', at[0]);
      ball.setAttribute('cy', at[1]);
    });
  }

  ArkMini.register('golf-putt-off', {
    host: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-gp"><div class="round"></div><div class="sides">' + [0, 1].map(function (slot) {
          return '<div class="mi-gp-side p' + (slot + 1) + '"><div class="who">' + ArkMini.nameOf({ players: mctx.players }, slot) + ' <b class="wins"></b></div><div class="green"></div><div class="said"></div></div>';
        }).join('') + '</div></div>';
        host = { el: el, mctx: mctx, s: null, round: -1 };
        loop();
      },
      update: function (s) {
        if (!host) return;
        const fresh = host.round !== s.round;
        host.s = s;
        host.round = s.round;
        host.el.querySelector('.round').textContent = 'Hole ' + (Math.min(s.round, s.rounds - 1) + 1) + ' of ' + s.rounds + (s.phase === 'aim' ? ' · the arrows point downhill' : '');
        host.el.querySelectorAll('.mi-gp-side').forEach(function (box, slot) {
          if (fresh || !box.querySelector('svg')) box.querySelector('.green').innerHTML = greenSvg(s);
          box.querySelector('.wins').textContent = '⛳'.repeat(s.wins[slot]);
          const r = s.results[slot];
          box.querySelector('.said').textContent = s.phase === 'aim' ? (s.putted[slot] ? 'Putted ✓' : (pads[slot] && pads[slot].charging ? 'Power…' : 'Lining it up…')) : s.phase === 'rolling' ? '' : r ? say(r) : '';
          box.classList.toggle('won', s.phase === 'result' && s.roundWinner === slot);
        });
      },
      unmount: function () { if (host) cancelAnimationFrame(host.raf); host = null; pads[0] = pads[1] = null; },
    },
    phone: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-phone-stage mi-gp-phone"><div class="msg"></div><div class="green"></div><p class="muted">Pull back from the ball and let go. The arrows point downhill.</p></div>';
        phone = { el: el, mctx: mctx, slot: mctx.slot, s: null, round: -1, drag: null };
      },
      update: function (s) {
        if (!phone) return;
        const p = phone;
        p.s = s;
        const me = s.putted[p.slot];
        const box = p.el.querySelector('.green');
        if (p.round !== s.round || !box.querySelector('svg')) {
          p.round = s.round;
          box.innerHTML = greenSvg(s, '<line class="aim" x1="0" y1="0" x2="0" y2="0"/>');
          const svg = box.querySelector('svg');
          const toGreen = function (e) {
            const r = svg.getBoundingClientRect();
            return [((e.clientX - r.left) / r.width) * s.green.w, ((e.clientY - r.top) / r.height) * s.green.h];
          };
          const aimLine = svg.querySelector('.aim');
          const shot = function (e) {
            const at = toGreen(e);
            const dx = p.drag[0] - at[0];
            const dy = p.drag[1] - at[1];
            return { angle: Math.atan2(dy, dx), power: Math.min(1, Math.hypot(dx, dy) / (s.green.w * PULL)) };
          };
          svg.addEventListener('pointerdown', function (e) {
            if (!p.s || p.s.phase !== 'aim' || p.s.putted[p.slot]) return;
            svg.setPointerCapture(e.pointerId);
            p.drag = toGreen(e);
          });
          svg.addEventListener('pointermove', function (e) {
            if (!p.drag) return;
            const m = shot(e);
            const len = 0.6 + m.power * 4;
            aimLine.setAttribute('x1', s.tee[0]);
            aimLine.setAttribute('y1', s.tee[1]);
            aimLine.setAttribute('x2', s.tee[0] + Math.cos(m.angle) * len);
            aimLine.setAttribute('y2', s.tee[1] + Math.sin(m.angle) * len);
          });
          const up = function (e) {
            if (!p.drag) return;
            const m = shot(e);
            p.drag = null;
            aimLine.setAttribute('x2', aimLine.getAttribute('x1'));
            aimLine.setAttribute('y2', aimLine.getAttribute('y1'));
            if (m.power < 0.05) return;
            p.mctx.send({ type: 'putt', angle: Math.round(m.angle * 1000) / 1000, power: Math.round(m.power * 1000) / 1000 });
            p.mctx.vibrate(20);
          };
          svg.addEventListener('pointerup', up);
          svg.addEventListener('pointercancel', function () { p.drag = null; });
        }
        const r = s.results[p.slot];
        const ball = box.querySelector('.ball');
        if (r && s.phase !== 'aim') { ball.setAttribute('cx', r.x); ball.setAttribute('cy', r.y); }
        p.el.querySelector('.msg').innerHTML = 'Hole ' + (Math.min(s.round, s.rounds - 1) + 1) + ': ' + (s.phase === 'aim' ? (me ? 'Putted! Watch the TV' : 'Your putt') : s.phase === 'rolling' ? 'Rolling…' : r ? say(r) : '') +
          '<br><small class="muted">Holes won: you ' + s.wins[p.slot] + ' · them ' + s.wins[1 - p.slot] + '</small>';
      },
      unmount: function () { phone = null; },
    },
    // Controllers: the stick turns the aim (it starts at the cup), hold A for the power, let go to putt.
    padPoll: function (pad, s, slot) {
      if (s.phase !== 'aim' || s.putted[slot]) { pads[slot] = null; return null; }
      const now = performance.now();
      if (!pads[slot] || pads[slot].round !== s.round) {
        pads[slot] = { round: s.round, angle: Math.atan2(s.hole.cup[1] - s.tee[1], s.hole.cup[0] - s.tee[0]), at: now, charging: false, t0: 0, armed: false };
      }
      const p = pads[slot];
      p.angle += pad.stick.x * TURN * Math.min(0.1, (now - p.at) / 1000);
      p.at = now;
      const held = pad.held.indexOf('A') !== -1 || pad.held.indexOf('RT') !== -1;
      if (!held) p.armed = true;
      if (!p.armed) return null;
      if (held) {
        if (!p.charging) { p.charging = true; p.t0 = now; }
        return null;
      }
      if (!p.charging) return null;
      p.charging = false;
      const u = ((now - p.t0) / METER_MS) % 2;
      return { type: 'putt', angle: Math.round(p.angle * 1000) / 1000, power: Math.round((u <= 1 ? u : 2 - u) * 1000) / 1000 };
    },
    sounds: function (prev, s) {
      const out = [];
      if (s.phase === 'rolling' && prev.phase !== 'rolling') out.push('paddle');
      if (s.phase === 'result' && prev.phase !== 'result') out.push(s.results.some(function (r) { return r && r.holed; }) ? 'fanfare' : 'point');
      return out;
    },
  });
})();
