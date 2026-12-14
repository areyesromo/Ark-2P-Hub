// Rhythm Jump (server/games/minis/rhythm-jump.js): the TV shows the rope swinging round both jumpers,
// under their feet on each beat (from the swing times in the view, by the minigame clock), and each
// jumper in the air while their jump lasts. Phones: one big JUMP button. Controllers: A.
(function () {
  let host = null;
  let phone = null;

  /** The rope's swing at time t: 0 under your feet, π overhead (radians, going round). */
  function swingAt(s, t) {
    const beats = [s.last].concat(s.next);
    for (let i = 0; i < beats.length - 1; i++) {
      if (t < beats[i + 1]) {
        const u = Math.max(0, (t - beats[i]) / (beats[i + 1] - beats[i]));
        return 2 * Math.PI * u;
      }
    }
    return 0;
  }

  function hop(p, s, t) {
    const u = (t - p.jumpAt) / s.airMs;
    return u >= 0 && u <= 1 ? Math.sin(Math.PI * u) : 0;
  }

  function kid(slot) {
    return '<div class="kid k' + slot + '"><span class="head"></span><span class="body"></span><span class="legs"></span></div>';
  }

  function loop() {
    if (!host) return;
    host.raf = requestAnimationFrame(loop);
    const s = host.s;
    if (!s) return;
    const t = host.mctx.t();
    const a = swingAt(s, t);
    // The rope: a curve from hand to hand, its middle swinging round (down at the feet, up overhead).
    const midY = 40 + 32 * Math.cos(a);
    const rope = host.el.querySelector('.rope');
    rope.setAttribute('d', 'M 12 42 Q 50 ' + (2 * midY - 42) + ' 88 42');
    // (behind the jumpers on the way up, in front on the way down)
    rope.parentNode.classList.toggle('front', Math.sin(a) < 0);
    s.players.forEach(function (p, slot) {
      const k = host.kids[slot];
      k.style.transform = 'translateY(' + (-hop(p, s, t) * 4.5) + 'rem)';
      k.classList.toggle('tripped', p.tripAt !== null && t - p.tripAt < 700);
    });
  }

  ArkMini.register('rhythm-jump', {
    host: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-rj"><div class="names"><span class="p1"><b>' + ArkMini.nameOf({ players: mctx.players }, 0) + '</b> <i class="h"></i></span><span class="p2"><b>' + ArkMini.nameOf({ players: mctx.players }, 1) + '</b> <i class="h"></i></span></div>' +
          '<div class="yard"><svg class="back" viewBox="0 0 100 100" preserveAspectRatio="none"><path class="rope" d=""/></svg>' +
          '<span class="turner l">🧑</span><span class="turner r">🧑</span>' +
          '<div class="kids">' + kid(0) + kid(1) + '</div><span class="speed"></span></div></div>';
        host = { el: el, mctx: mctx, s: null, kids: el.querySelectorAll('.kid') };
        loop();
      },
      update: function (s) {
        if (!host) return;
        host.s = s;
        host.el.querySelectorAll('.names .h').forEach(function (h, slot) {
          const p = s.players[slot];
          let out = '';
          for (let i = 0; i < s.hearts; i++) out += i < p.hearts ? '❤️' : '🤍';
          h.textContent = out + ' · ' + p.cleared;
        });
        s.players.forEach(function (p, slot) { host.kids[slot].classList.toggle('out', p.hearts <= 0); });
        const gap = s.next[1] - s.next[0];
        host.el.querySelector('.speed').textContent = Math.round(60000 / gap) + ' swings a minute';
      },
      unmount: function () { if (host) cancelAnimationFrame(host.raf); host = null; },
    },
    phone: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-phone-stage mi-rj-phone"><div class="msg"></div><button class="jump">⬆️ JUMP</button><p class="muted">Jump as the rope swings under your feet</p></div>';
        phone = { el: el, mctx: mctx, slot: mctx.slot };
        el.querySelector('.jump').addEventListener('pointerdown', function () { mctx.send({ type: 'jump' }); mctx.vibrate(15); });
      },
      update: function (s) {
        if (!phone) return;
        const me = s.players[phone.slot];
        const them = s.players[1 - phone.slot];
        const hearts = function (p) { let h = ''; for (let i = 0; i < s.hearts; i++) h += i < p.hearts ? '❤️' : '🤍'; return h; };
        phone.el.querySelector('.jump').disabled = me.hearts <= 0;
        phone.el.querySelector('.msg').innerHTML = (me.hearts <= 0 ? 'Out!' : me.tripAt !== null && s.last === me.tripAt ? 'Caught! 😵' : 'Jumps cleared: ' + me.cleared) +
          '<br><small class="muted">You ' + hearts(me) + ' · them ' + hearts(them) + '</small>';
      },
      unmount: function () { phone = null; },
    },
    pad: function (btn) {
      return btn === 'A' || btn === 'B' || btn === 'RT' ? { type: 'jump' } : null;
    },
    sounds: function (prev, s) {
      const out = [];
      if (s.swing !== prev.swing) out.push(s.players.some(function (p, i) { return p.tripAt !== prev.players[i].tripAt; }) ? 'wrong' : 'tick');
      return out;
    },
  });
})();
