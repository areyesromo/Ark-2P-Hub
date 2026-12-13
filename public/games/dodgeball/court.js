// Dodgeball's court, drawn on a canvas for the TV and the phones (server/games/dodgeball.js).
// window.ArkDodge.create(canvas, { ring }) -> { set(view), draw(now) }
//   ring: circle the phone's own player
// Views come ~30 a second; between them the ball and players are carried on a little (the ball by
// its speed, the players eased towards where they were last seen).
(function () {
  const FLOOR = '#c98b4f'; // (a sports hall's wooden floor: the colours are the court itself)
  const FLOOR_2 = '#bf8146';
  const LINE = '#fdf6e3';
  const BALL = '#ef4444';

  function create(canvas, opts) {
    opts = opts || {};
    const g = canvas.getContext('2d');
    const css = getComputedStyle(document.documentElement);
    const colours = [css.getPropertyValue('--p1').trim() || '#22d3ee', css.getPropertyValue('--p2').trim() || '#f472b6'];
    let view = null;
    let gotAt = 0;
    let shown = null; // where each player is drawn (eased)

    function set(v) {
      if (!view || v.round !== view.round) shown = null;
      view = v;
      gotAt = performance.now();
    }

    function fit() {
      const box = canvas.parentElement.getBoundingClientRect();
      if (!view || !box.width || !box.height) return null;
      const f = view.field;
      const scale = Math.min(box.width / f.w, box.height / f.h);
      const w = Math.floor(f.w * scale);
      const h = Math.floor(f.h * scale);
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = w + 'px';
        canvas.style.height = h + 'px';
      }
      return (scale * canvas.width) / w;
    }

    function draw(now) {
      const k = fit();
      if (!k) return;
      const v = view;
      const f = v.field;
      const W = canvas.width;
      const H = canvas.height;
      // The floor (boards), the outer lines and the centre line.
      for (let i = 0; i < 12; i++) {
        g.fillStyle = i % 2 ? FLOOR : FLOOR_2;
        g.fillRect(0, (i * H) / 12, W, H / 12 + 1);
      }
      g.strokeStyle = LINE;
      g.lineWidth = k * 0.08;
      g.strokeRect(k * 0.04, k * 0.04, W - k * 0.08, H - k * 0.08);
      g.beginPath();
      g.moveTo(W / 2, 0);
      g.lineTo(W / 2, H);
      g.stroke();
      g.beginPath();
      g.arc(W / 2, H / 2, k * 1.2, 0, Math.PI * 2);
      g.stroke();
      // (each half tinted faintly in its player's colour)
      g.globalAlpha = 0.08;
      g.fillStyle = colours[0];
      g.fillRect(0, 0, W / 2, H);
      g.fillStyle = colours[1];
      g.fillRect(W / 2, 0, W / 2, H);
      g.globalAlpha = 1;

      const dt = Math.min(0.12, (now - gotAt) / 1000);
      if (!shown) shown = v.dodgers.map(function (d) { return { x: d.x, y: d.y }; });
      v.dodgers.forEach(function (d, i) {
        shown[i].x += (d.x - shown[i].x) * 0.5;
        shown[i].y += (d.y - shown[i].y) * 0.5;
      });

      // The ball's shadow first, then the players, then the ball (it flies over them).
      const ball = v.ball;
      let bx = ball.x;
      let by = ball.y;
      if (ball.state === 'held' && ball.owner !== null) {
        bx = shown[ball.owner].x + (ball.owner === 0 ? 0.5 : -0.5);
        by = shown[ball.owner].y;
      } else if (v.phase === 'play') {
        bx += ball.vx * dt;
        by += ball.vy * dt;
      }

      // Where a throw would go, for whoever holds the ball.
      if (ball.state === 'held' && ball.owner !== null && v.phase === 'play') {
        const me = shown[ball.owner];
        const foe = shown[1 - ball.owner];
        const base = Math.atan2(foe.y - me.y, foe.x - me.x);
        const a = base + Math.max(-1, Math.min(1, v.dodgers[ball.owner].aim)) * v.aimBend * (ball.owner === 0 ? 1 : -1);
        g.strokeStyle = colours[ball.owner];
        g.globalAlpha = 0.55;
        g.setLineDash([k * 0.25, k * 0.25]);
        g.lineWidth = k * 0.07;
        g.beginPath();
        g.moveTo(me.x * k, me.y * k);
        g.lineTo((me.x + Math.cos(a) * 3.5) * k, (me.y + Math.sin(a) * 3.5) * k);
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
      }

      v.dodgers.forEach(function (d, i) {
        const x = shown[i].x * k;
        const y = shown[i].y * k;
        const r = f.playerR * k;
        if (d.hurt && Math.floor(now / 90) % 2) return; // (flashing just after a hit)
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.beginPath();
        g.ellipse(x + r * 0.15, y + r * 0.25, r, r * 0.85, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = colours[i];
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = k * 0.06;
        g.strokeStyle = '#0f172a';
        g.stroke();
        // Arms out to catch: a bright ring that shrinks as the catch runs out.
        if (d.catching) {
          g.strokeStyle = '#fef08a';
          g.lineWidth = k * 0.12;
          g.beginPath();
          g.arc(x, y, r + k * 0.28, 0, Math.PI * 2);
          g.stroke();
        }
        if (opts.ring && i === v.you) {
          g.strokeStyle = '#ffffff';
          g.lineWidth = k * 0.05;
          g.setLineDash([k * 0.12, k * 0.1]);
          g.beginPath();
          g.arc(x, y, r + k * 0.5, 0, Math.PI * 2);
          g.stroke();
          g.setLineDash([]);
        }
        // Lives as dots over the head.
        for (let l = 0; l < v.maxLives; l++) {
          g.fillStyle = l < v.lives[i] ? '#fdf6e3' : 'rgba(15,23,42,0.45)';
          g.beginPath();
          g.arc(x + (l - (v.maxLives - 1) / 2) * k * 0.32, y - r - k * 0.3, k * 0.11, 0, Math.PI * 2);
          g.fill();
        }
      });

      const flying = ball.state === 'flying';
      const br = f.ballR * k * (flying ? 1.15 : 1);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.beginPath();
      g.ellipse(bx * k + (flying ? k * 0.25 : k * 0.06), by * k + (flying ? k * 0.35 : k * 0.08), br, br * 0.7, 0, 0, Math.PI * 2);
      g.fill();
      if (flying) {
        // (a streak behind it)
        g.strokeStyle = 'rgba(239,68,68,0.35)';
        g.lineWidth = br * 1.4;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(bx * k, by * k);
        g.lineTo((bx - ball.vx * 0.06) * k, (by - ball.vy * 0.06) * k);
        g.stroke();
        g.lineCap = 'butt';
      }
      g.fillStyle = BALL;
      g.beginPath();
      g.arc(bx * k, by * k, br, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.beginPath();
      g.arc(bx * k - br * 0.35, by * k - br * 0.35, br * 0.3, 0, Math.PI * 2);
      g.fill();
    }

    return { set: set, draw: draw };
  }

  window.ArkDodge = { create: create };
})();
