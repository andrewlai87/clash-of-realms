"use strict";

/*
 * questfx3d.js — the magic that makes a chess idea visible.
 *   fork: phoenix fire streams from one piece to every target at once
 *   pin:  lightning passes through the pinned piece to what's behind it, and
 *         glowing chains hold it down
 *   trap: the walls round a king light up; at mate, the Treant's roots close in
 *   threat: red flame creeps from the attacker toward what it wants
 *   shield: a dome of pale light over whoever has just been saved
 *   march: golden sparks run up the road to a pillar of light at its end
 *   skewer: a lance of void energy drives through the big piece to the one behind
 *   reveal: the one in front leaves a shimmer behind, and a blade of light leaps out
 *   gift: gold and flame spiral up round a piece that has been offered
 *   box: walls of moonlight round every square a lone king can reach
 * Also the drifting embers, snow, leaves and so on won by freeing each realm.
 */
const QuestFX = (() => {

  const SUNFIRE = [0xffc24a, 0xff9a1e, 0xff6a12];
  const TEX = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const pick = a => a[Math.floor(Math.random() * a.length)];

  const STORM = [0xbfe6ff, 0x6db8ff, 0x3a86ff];
  const MOSS = [0xc8f08a, 0x8fd46a, 0x4f9a3a];

  function puff(pos, vel, size, life, colors = SUNFIRE) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({
      map: TEX, color: new THREE.Color(pick(colors)).multiplyScalar(1.2),
      transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    m.layers.set(1);          // light, not something solid
    m.position.copy(pos);
    Board3D.scene.add(m);
    let age = 0;
    Board3D.addEffect(dt => {
      age += dt;
      const u = age / life;
      if (u >= 1) { Board3D.scene.remove(m); m.material.dispose(); return false; }
      m.position.addScaledVector(vel, dt);
      const k = size * (0.45 + u * 0.9);
      m.scale.set(k, k * 1.4, 1);
      m.material.opacity = 0.6 * (1 - u) * Math.min(1, u * 6);
      return true;
    });
  }

  const spot = (sq, y = 0) => new THREE.Vector3(Board3D.worldX(sq), y, Board3D.worldZ(sq));
  const tall = sq => { const g = Board3D.getPiece(sq); return g ? (g.userData.height || 1) + (g.userData.lift || 0) : 1; };

  // One mark at a time. Everything it adds lives in `stage` and goes with it.
  let run = 0, stage = null;
  function clear() {
    run++;
    if (!stage) return;
    Board3D.scene.remove(stage);
    stage.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.userData.own) o.material.dispose(); });
    stage = null;
  }

  function show(mark) {
    clear();
    const mine = run;
    stage = new THREE.Group();
    Board3D.scene.add(stage);
    const frame = ({ fork, pin, skewer, reveal, gift, trap, threat, shield, march, box })[mark.type](mark, stage);
    let t = 0;
    Board3D.addEffect(dt => {
      if (mine !== run) return false;
      t += dt;
      frame(dt, t);
      return true;
    });
  }

  // a ring of coloured fire around a square
  function ring(sq, colors, r = 0.43) {
    const a = Math.random() * Math.PI * 2, c = spot(sq, 0.1);
    puff(new THREE.Vector3(c.x + Math.cos(a) * r, 0.1, c.z + Math.sin(a) * r), new THREE.Vector3(0, 0.7, 0), 0.36, 0.55, colors);
  }

  function fork({ from, to }) {
    const A = spot(from, 0.55);
    let acc = 0;
    return (dt, t) => {
      acc += dt;
      const reach = Math.min(1, t / 0.45);           // the fire races out to both at the same moment
      while (acc > 0.009) {
        acc -= 0.009;
        for (const sq of to) {
          const B = spot(sq, 0.35), u = Math.random() * reach, p = A.clone().lerp(B, u);
          p.y += Math.sin(u * Math.PI) * 0.55;
          p.x += (Math.random() - 0.5) * 0.08; p.z += (Math.random() - 0.5) * 0.08;
          const v = B.clone().sub(A).normalize().multiplyScalar(0.9); v.y += 0.35;
          puff(p, v, 0.4, 0.45);
          if (reach === 1 && Math.random() < 0.8) ring(sq, SUNFIRE);
        }
      }
    };
  }

  const glow = (hex, k, opacity) => new THREE.MeshBasicMaterial({
    color: new THREE.Color(hex).multiplyScalar(k), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  function own(geo, mat, parent) {
    const m = new THREE.Mesh(geo, mat);
    m.userData.own = true;
    m.layers.set(1);
    parent.add(m);
    return m;
  }

  function pin({ by, pinned, behind }, group) {
    // the bolt: short straight pieces re-jittered many times a second
    const N = 18, A = spot(by, Math.min(1, tall(by) * 0.7)), B = spot(behind, 0.6), M = spot(pinned, 0.55);
    const core = [], halo = [];
    for (let i = 0; i < N; i++) {
      core.push(own(new THREE.CylinderGeometry(0.014, 0.014, 1, 5), glow(0xe8f6ff, 1.6, 0.95), group));
      halo.push(own(new THREE.CylinderGeometry(0.055, 0.055, 1, 6), glow(0x3a86ff, 1.1, 0.3), group));
    }
    const up = new THREE.Vector3(0, 1, 0), mid = A.distanceTo(M) / (A.distanceTo(M) + M.distanceTo(B));
    function strike(reach) {
      let from = A.clone();
      for (let i = 1; i <= N; i++) {
        const u = i / N, vis = u <= reach;
        const p = u < mid ? A.clone().lerp(M, u / mid) : M.clone().lerp(B, (u - mid) / (1 - mid));
        if (i < N) p.add(new THREE.Vector3((Math.random() - 0.5) * 0.17, (Math.random() - 0.5) * 0.17, (Math.random() - 0.5) * 0.17));
        const d = p.clone().sub(from), len = d.length();
        for (const m of [core[i - 1], halo[i - 1]]) {
          m.visible = vis;
          m.position.copy(from).lerp(p, 0.5);
          m.scale.y = len;
          m.quaternion.setFromUnitVectors(up, d.clone().normalize());
        }
        from = p;
      }
    }
    // two crossed loops of chain that snap tight around the prisoner
    const h = tall(pinned), loops = [], LINKS = 16, R = 0.4;
    for (let k = 0; k < 2; k++) {
      const loop = new THREE.Group();
      loop.position.copy(spot(pinned, h * (k ? 0.58 : 0.34)));
      loop.rotation.set(k ? 0.42 : -0.34, 0, k ? -0.3 : 0.36);
      for (let i = 0; i < LINKS; i++) {
        const a = i / LINKS * Math.PI * 2, link = own(new THREE.TorusGeometry(0.058, 0.017, 6, 12), glow(0x9fdcff, 1.25, 0.95), loop);
        link.scale.set(1.55, 1, 1);
        link.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
        link.rotation.set(i % 2 ? Math.PI / 2 : 0, -a - Math.PI / 2, 0, "YXZ");
      }
      group.add(loop);
      loops.push(loop);
    }
    let since = 1, acc = 0;
    return (dt, t) => {
      since += dt; acc += dt;
      if (since > 0.055) { since = 0; strike(Math.min(1, t / 0.3)); }
      const shut = Math.min(1, Math.max(0, (t - 0.25) / 0.3)), k = 1 + (1 - shut) * (1 - shut) * 1.4;
      loops.forEach((l, i) => { l.visible = shut > 0; l.scale.set(k, 1, k); l.rotateY(dt * (i ? -0.35 : 0.35)); });
      while (acc > 0.03) { acc -= 0.03; ring(pinned, STORM); }
    };
  }

  function trap({ king, walls, by }, group) {
    const tiles = walls.map(sq => {
      const m = own(new THREE.PlaneGeometry(0.94, 0.94), glow(0x8fd46a, 1, 0), group);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(spot(sq, 0.095));
      return m;
    });
    let beam = null;
    const roots = [];
    if (by != null) {
      // the open row he was struck along, and roots closing round him
      const A = spot(by, 0.1), B = spot(king, 0.1);
      beam = own(new THREE.PlaneGeometry(A.distanceTo(B), 0.4), glow(0xc8f08a, 1.2, 0), group);
      beam.rotation.x = -Math.PI / 2;
      beam.position.copy(A).lerp(B, 0.5);
      const h = tall(king);
      for (let i = 0; i < 6; i++) {
        const root = Battle3D.makeRoot(spot(king), h * (0.62 + (i % 3) * 0.13), i * Math.PI / 3 + 0.3, (i % 2 ? 1 : -1) * 0.7, 0.5);
        group.add(root);
        roots.push(root);
      }
    }
    let acc = 0;
    return (dt, t) => {
      acc += dt;
      const pulse = 0.34 + Math.sin(t * 4) * 0.12, open = Math.min(1, t / 0.4);
      for (const m of tiles) m.material.opacity = pulse * open;
      if (beam) beam.material.opacity = pulse * open * 0.9;
      roots.forEach((r, i) => r.geometry.setDrawRange(0, Math.floor(r.userData.full * Math.min(1, Math.max(0, (t - i * 0.05) / 0.7)) / 3) * 3));
      while (acc > 0.035) { acc -= 0.035; ring(walls[Math.floor(Math.random() * walls.length)], MOSS, 0.45); if (by != null) ring(king, MOSS); }
    };
  }

  const BLOOD = [0xff7a3a, 0xff3a1e, 0xe01a14];
  const GOLD = [0xfff0b0, 0xffd76a, 0xffb52e];

  function threat({ from, to, king }, group) {
    const A = spot(from, 0.5), B = spot(to, 0.3);
    const tiles = [from, to].concat(king != null && king !== to ? [king] : []).map((sq, i) => {
      const m = own(new THREE.PlaneGeometry(0.98, 0.98), glow(0xff2a14, 1.3, 0), group);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(spot(sq, 0.095));
      return { m, k: i ? 0.6 : 0.35 };
    });
    let acc = 0;
    return (dt, t) => {
      acc += dt;
      const reach = Math.min(1, t / 0.7), beat = 0.55 + 0.45 * Math.sin(t * 5);       // it throbs, like a warning
      tiles.forEach(({ m, k }, i) => { m.material.opacity = k * (0.55 + 0.45 * beat) * (i ? Math.max(0, reach * 2 - 1) : 1); });
      while (acc > 0.0055) {
        acc -= 0.0055;
        const u = Math.random() * reach, p = A.clone().lerp(B, u);
        p.y += Math.sin(u * Math.PI) * 0.3;
        p.x += (Math.random() - 0.5) * 0.1; p.z += (Math.random() - 0.5) * 0.1;
        const v = B.clone().sub(A).normalize().multiplyScalar(0.7); v.y += 0.3;
        puff(p, v, 0.46, 0.5, BLOOD);
        if (Math.random() < 0.3) ring(from, BLOOD, 0.4);
        if (reach === 1 && Math.random() < beat * 0.7) { ring(to, BLOOD); if (king != null && king !== to) ring(king, BLOOD); }
      }
    };
  }

  // light gathers at the rim of the dome and all but vanishes in the middle
  function domeMat(hex) {
    return new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(hex) }, on: { value: 0 }, time: { value: 0 } },
      vertexShader: "varying vec3 n; varying vec3 e; varying float h; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); e = normalize(-p.xyz); h = position.y; gl_Position = projectionMatrix * p; }",
      fragmentShader: "uniform vec3 tint; uniform float on; uniform float time; varying vec3 n; varying vec3 e; varying float h; void main() { float rim = pow(1.0 - abs(dot(normalize(n), normalize(e))), 2.6); float wave = 0.75 + 0.25 * sin(h * 16.0 - time * 5.0); gl_FragColor = vec4(tint * (rim * 1.1 * wave + 0.035) * on, 1.0); }",
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
  }
  function shield({ on }, group) {
    const domes = on.map(sq => {
      const m = own(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), domeMat(0xffe6a0), group);
      m.position.copy(spot(sq, 0.08));
      return { m, sq, h: tall(sq) + 0.22 };
    });
    let acc = 0;
    return (dt, t) => {
      acc += dt;
      const k = Math.min(1, t / 0.4), grow = 1 - Math.pow(1 - k, 3);
      for (const { m, h } of domes) { m.scale.set(0.52 * grow, h * grow, 0.52 * grow); m.material.uniforms.on.value = k; m.material.uniforms.time.value = t; }
      while (acc > 0.03) { acc -= 0.03; for (const sq of on) ring(sq, GOLD, 0.46); }
    };
  }

  function march({ from, to }) {
    const B = spot(to, 0.12), A = from == null ? B : spot(from, 0.12), rows = from == null ? 0 : Math.round(A.distanceTo(B));
    let acc = 0;
    return (dt, t) => {
      acc += dt;
      const reach = Math.min(1, t / (0.25 + rows * 0.12));
      while (acc > 0.012) {
        acc -= 0.012;
        if (rows) {
          const p = A.clone().lerp(B, Math.random() * reach);
          p.x += (Math.random() - 0.5) * 0.3;
          puff(p, new THREE.Vector3(0, 0.25, Math.sign(B.z - A.z) * 1.1), 0.2, 0.55, GOLD);
        }
        if (reach === 1) {
          const a = Math.random() * Math.PI * 2, r = Math.random() * 0.34;
          puff(new THREE.Vector3(B.x + Math.cos(a) * r, 0.1, B.z + Math.sin(a) * r), new THREE.Vector3(0, 1.9, 0), 0.24, 0.9, GOLD);
          if (Math.random() < 0.6) ring(to, GOLD);
        }
      }
    };
  }

  const VOID = [0xe2b8ff, 0xa855ff, 0x6a1fe0];
  const DAWN = [0xfffbe6, 0xffe9a0, 0xffc24a];

  // a straight shaft of light from A that grows toward B
  function lance(A, B, core, halo, group) {
    const up = new THREE.Vector3(0, 1, 0), d = B.clone().sub(A), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize());
    const parts = [[0.022, core, 1.7, 0.95], [0.085, halo, 1.1, 0.32]].map(([r, hex, k, o]) => {
      const m = own(new THREE.CylinderGeometry(r * 0.35, r, 1, 8), glow(hex, k, o), group);
      m.quaternion.copy(q);
      m.userData.o = o;
      return m;
    });
    return (reach, t) => {
      for (const m of parts) {
        m.visible = reach > 0.01;
        m.scale.y = Math.max(0.01, len * reach);
        m.position.copy(A).addScaledVector(d, reach / 2);
        m.material.opacity = m.userData.o * (0.85 + 0.15 * Math.sin(t * 23));
      }
    };
  }
  // sparks carried along a line
  function stream(A, B, reach, colors, size = 0.3) {
    const p = A.clone().lerp(B, Math.random() * reach), v = B.clone().sub(A).normalize().multiplyScalar(1.6);
    p.x += (Math.random() - 0.5) * 0.1; p.y += (Math.random() - 0.5) * 0.12; p.z += (Math.random() - 0.5) * 0.1;
    v.y += 0.12;
    puff(p, v, size, 0.42, colors);
  }

  function skewer({ by, front, behind }, group) {
    const A = spot(by, Math.min(0.9, tall(by) * 0.6)), B = spot(behind, 0.5), beam = lance(A, B, 0xf3e0ff, 0x9a3cff, group);
    let acc = 0;
    return (dt, t) => {
      acc += dt;
      const reach = Math.min(1, t / 0.4);
      beam(reach, t);
      while (acc > 0.012) {
        acc -= 0.012;
        stream(A, B, reach, VOID);
        if (reach === 1) { ring(behind, VOID); if (front != null && Math.random() < 0.6) ring(front, VOID, 0.4); }
      }
    };
  }

  function reveal({ from, to, by, target }, group) {
    const A = spot(by, Math.min(0.9, tall(by) * 0.6)), B = spot(target, 0.5), F = spot(from, 0.1), T = spot(to, 0.3), beam = lance(A, B, 0xfffdf0, 0xffb52e, group);
    let acc = 0;
    return (dt, t) => {
      acc += dt;
      const reach = Math.min(1, Math.max(0, t - 0.3) / 0.25);       // first the friend steps aside, then the blade
      beam(reach, t);
      while (acc > 0.013) {
        acc -= 0.013;
        if (t < 0.9) stream(F, T, Math.min(1, t / 0.3), DAWN, 0.24);
        if (Math.random() < 0.35) puff(new THREE.Vector3(F.x + (Math.random() - 0.5) * 0.5, 0.1, F.z + (Math.random() - 0.5) * 0.5), new THREE.Vector3(0, 1, 0), 0.2, 0.7, DAWN);
        if (reach > 0) stream(A, B, reach, DAWN);
        if (reach === 1) ring(target, DAWN);
      }
    };
  }

  function gift({ on }) {
    const c = spot(on), h = tall(on) + 0.5;
    let acc = 0, turn = 0;
    return (dt, t) => {
      acc += dt; turn += dt * 5;
      while (acc > 0.016) {
        acc -= 0.016;
        const u = Math.random() * Math.min(1, t / 0.6);
        for (const side of [0, Math.PI]) {
          const a = turn + u * 7 + side;
          puff(new THREE.Vector3(c.x + Math.cos(a) * 0.44, 0.1 + u * h, c.z + Math.sin(a) * 0.44), new THREE.Vector3(0, 0.35, 0), 0.4, 0.6, side ? GOLD : SUNFIRE);
        }
        ring(on, GOLD, 0.5);
      }
    };
  }

  // bright at the foot, fading to nothing
  const FADE = (() => {
    const c = document.createElement("canvas");
    c.width = 4; c.height = 64;
    const x = c.getContext("2d"), g = x.createLinearGradient(0, 64, 0, 0);
    g.addColorStop(0, "rgb(255,255,255)");
    g.addColorStop(0.25, "rgb(110,110,110)");
    g.addColorStop(1, "rgb(0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 4, 64);
    return new THREE.CanvasTexture(c);
  })();
  function box({ cells }, group) {
    const inside = new Set(cells), floor = glow(0x5f86ff, 1, 0), wall = glow(0xa9c4ff, 1.15, 0);
    wall.map = FADE;
    const tile = new THREE.PlaneGeometry(1, 1), side = new THREE.PlaneGeometry(1, 0.62);
    for (const sq of cells) {
      const f = own(tile, floor, group), c = spot(sq, 0.09);
      f.rotation.x = -Math.PI / 2;
      f.position.copy(c);
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const r = (sq >> 3) + dr, k = (sq & 7) + dc;
        if (r >= 0 && r < 8 && k >= 0 && k < 8 && inside.has(r * 8 + k)) continue;
        const w = own(side, wall, group);
        w.position.set(c.x + dc * 0.5, 0.09 + 0.31, c.z + dr * 0.5);
        if (dc) w.rotation.y = Math.PI / 2;
      }
    }
    return (dt, t) => {
      const open = Math.min(1, t / 0.35);
      floor.opacity = (0.17 + Math.sin(t * 2.2) * 0.03) * open;
      wall.opacity = (0.5 + Math.sin(t * 2.2) * 0.08) * open;
    };
  }

  // ---------- prizes: something drifting around the battlefield ----------

  const LEAF = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.beginPath(); x.moveTo(6, 58); x.quadraticCurveTo(4, 14, 58, 6); x.quadraticCurveTo(54, 54, 6, 58); x.fill();
    return new THREE.CanvasTexture(c);
  })();
  const AMBIENT = {
    embers: { n: 90, rise: 1, map: TEX, color: 0xffa030, k: 1.6, size: 0.13, sway: 0.12, add: true },
    snow: { n: 150, rise: -1, map: TEX, color: 0xffffff, k: 1.1, size: 0.12, sway: 0.18 },
    leaves: { n: 45, rise: -0.8, map: LEAF, color: 0x9ccf4e, k: 0.9, size: 0.17, sway: 0.5 },
    fireflies: { n: 60, rise: 0.35, map: TEX, color: 0xc8ff5a, k: 1.7, size: 0.11, sway: 0.45, add: true },
    blossom: { n: 60, rise: -0.6, map: LEAF, color: 0xffb3cf, k: 1, size: 0.13, sway: 0.55 },
    void: { n: 100, rise: 0.45, map: TEX, color: 0xa95cff, k: 2.4, size: 0.24, sway: 0.4, add: true },
    feathers: { n: 60, rise: -0.45, map: LEAF, color: 0xffffff, k: 1.05, size: 0.24, sway: 0.6 },
    gold: { n: 190, rise: -0.3, map: TEX, color: 0xffc63a, k: 2.4, size: 0.12, sway: 0.2, add: true },
    starlight: { n: 130, rise: -0.25, map: TEX, color: 0xbfd4ff, k: 1.8, size: 0.075, sway: 0.08, add: true },
  };
  const live = {}, TOP = 3;

  function setAmbient(kind, on) {
    if (!on) { if (live[kind]) { Board3D.scene.remove(live[kind]); live[kind] = null; } return; }
    if (live[kind]) return;
    const A = AMBIENT[kind], pos = new Float32Array(A.n * 3), seed = [];
    const drop = i => {
      const side = Math.floor(Math.random() * 4), along = (Math.random() - 0.5) * 11, out = 4.7 + Math.random() * 1.6;
      const [x, z] = side < 2 ? [along, side ? out : -out] : [side === 2 ? out : -out, along];
      pos[i * 3] = x; pos[i * 3 + 1] = A.rise > 0 ? 0 : TOP; pos[i * 3 + 2] = z;
      seed[i] = { v: (0.25 + Math.random() * 0.5) * A.rise, w: Math.random() * 6 };
    };
    for (let i = 0; i < A.n; i++) { drop(i); pos[i * 3 + 1] = Math.random() * TOP; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({
      map: A.map, color: new THREE.Color(A.color).multiplyScalar(A.k), size: A.size, transparent: true, depthWrite: false,
      blending: A.add ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    pts.layers.set(1);
    pts.frustumCulled = false;
    live[kind] = pts;
    Board3D.scene.add(pts);
    Board3D.addEffect((dt, now) => {
      if (live[kind] !== pts) { geo.dispose(); pts.material.dispose(); return false; }
      for (let i = 0; i < A.n; i++) {
        const y = (pos[i * 3 + 1] += seed[i].v * dt);
        pos[i * 3] += Math.sin(now * 0.001 + seed[i].w) * A.sway * dt;
        pos[i * 3 + 2] += Math.cos(now * 0.0008 + seed[i].w) * A.sway * 0.6 * dt;
        if (y > TOP || y < 0) drop(i);
      }
      geo.attributes.position.needsUpdate = true;
      return true;
    });
  }

  return { show, clear, setAmbient };
})();
