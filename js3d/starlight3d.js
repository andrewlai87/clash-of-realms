"use strict";

/*
 * starlight3d.js — the Archmage's magic. He travels as starlight: he comes apart from the
 * hem up, the lights stream along his diagonal, and he forms again on the new square.
 * And his attack: lightning, leaping from his crook to the four crystals round his prey,
 * and from them all at once onto it.
 *
 *   Starlight3D.weave(g)              lets a figure dissolve (once, when it is built)
 *   Starlight3D.cut(g, y, way)        what shows of it: way 1 above height y, -1 below, 0 all of it
 *   Starlight3D.kindle(g)             its edge burns, instead of shining like stars
 *   Starlight3D.travel(opts)          the lights set out; then at(t) every frame, and arrive()
 *   Starlight3D.gather(lead, opts)    light streams into the crook
 *   Starlight3D.loose(opts)           the lightning
 *   Starlight3D.unmake(secs)          the victim goes up in stars for `secs`
 *   Starlight3D.stop()                gone at once
 */
const Starlight3D = (() => {

  const STAR = 0, DUST = 1, MOTE = 2, SPARK = 3, RISE = 4;
  const COUNT = [[STAR, 260], [DUST, 90], [MOTE, 70], [SPARK, 80], [RISE, 190]];
  const NEVER = 99;
  let swarm = null, bolts = null, uni = null, run = null, trip = null;

  // ---------- coming apart ----------
  // Every figure's materials know how to dissolve, so that nothing has to be prepared in the
  // middle of a game. uStar: x the height it has reached, y which side of it still shows
  // (1 above, -1 below, 0 all of it).
  // uEdge: the light along the edge, and how far ahead of it the figure is charred.

  const STARS = [0.75, 1.5, 2.6, 0], EMBERS = [3.4, 0.85, 0.1, 1];
  const threads = () => ({ cut: { value: new THREE.Vector2(0, 0) }, edge: { value: new THREE.Vector4(...STARS) } }), WHOLE = threads();

  function dissolves(m, star) {
    const before = m.userData.sewn || (m.userData.sewn = { compile: m.onBeforeCompile, key: m.customProgramCacheKey });
    m.onBeforeCompile = (s, r) => {
      before.compile.call(m, s, r);
      s.uniforms.uStar = star.cut; s.uniforms.uEdge = star.edge;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vStar;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvStar = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
          uniform vec2 uStar; uniform vec4 uEdge; varying vec3 vStar;
          float starGrain(vec3 p) {
            vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            vec4 h = vec4(0.0, 57.0, 113.0, 170.0) + dot(i, vec3(1.0, 57.0, 113.0));
            vec4 a = mix(fract(sin(h) * 43758.5453), fract(sin(h + 1.0) * 43758.5453), f.x);
            return mix(mix(a.x, a.y, f.y), mix(a.z, a.w, f.y), f.z);
          }`)
        .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
          float starEdge = 0.0, starChar = 0.0;
          if (uStar.y != 0.0) {
            float e = (vStar.y - uStar.x) * uStar.y + (starGrain(vStar * 34.0) - 0.5) * 0.17;
            if (e < 0.0) discard;
            starEdge = exp(-e * 26.0); starChar = exp(-e * 6.0) * uEdge.w;
          }`)
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ndiffuseColor.rgb *= 1.0 - 0.94 * starChar; totalEmissiveRadiance = totalEmissiveRadiance * (1.0 - starChar) + uEdge.rgb * starEdge;");
    };
    m.customProgramCacheKey = () => (before.key ? before.key.call(m) : "") + " starlight";
    m.needsUpdate = true;
    return m;
  }

  // once, when a figure is built
  function weave(g) {
    g.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.isMeshStandardMaterial && !m.userData.woven) { m.userData.woven = true; dissolves(m, WHOLE); } });
    return g;
  }

  // Gives a figure threads of its own (others wear the same materials), so it can come apart by itself.
  function unpick(g) {
    if (g.userData.threads) return g.userData.threads;
    const star = threads(), mine = new Map(), cloth = [], lights = [];
    const own = m => {
      if (!m.isMeshStandardMaterial) return m;
      if (!mine.has(m)) {
        const { sewn } = m.userData; delete m.userData.sewn;           // (functions, which a copy can't carry)
        const c = m.clone(); m.userData.sewn = c.userData.sewn = sewn;
        mine.set(m, dissolves(c, star));
      }
      return mine.get(m);
    };
    g.traverse(o => {
      if (!o.isMesh) return;
      const was = [].concat(o.material);
      if (!was.some(m => m.isMeshStandardMaterial)) { lights.push(o); return; }
      o.material = Array.isArray(o.material) ? was.map(own) : own(o.material);
      cloth.push({ o, layers: o.layers.mask, casts: o.castShadow });
    });
    return g.userData.threads = { star, cloth, lights };
  }

  // while it is coming apart the soft-shading pass must not take it for something whole
  function loosen(g, on) { for (const c of unpick(g).cloth) if (on) c.o.layers.set(1); else c.o.layers.mask = c.layers; }
  function shadow(g, on) { for (const c of unpick(g).cloth) c.o.castShadow = on && c.casts; }
  function cut(g, y, way) { unpick(g).star.cut.value.set(y, way); }
  function kindle(g) { unpick(g).star.edge.value.set(...EMBERS); }           // it burns away, instead of turning to starlight
  // the glowing parts of a figure go out for good as the cut passes them (on a layer nobody looks at)
  function douse(g, y, way = 1) { const v = new THREE.Vector3(); for (const o of unpick(g).lights) if ((y - o.getWorldPosition(v).y) * way > 0) o.layers.set(9); }

  // ---------- the lights ----------

  const FINISH = Magic3D.finish("1.15, 1.05, 1.0");
  const SWARM_VERT = `
    attribute vec4 seed; attribute float kind;
    uniform float uGo, uD, uF, uH, uT, uLead, uDie, uGone, uTall, uWide;
    uniform vec3 uFrom, uTo, uStaff, uCrook, uBody, uHit;
    varying vec2 vUv; varying float vLit, vPull, vWarm, vRay;
    ${Magic3D.RND}
    float smooth_(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
    void main() {
      vec4 r = rnd(seed); vec3 p, flow = vec3(0.0, 1.0, 0.0); float size, lit, pull = 0.0; bool alive;
      vec3 way = uTo - uFrom; float far = length(way); vec3 dir = way / max(far, 0.001), side = vec3(-dir.z, 0.0, dir.x);
      float a = r.x * 6.2832; vec3 out_ = vec3(cos(a), 0.0, sin(a));

      if (kind < 0.5) {                                   // himself, as stars: each keeps its place in him
        float f = seed.x, y = f * uH, wide = y < 0.55 ? mix(0.3, 0.17, y / 0.55) : y < 0.95 ? 0.2 : 0.1;
        vec3 home = out_ * wide * (0.55 + 0.45 * sqrt(r.y)); home = mix(home, uStaff, step(uH * 0.8, y)); home.y = y;
        float t = uGo - f * uD - (r.z - 0.5) * 0.05, fly = uF * (0.86 + 0.2 * r.w), u = t / fly, e = smooth_(u), mid = sin(3.1416 * clamp(u, 0.0, 1.0));
        float w = a + u * 4.5, thin = 0.05 + 0.16 * r.y;
        vec3 stream = vec3(0.0, 0.34 + 0.3 * r.z, 0.0) + (side * cos(w) + vec3(0.0, 1.0, 0.0) * sin(w)) * thin;
        p = mix(uFrom, uTo, e) + mix(home, stream, smooth_(mid * 1.25));
        flow = dir; pull = smooth_(mid * 1.6 - 0.35);
        alive = uGo > -5.0 && t > -0.07 && t < fly + 0.12;
        lit = smooth_((t + 0.07) / 0.07) * (1.0 - smooth_((t - fly) / 0.12)) * (0.75 + 0.5 * sin(uGo * 24.0 + r.x * 40.0) * (1.0 - pull));
        size = 0.03 + 0.05 * r.w * r.w;
      } else if (kind < 1.5) {                            // what drifts down behind them, along the diagonal
        float q = seed.x, when = 0.5 * uD + uF * (0.5 - sin(asin(1.0 - 2.0 * q) / 3.0)), life = 0.55 + 0.6 * r.w, age = uGo - when - 0.08 * r.z, u = age / life;
        p = mix(uFrom, uTo, q) + side * (r.x - 0.5) * 0.36 + vec3(0.0, 0.05 + (0.2 + 0.5 * r.y) * (1.0 - 0.75 * u), 0.0);
        alive = uGo > -5.0 && far > 0.1 && u > 0.0 && u < 1.0;
        lit = sin(3.1416 * pow(clamp(u, 0.0, 1.0), 0.5)) * (0.65 + 0.35 * sin(age * 17.0 + r.x * 40.0));
        size = 0.022 + 0.034 * r.z * r.z;
      } else if (kind < 2.5) {                            // light drawn up into the crook
        float life = 0.55, turn = uT / life + seed.x, age = fract(turn) * life, born = uT - age, u = age / life;
        r = rnd(seed + floor(turn) * 0.37);
        float w = r.x * 6.2832 + u * u * 5.0, k = 1.0 - u * u; vec3 o = vec3(cos(w), 0.0, sin(w)) * (0.2 + 0.6 * r.y) * k;
        p = uCrook + o + vec3(0.0, (r.z - 0.65) * 1.1 * k, 0.0);
        flow = normalize(-o + vec3(0.0, 0.3, 0.0) + vec3(-sin(w), 0.0, cos(w)) * 0.5); pull = 0.8;
        alive = born > -uLead && born < 0.1; lit = min(1.0, u * 4.0); size = 0.02 + 0.03 * r.w;
      } else if (kind < 3.5) {                            // sparks off whoever is struck
        float life = 0.4 + 0.35 * r.w, t0 = 0.3 + seed.x * 0.6, age = uT - t0, u = age / life;
        vec3 v = normalize(out_ + vec3(0.0, 1.5 * r.z - 0.2, 0.0)) * (1.3 + 2.2 * r.y);
        p = uHit + vec3(0.0, (r.x - 0.5) * uTall * 0.6, 0.0) + out_ * 0.15 + v * (1.0 - exp(-3.0 * age)) * 0.33 - vec3(0.0, 1.5 * age * age, 0.0);
        p.y = max(p.y, 0.03); flow = normalize(v - vec3(0.0, 3.0 * age, 0.0)); pull = 0.7;
        alive = u > 0.0 && u < 1.0; lit = 1.3 * (1.0 - u * u); size = 0.018 + 0.02 * r.w;
      } else {                                            // the victim, going up in stars
        float life = 0.8, turn = uT / life + seed.x, age = fract(turn) * life, born = uT - age, u = age / life;
        r = rnd(seed + floor(turn) * 0.37);
        float w = r.x * 6.2832 + u * 2.2;
        p = uBody + vec3(cos(w), 0.0, sin(w)) * (uWide * sqrt(r.y) + 0.26 * u * u) + vec3(0.0, uTall * clamp((born - uDie) / (uGone - uDie) + 0.16 * (r.w - 0.5), 0.0, 1.0) + u * u * (0.5 + 0.9 * r.z) + u * 0.1, 0.0);
        alive = born > uDie && born < uGone; lit = min(1.0, u * 9.0) * (1.0 - u * u) * (0.8 + 0.4 * sin(uT * 19.0 + r.y * 50.0));
        size = 0.026 + 0.045 * r.z * r.z;
      }

      vUv = position.xy * 2.0; vLit = lit; vPull = pull; vWarm = step(0.84, fract(seed.y * 7.13)); vRay = smoothstep(0.045, 0.07, size) * (1.0 - pull);
      size *= 2.1;
      vec2 q = position.xy * size * mix(vec2(1.0), vec2(0.5, 2.4), pull), f = normalize((viewMatrix * vec4(flow, 0.0)).xy + 0.0001);
      q = mix(q, vec2(q.x * f.y + q.y * f.x, -q.x * f.x + q.y * f.y), step(0.01, pull));
      vec4 eye = modelViewMatrix * vec4(p, 1.0);
      eye.xy += q;
      gl_Position = alive && lit > 0.0 ? projectionMatrix * eye : vec4(2.0, 2.0, 2.0, 1.0);
    }`;

  const SWARM_FRAG = `
    uniform float uLift; varying vec2 vUv; varying float vLit, vPull, vWarm, vRay;
    void main() {
      float d = dot(vUv, vUv); if (d >= 1.0) discard;
      vec2 v = abs(vUv);
      float core = exp(-d * 22.0), halo = exp(-d * 5.0) * (1.0 - d), ray = (exp(-v.x * 30.0) * exp(-v.y * 3.2) + exp(-v.y * 30.0) * exp(-v.x * 3.2)) * (1.0 - d) * vRay;
      vec3 tint = mix(vec3(0.22, 0.62, 1.7), vec3(1.5, 0.85, 0.25), vWarm), hot = mix(vec3(1.7, 2.1, 2.6), vec3(2.5, 2.1, 1.3), vWarm);
      gl_FragColor = vec4(hot * (core + 0.7 * ray) + tint * halo * 0.55, 1.0);
      float lit = vLit, veil = min(0.7, (core + halo * 0.55 + ray * 0.4)) * min(1.0, vLit) * 0.8;
      ${FINISH}
    }`;

  // ---------- the lightning ----------
  // Every bolt is a ribbon turned to the camera, bent by the graphics chip. uP holds where
  // they run between: 0 the crook, 1-4 the crystals, 5 the victim.

  const LINKS = 48;
  function boltGeometry() {
    const line = [], ends = [], bolt = [], twig = [], index = [];
    // from, to, first and last moment, width, how far it strays; then the forks off it
    const add = (from, to, start, until, wide, stray, forks, n = LINKS) => {
      const seed = Math.random() * 90;
      for (let k = 0; k <= forks; k++) {
        const m = k ? 26 : n, at = 0.12 + 0.68 * ((k - 1 + Math.random()) / Math.max(1, forks)), len = 0.16 + 0.24 * Math.random(), side = Math.random() * 6.28;
        const base = line.length / 2;
        for (let i = 0; i <= m; i++) for (const s of [-1, 1]) {
          line.push(i / m, s); ends.push(from, to, start, until); bolt.push(seed, wide * (k ? 0.5 : 1), stray, 0);
          twig.push(k ? 1 : 0, at, len, side);
        }
        for (let i = 0; i < m; i++) { const j = base + i * 2; index.push(j, j + 1, j + 2, j + 2, j + 1, j + 3); }
      }
    };
    for (let i = 0; i < 4; i++) {
      add(0, 1 + i, i * 0.035, 0.44, 0.045, 0.1, 1);                       // crook to crystal
      add(1 + i, 1 + (i + 1) % 4, 0.12 + i * 0.03, 0.6, 0.032, 0.15, 1, 40); // round the ring
      add(1 + i, 5, 0.3 + (i % 2) * 0.03, NEVER, 0.05, 0.16, 1, 40);       // and in
    }
    add(0, 5, 0.3, NEVER, 0.085, 0.1, 6, 72);
    for (let i = 0; i < 6; i++) add(5, 5, 0.33, NEVER, 0.03, 0.22, 0, 24);  // crawling over the victim
    const g = new THREE.BufferGeometry(), put = (name, a, n) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), n));
    put("position", new Array(line.length / 2 * 3).fill(0), 3);
    put("line", line, 2); put("ends", ends, 4); put("bolt", bolt, 4); put("twig", twig, 4);
    g.setIndex(index);
    return g;
  }

  const BOLT_VERT = `
    attribute vec2 line; attribute vec4 ends, bolt, twig;
    uniform float uT, uFor, uTall; uniform vec3 uP[6];
    varying float vAcross, vPower, vAlong;
    float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
    float bend(float x, float k) { float i = floor(x), f = x - i; return mix(hash(i + k), hash(i + 1.0 + k), f) - 0.5; }
    float stray(float s, float k) { return bend(s * 3.0, k) + 0.6 * bend(s * 7.0, k + 31.0) + 0.42 * bend(s * 17.0, k + 57.0) + 0.24 * bend(s * 37.0, k + 83.0); }
    float twitch(float s, float k) { return bend(s * 3.0, k) + 0.5 * bend(s * 7.0, k + 31.0) + 0.3 * bend(s * 13.0, k + 57.0); }
    vec3 A, B, U, V; float far, K;
    vec3 trunk(float s) {
      float ease = pow(4.0 * s * (1.0 - s), 0.75), wander = far * bolt.z * 2.0;
      return mix(A, B, s) + (U * stray(s, K) + V * stray(s, K + 113.0)) * wander * ease;
    }
    vec3 track(float s) {
      if (twig.x < 0.5) return trunk(s);
      float at = twig.y, L = far * twig.z; vec3 d = normalize(B - A);
      vec3 way = normalize(d * 0.8 + U * cos(twig.w + K) + V * sin(twig.w + K));
      return trunk(at) + way * s * L + (U * twitch(s, K + 211.0) + V * twitch(s, K + 307.0)) * L * 0.55 * min(1.0, s * 4.0);
    }
    vec3 at_(float i) { return i < 0.5 ? uP[0] : i < 1.5 ? uP[1] : i < 2.5 ? uP[2] : i < 3.5 ? uP[3] : i < 4.5 ? uP[4] : uP[5]; }
    void main() {
      float t = uT - ends.z, until = min(ends.w, uFor), step_ = floor(uT * 13.0 + hash(bolt.x) * 5.0);
      K = floor(bolt.x) + step_ * 17.0;
      A = at_(ends.x); B = at_(ends.y);
      if (ends.y > 4.5) {                                 // each strikes the victim somewhere else
        float h = hash(bolt.x + 3.0) - 0.5, w = hash(bolt.x + 7.0) * 6.2832;
        B += vec3(cos(w) * 0.1, h * uTall * 0.62, sin(w) * 0.1);
        if (ends.x > 4.5) { float w1 = hash(K + 1.0) * 6.2832, w2 = w1 + 1.2 + hash(K + 2.0) * 1.6;
          A = uP[5] + vec3(cos(w1) * 0.24, (hash(K + 3.0) - 0.5) * uTall * 0.8, sin(w1) * 0.24);
          B = uP[5] + vec3(cos(w2) * 0.24, (hash(K + 4.0) - 0.5) * uTall * 0.8, sin(w2) * 0.24); }
      }
      vec3 d = B - A; far = length(d); d /= max(far, 0.001);
      U = normalize(cross(d, abs(d.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))); V = cross(U, d);
      float s = line.x; vec3 p = track(s), q = track(min(1.0, s + 0.014)), o = track(max(0.0, s - 0.014));
      vec3 along = q - o, across = normalize(cross(along, cameraPosition - p) + 0.00001);
      float age = fract(uT * 13.0 + hash(bolt.x) * 5.0);          // it leaps afresh, and ebbs a little before it leaps again
      vPower = (0.72 + 0.28 * (1.0 - age)) * (0.75 + 0.5 * hash(K + 9.0)) * (1.0 - smoothstep(until - 0.16, until, uT)) * step(0.0, t) * step(uT, until);
      vPower *= step(s, t / 0.05 + 0.02) * (twig.x > 0.5 ? (1.0 - s) * 0.85 : 1.0);
      vPower *= 1.0 + 0.7 * exp(-max(0.0, uT - 0.3) * 9.0) * step(0.3, uT);
      float wide = bolt.y * (0.8 + 0.4 * vPower) * (twig.x > 0.5 ? 1.0 - 0.7 * s : 1.0);
      vAcross = line.y; vAlong = s * far * 6.0 + bolt.x;
      gl_Position = vPower > 0.001 ? projectionMatrix * modelViewMatrix * vec4(p + across * line.y * wide, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
    }`;

  const BOLT_FRAG = `
    uniform float uLift; uniform sampler2D uNoise; varying float vAcross, vPower, vAlong;
    void main() {
      float x = abs(vAcross), n = texture2D(uNoise, vec2(vAlong * 0.09, vAlong * 0.031)).r;
      float core = exp(-pow(x * (6.5 + 5.0 * (1.0 - n)), 2.0)), sheath = exp(-x * 5.5), haze = pow(1.0 - x, 2.0);
      gl_FragColor = vec4(vec3(1.9, 2.3, 3.0) * core + vec3(0.35, 0.8, 2.3) * sheath * 0.65 + vec3(0.12, 0.26, 1.0) * haze * 0.28, 1.0);
      float lit = vPower * (0.65 + 0.6 * n), veil = min(0.85, (core * 0.8 + sheath * 0.4 + haze * 0.16) * vPower);
      ${FINISH}
    }`;

  function build(scene) {
    const v3 = () => ({ value: new THREE.Vector3() }), num = value => ({ value }), { uNoise } = Magic3D.shared();
    uni = {
      uGo: num(-9), uD: num(1), uF: num(1), uH: num(1), uT: num(-9), uLead: num(0), uFor: num(0), uDie: num(NEVER), uGone: num(NEVER), uTall: num(1), uWide: num(0.24),
      uFrom: v3(), uTo: v3(), uStaff: v3(), uCrook: v3(), uBody: v3(), uHit: v3(), uNoise, uLift: num(1),
      uP: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
    };
    bolts = Magic3D.layer(scene, boltGeometry(), BOLT_VERT, BOLT_FRAG, uni, 7);
    swarm = Magic3D.layer(scene, Magic3D.swarm(COUNT), SWARM_VERT, SWARM_FRAG, uni, 8);
    ready();
  }

  function ready() {
    if (!swarm || run || trip) return;
    uni.uT.value = uni.uGo.value = -9;
    Magic3D.warm([bolts, swarm], () => run || trip);
  }

  const show = () => { if (swarm) { swarm.visible = !!(run || trip); bolts.visible = !!run && uni.uT.value > 0 && uni.uT.value < uni.uFor.value; } };

  // ---------- travelling ----------

  // from, to: the squares; tall: his height; staff: where his crook is, from his middle; part, fly: seconds coming apart, and on the way
  function travel({ from, to, tall, staff, part, fly }) {
    if (!swarm) build(Board3D.scene);
    trip = { gone: false };
    uni.uFrom.value.set(from.x, 0, from.z); uni.uTo.value.set(to.x, 0, to.z);
    uni.uStaff.value.set(staff.x, 0, staff.z);
    uni.uH.value = tall; uni.uD.value = part; uni.uF.value = fly;
    uni.uLift.value = 1;
    at(-0.08);
  }
  function at(t) { if (trip) { uni.uGo.value = t; show(); } }
  // he is there; what drifts behind him goes on falling
  function arrive() {
    const mine = trip, t0 = uni.uGo.value, now = performance.now();
    if (!mine) return;
    Board3D.addEffect(() => {
      if (trip !== mine) return false;
      at(t0 + (performance.now() - now) / 1000);
      if (uni.uGo.value < uni.uD.value + uni.uF.value + 1.2) return true;
      trip = null; uni.uGo.value = -9; show();
      return false;
    });
  }

  // ---------- fighting ----------

  // crook(v), crystal(i, v): fill in where they are; hit: the middle of the victim; body: its figure
  function gather(lead, { crook, crystal, hit, body, tall, wide = 0.24, lift = 0 }) {
    if (!swarm) build(Board3D.scene);
    const mine = run = { zero: performance.now() + lead * 1000, loosed: false }, P = uni.uP.value;
    uni.uLead.value = lead; uni.uTall.value = tall; uni.uWide.value = wide;
    uni.uFor.value = 0; uni.uDie.value = uni.uGone.value = NEVER;
    uni.uHit.value.copy(hit); P[5].copy(hit);
    Board3D.addEffect(() => {
      if (run !== mine) return false;
      const t = (performance.now() - mine.zero) / 1000;
      uni.uT.value = mine.loosed ? t : Math.min(t, -0.001);
      uni.uLift.value = Math.pow(Gfx3D.dim, -0.75);
      crook(uni.uCrook.value); P[0].copy(uni.uCrook.value);
      for (let i = 0; i < 4; i++) crystal(i, P[i + 1]);
      uni.uBody.value.copy(body.position); uni.uBody.value.y += lift;
      show();
      if (mine.loosed && t > Math.max(uni.uFor.value, uni.uGone.value > 90 ? 0 : uni.uGone.value) + 1.1) { stop(true); return false; }
      return true;
    });
  }
  function loose({ pour }) { if (run) { run.loosed = true; run.zero = performance.now(); uni.uFor.value = pour; } }
  function unmake(secs) {
    if (!run) return;
    uni.uDie.value = (performance.now() - run.zero) / 1000;
    uni.uGone.value = uni.uDie.value + secs;
  }

  function stop(spell) {
    run = null;
    if (spell !== true) { trip = null; if (uni) uni.uGo.value = -9; }
    if (uni) uni.uT.value = -9;
    show();
  }

  return { weave, unpick, loosen, shadow, cut, kindle, douse, build, ready, travel, at, arrive, gather, loose, unmake, stop };
})();
