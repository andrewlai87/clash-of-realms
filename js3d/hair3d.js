"use strict";

/*
 * hair3d.js — long loose hair, for Nyx. A few hundred thin locks grow from a
 * part on top of the head, follow the scalp, and fall down the back. Hidden
 * chains hang inside the fall; they trail and swing as she moves, and the locks
 * go with them (the graphics chip does the bending).
 *
 *   const sway = Hair3D.grow(fig, { moving });   call sway() once a frame
 *
 * Everything is measured in the sculpture's own space: a unit tall, feet at the
 * origin, facing +z.
 */
const Hair3D = (() => {

  const RAD = Math.PI / 180, CX = 0.022, CZ = -0.03;            // the middle of the head
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // How far the scalp is from the middle of the head, every 30 degrees from the
  // front round by her left, at each height (thousandths; measured from the sculpture).
  const SCALP = [
    [0.82, [70, 78, 92, 103, 108, 106, 112, 112, 108, 108, 96, 82]],
    [0.86, [70, 80, 82, 84, 78, 88, 97, 97, 92, 90, 90, 88]],
    [0.90, [79, 78, 76, 72, 64, 72, 80, 83, 80, 77, 74, 80]],
    [0.94, [72, 70, 64, 56, 54, 59, 63, 65, 64, 65, 62, 66]],
    [0.96, [42, 44, 42, 38, 42, 45, 48, 47, 47, 50, 48, 46]],
    [0.974, [14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14]],
  ];
  function scalp(deg, y) {
    const a = ((deg % 360) + 360) % 360 / 30, i = Math.floor(a) % 12, k = (i + 1) % 12, f = a - Math.floor(a);
    let r = 0;
    while (r < SCALP.length - 2 && y > SCALP[r + 1][0]) r++;
    const [y0, A] = SCALP[r], [y1, B] = SCALP[r + 1];
    return lerp(lerp(A[i], A[k], f), lerp(B[i], B[k], f), Math.max(0, Math.min(1, (y - y0) / (y1 - y0)))) / 1000;
  }

  // Where hair combed toward `deg` lies at height y once it has left the head:
  // behind the shoulders and down the back.
  const NAPE = 0.82, WAIST = 0.5;
  function fall(deg, y, out) {
    const t = (NAPE - y) / (NAPE - WAIST), r = scalp(deg, NAPE);
    const x0 = Math.sin(deg * RAD) * r, z0 = CZ + Math.cos(deg * RAD) * r;
    const back = -0.112 - 0.016 * Math.sin(Math.min(1, t * 1.15) * Math.PI) - 0.012 * t + 0.35 * x0 * x0;
    out.x = CX + x0 * (1 + 0.32 * ease(t, 0, 0.9));
    out.y = y;
    out.z = lerp(z0, Math.min(z0, back), ease(t, -0.05, 0.22));
    return out;
  }
  // the two locks that frame her face and lie over her chest
  const FRONT = [
    [[-0.066, 0.86, 0.012], [-0.084, 0.8, 0.034], [-0.088, 0.74, 0.056], [-0.074, 0.68, 0.092], [-0.066, 0.62, 0.088], [-0.07, 0.55, 0.078]],
    [[0.104, 0.86, -0.012], [0.114, 0.8, 0.018], [0.116, 0.74, 0.05], [0.106, 0.68, 0.092], [0.1, 0.62, 0.088], [0.106, 0.55, 0.08]],
  ];
  function front(side, y, out) {
    const L = FRONT[side], a = Math.max(0, Math.min(L.length - 1.001, (0.86 - y) / 0.0601)), i = Math.floor(a), t = a - i;
    const p = L[Math.max(0, i - 1)], q = L[i], r = L[i + 1], s = L[Math.min(L.length - 1, i + 2)];
    const c = k => 0.5 * (2 * q[k] + (r[k] - p[k]) * t + (2 * p[k] - 5 * q[k] + 4 * r[k] - s[k]) * t * t + (3 * q[k] - p[k] - 3 * r[k] + s[k]) * t * t * t);
    out.set(c(0), y, c(2));
    return out;
  }

  // ---- the chains: seven round the back, one in each front lock ----
  const BACK = 7, JOINTS = 6, TOP = 0.8, STEP = 0.062;
  const chainDeg = c => 90 + c * 180 / (BACK - 1);
  function joint(c, j, out) {
    const y = TOP - j * STEP;
    return c < BACK ? fall(chainDeg(c), y, out) : front(c - BACK, y, out);
  }

  // strands side by side on one picture: four locks, whole at the root, coming apart at the tip
  function strandPicture() {
    const W = 512, H = 512, c = document.createElement("canvas"), x = c.getContext("2d");
    c.width = W; c.height = H;
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    x.lineCap = "round";
    for (let l = 0; l < 4; l++) {
      const x0 = l * 128 + 64;
      x.save();
      x.beginPath(); x.rect(l * 128 + 2, 0, 124, H); x.clip();
      for (let i = 0; i < 150; i++) {
        const u = (rnd() + rnd() - 1) * 1.25, a = u * 50, len = H * (1 - 0.42 * Math.pow(rnd(), 1.6)) * (1 - 0.14 * u * u), g = Math.round(lerp(95, 255, Math.pow(rnd(), 0.8)));
        const wide = 2 + rnd() * 5, bow = (rnd() - 0.5) * 16, tip = a * lerp(0.25, 0.75, rnd()) + (rnd() - 0.5) * 18;
        // drawn in pieces, each finer than the last
        const at = t => [x0 + lerp(a, tip, t * t) + Math.sin(t * 5 + i) * bow * t * 0.35, t * len];
        x.strokeStyle = `rgb(${g},${g},${g})`;
        for (let k = 0; k < 16; k++) {
          const [ax, ay] = at(k / 16), [bx, by] = at((k + 1) / 16);
          x.lineWidth = Math.max(0.9, wide * (1 - Math.pow(k / 16, 1.8)));
          x.beginPath(); x.moveTo(ax, ay - 1); x.lineTo(bx, by); x.stroke();
        }
      }
      x.restore();
    }
    // bleed the colour outward, so the cut-out edges have no dark rim
    const im = x.getImageData(0, 0, W, H), d = im.data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = d[i + 1] = d[i + 2] = 170; d[i + 3] = 1; }
    x.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.flipY = false;
    t.anisotropy = 4;
    return t;
  }

  let proto = null;
  function build() {
    if (proto) return proto;
    const pos = [], nor = [], uv = [], col = [], dir = [], si = [], sw = [], idx = [];
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, spread = () => rnd() + rnd() - 1;
    const v = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), S = new THREE.Vector3(), O = new THREE.Vector3();
    const ink = new THREE.Color(0x120e1a), dusk = new THREE.Color(0x4a4358), silver = new THREE.Color(0xc9c5d6), c = new THREE.Color();
    const SEG = 18;

    // one lock: `path(t)` gives its middle line, t from 0 at the root to 1 at the tip
    function lock({ path, wide, chain, shade, wave, phase, curl, fade }) {
      const line = [], first = pos.length / 3, pic = Math.floor(rnd() * 4), flip = rnd() < 0.5;
      for (let i = 0; i <= SEG; i++) line.push(path(i / SEG).clone());
      for (let i = 0; i <= SEG; i++) {
        const t = i / SEG, p = line[i];
        T.subVectors(line[Math.min(SEG, i + 1)], line[Math.max(0, i - 1)]).normalize();
        // outward from the middle of the head, or of the back lower down
        O.set(p.x - CX, p.y > 0.86 ? (p.y - 0.86) * 1.2 : 0, p.z - Math.min(CZ, lerp(CZ, 0.02, ease(p.y, 0.8, 0.7))) );
        if (chain >= BACK) O.lerp(v.set((p.x - CX) * 1.1, 0.02, 0.07), ease(p.y, 0.84, 0.72));
        O.addScaledVector(T, -O.dot(T)).normalize();
        S.crossVectors(T, O).normalize();
        const w = wide * (0.2 + 0.8 * ease(t, 0, 0.2)) * (1 - 0.45 * ease(t, 0.6, 1)), swing = Math.sin(t * wave + phase) * curl * ease(t, 0.3, 1);
        const y = p.y;
        c.copy(ink).lerp(dusk, ease(y, fade + 0.05, fade - 0.06) * 0.8).lerp(silver, ease(y, fade, fade - 0.17));
        for (let k = -1; k <= 1; k++) {
          v.copy(p).addScaledVector(S, k * w + swing).addScaledVector(O, (1 - k * k) * w * 0.35);
          N.copy(O).addScaledVector(S, k * 0.55).normalize();
          pos.push(v.x, v.y, v.z); nor.push(N.x, N.y, N.z); dir.push(T.x, T.y, T.z);
          uv.push((pic + 0.5 + (flip ? -k : k) * 0.47) / 4, 0.004 + t * 0.99);
          col.push(c.r * shade, c.g * shade, c.b * shade);
          // held by the two nearest chains, between the two nearest joints
          const jf = Math.max(0, Math.min(JOINTS - 1.001, (TOP - v.y) / STEP)), j = Math.floor(jf), f = jf - j;
          const ch = Math.max(0, Math.min(BACK - 1.001, chain)), a = chain >= BACK ? chain : Math.floor(ch), b = chain >= BACK ? chain : a + 1, g = chain >= BACK ? 0 : ch - a;
          si.push(a * JOINTS + j, a * JOINTS + j + 1, b * JOINTS + j, b * JOINTS + j + 1);
          sw.push((1 - g) * (1 - f), (1 - g) * f, g * (1 - f), g * f);
        }
        if (i) for (let k = 0; k < 2; k++) { const q = first + i * 3 + k, r = q - 3; idx.push(r, r + 1, q, r + 1, q + 1, q); }
      }
    }

    // from the part, over the scalp, to `leave`; then `down(y)` to `end`
    const P = new THREE.Vector3(), Q = new THREE.Vector3();
    function combed(deg, lift, along, leave, end, down) {
      const head = 0.42;
      return t => {
        if (t < head) {
          const u = t / head, y = leave + (0.974 - leave) * Math.cos(u * Math.PI / 2), r = scalp(deg, y) + lift * (0.4 + 0.6 * u);
          const on = along * (1 - u) * (1 - u);
          P.set(CX + Math.sin(deg * RAD) * r, y + (lift + 0.003) * (1 - u) - 8 * on * on, CZ - 0.008 * (1 - u) + Math.cos(deg * RAD) * r + on);
          if (u > 0.75) { down(leave, Q); P.lerp(Q, ease(u, 0.75, 1)); P.y = y; }
          return P;
        }
        return down(lerp(leave, end, (t - head) / (1 - head)), P);
      };
    }
    const layers = [[70, 0.002, 0.027, 0.62], [95, 0.008, 0.022, 0.85], [90, 0.014, 0.017, 1.05], [46, 0.019, 0.008, 1.2]];     // how many, how far out, how wide, how light
    // it falls in locks, no two the same width, length or wave
    const locks = [];
    for (let d = 70; d < 300; d += lerp(9, 24, rnd())) locks.push({ d, end: spread() * 0.045, wave: lerp(6, 12, rnd()), phase: rnd() * 6.3, fade: spread() * 0.035 });
    const nearest = deg => locks.reduce((a, b) => (Math.abs(b.d - deg) < Math.abs(a.d - deg) ? b : a));
    layers.forEach(([n, lift, wide, shade], layer) => {
      for (let i = 0; i < n; i++) {
        const deg = lerp(76, 292, (i + 0.5 + spread() * 0.45) / n), clump = nearest(deg + spread() * 7), mid = clump.d;
        const off = lift + rnd() * 0.005, aside = Math.abs(deg - 184) / 108, end = lerp(0.49, 0.6, aside * aside) + clump.end + spread() * 0.05 + (layer === 3 ? 0.03 : 0);
        const down = (y, out) => {
          const t = (NAPE - y) / (NAPE - WAIST), tight = 0.42 * ease(t, 0.2, 1);     // gathers into locks on the way down
          fall(lerp(deg, mid, tight), y, out);
          out.x += Math.sin(deg * RAD) * off * 0.5;
          out.z -= off * (1 - 0.3 * aside);
          return out;
        };
        lock({ path: combed(deg, off, lerp(0.03, -0.05, rnd()), NAPE, end, down), wide: wide * lerp(0.8, 1.2, rnd()), chain: (deg - 90) / 180 * (BACK - 1), shade: shade * lerp(0.8, 1.15, rnd()), wave: clump.wave, phase: clump.phase + spread() * 0.5, curl: 0.014, fade: 0.68 + clump.fade + spread() * 0.05 });
      }
    });
    for (let side = 0; side < 2; side++) for (let i = 0; i < 24; i++) {
      const deg = side ? lerp(62, 80, rnd()) : lerp(286, 306, rnd()), a = spread(), off = 0.004 + rnd() * 0.012, end = 0.57 + rnd() * 0.07;
      const down = (y, out) => { front(side, y, out); const t = ease(y, 0.86, 0.6); out.x += a * lerp(0.012, 0.02, t); out.z += off * 0.8; return out; };
      lock({ path: combed(deg, off, 0.03, 0.86, end, down), wide: lerp(0.008, 0.016, rnd()), chain: BACK + side, shade: lerp(0.42, 0.85, rnd()), wave: 10, phase: side * 2 + a * 0.6, curl: 0.017, fade: 0.68 + spread() * 0.04 });
    }

    const geo = new THREE.BufferGeometry(), F = (name, a, n) => geo.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    F("position", pos, 3); F("normal", nor, 3); F("uv", uv, 2); F("color", col, 3); F("strand", dir, 3); F("skinWeight", sw, 4);
    geo.setAttribute("skinIndex", new THREE.Uint8BufferAttribute(si, 4));
    geo.setIndex(idx);
    return proto = { geo, map: strandPicture() };
  }

  function material(map) {
    const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, vertexColors: true, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, envMapIntensity: 0.55 });
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 strand; varying vec3 vStrand;")
        .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvStrand = normalize(normalMatrix * strand);");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vStrand;")
        // lit as one soft mass of hair, whichever side of a lock is showing
        .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 geometryNormal = normal;")
        // and with the bands of light that run across real hair
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            vec3 hairDir = normalize(vStrand + normal * (texture2D(map, vUv).r - 0.6) * 0.35);
            vec3 hairHalf = normalize(directionalLights[0].direction + geometry.viewDir);
            float along = dot(hairDir, hairHalf), across = sqrt(max(0.0, 1.0 - along * along));
            float facing = smoothstep(-0.2, 0.5, dot(normal, directionalLights[0].direction));
            reflectedLight.directSpecular += directionalLights[0].color * facing * (vec3(0.03, 0.028, 0.038) * pow(across, 90.0) + diffuseColor.rgb * 0.16 * pow(across, 18.0));
          #endif`);
    };
    return m;
  }

  function grow(fig, { moving }) {
    const { geo, map } = build(), chains = BACK + 2, n = chains * JOINTS, v = new THREE.Vector3();
    const bones = [], inverses = [], rest = new Float32Array(n * 3);
    for (let c = 0; c < chains; c++) for (let j = 0; j < JOINTS; j++) {
      const b = new THREE.Bone();
      joint(c, j, b.position);
      b.position.toArray(rest, bones.length * 3);
      inverses.push(new THREE.Matrix4().makeTranslation(-b.position.x, -b.position.y, -b.position.z));
      fig.add(b);
      bones.push(b);
    }
    const mesh = new THREE.SkinnedMesh(geo, material(map));
    mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    fig.add(mesh);

    // The chains, in the world, so that they lag behind when she moves or turns.
    const P = new Float32Array(n * 3), Q = new Float32Array(n * 3), G = new Float32Array(n * 3), was = new THREE.Vector3(1e9, 0, 0), inv = new THREE.Matrix4();
    let clock = 0, last = 1 / 60, hung = 0, rested = false;
    return () => {
      fig.updateWorldMatrix(true, false);
      const M = fig.matrixWorld;
      v.setFromMatrixPosition(M);
      const still = !moving() && Math.hypot(v.x - was.x, v.z - was.z) < 1e-4;
      was.copy(v);
      if (still && hung > 2 && (rested = !rested)) return;        // standing still, every other frame is plenty
      const now = performance.now(), gap = now - clock, dt = Math.min(1 / 30, Math.max(1 / 240, gap / 1000)), s = now * 0.001, size = v.setFromMatrixScale(M).x;
      clock = now;
      let far = 0;
      for (let i = 0; i < n; i++) {
        v.fromArray(rest, i * 3).applyMatrix4(M).toArray(G, i * 3);
        if (!i) far = Math.hypot(P[0] - G[0], P[1] - G[1], P[2] - G[2]);
      }
      if (hung < 3 || gap > 400 || far > 0.7) { P.set(G); Q.set(G); hung++; last = 1 / 60; }
      else {
        const keep = Math.pow(0.95, dt * 60) * dt / last, k2 = dt * dt;
        last = dt;
        for (let c = 0; c < chains; c++) for (let j = 0; j < JOINTS; j++) {
          const i = (c * JOINTS + j) * 3, f = j / (JOINTS - 1);
          if (!j) { for (let k = 0; k < 3; k++) P[i + k] = Q[i + k] = G[i + k]; continue; }
          const pull = Math.min(0.5, (60 - 44 * f) * k2), gust = Math.sin(s * 1.3 + c * 0.7 - j * 0.5) + 0.6 * Math.sin(s * 2.1 - c * 1.1 + j * 0.3);
          for (let k = 0; k < 3; k++) { const p = P[i + k]; P[i + k] = p + (p - Q[i + k]) * keep + (G[i + k] - p) * pull; Q[i + k] = p; }
          P[i] += gust * 0.42 * f * k2 * (c < BACK ? 1 : 0.4);
          P[i + 2] += Math.cos(s * 1.1 + c * 0.5 - j * 0.4) * 0.4 * f * k2 * (c < BACK ? 1 : 0.4);
        }
        // hair doesn't stretch
        for (let it = 0; it < 3; it++) for (let c = 0; c < chains; c++) for (let j = 1; j < JOINTS; j++) {
          const b = (c * JOINTS + j) * 3, a = b - 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6;
          const want = Math.hypot(G[b] - G[a], G[b + 1] - G[a + 1], G[b + 2] - G[a + 2]), e = (l - want) / l * (j === 1 ? 1 : 0.5);
          if (j > 1) { P[a] += x * e; P[a + 1] += y * e; P[a + 2] += z * e; }
          P[b] -= x * e; P[b + 1] -= y * e; P[b + 2] -= z * e;
        }
      }
      inv.copy(M).invert();
      for (let i = 0; i < n; i++) {
        const j = i % JOINTS, f = j / (JOINTS - 1), o = i * 3, b = bones[i].position;
        v.fromArray(P, o).applyMatrix4(inv);
        let x = v.x - rest[o], y = v.y - rest[o + 1], z = v.z - rest[o + 2];
        // never through her back or chest, nor further than hair would swing
        if (i < BACK * JOINTS) z = Math.min(z, 0.012 * f); else { z = Math.max(z, -0.006); x *= 0.5; }
        const l = Math.hypot(x, y, z), most = (i < BACK * JOINTS ? 0.2 : 0.07) * f, e = l > most ? most / l : 1;
        b.set(rest[o] + x * e, rest[o + 1] + y * e, rest[o + 2] + z * e);
        if (e < 1 || z !== v.z - rest[o + 2]) v.copy(b).applyMatrix4(M).toArray(P, o);
      }
    };
  }

  return { grow };
})();
