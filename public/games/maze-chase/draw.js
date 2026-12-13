// Maze Chase's maze on a canvas, for the TV and the phones (server/games/maze-chase.js): neon walls,
// the dots, and the runner and ghost gliding from cell to cell between updates.
(function () {
  const STEP = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const ANGLE = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };
  const WALL = '#3b5bfd';
  const DOT = '#fde68a';
  const SCARED = '#1d4ed8';

  function create(canvas, opts) {
    const o = opts || {};
    let view = null;
    let colors = null;
    let wallKey = '';
    let walls = null; // the walls drawn once onto their own canvas
    const glide = { runner: null, ghost: null };

    function playerColors() {
      if (colors) return colors;
      const css = getComputedStyle(document.documentElement);
      colors = [css.getPropertyValue('--p1').trim() || '#22d3ee', css.getPropertyValue('--p2').trim() || '#f472b6'];
      return colors;
    }

    /** A new view: each mover glides from where it's drawn now to its new cell. */
    function set(v) {
      const now = performance.now();
      ['runner', 'ghost'].forEach(function (who) {
        const m = v[who];
        const g = glide[who];
        const fresh = !g || !view || v.round !== view.round;
        const at = g ? position(who, now) : [m.x, m.y];
        const far = Math.abs(at[0] - m.x) + Math.abs(at[1] - m.y) > 1.5; // (through the tunnel)
        if (fresh || far) glide[who] = { from: [m.x, m.y], to: [m.x, m.y], at: now, ms: 1 };
        else if (g.to[0] !== m.x || g.to[1] !== m.y) glide[who] = { from: at, to: [m.x, m.y], at: now, ms: 1000 / Math.max(1, m.speed || 7) };
      });
      view = v;
    }

    function position(who, now) {
      const g = glide[who];
      const t = Math.min(1, (now - g.at) / g.ms);
      return [g.from[0] + (g.to[0] - g.from[0]) * t, g.from[1] + (g.to[1] - g.from[1]) * t];
    }

    function size() {
      const box = canvas.parentElement.getBoundingClientRect();
      const w = view.maze[0].length;
      const h = view.maze.length;
      const cell = Math.max(4, Math.floor(Math.min(box.width / w, (o.fitHeight ? box.height : Infinity) / h)));
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(w * cell * dpr)) {
        canvas.width = Math.round(w * cell * dpr);
        canvas.height = Math.round(h * cell * dpr);
        canvas.style.width = w * cell + 'px';
        canvas.style.height = h * cell + 'px';
        wallKey = '';
      }
      return canvas.width / w;
    }

    /** Lines between the centres of touching wall cells, glowing. */
    function drawWalls(k) {
      const key = view.maze.join('') + canvas.width;
      if (key === wallKey) return;
      wallKey = key;
      walls = walls || document.createElement('canvas');
      walls.width = canvas.width;
      walls.height = canvas.height;
      const g = walls.getContext('2d');
      const maze = view.maze;
      const wall = function (x, y) { return y >= 0 && y < maze.length && x >= 0 && x < maze[0].length && maze[y][x] === '#'; };
      g.setTransform(k, 0, 0, k, 0, 0);
      g.strokeStyle = g.fillStyle = WALL;
      g.shadowColor = WALL;
      g.shadowBlur = k * 0.5;
      g.lineWidth = 0.32;
      g.lineCap = 'round';
      g.beginPath();
      for (let y = 0; y < maze.length; y++) {
        for (let x = 0; x < maze[0].length; x++) {
          if (!wall(x, y)) continue;
          let joined = false;
          if (wall(x + 1, y)) { g.moveTo(x + 0.5, y + 0.5); g.lineTo(x + 1.5, y + 0.5); joined = true; }
          if (wall(x, y + 1)) { g.moveTo(x + 0.5, y + 0.5); g.lineTo(x + 0.5, y + 1.5); joined = true; }
          if (!joined && !wall(x - 1, y) && !wall(x, y - 1)) g.rect(x + 0.22, y + 0.22, 0.56, 0.56); // (a pillar on its own: a block, not a dot)
        }
      }
      g.stroke();
      g.globalAlpha = 0.35;
      g.fill();
      g.globalAlpha = 1;
    }

    function drawRunner(g, x, y, dir, now, color, moving) {
      const open = moving ? 0.08 + 0.32 * Math.abs(Math.sin(now / 70)) : 0.25;
      const a = ANGLE[dir] || 0;
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(x, y);
      g.arc(x, y, 0.42, a + open, a + Math.PI * 2 - open);
      g.closePath();
      g.fill();
    }

    function drawGhost(g, x, y, dir, state, now, color, scaredMs) {
      const r = 0.42;
      if (state !== 'eyes') {
        const flash = state === 'scared' && scaredMs < 2000 && Math.floor(now / 180) % 2 === 0;
        g.fillStyle = state === 'scared' ? (flash ? '#f8fafc' : SCARED) : color;
        g.beginPath();
        g.arc(x, y - 0.05, r, Math.PI, 0);
        const base = y + 0.4;
        const wave = Math.floor(now / 120) % 2 ? 0.08 : -0.08;
        g.lineTo(x + r, base);
        for (let i = 0; i < 3; i++) {
          const x0 = x + r - (i + 0.5) * ((2 * r) / 3);
          g.lineTo(x0, base - 0.12 + wave);
          g.lineTo(x + r - (i + 1) * ((2 * r) / 3), base);
        }
        g.closePath();
        g.fill();
      }
      if (state === 'scared') {
        g.fillStyle = '#fef3c7';
        g.fillRect(x - 0.18, y - 0.14, 0.09, 0.09);
        g.fillRect(x + 0.09, y - 0.14, 0.09, 0.09);
        return;
      }
      const [dx, dy] = STEP[dir] || [0, 0];
      [-0.15, 0.15].forEach(function (ex) {
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(x + ex, y - 0.1, 0.12, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#1e3a8a';
        g.beginPath();
        g.arc(x + ex + dx * 0.05, y - 0.1 + dy * 0.05, 0.06, 0, Math.PI * 2);
        g.fill();
      });
    }

    function draw(now) {
      if (!view || !view.maze) return;
      const k = size();
      drawWalls(k);
      const g = canvas.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(walls, 0, 0);
      g.setTransform(k, 0, 0, k, 0, 0);
      // Dots, and power pellets that pulse.
      g.fillStyle = DOT;
      const pulse = 0.22 + 0.06 * Math.sin(now / 160);
      view.dots.forEach(function (row, y) {
        for (let x = 0; x < row.length; x++) {
          if (row[x] === '.') g.fillRect(x + 0.42, y + 0.42, 0.16, 0.16);
          else if (row[x] === 'o') {
            g.beginPath();
            g.arc(x + 0.5, y + 0.5, pulse, 0, Math.PI * 2);
            g.fill();
          }
        }
      });
      const cols = playerColors();
      const rs = view.runnerSlot;
      const rp = position('runner', now);
      const gp = position('ghost', now);
      const over = view.phase === 'over';
      if (!over) {
        drawGhost(g, gp[0] + 0.5, gp[1] + 0.5, view.ghost.dir, view.ghost.state, now, cols[1 - rs], view.scaredMs);
        drawRunner(g, rp[0] + 0.5, rp[1] + 0.5, view.runner.dir, now, cols[rs], view.phase === 'play' && view.runner.moving);
        // 1 and 2 above them: not by colour alone.
        if (o.marks !== false && window.Ark && Ark.drawMark) {
          Ark.drawMark(g, rp[0] + 0.5, rp[1] - 0.25, 0.6, rs, true);
          if (view.ghost.state !== 'eyes') Ark.drawMark(g, gp[0] + 0.5, gp[1] - 0.25, 0.6, 1 - rs, true);
        }
        if (o.ring && view.you !== undefined) {
          const mine = view.you === rs ? rp : gp; // (the phone rings its own player)
          g.strokeStyle = '#ffffff';
          g.lineWidth = 0.08;
          g.beginPath();
          g.arc(mine[0] + 0.5, mine[1] + 0.5, 0.7, 0, Math.PI * 2);
          g.stroke();
        }
      }
    }

    return { set: set, draw: draw };
  }

  window.ArkMaze = { create: create };
})();
