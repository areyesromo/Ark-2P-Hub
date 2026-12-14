// Table Football on the TV, in 3D with three.js: the table from above its long side, Player 1's goal
// on the left. The rods slide and the men swing their feet from the view (eased between the ~30
// views a second, the ball run on from its speed). Controllers play from here: the left stick slides
// the back rod, the right stick the front one (no right stick: the left one slides both), LB / LT kick
// the back rod, RB / RT the front, A both.
(function () {
  Ark.loadCss('/games/table-football/style.css');
  const esc = Ark.escapeHtml;
  const S = 0.1; // metres a table unit
  const ROD_H = 0.106; // the rods' height above the pitch
  const DEADZONE = 0.18;

  let THREE = null;
  let threeReady = null;
  function loadThree() {
    if (!threeReady) threeReady = Promise.all([import('/vendor/three/three.module.min.js'), Ark.loadScript('/shared/hd3d.js')]).then(function (m) { THREE = m[0]; });
    return threeReady;
  }

  let root = null;
  let els = null;
  let view = null;
  let viewAt = 0;
  let gl = null;
  let raf = 0;
  let fit = null;
  let colors = ['#22d3ee', '#f472b6'];
  let hudKey = '';
  let glFailed = false;
  let lastFrame = 0;

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  // Table units (x along, y across, y growing towards you) to the scene.
  function wx(x) { return (x - view.field.w / 2) * S; }
  function wz(y) { return (y - view.field.h / 2) * S; }

  // ---- the scene ----

  function mat(color, opts) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.6 }, opts || {}));
  }

  /** The pitch: stripes of green, the halfway line and circle, the goal boxes. */
  function pitchTexture(f) {
    const k = 64;
    const c = document.createElement('canvas');
    c.width = f.w * k;
    c.height = f.h * k;
    const g = c.getContext('2d');
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i % 2 ? '#15803d' : '#16a34a';
      g.fillRect((i * c.width) / 12, 0, c.width / 12 + 1, c.height);
    }
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 5;
    g.strokeRect(4, 4, c.width - 8, c.height - 8);
    g.beginPath();
    g.moveTo(c.width / 2, 0);
    g.lineTo(c.width / 2, c.height);
    g.stroke();
    g.beginPath();
    g.arc(c.width / 2, c.height / 2, 1.1 * k, 0, Math.PI * 2);
    g.stroke();
    const boxH = (f.goalH + 1.4) * k;
    g.strokeRect(4, (c.height - boxH) / 2, 1 * k, boxH);
    g.strokeRect(c.width - 4 - 1 * k, (c.height - boxH) / 2, 1 * k, boxH);
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(c.width / 2, c.height / 2, 7, 0, Math.PI * 2);
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  /** One man: head, shirt in his player's colour, shorts and a boot, hung from the rod. */
  function buildMan(slot) {
    const man = new THREE.Group();
    const shirt = mat(colors[slot], { roughness: 0.45 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.05, 0.046), shirt);
    body.position.y = -0.005;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.017, 16, 12), mat(0xf1c27d, { roughness: 0.5 }));
    head.position.y = 0.036;
    const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 0.046), mat(slot === 0 ? 0x0f172a : 0xf8fafc));
    shorts.position.y = -0.041;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.03), shirt);
    leg.position.y = -0.066;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.032), mat(0x111827));
    boot.position.set(0, -0.079, 0);
    [body, head, shorts, leg, boot].forEach(function (m) {
      m.castShadow = true;
      man.add(m);
    });
    return man;
  }

  /** A rod: the steel bar across the table, its men, and the handle on its owner's side. */
  function buildRod(scene, r) {
    const f = view.field;
    const group = new THREE.Group();
    group.position.set(wx(r.x), ROD_H, 0);
    const len = f.h * S + 0.5;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, len, 12), mat(0xd1d5db, { roughness: 0.25, metalness: 0.9 }));
    bar.rotation.x = Math.PI / 2;
    bar.castShadow = true;
    group.add(bar);
    const side = r.slot === 0 ? 1 : -1; // Player 1's handles on your side, Player 2's on the far side
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.1, 16), mat(0x1f2937, { roughness: 0.7 }));
    handle.rotation.x = Math.PI / 2;
    handle.position.z = side * (len / 2 - 0.05);
    group.add(handle);
    const mid = r.men.length ? (r.men[0] + r.men[r.men.length - 1]) / 2 : 0;
    const men = r.men.map(function (y) {
      const man = buildMan(r.slot);
      man.scale.setScalar(1.3);
      man.position.z = (y - mid) * S;
      group.add(man);
      return man;
    });
    scene.add(group);
    return { group: group, men: men, z: 0, swing: 0, toward: r.slot === 0 ? 1 : -1, mid: mid };
  }

  function buildTable(scene) {
    const f = view.field;
    const W = f.w * S;
    const H = f.h * S;
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: pitchTexture(f), roughness: 0.85 }));
    pitch.rotation.x = -Math.PI / 2;
    pitch.receiveShadow = true;
    scene.add(pitch);
    // The cabinet: a wooden box round the pitch, with the goal mouths cut in the ends.
    const wood = mat(0x7c4a21, { roughness: 0.55 });
    const wallH = 0.12;
    const t = 0.04;
    [-1, 1].forEach(function (s) {
      const long = new THREE.Mesh(new THREE.BoxGeometry(W + 2 * t, wallH, t), wood);
      long.position.set(0, wallH / 2 - 0.02, s * (H / 2 + t / 2));
      long.castShadow = long.receiveShadow = true;
      scene.add(long);
      const endLen = (H - f.goalH * S) / 2;
      [-1, 1].forEach(function (e) {
        const end = new THREE.Mesh(new THREE.BoxGeometry(t, wallH, endLen), wood);
        end.position.set(s * (W / 2 + t / 2), wallH / 2 - 0.02, e * (H / 2 - endLen / 2));
        end.castShadow = end.receiveShadow = true;
        scene.add(end);
      });
      // The goal behind its mouth, lit in the colour of the player defending it.
      const slot = s < 0 ? 0 : 1;
      const goal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, f.goalH * S), mat(0x020617, { emissive: colors[slot], emissiveIntensity: 0.25 }));
      goal.position.set(s * (W / 2 + 0.03), 0.015, 0);
      scene.add(goal);
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 0.06, H + 0.2), mat(0x3f2a14, { roughness: 0.7 }));
    base.position.y = -0.05;
    base.receiveShadow = true;
    scene.add(base);
    // The legs down to the floor.
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (p) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.8, 0.07), mat(0x3f2a14));
      leg.position.set(p[0] * (W / 2 + 0.03), -0.48, p[1] * (H / 2 + 0.03));
      scene.add(leg);
    });
  }

  function setupGl() {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x111827);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    els.arena.insertBefore(renderer.domElement, els.arena.firstChild);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.05, 30);
    camera.position.set(0, 1.12, 0.78);
    camera.lookAt(0, -0.02, 0.04);
    scene.add(new THREE.HemisphereLight(0xfffbeb, 0x1f2937, 0.85));
    const lamp = new THREE.SpotLight(0xfff1d6, 15, 4, 0.75, 0.5, 1.6);
    lamp.position.set(0.15, 1.4, 0.25);
    lamp.target.position.set(0, 0, 0);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.bias = -0.0004;
    scene.add(lamp, lamp.target);
    const fill = new THREE.DirectionalLight(0xffffff, 0.6);
    fill.position.set(-1, 2, 2);
    scene.add(fill);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), mat(0x292524, { roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.88;
    floor.receiveShadow = true;
    scene.add(floor);
    buildTable(scene);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(view.field.ballR * S, 24, 16), mat(0xfafaf9, { roughness: 0.3 }));
    ball.castShadow = true;
    scene.add(ball);
    gl = { renderer: renderer, scene: scene, camera: camera, rods: view.rods.map(function (r) { return buildRod(scene, r); }), ball: ball, shown: null };
  }

  /** The scene, once the 3D engine and the first view (the table's sizes) are both here. */
  function tryGl() {
    if (gl || glFailed || !THREE || !view || !els) return;
    try {
      setupGl();
      gl.hd = window.ArkHD.create(THREE, gl.renderer, gl.scene, gl.camera);
      resize();
    } catch (e) {
      glFailed = true;
      els.err.textContent = '3D isn\'t available: this browser couldn\'t start WebGL.';
      els.err.classList.remove('hidden');
    }
  }

  /** Where the ball is now: run on from the last view at its speed (for a frame or two), eased. */
  function ballNow() {
    const b = view.ball;
    const f = view.field;
    const dt = view.phase === 'play' ? Math.min(0.07, (performance.now() - viewAt) / 1000) : 0;
    const p = { x: b.x + b.vx * dt, y: Math.max(f.ballR, Math.min(f.h - f.ballR, b.y + b.vy * dt)) };
    const s = gl.shown;
    // A big jump (a goal, a serve) is shown at once; otherwise it closes in quickly.
    if (!s || Math.hypot(p.x - s.x, p.y - s.y) > 1.5) gl.shown = p;
    else gl.shown = { x: s.x + (p.x - s.x) * 0.6, y: s.y + (p.y - s.y) * 0.6 };
    return gl.shown;
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!gl || !view) return;
    const t = performance.now();
    const dt = Math.min(0.1, (t - (lastFrame || t)) / 1000);
    lastFrame = t;
    view.rods.forEach(function (r, i) {
      const rod = gl.rods[i];
      const mid = (r.men[0] + r.men[r.men.length - 1]) / 2;
      const z = wz(mid);
      rod.z += (z - rod.z) * Math.min(1, dt * 22);
      rod.group.position.z = rod.z;
      const aim = r.kicking ? rod.toward * 1.05 : 0;
      rod.swing += (aim - rod.swing) * Math.min(1, dt * (r.kicking ? 40 : 9));
      rod.men.forEach(function (m) { m.rotation.z = -rod.swing; });
    });
    const b = ballNow();
    const inGoal = b.x < 0 || b.x > view.field.w;
    gl.ball.position.set(wx(b.x), view.field.ballR * S - (inGoal ? 0.02 : 0), wz(b.y));
    gl.hd.render();
  }

  function resize() {
    if (!gl || !els) return;
    const r = els.arena.getBoundingClientRect();
    const W = Math.max(1, Math.floor(r.width));
    const H = Math.max(1, Math.floor(r.height));
    gl.renderer.setSize(W, H);
    gl.hd.setSize(W, H);
    gl.camera.aspect = W / H;
    // Narrow screens: pull back so the whole table stays in shot.
    const want = 1.55 / Math.min(W / H, 1.6);
    gl.camera.position.set(0, 1.12 * want, 0.78 * want);
    gl.camera.lookAt(0, -0.02, 0.04);
    gl.camera.updateProjectionMatrix();
  }

  // ---- the scoreboard ----

  function render(v) {
    view = v;
    viewAt = performance.now();
    if (!els) return;
    tryGl();
    const key = JSON.stringify([v.phase, v.scores, v.countdown, v.winner, v.lastScorer]);
    if (key === hudKey) return;
    hudKey = key;
    els.hud.innerHTML =
      '<div class="scoreboard"><span>' + nameOf(v, 0) + '</span><b>' + v.scores[0] + ' – ' + v.scores[1] + '</b><span>' + nameOf(v, 1) + '</span></div>' +
      '<div class="muted tf-first">First to ' + v.winScore + '</div>';
    let say = '';
    if (v.phase === 'countdown') say = v.countdown > 0 ? 'Kick-off in ' + v.countdown + '…' : '';
    else if (v.phase === 'goal') say = '<span class="tf-goal p' + (v.lastScorer + 1) + '-text">GOAL!</span> ' + nameOf(v, v.lastScorer);
    else if (v.phase === 'over') say = '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins! 🏆</span> <small class="muted">Rematch from a phone or with A</small>';
    els.say.innerHTML = say;
  }

  // ---- controllers ----

  function axis(v) {
    return Math.abs(v) < DEADZONE ? 0 : Math.round(v * 20) / 20;
  }

  function padPoll(raw, v) {
    if (v.phase === 'over') return null;
    const back = axis(raw.stick.y);
    const right = axis(raw.stick2 ? raw.stick2.y : 0);
    return { type: 'axis', back: back, front: right || back };
  }

  const KICKS = { LB: 'back', LT: 'back', X: 'back', RB: 'front', RT: 'front', Y: 'front', B: 'front', A: 'both' };

  Ark.register('host', 'table-football', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'play' && prev.phase === 'countdown') return ['go'];
      if (v.phase === 'goal' && prev.phase !== 'goal') return ['point'];
      const out = [];
      const kicked = v.rods.some(function (r, i) { return r.kicking && prev.rods[i] && !prev.rods[i].kicking; });
      if (kicked) out.push('knock');
      if (Math.sign(v.ball.vx) !== Math.sign(prev.ball.vx) && Math.abs(v.ball.vx) > 6 && v.phase === 'play') out.push('puck');
      return out;
    },
    padHint: 'Left stick slides the back rod, right stick the front · LB back kick · RB front kick · A both',
    padPoll: padPoll,
    pad: function (btn, v) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      return KICKS[btn] ? { type: 'kick', rod: KICKS[btn] } : null;
    },
    mount: function (el) {
      const css = getComputedStyle(document.documentElement);
      colors = [css.getPropertyValue('--p1').trim() || '#22d3ee', css.getPropertyValue('--p2').trim() || '#f472b6'];
      root = document.createElement('div');
      root.className = 'tf-host';
      root.innerHTML = '<div class="tf-hud"></div><div class="tf-arena"><div class="tf-say"></div><div class="tf-err hidden"></div></div>';
      el.appendChild(root);
      els = { arena: root.querySelector('.tf-arena'), hud: root.querySelector('.tf-hud'), say: root.querySelector('.tf-say'), err: root.querySelector('.tf-err') };
      const mounted = root;
      loadThree().then(function () {
        if (root === mounted) tryGl();
      }).catch(function () {
        if (!els) return;
        els.err.textContent = 'Couldn\'t load the 3D engine.';
        els.err.classList.remove('hidden');
      });
      if (window.ResizeObserver) {
        fit = new ResizeObserver(resize);
        fit.observe(els.arena);
      } else window.addEventListener('resize', resize);
      if (view) render(view);
      raf = requestAnimationFrame(frame);
    },
    update: render,
    unmount: function () {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      if (fit) fit.disconnect();
      fit = null;
      if (gl) {
        gl.scene.traverse(function (o) {
          if (o.geometry) o.geometry.dispose();
          if (o.material && o.material.map) o.material.map.dispose();
          if (o.material) o.material.dispose();
        });
        if (gl.hd) gl.hd.dispose();
        gl.renderer.dispose();
        if (gl.renderer.forceContextLoss) gl.renderer.forceContextLoss();
      }
      gl = null;
      root = els = view = null;
      hudKey = '';
      glFailed = false;
      lastFrame = 0;
    },
  });
})();
