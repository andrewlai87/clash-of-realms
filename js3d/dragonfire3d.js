"use strict";

/*
 * dragonfire3d.js — the wyvern's fire. One torrent of a few hundred flames,
 * moved, coloured and torn into tongues by the graphics chip and drawn in a
 * single call, so it can be big without being heavy.
 *
 * Four kinds of particle share it: smoke, the jet (out of the jaws, then
 * splashing off the victim and rolling over the board), flames that cling to
 * whoever is burning, and embers.
 *
 *   DragonFire3D.draw(lead)      embers drift from the jaws for `lead` seconds
 *   DragonFire3D.loose(opts)     let it go
 *   DragonFire3D.stop()          gone at once
 */
const DragonFire3D = (() => {

  const SMOKE = 0, JET = 1, CLING = 2, EMBER = 3;
  const COUNT = [[SMOKE, 16], [JET, 150], [CLING, 44], [EMBER, 40]];      // drawn in this order
  let mesh = null, uni = null, run = null;

  // cloudy noise that repeats without a seam
  function clouds(size) {
    const layers = [4, 8, 16, 32].map(n => ({ n, v: Array.from({ length: n * n }, Math.random) }));
    const at = ({ n, v }, x, y) => {
      const i = Math.floor(x * n), j = Math.floor(y * n), s = t => t * t * (3 - 2 * t), fx = s(x * n - i), fy = s(y * n - j);
      const g = (a, b) => v[((b + n) % n) * n + (a + n) % n];
      return (g(i, j) * (1 - fx) + g(i + 1, j) * fx) * (1 - fy) + (g(i, j + 1) * (1 - fx) + g(i + 1, j + 1) * fx) * fy;
    };
    const d = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let sum = 0, amp = 0.5;
      for (const l of layers) { sum += at(l, x / size, y / size) * amp; amp *= 0.55; }
      d.fill(Math.min(255, sum / 1.01 * 255), (y * size + x) * 4, (y * size + x) * 4 + 4);
    }
    const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  const VERT = `
    attribute vec4 seed; attribute float kind;
    uniform float uT, uFor, uBurn; uniform vec3 uMouth, uHit, uBody; uniform float uTall;
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vHeat, vKind, vHigh;
    vec4 rnd(vec4 p) { return fract(sin(vec4(dot(p.xy, vec2(127.1, 311.7)), dot(p.yz, vec2(269.5, 183.3)), dot(p.zw, vec2(419.2, 371.9)), dot(p.wx, vec2(71.7, 157.3)))) * 43758.5453); }
    void main() {
      float life = kind < 0.5 ? 1.3 : kind < 1.5 ? 0.78 : kind < 2.5 ? 0.5 : 1.0;
      float turn = uT / life + seed.x, age = fract(turn) * life, born = uT - age, u = age / life;
      vec4 r = rnd(seed + floor(turn) * 0.37);
      float from = kind < 0.5 ? 0.25 : kind < 1.5 ? 0.0 : kind < 2.5 ? 0.16 : -0.75;
      float until = kind < 0.5 ? uFor + 0.3 : kind < 1.5 ? uFor : kind < 2.5 ? uBurn : uFor + 0.2;
      bool alive = born >= from && born <= until;

      vec3 way = uHit - uMouth; float far = length(way); vec3 dir = way / max(far, 0.001);
      vec3 side = normalize(cross(dir, vec3(0.0, 1.0, 0.0))), rise = cross(side, dir);
      float a = r.x * 6.2832, rad = sqrt(r.y);
      vec3 off = side * cos(a) + rise * sin(a), p = uMouth; float size, heat;

      if (kind < 0.5) {                                   // smoke, off the top of the fire
        p = uBody + vec3(cos(a) * 0.3 * rad, uTall * 0.7 + 0.2 + age * (0.75 + 0.4 * r.z), sin(a) * 0.3 * rad);
        size = 0.4 + age * 0.55; heat = 0.0;
      } else if (kind < 1.5) {                            // the jet
        float reach = 0.23 + 0.06 * r.z, fly = min(age / reach, 1.0), past = max(age - reach, 0.0), slow = (1.0 - exp(-4.5 * past)) / 4.5;
        p = uMouth + dir * (far * fly + 0.09 * (1.0 - fly)) + off * rad * mix(0.025, 0.42, pow(fly, 1.2));
        p += off * 0.05 * fly * sin(uT * 19.0 + seed.y * 40.0);
        vec3 out_ = normalize(vec3(off.x + dir.x * 0.7, 0.0, off.z + dir.z * 0.7) + 0.0001);
        p += out_ * slow * (1.4 + 3.0 * r.w);             // it splashes, and rolls outward
        p.y += past * past * 1.5 - (r.z > 0.4 ? 1.7 * slow * uTall : 0.0);
        size = mix(0.1, 0.4, fly) * (0.7 + 0.6 * r.w) + past * 0.6;
        p.y = max(p.y, 0.06 + size * 0.3);
        heat = 1.22 - 0.42 * fly - 0.22 * rad * fly - past * 1.25 + (r.w - 0.5) * 0.45 * fly;
      } else if (kind < 2.5) {                            // clinging to the victim
        float hug = 0.13 + 0.12 * r.w;
        p = uBody + vec3(cos(a) * hug, uTall * r.y * 0.85 + age * (0.8 + 0.5 * r.z), sin(a) * hug);
        size = (0.17 + 0.17 * r.w) * (1.0 - 0.3 * u); heat = 0.86 - u * 0.6 + (r.w - 0.5) * 0.3;
      } else {                                            // embers
        vec3 v = born < 0.0 ? dir * 0.35 + vec3(0.0, -0.15, 0.0) + off * 0.25 : normalize(off + vec3(0.0, 0.7, 0.0)) * (0.9 + 1.7 * r.w);
        p = (born < 0.0 ? uMouth : uHit) + v * (1.0 - exp(-2.0 * age)) * 0.6 + vec3(0.0, 0.25 * age, 0.0);
        p += 0.05 * vec3(sin(uT * 7.0 + seed.y * 30.0), 0.0, cos(uT * 6.0 + seed.z * 30.0)) * u;
        size = 0.022 + 0.02 * r.z; heat = 0.95 - 0.6 * u;
      }

      vUv = position.xy * 2.0; vSeed = r.zw; vAge = u; vHeat = heat; vKind = kind;
      vec4 eye = modelViewMatrix * vec4(p, 1.0);
      float spin = (r.x - 0.5) * (kind > 1.5 ? 0.6 : 2.5) + (r.w - 0.5) * age * 3.0, c = cos(spin), s = sin(spin);
      vec2 q = position.xy * size * (kind > 1.5 && kind < 2.5 ? vec2(0.8, 1.5) : vec2(1.0));      // tongues of flame stand tall
      if (kind > 0.5 && kind < 1.5) {                     // the jet is drawn out along its flight
        float pull = 1.0 - smoothstep(0.22, 0.4, age);
        vec2 flow = normalize((viewMatrix * vec4(dir, 0.0)).xy + 0.0001);
        spin *= 1.0 - pull; c = cos(spin); s = sin(spin);
        q *= mix(vec2(1.0), vec2(0.72, 1.9), pull);
        q = mix(q, vec2(q.x * flow.y + q.y * flow.x, -q.x * flow.x + q.y * flow.y), pull);
      }
      q = mat2(c, s, -s, c) * q;
      vHigh = p.y + viewMatrix[1][0] * q.x + viewMatrix[1][1] * q.y;
      eye.xy += q;
      gl_Position = alive ? projectionMatrix * eye : vec4(2.0, 2.0, 2.0, 1.0);
    }`;

  const FRAG = `
    uniform sampler2D uNoise; uniform float uT;
    varying vec2 vUv; varying vec2 vSeed; varying float vAge, vHeat, vKind, vHigh;
    vec3 glow(float h) {                                  // the colours of fire, from cool to white-hot
      vec3 c = mix(vec3(0.01, 0.006, 0.005), vec3(0.3, 0.02, 0.003), smoothstep(0.08, 0.32, h));
      c = mix(c, vec3(1.0, 0.17, 0.012), smoothstep(0.28, 0.58, h));
      c = mix(c, vec3(1.75, 0.5, 0.045), smoothstep(0.58, 0.88, h));
      return mix(c, vec3(2.4, 1.4, 0.42), smoothstep(0.88, 1.18, h));
    }
    void main() {
      float d = 1.0 - dot(vUv, vUv);
      if (d <= 0.0) discard;
      float lit, veil;                                    // how much light it adds, how much it hides
      if (vKind > 2.5) { gl_FragColor = vec4(glow(vHeat), 1.0); lit = d; veil = d * 0.5; }
      else {
        float n = texture2D(uNoise, vUv * 0.3 + vSeed + vec2(0.0, -vAge * 0.35)).r;
        if (vKind < 0.5) {
          float k = smoothstep(0.35, 1.0, d * 0.75 + n * 0.75 - vAge * 0.35) * min(1.0, vAge * 5.0) * (1.0 - vAge);
          gl_FragColor = vec4(0.02, 0.016, 0.015, 1.0); lit = k; veil = k * 0.5;
        } else {
          float eaten = vAge * vAge * 0.55;               // it's torn apart as it cools
          float k = smoothstep(0.42, 0.92, d * 0.62 + n * 0.9 - eaten);
          float fade = min(1.0, vAge * 14.0 + 0.45) * (1.0 - vAge * vAge) * smoothstep(0.05, 0.2, vHigh);      // soft where it meets the board
          gl_FragColor = vec4(glow(vHeat * (0.5 + 0.5 * k)), 1.0); lit = k * fade * 0.7; veil = k * fade * 0.5;
        }
      }
      #include <tonemapping_fragment>
      #include <encodings_fragment>
      #ifdef TONE_MAPPING                                 // plain graphics: colours are final here, so cover more and add less
        lit *= 1.25; veil = min(1.0, veil * 1.4);
        gl_FragColor.rgb = pow(gl_FragColor.rgb, vec3(1.0, 1.22, 1.55));
      #endif
      gl_FragColor = vec4(gl_FragColor.rgb * lit, veil);
    }`;

  // Made while the armies load, so nothing has to be prepared in mid-fight.
  function build(scene) {
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1), seeds = [], kinds = [];
    g.index = quad.index;
    g.setAttribute("position", quad.attributes.position);
    for (const [kind, n] of COUNT) for (let i = 0; i < n; i++) { seeds.push((i + Math.random()) / n, Math.random(), Math.random(), Math.random()); kinds.push(kind); }
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(new Float32Array(seeds), 4));
    g.setAttribute("kind", new THREE.InstancedBufferAttribute(new Float32Array(kinds), 1));
    g.instanceCount = kinds.length;
    uni = {
      uT: { value: -9 }, uFor: { value: 1 }, uBurn: { value: 1 }, uTall: { value: 1 }, uNoise: { value: clouds(128) },
      uMouth: { value: new THREE.Vector3() }, uHit: { value: new THREE.Vector3(0, 0, 1) }, uBody: { value: new THREE.Vector3() },
    };
    mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: uni, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // light adds up; smoke covers. Both at once, by how opaque each flame says it is.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    mesh.layers.set(1);                  // light and haze: the soft-shading pass must not take it for something solid
    mesh.frustumCulled = false;
    // asked at the last moment, when the neck is where it will be drawn (the whole scene moves when the ground shakes)
    mesh.onBeforeRender = () => { if (run) run.mouth(uni.uMouth.value).sub(scene.position); };
    mesh.renderOrder = 6;
    scene.add(mesh);
    ready();
  }

  // Shown for a moment with nothing alight, so the graphics chip has it prepared
  // (again whenever the graphics setting changes).
  function ready() {
    if (!mesh || run) return;
    let frames = 0;
    uni.uT.value = -9;
    mesh.visible = true;
    Board3D.addEffect(() => { if (run) return false; if (++frames < 4) return true; mesh.visible = false; return false; });
  }

  // Embers before the blast. mouth: fills in where the jaws are; hit: the point aimed at; body: the victim's figure.
  function draw(lead, { mouth, hit, body, tall }) {
    if (!mesh) build(Board3D.scene);
    const mine = run = { mouth, zero: performance.now() + lead * 1000, loosed: false };
    uni.uFor.value = 0; uni.uBurn.value = 0; uni.uTall.value = tall;
    uni.uHit.value.copy(hit);
    mesh.visible = true;
    Board3D.addEffect(() => {
      if (run !== mine) return false;
      const t = (performance.now() - mine.zero) / 1000;
      uni.uT.value = mine.loosed ? t : Math.min(t, -0.001);
      uni.uBody.value.copy(body.position);
      if (mine.loosed && t > Math.max(uni.uFor.value, uni.uBurn.value) + 1.7) { stop(); return false; }
      return true;
    });
  }

  // breath: how long it pours; burn: how long the victim goes on burning (seconds)
  function loose({ breath, burn }) {
    if (!run) return;
    run.loosed = true;
    run.zero = performance.now();
    uni.uFor.value = breath;
    uni.uBurn.value = burn;
  }

  function stop() { run = null; if (mesh) mesh.visible = false; }

  return { build, ready, draw, loose, stop, clouds, get mesh() { return mesh; } };
})();
