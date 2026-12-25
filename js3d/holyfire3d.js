"use strict";

/*
 * holyfire3d.js — the Seraph's judgement. Shafts of light open above her prey while
 * gold streams into her raised sword; she brings it down, and a pillar of white-gold
 * fire falls from the sky. What it takes rises as sparks, and feathers drift down over
 * a golden seal on the board.
 *
 *   HolyFire3D.gather(lead, opts)   shafts of light, and gold into the sword
 *   HolyFire3D.loose(opts)          the pillar falls
 *   HolyFire3D.unmake(secs)         the victim rises as sparks for `secs`; then feathers
 *   HolyFire3D.stop()               gone at once
 */
const HolyFire3D = (() => {

  const MOTE = 0, FALL = 1, ROLL = 2, SPARK = 3, RISE = 4, FEATHER = 5;
  const COUNT = [[ROLL, 130], [FALL, 60], [MOTE, 90], [SPARK, 60], [RISE, 170], [FEATHER, 20]];
  const NEVER = 99;
  let swarm = null, pillar = null, shafts = null, seal = null, uni = null, run = null;

  const COLOURS = `
    uniform float uLift;
    vec3 glow(float h) {
      vec3 c = mix(vec3(0.03, 0.012, 0.002), vec3(0.55, 0.16, 0.015), smoothstep(0.08, 0.34, h));
      c = mix(c, vec3(1.35, 0.6, 0.08), smoothstep(0.3, 0.62, h));
      c = mix(c, vec3(2.1, 1.35, 0.42), smoothstep(0.6, 0.9, h));
      return mix(c, vec3(2.9, 2.5, 1.6), smoothstep(0.9, 1.2, h));
    }`;
  const FINISH = Magic3D.finish("1.0, 1.35, 1.7");

  const SWARM_VERT = `
    attribute vec4 seed; attribute float kind;
    uniform float uT, uLead, uFor, uDie, uGone, uTall; uniform vec3 uTip, uAt, uBody;
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vHeat, vKind, vHigh, vPull;
    ${Magic3D.RND}
    void main() {
      float life = kind < 0.5 ? 0.7 : kind < 1.5 ? 0.3 : kind < 2.5 ? 0.66 : kind < 3.5 ? 0.85 : kind < 4.5 ? 0.95 : 2.6;
      float turn = uT / life + seed.x, age = fract(turn) * life, born = uT - age;
      vec4 r = rnd(seed + floor(turn) * 0.37);
      float from = 0.05, until = uFor - 0.1;
      if (kind < 0.5) { from = -uLead; until = -0.2; }
      else if (kind > 3.5 && kind < 4.5) { from = uDie; until = uGone; }
      bool alive = born >= from && born <= until;
      if (kind > 4.5) { r = rnd(seed); age = uT - uDie - 0.25 - 0.55 * r.x; life *= 0.7 + 0.3 * r.z; alive = age >= 0.0 && age <= life; }
      float u = age / life, a = r.x * 6.2832, rad = sqrt(r.y), size, heat, pull = 0.0;
      vec3 out_ = vec3(cos(a), 0.0, sin(a)), p, flow = vec3(0.0, 1.0, 0.0);

      if (kind < 0.5) {                                   // gold, drawn up into the sword
        float w = a + u * u * 5.0, k = 1.0 - u * u;
        vec3 o = vec3(cos(w), 0.0, sin(w)) * (0.25 + 0.75 * r.y) * k;
        p = uTip + o + vec3(0.0, -(0.3 + 1.3 * r.z) * k, 0.0);
        flow = normalize(vec3(-o.x, 0.9, -o.z) + vec3(-sin(w), 0.0, cos(w)) * 0.6); pull = 1.0;
        size = 0.035 + 0.04 * r.w; heat = 0.55 + 0.6 * u;
      } else if (kind < 1.5) {                            // fire pouring down the pillar's sides
        p = uAt + out_ * (0.1 + 0.2 * rad) + vec3(0.0, 3.6 * (1.0 - u), 0.0);
        pull = 1.0; size = 0.17 + 0.16 * r.z; heat = 0.95 - 0.35 * rad;
      } else if (kind < 2.5) {                            // bursting over the board, and curling up
        float slow = (1.0 - exp(-4.4 * age)) / 4.4;
        p = uAt + out_ * (0.1 + slow * (1.4 + 3.3 * r.w)) + vec3(0.0, 0.08 + age * age * (1.6 + 2.2 * r.z), 0.0);
        size = 0.2 + 0.2 * r.z + age * 0.7; p.y = max(p.y, 0.04 + size * 0.28);
        heat = 1.12 - age * 1.45 + (r.w - 0.5) * 0.35;
      } else if (kind < 3.5) {                            // sparks
        vec3 v = normalize(out_ + vec3(0.0, 0.4 + 1.6 * r.z, 0.0)) * (1.6 + 2.6 * r.w);
        p = uAt + vec3(0.0, 0.15, 0.0) + v * (1.0 - exp(-2.2 * age)) * 0.5 - vec3(0.0, 0.8 * age * age, 0.0);
        size = 0.02 + 0.024 * r.y; heat = 1.2 - 0.7 * u;
      } else if (kind < 4.5) {                            // the victim, rising as sparks
        float w = a + u * 2.6;
        p = uBody + vec3(cos(w), 0.0, sin(w)) * (0.22 * rad + 0.12 * u) + vec3(0.0, uTall * r.w * 0.95 + u * u * (1.6 + 1.2 * r.z), 0.0);
        size = 0.016 + 0.028 * r.z * r.z; heat = 0.9 + 0.3 * sin(uT * 21.0 + seed.y * 50.0);
      } else {                                            // feathers, rocking as they come down
        float rock = sin(age * 3.4 + seed.y * 20.0);
        p = uAt + out_ * (0.12 + 0.5 * rad) + vec3(rock * 0.13, 0.0, cos(age * 2.6 + seed.z * 20.0) * 0.1);
        p.y = max(0.05, uAt.y + 0.7 + 1.0 * r.w + 0.35 * (1.0 - exp(-3.0 * age)) - 0.62 * age);
        size = 0.12 + 0.06 * r.z; heat = 0.95;
      }

      vUv = position.xy * 2.0; vSeed = r.zw; vAge = u; vHeat = heat; vKind = kind; vPull = pull;
      vec4 eye = modelViewMatrix * vec4(p, 1.0);
      float spin = (r.x - 0.5) * 2.0 + (r.w - 0.5) * age * 3.0;
      vec2 q = position.xy * size;
      if (kind > 4.5) { q *= vec2(0.62, 1.7); spin = 1.2 * sin(age * 3.4 + seed.y * 20.0 + 0.8) + (r.z - 0.5) * 1.5; }
      vec2 f = normalize((viewMatrix * vec4(flow, 0.0)).xy + 0.0001);
      spin *= 1.0 - pull; float c = cos(spin), s = sin(spin);
      q *= mix(vec2(1.0), kind < 0.5 ? vec2(0.35, 3.0) : vec2(0.8, 2.6), pull);
      q = mix(q, vec2(q.x * f.y + q.y * f.x, -q.x * f.x + q.y * f.y), pull);
      q = mat2(c, s, -s, c) * q;
      vHigh = p.y + viewMatrix[1][0] * q.x + viewMatrix[1][1] * q.y;
      eye.xy += q;
      gl_Position = alive ? projectionMatrix * eye : vec4(2.0, 2.0, 2.0, 1.0);
    }`;

  const SWARM_FRAG = `
    uniform sampler2D uNoise;
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vHeat, vKind, vHigh, vPull;
    ${COLOURS}
    void main() {
      float d = 1.0 - dot(vUv, vUv), lit, veil;
      if (vKind > 4.5) {                                  // a feather: curved, tapering, its barbs parted here and there
        float t = vUv.y * 0.5 + 0.5, bow = (vSeed.x > 0.5 ? 1.0 : -1.0) * 0.34, x = vUv.x - bow * (4.0 * (t - 0.5) * (t - 0.5) - 0.4);
        float along = clamp((t - 0.14) / 0.86, 0.0, 1.0), wide = 0.56 * pow(max(sin(3.1416 * pow(along, 0.7)), 0.0), 0.6) * (x * bow > 0.0 ? 0.75 : 1.0);
        float barb = texture2D(uNoise, vec2(t * 1.6 - abs(x) * 0.9 + vSeed.x, vSeed.y + (x > 0.0 ? 0.3 : 0.0))).r;
        wide *= 0.72 + 0.4 * smoothstep(0.3, 0.5, barb);
        float vane = 1.0 - smoothstep(wide - 0.1, wide, abs(x)), quill = (1.0 - smoothstep(0.02, 0.07, abs(x))) * step(0.02, t) * step(t, 0.92);
        float shape = max(vane, quill), fade = min(1.0, vAge * 9.0) * (1.0 - smoothstep(0.65, 1.0, vAge));
        if (shape <= 0.01) discard;
        vec3 c = mix(vec3(0.62, 0.5, 0.33), vec3(1.0, 0.95, 0.84), smoothstep(0.0, 0.5, along)) * (0.8 + 0.28 * sin((abs(x) * 1.5 - t * 2.2) * 26.0) * vane) * (x > 0.0 ? 1.0 : 0.86);
        gl_FragColor = vec4(mix(c, vec3(1.05, 0.9, 0.62), quill * 0.7), 1.0);
        lit = shape * fade; veil = lit;
      }
      else if (d <= 0.0) discard;
      else if (vKind > 2.5) { gl_FragColor = vec4(glow(vHeat), 1.0); lit = d * d * (1.0 - vAge * vAge * vAge) * 1.3; veil = d * d * 0.5; }
      else if (vKind < 0.5) {
        float w = d * d * smoothstep(-1.0, 0.7, vUv.y) * min(1.0, vAge * 5.0);
        gl_FragColor = vec4(glow(vHeat * (0.6 + 0.4 * w)), 1.0); lit = w * 0.8; veil = w * 0.5;
      } else {
        vec2 grain = mix(vec2(0.3), vec2(0.5, 0.42), vPull);
        float n = texture2D(uNoise, vUv * grain + vSeed + vec2(0.0, -vAge * 0.35)).r;
        float k = smoothstep(0.42 + 0.1 * vPull, 0.92 + 0.22 * vPull, d * 0.62 + n * 0.9 - vAge * vAge * 0.55 * (1.0 - vPull));
        float fade = min(1.0, vAge * 12.0 + 0.3) * (1.0 - vAge * vAge) * smoothstep(0.03, 0.18, vHigh);
        gl_FragColor = vec4(glow(vHeat * (0.5 + 0.5 * k)), 1.0); lit = k * fade * mix(0.62, 0.45, vPull); veil = k * fade * 0.62;
      }
      ${FINISH}
    }`;

  // a tall strip standing on the board, always turned to face the camera
  const TALL_VERT = `
    uniform vec3 uAt; uniform float uWide, uHigh; varying vec2 vAt;
    void main() {
      vec3 to = cameraPosition - uAt, across = normalize(vec3(to.z, 0.0, -to.x));
      vec3 p = uAt + vec3(0.0, uHigh * (position.y + 0.5), 0.0) + across * position.x * 2.0 * uWide;
      vAt = vec2(position.x * 2.0, uHigh * (position.y + 0.5));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`;

  // the pillar: a torrent falling out of the sky
  const PILLAR_FRAG = `
    uniform sampler2D uNoise; uniform float uT, uFor, uHigh; varying vec2 vAt;
    ${COLOURS}
    void main() {
      float y = vAt.y, t = uT, front = uHigh * (1.0 - t / 0.11), thin = 1.0 - smoothstep(uFor - 0.32, uFor, t);
      if (y < front || t >= uFor) discard;
      float surge = 1.0 + 0.55 * exp(-t * 7.0), wide = mix(0.05, 1.0, thin * thin) * surge * (1.0 + 0.7 * exp(-y * 4.5));
      float slow = texture2D(uNoise, vec2(0.23, y * 0.13 + t * 1.3)).r - 0.5, quick = texture2D(uNoise, vec2(0.71, y * 0.4 + t * 3.1)).r - 0.5;
      float x = (vAt.x * 1.9 - (slow * 0.3 + quick * 0.16) * thin) / wide;
      float n = texture2D(uNoise, vec2(x * 0.3 + 0.5, y * 0.24 + t * 2.7)).r, m = texture2D(uNoise, vec2(x * 0.55 + slow, y * 0.6 + t * 4.6)).r;
      float body = smoothstep(0.34, 0.9, (1.0 - abs(x)) * 0.78 + n * 0.55 + m * 0.24 - 0.12);
      float core = exp(-pow(x * (2.5 + 1.6 * m), 2.0)) * (0.7 + 0.6 * m), rope = 0.0;
      for (int i = 0; i < 2; i++) {
        float w = y * 3.1 + t * 17.0 + float(i) * 3.1416;
        rope += exp(-pow((x - sin(w) * 0.62 * (0.8 + 0.5 * n)) * (5.0 + 3.0 * m), 2.0)) * (0.55 + 0.45 * cos(w)) * (0.5 + n);
      }
      float power = smoothstep(0.0, 0.04, t) * (0.35 + 0.65 * thin), top = 1.0 - smoothstep(uHigh * 0.72, uHigh, y);
      float edge = (1.0 - smoothstep(0.85, 1.0, abs(vAt.x))) * top;
      gl_FragColor = vec4(glow(0.42 + 0.36 * n) * body * 0.75 + glow(0.7 + 0.25 * m) * rope * 0.55 + glow(1.0 + 0.3 * m) * core * 0.95, 1.0);
      float lit = edge * power, veil = min(0.95, body * 0.72 + core * 0.45 + rope * 0.2) * edge * power;
      ${FINISH}
    }`;

  // before it: light breaking through, in slanting shafts
  const SHAFT_FRAG = `
    uniform sampler2D uNoise; uniform float uT, uLead, uHigh; varying vec2 vAt;
    ${COLOURS}
    void main() {
      float y = vAt.y, open = clamp(1.0 + uT / uLead, 0.0, 1.0), gone = 1.0 - smoothstep(0.0, 0.35, uT), k = 0.0;
      for (int i = 0; i < 6; i++) {
        float f = float(i), at = (f - 2.5) * 0.15 * (1.0 - 0.55 * open) + 0.03 * sin(uT * 1.3 + f * 2.0), lean = (f - 2.5) * 0.035;
        float x = vAt.x - at - lean * (y - 1.0) * 0.6, w = 0.035 + 0.03 * fract(f * 0.618 + 0.3) + y * 0.006;
        float dust = 0.6 + 0.8 * texture2D(uNoise, vec2(x * 0.7 + f * 0.31, y * 0.08 + uT * 0.12)).r;
        k += exp(-pow(x / w, 2.0)) * smoothstep(0.08 * f, 0.08 * f + 0.5, open) * dust;
      }
      k *= gone * smoothstep(0.0, 0.7, y) * (1.0 - smoothstep(uHigh * 0.6, uHigh, y));
      gl_FragColor = vec4(glow(0.72) * k * 0.34, 1.0);
      float lit = 1.0, veil = min(0.3, k * 0.13);
      #ifdef TONE_MAPPING
        lit = 0.42;                    // plain graphics add light more strongly
      #endif
      ${Magic3D.finish("0.9, 0.95, 1.05")}
    }`;

  // what is left on the board: a seal of golden light
  const SEAL_VERT = `
    varying vec2 vUv;
    void main() { vUv = position.xy * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const SEAL_FRAG = `
    uniform sampler2D uNoise; uniform float uT, uHeat, uShow; varying vec2 vUv;
    ${COLOURS}
    float band(float x, float at, float w) { return exp(-pow((x - at) / w, 2.0)); }
    void main() {
      float r = length(vUv); if (r >= 1.0) discard;
      float a = atan(vUv.y, vUv.x), n = texture2D(uNoise, vUv * 0.6 + 0.3).r, m = texture2D(uNoise, vUv * 1.7).r;
      float k = band(r, 0.86, 0.016) + 0.7 * band(r, 0.79, 0.009) + 0.8 * band(r, 0.52, 0.011);
      float ray = abs(fract(a / 6.2832 * 12.0) - 0.5) * 2.0, len = step(0.5, fract(a / 6.2832 * 6.0 + 0.25));      // twelve rays, long and short
      k += (1.0 - smoothstep(0.0, 0.16, (1.0 - ray) * r * 1.2)) * smoothstep(0.52, 0.56, r) * (1.0 - smoothstep(mix(0.64, 0.74, len), mix(0.68, 0.79, len), r));
      k *= smoothstep(0.2, 0.55, n + 0.2 + 0.5 * uHeat) * (0.75 + 0.5 * m);
      float burn = (1.0 - smoothstep(0.35, 0.95, r + (n - 0.5) * 0.5));
      gl_FragColor = vec4(glow(0.55 + 0.45 * uHeat) * k * (0.25 + uHeat) + glow(0.5 + 0.3 * n) * burn * uHeat * uHeat * 0.4, 1.0);
      float lit = uShow, veil = (min(1.0, k) * 0.55 + burn * 0.34) * uShow;
      ${FINISH}
    }`;

  function build(scene) {
    const v3 = () => ({ value: new THREE.Vector3() }), num = value => ({ value }), lift = num(1), { uNoise } = Magic3D.shared();
    uni = {
      uT: num(-9), uLead: num(1), uFor: num(0), uDie: num(NEVER), uGone: num(NEVER), uTall: num(1),
      uTip: v3(), uAt: v3(), uBody: v3(), uWide: num(0.62), uHigh: num(8), uNoise, uLift: lift,
    };
    const strip = new THREE.PlaneGeometry(1, 1);
    seal = Magic3D.layer(scene, new THREE.PlaneGeometry(1.56, 1.56), SEAL_VERT, SEAL_FRAG, { uT: num(0), uHeat: num(0), uShow: num(0), uNoise, uLift: lift }, 5);
    seal.rotation.x = -Math.PI / 2;
    shafts = Magic3D.layer(scene, strip, TALL_VERT, SHAFT_FRAG, Object.assign({}, uni, { uWide: num(1.5) }), 6);
    pillar = Magic3D.layer(scene, strip, TALL_VERT, PILLAR_FRAG, uni, 6);
    swarm = Magic3D.layer(scene, Magic3D.swarm(COUNT), SWARM_VERT, SWARM_FRAG, uni, 7);
    ready();
  }

  const all = () => [seal, shafts, pillar, swarm];

  function ready() {
    if (run && uni.uT.value > uni.uGone.value) stop();       // only feathers and the seal were left
    if (!swarm || run) return;
    uni.uT.value = -9;
    Magic3D.warm(all(), () => run);
  }

  // tip(v): fills in where the sword's point is; at: the square struck; body: the victim's figure; tall, lift: its height, and how far off the ground it hovers
  function gather(lead, { tip, at, body, tall, lift = 0 }) {
    if (!swarm) build(Board3D.scene);
    stop();
    const mine = run = { zero: performance.now() + lead * 1000, loosed: false };
    uni.uLead.value = lead; uni.uTall.value = tall;
    uni.uFor.value = 0; uni.uDie.value = uni.uGone.value = NEVER;
    uni.uAt.value.set(at.x, 0.02, at.z);
    seal.position.set(at.x, 0.013, at.z);
    seal.visible = false;
    swarm.visible = true;
    Board3D.addEffect(() => {
      if (run !== mine) return false;
      const t = mine.loosed ? (performance.now() - mine.zero) / 1000 : Math.min((performance.now() - mine.zero) / 1000, -0.001);
      uni.uT.value = t;
      uni.uLift.value = Math.pow(Gfx3D.dim, -0.6);
      uni.uBody.value.copy(body.position);
      uni.uBody.value.y += lift;
      tip(uni.uTip.value);
      shafts.visible = t < 0.35;
      pillar.visible = mine.loosed && t < uni.uFor.value;
      const k = seal.material.uniforms;
      seal.visible = mine.loosed && t > 0.1;
      if (seal.visible) {
        k.uT.value = t;
        k.uShow.value = Math.min(1, (t - 0.1) / 0.2) * Math.max(0, Math.min(1, (6 - t) / 1.6));
        k.uHeat.value = Math.min(1, (t - 0.1) / 0.2) * Math.max(0.25, Math.min(1, (5 - t) / 2.8));
        if (t > 6) { stop(); return false; }
      }
      return true;
    });
  }

  function loose({ pour }) {
    if (!run) return;
    run.loosed = true;
    run.zero = performance.now();
    uni.uFor.value = pour;
  }

  function unmake(secs) {
    if (!run) return;
    uni.uDie.value = (performance.now() - run.zero) / 1000;
    uni.uGone.value = uni.uDie.value + secs;
  }

  function stop() { run = null; if (swarm) for (const m of all()) m.visible = false; }

  return { build, ready, gather, loose, unmake, stop };
})();
