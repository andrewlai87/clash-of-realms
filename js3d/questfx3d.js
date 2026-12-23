"use strict";

/*
 * questfx3d.js — the magic that makes a chess idea visible.
 *   fork: phoenix fire streams from one piece to every target at once
 *   pin:  lightning passes through the pinned piece to what's behind it, and
 *         glowing chains hold it down
 *   trap: the walls round a king light up; at mate, the Treant's roots close in
 * Also the drifting embers, snow and leaves won by freeing each realm.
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
    const frame = ({ fork, pin, trap })[mark.type](mark, stage);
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
