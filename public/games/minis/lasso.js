// Lasso (server/games/minis/lasso.js): two pens on the TV, the calf running its lap (calfAt, from the
// minigame clock), the X by the rail and the loop flying out to it. Phones: one big THROW button (it
// greys out while you coil the rope). Controllers: A throws.
(function () {
  let host = null;
  let phone = null;
  const CX = 50;
  const CY = 44;
  const RX = 38;
  const RY = 30;

  /** calfAt, as the server's. */
  function calfAt(c, ms) {
    const w = (2 * Math.PI) / c.lapMs;
    const t = Math.max(0, ms);
    return c.phase + w * t + ((c.surge * w) / c.w2) * Math.sin(c.w2 * t + c.phase2);
  }
  const px = function (a) { return CX + RX * Math.cos(a); };
  const py = function (a) { return CY + RY * Math.sin(a); };

  function pen(slot, mctx) {
    return '<div class="mi-ls-pen p' + (slot + 1) + '"><div class="who">' + ArkMini.nameOf({ players: mctx.players }, slot) + ' <span class="got"></span></div>' +
      '<div class="yard"><span class="track"></span><span class="x">✕</span><span class="calf">🐮</span><span class="loop"></span><span class="cowboy">🤠</span><span class="said"></span></div></div>';
  }

  function loop() {
    if (!host) return;
    host.raf = requestAnimationFrame(loop);
    const s = host.s;
    if (!s) return;
    const t = host.mctx.t();
    s.players.forEach(function (p, slot) {
      const box = host.pens[slot];
      const calf = box.querySelector('.calf');
      const out = p.catches >= s.catches || t < p.since;
      calf.style.opacity = out ? '0' : '1';
      if (!out) {
        const a = calfAt(s.calves[p.catches], t - p.since);
        calf.style.left = px(a) + '%';
        calf.style.top = py(a) + '%';
        // (it faces the way it's running: right along the bottom of the lap)
        calf.style.transform = 'translate(-50%, -50%) scaleX(' + (Math.sin(a) > 0 ? -1 : 1) + ')';
      }
      const lp = box.querySelector('.loop');
      if (p.rope) {
        const u = Math.max(0, Math.min(1, (t - p.rope.at) / (p.rope.lands - p.rope.at)));
        lp.style.display = '';
        lp.style.top = (92 - u * (92 - py(s.xAt))) + '%';
        lp.style.transform = 'translate(-50%, -50%) scale(' + (0.3 + u * 0.7) + ')';
      } else lp.style.display = 'none';
      box.querySelector('.cowboy').classList.toggle('coiling', t < p.readyAt && !p.rope);
      const said = box.querySelector('.said');
      const show = p.last && !p.rope && t - p.last.at < 1100;
      const text = show ? (p.last.caught ? 'GOT IT! 🎉' : 'Missed!') : '';
      if (said.textContent !== text) { said.textContent = text; said.className = 'said' + (show && p.last.caught ? ' got' : ''); }
    });
  }

  ArkMini.register('lasso', {
    host: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-ls">' + pen(0, mctx) + pen(1, mctx) + '</div>';
        host = { el: el, mctx: mctx, s: null, pens: el.querySelectorAll('.mi-ls-pen') };
        host.pens.forEach(function (box) {
          box.querySelector('.x').style.top = py(Math.PI / 2) + '%';
        });
        loop();
      },
      update: function (s) {
        if (!host) return;
        host.s = s;
        s.players.forEach(function (p, slot) {
          const box = host.pens[slot];
          let got = '';
          for (let i = 0; i < s.catches; i++) got += i < p.catches ? '🐮' : '·';
          box.querySelector('.got').textContent = got;
          box.classList.toggle('won', p.catches >= s.catches);
        });
      },
      unmount: function () { if (host) cancelAnimationFrame(host.raf); host = null; },
    },
    phone: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-phone-stage mi-ls-phone"><div class="msg"></div><button class="throw">🪢 THROW</button><p class="muted">Watch the TV: throw just before the calf reaches the ✕</p></div>';
        phone = { el: el, mctx: mctx, slot: mctx.slot };
        el.querySelector('.throw').addEventListener('pointerdown', function () { mctx.send({ type: 'throw' }); mctx.vibrate(20); });
      },
      update: function (s) {
        if (!phone) return;
        const me = s.players[phone.slot];
        const them = s.players[1 - phone.slot];
        const t = phone.mctx.t();
        const coiling = !!me.rope || t < me.readyAt;
        phone.el.querySelector('.throw').disabled = coiling;
        phone.el.querySelector('.msg').innerHTML = (me.rope ? '…' : me.last && t - me.last.at < 1100 ? (me.last.caught ? 'Got it! 🎉' : 'Missed! Coiling…') : 'Ready') +
          '<br><small class="muted">You ' + me.catches + ' · them ' + them.catches + ' (first to ' + s.catches + ')</small>';
        // (the button comes back when the rope's coiled, with no update from the server)
        clearTimeout(phone.wake);
        if (!me.rope && t < me.readyAt) phone.wake = setTimeout(function () { if (phone) phone.el.querySelector('.throw').disabled = false; }, me.readyAt - t);
      },
      unmount: function () { if (phone) clearTimeout(phone.wake); phone = null; },
    },
    pad: function (btn) {
      return btn === 'A' || btn === 'RT' ? { type: 'throw' } : null;
    },
    sounds: function (prev, s) {
      const out = [];
      s.players.forEach(function (p, i) {
        const q = prev.players[i];
        if (p.rope && !q.rope) out.push('whoosh');
        if (p.last && (!q.last || q.last.at !== p.last.at)) out.push(p.last.caught ? 'point' : 'wrong');
      });
      return out;
    },
  });
})();
