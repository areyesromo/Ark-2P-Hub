// Starship Crew on the TV (server/games/starship-crew.js): the field on a canvas (the ship with its
// turret and shield, the foes, every shot), and above it the wave, the hull, the three systems and
// who's doing which job. Views come ~30 times a second; between them things carry on along their
// velocity a little way. A controller works for either job.
(function () {
  Ark.loadCss('/games/starship-crew/style.css');
  const esc = Ark.escapeHtml;
  const DEADZONE = 0.2;
  const MAX_EXTRAPOLATE_MS = 50;
  const SYS = { shield: '🛡️ Shield', engine: '🔥 Engines', gun: '🔫 Gun' };
  const STARS = [];
  for (let i = 0; i < 80; i++) STARS.push([((i * 7919) % 1600) / 100, ((i * 104729) % 900) / 100, (i % 3) * 0.012 + 0.012]);

  let root = null;
  let top = null;
  let arena = null;
  let canvas = null;
  let overlay = null;
  let raf = null;
  let view = null;
  let viewAt = 0;
  let topKey = '';
  let overlayKey = '';
  let frames = 0;
  let colors = ['#22d3ee', '#f472b6'];

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function hull(v) {
    let s = '';
    for (let i = 0; i < v.maxHull; i++) s += i < v.hull ? '♥' : '♡';
    return s;
  }

  function renderTop(v) {
    const sys = ['shield', 'engine', 'gun'].map(function (k) {
      const fixing = v.fixing && v.fixing.sys === k;
      const cls = v.broken[k] ? (fixing ? 'fixing' : 'broken') : k === 'shield' && !v.shield ? 'charging' : 'ok';
      return '<span class="sc-sys ' + cls + '">' + SYS[k] + (v.broken[k] ? (fixing ? ' 🔧' : ' ✖') : '') + '</span>';
    }).join('');
    const key = v.wave + '|' + v.hull + '|' + sys + v.kills + v.left;
    if (key === topKey) return;
    topKey = key;
    top.innerHTML = '<div class="sc-crew">' + nameOf(v, v.pilot) + ' 🕹️ flies · ' + nameOf(v, v.gunner) + ' 🎯 shoots and fixes</div>' +
      '<div class="sc-bar"><span class="sc-wave">Wave ' + Math.min(v.wave, v.waves) + ' of ' + v.waves + (v.phase === 'play' ? ' · ' + v.left + ' left' : '') + '</span>' +
      '<span class="sc-hull">' + hull(v) + '</span>' + sys + '<span class="muted">💥 ' + v.kills + '</span></div>';
  }

  function renderOverlay(v) {
    let big = '';
    let sub = '';
    if (v.phase === 'countdown') {
      big = String(v.countdown || '');
      sub = 'Wave 1 · ' + nameOf(v, v.pilot) + ' flies, ' + nameOf(v, v.gunner) + ' aims, fires and fixes';
    } else if (v.phase === 'break') {
      big = 'Wave ' + v.cleared + ' cleared!';
      sub = 'Wave ' + v.wave + ' in ' + v.countdown + '… (a point of hull patched up)';
    } else if (v.phase === 'over') {
      big = v.reason === 'won' ? '🚀' : '💥';
      sub = '<span class="ark-result ' + (v.reason === 'won' ? 'won' : 'lost') + '">' + (v.reason === 'won' ? 'Every wave cleared! ' : 'The ship is lost after ' + v.cleared + (v.cleared === 1 ? ' wave. ' : ' waves. ')) +
        v.stars + ' of ' + v.maxStars + ' ⭐</span><br>Play again or head back to the lobby from your phones or controllers.';
    }
    const key = big + '|' + sub;
    if (key === overlayKey) return;
    overlayKey = key;
    overlay.innerHTML = big || sub ? '<div class="big">' + big + '</div><div class="sub">' + sub + '</div>' : '';
  }

  function resize() {
    if (frames++ % 30 && canvas.width) return;
    const f = view.field;
    const box = arena.getBoundingClientRect();
    const scale = Math.min(box.width / f.w, box.height / f.h);
    const dpr = window.devicePixelRatio || 1;
    const w = Math.floor(f.w * scale);
    const h = Math.floor(f.h * scale);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
    }
  }

  function rockPath(g, x, y, r, id) {
    g.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const k = 0.78 + (((id * 31 + i * 17) % 10) / 10) * 0.3;
      if (i) g.lineTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k);
      else g.moveTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k);
    }
    g.closePath();
  }

  function glowDot(g, x, y, r, colour) {
    g.fillStyle = colour;
    g.shadowColor = colour;
    g.shadowBlur = 12;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
  }

  function draw() {
    raf = requestAnimationFrame(draw);
    if (!view) return;
    resize();
    const v = view;
    const f = v.field;
    const g = canvas.getContext('2d');
    const k = canvas.width / f.w;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = '#050816';
    g.fillRect(0, 0, f.w, f.h);
    g.fillStyle = 'rgba(255, 255, 255, 0.5)';
    STARS.forEach(function (s) { g.fillRect(s[0], s[1], s[2] * 2, s[2] * 2); });
    const dt = v.phase === 'play' || v.phase === 'break' ? Math.min(performance.now() - viewAt, MAX_EXTRAPOLATE_MS) / 1000 : 0;
    const at = function (o) { return [o.x + o.vx * dt, o.y + o.vy * dt]; };
    const now = performance.now();

    v.foes.forEach(function (o) {
      const p = at(o);
      const x = p[0];
      const y = p[1];
      g.save();
      if (o.hit) g.globalAlpha = 0.5;
      if (o.kind === 'rock') {
        rockPath(g, x, y, o.r, o.id);
        g.fillStyle = '#78716c';
        g.strokeStyle = '#d6d3d1';
        g.lineWidth = 0.05;
        g.fill();
        g.stroke();
      } else if (o.kind === 'drone') {
        // A red dart pointing where it's going.
        g.translate(x, y);
        g.rotate(Math.atan2(o.vy, o.vx));
        g.fillStyle = '#ef4444';
        g.shadowColor = '#ef4444';
        g.shadowBlur = 10;
        g.beginPath();
        g.moveTo(o.r * 1.2, 0);
        g.lineTo(-o.r, -o.r * 0.8);
        g.lineTo(-o.r * 0.5, 0);
        g.lineTo(-o.r, o.r * 0.8);
        g.closePath();
        g.fill();
      } else {
        // A violet gunship: a hexagon with a pulsing core, a pip for each hit it can take.
        g.translate(x, y);
        g.fillStyle = '#7c3aed';
        g.strokeStyle = '#c4b5fd';
        g.lineWidth = 0.05;
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + now / 900;
          if (i) g.lineTo(Math.cos(a) * o.r, Math.sin(a) * o.r);
          else g.moveTo(Math.cos(a) * o.r, Math.sin(a) * o.r);
        }
        g.closePath();
        g.fill();
        g.stroke();
        glowDot(g, 0, 0, o.r * (0.3 + 0.05 * Math.sin(now / 120)), '#f0abfc');
        g.fillStyle = '#fff';
        for (let i = 0; i < o.hp; i++) g.fillRect(-o.r * 0.5 + i * o.r * 0.6, -o.r * 1.5, o.r * 0.4, o.r * 0.18);
      }
      g.restore();
    });

    v.foeShots.forEach(function (b) {
      const p = at(b);
      glowDot(g, p[0], p[1], b.r, '#fb923c');
    });
    v.shots.forEach(function (b) {
      const p = at(b);
      glowDot(g, p[0], p[1], 0.08, colors[v.gunner]);
    });

    // The ship: the hull points the way it's flying (the pilot's colour), the turret where it aims
    // (the gunner's).
    const s = v.ship;
    const p = at(s);
    const r = s.r;
    const heading = Math.hypot(s.vx, s.vy) > 0.3 ? Math.atan2(s.vy, s.vx) : -Math.PI / 2;
    if (!draw.heading) draw.heading = heading;
    draw.heading = Math.hypot(s.vx, s.vy) > 0.3 ? heading : draw.heading;
    g.save();
    g.translate(p[0], p[1]);
    if (v.hit && Math.floor(now / 80) % 2) g.globalAlpha = 0.4;
    g.save();
    g.rotate(draw.heading);
    if (Math.hypot(s.vx, s.vy) > 0.5 || s.dashing) {
      const len = (s.dashing ? 2.4 : 1.4) + 0.2 * Math.sin(now / 40);
      g.fillStyle = s.dashing ? '#fde047' : '#f97316';
      g.beginPath();
      g.moveTo(-r * 0.6, -r * 0.35);
      g.lineTo(-r * len, 0);
      g.lineTo(-r * 0.6, r * 0.35);
      g.fill();
    }
    g.fillStyle = colors[v.pilot];
    g.shadowColor = colors[v.pilot];
    g.shadowBlur = 14;
    g.beginPath();
    g.moveTo(r * 1.25, 0);
    g.lineTo(-r * 0.85, -r * 0.85);
    g.lineTo(-r * 0.5, 0);
    g.lineTo(-r * 0.85, r * 0.85);
    g.closePath();
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    g.lineWidth = 0.035;
    g.stroke();
    g.restore();
    // The turret.
    g.strokeStyle = colors[v.gunner];
    g.lineWidth = 0.13;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(s.turret) * r * 1.35, Math.sin(s.turret) * r * 1.35);
    g.stroke();
    g.fillStyle = '#e5e7eb';
    g.beginPath();
    g.arc(0, 0, r * 0.32, 0, Math.PI * 2);
    g.fill();
    if (v.shield) {
      g.strokeStyle = 'rgba(125, 211, 252, 0.75)';
      g.lineWidth = 0.06;
      g.beginPath();
      g.arc(0, 0, r * 1.6, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }

  function dz(a) {
    return Math.abs(a) < DEADZONE ? 0 : (a - Math.sign(a) * DEADZONE) / (1 - DEADZONE);
  }

  Ark.register('host', 'starship-crew', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return [v.reason === 'won' ? 'fanfare' : 'boom'];
      if (v.cleared > prev.cleared) return ['correct'];
      const out = [];
      if (v.hull < prev.hull) out.push('crash');
      else if (prev.shield && !v.shield && !v.broken.shield) out.push('knock');
      if (v.kills > prev.kills) out.push('point');
      if (v.shots && prev.shots && v.shots.length > prev.shots.length) out.push('shoot');
      return out;
    },
    padHint: 'Pilot: left stick flies · A dashes. Gunner: left stick aims · hold RT or A to fire · X fixes the shield, Y the engines, B the gun. A: play again at the end',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (slot === v.pilot) return btn === 'A' || btn === 'RB' ? { type: 'dash' } : null;
      const fix = { X: 'shield', Y: 'engine', B: 'gun' }[btn];
      return fix ? { type: 'fix', sys: fix } : null;
    },
    padPoll: function (pad, v, slot) {
      if (!v || v.phase === 'over') return null;
      const held = function (b) { return pad.held.indexOf(b) !== -1; };
      let x = dz(pad.stick.x);
      let y = dz(pad.stick.y);
      if (!x && !y) {
        x = (held('RIGHT') ? 1 : 0) - (held('LEFT') ? 1 : 0);
        y = (held('DOWN') ? 1 : 0) - (held('UP') ? 1 : 0);
      }
      const move = { type: 'move', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
      if (slot === v.gunner) move.fire = held('RT') || held('A');
      return move;
    },
    mount: function (el) {
      const css = getComputedStyle(document.documentElement);
      colors = [css.getPropertyValue('--p1').trim() || colors[0], css.getPropertyValue('--p2').trim() || colors[1]];
      root = document.createElement('div');
      root.className = 'sc-host';
      root.innerHTML = '<div class="sc-top"></div><div class="sc-arena"><canvas></canvas><div class="sc-overlay"></div></div>';
      el.appendChild(root);
      top = root.querySelector('.sc-top');
      arena = root.querySelector('.sc-arena');
      canvas = root.querySelector('canvas');
      overlay = root.querySelector('.sc-overlay');
      raf = requestAnimationFrame(draw);
    },
    update: function (v) {
      view = v;
      viewAt = performance.now();
      renderTop(v);
      renderOverlay(v);
    },
    unmount: function () {
      cancelAnimationFrame(raf);
      root = top = arena = canvas = overlay = view = null;
      topKey = overlayKey = '';
      draw.heading = null;
    },
  });
})();
