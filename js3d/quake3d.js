"use strict";

/*
 * quake3d.js — the ground giving way under the rooks' great slams. The Golem's fists
 * split it into glowing cracks that run to its prey, which sinks into molten rock; the
 * Treant's boughs shatter it, and dust, splinters and leaves fly.
 *
 *   Quake3D.strike({ from, at, hot })   the blow lands at `from`; the ground breaks toward `at`
 *   Quake3D.open()                      it gives way under the prey: a molten pool, or churned earth
 *   Quake3D.close()                     and heals over, slowly
 *   Quake3D.stop()                      gone at once
 */
const Quake3D = (() => {

  const DUST = 0, DROP = 1, MOTE = 2;
  const COUNT = [[DUST, 110], [DROP, 60], [MOTE, 80]], ROCKS = 36, WIDE = 4.2, NEVER = 99;
  let swarm = null, ground = null, rocks = null, uni = null, run = null;

  const COLOURS = `
    uniform float uLift, uHot;
    vec3 glow(float h) {
      vec3 c = mix(vec3(0.012, 0.004, 0.002), vec3(0.42, 0.035, 0.004), smoothstep(0.05, 0.35, h));
      c = mix(c, vec3(1.5, 0.3, 0.02), smoothstep(0.32, 0.65, h));
      c = mix(c, vec3(2.3, 1.05, 0.14), smoothstep(0.62, 0.92, h));
      return mix(c, vec3(2.8, 2.0, 0.8), smoothstep(0.92, 1.2, h));
    }`;

  // half of everything flies up from the blow, the other half when the ground gives way
  const SWARM_VERT = `
    attribute vec4 seed; attribute float kind;
    uniform float uT, uOpen, uShut, uHot; uniform vec3 uFrom, uAt;
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vKind, vHigh, vWarm;
    ${Magic3D.RND}
    void main() {
      vec4 r = rnd(seed); bool late = r.w > 0.5;
      vec3 home = late ? uAt : uFrom; float age = uT - (late ? uOpen : 0.0), life, size;
      float a = seed.y * 6.2832, k = seed.z; vec3 out_ = vec3(cos(a), 0.0, sin(a)), p, flow = vec3(0.0, 1.0, 0.0);
      float warm = 0.0, pull = 0.0;
      if (kind < 0.5) {                                   // dust rolling out along the board
        life = 1.0 + 0.9 * r.x; float slow = (1.0 - exp(-3.6 * age)) / 3.6;
        p = home + out_ * (0.12 + slow * (0.9 + 3.4 * k * k)) + vec3(0.0, 0.05 + age * (0.14 + 0.5 * r.y * (1.0 - k)), 0.0);
        size = 0.18 + 0.2 * r.z + age * (0.45 + 0.3 * r.x); p.y = max(p.y, 0.03 + size * 0.24);
        warm = uHot * exp(-age * 3.2) * (1.0 - k * 0.6);
      } else if (kind < 1.5) {                            // spatters of lava, or splinters of wood
        life = 0.55 + 0.4 * r.x;
        vec3 v = out_ * (0.5 + 1.7 * k) + vec3(0.0, 1.9 + 2.4 * r.y, 0.0);
        p = home + out_ * 0.1 + v * age - vec3(0.0, 4.4 * age * age, 0.0);
        flow = normalize(v - vec3(0.0, 8.8 * age, 0.0)); pull = 1.0; size = mix(0.02 + 0.03 * r.z, 0.014 + 0.03 * r.z * r.z, uHot) * (1.0 - 0.4 * uHot * age / life); warm = uHot;
      } else if (uHot > 0.5) {                            // embers, floating up for as long as it's open
        life = 1.1; float turn = uT / life + seed.x; age = fract(turn) * life; vec4 q = rnd(seed + floor(turn) * 0.31);
        float born = uT - age, w = q.x * 6.2832 + age * 2.0;
        home = born > uOpen ? uAt : uFrom; if (born < 0.0 || born > uShut + 0.5) age = -1.0;
        p = home + vec3(cos(w), 0.0, sin(w)) * (0.08 + 0.42 * sqrt(q.y)) + vec3(0.0, 0.05 + age * (0.5 + 1.0 * q.z), 0.0);
        size = 0.012 + 0.018 * q.w; warm = 1.0;
      } else {                                            // leaves, fluttering down
        life = 1.5 + 0.8 * r.x; float f = age * 3.0 + k * 20.0;
        p = home + out_ * (0.15 + 0.75 * seed.x * (1.0 - exp(-2.5 * age))) + vec3(sin(f) * 0.08, 0.5 + 0.9 * r.y * (1.0 - exp(-4.0 * age)) - 0.5 * age, cos(f * 0.8) * 0.08);
        p.y = max(p.y, 0.03); size = 0.034 + 0.034 * r.z;
      }
      bool alive = age >= 0.0 && age <= life;
      float u = age / life; vUv = position.xy * 2.0; vSeed = r.xy; vAge = u; vKind = kind; vWarm = warm;
      vec4 eye = modelViewMatrix * vec4(p, 1.0);
      vec2 q = position.xy * size, f = normalize((viewMatrix * vec4(flow, 0.0)).xy + 0.0001);
      float spin = (r.x - 0.5) * 3.0 + (r.y - 0.5) * age * (kind > 1.5 ? 9.0 : 1.4), c = cos(spin), s = sin(spin);
      if (kind > 1.5 && uHot < 0.5) q *= vec2(0.3 + 0.65 * abs(sin(age * 6.0 + k * 9.0)), 1.35);
      if (pull > 0.5) { q *= uHot > 0.5 ? vec2(1.0, 1.5 + 0.35 * length(vec2(k, r.y - age * 2.0))) : vec2(0.4, 2.6); q = vec2(q.x * f.y + q.y * f.x, -q.x * f.x + q.y * f.y); } else q = mat2(c, s, -s, c) * q;
      vHigh = p.y + viewMatrix[1][0] * q.x + viewMatrix[1][1] * q.y;
      eye.xy += q;
      gl_Position = alive ? projectionMatrix * eye : vec4(2.0, 2.0, 2.0, 1.0);
    }`;

  const SWARM_FRAG = `
    uniform sampler2D uNoise;
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vKind, vHigh, vWarm;
    ${COLOURS}
    void main() {
      float d = 1.0 - dot(vUv, vUv), lit, veil; if (d <= 0.0) discard;
      if (vKind < 0.5) {
        float n = texture2D(uNoise, vUv * 0.3 + vSeed + vec2(0.0, -vAge * 0.2)).r;
        float k = smoothstep(0.46, 0.9, d * 0.55 + n * 0.95 - vAge * 0.2) * min(1.0, vAge * 14.0) * pow(1.0 - vAge, 1.3) * smoothstep(0.0, 0.16, vHigh);
        vec3 c = mix(vec3(0.15, 0.108, 0.068), vec3(0.075, 0.06, 0.055), uHot) * (0.35 + 0.45 * vUv.y + 1.3 * n);
        gl_FragColor = vec4(c + glow(0.62 * vWarm * n * 1.6) * vWarm * 0.8, 1.0);
        lit = veil = k * mix(0.6, 0.66, uHot);
      } else if (vKind < 1.5) {
        float edge = smoothstep(0.0, 0.35, d) * mix(1.0, smoothstep(-1.1, 0.4, vUv.y), uHot);
        gl_FragColor = vec4(mix(mix(vec3(0.36, 0.24, 0.13), vec3(0.46, 0.33, 0.19), vSeed.x) * (0.8 + 0.3 * vUv.x), glow(1.0 - 0.3 * vSeed.x - 0.5 * vAge + 0.2 * d), uHot), 1.0);
        lit = veil = edge * (1.0 - smoothstep(0.75, 1.0, vAge));
      } else {
        // a pointed leaf, folded a little along its midrib
        float half_ = 0.62 * pow(max(1.0 - vUv.y * vUv.y, 0.0), 1.25) * (1.0 - 0.3 * vUv.y), mid = 1.0 - smoothstep(0.0, 0.09, abs(vUv.x));
        float leaf = (1.0 - smoothstep(half_ - 0.12, half_, abs(vUv.x))) * (1.0 - smoothstep(0.7, 1.0, vAge)), fold = vUv.x > 0.0 ? 1.15 : 0.7;
        gl_FragColor = vec4(mix(mix(vec3(0.035, 0.075, 0.012), vec3(0.2, 0.17, 0.03), vSeed.y * vSeed.y) * (fold + 0.5 * mid), glow(1.1 - 0.6 * vAge), uHot), 1.0);
        lit = mix(leaf, d * d * (1.0 - vAge * vAge) * 1.4, uHot); veil = mix(leaf, d * d * 0.4, uHot);
      }
      ${Magic3D.finish("1.0, 1.05, 1.1")}
    }`;

  const GROUND_VERT = `
    varying vec2 vAt;
    void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

  // uCracks: how far each spot is from the nearest crack (r), and a number for the slab it's on (g) and for the crack (b)
  const GROUND_FRAG = `
    uniform sampler2D uNoise, uCracks; uniform float uT, uOpen, uShut, uPool, uHeat, uShow, uWide; uniform vec2 uLine;
    varying vec2 vAt;
    ${COLOURS}
    void main() {
      vec2 p = vAt; vec3 slab = texture2D(uCracks, p / uWide + 0.5).rgb;
      float n = texture2D(uNoise, p * 0.7 + 0.2).r, m = texture2D(uNoise, p * 2.3 + vec2(uT * 0.02, 0.0)).r;
      // it breaks where the blow landed, then along the way to the prey, then all round it
      float along = clamp(dot(p - uLine, -uLine) / max(dot(uLine, uLine), 0.001), 0.0, 1.0);
      float off = length(p - uLine * (1.0 - along)), broken = max(1.0 - length(p - uLine) / 0.62, 1.0 - off / 0.3) * smoothstep(0.0, 0.05, uT) ;
      broken *= 1.0 - smoothstep(0.0, 0.12, length(p - uLine) - uT * 6.5);
      float r = length(p), late = max(uT - uOpen, 0.0);
      broken = max(broken, (1.0 - r / (1.25 + 0.3 * n)) * smoothstep(0.0, 0.1, late) * (1.0 - smoothstep(0.0, 0.2, r - 0.2 - late * 5.0)));
      broken = clamp(broken * 1.7 + (n - 0.5) * 0.5 * step(0.001, broken), 0.0, 1.0);
      float big = smoothstep(0.1, 0.9, slab.b), wide = (0.006 + 0.05 * broken * broken) * (0.25 + 1.15 * big) * (0.45 + 1.1 * n), crack = (1.0 - smoothstep(wide * 0.45, wide, slab.r + (m - 0.5) * 0.02)) * smoothstep(0.45 - 0.4 * big, 0.7 - 0.4 * big, broken + 0.12);
      float rim = (1.0 - smoothstep(0.0, wide * 3.6, slab.r)) * smoothstep(0.02, 0.5, broken);
      // the pool, or the churned earth, under the prey
      float shore = r + (n - 0.5) * mix(0.55, 0.26, uHot) + (m - 0.5) * 0.1 + (slab.r - 0.06) * -0.5, pool = 1.0 - smoothstep(uPool - 0.05, uPool, shore);
      pool *= step(0.001, uPool);
      float flow = texture2D(uNoise, p * 0.9 + vec2(uT * 0.09, uT * 0.05)).r, skin = texture2D(uNoise, p * 1.9 - vec2(uT * 0.06, uT * 0.1) + flow * 0.5).r;
      float melt = 0.22 + 0.8 * smoothstep(0.32, 0.68, skin) - 0.3 * smoothstep(0.45, 0.7, flow);
      vec3 lava = glow(melt * (0.3 + 0.7 * uHeat)) * 0.75 + glow(0.8 * uHeat) * exp(-pow((shore - uPool + 0.03) / 0.04, 2.0)) * 0.5;
      vec3 hot = glow((0.3 + 0.38 * broken) * (0.3 + 0.7 * uHeat) + (m - 0.5) * 0.5 + 0.22 * (1.0 - smoothstep(0.0, wide * 0.5, slab.r)) * uHeat) * crack * 0.8 + glow(0.36 * uHeat) * rim * rim * 0.5;
      float clod = texture2D(uNoise, p * 4.6).r; vec3 soil = vec3(0.05, 0.031, 0.017) * (0.15 + 2.6 * smoothstep(0.35, 0.75, m * 0.5 + clod * 0.5)) * (0.6 + 0.8 * n);
      vec3 cold = soil * 0.25 * max(crack, rim * 0.6);
      float dark = max(crack * 0.95, rim * mix(0.5, 0.72, uHot)); dark = max(dark, broken * (0.25 + 0.75 * slab.g) * (0.5 + n) * mix(0.42, 0.8, uHot));
      gl_FragColor = vec4(mix(mix(cold, hot, uHot), mix(soil, lava, uHot), pool), 1.0);
      float lit = uShow, veil = mix(dark, 0.97, pool) * uShow;
      ${Magic3D.finish("1.0, 1.15, 1.2")}
    }`;

  // Broken slabs: cells that get smaller toward the middle, worked out once.
  function slabs(size) {
    const px = new Uint8Array(size * size * 4), seed = (x, y, k) => { const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      let x = ((i + 0.5) / size - 0.5) * WIDE, y = ((j + 0.5) / size - 0.5) * WIDE;
      const pack = 2.9 * Math.pow(Math.hypot(x, y) + 0.05, -0.3);
      // (jagged, not straight-sided: nudged about by waves of every size)
      let jx = 0, jy = 0;
      for (const [f, k] of [[2.3, 0.09], [5.1, 0.045], [11.7, 0.022], [23.9, 0.012]]) {
        jx += k * Math.sin(f * y + 1.7 * f + 1.3 * Math.sin(f * 0.8 * x)); jy += k * Math.sin(f * x + 0.6 * f + 1.3 * Math.sin(f * 0.9 * y));
      }
      x = (x + jx) * pack; y = (y + jy) * pack;
      const cx = Math.floor(x), cy = Math.floor(y);
      let next = 0, best = 9, bx = 0, by = 0, gx = 0, gy = 0, edge = 9;
      for (let v = cy - 1; v <= cy + 1; v++) for (let u = cx - 1; u <= cx + 1; u++) {
        const dx = u + seed(u, v, 1) - x, dy = v + seed(u, v, 2) - y, d = dx * dx + dy * dy;
        if (d < best) { best = d; bx = dx; by = dy; gx = u; gy = v; }
      }
      for (let v = gy - 2; v <= gy + 2; v++) for (let u = gx - 2; u <= gx + 2; u++) {
        if (u === gx && v === gy) continue;
        const dx = u + seed(u, v, 1) - x, dy = v + seed(u, v, 2) - y, ex = dx - bx, ey = dy - by;
        const e = ((bx + dx) * ex + (by + dy) * ey) / 2 / Math.hypot(ex, ey);
        if (e < edge) { edge = e; next = seed(Math.min(u, gx) * 3 + Math.max(u, gx), Math.min(v, gy) * 3 + Math.max(v, gy), 4); }
      }
      const o = (j * size + i) * 4;
      px[o] = Math.min(255, edge / pack * 255 * 2);             // in half-units of the board
      px[o + 1] = seed(gx, gy, 3) * 255; px[o + 2] = next * 255; px[o + 3] = 255;    // how big this crack is
    }
    const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  function build(scene) {
    const num = value => ({ value }), { uNoise } = Magic3D.shared();
    uni = {
      uT: num(-9), uOpen: num(NEVER), uShut: num(NEVER), uFrom: num(new THREE.Vector3()), uAt: num(new THREE.Vector3()), uLine: num(new THREE.Vector2()),
      uHot: num(1), uPool: num(0), uHeat: num(0), uShow: num(0), uWide: num(WIDE), uNoise, uCracks: num(slabs(256)), uLift: num(1),
    };
    ground = Magic3D.layer(scene, new THREE.PlaneGeometry(WIDE, WIDE), GROUND_VERT, GROUND_FRAG, uni, 4);
    ground.rotation.x = -Math.PI / 2;
    swarm = Magic3D.layer(scene, Magic3D.swarm(COUNT), SWARM_VERT, SWARM_FRAG, uni, 7);
    // chunks of stone (or timber) thrown up, tumbling and coming to rest
    const chunk = new THREE.IcosahedronGeometry(1, 1), at = chunk.attributes.position, by = {};
    for (let i = 0; i < at.count; i++) {
      const key = [at.getX(i), at.getY(i), at.getZ(i)].map(v => v.toFixed(2)).join();
      const k = by[key] || (by[key] = 0.6 + Math.random() * 0.55);
      at.setXYZ(i, at.getX(i) * k, at.getY(i) * k, at.getZ(i) * k);
    }
    chunk.computeVertexNormals();
    rocks = new THREE.InstancedMesh(chunk, new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), ROCKS);
    for (let i = 0; i < ROCKS; i++) rocks.setColorAt(i, new THREE.Color(1, 1, 1));
    rocks.castShadow = rocks.receiveShadow = true;
    rocks.frustumCulled = false;
    rocks.visible = false;
    scene.add(rocks);
    ready();
  }

  const all = () => [ground, swarm, rocks];
  const mat = new THREE.Matrix4(), pos = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), tint = new THREE.Color();

  function ready() {
    if (run && run.closed) stop();                   // only the scars were left
    if (!swarm || run) return;
    uni.uT.value = -9;
    size.setScalar(0); mat.compose(pos.set(0, -5, 0), turn, size);
    for (let i = 0; i < ROCKS; i++) rocks.setMatrixAt(i, mat);
    rocks.instanceMatrix.needsUpdate = true;
    Magic3D.warm(all(), () => run);
  }

  function throwRocks(mine) {
    mine.rocks = [];
    for (let i = 0; i < ROCKS; i++) {
      const a = Math.random() * Math.PI * 2, out = 0.4 + Math.random() * 1.5, wood = !mine.hot && i % 3;
      const s = 0.014 + 0.05 * Math.pow(Math.random(), 2.4);
      mine.rocks.push({
        late: i % 2 === 1, x: Math.cos(a) * out, z: Math.sin(a) * out, up: 1.5 + Math.random() * 2.6, near: 0.1 + Math.random() * 0.15, gone: 1.7 + Math.random() * 1.4,
        size: wood ? new THREE.Vector3(s * 0.4, s * 2.4, s * 0.4) : new THREE.Vector3(s, s * (0.6 + Math.random() * 0.5), s),
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: 5 + Math.random() * 12,
      });
      const k = 0.7 + Math.random() * 0.6;
      rocks.setColorAt(i, wood ? tint.setRGB(0.42 * k, 0.3 * k, 0.18 * k) : mine.hot ? tint.setRGB(0.034 * k, 0.027 * k, 0.025 * k) : tint.setRGB(0.16 * k, 0.11 * k, 0.07 * k));
    }
    rocks.instanceColor.needsUpdate = true;
  }

  function moveRocks(mine, t) {
    let some = false;
    mine.rocks.forEach((r, i) => {
      const age = t - (r.late ? uni.uOpen.value : 0), home = r.late ? uni.uAt.value : uni.uFrom.value, rest = r.size.x * 0.6;
      if (age < 0 || age > r.gone) size.setScalar(0);
      else {
        some = true;
        const land = r.up / 4.6, k = Math.min(age, land), skid = age > land ? (1 - Math.exp(-6 * (age - land))) * 0.05 : 0;
        const hop = age > land ? Math.max(0, r.up * 0.28 * (age - land) - 4.6 * (age - land) * (age - land)) : 0;
        pos.set(home.x + r.x * (r.near + k * 0.8 + skid), Math.max(rest, rest + r.up * k - 4.6 * k * k) + hop, home.z + r.z * (r.near + k * 0.8 + skid));
        turn.setFromAxisAngle(r.axis, r.spin * (k + skid * 2));
        size.copy(r.size).multiplyScalar(Math.min(1, (r.gone - age) / 0.35));
      }
      rocks.setMatrixAt(i, mat.compose(pos, turn, size));
    });
    rocks.instanceMatrix.needsUpdate = true;
    rocks.visible = some || t < uni.uOpen.value;
  }

  function strike({ from, at, hot }) {
    if (!swarm) build(Board3D.scene);
    stop();
    const mine = run = { zero: performance.now(), hot, closed: false };
    uni.uHot.value = hot ? 1 : 0;
    uni.uOpen.value = uni.uShut.value = NEVER;
    uni.uFrom.value.set(from.x, 0.03, from.z); uni.uAt.value.set(at.x, 0.03, at.z);
    uni.uLine.value.set(from.x - at.x, at.z - from.z);                 // the plane's y runs toward -z
    uni.uPool.value = 0; uni.uShow.value = uni.uHeat.value = 1;
    ground.position.set(at.x, 0.012, at.z);
    throwRocks(mine);
    ground.visible = swarm.visible = true;
    Board3D.addEffect(() => {
      if (run !== mine) return false;
      const t = uni.uT.value = (performance.now() - mine.zero) / 1000, open = t - uni.uOpen.value, shut = t - uni.uShut.value;
      uni.uLift.value = Math.pow(Gfx3D.dim, -0.6);
      uni.uPool.value = open < 0 ? 0 : 0.47 * (1 - Math.pow(1 - Math.min(1, open / 0.45), 3)) * (shut < 0 ? 1 : Math.pow(Math.max(0, 1 - shut / (hot ? 1.1 : 2.6)), 0.6));
      uni.uHeat.value = shut < 0 ? 1 : Math.max(0, 1 - shut / 3.4);
      uni.uShow.value = shut < 0 ? 1 : Math.max(0, Math.min(1, (4.6 - shut) / 1.6));
      moveRocks(mine, t);
      if (shut > 4.6) { stop(); return false; }
      return true;
    });
  }

  const now = () => (performance.now() - run.zero) / 1000;
  function open() { if (run) uni.uOpen.value = now(); }
  function close() { if (run) { uni.uShut.value = now(); run.closed = true; } }
  function stop() { run = null; if (swarm) for (const m of all()) m.visible = false; }

  return { build, ready, strike, open, close, stop };
})();
