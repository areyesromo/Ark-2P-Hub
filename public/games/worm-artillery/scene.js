// Worm Artillery's scene, for the TV and the phones (window.ArkWorms): the sky, the island (redrawn
// only when the ground changes), the sea, the worms with their names and health, the aim, a shell
// flying along the path the server worked out, and the blast.
(function () {
  const WEAPONS = {
    bazooka: { icon: '🚀', name: 'Bazooka', r: 7 },
    grenade: { icon: '💣', name: 'Grenade', r: 7 },
    shotgun: { icon: '🔫', name: 'Shotgun', r: 2 },
    dynamite: { icon: '🧨', name: 'Dynamite', r: 11 },
  };
  const LIST = ['bazooka', 'grenade', 'shotgun', 'dynamite'];

  function colours() {
    const css = getComputedStyle(document.documentElement);
    return [css.getPropertyValue('--p1').trim() || '#22d3ee', css.getPropertyValue('--p2').trim() || '#f472b6'];
  }

  /** A scene on a canvas. `opts.small` draws thinner labels (the phone). */
  function Scene(canvas, opts) {
    this.canvas = canvas;
    this.small = !!(opts && opts.small);
    this.ground = null; // offscreen canvas of the island
    this.groundOf = -1;
    this.shotSeen = 0;
    this.shotAt = 0;
    this.blastAt = 0;
    this.team = colours();
  }

  Scene.prototype.fit = function (v) {
    const c = this.canvas;
    const box = c.parentNode.getBoundingClientRect();
    const ratio = v.w / v.h;
    let w = box.width;
    let h = w / ratio;
    if (h > box.height && box.height > 40) { h = box.height; w = h * ratio; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.max(1, Math.round(w * dpr));
    const ph = Math.max(1, Math.round(h * dpr));
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
      c.style.width = w + 'px';
      c.style.height = h + 'px';
      this.groundOf = -1;
    }
    return c.width / v.w; // pixels a cell
  };

  /** The island, drawn once a change: grass on top, earth below. */
  Scene.prototype.drawGround = function (v, s) {
    const c = this.ground || (this.ground = document.createElement('canvas'));
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    const earth = g.createLinearGradient(0, 0, 0, c.height);
    earth.addColorStop(0, '#8b5a2b');
    earth.addColorStop(1, '#4a2c14');
    g.fillStyle = earth;
    const top = [];
    v.terrain.forEach(function (row, y) {
      for (let k = 0; k < row.length; k += 2) g.fillRect(row[k] * s, y * s, (row[k + 1] - row[k]) * s + 0.5, s + 0.5);
    });
    // Grass on every cell with sky above it.
    g.fillStyle = '#4ade80';
    v.terrain.forEach(function (row, y) {
      const above = y ? v.terrain[y - 1] : [];
      for (let k = 0; k < row.length; k += 2) {
        for (let x = row[k]; x < row[k + 1]; x++) if (!inRuns(above, x)) top.push(x, y);
      }
    });
    for (let i = 0; i < top.length; i += 2) g.fillRect(top[i] * s - 0.5, top[i + 1] * s, s + 1, Math.max(3, s * 1.5));
    this.groundOf = v.ground;
  };

  function inRuns(row, x) {
    for (let k = 0; k < row.length; k += 2) if (x >= row[k] && x < row[k + 1]) return true;
    return false;
  }

  /** Where the shell is now, or null once it has landed. */
  Scene.prototype.shell = function (v, now) {
    if (!v.shot || v.phase !== 'flying') return null;
    if (this.shotSeen !== v.shot.id) {
      this.shotSeen = v.shot.id;
      this.shotAt = now;
    }
    const t = Math.min(1, (now - this.shotAt) / Math.max(1, v.shot.ms));
    const path = v.shot.path;
    const f = t * (path.length - 1);
    const i = Math.floor(f);
    const a = path[i];
    const b = path[Math.min(path.length - 1, i + 1)];
    return { x: a[0] + (b[0] - a[0]) * (f - i), y: a[1] + (b[1] - a[1]) * (f - i), i: i, t: t };
  };

  Scene.prototype.draw = function (v, now, aim) {
    const c = this.canvas;
    const g = c.getContext('2d');
    const s = this.fit(v);
    if (this.groundOf !== v.ground) this.drawGround(v, s);
    // Sky.
    const sky = g.createLinearGradient(0, 0, 0, c.height);
    sky.addColorStop(0, '#0f1d3d');
    sky.addColorStop(1, '#3b5b8c');
    g.fillStyle = sky;
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(this.ground, 0, 0);
    // The sea, with a slow swell.
    const wy = v.water * s;
    g.fillStyle = 'rgba(37, 99, 235, 0.85)';
    g.beginPath();
    g.moveTo(0, c.height);
    for (let x = 0; x <= c.width; x += 8) g.lineTo(x, wy + Math.sin(x / 30 + now / 500) * s * 0.4);
    g.lineTo(c.width, c.height);
    g.fill();
    const fs = Math.max(this.small ? 10 : 14, s * (this.small ? 2.6 : 2.2));
    g.textAlign = 'center';
    g.font = '700 ' + fs + 'px system-ui, sans-serif';
    const self = this;
    // Worms.
    v.worms.forEach(function (w, i) {
      if (!w.alive) return;
      const x = w.x * s + s / 2;
      const y = (w.y + 1) * s;
      const col = self.team[w.team];
      const u = s * 1.35; // worms drawn a little bigger than their cells, to read on the TV
      g.fillStyle = col;
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.lineWidth = Math.max(1, s * 0.3);
      // A body of three blobs and a head.
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        g.arc(x - w.face * (k - 1) * u * 0.8, y - u * (0.7 + k * 0.5), u * (1 - k * 0.08), 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(x + w.face * u * 0.6, y - u * 1.9, u * 0.35, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#000';
      g.beginPath();
      g.arc(x + w.face * u * 0.7, y - u * 1.9, u * 0.17, 0, Math.PI * 2);
      g.fill();
      // Name and health.
      const ty = y - u * 3.4;
      g.fillStyle = 'rgba(0,0,0,0.55)';
      const label = (self.small ? '' : w.name + ' ') + w.hp;
      const tw = g.measureText(label).width + fs * 0.6;
      g.fillRect(x - tw / 2, ty - fs * 0.95, tw, fs * 1.2);
      g.fillStyle = col;
      g.fillText(label, x, ty);
      if (i === v.current && (v.phase === 'aim' || v.phase === 'flying')) {
        // The one to play: a bobbing arrow.
        const by = ty - fs * 1.4 + Math.sin(now / 200) * s * 0.5;
        g.fillStyle = '#fde047';
        g.beginPath();
        g.moveTo(x, by + s * 1.2);
        g.lineTo(x - s, by);
        g.lineTo(x + s, by);
        g.fill();
      }
    });
    // The aim: a dotted line as long as the power.
    const me = v.worms[v.current];
    if (v.phase === 'aim' && me && me.alive) {
      const angle = aim ? aim.angle : v.angle;
      const power = aim ? aim.power : v.power;
      const a = (angle * Math.PI) / 180;
      const ox = me.x * s + s / 2;
      const oy = (me.y - 1) * s;
      const len = s * (4 + power * 0.14);
      g.strokeStyle = '#fde047';
      g.lineWidth = Math.max(2, s * 0.35);
      g.setLineDash([s * 0.8, s * 0.6]);
      g.beginPath();
      g.moveTo(ox, oy);
      g.lineTo(ox + Math.cos(a) * len, oy - Math.sin(a) * len);
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.arc(ox + Math.cos(a) * len, oy - Math.sin(a) * len, s * 0.7, 0, Math.PI * 2);
      g.stroke();
    }
    // The shell and its trail.
    const sh = this.shell(v, now);
    if (sh) {
      const path = v.shot.path;
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = Math.max(1, s * 0.25);
      g.beginPath();
      for (let k = Math.max(0, sh.i - 30); k <= sh.i; k++) {
        if (k === Math.max(0, sh.i - 30)) g.moveTo(path[k][0] * s, path[k][1] * s);
        else g.lineTo(path[k][0] * s, path[k][1] * s);
      }
      g.lineTo(sh.x * s, sh.y * s);
      g.stroke();
      if (v.shot.weapon !== 'shotgun') {
        g.fillStyle = v.shot.weapon === 'dynamite' ? '#ef4444' : v.shot.weapon === 'grenade' ? '#15803d' : '#e5e7eb';
        g.beginPath();
        g.arc(sh.x * s, sh.y * s, s * 0.8, 0, Math.PI * 2);
        g.fill();
      }
    }
    // The blast, then what it did.
    if (v.phase === 'after' && v.shot) {
      if (this.blastOf !== v.shot.id) {
        this.blastOf = v.shot.id;
        this.blastAt = now;
      }
      const t = (now - this.blastAt) / 700;
      if (t < 1 && v.shot.boom) {
        const r = WEAPONS[v.shot.weapon].r * s * (0.6 + t * 0.8);
        const fire = g.createRadialGradient(v.shot.x * s, v.shot.y * s, 0, v.shot.x * s, v.shot.y * s, r);
        fire.addColorStop(0, 'rgba(255,255,200,' + (1 - t) + ')');
        fire.addColorStop(0.5, 'rgba(251,146,60,' + (1 - t) * 0.9 + ')');
        fire.addColorStop(1, 'rgba(239,68,68,0)');
        g.fillStyle = fire;
        g.beginPath();
        g.arc(v.shot.x * s, v.shot.y * s, r, 0, Math.PI * 2);
        g.fill();
      }
      const rise = Math.min(1, (now - this.blastAt) / 1200);
      g.font = '900 ' + fs * 1.4 + 'px system-ui, sans-serif';
      (v.hits || []).forEach(function (h) {
        const w = v.worms[h.worm];
        const x = w.x * s + s / 2;
        const y = Math.min(w.y, v.water) * s - s * (5 + rise * 3);
        g.fillStyle = '#000';
        g.fillText(h.drowned ? '💧' : '−' + h.dmg, x + 2, y + 2);
        g.fillStyle = h.drowned ? '#93c5fd' : '#fca5a5';
        g.fillText(h.drowned ? '💧' : '−' + h.dmg, x, y);
      });
    }
    // The wind, top middle.
    const cx = c.width / 2;
    const wy2 = fs * 1.6;
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(cx - fs * 6, wy2 - fs * 1.1, fs * 12, fs * 1.6);
    g.fillStyle = '#e0f2fe';
    g.font = '700 ' + fs + 'px system-ui, sans-serif';
    g.fillText('Wind', cx, wy2);
    const wl = v.wind * fs * 4.5;
    if (Math.abs(v.wind) > 0.05) {
      g.strokeStyle = '#7dd3fc';
      g.lineWidth = Math.max(2, fs * 0.25);
      const y0 = wy2 + fs * 0.1 - fs * 0.35;
      const x0 = v.wind > 0 ? cx + fs * 1.6 : cx - fs * 1.6;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x0 + wl * 0.8, y0);
      g.lineTo(x0 + wl * 0.8 - Math.sign(wl) * fs * 0.4, y0 - fs * 0.35);
      g.moveTo(x0 + wl * 0.8, y0);
      g.lineTo(x0 + wl * 0.8 - Math.sign(wl) * fs * 0.4, y0 + fs * 0.35);
      g.stroke();
    }
  };

  window.ArkWorms = {
    Scene: Scene,
    WEAPONS: WEAPONS,
    LIST: LIST,
    colours: colours,
    /** The wind in words. */
    wind: function (w) {
      if (Math.abs(w) < 0.05) return 'No wind';
      return (w > 0 ? '→ ' : '← ') + Math.round(Math.abs(w) * 10) + ' wind';
    },
  };
})();
