(function () {
  Ark.loadCss('/games/bubbles/style.css');
  Ark.loadCss('/games/bubble-duel/style.css');
  // The bubbles' colours are the bubbles themselves.
  const COLOURS = ['#ef4444', '#3b82f6', '#22c55e', '#facc15', '#a855f7', '#f97316'];
  const SPEED = 38; // how fast a shot flies on screen, units per second
  const AIM_SPEED = 80; // degrees a second while a controller holds left or right
  const esc = Ark.escapeHtml;

  let root = null;
  let raf = null;
  let view = null;
  let lastFrame = 0;
  let statsKey = '';
  // Per board: its canvas, the last shot being shown, the bubbles that just landed, a controller's aim.
  const sides = [0, 1].map(function () { return { canvas: null, arena: null, stats: null, shot: null, shownN: 0, landed: null, landedN: 0, aim: 0, held: 0 }; });

  function centre(parity, rowH, r, c) {
    return { x: c + 0.5 + ((r + parity) % 2 === 1 ? 0.5 : 0), y: r * rowH + 0.5 };
  }

  function bubble(g, x, y, colour, alpha) {
    g.globalAlpha = alpha === undefined ? 1 : alpha;
    g.fillStyle = COLOURS[colour] || '#888';
    g.beginPath();
    g.arc(x, y, 0.47, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255, 255, 255, 0.45)';
    g.beginPath();
    g.arc(x - 0.15, y - 0.15, 0.14, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  }

  function lengthOf(path) {
    let d = 0;
    for (let i = 1; i < path.length; i++) d += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    return d;
  }

  function along(path, d) {
    for (let i = 1; i < path.length; i++) {
      const seg = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
      if (d <= seg) {
        const k = seg ? d / seg : 0;
        return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * k, y: path[i - 1].y + (path[i].y - path[i - 1].y) * k };
      }
      d -= seg;
    }
    return path[path.length - 1];
  }

  function resize(side, f) {
    const box = side.arena.getBoundingClientRect();
    const scale = Math.min(box.width / f.w, box.height / f.h);
    const dpr = window.devicePixelRatio || 1;
    const w = Math.floor(f.w * scale);
    const h = Math.floor(f.h * scale);
    if (w > 0 && side.canvas.width !== Math.floor(w * dpr)) {
      side.canvas.width = Math.floor(w * dpr);
      side.canvas.height = Math.floor(h * dpr);
      side.canvas.style.width = w + 'px';
      side.canvas.style.height = h + 'px';
    }
  }

  function drawBoard(s, now, dt) {
    const v = view;
    const side = sides[s];
    const b = v.boards[s];
    const f = v.field;
    if (side.held && v.phase === 'play') side.aim = Math.max(-v.maxAngle, Math.min(v.maxAngle, side.aim + side.held * AIM_SPEED * dt));
    resize(side, f);
    const g = side.canvas.getContext('2d');
    const k = side.canvas.width / f.w;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, f.w, f.h);
    g.fillStyle = 'rgba(248, 113, 113, 0.35)';
    g.fillRect(0, v.deathRow * v.rowH, f.w, 0.06);

    const shot = side.shot;
    const flying = shot && ((now - shot.at) / 1000) * SPEED < shot.length;
    const atKey = shot && shot.last.at.join(',');
    const landT = side.landed ? (now - side.landed.at) / 1000 : 9;
    const landedKeys = side.landed && landT < 0.6 ? side.landed.cells.map(function (rc) { return rc.join(','); }) : [];
    b.grid.forEach(function (row, r) {
      row.forEach(function (colour, c) {
        if (colour < 0 || (flying && r + ',' + c === atKey)) return;
        const p = centre(b.parity, v.rowH, r, c);
        const fresh = landedKeys.indexOf(r + ',' + c) !== -1;
        // Bubbles sent over drop in from above.
        bubble(g, p.x, fresh ? p.y - (1 - landT / 0.6) * 3 : p.y, colour, fresh ? 0.4 + landT : 1);
      });
    });
    if (shot) {
      const d = ((now - shot.at) / 1000) * SPEED;
      if (d < shot.length) {
        const p = along(shot.last.path, d);
        bubble(g, p.x, p.y, shot.last.colour);
      } else {
        const t = (d - shot.length) / SPEED;
        if (t < 0.8) {
          shot.last.popped.forEach(function (rc) {
            const p = centre(shot.parity, v.rowH, rc[0], rc[1]);
            g.globalAlpha = Math.max(0, 1 - t / 0.3);
            g.strokeStyle = '#fff';
            g.lineWidth = 0.08;
            g.beginPath();
            g.arc(p.x, p.y, 0.47 + t * 1.5, 0, Math.PI * 2);
            g.stroke();
            g.globalAlpha = 1;
          });
          shot.last.dropped.forEach(function (rc) {
            const p = centre(shot.parity, v.rowH, rc[0], rc[1]);
            bubble(g, p.x, p.y + t * t * 30, shot.colours[rc[0] + ',' + rc[1]] || 0, 1 - t / 0.8);
          });
        }
      }
    }
    const L = v.launcher;
    const local = v.players[s] && v.players[s].local;
    const a = ((local ? side.aim : b.aim) * Math.PI) / 180;
    if (v.phase === 'play' || v.phase === 'countdown') {
      g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      g.lineWidth = 0.08;
      g.setLineDash([0.25, 0.25]);
      g.beginPath();
      g.moveTo(L.x, L.y);
      let x = L.x, y = L.y, dx = Math.sin(a), dy = -Math.cos(a), left = 9;
      while (left > 0 && y > 0.5) {
        const toWall = dx > 0 ? (v.cols - 0.5 - x) / dx : dx < 0 ? (0.5 - x) / dx : Infinity;
        const step = Math.min(left, toWall, (y - 0.5) / -dy);
        x += dx * step;
        y += dy * step;
        left -= step;
        g.lineTo(x, y);
        if (step === toWall) dx = -dx;
      }
      g.stroke();
      g.setLineDash([]);
      bubble(g, L.x, L.y, b.current);
      bubble(g, L.x + 1.6, L.y + 0.1, b.next, 0.7);
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!view) return;
    const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0;
    lastFrame = now;
    drawBoard(0, now, dt);
    drawBoard(1, now, dt);
  }

  function render(v) {
    const html = [0, 1].map(function (s) {
      const b = v.boards[s];
      const fire = b.fireMs !== null && b.fireMs < 4000 ? ' · <span class="bad">fires in ' + Math.ceil(b.fireMs / 1000) + '</span>' : '';
      return '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span> <strong>' + v.wins[s] + '</strong>' +
        '<small>⬇ in ' + b.missesLeft + ' · sent ' + b.sent + fire + '</small>';
    });
    let say = 'First to ' + v.toWin + (v.toWin === 1 ? ' round' : ' rounds') + ' · drop bubbles to send them across';
    if (v.phase === 'countdown') say = 'Round ' + v.round + ': get ready…';
    if (v.phase === 'roundOver') say = '<span class="p' + (v.roundWinner + 1) + '-text">' + esc(v.players[v.roundWinner].name) + '</span> takes the round!';
    if (v.phase === 'over') say = v.winner === null ? '<span class="ark-result draw">A draw</span>' : '<span class="ark-result won"><span class="p' + (v.winner + 1) + '-text">' + esc(v.players[v.winner].name) + '</span> wins! 🏆</span> <small class="muted">Rematch from a phone or with A</small>';
    const key = html.join('|') + say;
    if (key === statsKey) return;
    statsKey = key;
    sides[0].stats.innerHTML = html[0];
    sides[1].stats.innerHTML = html[1];
    root.querySelector('.bd-say').innerHTML = say;
  }

  Ark.register('host', 'bubble-duel', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'roundOver' && prev.phase !== 'roundOver') return ['crash'];
      const out = [];
      [0, 1].forEach(function (s) {
        const a = v.boards[s].last;
        const was = prev.boards && prev.boards[s].last;
        if (a && (!was || was.n !== a.n)) out.push(a.dropped.length ? 'boom' : a.popped.length ? 'point' : 'lock');
        const inc = v.boards[s].incoming;
        if (inc && (!prev.boards || !prev.boards[s].incoming || prev.boards[s].incoming.n !== inc.n)) out.push('drop');
      });
      return out;
    },
    padHint: '← → (held) aim · A fires · drop bubbles to send them across',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (v.phase !== 'play') return null;
      if (btn === 'A' || btn === 'RT' || btn === 'UP') return { type: 'shoot', angle: Math.round(sides[slot].aim * 10) / 10 };
      return null;
    },
    padPoll: function (pad, v, slot) {
      if (slot !== 0 && slot !== 1) return null;
      const side = sides[slot];
      const l = pad.held.indexOf('LEFT') !== -1 || pad.stick.x < -0.5;
      const r = pad.held.indexOf('RIGHT') !== -1 || pad.stick.x > 0.5;
      const was = side.held;
      side.held = l === r ? 0 : l ? -1 : 1;
      if (was && !side.held) return { type: 'aim', angle: Math.round(side.aim * 10) / 10 };
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'bd-host';
      root.innerHTML = '<div class="bd-boards">' + [0, 1].map(function (s) {
        return '<div class="bd-side"><div class="bd-stats"></div><div class="bd-arena bubbles-arena"><canvas class="p' + (s + 1) + '"></canvas></div></div>';
      }).join('') + '</div><div class="bd-say"></div>';
      el.appendChild(root);
      root.querySelectorAll('.bd-side').forEach(function (n, s) {
        sides[s].stats = n.querySelector('.bd-stats');
        sides[s].arena = n.querySelector('.bd-arena');
        sides[s].canvas = n.querySelector('canvas');
      });
      raf = requestAnimationFrame(frame);
    },
    update: function (v) {
      const old = view;
      [0, 1].forEach(function (s) {
        const side = sides[s];
        const b = v.boards[s];
        if (b.last && b.last.n !== side.shownN) {
          const ob = old && old.round === v.round ? old.boards[s] : b;
          const colours = {};
          b.last.dropped.forEach(function (rc) { colours[rc[0] + ',' + rc[1]] = ob.grid[rc[0]] ? ob.grid[rc[0]][rc[1]] : 0; });
          side.shot = { last: b.last, at: performance.now(), length: lengthOf(b.last.path), parity: ob.parity, colours: colours };
          side.shownN = b.last.n;
        }
        if (!b.last) { side.shot = null; side.shownN = 0; }
        if (b.incoming && b.incoming.n !== side.landedN) {
          side.landed = { cells: b.incoming.cells, at: performance.now() };
          side.landedN = b.incoming.n;
        }
        if (!b.incoming) { side.landed = null; side.landedN = 0; }
        if (!side.held) side.aim = b.aim;
      });
      view = v;
      render(v);
    },
    unmount: function () {
      cancelAnimationFrame(raf);
      root = view = null;
      statsKey = '';
      sides.forEach(function (s) { s.canvas = s.arena = s.stats = s.shot = s.landed = null; s.shownN = s.landedN = 0; s.held = 0; });
    },
  });
})();
