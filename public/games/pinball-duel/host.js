// Pinball Duel on the TV (server/games/pinball-duel.js): the scoreboard, then the table big below,
// player 1's drain on the left and player 2's on the right, with the countdown and each point over it.
(function () {
  Ark.loadCss('/games/pinball-duel/style.css');
  const esc = Ark.escapeHtml;
  // Controller: left flipper on LB / LT / D-pad left / X, right on RB / RT / D-pad right / B; A flips both.
  const LEFT = ['LB', 'LT', 'LEFT', 'X'];
  const RIGHT = ['RB', 'RT', 'RIGHT', 'B'];

  let root = null;
  let canvas = null;
  let raf = null;
  let view = null;
  let gotAt = 0;
  let colours = null;
  let boardKey = '';
  let overlayKey = '';
  let flashUntil = [0, 0, 0, 0]; // each bumper lights up for a moment when hit
  let lastBumped = 0;

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  function overlay(v) {
    if (v.phase === 'countdown') return '<div class="big">' + v.countdown + '</div><div class="sub">Keep the ball out of your drain: flip it down theirs!</div>';
    if (v.phase === 'serve' && v.lastScorer !== null) return '<div class="sub"><strong>Point to ' + nameOf(v, v.lastScorer) + '!</strong></div>';
    if (v.phase === 'over') return '<div class="big"><span class="ark-result won">' + nameOf(v, v.winner) + ' wins!</span></div><div class="sub">Rematch or head back from your phones.</div>';
    return '';
  }

  function draw(now) {
    raf = requestAnimationFrame(draw);
    const v = view;
    if (!v || !canvas) return;
    const t = v.table;
    const box = canvas.parentElement.getBoundingClientRect();
    const scale = Math.min(box.width / t.w, box.height / t.h);
    const w = Math.floor(t.w * scale);
    const h = Math.floor(t.h * scale);
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
    }
    const k = canvas.width / t.w;
    const g = canvas.getContext('2d');
    // The playfield (a pinball table's own colours), lit brighter towards the middle.
    const grad = g.createLinearGradient(0, 0, canvas.width, 0);
    grad.addColorStop(0, '#0b1230');
    grad.addColorStop(0.5, '#1e1b4b');
    grad.addColorStop(1, '#0b1230');
    g.fillStyle = grad;
    g.fillRect(0, 0, canvas.width, canvas.height);
    // The ridge down the middle (the table slopes away from it both ways) and arrows down each slope.
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.setLineDash([k * 0.3, k * 0.3]);
    g.lineWidth = k * 0.05;
    g.beginPath();
    g.moveTo(canvas.width / 2, 0);
    g.lineTo(canvas.width / 2, canvas.height);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.font = 'bold ' + k * 0.9 + 'px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('‹‹', canvas.width / 2 - k * 4.8, canvas.height / 2);
    g.fillText('››', canvas.width / 2 + k * 4.8, canvas.height / 2);

    // Each drain glows in its owner's colour.
    [0, 1].forEach(function (slot) {
      const x0 = slot === 0 ? 0 : (t.w - t.drainX) * k;
      const dg = g.createLinearGradient(slot === 0 ? 0 : canvas.width, 0, slot === 0 ? t.drainX * k : (t.w - t.drainX) * k, 0);
      dg.addColorStop(0, colours[slot]);
      dg.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.35;
      g.fillStyle = dg;
      g.fillRect(x0, t.h * k * 0.3, t.drainX * k, t.h * k * 0.4);
      g.globalAlpha = 1;
    });

    // Guides.
    g.lineCap = 'round';
    t.ends.forEach(function (end, slot) {
      g.strokeStyle = '#cbd5e1';
      g.lineWidth = t.flipperR * 2 * k;
      end.guides.forEach(function (s) {
        g.beginPath();
        g.moveTo(s[0].x * k, s[0].y * k);
        g.lineTo(s[1].x * k, s[1].y * k);
        g.stroke();
      });
      // Flippers, in the player's colour.
      end.flippers.forEach(function (f, i) {
        const a = v.flippers[slot][i].angle;
        g.strokeStyle = colours[slot];
        g.lineWidth = t.flipperR * 2.4 * k;
        g.beginPath();
        g.moveTo(f.pivot.x * k, f.pivot.y * k);
        g.lineTo((f.pivot.x + Math.cos(a) * t.flipperLen) * k, (f.pivot.y + Math.sin(a) * t.flipperLen) * k);
        g.stroke();
        g.fillStyle = '#f8fafc';
        g.beginPath();
        g.arc(f.pivot.x * k, f.pivot.y * k, t.flipperR * 0.6 * k, 0, Math.PI * 2);
        g.fill();
      });
    });
    g.lineCap = 'butt';

    // Bumpers (they flash when hit).
    t.bumpers.forEach(function (bp, i) {
      const lit = now < flashUntil[i];
      g.fillStyle = lit ? '#fde047' : '#f97316';
      g.shadowColor = lit ? '#fde047' : 'transparent';
      g.shadowBlur = lit ? k * 0.8 : 0;
      g.beginPath();
      g.arc(bp.x * k, bp.y * k, bp.r * k, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = '#fff7ed';
      g.lineWidth = k * 0.07;
      g.stroke();
      g.fillStyle = '#7c2d12';
      g.beginPath();
      g.arc(bp.x * k, bp.y * k, bp.r * 0.45 * k, 0, Math.PI * 2);
      g.fill();
    });

    // The ball (carried on by its speed between views), chrome.
    if (v.ball) {
      const dt = v.phase === 'play' ? Math.min(0.08, (now - gotAt) / 1000) : 0;
      const bx = (v.ball.x + v.ball.vx * dt) * k;
      const by = (v.ball.y + v.ball.vy * dt) * k;
      const r = t.ballR * k;
      const bg = g.createRadialGradient(bx - r * 0.35, by - r * 0.35, r * 0.1, bx, by, r);
      bg.addColorStop(0, '#ffffff');
      bg.addColorStop(0.5, '#cbd5e1');
      bg.addColorStop(1, '#64748b');
      g.fillStyle = bg;
      g.beginPath();
      g.arc(bx, by, r, 0, Math.PI * 2);
      g.fill();
    }
  }

  /** Which bumper the ball is touching (for the flash). */
  function nearestBumper(v) {
    if (!v.ball) return -1;
    let best = -1;
    let bestD = Infinity;
    v.table.bumpers.forEach(function (bp, i) {
      const d = Math.hypot(v.ball.x - bp.x, v.ball.y - bp.y) - bp.r;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return bestD < 0.8 ? best : -1;
  }

  Ark.register('host', 'pinball-duel', {
    // Sound: a flip that hits is a paddle, a bumper a knock, a drain a crash and a point.
    sounds: function (prev, v) {
      const out = [];
      if (v.hits > prev.hits) out.push('paddle');
      if (v.bumped > prev.bumped) out.push('knock');
      if (v.scores[0] + v.scores[1] > prev.scores[0] + prev.scores[1]) out.push('point');
      if (v.phase === 'play' && prev.phase === 'countdown') out.push('go');
      if (v.phase === 'over' && prev.phase !== 'over') out.push('fanfare');
      return out;
    },
    padHint: 'LB / LT (or ◀) left flipper · RB / RT (or ▶) right flipper · A both · A: rematch at the end',
    pad: function (btn, v) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      return null;
    },
    padPoll: function (pad) {
      const held = function (list) { return list.some(function (b) { return pad.held.indexOf(b) !== -1; }); };
      const both = pad.held.indexOf('A') !== -1;
      return { type: 'flippers', left: both || held(LEFT), right: both || held(RIGHT) };
    },
    mount: function (el) {
      const css = getComputedStyle(document.documentElement);
      colours = [css.getPropertyValue('--p1').trim() || '#22d3ee', css.getPropertyValue('--p2').trim() || '#f472b6'];
      root = document.createElement('div');
      root.className = 'pb-host';
      root.innerHTML = '<div class="pb-board"></div><div class="pb-arena"><canvas></canvas><div class="pb-overlay"></div></div>';
      el.appendChild(root);
      canvas = root.querySelector('canvas');
      raf = requestAnimationFrame(draw);
    },
    update: function (v) {
      if (view && v.bumped > lastBumped) {
        const i = nearestBumper(v);
        if (i >= 0) flashUntil[i] = performance.now() + 160;
      }
      lastBumped = v.bumped;
      view = v;
      gotAt = performance.now();
      if (!root) return;
      const bk = v.scores.join(':') + v.players.map(function (p) { return p.name; }).join('|');
      if (bk !== boardKey) {
        boardKey = bk;
        root.querySelector('.pb-board').innerHTML = Ark.scoreboardHtml(v.players, v.scores, v.winScore);
      }
      const ok = overlay(v);
      if (ok !== overlayKey) {
        overlayKey = ok;
        root.querySelector('.pb-overlay').innerHTML = ok;
      }
    },
    unmount: function () {
      cancelAnimationFrame(raf);
      root = canvas = view = null;
      boardKey = overlayKey = '';
      flashUntil = [0, 0, 0, 0];
      lastBumped = 0;
    },
  });
})();
