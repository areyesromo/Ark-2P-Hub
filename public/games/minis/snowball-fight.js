// Snowball Fight (server/games/minis/snowball-fight.js): the TV shows both forts side on, the kids
// popping up from behind their walls (shorter as they're chipped), the snowballs arcing across by
// the minigame clock. Phones: hold STAND with one thumb, THROW with the other. Controllers: hold A to
// stand, RT (or B) throws.
(function () {
  const KID = ['#38bdf8', '#f472b6'];
  let host = null;
  let phone = null;

  function readyIn(p, s, t) {
    if (!p.up) return null;
    return Math.max(p.upSince + s.windupMs, p.stuckUntil) - t;
  }

  function fort(slot) {
    return '<div class="fort f' + slot + '"><div class="kid" style="--kid:' + KID[slot] + '"><span class="head"></span><span class="body"></span><span class="arm"></span><svg class="ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16"/></svg></div><div class="wall"></div><div class="hearts"></div></div>';
  }

  function loop() {
    if (!host) return;
    host.raf = requestAnimationFrame(loop);
    const s = host.s;
    if (!s) return;
    const t = host.mctx.t();
    // Snowballs in the air: from one fort to the other, up and over.
    ArkMini.keyed(host.el.querySelector('.sky'), s.balls, function (b) { return b.id; }, function () {
      const d = document.createElement('span');
      d.className = 'ball';
      return d;
    }, function (d, b) {
      const u = Math.max(0, Math.min(1, (t - b.at) / (b.lands - b.at)));
      const x = b.from === 0 ? 16 + u * 68 : 84 - u * 68;
      d.style.left = x + '%';
      d.style.top = (48 - Math.sin(u * Math.PI) * 30) + '%';
    });
    s.players.forEach(function (p, slot) {
      const ring = host.el.querySelector('.f' + slot + ' .ring circle');
      const r = readyIn(p, s, t);
      const u = r === null ? 0 : Math.max(0, Math.min(1, 1 - r / s.windupMs));
      ring.style.strokeDashoffset = String(100.5 * (1 - u));
      ring.parentNode.classList.toggle('ready', r !== null && r <= 0);
    });
  }

  ArkMini.register('snowball-fight', {
    host: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-sb"><div class="names"><b class="p1">' + ArkMini.nameOf({ players: mctx.players }, 0) + '</b><b class="p2">' + ArkMini.nameOf({ players: mctx.players }, 1) + '</b></div>' +
          '<div class="field">' + fort(0) + fort(1) + '<div class="sky"></div><div class="splats"></div></div></div>';
        host = { el: el, mctx: mctx, s: null };
        loop();
      },
      update: function (s) {
        if (!host) return;
        host.s = s;
        s.players.forEach(function (p, slot) {
          const f = host.el.querySelector('.f' + slot);
          f.classList.toggle('up', p.up);
          f.querySelector('.wall').style.height = (8 + (p.wall / s.walls) * 22) + '%';
          f.querySelector('.wall').classList.toggle('gone', p.wall <= 0);
          let h = '';
          for (let i = 0; i < s.hearts; i++) h += i < p.hearts ? '❤️' : '🤍';
          f.querySelector('.hearts').textContent = h;
        });
        // A splat where it landed: on the kid (a hit) or on the wall.
        ArkMini.keyed(host.el.querySelector('.splats'), s.splats.filter(function (x) { return host.mctx.t() - x.at < 900; }), function (x) { return x.id; }, function (x) {
          const d = document.createElement('span');
          d.className = 'splat' + (x.hit ? ' hit' : '');
          d.textContent = x.hit ? '💥' : '❄️';
          d.style.left = (x.on === 0 ? 16 : 84) + '%';
          d.style.top = x.hit ? '36%' : '62%';
          return d;
        }, function () {});
      },
      unmount: function () { if (host) cancelAnimationFrame(host.raf); host = null; },
    },
    phone: {
      mount: function (el, mctx) {
        el.innerHTML = '<div class="mi-phone-stage mi-sb-phone"><div class="msg"></div><div class="btns"><button class="stand">🧍 STAND<br><small>hold</small></button><button class="throw">❄️ THROW</button></div></div>';
        const p = { el: el, mctx: mctx, slot: mctx.slot, s: null, raf: 0 };
        phone = p;
        const stand = el.querySelector('.stand');
        stand.addEventListener('pointerdown', function (e) { stand.setPointerCapture(e.pointerId); stand.classList.add('held'); mctx.send({ type: 'stand', on: true }); });
        const off = function () { if (!stand.classList.contains('held')) return; stand.classList.remove('held'); mctx.send({ type: 'stand', on: false }); };
        stand.addEventListener('pointerup', off);
        stand.addEventListener('pointercancel', off);
        el.querySelector('.throw').addEventListener('pointerdown', function () { mctx.send({ type: 'throw' }); mctx.vibrate(20); });
        const tick = function () {
          if (phone !== p) return;
          p.raf = requestAnimationFrame(tick);
          if (!p.s) return;
          const me = p.s.players[p.slot];
          const r = readyIn(me, p.s, mctx.t());
          el.querySelector('.throw').classList.toggle('ready', r !== null && r <= 0);
        };
        tick();
      },
      update: function (s) {
        if (!phone) return;
        phone.s = s;
        const me = s.players[phone.slot];
        const them = s.players[1 - phone.slot];
        const coming = s.balls.some(function (b) { return b.from !== phone.slot; });
        const hearts = function (p) { let h = ''; for (let i = 0; i < s.hearts; i++) h += i < p.hearts ? '❤️' : '🤍'; return h; };
        phone.el.querySelector('.msg').innerHTML = (coming && me.up ? '⚠️ INCOMING! Duck!' : coming ? '❄️ Incoming…' : me.up ? 'Throw when it\'s ready!' : 'Behind the wall') +
          '<br><small class="muted">You ' + hearts(me) + (me.wall <= 0 ? ' (no wall!)' : '') + ' · them ' + hearts(them) + '</small>';
      },
      unmount: function () { if (phone) cancelAnimationFrame(phone.raf); phone = null; },
    },
    pad: function (btn) {
      if (btn === 'RT' || btn === 'B') return { type: 'throw' };
      return null;
    },
    padPoll: function (pad, s, slot) {
      const held = pad.held.indexOf('A') !== -1;
      if (held === !!s.players[slot].holding) return null;
      return { type: 'stand', on: held };
    },
    sounds: function (prev, s) {
      const out = [];
      if (s.balls.some(function (b) { return !prev.balls.some(function (q) { return q.id === b.id; }); })) out.push('whoosh');
      s.splats.forEach(function (x) {
        if (!prev.splats.some(function (q) { return q.id === x.id; })) out.push(x.hit ? 'crash' : 'splash');
      });
      return out;
    },
  });
})();
