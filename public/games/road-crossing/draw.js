// Road Crossing Race's field on a canvas, for the TV and the phones (server/games/road-crossing.js).
// The lanes run on by the clock between updates; the frogs are in their players' colours.
(function () {
  // The scene's colours are the place itself: grass, road, river, logs, cars.
  const CARS = ['#ef4444', '#facc15', '#a855f7', '#f97316', '#e2e8f0']; // (none in the players' colours)
  const MAX_EXTRAPOLATE_MS = 400;

  function create(canvas, opts) {
    const o = opts || {};
    let view = null;
    let viewAt = 0;
    let colors = null;

    function playerColors() {
      if (colors) return colors;
      const css = getComputedStyle(document.documentElement);
      colors = [css.getPropertyValue('--p1').trim() || '#22d3ee', css.getPropertyValue('--p2').trim() || '#f472b6'];
      return colors;
    }

    function set(v) {
      view = v;
      viewAt = performance.now();
    }

    function positions(v, lane, t) {
      return lane.objs.map(function (x0) {
        const x = (((x0 + lane.dir * lane.speed * t) % v.wrap) + v.wrap) % v.wrap;
        return x - 3;
      });
    }

    function size() {
      const box = canvas.parentElement.getBoundingClientRect();
      const scale = Math.min(box.width / view.w, o.fitHeight ? box.height / view.h : Infinity);
      const dpr = window.devicePixelRatio || 1;
      const w = Math.floor(view.w * scale);
      const h = Math.floor(view.h * scale);
      if (canvas.width !== Math.floor(w * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = w + 'px';
        canvas.style.height = h + 'px';
      }
    }

    function frog(g, x, row, color) {
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(x + 0.5, row + 0.55, 0.36, 0.32, 0, 0, Math.PI * 2);
      g.fill();
      g.fillRect(x + 0.1, row + 0.7, 0.18, 0.18); // legs
      g.fillRect(x + 0.72, row + 0.7, 0.18, 0.18);
      [0.33, 0.67].forEach(function (ex) {
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(x + ex, row + 0.3, 0.11, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#05070f';
        g.beginPath();
        g.arc(x + ex, row + 0.28, 0.05, 0, Math.PI * 2);
        g.fill();
      });
    }

    function draw() {
      if (!view || !view.lanes) return;
      size();
      const v = view;
      const g = canvas.getContext('2d');
      const k = canvas.width / v.w;
      g.setTransform(k, 0, 0, k, 0, 0);
      const live = v.phase === 'play';
      const extra = live ? Math.min(performance.now() - viewAt, MAX_EXTRAPOLATE_MS) / 1000 : 0;
      const t = v.t + extra * (v.pace || 1);

      for (let row = 0; row < v.h; row++) {
        const lane = v.lanes.find(function (l) { return l.row === row; });
        g.fillStyle = !lane ? (row === 0 ? '#166534' : '#15803d') : lane.kind === 'river' ? '#1e3a8a' : '#334155';
        g.fillRect(0, row, v.w, 1);
        if (lane && lane.kind === 'road' && row !== v.h - 2) {
          g.fillStyle = 'rgba(255, 255, 255, 0.35)';
          for (let x = 0.2; x < v.w; x += 1.2) g.fillRect(x, row + 0.97, 0.6, 0.06);
        }
      }
      // The start spots, ringed in each player's colour.
      const cols = playerColors();
      (v.starts || []).forEach(function (x, slot) {
        g.strokeStyle = cols[slot];
        g.globalAlpha = 0.5;
        g.lineWidth = 0.06;
        g.strokeRect(x + 0.1, v.h - 0.9, 0.8, 0.8);
        g.globalAlpha = 1;
      });
      // Lily pads along the far bank, where the frogs are headed.
      g.fillStyle = '#4ade80';
      for (let x = 1; x < v.w; x += 3) {
        g.beginPath();
        g.arc(x + 0.5, 0.5, 0.3, 0.3, Math.PI * 2 - 0.3);
        g.lineTo(x + 0.5, 0.5);
        g.fill();
      }

      v.lanes.forEach(function (lane, i) {
        positions(v, lane, t).forEach(function (x, j) {
          if (lane.kind === 'river') {
            g.fillStyle = '#92400e';
            g.fillRect(x + 0.05, lane.row + 0.15, lane.len - 0.1, 0.7);
            g.fillStyle = '#b45309';
            g.fillRect(x + 0.15, lane.row + 0.3, lane.len - 0.3, 0.12);
          } else {
            g.fillStyle = CARS[(i + j) % CARS.length];
            g.fillRect(x + 0.08, lane.row + 0.15, lane.len - 0.16, 0.7);
            g.fillStyle = 'rgba(15, 23, 42, 0.7)'; // windscreen, at the front
            const front = lane.dir > 0 ? x + lane.len - 0.45 : x + 0.2;
            g.fillRect(front, lane.row + 0.25, 0.25, 0.5);
          }
        });
      });

      // The frogs: riding a log between views, each moves with it.
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      v.frogs.forEach(function (f, slot) {
        if (f.state === 'dead' && f.death) {
          g.font = '0.9px sans-serif';
          g.fillText(f.death.how === 'water' ? '💦' : '💥', f.death.x + 0.5, f.death.row + 0.55);
          return;
        }
        let fx = f.x;
        const lane = v.lanes.find(function (l) { return l.row === f.row; });
        if (live && lane && lane.kind === 'river') fx += lane.dir * lane.speed * (v.pace || 1) * extra;
        frog(g, fx, f.row, cols[slot]);
        if (o.marks !== false && window.Ark && Ark.drawMark) Ark.drawMark(g, fx + 0.5, f.row - 0.15, 0.55, slot, true); // (1 or 2: not by colour alone)
        if (o.ring && slot === v.you) {
          g.strokeStyle = '#ffffff';
          g.lineWidth = 0.07;
          g.beginPath();
          g.arc(fx + 0.5, f.row + 0.5, 0.62, 0, Math.PI * 2);
          g.stroke();
        }
      });
    }

    return { set: set, draw: draw };
  }

  window.ArkCrossing = { create: create };
})();
