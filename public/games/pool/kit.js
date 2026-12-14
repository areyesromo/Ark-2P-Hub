// Pool's shared pieces for the TV and the phone (window.ArkPool): the ball colours, a ball's
// picture (wrapped round a sphere on the TV), the aiming line (where the cue ball first touches
// something, the ghost ball there and where the struck ball goes), and the top-down table the
// phone draws. Table units are metres, as the server's (server/games/pool.js).
(function () {
  const COLORS = { 0: '#f8fafc', 1: '#facc15', 2: '#1d4ed8', 3: '#dc2626', 4: '#7c3aed', 5: '#f97316', 6: '#15803d', 7: '#7f1d1d', 8: '#111827' };
  const colorOf = function (n) { return COLORS[n > 8 ? n - 8 : n]; };
  const striped = function (n) { return n >= 9; };

  /** A ball's picture, laid out to wrap round a sphere: colour or stripe, and its number twice. */
  function ballCanvas(n) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = striped(n) ? '#f8fafc' : colorOf(n);
    g.fillRect(0, 0, 256, 128);
    if (striped(n)) {
      g.fillStyle = colorOf(n);
      g.fillRect(0, 34, 256, 60);
    }
    if (n > 0) {
      [64, 192].forEach(function (x) {
        g.fillStyle = '#f8fafc';
        g.beginPath();
        g.ellipse(x, 64, 22, 20, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#111827';
        g.font = 'bold 26px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(n), x, 66);
      });
    } else {
      g.fillStyle = '#dc2626';
      g.beginPath();
      g.arc(64, 64, 6, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  /**
   * The aiming line from the cue ball at `angle`: where it stops (the first ball it would touch, or
   * a cushion), that ball's number (or null), the ghost ball's middle, and the struck ball's way.
   */
  function aimLine(v, angle) {
    const t = v.table;
    const R = t.r;
    const cue = v.balls[0];
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let best = Infinity;
    let hit = null;
    v.balls.forEach(function (b) {
      if (b.n === 0 || b.down) return;
      // Where the moving cue ball's middle comes within 2R of this ball's.
      const fx = b.x - cue.x;
      const fy = b.y - cue.y;
      const along = fx * dx + fy * dy;
      if (along <= 0) return;
      const off2 = fx * fx + fy * fy - along * along;
      const r2 = 4 * R * R;
      if (off2 >= r2) return;
      const d = along - Math.sqrt(r2 - off2);
      if (d < best) {
        best = d;
        hit = b;
      }
    });
    // The cushions.
    const walls = [dx > 0 ? (t.w - R - cue.x) / dx : dx < 0 ? (R - cue.x) / dx : Infinity, dy > 0 ? (t.h - R - cue.y) / dy : dy < 0 ? (R - cue.y) / dy : Infinity];
    const wall = Math.min(walls[0], walls[1]);
    if (wall < best) {
      best = wall;
      hit = null;
    }
    const end = { x: cue.x + dx * best, y: cue.y + dy * best };
    let dir = null;
    if (hit) {
      const nx = hit.x - end.x;
      const ny = hit.y - end.y;
      const l = Math.hypot(nx, ny) || 1;
      dir = { x: nx / l, y: ny / l };
    }
    return { end: end, hit: hit ? hit.n : null, ghost: end, dir: dir };
  }

  /**
   * The phone's table, drawn upright (its foot end at the top). `g` is set so 1 unit is 1 metre on
   * the table (see toCanvas); draws the cloth, rails, pockets, head string, balls and the aim line.
   */
  function drawTable(g, v, opts) {
    const t = v.table;
    const rail = 0.07;
    g.fillStyle = '#5b3416';
    g.fillRect(-rail, -rail, t.w + 2 * rail, t.h + 2 * rail);
    g.fillStyle = '#0f7a4a';
    g.fillRect(0, 0, t.w, t.h);
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = 0.006;
    g.beginPath();
    g.moveTo(v.headX, 0);
    g.lineTo(v.headX, t.h);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.arc(t.w * 0.75, t.h / 2, 0.008, 0, Math.PI * 2);
    g.fill();
    v.pockets.forEach(function (p) {
      g.fillStyle = '#020617';
      g.beginPath();
      g.arc(p.x, p.y, p.r * 0.8, 0, Math.PI * 2);
      g.fill();
    });
    const R = t.r;
    const targets = v.targets || [];
    if (opts && opts.aim !== null && opts.aim !== undefined && v.phase === 'aim') {
      const a = aimLine(v, opts.aim);
      const cue = v.balls[0];
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.lineWidth = 0.008;
      g.setLineDash([0.03, 0.02]);
      g.beginPath();
      g.moveTo(cue.x, cue.y);
      g.lineTo(a.end.x, a.end.y);
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.arc(a.ghost.x, a.ghost.y, R, 0, Math.PI * 2);
      g.stroke();
      if (a.dir) {
        const hb = v.balls.find(function (b) { return b.n === a.hit; });
        g.strokeStyle = targets.indexOf(a.hit) !== -1 ? 'rgba(134,239,172,0.9)' : 'rgba(248,113,113,0.9)';
        g.beginPath();
        g.moveTo(hb.x, hb.y);
        g.lineTo(hb.x + a.dir.x * 0.25, hb.y + a.dir.y * 0.25);
        g.stroke();
      }
    }
    v.balls.forEach(function (b) {
      if (b.down) return;
      g.fillStyle = striped(b.n) ? '#f8fafc' : colorOf(b.n);
      g.beginPath();
      g.arc(b.x, b.y, R, 0, Math.PI * 2);
      g.fill();
      if (striped(b.n)) {
        g.save();
        g.beginPath();
        g.arc(b.x, b.y, R, 0, Math.PI * 2);
        g.clip();
        g.fillStyle = colorOf(b.n);
        g.fillRect(b.x - R * 0.55, b.y - R, R * 1.1, 2 * R);
        g.restore();
      }
      if (v.phase === 'aim' && targets.indexOf(b.n) !== -1) {
        g.strokeStyle = '#86efac';
        g.lineWidth = 0.007;
        g.beginPath();
        g.arc(b.x, b.y, R + 0.008, 0, Math.PI * 2);
        g.stroke();
      }
    });
    if (v.ballInHand && v.phase === 'aim') {
      const cue = v.balls[0];
      g.strokeStyle = '#fde047';
      g.lineWidth = 0.008;
      g.beginPath();
      g.arc(cue.x, cue.y, R + 0.02, 0, Math.PI * 2);
      g.stroke();
    }
  }

  /** A short name for a foul. */
  function foulText(f) {
    return { scratch: 'the cue ball went down', miss: 'no ball hit', wrong: 'the wrong ball hit first', time: 'out of time' }[f] || f;
  }

  window.ArkPool = { COLORS: COLORS, colorOf: colorOf, striped: striped, ballCanvas: ballCanvas, aimLine: aimLine, drawTable: drawTable, foulText: foulText };
})();
