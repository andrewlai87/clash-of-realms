"use strict";

/*
 * pyre3d.js — the Pyromancer's fire: the flames he wears, the streak of flame he travels
 * as, and the small sun he throws. Moved, coloured and torn by the graphics chip. The
 * Phoenix's burning tail is here too.
 *
 *   Pyre3D.clothe(g, hands)          flames about his feet and in his hands; returns a per-frame updater
 *   Pyre3D.plume(g, feathers)        flames along her tail feathers; returns a per-frame updater
 *   Pyre3D.travel(opts)              he burns away; then at(t) every frame, and arrive()
 *   Pyre3D.gather(lead, opts)        fire streams together over his head
 *   Pyre3D.hurl(opts)                it flies, and bursts on whoever is there
 *   Pyre3D.unmake(secs)              the victim crumbles into embers for `secs`
 *   Pyre3D.stop()                    gone at once
 */
const Pyre3D = (() => {

  const SMOKE = 0, TRAIL = 1, BURST = 2, CLING = 3, GATHER = 4, CINDER = 5, SPARK = 6, STREAK = 7, PILLAR = 8, FLECK = 9;
  const COUNT = [[SMOKE, 24], [BURST, 170], [CLING, 50], [TRAIL, 110], [GATHER, 100], [CINDER, 200], [SPARK, 60], [STREAK, 130], [PILLAR, 90], [FLECK, 80]];
  const NEVER = 99, ARC = 0.16;
  const lift = { value: 1 };
  let swarm = null, ball = null, soot = null, uni = null, run = null, trip = null;

  const GLOW = `
    uniform float uLift;
    vec3 glow(float h) {                                  // the colours of fire, from cool to white-hot
      vec3 c = mix(vec3(0.012, 0.007, 0.005), vec3(0.34, 0.022, 0.003), smoothstep(0.08, 0.32, h));
      c = mix(c, vec3(1.05, 0.19, 0.014), smoothstep(0.28, 0.58, h));
      c = mix(c, vec3(1.85, 0.58, 0.055), smoothstep(0.58, 0.88, h));
      return mix(c, vec3(2.6, 1.6, 0.5), smoothstep(0.88, 1.18, h));
    }`;
  const FINISH = Magic3D.finish("1.0, 1.22, 1.55");

  // a flame (1), an ember (2) or a puff of smoke (0), by vKind
  const FLAME_FRAG = `
    uniform sampler2D uNoise;
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vHeat, vKind, vHigh, vShow;
    ${GLOW}
    void main() {
      float d = 1.0 - dot(vUv, vUv), lit, veil;
      if (d <= 0.0) discard;
      if (vKind > 1.5) { gl_FragColor = vec4(glow(vHeat), 1.0); lit = d * d * 1.5; veil = d * 0.5; }
      else if (vKind < 0.5) {
        float n = texture2D(uNoise, vUv * 0.3 + vSeed + vec2(0.0, -vAge * 0.35)).r;
        float k = smoothstep(0.35, 1.0, d * 0.75 + n * 0.75 - vAge * 0.35) * min(1.0, vAge * 5.0) * (1.0 - vAge);
        gl_FragColor = vec4(0.02, 0.016, 0.015, 1.0); lit = k; veil = k * 0.55;
      } else {
        // a tongue: broad at its foot, licking to a point, eaten away as it cools
        float n = texture2D(uNoise, vUv * vec2(0.34, 0.22) + vSeed + vec2(0.0, -vAge * 0.5)).r * 0.62 + texture2D(uNoise, vUv * vec2(0.9, 0.5) + vSeed.yx + vec2(0.0, -vAge * 1.1)).r * 0.38;
        float k = smoothstep(0.5, 0.98, d * 0.6 + n * 1.05 - vAge * vAge * 0.6);
        float fade = min(1.0, vAge * 12.0 + 0.3) * (1.0 - vAge * vAge) * smoothstep(0.03, 0.17, vHigh);
        gl_FragColor = vec4(glow(vHeat * (0.42 + 0.5 * k)), 1.0); lit = k * fade * 0.62; veil = k * fade * 0.6;
      }
      lit *= vShow; veil *= vShow;
      ${FINISH}
    }`;

  const TURN = `
    vec4 stand(vec3 p, vec2 q, vec3 flow, float pull, float spin) {     // a square facing the camera, drawn out along its flight
      vec2 f = normalize((viewMatrix * vec4(flow, 0.0)).xy + 0.0001);
      spin *= 1.0 - pull; float c = cos(spin), s = sin(spin);
      q = mix(q, vec2(q.x * f.y + q.y * f.x, -q.x * f.x + q.y * f.y), pull);
      return vec4(mat2(c, s, -s, c) * q, 0.0, 0.0);
    }`;

  // ---------- the flames he wears ----------

  const FEET = 0, HAND = 1, MOTE = 2;
  const WEAR_VERT = `
    attribute vec4 seed; attribute float kind;
    uniform float uT, uStir; uniform vec3 uHands[2]; uniform vec2 uCut;
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vHeat, vKind, vHigh, vShow;
    ${Magic3D.RND} ${TURN}
    void main() {
      float life = kind < 0.5 ? 0.78 : kind < 1.5 ? 0.5 : 2.2, turn = uT / life + seed.x, u = fract(turn), age = u * life;
      vec4 r = rnd(seed + floor(mod(turn, 512.0)) * 0.37); float a = r.x * 6.2832, size, heat; vec3 p; vec2 shape = vec2(0.8, 1.55);
      if (kind < 0.5) {                                   // whirling up round his feet
        float w = a + age * 3.6, rad = mix(0.08, 0.2, u) * (0.35 + 0.75 * sqrt(r.y)) * (1.0 + 0.35 * uStir);
        p = vec3(cos(w) * rad, 0.09 + (0.5 + 0.2 * uStir) * u * (0.45 + 0.85 * r.z), sin(w) * rad);
        size = (0.19 + 0.13 * r.w) * (1.0 - 0.5 * u) * (1.0 + 0.3 * uStir); heat = 1.02 - 0.55 * u - 0.15 * r.y + (r.w - 0.5) * 0.3;
      } else if (kind < 1.5) {                            // cupped in each hand
        p = (seed.y < 0.5 ? uHands[0] : uHands[1]) + vec3(cos(a), 0.0, sin(a)) * 0.026 * r.y * (1.0 - u) + vec3(0.0, 0.01 + (0.12 + 0.08 * uStir) * u * (0.6 + 0.6 * r.z), 0.0);
        size = (0.1 + 0.05 * r.w) * (1.0 - 0.55 * u) * (1.0 + 0.5 * uStir); heat = 1.02 - 0.55 * u + (r.w - 0.5) * 0.2;
      } else {                                            // embers, adrift
        float w = a + age * 1.3;
        p = vec3(cos(w), 0.0, sin(w)) * (0.12 + 0.26 * r.y) + vec3(0.03 * sin(uT * 5.0 + r.z * 30.0), 0.15 + age * (0.4 + 0.25 * r.z), 0.0);
        size = 0.016 + 0.014 * r.w; heat = 1.0 - 0.65 * u; shape = vec2(1.0);
      }
      vUv = position.xy * 2.0; vSeed = r.zw; vAge = u; vHeat = heat; vKind = kind > 1.5 ? 2.0 : 1.0;
      vec4 at = modelMatrix * vec4(p, 1.0);
      vShow = uCut.y == 0.0 ? 1.0 : smoothstep(-0.12, 0.05, (at.y - uCut.x) * uCut.y);
      vec4 q = stand(at.xyz, position.xy * size * shape, vec3(0.0, 1.0, 0.0), 0.0, (r.x - 0.5) * 0.7);
      vHigh = at.y + viewMatrix[1][0] * q.x + viewMatrix[1][1] * q.y;
      gl_Position = vShow > 0.0 ? projectionMatrix * (viewMatrix * at + q) : vec4(2.0, 2.0, 2.0, 1.0);
    }`;

  let wear = null;
  function clothe(g, hands) {
    if (!wear) { wear = Magic3D.swarm([[FEET, 60], [HAND, 26], [MOTE, 14]]); wear.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 1.1); }
    const { uNoise } = Magic3D.shared();
    const u = { uT: { value: 0 }, uStir: { value: 0 }, uHands: { value: [new THREE.Vector3(0, -9, 0), new THREE.Vector3(0, -9, 0)] }, uCut: { value: new THREE.Vector2() }, uNoise, uLift: lift };
    const m = Magic3D.layer(g, wear, WEAR_VERT, FLAME_FRAG, u, 6);
    m.visible = m.frustumCulled = true;
    m.raycast = () => {};
    const s = new THREE.Vector3(), st = g.userData.star;
    return (secs, stir) => {
      u.uT.value = secs % 3600;
      u.uStir.value = stir;
      u.uCut.value.set(st.cut, st.way);
      hands.forEach((b, i) => {
        if (!b) return;
        b.updateWorldMatrix(true, false);
        const e = b.matrixWorld.elements;                // its own upward way, in board units
        s.set(e[4], e[5], e[6]).normalize().multiplyScalar(0.085);
        g.worldToLocal(u.uHands.value[i].setFromMatrixPosition(b.matrixWorld).add(s));
      });
    };
  }

  // ---------- the Phoenix's tail ----------

  // Every flame starts on a feather and is left behind where that feather was a moment ago,
  // so the fire follows the sweep of the tail, and streams out behind her when she flies.
  const FEATHERS = 5, FIRE = 0, ASH = 1;
  const PLUME_VERT = `
    attribute vec4 seed; attribute float kind;
    uniform float uT, uBig; uniform vec3 uRoot[${FEATHERS}], uTip[${FEATHERS}], uLag[${FEATHERS}];
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vHeat, vKind, vHigh, vShow;
    ${Magic3D.RND} ${TURN}
    void main() {
      float life = kind < 0.5 ? 0.55 : 1.5, turn = uT / life + seed.x, u = fract(turn), age = u * life;
      vec4 r = rnd(seed + floor(mod(turn, 512.0)) * 0.37);
      int i = int(min(seed.y * ${FEATHERS}.0, ${FEATHERS - 1}.0));
      vec3 root = uRoot[i], tip = uTip[i], lag = uLag[i], along = normalize(tip - root + 0.0001);
      float a = r.x * 6.2832, size, heat; vec3 p = mix(root, tip, sqrt(r.y)), flow; vec2 shape = vec2(1.0);
      p += vec3(cos(a), sin(a * 1.7), sin(a)) * 0.022 * uBig + lag * u * (0.75 + 0.5 * r.z);
      if (kind < 0.5) {
        p += (along * 0.16 * u + vec3(0.0, 0.05 * u + 0.17 * u * u, 0.0)) * uBig;
        flow = normalize(along * (1.0 - 0.6 * u) + vec3(0.0, 0.35 + 0.8 * u, 0.0) + lag * 3.0);
        size = (0.1 + 0.075 * r.w) * (1.0 - 0.45 * u); shape = vec2(0.72, 1.75); heat = 1.0 - 0.52 * u + (r.w - 0.5) * 0.25;
      } else {                                            // embers, adrift
        p += vec3(0.03 * sin(uT * 5.0 + r.z * 30.0), 0.04 + 0.3 * age * (0.5 + r.z), 0.03 * cos(uT * 4.0 + r.w * 30.0)) * uBig;
        flow = vec3(0.0, 1.0, 0.0); size = 0.012 + 0.012 * r.w; heat = 1.05 - 0.7 * u;
      }
      vUv = position.xy * 2.0; vSeed = r.zw; vAge = u; vHeat = heat; vKind = kind < 0.5 ? 1.0 : 2.0; vShow = 1.0;
      vec4 q = stand(p, position.xy * size * shape * uBig, flow, kind < 0.5 ? 0.85 : 0.0, (r.x - 0.5) * 0.6);
      vHigh = p.y + viewMatrix[1][0] * q.x + viewMatrix[1][1] * q.y;
      gl_Position = projectionMatrix * (viewMatrix * vec4(p, 1.0) + q);
    }`;

  let plumage = null;
  // feathers: [bone, the bone after it] near the end of each
  function plume(g, feathers) {
    if (feathers.length !== FEATHERS) { console.warn("the Phoenix's tail feathers have changed"); return () => {}; }
    plumage = plumage || Magic3D.swarm([[FIRE, 80], [ASH, 14]]);
    const { uNoise } = Magic3D.shared(), five = () => ({ value: feathers.map(() => new THREE.Vector3()) });
    const u = { uT: { value: 0 }, uBig: { value: 1 }, uRoot: five(), uTip: five(), uLag: five(), uNoise, uLift: lift };
    const m = Magic3D.layer(g, plumage, PLUME_VERT, FLAME_FRAG, u, 6);
    m.visible = true;
    m.raycast = () => {};
    const behind = feathers.map(() => new THREE.Vector3());          // where each tip was a moment ago
    let before = -1;
    return secs => {
      const gap = secs - before, keep = Math.exp(-gap / 0.16);
      before = secs;
      u.uT.value = secs % 3600;
      g.updateWorldMatrix(true, false);
      u.uBig.value = g.matrixWorld.getMaxScaleOnAxis();
      feathers.forEach(([from, to], i) => {
        to.updateWorldMatrix(true, false);
        const root = u.uRoot.value[i].setFromMatrixPosition(from.matrixWorld), tip = u.uTip.value[i].setFromMatrixPosition(to.matrixWorld);
        tip.addScaledVector(s.subVectors(tip, root), 0.55);           // the feather runs on past its last bone
        const was = behind[i];
        if (gap > 0.5 || gap < 0 || was.distanceTo(tip) > 1.6) was.copy(tip);      // set down somewhere else, not flown there
        else was.sub(tip).multiplyScalar(keep).add(tip);
        u.uLag.value[i].subVectors(was, tip).multiplyScalar(1.5).clampLength(0, 0.7);
      });
    };
  }
  const s = new THREE.Vector3();

  // ---------- travelling, and the small sun ----------

  const SWARM_VERT = `
    attribute vec4 seed; attribute float kind;
    uniform float uGo, uD, uF, uH, uT, uLead, uFly, uBurn, uDie, uGone, uTall, uWide;
    uniform vec3 uFrom, uTo, uA, uB, uSun, uFeet, uBody;
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vHeat, vKind, vHigh, vShow;
    ${Magic3D.RND} ${TURN}
    float smooth_(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
    vec3 flight(float t) { float s = pow(clamp(t / uFly, 0.0, 1.0), 1.5); return mix(uA, uB, s) + vec3(0.0, ${(ARC * 4).toFixed(2)} * s * (1.0 - s), 0.0); }
    void main() {
      vec4 r = rnd(seed); vec3 p, flow = vec3(0.0, 1.0, 0.0); float size, heat, u, age, pull = 0.0, look = 1.0; bool alive; vec2 shape = vec2(1.0);
      float a = r.x * 6.2832, rad = sqrt(r.y); vec3 out_ = vec3(cos(a), 0.0, sin(a));

      if (kind < 0.5) {                                   // smoke, off the top of the blaze
        age = uT - uFly - 0.08 - seed.x * 0.7; u = age / 1.4; alive = u > 0.0 && u < 1.0; look = 0.0;
        p = uB + out_ * 0.34 * rad + vec3(0.0, 0.25 + age * (0.7 + 0.5 * r.z), 0.0); size = 0.42 + age * 0.6; heat = 0.0;
      } else if (kind < 1.5) {                            // what the sun leaves behind it in the air
        float born = seed.x * uFly * 0.97, life = 0.3 + 0.3 * r.w; age = uT - born; u = age / life; alive = u > 0.0 && u < 1.0;
        vec3 way = flight(born + 0.02) - flight(born - 0.02), dir = normalize(way + 0.0001);
        p = flight(born) + (out_ * 0.13 + vec3(0.0, 0.16 * (r.z - 0.5), 0.0)) * (1.0 - 0.3 * u) + dir * 0.35 * age + vec3(0.0, 0.5 * age * age, 0.0);
        flow = dir; pull = 1.0 - smooth_(u * 1.4 - 0.2); shape = mix(vec2(1.0), vec2(0.75, 1.7), pull);
        size = (0.2 + 0.14 * r.w) * (1.0 - 0.35 * u); heat = 1.08 - 0.95 * u + (r.w - 0.5) * 0.25;
      } else if (kind < 2.5) {                            // bursting, and rolling out over the board
        age = uT - uFly - seed.x * 0.09; float life = 0.6 + 0.35 * r.w; u = age / life; alive = u > 0.0 && u < 1.0;
        float low = step(0.42, r.z), slow = (1.0 - exp(-4.2 * age)) / 4.2;
        vec3 v = low > 0.5 ? out_ * (2.2 + 3.3 * r.w) : normalize(out_ * (0.4 + rad) + vec3(0.0, 0.3 + 1.2 * r.y, 0.0)) * (1.6 + 2.0 * r.w);
        p = uB + v * slow; if (low > 0.5) p.y = mix(uB.y, 0.12, smooth_(age * 7.0)) + age * age * 1.5; else p.y += age * age * 0.9;
        size = 0.2 + 0.24 * r.y * r.w + age * 0.62; p.y = max(p.y, 0.05 + size * 0.28);
        heat = 1.2 - age * 1.9 + (r.y - 0.5) * 0.45;
      } else if (kind < 3.5) {                            // clinging to the victim
        float life = 0.48, turn = uT / life + seed.x; u = fract(turn); age = u * life; r = rnd(seed + floor(turn) * 0.37); a = r.x * 6.2832;
        float born = uT - age; alive = born > uFly && born < uBurn;
        float left = 1.0 - clamp((born - uDie) / (uGone - uDie), 0.0, 1.0);        // only what still stands burns
        p = uBody + vec3(cos(a), 0.0, sin(a)) * uWide * (0.6 + 0.5 * r.w) + vec3(0.0, uTall * r.y * 0.9 * left + age * (0.7 + 0.5 * r.z), 0.0);
        size = (0.17 + 0.17 * r.w) * (1.0 - 0.3 * u); heat = 0.92 - u * 0.6 + (r.w - 0.5) * 0.3; shape = vec2(0.8, 1.5);
      } else if (kind < 4.5) {                            // fire drawn up from round his feet into the sun
        float life = 0.5, turn = uT / life + seed.x; u = fract(turn); age = u * life; r = rnd(seed + floor(turn) * 0.37);
        float born = uT - age; alive = born > -uLead && uT < 0.0;
        float w = r.x * 6.2832 + u * 3.4, k = 1.0 - u * u; vec3 round_ = vec3(cos(w), 0.0, sin(w));
        vec3 low = uFeet + round_ * (0.42 + 0.35 * r.y) + vec3(0.0, 0.1 + 0.9 * r.z, 0.0);
        p = mix(low, uSun, u * u) + round_ * 0.2 * sin(3.1416 * u);
        flow = normalize(uSun - p + vec3(-sin(w), 0.0, cos(w)) * 0.5 * k); pull = 0.9;
        look = step(0.55, r.w) + 1.0; size = look > 1.5 ? 0.028 : 0.13 * (1.0 - 0.4 * u); shape = look > 1.5 ? vec2(0.8, 2.0) : vec2(0.6, 1.9);
        heat = 0.6 + 0.55 * u; u *= 0.6;
      } else if (kind < 5.5) {                            // the victim, crumbling to embers from the crown down
        float when = uDie + seed.x * (uGone - uDie), life = 0.55 + 0.75 * r.w; age = uT - when; u = age / life; alive = u > 0.0 && u < 1.0; look = 2.0;
        float up = step(0.6, r.z);
        p = uBody + out_ * uWide * rad * 1.15 + vec3(0.0, uTall * (1.0 - seed.x) * 1.02, 0.0) + out_ * 0.22 * age;
        p += up > 0.5 ? vec3(0.05 * sin(uT * 6.0 + r.x * 30.0), 0.55 * age + 0.3 * age * age, 0.05 * cos(uT * 5.0 + r.w * 30.0)) : vec3(0.0, -1.7 * age * age, 0.0);
        p.y = max(p.y, 0.025); size = 0.014 + 0.024 * r.w * r.w; heat = 1.05 - 0.8 * u + 0.12 * sin(uT * 23.0 + r.y * 50.0);
      } else if (kind < 6.5) {                            // sparks
        float life = 0.45 + 0.4 * r.w; age = uT - uFly - seed.x * 0.05; u = age / life; alive = u > 0.0 && u < 1.0; look = 2.0;
        vec3 v = normalize(out_ + vec3(0.0, 0.2 + 1.5 * r.z, 0.0)) * (1.8 + 3.0 * r.y);
        p = uB + v * (1.0 - exp(-2.6 * age)) * 0.42 - vec3(0.0, 1.2 * age * age, 0.0); p.y = max(p.y, 0.03);
        flow = normalize(v - vec3(0.0, 2.4 * age, 0.0)); pull = 0.8; size = 0.02 + 0.018 * r.w; shape = vec2(0.7, 2.4); heat = 1.2 - 0.6 * u;
      } else if (kind < 7.5) {                            // the streak he travels as
        float q = seed.x, start = uD * 0.45, run_ = uF - start + 0.03, when = start + run_ * (0.5 - sin(asin(1.0 - 2.0 * q) / 3.0));
        vec3 way = uTo - uFrom, dir = normalize(way + 0.0001), side = vec3(-dir.z, 0.0, dir.x);
        float life = 0.3 + 0.3 * r.w; age = uGo - when; u = age / life; alive = uGo > -5.0 && u > 0.0 && u < 1.0;
        float w = q * length(way) * 4.5 + a * 0.3;
        p = mix(uFrom, uTo, q) + side * (cos(w) * 0.09 + (r.y - 0.5) * 0.14) + vec3(0.0, 0.36 + sin(w) * 0.09 + (r.z - 0.5) * 0.16, 0.0);
        p += dir * 0.9 * (1.0 - exp(-4.0 * age)) * 0.3 + vec3(0.0, 0.9 * age * age, 0.0);
        flow = dir; pull = 1.0 - smooth_(u * 1.5 - 0.35); shape = mix(vec2(0.9, 1.3), vec2(0.7, 2.0), pull);
        size = (0.19 + 0.15 * r.w) * (1.0 - 0.4 * u); heat = 1.12 - 0.95 * u + (r.w - 0.5) * 0.25;
      } else if (kind < 8.5) {                            // fire closing over him, and opening to let him out
        float there = step(0.5, r.z), life = 0.24 + 0.12 * r.w, t0 = there > 0.5 ? uF - 0.05 : -0.07; age = uGo - t0 - seed.x * (uD + 0.02); u = age / life;
        alive = uGo > -5.0 && u > 0.0 && u < 1.0; float w = a + age * 5.0;
        p = (there > 0.5 ? uTo : uFrom) + vec3(cos(w), 0.0, sin(w)) * (0.12 + 0.12 * r.y) * (1.0 - 0.35 * u);
        p.y = 0.08 + uH * 0.56 * seed.x + age * (0.5 + 0.4 * r.y);
        size = (0.25 + 0.15 * r.w) * (1.0 - 0.35 * u); heat = 1.05 - 0.7 * u + (r.w - 0.5) * 0.3; shape = vec2(0.8, 1.55);
      } else {                                            // embers left along the way
        float q = seed.x, when = uD * 0.45 + (uF - uD * 0.45) * (0.5 - sin(asin(1.0 - 2.0 * q) / 3.0)), life = 0.6 + 0.6 * r.w; age = uGo - when - 0.05; u = age / life;
        alive = uGo > -5.0 && u > 0.0 && u < 1.0; look = 2.0;
        p = mix(uFrom, uTo, q) + out_ * 0.17 * rad + vec3(0.04 * sin(uGo * 7.0 + a), 0.3 + 0.25 * r.z + (r.y - 0.45) * 0.7 * age, 0.0); p.y = max(p.y, 0.03);
        size = 0.018 + 0.02 * r.z; heat = 1.12 - 0.8 * u;
      }

      vUv = position.xy * 2.0; vSeed = r.zw; vAge = clamp(u, 0.0, 1.0); vHeat = heat; vKind = look; vShow = 1.0;
      vec4 q = stand(p, position.xy * size * shape, flow, pull, (r.x - 0.5) * 1.2 + (r.w - 0.5) * age * 2.5);
      vHigh = look > 1.5 ? 1.0 : p.y + viewMatrix[1][0] * q.x + viewMatrix[1][1] * q.y;
      gl_Position = alive ? projectionMatrix * (modelViewMatrix * vec4(p, 1.0) + q) : vec4(2.0, 2.0, 2.0, 1.0);
    }`;

  // The sun itself: one square to the camera, drawn as a churning globe with a crown of fire
  // that streams away behind it as it flies.
  const BALL_VERT = `
    uniform vec3 uSun, uWake; uniform float uBig; varying vec2 vAt, vWake;
    void main() {
      vAt = position.xy * 4.4;
      vWake = (viewMatrix * vec4(uWake, 0.0)).xy;
      vec4 eye = modelViewMatrix * vec4(uSun, 1.0); eye.xy += vAt * uBig; eye.z += uBig;
      gl_Position = projectionMatrix * eye;
    }`;
  const BALL_FRAG = `
    uniform sampler2D uNoise; uniform float uT; varying vec2 vAt, vWake;
    ${GLOW}
    void main() {
      vec2 p = vAt; float r = length(p), w = length(vWake); if (r > 2.2) discard;
      vec2 back = w > 0.001 ? vWake / w : vec2(0.0, 1.0);
      float behind = max(0.0, dot(p, back)); vec2 squeezed = p - back * behind * 0.45 * min(1.0, w); float rr = length(squeezed);
      // the crown: tongues torn off the edge
      vec2 dir = squeezed / max(rr, 0.001);
      float n = texture2D(uNoise, dir * 0.21 + back * -uT * 0.55 + rr * 0.1).r, m = texture2D(uNoise, p * 0.23 - back * uT * 1.3 + 0.4).r;
      float reach = 0.98 + (n * 0.62 + m * 0.55 - 0.42) * (0.55 + 0.6 * min(1.0, behind));
      float crown = 1.0 - smoothstep(reach - 0.42, reach + 0.06, rr);
      vec3 c = glow(1.12 - 0.62 * smoothstep(0.75, 1.75, rr) + (m - 0.5) * 0.4) * crown;
      float veil = crown * 0.75;
      // the globe: a boiling surface, darker crust drifting over white heat
      if (r < 1.0) {
        float z = sqrt(1.0 - r * r); vec2 q = p / (0.55 + z) * 0.3 + vec2(uT * 0.13, uT * 0.05);
        float warp = texture2D(uNoise, q * 1.3 - uT * 0.09).r, boil = texture2D(uNoise, q + warp * 0.32).r, fine = texture2D(uNoise, q * 2.9 + warp * 0.5 + uT * 0.12).r;
        float h = 0.38 + 1.05 * smoothstep(0.28, 0.72, boil * 0.7 + fine * 0.35) + 0.22 * z;
        float body = smoothstep(1.0, 0.86, r);
        c = mix(c, glow(h) * (0.72 + 0.4 * z), body); veil = mix(veil, 0.95, body);
      }
      c += vec3(0.9, 0.24, 0.03) * exp(-r * 1.7) * 0.4 * smoothstep(2.2, 1.0, r);          // the air glowing round it
      gl_FragColor = vec4(c, 1.0); float lit = 1.0;
      ${FINISH}
    }`;

  // what is left on the board: soot, with fire still in the cracks
  const SOOT_VERT = `varying vec2 vUv; void main() { vUv = position.xy * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const SOOT_FRAG = `
    uniform sampler2D uNoise; uniform float uShow, uHeat; varying vec2 vUv;
    ${GLOW}
    void main() {
      float r = length(vUv), a = atan(vUv.y, vUv.x), n = texture2D(uNoise, vUv * 0.42 + 0.17).r, m = texture2D(uNoise, vUv * 1.3).r, ray = texture2D(uNoise, vec2(cos(a), sin(a)) * 0.5).r;
      float k = 1.0 - smoothstep(0.3, 0.95, r + (n - 0.5) * 0.35 + (ray - 0.5) * 0.7);
      float crack = 1.0 - smoothstep(0.0, 0.05, abs(m - 0.5)), hot = crack * k * uHeat;
      gl_FragColor = vec4(glow(0.35 + 0.65 * uHeat) * hot, 1.0);
      float lit = uShow, veil = k * 0.8 * uShow;
      ${FINISH}
    }`;

  function build(scene) {
    const v3 = () => ({ value: new THREE.Vector3() }), num = value => ({ value }), { uNoise } = Magic3D.shared();
    uni = {
      uGo: num(-9), uD: num(1), uF: num(1), uH: num(1), uT: num(-9), uLead: num(0), uFly: num(1), uBurn: num(0), uDie: num(NEVER), uGone: num(NEVER + 1), uTall: num(1), uWide: num(0.2),
      uFrom: v3(), uTo: v3(), uA: v3(), uB: v3(), uSun: v3(), uFeet: v3(), uBody: v3(), uWake: v3(), uBig: num(0.001), uNoise, uLift: lift,
    };
    soot = Magic3D.layer(scene, new THREE.PlaneGeometry(1.5, 1.5), SOOT_VERT, SOOT_FRAG, { uShow: num(0), uHeat: num(0), uNoise, uLift: lift }, 4);
    soot.rotation.x = -Math.PI / 2;
    swarm = Magic3D.layer(scene, Magic3D.swarm(COUNT), SWARM_VERT, FLAME_FRAG, uni, 7);
    ball = Magic3D.layer(scene, new THREE.PlaneGeometry(1, 1), BALL_VERT, BALL_FRAG, uni, 8);
    ready();
  }

  const all = () => [soot, swarm, ball];
  function ready() {
    if (!swarm || run || trip) return;
    uni.uT.value = uni.uGo.value = -9;
    Magic3D.warm(all(), () => run || trip);
  }

  // from, to: the squares; tall: his height; part, fly: seconds burning away, and on the way
  function travel({ from, to, tall, part, fly }) {
    if (!swarm) build(Board3D.scene);
    trip = {};
    uni.uFrom.value.set(from.x, 0, from.z); uni.uTo.value.set(to.x, 0, to.z);
    uni.uH.value = tall; uni.uD.value = part; uni.uF.value = fly;
    at(-0.08);
  }
  const show = () => { if (swarm) swarm.visible = !!(run || trip); };
  function at(t) { if (trip) { uni.uGo.value = t; show(); } }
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

  const a = new THREE.Vector3(), b = new THREE.Vector3();
  function flight(v, t) {
    const s = Math.pow(Math.max(0, Math.min(1, t / uni.uFly.value)), 1.5);
    return v.lerpVectors(uni.uA.value, uni.uB.value, s).add({ x: 0, y: ARC * 4 * s * (1 - s), z: 0 });
  }

  // over: fills in where the sun gathers; feet: the caster's square; hit: the middle of the victim; body: its figure; big: how large the sun grows
  function gather(lead, { over, feet, hit, body, tall, wide = 0.2, lift: off = 0, big = 0.25 }) {
    if (!swarm) build(Board3D.scene);
    stop(true);
    const mine = run = { zero: performance.now() + lead * 1000, loosed: false, big };
    uni.uLead.value = lead; uni.uTall.value = tall; uni.uWide.value = wide;
    uni.uFly.value = 1; uni.uBurn.value = 0; uni.uDie.value = NEVER; uni.uGone.value = NEVER + 1;
    uni.uB.value.copy(hit); uni.uFeet.value.set(feet.x, 0, feet.z); uni.uWake.value.set(0, 0.35, 0);
    soot.position.set(body.position.x, 0.012, body.position.z);
    Board3D.addEffect(() => {
      if (run !== mine) return false;
      const t = mine.loosed ? (performance.now() - mine.zero) / 1000 : Math.min((performance.now() - mine.zero) / 1000, -0.001), fly = uni.uFly.value;
      uni.uT.value = t;
      lift.value = Math.pow(Gfx3D.dim, -0.75);
      uni.uBody.value.copy(body.position); uni.uBody.value.y += off;
      show();
      if (!mine.loosed) {
        over(uni.uSun.value);
        const k = Math.max(0, Math.min(1, 1 + t / lead));
        uni.uBig.value = Math.max(0.001, big * (0.12 + 0.88 * k * k * (3 - 2 * k)) * Math.min(1, k * 6) * (1 + 0.05 * Math.sin(t * 31)));
        ball.visible = true;
      } else {
        ball.visible = t < fly;
        flight(uni.uSun.value, t);
        uni.uWake.value.copy(flight(a, t - 0.02)).sub(flight(b, t + 0.02)).normalize().multiplyScalar(0.4 + Math.min(0.9, t * 5));
        uni.uBig.value = big;
      }
      const k = soot.material.uniforms, since = t - fly;
      soot.visible = mine.loosed && since > 0.05;
      if (soot.visible) {
        k.uShow.value = Math.min(1, (since - 0.05) / 0.25) * Math.max(0, Math.min(1, (5.5 - since) / 1.8));
        k.uHeat.value = Math.max(0, 1 - since / 3.2);
        if (since > 5.5) { stop(true); return false; }
      }
      return true;
    });
  }

  function hurl({ fly, burn }) {
    if (!run) return;
    uni.uA.value.copy(uni.uSun.value);
    run.loosed = true; run.zero = performance.now();
    uni.uFly.value = fly; uni.uBurn.value = fly + burn;
  }

  function unmake(secs) {
    if (!run) return;
    uni.uDie.value = (performance.now() - run.zero) / 1000;
    uni.uGone.value = uni.uDie.value + secs;
    uni.uBurn.value = uni.uGone.value - 0.12;
  }

  function stop(spell) {
    run = null;
    if (spell !== true) { trip = null; if (uni) uni.uGo.value = -9; }
    if (!swarm) return;
    uni.uT.value = -9; lift.value = 1;
    ball.visible = soot.visible = false;
    show();
  }

  return { clothe, plume, build, ready, travel, at, arrive, gather, hurl, unmake, stop };
})();
