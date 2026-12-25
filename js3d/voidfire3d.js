"use strict";

/*
 * voidfire3d.js — Nyx's magic. Night gathers into a small eclipse before her, pours
 * out as a lance of violet fire, and what it unmakes is drawn into a dark swirl that
 * snaps shut, leaving the board scorched. Like the wyvern's fire (dragonfire3d.js),
 * everything is moved, coloured and torn by the graphics chip, in a handful of draws.
 *
 *   VoidFire3D.gather(lead, opts)   the dark streams in for `lead` seconds
 *   VoidFire3D.loose(opts)          the lance
 *   VoidFire3D.unmake(sink, secs)   embers off the victim, drawn into a swirl that shuts after `secs`
 *   VoidFire3D.stop()               gone at once
 */
const VoidFire3D = (() => {

  const GATHER = 0, FLAME = 1, CLING = 2, SPARK = 3, CRUMB = 4, BURST = 5;
  const COUNT = [[GATHER, 110], [FLAME, 190], [CLING, 44], [SPARK, 36], [CRUMB, 190], [BURST, 56]];
  const NEVER = 99;
  let flames = null, lance = null, orb = null, swirl = null, mark = null, uni = null, run = null;

  // violet, from the dark edge of a flame to its heart; and how the two graphics settings show it
  const COLOURS = `
    uniform float uLift;
    vec3 glow(float h) {
      vec3 c = mix(vec3(0.006, 0.002, 0.016), vec3(0.09, 0.012, 0.3), smoothstep(0.08, 0.34, h));
      c = mix(c, vec3(0.42, 0.075, 1.25), smoothstep(0.3, 0.62, h));
      c = mix(c, vec3(0.95, 0.34, 2.3), smoothstep(0.6, 0.92, h));
      return mix(c, vec3(1.9, 1.25, 3.0), smoothstep(0.92, 1.22, h));
    }`;
  const FINISH = `
      gl_FragColor.rgb *= uLift;
      #include <tonemapping_fragment>
      #include <encodings_fragment>
      #ifdef TONE_MAPPING
        lit *= 1.15; veil = min(1.0, veil * 1.3);           // plain graphics: colours are final here, so keep them deep
        gl_FragColor.rgb = pow(gl_FragColor.rgb, vec3(1.3, 2.1, 1.0));
      #endif
      gl_FragColor = vec4(gl_FragColor.rgb * lit, veil);`;

  const FLAME_VERT = `
    attribute vec4 seed; attribute float kind;
    uniform float uT, uLead, uFor, uBurn, uDie, uShut, uTall; uniform vec3 uFrom, uHit, uBody, uSink;
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vHeat, vKind, vHigh, vPull;
    vec4 rnd(vec4 p) { return fract(sin(vec4(dot(p.xy, vec2(127.1, 311.7)), dot(p.yz, vec2(269.5, 183.3)), dot(p.zw, vec2(419.2, 371.9)), dot(p.wx, vec2(71.7, 157.3)))) * 43758.5453); }
    void main() {
      float life = kind < 0.5 ? 0.6 : kind < 1.5 ? 0.6 : kind < 2.5 ? 0.5 : kind < 3.5 ? 0.9 : kind < 4.5 ? 0.62 : 0.9;
      float turn = uT / life + seed.x, age = fract(turn) * life, born = uT - age;
      vec4 r = rnd(seed + floor(turn) * 0.37);
      float from = 0.0, until = uFor;
      if (kind < 0.5) { from = -uLead; until = -0.12; }
      else if (kind > 1.5 && kind < 2.5) { from = 0.1; until = uBurn; }
      else if (kind > 2.5 && kind < 3.5) { from = 0.08; }
      else if (kind > 3.5 && kind < 4.5) { from = uDie; until = uShut - life; }
      bool alive = born >= from && born <= until;
      if (kind > 4.5) { r = rnd(seed); age = uT - uShut; life *= 0.55 + 0.45 * r.z; alive = age >= 0.0 && age <= life; }
      float u = age / life;

      vec3 way = uHit - uFrom; float far = length(way); vec3 dir = way / max(far, 0.001);
      vec3 side = normalize(cross(dir, vec3(0.0, 1.0, 0.0))), rise = cross(side, dir);
      float a = r.x * 6.2832, rad = sqrt(r.y);
      vec3 ball = vec3(cos(a) * sqrt(1.0 - (r.w * 2.0 - 1.0) * (r.w * 2.0 - 1.0)), r.w * 2.0 - 1.0, sin(a) * sqrt(1.0 - (r.w * 2.0 - 1.0) * (r.w * 2.0 - 1.0)));
      vec3 p = uFrom, flow = dir; float size, heat, pull = 0.0;

      if (kind < 0.5) {                                   // streaming in, winding round her as it comes
        float k = pow(1.0 - u, 1.5), w = a + u * u * 5.0;
        vec3 o = vec3(cos(w), ball.y * 0.8, sin(w));
        p += o * (0.12 + (0.75 + 0.5 * r.z) * k);
        flow = normalize(-o + vec3(-sin(w), 0.0, cos(w)) * 0.9); pull = 1.0;
        size = 0.05 + 0.06 * r.z; heat = 0.5 + 0.6 * u;
      } else if (kind < 1.5) {                            // the lance: fire winding round the beam, then bursting out behind
        float reach = 0.13 + 0.06 * r.z, fly = min(age / reach, 1.0), past = max(age - reach, 0.0), slow = (1.0 - exp(-4.2 * past)) / 4.2;
        float w = a + fly * far * 4.2 - uT * 9.0;
        vec3 off = side * cos(w) + rise * sin(w);
        p = uFrom + dir * (far * fly) + off * (0.05 + 0.13 * rad) * smoothstep(0.0, 0.3, fly + 0.12) * (1.0 + 0.5 * fly);
        p += (dir * (2.4 + 3.2 * r.w) + off * (0.5 + 2.4 * rad)) * slow;
        p.y += past * past * 1.3;
        size = mix(0.13, 0.3, fly) * (0.75 + 0.5 * r.w) + past * 0.62;
        p.y = max(p.y, 0.05 + size * 0.3);
        heat = 1.0 - 0.3 * rad - past * 1.25 + (r.w - 0.5) * 0.4;
        pull = 1.0 - smoothstep(0.16, 0.36, age);
      } else if (kind < 2.5) {                            // clinging to the victim
        float hug = 0.13 + 0.13 * r.w;
        p = uBody + vec3(cos(a) * hug, uTall * r.y * 0.9 + age * (0.7 + 0.5 * r.z), sin(a) * hug);
        size = (0.17 + 0.17 * r.w) * (1.0 - 0.3 * u); heat = 0.86 - u * 0.6 + (r.w - 0.5) * 0.3;
      } else if (kind < 3.5) {                            // sparks off the blow
        vec3 v = normalize(ball + dir * 0.9 + vec3(0.0, 0.5, 0.0)) * (1.2 + 2.0 * r.z);
        p = uHit + v * (1.0 - exp(-2.4 * age)) * 0.5 - vec3(0.0, 0.5 * age * age, 0.0);
        size = 0.02 + 0.022 * r.y; heat = 1.15 - 0.7 * u;
      } else if (kind < 4.5) {                            // the figure coming apart, and drawn into the swirl
        vec3 at = uBody + vec3(cos(a) * 0.2 * rad, uTall * r.w, sin(a) * 0.2 * rad) + vec3(cos(a), 0.6, sin(a)) * 0.22 * u * (1.0 - u) * 2.0;
        vec3 d = at - uSink; float k = u * u * u, w = k * 5.0, c = cos(w), s = sin(w);
        d = vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c) * (1.0 - k);
        p = uSink + d;
        size = 0.016 + 0.026 * r.z * r.z; heat = 0.85 + 0.4 * sin(uT * 23.0 + seed.y * 50.0) * (1.0 - u) + 0.35 * k;
      } else {                                            // the swirl snapping shut
        p = uSink + ball * vec3(1.0, 0.75, 1.0) * (1.0 - exp(-5.0 * age)) * (0.35 + 0.75 * r.z) - vec3(0.0, 0.7 * age * age, 0.0);
        size = 0.022 + 0.025 * r.y; heat = 1.2 - 0.9 * u;
      }

      vUv = position.xy * 2.0; vSeed = r.zw; vAge = u; vHeat = heat; vKind = kind; vPull = pull;
      vec4 eye = modelViewMatrix * vec4(p, 1.0);
      float spin = (r.x - 0.5) * 2.0 + (r.w - 0.5) * age * 3.0;
      vec2 q = position.xy * size * (kind > 1.5 && kind < 2.5 ? vec2(0.8, 1.5) : vec2(1.0)), f = normalize((viewMatrix * vec4(flow, 0.0)).xy + 0.0001);
      if (kind > 1.5 && kind < 2.5) spin *= 0.3;
      spin *= 1.0 - pull; float c = cos(spin), s = sin(spin);
      q *= mix(vec2(1.0), kind < 0.5 ? vec2(0.3, 3.2) : vec2(0.8, 2.3), pull);         // drawn out along its flight
      q = mix(q, vec2(q.x * f.y + q.y * f.x, -q.x * f.x + q.y * f.y), pull);
      q = mat2(c, s, -s, c) * q;
      vHigh = p.y + viewMatrix[1][0] * q.x + viewMatrix[1][1] * q.y;
      eye.xy += q;
      gl_Position = alive ? projectionMatrix * eye : vec4(2.0, 2.0, 2.0, 1.0);
    }`;

  const FLAME_FRAG = `
    uniform sampler2D uNoise;
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vHeat, vKind, vHigh, vPull;
    ${COLOURS}
    void main() {
      float d = 1.0 - dot(vUv, vUv);
      if (d <= 0.0) discard;
      float lit, veil;
      if (vKind > 2.5) { gl_FragColor = vec4(glow(vHeat), 1.0); lit = d * d * (1.0 - vAge * vAge * vAge) * 1.3; veil = d * d * 0.4; }
      else if (vKind < 0.5) {                             // a wisp: bright at the front, trailing away
        float w = d * d * smoothstep(-1.0, 0.7, vUv.y) * min(1.0, vAge * 5.0);
        gl_FragColor = vec4(glow(vHeat * (0.6 + 0.4 * w)), 1.0); lit = w * 0.8; veil = w * 0.45;
      }
      else {
        // while it flies the flame is torn lengthwise, into ragged strands; then it billows
        vec2 grain = mix(vec2(0.3), vec2(0.5, 0.42), vPull);
        float n = texture2D(uNoise, vUv * grain + vSeed + vec2(0.0, -vAge * 0.35)).r;
        float k = smoothstep(0.42 + 0.1 * vPull, 0.92 + 0.22 * vPull, d * 0.62 + n * 0.9 - vAge * vAge * 0.55);
        float fade = min(1.0, vAge * 12.0 + 0.3) * (1.0 - vAge * vAge) * smoothstep(0.03, 0.18, vHigh);
        gl_FragColor = vec4(glow(vHeat * (0.5 + 0.5 * k)), 1.0); lit = k * fade * mix(0.62, 0.5, vPull); veil = k * fade * 0.6;
      }
      ${FINISH}
    }`;

  // the beam itself: one strip from her to her prey, always turned to face the camera
  const LANCE_VERT = `
    uniform vec3 uFrom, uHit; uniform float uWide;
    varying vec2 vAt; varying float vFar;
    void main() {
      vec3 way = uHit - uFrom; float far = length(way) + 0.12; vec3 dir = normalize(way);
      vec4 a = modelViewMatrix * vec4(uFrom + dir * far * (position.x + 0.5), 1.0);
      vec3 d = normalize((modelViewMatrix * vec4(dir, 0.0)).xyz), across = normalize(cross(d, normalize(a.xyz)));
      a.xyz += across * position.y * 2.0 * uWide;
      vAt = vec2(far * (position.x + 0.5), position.y * 2.0); vFar = far;
      gl_Position = projectionMatrix * a;
    }`;
  const LANCE_FRAG = `
    uniform sampler2D uNoise; uniform float uT, uFor;
    varying vec2 vAt; varying float vFar;
    ${COLOURS}
    float hash(float x) { return fract(sin(x * 91.7) * 43758.5453); }
    void main() {
      float x = vAt.x, y = vAt.y, t = uT;
      float head = clamp(t / 0.13, 0.0, 1.0) * (vFar + 0.2), power = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(uFor - 0.22, uFor, t));
      if (power <= 0.0 || x > head) discard;
      float out_ = smoothstep(0.0, 0.35, x), swell = 0.55 + 0.45 * power;
      float slow = texture2D(uNoise, vec2(x * 0.22 - t * 1.9, 0.31)).r - 0.5, quick = texture2D(uNoise, vec2(x * 0.6 - t * 4.1, 0.77)).r - 0.5;
      float c = (y - (slow * 0.5 + quick * 0.22) * out_) / swell;                // the whole beam writhes
      float n = texture2D(uNoise, vec2(x * 0.42 - t * 3.4, y * 0.33 + 0.5)).r, m = texture2D(uNoise, vec2(x * 0.95 - t * 5.2, y * 0.6 + slow)).r;
      float body = smoothstep(0.36, 0.9, (1.0 - abs(c) * 1.45) * 0.72 + n * 0.55 + m * 0.2 - 0.1);
      float core = exp(-pow(c * (5.6 + 3.0 * m), 2.0)) * (0.75 + 0.5 * m);
      float twist = 0.0;
      for (int i = 0; i < 2; i++) {                       // two ropes of fire wound round it
        float w = x * 7.0 - t * 25.0 + float(i) * 3.1416, wide = 0.36 * out_ * (0.8 + 0.6 * n);
        twist += exp(-pow((c - sin(w) * wide) * (7.0 + 5.0 * m), 2.0)) * (0.55 + 0.45 * cos(w)) * (0.5 + n);
      }
      float arc = 0.0;
      for (int i = 0; i < 3; i++) {                       // crackles of energy
        float k = floor(t * 17.0 + float(i) * 0.37), on = step(0.42, hash(k + float(i) * 7.3));
        float l = (texture2D(uNoise, vec2(x * 0.5 + hash(k) * 5.0, hash(k + 3.1 + float(i)))).r - 0.5) * 2.4 * out_ + (texture2D(uNoise, vec2(x * 1.9 + hash(k + 9.0), 0.1)).r - 0.5) * 0.35;
        arc += on * exp(-pow((y - l) * 46.0, 2.0)) * smoothstep(0.0, 0.2, x);
      }
      float edge = (1.0 - smoothstep(0.8, 1.0, abs(y))) * (1.0 - smoothstep(head - 0.18, head, x) * (1.0 - step(vFar + 0.19, head)) );
      edge *= 1.0 - smoothstep(vFar - 0.16, vFar, x);
      vec3 light = glow(0.3 + 0.3 * n) * body * 0.7 + glow(0.62 + 0.2 * m) * twist * 0.6 + glow(0.95 + 0.3 * m) * core * 0.95 + vec3(1.1, 0.75, 2.2) * arc * 0.7;
      gl_FragColor = vec4(light, 1.0);
      float lit = edge * power, veil = min(0.92, body * 0.72 + core * 0.35 + twist * 0.2) * edge * power;
      ${FINISH}
    }`;

  // the eclipse before her (it only burns) and the swirl that swallows her prey (it turns)
  const DISC_VERT = `
    uniform vec3 uAt; uniform float uSize; varying vec2 vUv;
    void main() {
      vUv = position.xy * 2.0;
      vec4 eye = modelViewMatrix * vec4(uAt, 1.0); eye.xy += position.xy * 2.0 * uSize; eye.z += 0.12;
      gl_Position = projectionMatrix * eye;
    }`;
  const DISC_FRAG = `
    uniform sampler2D uNoise; uniform float uT, uTurn, uHot; varying vec2 vUv;
    ${COLOURS}
    void main() {
      float r = length(vUv); if (r >= 1.0) discard;
      float a = atan(vUv.y, vUv.x), way = a + uTurn * (log(r + 0.05) * 1.7 + uT * 7.0);
      float n = texture2D(uNoise, vec2(way / 6.2832 * 2.0 + uT * 0.35, r * 0.7 - uT * mix(0.9, -0.8, uTurn))).r;
      float arms = 0.5 + 0.5 * sin(way * 3.0), hole = mix(0.27, 0.22, uTurn) + (n - 0.5) * 0.05;
      float dark = 1.0 - smoothstep(hole - 0.04, hole + 0.03, r);
      float rim = exp(-pow((r - hole - 0.035) / (0.02 + 0.045 * n), 2.0)) * smoothstep(0.25, 0.75, n + 0.12);
      float haze = (1.0 - smoothstep(hole, 1.0, r)) * smoothstep(0.34, 0.8, n * 0.95 + (1.0 - r) * 0.42) * mix(1.0, 0.12 + 1.5 * arms * arms, uTurn);
      gl_FragColor = vec4(glow(0.78 + 0.3 * uHot) * rim * (0.7 + 0.6 * uHot) + glow(0.35 + 0.42 * (1.0 - r)) * haze, 1.0);
      gl_FragColor.rgb *= 1.0 - dark;
      float lit = 1.0, veil = max(dark * 0.97, haze * 0.6 * (1.0 - r * 0.5));
      ${FINISH}
    }`;

  // what is left on the board: burnt wood, and violet light in the cracks
  const MARK_VERT = `
    varying vec2 vUv;
    void main() { vUv = position.xy * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const MARK_FRAG = `
    uniform sampler2D uNoise; uniform float uT, uHeat, uShow; uniform vec2 uSeed; varying vec2 vUv;
    ${COLOURS}
    void main() {
      float r = length(vUv), n = texture2D(uNoise, vUv * 0.42 + uSeed).r, m = texture2D(uNoise, vUv * 0.9 + uSeed.yx).r;
      float burnt = 1.0 - smoothstep(0.46, 0.8, r + (n - 0.5) * 0.9);
      if (burnt <= 0.0) discard;
      float crack = pow(1.0 - min(1.0, abs(n - 0.5) * 12.0), 2.0) + 0.55 * pow(1.0 - min(1.0, abs(m - 0.5) * 13.0), 2.0);
      float ember = crack * burnt * uHeat * (0.75 + 0.25 * sin(uT * 5.0 + n * 20.0));
      gl_FragColor = vec4(glow(0.42 + 0.46 * uHeat * (1.0 - r * 0.6)) * ember * 1.3 + glow(0.4) * burnt * uHeat * 0.28, 1.0);
      float lit = uShow, veil = burnt * 0.78 * uShow;
      ${FINISH}
    }`;

  function build(scene) {
    const v3 = (...a) => ({ value: new THREE.Vector3(...a) }), num = value => ({ value });
    const noise = num(DragonFire3D.clouds(128)), lift = num(1);
    uni = {
      uT: num(-9), uLead: num(0), uFor: num(0), uBurn: num(0), uDie: num(NEVER), uShut: num(NEVER), uTall: num(1),
      uFrom: v3(), uHit: v3(0, 0, 1), uBody: v3(), uSink: v3(), uWide: num(0.42), uNoise: noise, uLift: lift,
    };
    const add = (geo, vert, frag, uniforms, order) => {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        // light adds up and darkness covers, by how opaque each part says it is
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }));
      m.layers.set(1);                   // light and haze, not something solid
      m.frustumCulled = false;
      m.renderOrder = order;
      m.visible = false;
      scene.add(m);
      return m;
    };
    const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(), seeds = [], kinds = [];
    g.index = quad.index;
    g.setAttribute("position", quad.attributes.position);
    for (const [kind, n] of COUNT) for (let i = 0; i < n; i++) { seeds.push((i + Math.random()) / n, Math.random(), Math.random(), Math.random()); kinds.push(kind); }
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(new Float32Array(seeds), 4));
    g.setAttribute("kind", new THREE.InstancedBufferAttribute(new Float32Array(kinds), 1));
    g.instanceCount = kinds.length;
    const disc = turn => ({ uT: num(0), uAt: v3(), uSize: num(0.001), uTurn: num(turn), uHot: num(0), uNoise: noise, uLift: lift });
    mark = add(new THREE.PlaneGeometry(1.7, 1.7), MARK_VERT, MARK_FRAG, { uT: num(0), uHeat: num(0), uShow: num(0), uSeed: { value: new THREE.Vector2() }, uNoise: noise, uLift: lift }, 5);
    mark.rotation.x = -Math.PI / 2;
    lance = add(new THREE.PlaneGeometry(1, 1, 24, 1), LANCE_VERT, LANCE_FRAG, uni, 6);
    flames = add(g, FLAME_VERT, FLAME_FRAG, uni, 7);
    orb = add(quad, DISC_VERT, DISC_FRAG, disc(0), 8);
    swirl = add(quad, DISC_VERT, DISC_FRAG, disc(1), 8);
    ready();
  }

  const all = () => [mark, lance, flames, orb, swirl];

  // Shown for a moment with nothing alight, so the graphics chip has it prepared
  // (again whenever the graphics setting changes).
  function ready() {
    if (run && uni.uT.value > uni.uShut.value + 0.9) stop();       // only the scorch was left
    if (!flames || run) return;
    let frames = 0;
    uni.uT.value = -9;
    for (const m of all()) m.visible = true;
    Board3D.addEffect(() => {
      if (run) return false;
      if (++frames < 4) return true;
      for (const m of all()) m.visible = false;
      return false;
    });
  }

  // from(v): fills in where the eclipse hangs; hit: the point aimed at; body: the victim's figure; tall: its height; lift: how far off the ground it hovers
  function gather(lead, { from, hit, body, tall, lift = 0 }) {
    if (!flames) build(Board3D.scene);
    stop();
    const mine = run = { from, zero: performance.now() + lead * 1000, lead, loosed: false, size: 0 };
    Object.assign(uni.uLead, { value: lead });
    uni.uFor.value = uni.uBurn.value = 0; uni.uDie.value = uni.uShut.value = NEVER; uni.uTall.value = tall;
    uni.uHit.value.copy(hit);
    mark.visible = false;
    flames.visible = orb.visible = true;
    Board3D.addEffect(dt => {
      if (run !== mine) return false;
      const now = performance.now(), t = (now - mine.zero) / 1000, pour = mine.loosed && t < uni.uFor.value;
      uni.uT.value = mine.loosed ? t : Math.min(t, -0.001);
      uni.uLift.value = Math.pow(Gfx3D.dim, -0.6);
      uni.uBody.value.copy(body.position);
      uni.uBody.value.y += lift;
      from(uni.uFrom.value);
      // the eclipse: grows as she draws on it, blazes while it pours, then is spent
      const want = !mine.loosed ? 0.34 * Math.pow(Math.min(1, 1 + t / lead), 1.4) : pour ? 0.42 : 0;
      mine.size += (want - mine.size) * Math.min(1, dt * (pour ? 16 : 11));
      const o = orb.material.uniforms;
      o.uT.value = now * 0.001 % 100;
      o.uAt.value.copy(uni.uFrom.value);
      o.uSize.value = Math.max(0.001, mine.size * (1 + 0.05 * Math.sin(now * 0.041) + 0.03 * Math.sin(now * 0.027)));
      o.uHot.value += ((pour ? 1 : 0.25) - o.uHot.value) * Math.min(1, dt * 10);
      orb.visible = mine.size > 0.01;
      lance.visible = pour;
      // the swirl: opens, feeds, and snaps shut
      const shut = uni.uShut.value, open = t - uni.uDie.value, w = swirl.material.uniforms;
      swirl.visible = open > 0 && t < shut;
      if (swirl.visible) {
        const left = shut - t;
        w.uT.value = open;
        w.uAt.value.copy(uni.uSink.value);
        w.uHot.value = Math.min(1, open / (shut - uni.uDie.value));
        w.uSize.value = 0.58 * Math.min(1, open / 0.4) * (1 + 0.25 * w.uHot.value) * Math.min(1, left / 0.13);
      }
      // the scorch: laid down by the blast, glowing, then cooling away
      const k = mark.material.uniforms, on = mine.loosed ? t - 0.2 : -1;
      mark.visible = on > 0;
      if (mark.visible) {
        k.uT.value = on;
        k.uShow.value = Math.min(1, on / 0.35) * Math.max(0, Math.min(1, (6.2 - on) / 1.8));
        k.uHeat.value = Math.min(1, on / 0.25) * Math.max(0, Math.min(1, (5.4 - on) / 3));
        if (on > 6.2) { stop(); return false; }
      }
      return true;
    });
  }

  // pour: how long the lance lasts; burn: how long the victim goes on burning (seconds)
  function loose({ pour, burn, ground }) {
    if (!run) return;
    run.loosed = true;
    run.zero = performance.now();
    uni.uFor.value = pour;
    uni.uBurn.value = burn;
    mark.position.set(ground.x, 0.013, ground.z);
    mark.material.uniforms.uSeed.value.set(Math.random(), Math.random());
  }

  function unmake(sink, secs) {
    if (!run) return;
    uni.uSink.value.copy(sink);
    uni.uDie.value = (performance.now() - run.zero) / 1000;
    uni.uShut.value = uni.uDie.value + secs;
  }

  function stop() { run = null; if (flames) for (const m of all()) m.visible = false; }

  return { build, ready, gather, loose, unmake, stop };
})();
