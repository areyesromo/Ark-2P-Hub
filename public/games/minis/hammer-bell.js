// Hammer Bell (server/games/minis/hammer-bell.js): two strongman towers on the TV, each with its
// meter swinging at the foot; a swing sends the puck up and the bell rings at the top. The meter is
// drawn from the minigame clock (needleAt), the same one the server judges by. Phones get the
// meter and SWING (or a shake); controllers press A.
(function () {
  const SHAKE = 14; // m/s² of jolt: a swing of the phone

  function needleAt(ms, period) {
    if (!(ms >= 0)) return 0;
    const p = (ms % period) / period;
    return p < 0.5 ? 2 * p : 2 - 2 * p;
  }

  function meter() {
    return '<div class="mi-hb-meter"><b class="ring"></b><i class="needle"></i></div>';
  }
  function tower(slot, players) {
    return '<div class="mi-hb-side p' + (slot + 1) + '"><div class="who">' + ArkMini.nameOf({ players: players }, slot) + ' <span class="wins"></span></div>' +
      '<div class="mi-hb-tower"><span class="bell">🔔</span><span class="scale"></span><span class="puck"></span></div>' + meter() + '<div class="said"></div></div>';
  }
  function stars(n) { return n ? '⭐'.repeat(n) : ''; }

  /** The meter's needle (each frame): still once you've swung, or between rounds. */
  function drawNeedle(box, s, slot, t) {
    const live = s.stage === 'swing' && !s.swung[slot] && t >= s.roundAt;
    const k = live ? needleAt(t - s.roundAt, s.period) : 0;
    box.querySelector('.needle').style.setProperty('--k', k);
    box.querySelector('.mi-hb-meter').classList.toggle('hot', live && k >= s.ring);
  }

  function drawSide(box, s, slot) {
    const h = s.heights[slot];
    const last = s.stage === 'show' ? h[s.round] : null;
    box.querySelector('.wins').textContent = stars(s.wins[slot]);
    const puck = box.querySelector('.puck');
    puck.style.setProperty('--h', last === null || last === undefined ? 0 : last / 100);
    box.querySelector('.bell').classList.toggle('rung', last === 100);
    box.querySelector('.said').textContent = s.stage === 'show' ? (last === 100 ? 'DING! 🔔' : last ? last + '' : 'Missed!') : s.swung[slot] ? 'Swung! 🔨' : 'Round ' + (s.round + 1) + ' of ' + s.rounds;
  }

  let host = null;
  let phone = null;

  function loop(side) {
    const o = side === 'host' ? host : phone;
    if (!o) return;
    o.raf = requestAnimationFrame(function () { loop(side); });
    if (!o.s) return;
    const t = o.mctx.t();
    if (side === 'host') o.el.querySelectorAll('.mi-hb-side').forEach(function (box, slot) { drawNeedle(box, o.s, slot, t); });
    else drawNeedle(o.el, o.s, o.slot, t);
  }

  ArkMini.register('hammer-bell', {
    host: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-hb">' + tower(0, mctx.players) + tower(1, mctx.players) + '</div>';
        host = { el: el, mctx: mctx, s: null };
        loop('host');
      },
      update: function (s) {
        if (!host) return;
        host.s = s;
        host.el.querySelectorAll('.mi-hb-side').forEach(function (box, slot) { drawSide(box, s, slot); });
      },
      unmount: function () { if (host) cancelAnimationFrame(host.raf); host = null; },
    },
    phone: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-phone-stage mi-hb-phone"><div class="msg"></div>' + meter() + '<button class="primary mi-big-btn">🔨 SWING!</button><p class="muted">Tap (or swing the phone) as the meter hits the top</p></div>';
        phone = { el: el, mctx: mctx, slot: mctx.slot, s: null };
        const p = phone;
        const swing = function () {
          if (!p.s || p.s.stage !== 'swing' || p.s.swung[p.slot]) return;
          mctx.send({ type: 'swing' });
          mctx.vibrate(20);
        };
        el.querySelector('button').addEventListener('pointerdown', function (e) { e.preventDefault(); swing(); });
        Ark.loadScript('/shared/motion.js').then(function () {
          if (phone !== p) return;
          let lastAt = 0;
          p.stop = ArkMotion.on(function (r) {
            if (r.jolt < SHAKE || performance.now() - lastAt < 500) return;
            lastAt = performance.now();
            swing();
          });
        });
        loop('phone');
      },
      update: function (s) {
        if (!phone) return;
        phone.s = s;
        const me = s.heights[phone.slot];
        const them = s.heights[1 - phone.slot];
        const said = s.stage === 'show' ? 'You ' + (me[s.round] === 100 ? '🔔' : me[s.round]) + ' · them ' + (them[s.round] === 100 ? '🔔' : them[s.round])
          : s.swung[phone.slot] ? 'Swung! Waiting for them…' : 'Round ' + (s.round + 1) + ' of ' + s.rounds;
        phone.el.querySelector('.msg').innerHTML = said + '<br><small class="muted">Rounds: you ' + s.wins[phone.slot] + ' · them ' + s.wins[1 - phone.slot] + '</small>';
        phone.el.querySelector('button').disabled = s.stage !== 'swing' || s.swung[phone.slot];
      },
      unmount: function () {
        if (phone) {
          cancelAnimationFrame(phone.raf);
          if (phone.stop) phone.stop();
        }
        phone = null;
      },
    },
    pad: function (btn, s, slot) {
      return (btn === 'A' || btn === 'RT') && s.stage === 'swing' && !s.swung[slot] ? { type: 'swing' } : null;
    },
    sounds: function (prev, s) {
      if (s.stage === 'show' && prev.stage !== 'show') {
        const top = s.heights.some(function (h) { return h[s.round] === 100; });
        return [top ? 'fanfare' : 'point'];
      }
      return s.swung.some(function (w, i) { return w && !prev.swung[i]; }) ? ['knock'] : [];
    },
  });
})();
