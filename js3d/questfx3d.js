"use strict";

/*
 * questfx3d.js — the magic that makes a chess idea visible. For forks: a
 * stream of phoenix fire from the attacking piece to each target at once.
 * Also the drifting embers won by finishing the first realm.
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

  function puff(pos, vel, size, life) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({
      map: TEX, color: new THREE.Color(pick(SUNFIRE)).multiplyScalar(1.2),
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

  let forkRun = 0;

  // Keep the streams burning until clearFork() (or the next fork).
  function fork(from, targets) {
    const run = ++forkRun;
    const A = new THREE.Vector3(Board3D.worldX(from), 0.55, Board3D.worldZ(from));
    let t = 0, acc = 0;
    Board3D.addEffect(dt => {
      if (run !== forkRun) return false;
      t += dt; acc += dt;
      const reach = Math.min(1, t / 0.45);           // the fire races out to both at the same moment
      while (acc > 0.009) {
        acc -= 0.009;
        for (const sq of targets) {
          const B = new THREE.Vector3(Board3D.worldX(sq), 0.35, Board3D.worldZ(sq));
          const u = Math.random() * reach, p = A.clone().lerp(B, u);
          p.y += Math.sin(u * Math.PI) * 0.55;
          p.x += (Math.random() - 0.5) * 0.08; p.z += (Math.random() - 0.5) * 0.08;
          const v = B.clone().sub(A).normalize().multiplyScalar(0.9); v.y += 0.35;
          puff(p, v, 0.4, 0.45);
          if (reach === 1 && Math.random() < 0.8) {         // a ring of fire closes round each target
            const a = Math.random() * Math.PI * 2;
            puff(new THREE.Vector3(B.x + Math.cos(a) * 0.43, 0.1, B.z + Math.sin(a) * 0.43), new THREE.Vector3(0, 0.7, 0), 0.36, 0.55);
          }
        }
      }
      return true;
    });
  }

  function clearFork() { forkRun++; }

  // ---------- embers around the board (the first realm's prize) ----------

  let embers = null;
  function setEmbers(on) {
    if (!on) { if (embers) { Board3D.scene.remove(embers); embers = null; } return; }
    if (embers) return;
    const N = 90, pos = new Float32Array(N * 3), seed = [];
    const drop = i => {
      const side = Math.floor(Math.random() * 4), along = (Math.random() - 0.5) * 10, out = 4.7 + Math.random() * 1.2;
      const [x, z] = side < 2 ? [along, side ? out : -out] : [side === 2 ? out : -out, along];
      pos[i * 3] = x; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = z;
      seed[i] = { v: 0.25 + Math.random() * 0.5, w: Math.random() * 6 };
    };
    for (let i = 0; i < N; i++) { drop(i); pos[i * 3 + 1] = Math.random() * 2.6; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({
      map: TEX, color: new THREE.Color(0xffa030).multiplyScalar(1.6), size: 0.13, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    pts.layers.set(1);
    pts.frustumCulled = false;
    embers = pts;
    Board3D.scene.add(pts);
    Board3D.addEffect((dt, now) => {
      if (embers !== pts) { geo.dispose(); pts.material.dispose(); return false; }
      for (let i = 0; i < N; i++) {
        pos[i * 3 + 1] += seed[i].v * dt;
        pos[i * 3] += Math.sin(now * 0.001 + seed[i].w) * 0.12 * dt;
        if (pos[i * 3 + 1] > 2.6) drop(i);
      }
      geo.attributes.position.needsUpdate = true;
      return true;
    });
  }

  return { fork, clearFork, setEmbers };
})();
