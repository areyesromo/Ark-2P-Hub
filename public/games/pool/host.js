// Pool on the TV, in 3D with three.js: the table from above its long side, the foot (the rack)
// on the right. Balls roll (and turn as they roll) from the views, eased between them; while a
// player aims, the cue lies along their aim with a line to the first ball it'd touch, the ghost
// ball there and where that ball would go. Over the table: each player's card (their group, racks
// won), the balls left, and what the last shot did. Controllers play from here: the stick turns
// the aim (LB / RB for fine turns), hold A for power and let go to shoot; with the cue ball in
// hand, hold B and the stick moves it.
(function () {
  Ark.loadCss('/games/pool/style.css');
  const kitReady = Ark.loadScript('/games/pool/kit.js');
  const esc = Ark.escapeHtml;
  const METER_MS = 1200;
  const DEADZONE = 0.15;
  const RAIL = 0.09;

  let THREE = null;
  let threeReady = null;
  function loadThree() {
    if (!threeReady) threeReady = Promise.all([import('/vendor/three/three.module.min.js'), Ark.loadScript('/shared/hd3d.js'), kitReady]).then(function (m) { THREE = m[0]; });
    return threeReady;
  }

  let root = null;
  let els = null;
  let view = null;
  let viewAt = 0;
  let gl = null;
  let raf = 0;
  let fit = null;
  let hudKey = '';
  let glFailed = false;
  let lastFrame = 0;
  const pads = {}; // controller players: slot -> { angle, charging, t0, armed, turnKey, place }

  function nameOf(v, slot) {
    return '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  }

  function wx(x) { return x - view.table.w / 2; }
  function wz(y) { return y - view.table.h / 2; }

  // ---- the scene ----

  function mat(color, opts) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.6 }, opts || {}));
  }

  function buildTable(scene) {
    const t = view.table;
    const R = t.r;
    const cloth = mat(0x0b6b3f, { roughness: 0.95 });
    const bed = new THREE.Mesh(new THREE.BoxGeometry(t.w + 0.02, 0.04, t.h + 0.02), cloth);
    bed.position.y = -0.02;
    bed.receiveShadow = true;
    scene.add(bed);
    // The head string and the foot spot, faintly.
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.004, t.h), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 }));
    line.rotation.x = -Math.PI / 2;
    line.position.set(wx(view.headX), 0.001, 0);
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.008, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 }));
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(wx(t.w * 0.75), 0.001, 0);
    scene.add(line, spot);
    // Cushions (green, cut back at the pockets) and the wooden rails round them.
    const cush = mat(0x0b6b40, { roughness: 0.9 });
    const gapC = 0.075;
    const gapS = 0.06;
    const addBox = function (w, h, d, x, y, z, m) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.castShadow = true;
      b.receiveShadow = true;
      scene.add(b);
      return b;
    };
    const ch = R * 1.4;
    const cw = 0.04;
    [-1, 1].forEach(function (s) {
      // The long cushions, in two halves either side of the side pocket.
      const half = t.w / 2 - gapC - gapS;
      [-1, 1].forEach(function (e) {
        addBox(half, ch, cw, e * (gapS + half / 2), ch / 2, s * (t.h / 2 + cw / 2), cush);
      });
      addBox(cw, ch, t.h - 2 * gapC, s * (t.w / 2 + cw / 2), ch / 2, 0, cush);
    });
    const wood = mat(0x6b3a1a, { roughness: 0.45 });
    addBox(t.w + 2 * (cw + RAIL), 0.07, RAIL, 0, 0.02, -(t.h / 2 + cw + RAIL / 2), wood);
    addBox(t.w + 2 * (cw + RAIL), 0.07, RAIL, 0, 0.02, t.h / 2 + cw + RAIL / 2, wood);
    addBox(RAIL, 0.07, t.h + 2 * cw, -(t.w / 2 + cw + RAIL / 2), 0.02, 0, wood);
    addBox(RAIL, 0.07, t.h + 2 * cw, t.w / 2 + cw + RAIL / 2, 0.02, 0, wood);
    // The diamonds on the rails.
    const pearl = new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.3 });
    for (let i = 1; i < 8; i++) {
      if (i === 4) continue;
      [-1, 1].forEach(function (s) {
        const d = new THREE.Mesh(new THREE.CircleGeometry(0.009, 4), pearl);
        d.rotation.x = -Math.PI / 2;
        d.position.set(-t.w / 2 + (t.w * i) / 8, 0.056, s * (t.h / 2 + cw + RAIL / 2));
        scene.add(d);
      });
    }
    // The pockets: black holes with a leather rim.
    view.pockets.forEach(function (p) {
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.85, p.r * 0.7, 0.06, 24), new THREE.MeshBasicMaterial({ color: 0x020617 }));
      hole.position.set(wx(p.x), 0.0, wz(p.y));
      scene.add(hole);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(p.r * 0.85, 0.01, 8, 24), mat(0x1c1917, { roughness: 0.5 }));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(wx(p.x), 0.03, wz(p.y));
      scene.add(rim);
    });
    // The cabinet and legs under it.
    const body = new THREE.Mesh(new THREE.BoxGeometry(t.w + 0.3, 0.22, t.h + 0.3), mat(0x4a2510, { roughness: 0.5 }));
    body.position.y = -0.15;
    body.receiveShadow = true;
    scene.add(body);
  }

  function buildBalls(scene) {
    const R = view.table.r;
    return view.balls.map(function (b) {
      const tex = new THREE.CanvasTexture(window.ArkPool.ballCanvas(b.n));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const m = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.18, metalness: 0.05 }));
      m.castShadow = true;
      // (a random turn to start, so the numbers aren't all facing up)
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      scene.add(m);
      return { mesh: m, x: null, z: null, sink: 0 };
    });
  }

  function buildCue(scene) {
    // Built along -Z with the tip at the origin, so lookAt (which points +Z) aims it.
    const cue = new THREE.Group();
    const part = function (r0, r1, len, at, color) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 16), mat(color, { roughness: 0.4 }));
      m.rotation.x = Math.PI / 2;
      m.position.z = -at;
      m.castShadow = true;
      cue.add(m);
    };
    part(0.0065, 0.0065, 0.012, 0.006, 0x60a5fa);
    part(0.0065, 0.014, 1.45, 0.737, 0xe7c48f);
    part(0.0141, 0.016, 0.45, 1.68, 0x1f2937);
    scene.add(cue);
    return cue;
  }

  function setupGl() {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x0c0a09);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    els.arena.insertBefore(renderer.domElement, els.arena.firstChild);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 30);
    scene.add(new THREE.HemisphereLight(0xfff7ed, 0x1c1917, 0.55));
    // The lamp over the table.
    const lamp = new THREE.SpotLight(0xfff4e0, 17, 5, 0.9, 0.5, 1.5);
    lamp.position.set(0, 1.7, 0.1);
    lamp.target.position.set(0, 0, 0);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.bias = -0.0003;
    scene.add(lamp, lamp.target);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.55, 0.18, 4, 1, true), new THREE.MeshStandardMaterial({ color: 0x14532d, side: THREE.DoubleSide, roughness: 0.6 }));
    shade.position.set(0, 1.85, 0);
    shade.rotation.y = Math.PI / 4;
    scene.add(shade);
    const fill = new THREE.DirectionalLight(0xffffff, 0.35);
    fill.position.set(-2, 3, 3);
    scene.add(fill);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), mat(0x292524, { roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.8;
    floor.receiveShadow = true;
    scene.add(floor);
    buildTable(scene);
    const lineMat = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.03, gapSize: 0.02, transparent: true, opacity: 0.85 });
    const aim = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]), lineMat);
    const after = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]), new THREE.LineBasicMaterial({ color: 0x86efac }));
    const ghost = new THREE.Mesh(new THREE.SphereGeometry(view.table.r, 20, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.5 }));
    const hand = new THREE.Mesh(new THREE.TorusGeometry(view.table.r * 1.8, 0.004, 8, 32), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    hand.rotation.x = Math.PI / 2;
    scene.add(aim, after, ghost, hand);
    gl = { renderer: renderer, scene: scene, camera: camera, balls: buildBalls(scene), cue: buildCue(scene), aim: aim, after: after, ghost: ghost, hand: hand };
  }

  /** The scene, once the 3D engine, the kit and the first view (the table's sizes) are all here. */
  function tryGl() {
    if (gl || glFailed || !THREE || !window.ArkPool || !view || !els) return;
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

  const tmpQ = { q: null, axis: null };

  /** The aim to show: a controller player's own (it turns locally), else the view's. */
  function shownAim() {
    const p = pads[view.turn];
    return p && p.angle !== null && p.turnKey === turnKey(view) ? p.angle : view.aim;
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!gl || !view) return;
    const t = performance.now();
    const dt = Math.min(0.1, (t - (lastFrame || t)) / 1000);
    lastFrame = t;
    const R = view.table.r;
    const run = view.phase === 'rolling' ? Math.min(0.05, (t - viewAt) / 1000) : 0;
    if (!tmpQ.q) {
      tmpQ.q = new THREE.Quaternion();
      tmpQ.axis = new THREE.Vector3();
    }
    view.balls.forEach(function (b, i) {
      const s = gl.balls[i];
      const m = s.mesh;
      if (b.down) {
        // Down the pocket: a quick drop, then gone.
        s.sink = Math.min(1, s.sink + dt * 5);
        if (s.x !== null) m.position.set(s.x + (wx(b.x) - s.x) * s.sink, R - s.sink * 0.12, s.z + (wz(b.y) - s.z) * s.sink);
        m.visible = s.sink < 1;
        return;
      }
      s.sink = 0;
      m.visible = true;
      const x = wx(b.x + (b.vx || 0) * run);
      const z = wz(b.y + (b.vy || 0) * run);
      if (s.x === null || Math.hypot(x - s.x, z - s.z) > 0.4) {
        s.x = x;
        s.z = z;
      } else {
        const k = Math.min(1, dt * 25);
        const nx = s.x + (x - s.x) * k;
        const nz = s.z + (z - s.z) * k;
        // Roll: turn about the axis across the way it moved, by the distance over the radius.
        const ddx = nx - s.x;
        const ddz = nz - s.z;
        const d = Math.hypot(ddx, ddz);
        if (d > 1e-6) {
          tmpQ.axis.set(ddz / d, 0, -ddx / d);
          tmpQ.q.setFromAxisAngle(tmpQ.axis, d / R);
          m.quaternion.premultiply(tmpQ.q);
        }
        s.x = nx;
        s.z = nz;
      }
      m.position.set(s.x, R, s.z);
    });
    // The cue, the aiming line and the ghost ball, while someone aims.
    const aiming = view.phase === 'aim';
    gl.cue.visible = gl.aim.visible = gl.ghost.visible = aiming;
    gl.after.visible = false;
    gl.hand.visible = aiming && view.ballInHand;
    if (aiming) {
      const a = shownAim();
      const cueBall = gl.balls[0].mesh.position;
      const pad = pads[view.turn];
      const pull = pad && pad.charging ? 0.04 + powerOf(pad) * 0.25 : 0.04 + Math.sin(t / 400) * 0.01;
      gl.cue.position.set(cueBall.x - Math.cos(a) * pull, R + 0.02, cueBall.z - Math.sin(a) * pull);
      // (pointed at a spot ahead and a little down, so the butt rides up over the rail)
      gl.cue.lookAt(cueBall.x + Math.cos(a), R + 0.02 - 0.08, cueBall.z + Math.sin(a));
      const line = window.ArkPool.aimLine(view, a);
      const pts = [new THREE.Vector3(cueBall.x, R, cueBall.z), new THREE.Vector3(wx(line.end.x), R, wz(line.end.y))];
      gl.aim.geometry.setFromPoints(pts);
      gl.aim.computeLineDistances();
      gl.ghost.position.copy(pts[1]);
      gl.hand.position.set(cueBall.x, 0.003, cueBall.z);
      if (line.dir) {
        const hb = view.balls.find(function (b) { return b.n === line.hit; });
        const from = new THREE.Vector3(wx(hb.x), R, wz(hb.y));
        gl.after.geometry.setFromPoints([from, new THREE.Vector3(from.x + line.dir.x * 0.3, R, from.z + line.dir.y * 0.3)]);
        gl.after.material.color.set((view.targets || []).indexOf(line.hit) !== -1 ? 0x86efac : 0xf87171);
        gl.after.visible = true;
      }
    }
    // The controller meters.
    [0, 1].forEach(function (slot) {
      const p = pads[slot];
      const m = els.meters[slot];
      const on = !!(p && p.charging);
      m.classList.toggle('hidden', !on);
      if (on) m.querySelector('span').style.width = Math.round(powerOf(p) * 100) + '%';
    });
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
    const k = Math.max(1, 1.9 / (W / H));
    gl.camera.position.set(0, 2.55 * k, 1.75 * k);
    gl.camera.lookAt(0, -0.05, 0.08);
    gl.camera.updateProjectionMatrix();
  }

  // ---- the cards and messages ----

  function ballDot(n, down, lowest) {
    return '<i class="pb' + (window.ArkPool.striped(n) ? ' st' : '') + (down ? ' down' : '') + (lowest ? ' low' : '') + '" style="--c:' + window.ArkPool.colorOf(n) + '">' + n + '</i>';
  }

  function render(v) {
    view = v;
    viewAt = performance.now();
    if (!els) return;
    tryGl();
    const down = {};
    v.balls.forEach(function (b) { down[b.n] = b.down; });
    const key = JSON.stringify([v.phase, v.turn, v.racks, v.groups, down, v.ballInHand, v.lastShot, v.winner, v.left !== null ? Math.ceil(v.left / 1000) : null]);
    if (key === hudKey) return;
    hudKey = key;
    if (!window.ArkPool) return;
    const card = function (slot) {
      const g = v.groups[slot];
      let balls = '';
      if (v.rules === '8' && g) {
        const ns = g === 'solids' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
        balls = ns.map(function (n) { return ballDot(n, down[n]); }).join('') + ballDot(8, down[8]);
      }
      const turn = v.turn === slot && (v.phase === 'aim' || v.phase === 'rolling');
      return '<div class="pool-card p' + (slot + 1) + (turn ? ' turn' : '') + '"><div class="who">' + nameOf(v, slot) + '</div>' +
        '<div class="racks">' + v.racks[slot] + '<small> / ' + v.raceTo + '</small></div>' +
        '<div class="grp">' + (v.rules === '8' ? (g ? (g === 'solids' ? 'Solids' : 'Stripes') : 'Open table') : '') + '</div><div class="balls">' + balls + '</div></div>';
    };
    let mid = '';
    if (v.rules === '9') {
      const up = v.balls.filter(function (b) { return b.n && !b.down; }).map(function (b) { return b.n; });
      const low = Math.min.apply(null, up);
      mid = '<div class="balls">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return ballDot(n, down[n], n === low); }).join('') + '</div>';
    } else if (!v.groups[0]) mid = '<div class="muted">Pot a ball to pick your group</div>';
    const clock = v.left !== null && v.phase === 'aim' ? '<div class="clock' + (v.left < 10000 ? ' low' : '') + '">' + Math.ceil(v.left / 1000) + 's</div>' : '';
    els.hud.innerHTML = card(0) + '<div class="pool-mid"><div class="rules">' + v.rules + '-ball</div>' + mid + clock + '</div>' + card(1);
    let say = '';
    const ls = v.lastShot;
    if (v.phase === 'over') say = '<span class="ark-result won">' + nameOf(v, v.winner) + ' wins! 🏆</span> <small class="muted">Rematch from a phone or with A</small>';
    else if (v.phase === 'rackOver') say = (ls && ls.note ? esc(ls.note) + ' · ' : '') + nameOf(v, v.rackWinner) + ' takes the rack';
    else if (v.phase === 'aim') {
      const who = nameOf(v, v.turn);
      if (ls && ls.foul && ls.by !== v.turn) say = '<span class="pool-foul">Foul: ' + window.ArkPool.foulText(ls.foul) + '</span> · ' + who + ' has the cue ball in hand';
      else if (v.isBreak) say = who + ' to break';
      else if (ls && ls.note) say = esc(ls.note) + ' · ' + who + ' to shoot';
      else say = who + ' to shoot' + (v.ballInHand ? ' · cue ball in hand' : '');
    }
    els.say.innerHTML = say;
  }

  // ---- controllers ----

  function turnKey(v) {
    return v.racks.join() + '|' + v.shots + '|' + v.turn;
  }

  function powerOf(p) {
    const u = ((performance.now() - p.t0) / METER_MS) % 2;
    return Math.round((u <= 1 ? u : 2 - u) * 1000) / 1000;
  }

  function padPoll(raw, v, slot) {
    if (!pads[slot]) pads[slot] = { angle: null, charging: false, t0: 0, armed: false, turnKey: '', place: null };
    const p = pads[slot];
    const held = function (b) { return raw.held.indexOf(b) !== -1; };
    const A = held('A') || held('RT');
    if (!A) p.armed = true;
    if (v.phase !== 'aim' || v.turn !== slot) {
      p.charging = false;
      p.angle = null;
      return null;
    }
    const tk = turnKey(v);
    if (p.turnKey !== tk) {
      p.turnKey = tk;
      p.angle = v.aim;
      p.place = null;
      p.sent = null;
    }
    const sx = Math.abs(raw.stick.x) < DEADZONE ? 0 : raw.stick.x;
    const sy = Math.abs(raw.stick.y) < DEADZONE ? 0 : raw.stick.y;
    // Cue ball in hand: hold B and the stick moves it.
    if (v.ballInHand && held('B')) {
      const cue = p.place || { x: v.balls[0].x, y: v.balls[0].y };
      const step = 0.012;
      const nx = Math.round((cue.x + sx * step) * 1000) / 1000;
      const ny = Math.round((cue.y + sy * step) * 1000) / 1000;
      p.place = { x: nx, y: ny };
      if (sx || sy) return { type: 'place', x: nx, y: ny };
      return null;
    }
    p.place = null;
    // Stick left / right turns the aim (faster the further you push); LB / RB a touch.
    const fine = held('LB') ? -1 : held('RB') ? 1 : 0;
    const left = held('LEFT') && !sx ? -1 : 0;
    const right = held('RIGHT') && !sx ? 1 : 0;
    const turn = sx * Math.abs(sx) * 0.035 + fine * 0.0012 + (left + right) * 0.01;
    if (turn) p.angle = Math.round((p.angle + turn) * 10000) / 10000;
    if (A && p.armed && !p.charging) {
      p.charging = true;
      p.t0 = performance.now();
    }
    if (p.charging && !A) {
      p.charging = false;
      p.armed = false;
      return { type: 'shoot', angle: p.angle, power: Math.max(0.03, powerOf(p)) };
    }
    // (the aim goes to the server at most ~20 times a second; the TV draws its own in between)
    if (!p.sent || (p.sent.angle !== p.angle && performance.now() - p.sentAt > 50)) {
      p.sent = { type: 'aim', angle: p.angle };
      p.sentAt = performance.now();
    }
    return p.sent;
  }

  Ark.register('host', 'pool', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      const out = [];
      if (v.phase === 'rolling' && prev.phase !== 'rolling') out.push('knock');
      const went = v.balls.filter(function (b, i) { return b.down && prev.balls[i] && !prev.balls[i].down; }).length;
      if (went) out.push('drop');
      if (v.phase === 'aim' && prev.phase === 'rolling' && v.lastShot && v.lastShot.foul) out.push('wrong');
      if (v.phase === 'rackOver' && prev.phase !== 'rackOver') out.push('point');
      return out;
    },
    padHint: 'Stick ←→ turns the aim (LB / RB a touch) · hold A for power, let go to shoot · cue ball in hand: hold B and move it with the stick',
    padPoll: padPoll,
    pad: function (btn, v) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'pool-host';
      root.innerHTML = '<div class="pool-hud"></div><div class="pool-arena"><div class="pool-say"></div><div class="pool-meter hidden m0"><span></span></div><div class="pool-meter hidden m1"><span></span></div><div class="pool-err hidden"></div></div>';
      el.appendChild(root);
      els = { arena: root.querySelector('.pool-arena'), hud: root.querySelector('.pool-hud'), say: root.querySelector('.pool-say'), err: root.querySelector('.pool-err'), meters: [root.querySelector('.m0'), root.querySelector('.m1')] };
      const mounted = root;
      loadThree().then(function () {
        if (root !== mounted) return;
        tryGl();
        hudKey = '';
        if (view) render(view);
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
      Object.keys(pads).forEach(function (k) { delete pads[k]; });
    },
  });
})();
