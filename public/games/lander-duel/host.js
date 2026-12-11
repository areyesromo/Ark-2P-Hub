// Lander Duel on the TV (server/games/lander-duel.js): the ground, the pad and both landers on a
// canvas. Views come ~30 times a second; between them each lander is carried on along its speed
// (a little way). The two fly through each other, so each is drawn a touch see-through.
(function () {
  Ark.loadCss('/games/lander-duel/style.css');
  const esc = Ark.escapeHtml;
  const DEADZONE = 0.2;
  const THRUST_BUTTONS = ['A', 'RT', 'B', 'UP'];
  const MAX_EXTRAPOLATE_MS = 50;
  // Safe touchdown (as on the server): slower than this down and across, and this upright.
  const SAFE = { vy: 1.1, vx: 0.6, tilt: 0.3 };
  // Fixed star field (field units), the same every time.
  const STARS = [];
  for (let i = 0; i < 80; i++) STARS.push([((i * 7919) % 1600) / 100, ((i * 104729) % 700) / 100, (i % 3) * 0.012 + 0.012]);
  // Each world's sky and ground (the colour is the place itself).
  const LOOKS = {
    'The Moon': { sky: ['#02040c', '#0b1226'], ground: ['#9ca3af', '#4b5563'] },
    Mars: { sky: ['#1c0a06', '#4a1d10'], ground: ['#c2410c', '#7c2d12'] },
    Titan: { sky: ['#1a1405', '#5a4510'], ground: ['#a16207', '#57400c'] },
    Mercury: { sky: ['#030303', '#141414'], ground: ['#78716c', '#3f3a36'] },
    Io: { sky: ['#0a0a02', '#2b2a06'], ground: ['#facc15', '#a16207'] },
  };

  let root = null;
  let board = null;
  let stats = null;
  let arena = null;
  let canvas = null;
  let overlay = null;
  let raf = null;
  let view = null;
  let viewAt = 0;
  let overlayKey = '';
  let boardKey = '';
  let statsKey = '';
  let colors = null;
  let frames = 0;

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  /** How a lander's round ended, in a few words. */
  function outcome(l) {
    if (l.state === 'landed') return '🟢 Landed · ' + l.score;
    if (l.state === 'lost') return '⏱️ Still flying';
    if (!l.hit) return '💥 Crashed';
    if (!l.hit.onPad) return '💥 Missed the pad';
    if (l.hit.vy > SAFE.vy) return '💥 Too fast down';
    if (Math.abs(l.hit.vx) > SAFE.vx) return '💥 Sliding sideways';
    return '💥 Not upright';
  }

  function renderOverlay(v) {
    let big = '';
    let sub = '';
    const r = v.result;
    if (v.phase === 'countdown') {
      big = String(v.countdown || '');
      sub = 'Round ' + v.round + ' · ' + esc(v.world) + ' · gravity ' + v.gravity + (Math.abs(v.wind) > 0.05 ? ' · windy' : '');
    } else if (v.phase === 'roundEnd' && r) {
      big = r.scores[0] + ' : ' + r.scores[1];
      sub = nameOf(v, 0) + ' ' + outcome(v.landers[0]) + ' · ' + nameOf(v, 1) + ' ' + outcome(v.landers[1]) + '<br>' +
        (r.winner === null ? 'Nobody takes the round.' : nameOf(v, r.winner) + ' takes the round!');
    } else if (v.phase === 'over') {
      big = '🏆';
      sub = '<span class="ark-result">' + nameOf(v, v.winner) + ' wins <strong>' + v.wins[v.winner] + ' : ' + v.wins[1 - v.winner] +
        '</strong></span><br>Rematch or head back to the lobby from your phones or controllers.';
    }
    const key = big + '|' + sub;
    if (key === overlayKey) return;
    overlayKey = key;
    overlay.innerHTML = big || sub ? '<div class="card"><div class="big">' + big + '</div><div class="sub">' + sub + '</div></div>' : '';
  }

  /** A gauge for each lander (fuel, and its speeds against the safe ones), the wind and the clock. */
  function renderStats(v) {
    const gauge = function (slot) {
      const l = v.landers[slot];
      const ok = function (good) { return good ? 'ok' : 'bad'; };
      return '<div class="ld-gauge p' + (slot + 1) + '">' +
        '<div class="fuel"><i style="width:' + l.fuel + '%"></i></div>' +
        '<div class="reads"><span>⛽ ' + l.fuel + '</span>' +
        '<span class="' + ok(l.vy <= SAFE.vy) + '">↓ ' + Math.max(0, l.vy).toFixed(1) + '</span>' +
        '<span class="' + ok(Math.abs(l.vx) <= SAFE.vx) + '">↔ ' + Math.abs(l.vx).toFixed(1) + '</span>' +
        '<span class="' + ok(Math.abs(l.angle) <= SAFE.tilt) + '">∠ ' + Math.round(Math.abs(l.angle) * 57.3) + '°</span></div></div>';
    };
    const w = v.wind;
    const arrows = Math.abs(w) < 0.05 ? 'calm' : (w < 0 ? '←'.repeat(Math.min(3, Math.ceil(Math.abs(w) / 0.25))) : '→'.repeat(Math.min(3, Math.ceil(Math.abs(w) / 0.25))));
    const t = v.timeLeft === null ? '' : '0:' + String(v.timeLeft).padStart(2, '0');
    const mid = '<div class="mid"><div class="world">' + esc(v.world) + '</div><div class="wind">💨 ' + arrows + '</div><div class="clock">' + t + '</div></div>';
    const key = gauge(0) + mid + gauge(1);
    if (key === statsKey) return;
    statsKey = key;
    stats.innerHTML = key;
  }

  function resize() {
    if (frames++ % 30 && canvas.width) return; // the box rarely changes: measure twice a second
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

  function drawLander(g, l, slot, x, y, r) {
    g.save();
    g.translate(x, y);
    if (l.state === 'crashed') {
      // Scattered bits and a scorch.
      g.fillStyle = 'rgba(0, 0, 0, 0.45)';
      g.beginPath();
      g.ellipse(0, r, r * 1.6, r * 0.35, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = colors[slot];
      for (let i = 0; i < 6; i++) {
        const a = i * 1.7 + slot;
        g.fillRect(Math.cos(a) * r * (0.6 + (i % 3) * 0.4), r * 0.6 - Math.abs(Math.sin(a)) * r * 0.8, r * 0.3, r * 0.2);
      }
      g.restore();
      return;
    }
    g.rotate(l.angle);
    g.globalAlpha = 0.85;
    if (l.thrust) {
      const len = 1.9 + 0.35 * Math.sin(performance.now() / 35 + slot * 2);
      g.fillStyle = '#f97316';
      g.beginPath();
      g.moveTo(-r * 0.4, r * 0.55);
      g.lineTo(0, r * len);
      g.lineTo(r * 0.4, r * 0.55);
      g.fill();
      g.fillStyle = '#fde047';
      g.beginPath();
      g.moveTo(-r * 0.2, r * 0.55);
      g.lineTo(0, r * (len - 0.5));
      g.lineTo(r * 0.2, r * 0.55);
      g.fill();
    }
    // Legs.
    g.strokeStyle = '#e5e7eb';
    g.lineWidth = 0.05;
    g.beginPath();
    g.moveTo(-r * 0.5, r * 0.3);
    g.lineTo(-r * 0.95, r);
    g.moveTo(r * 0.5, r * 0.3);
    g.lineTo(r * 0.95, r);
    g.moveTo(-r * 1.15, r);
    g.lineTo(-r * 0.75, r);
    g.moveTo(r * 0.75, r);
    g.lineTo(r * 1.15, r);
    g.stroke();
    // Body: a capsule with a window.
    g.fillStyle = colors[slot];
    g.shadowColor = colors[slot];
    g.shadowBlur = 14;
    g.beginPath();
    g.moveTo(-r * 0.7, r * 0.45);
    g.lineTo(-r * 0.75, -r * 0.2);
    g.quadraticCurveTo(0, -r * 1.25, r * 0.75, -r * 0.2);
    g.lineTo(r * 0.7, r * 0.45);
    g.closePath();
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    g.lineWidth = 0.035;
    g.stroke();
    g.fillStyle = 'rgba(255, 255, 255, 0.9)';
    g.beginPath();
    g.arc(0, -r * 0.25, r * 0.25, 0, Math.PI * 2);
    g.fill();
    g.restore();
    Ark.drawMark(g, x + (slot ? 0.7 : -0.7) * r, y - r * 2.2, r * 1.1, slot, true); // (1 or 2 above it, apart when they overlap)
  }

  function draw() {
    raf = requestAnimationFrame(draw);
    if (!view) return;
    resize();
    const f = view.field;
    const g = canvas.getContext('2d');
    const k = canvas.width / f.w;
    g.setTransform(k, 0, 0, k, 0, 0);
    const look = LOOKS[view.world] || LOOKS['The Moon'];
    const sky = g.createLinearGradient(0, 0, 0, f.h);
    sky.addColorStop(0, look.sky[0]);
    sky.addColorStop(1, look.sky[1]);
    g.fillStyle = sky;
    g.fillRect(0, 0, f.w, f.h);
    g.fillStyle = 'rgba(255, 255, 255, 0.55)';
    STARS.forEach(function (s) { g.fillRect(s[0], s[1], s[2] * 2, s[2] * 2); });

    // The ground.
    const pts = view.ground;
    const step = f.w / (pts.length - 1);
    const land = g.createLinearGradient(0, f.h - 4.5, 0, f.h);
    land.addColorStop(0, look.ground[0]);
    land.addColorStop(1, look.ground[1]);
    g.fillStyle = land;
    g.beginPath();
    g.moveTo(0, f.h);
    pts.forEach(function (y, i) { g.lineTo(i * step, y); });
    g.lineTo(f.w, f.h);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    g.lineWidth = 0.04;
    g.beginPath();
    pts.forEach(function (y, i) { if (i) g.lineTo(i * step, y); else g.moveTo(0, y); });
    g.stroke();

    // The pad, with blinking lights at its ends.
    const p = view.pad;
    g.fillStyle = '#e5e7eb';
    g.fillRect(p.x - p.half, p.y - 0.06, p.half * 2, 0.12);
    g.fillStyle = '#16a34a';
    g.fillRect(p.x - p.half, p.y - 0.06, p.half * 2, 0.04);
    const blink = Math.floor(performance.now() / 500) % 2 ? '#4ade80' : '#14532d';
    g.fillStyle = blink;
    [-1, 1].forEach(function (side) {
      g.beginPath();
      g.arc(p.x + side * p.half, p.y - 0.15, 0.08, 0, Math.PI * 2);
      g.fill();
    });

    const dt = view.phase === 'play' ? Math.min(performance.now() - viewAt, MAX_EXTRAPOLATE_MS) / 1000 : 0;
    const r = view.landerR;
    view.landers.forEach(function (l, slot) {
      const moving = l.state === 'flying';
      drawLander(g, l, slot, l.x + (moving ? l.vx * dt : 0), l.y + (moving ? l.vy * dt : 0), r);
    });
  }

  Ark.register('host', 'lander-duel', {
    sounds: function (prev, v) {
      const out = [];
      if (prev.phase === 'countdown' && v.phase === 'countdown' && v.countdown !== prev.countdown) out.push('tick');
      if (prev.phase !== 'play' && v.phase === 'play') out.push('go');
      if (!prev.landers || prev.round !== v.round) return out;
      v.landers.forEach(function (l, i) {
        const was = prev.landers[i].state;
        if (was === 'flying' && l.state === 'landed') out.push('lock');
        if (was === 'flying' && l.state === 'crashed') out.push('crash');
      });
      if (prev.phase !== 'over' && v.phase === 'over') out.push('fanfare');
      else if (prev.phase === 'play' && v.phase === 'roundEnd' && v.result && v.result.winner !== null) out.push('point');
      return out;
    },
    padHint: 'Stick or D-pad ◀ ▶ turn · A, B, RT or ▲ fires the engine · A: rematch at the end',
    pad: function (btn, v) {
      return v.phase === 'over' && (btn === 'A' || btn === 'START') ? { type: 'rematch' } : null;
    },
    // Held, not pressed: the stick (or D-pad) turns, and any of the thrust buttons, or the stick
    // pushed up, fires the engine. The hub only sends it when it changes.
    padPoll: function (pad, v) {
      if (v.phase === 'over') return null;
      const held = function (b) { return pad.held.indexOf(b) !== -1; };
      const sx = pad.stick.x;
      let turn = Math.abs(sx) < DEADZONE ? 0 : (sx - Math.sign(sx) * DEADZONE) / (1 - DEADZONE);
      if (!turn) turn = (held('RIGHT') ? 1 : 0) - (held('LEFT') ? 1 : 0);
      const thrust = THRUST_BUTTONS.some(held) || pad.stick.y < -0.6;
      return { type: 'controls', turn: Math.round(turn * 10) / 10, thrust: thrust };
    },
    mount: function (el) {
      const css = getComputedStyle(document.documentElement);
      colors = [css.getPropertyValue('--p1').trim() || '#22d3ee', css.getPropertyValue('--p2').trim() || '#f472b6'];
      root = document.createElement('div');
      root.className = 'ld-host';
      root.innerHTML = '<div class="ld-board"></div><div class="ld-stats"></div><div class="ld-arena"><canvas></canvas><div class="ld-overlay"></div></div>';
      el.appendChild(root);
      board = root.querySelector('.ld-board');
      stats = root.querySelector('.ld-stats');
      arena = root.querySelector('.ld-arena');
      canvas = root.querySelector('canvas');
      overlay = root.querySelector('.ld-overlay');
      raf = requestAnimationFrame(draw);
    },
    update: function (v) {
      view = v;
      viewAt = performance.now();
      const key = v.wins.join(':') + v.round + v.players.map(function (p) { return p.name; }).join('|');
      if (key !== boardKey) {
        boardKey = key;
        board.innerHTML = Ark.scoreboardHtml(v.players, v.wins, v.toWin, v.round);
      }
      renderStats(v);
      renderOverlay(v);
    },
    unmount: function () {
      cancelAnimationFrame(raf);
      root = board = stats = arena = canvas = overlay = view = null;
      overlayKey = boardKey = statsKey = '';
    },
  });
})();
