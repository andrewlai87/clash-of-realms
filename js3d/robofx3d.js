"use strict";

/*
 * robofx3d.js — what flies when machines fight: sparks, smoke and fire, the queens' laser,
 * the kings' shockwave, and a beaten robot falling to pieces.
 *
 *   RoboFX3D.sparks(at, n, opts)     hot metal thrown from a point; opts: dir, wide, speed, hex, life, size
 *   RoboFX3D.smoke(at, n, opts)      opts: dir, speed, hex (its shade), life, size
 *   RoboFX3D.fire(at, n, opts)       a puff of flame
 *   RoboFX3D.tracer(from, to, secs), ember(at, secs), draw(at, hex)      a shell; a red-hot speck; light drawn in
 *   RoboFX3D.beam(hex, girth)        the laser: set(from, to, power) every frame, end(); girth 1 is a thread
 *   RoboFX3D.scar(from, to, secs, hex, prints)   the line it burns along the board, in so many seconds (or burning hoofprints); it cools by itself
 *   RoboFX3D.scorch(at, hex, size)   the board burnt around a point
 *   RoboFX3D.bolt(from, to, secs, hex)       a blaster's shot
 *   RoboFX3D.arcs(hex)               electricity: set([[from, to, power], …]) every frame (up to twelve), end()
 *   RoboFX3D.wave(from, to, hex, far)   the ground leaps outward from a blow, hardest toward `to`; resolves nothing, dies away by itself
 *   RoboFX3D.breakUp(def, opts)      comes apart; opts: dir, force, hot (a colour), lift. Resolves when it's over
 *   RoboFX3D.stop()                  gone at once
 */
const RoboFX3D = (() => {

  const MANY = 620, SPARK = 0, SMOKE = 1, FIRE = 2, MOTE = 3, FLAME = 4, BLAZE = 5;       // (a flame is a tongue of fire, drawn out along its way; a blaze is fire that keeps its colour however thick it lies)
  let swarm = null, ray = null, glare = [], spark = null, uni = null, next = 0, busy = false;
  const live = new Array(MANY).fill(null), FAR = 1e4;

  const SWARM_VERT = `
    attribute vec3 aPos, aVel, aCol; attribute vec4 aLook; varying vec2 vUv; varying vec3 vCol; varying vec2 vKind; varying float vSeed;
    void main() {
      vUv = position.xy * 2.0; vCol = aCol; vKind = vec2(aLook.w, aLook.z); vSeed = fract(aPos.x * 3.7 + aLook.y * 9.0);
      vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
      if (aLook.w > 3.5) vSeed = fract(aLook.w) * 7.0;
      if (aLook.w < 0.5 || (aLook.w > 2.5 && aLook.w < 4.95)) {
        vec3 v = (modelViewMatrix * vec4(aVel, 0.0)).xyz; float sp = length(v.xy); vec2 d = sp > 0.001 ? v.xy / sp : vec2(0.0, 1.0);
        mv.xy += d * position.y * (aLook.x + sp * aLook.y) + vec2(-d.y, d.x) * position.x * aLook.x;
      } else { float c = cos(aLook.y), s = sin(aLook.y); mv.xy += mat2(c, s, -s, c) * position.xy * aLook.x; }
      gl_Position = projectionMatrix * mv;
    }`;
  const SWARM_FRAG = `
    uniform sampler2D uNoise; uniform float uLift; varying vec2 vUv; varying vec3 vCol; varying vec2 vKind; varying float vSeed;
    void main() {
      float r = length(vUv), lit = 0.0, veil = 0.0; vec3 c = vCol;
      if (r > 1.0) discard;
      if (vKind.x > 3.5) {
        float b, m; bool tongue = vKind.x < 4.95;
        if (tongue) {
          float n = texture2D(uNoise, vec2(vUv.x * 0.30 + vSeed, vUv.y * 0.22 - vSeed * 2.3)).r, w = mix(0.16, 0.80, smoothstep(-1.0, 0.35, vUv.y));
          m = texture2D(uNoise, vec2(vUv.x * 0.75 - vSeed, vUv.y * 0.42 + vSeed * 3.1)).r;
          float d = abs(vUv.x + (n - 0.5) * 0.9) / w + smoothstep(0.25, 1.0, vUv.y) * 0.8;
          b = smoothstep(1.0, 0.1, d + (m - 0.5) * 1.1) * smoothstep(-1.0, -0.35, vUv.y) * (1.0 - smoothstep(0.75, 1.0, r));
        } else {
          float n = texture2D(uNoise, vUv * 0.27 + vec2(vSeed, vSeed * 3.1)).r; m = texture2D(uNoise, vUv * 0.62 + vec2(vSeed * 5.0, vSeed)).r;
          b = smoothstep(1.0, 0.2, r + (n - 0.5) * 1.2 + (m - 0.5) * 0.5);
        }
        vec3 deep = pow(vCol, vec3(2.1)), hot = vCol.b > vCol.r ? vec3(0.30, 0.66, 1.0) : vec3(1.0, 0.42, 0.075);
        float k = b * (0.45 + 1.0 * m);
        c = mix(deep * 0.62, mix(deep, hot, 0.8), smoothstep(0.25, 0.95, k)) + hot * hot * smoothstep(0.85, 1.35, k) * 0.9;
        lit = b * vKind.y * (tongue ? 1.0 : 1.05); veil = b * b * vKind.y * (tongue ? 0.42 : 0.55);
      } else
      if (vKind.x < 0.5 || vKind.x > 2.5) { float b = exp(-r * r * 5.0); c = mix(vCol, vec3(1.0), 0.65 * exp(-r * r * 22.0)); lit = b * vKind.y * 3.2; }
      else {
        float n = texture2D(uNoise, vUv * 0.27 + vec2(vSeed, vSeed * 3.1)).r, m = texture2D(uNoise, vUv * 0.55 + vec2(vSeed * 5.0, vSeed)).r;
        float b = smoothstep(1.0, 0.15, r + (n - 0.5) * 1.1) * (0.55 + 0.9 * m);
        if (vKind.x < 1.5) { c = vCol * (0.65 + 0.7 * m); lit = b * vKind.y * 0.55; veil = b * vKind.y * 0.6; }
        else { c = mix(vCol, vCol.b > vCol.r ? vec3(0.72, 0.92, 1.0) : vec3(1.0, 0.85, 0.6), smoothstep(0.55, 1.0, b)); lit = b * b * vKind.y * 2.0; veil = b * vKind.y * 0.12; }
      }
      gl_FragColor = vec4(c, 1.0);
      ${Magic3D.finish("1.1")}
    }`;

  // the beam: a thread of white heat in a sheath of colour, with dust burning in it
  const RAY_VERT = `
    uniform vec3 uA, uB; uniform float uWide; varying vec2 vAt; varying float vLong;
    void main() {
      vec3 a = (modelViewMatrix * vec4(uA, 1.0)).xyz, b = (modelViewMatrix * vec4(uB, 1.0)).xyz, p = mix(a, b, position.y + 0.5), d = normalize(b - a);
      vec3 side = normalize(cross(d, normalize(-p))); vLong = length(b - a);
      vAt = vec2(position.x * 2.0 * uWide, (position.y + 0.5) * vLong);
      gl_Position = projectionMatrix * vec4(p + side * position.x * 2.0 * uWide, 1.0);
    }`;
  const RAY_FRAG = `
    uniform sampler2D uNoise; uniform vec3 uHex; uniform float uPow, uT, uLift, uGirth; varying vec2 vAt; varying float vLong;
    void main() {
      float run = texture2D(uNoise, vec2(vAt.y * 0.55 - uT * 3.1, uT * 0.23 + vAt.x * 0.7)).r, fast = texture2D(uNoise, vec2(vAt.y * 1.9 - uT * 7.0, vAt.x * 2.4 + uT * 0.6)).r;
      float big = uGirth - 1.0, lick = texture2D(uNoise, vec2(vAt.y * 1.15 - uT * 5.2, vAt.x * 3.0 - uT * 0.4)).r;
      float d = abs(vAt.x + (run - 0.5) * (0.006 + 0.016 * big)), k = uPow * (0.9 + 0.2 * fast), w = (0.0045 + 0.0065 * uPow) * (1.0 + big * (0.05 + 0.95 * lick * lick * 1.6));
      float core = exp(-pow(d / w, 2.0)), sheath = exp(-d / ((0.009 + 0.013 * run) * (1.0 + big * (0.35 + 1.1 * lick)))) * (0.72 + 0.5 * fast), haze = exp(-d / (0.05 + 0.025 * uGirth)) * (0.2 + 0.9 * run) * 0.20 * (1.0 - smoothstep(0.5, 1.0, abs(vAt.x) / (0.16 + 0.16 * uGirth)));
      float dust = pow(texture2D(uNoise, vec2(vAt.y * 2.6 - uT * 0.35, vAt.x * 5.0)).r, 9.0) * exp(-d / 0.045) * 9.0;
      float ends = smoothstep(0.0, 0.05, vAt.y);
      gl_FragColor = vec4(uHex * (sheath * 1.25 + haze + dust) + (uHex * 0.3 + 0.7) * core * (2.4 - 0.7 * min(1.0, big) * (1.0 - fast)), 1.0);
      float lit = k * ends, veil = 0.0;
      ${Magic3D.finish("1.15")}
    }`;
  // the glare where it leaves, and where it strikes: no ring, only light with uneven rays
  const GLARE_VERT = `
    uniform vec3 uAt; uniform float uSize; varying vec2 vUv;
    void main() { vUv = position.xy * 2.0; vec4 mv = modelViewMatrix * vec4(uAt, 1.0); mv.xyz += normalize(-mv.xyz) * 0.22; mv.xy += position.xy * uSize; gl_Position = projectionMatrix * mv; }`;
  const GLARE_FRAG = `
    uniform sampler2D uNoise; uniform vec3 uHex; uniform float uPow, uT, uLift; varying vec2 vUv;
    void main() {
      float r = length(vUv); if (r > 1.0) discard; vec2 d = vUv / max(r, 0.001);
      float ray = texture2D(uNoise, d * 0.31 + uT * 0.9).r, ray2 = texture2D(uNoise, d * 0.83 - uT * 1.7).r, edge = 1.0 - smoothstep(0.55, 1.0, r);
      float spike = pow(ray, 3.0) * 3.0 * exp(-r * 4.2) + pow(ray2, 4.0) * 3.0 * exp(-r * 6.0), core = exp(-r * r * 90.0), glow = exp(-r * 6.5) * 0.7;
      gl_FragColor = vec4(uHex * (spike + glow) + (uHex * 0.2 + 0.8) * core * 3.0, 1.0);
      float lit = uPow * edge, veil = 0.0;
      ${Magic3D.finish("1.15")}
    }`;

  // Electricity: a few threads to each leap, crooked in a new way many times a second.
  const ARCS = 12, THREADS = 2;
  const ARC_VERT = `
    attribute vec3 aA, aB; attribute vec2 aMore; uniform float uT; varying vec2 vAt; varying float vPow;
    float h(float n) { return fract(sin(n * 127.1) * 43758.5453) * 2.0 - 1.0; }
    float crook(float x, float s) { float i = floor(x); return mix(h(i + s), h(i + 1.0 + s), x - i); }
    vec3 along(float t, float far, vec3 u, vec3 v) {
      float beat = floor(uT * 26.0 + aMore.y * 3.0) * 7.0 + aMore.y * 61.0, end = sin(3.14159 * clamp(t, 0.0, 1.0)), n = 3.0 + far * 5.0;
      float a = crook(t * n, beat) * 0.75 + crook(t * n * 2.3, beat + 19.0) * 0.3, b = crook(t * n, beat + 43.0) * 0.75 + crook(t * n * 2.3, beat + 71.0) * 0.3;
      return mix(aA, aB, t) + (u * a + v * b) * (0.02 + 0.10 * far) * sqrt(max(end, 0.0));
    }
    void main() {
      vec3 d = aB - aA; float far = max(length(d), 0.001); d /= far;
      vec3 u = normalize(cross(d, abs(d.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), v = cross(d, u);
      float t = position.y + 0.5;
      vec3 p = (modelViewMatrix * vec4(along(t, far, u, v), 1.0)).xyz, q = (modelViewMatrix * vec4(along(t + 0.02, far, u, v), 1.0)).xyz;
      vec3 side = normalize(cross(q - p, normalize(-p)));
      vAt = vec2(position.x * 2.0, t); vPow = aMore.x;
      gl_Position = projectionMatrix * vec4(p + side * position.x * 0.11, 1.0);
    }`;
  const ARC_FRAG = `
    uniform vec3 uHex; uniform float uLift; varying vec2 vAt; varying float vPow;
    void main() {
      float d = abs(vAt.x), core = exp(-pow(d / 0.075, 2.0)), glow = exp(-d * 6.5) * (1.0 - smoothstep(0.6, 1.0, d));
      gl_FragColor = vec4(uHex * glow * 0.75 + (uHex * 0.6 + 0.4) * core * 1.7, 1.0);
      float lit = vPow, veil = 0.0;
      ${Magic3D.finish("1.1")}
    }`;

  // A blow running through the ground: a ragged front, and behind it light in crooked veins.
  // Never a clean ring: every direction goes at its own speed, and most of it goes one way.
  const WAVE_FRAG = `
    uniform sampler2D uNoise; uniform vec3 uHex; uniform vec2 uWay; uniform float uT, uFar, uLift; varying vec2 vAt;
    float ridge(vec2 p) { return 1.0 - abs(texture2D(uNoise, p).r * 2.0 - 1.0); }
    void main() {
      float r = length(vAt); vec2 d = vAt / max(r, 0.001);
      float ahead = smoothstep(-0.35, 0.85, dot(d, uWay)), rough = texture2D(uNoise, d * 0.45 + 0.3).r, torn = texture2D(uNoise, d * 1.6 + 0.1).r, fine = texture2D(uNoise, vAt * 0.9 + 0.7).r, grit = texture2D(uNoise, vAt * 2.6).r;
      float reach = uFar * (0.35 + 0.65 * ahead) * (0.35 + 0.75 * rough + 0.65 * torn), front = reach * (1.0 - exp(-uT * 5.2)), back = front - r + (fine - 0.5) * 0.55 + (grit - 0.5) * 0.22;
      float on = smoothstep(0.0, 0.22, back), edge = exp(-back * 8.0) * on * smoothstep(0.42, 0.68, fine * 0.55 + grit * 0.45), tail = exp(-back * 2.3) * on;
      vec2 bend = vec2(texture2D(uNoise, vAt * 1.1).r, texture2D(uNoise, vAt * 1.1 + 0.5).r) - 0.5;
      float vein = pow(ridge(vAt * 0.42 + bend * 0.22), 15.0) + 0.6 * pow(ridge(vAt * 0.95 + bend * 0.30 + 0.37), 19.0);
      float fade = pow(max(0.0, 1.0 - uT / 1.15), 1.5) * (1.0 - smoothstep(0.75, 1.0, r / uFar)) * (0.25 + 0.75 * ahead);
      float flick = 0.8 + 0.2 * sin(uT * 60.0 + fine * 30.0);
      gl_FragColor = vec4(uHex * (edge * (0.35 + 1.1 * fine) * 1.3 + tail * 0.05) + (uHex * 0.75 + 0.25) * vein * (tail * 1.7 + edge * 1.5) * flick, 1.0);
      float lit = fade, veil = fade * tail * 0.22 * grit;
      ${Magic3D.finish("1.1")}
    }`;
  const WAVE_VERT = `
    varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  let quake = null, quakes = 0;
  function wave(from, to, hex, far = 2.6) {
    if (!swarm) build(Board3D.scene);
    const u = quake.material.uniforms, me = ++quakes, from2 = from.clone().setY(0.022); let t = 0;
    quake.position.copy(from2); u.uFar.value = far; u.uHex.value.set(hex); u.uWay.value.set(to.x - from.x, to.z - from.z).normalize(); u.uT.value = 0; quake.visible = true;
    Board3D.addEffect(dt => {
      if (me !== quakes) return false;
      t += Math.min(dt, 0.05); u.uT.value = t; uni.lift.value = Math.pow(Gfx3D.dim, -0.6);
      if (t < 1.15) return true;
      quake.visible = false; return false;
    });
  }

  // What the great laser leaves on the board: a crooked, glowing cut with charred edges.
  const SCAR_VERT = `
    uniform vec3 uA, uB; varying vec2 vAt; varying float vLong;
    void main() {
      vec3 d = uB - uA; vLong = length(d); d /= vLong; vAt = vec2(position.x * 0.44, (position.y + 0.5) * (vLong + 0.1));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(uA + d * vAt.y + vec3(-d.z, 0.0, d.x) * vAt.x, 1.0);
    }`;
  const SCAR_FRAG = `
    uniform sampler2D uNoise; uniform vec3 uHex; uniform float uT, uRun, uPrints, uLift; varying vec2 vAt; varying float vLong;
    void main() {
      float age = uT - vAt.y / vLong * uRun; if (age < 0.0) discard;
      float n = texture2D(uNoise, vec2(vAt.y * 0.8, 0.31)).r, m = texture2D(uNoise, vAt * 2.3 + 0.2).r, g = texture2D(uNoise, vAt * 6.0).r;
      float d = abs(vAt.x + (n - 0.5) * 0.05 + (m - 0.5) * 0.035);
      if (uPrints > 0.5) {                          // a horse: four hooves, left and right
        float at = vAt.y / 0.17, i = floor(at); vec2 h = vec2(vAt.x - (mod(i, 2.0) * 2.0 - 1.0) * 0.085, (fract(at) - 0.5) * 0.17);
        d = abs(length(h * vec2(1.0, 0.85)) - 0.036 + (g - 0.5) * 0.02) + max(0.0, -h.y - 0.018) * 1.5;
      }
      float ends = smoothstep(0.0, 0.10, vAt.y + (g - 0.5) * 0.08) * (1.0 - smoothstep(vLong - 0.05, vLong + 0.08, vAt.y));
      float hot = exp(-age * 1.5), white = exp(-age * 7.0), core = exp(-pow(d / (0.010 + 0.014 * m + 0.012 * white), 2.0)), glow = exp(-d / (0.022 + 0.030 * white)) * (0.5 + g);
      vec3 heat = mix(vec3(1.0, 0.26, 0.05), uHex, white);
      float fade = (1.0 - smoothstep(1.7, 2.5, uT)) * ends;
      gl_FragColor = vec4(heat * glow * (0.55 * hot + 1.1 * white) + mix(heat, vec3(1.0, 0.92, 0.82), 0.25 + 0.6 * white) * core * hot * 2.4, 1.0);
      float lit = fade, veil = fade * 0.78 * (1.0 - smoothstep(0.035, 0.125, d + (g - 0.5) * 0.09)) * min(1.0, age * 12.0);
      ${Magic3D.finish("1.1")}
    }`;
  let burn = null, burns = 0;
  function scar(from, to, secs, hex, prints = false) {
    if (!swarm) build(Board3D.scene);
    const u = burn.material.uniforms, me = ++burns; let t = 0;
    u.uA.value.copy(from).setY(0.021); u.uB.value.copy(to).setY(0.021); u.uRun.value = secs; u.uPrints.value = prints ? 1 : 0; u.uHex.value.set(hex); u.uT.value = 0; burn.visible = true;
    Board3D.addEffect(dt => {
      if (me !== burns) return false;
      t += Math.min(dt, 0.05); u.uT.value = t; uni.lift.value = Math.pow(Gfx3D.dim, -0.6);
      if (t < 2.5) return true;
      burn.visible = false; return false;
    });
  }

  // The board burnt around a point: a ragged stain with embers glowing in its cracks.
  const SCORCH_FRAG = `
    uniform sampler2D uNoise; uniform vec3 uHex; uniform float uT, uFar, uLift; varying vec2 vAt;
    void main() {
      float r = length(vAt) / uFar, n = texture2D(uNoise, vAt * 0.55 + 0.17).r, m = texture2D(uNoise, vAt * 1.5 + 0.6).r, g = texture2D(uNoise, vAt * 4.2).r;
      float ray = texture2D(uNoise, vAt / max(length(vAt), 0.001) * 0.9 + 0.4).r, body = r / (0.45 + 0.75 * ray) + (m - 0.5) * 0.7 + (g - 0.5) * 0.35;
      float in_ = 1.0 - smoothstep(0.45, 0.95, body); if (in_ < 0.004) discard;
      float crack = pow(1.0 - abs(texture2D(uNoise, vAt * 0.95 + n * 0.25).r * 2.0 - 1.0), 14.0), hot = exp(-uT * 1.7), white = exp(-uT * 7.0);
      vec3 heat = mix(vec3(1.0, 0.27, 0.05), uHex, max(white, hot * 0.5));
      float fade = 1.0 - smoothstep(1.7, 2.5, uT);
      gl_FragColor = vec4(heat * (crack * hot * 2.6 + in_ * white * (0.5 + g) * 1.4) + heat * in_ * hot * g * g * 0.5, 1.0);
      float lit = fade * in_, veil = fade * in_ * 0.74 * min(1.0, uT * 14.0);
      ${Magic3D.finish("1.1")}
    }`;
  let stain = null, stains = 0;
  function scorch(at, hex, size = 0.8) {
    if (!swarm) build(Board3D.scene);
    const u = stain.material.uniforms, me = ++stains; let t = 0;
    stain.position.copy(at).setY(0.02); u.uFar.value = size; u.uHex.value.set(hex); u.uT.value = 0; stain.visible = true;
    Board3D.addEffect(dt => {
      if (me !== stains) return false;
      t += Math.min(dt, 0.05); u.uT.value = t; uni.lift.value = Math.pow(Gfx3D.dim, -0.6);
      if (t < 2.5) return true;
      stain.visible = false; return false;
    });
  }

  function build(scene) {
    const num = value => ({ value }), v3 = () => ({ value: new THREE.Vector3() }), lift = num(1), noise = Magic3D.shared().uNoise;
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index; g.setAttribute("position", quad.attributes.position);
    for (const [n, k] of [["aPos", 3], ["aVel", 3], ["aCol", 3], ["aLook", 4]]) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(MANY * k), k).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < MANY; i++) g.attributes.aPos.setXYZ(i, 0, -FAR, 0);
    g.instanceCount = MANY;
    const add = (...a) => Magic3D.layer(scene, ...a);
    swarm = add(g, SWARM_VERT, SWARM_FRAG, { uNoise: noise, uLift: lift }, 9);
    ray = add(new THREE.PlaneGeometry(1, 1, 1, 12), RAY_VERT, RAY_FRAG, { uA: v3(), uB: { value: new THREE.Vector3(0, 0, 1) }, uWide: num(0.32), uHex: { value: new THREE.Color() }, uPow: num(0), uT: num(0), uGirth: num(1), uNoise: noise, uLift: lift }, 7);
    glare = [0, 1].map(() => add(quad, GLARE_VERT, GLARE_FRAG, { uAt: v3(), uSize: num(0.8), uHex: { value: new THREE.Color() }, uPow: num(0), uT: num(0), uNoise: noise, uLift: lift }, 8));
    const arc = new THREE.InstancedBufferGeometry(), strip = new THREE.PlaneGeometry(1, 1, 1, 40);
    arc.index = strip.index; arc.setAttribute("position", strip.attributes.position);
    for (const [n, k] of [["aA", 3], ["aB", 3], ["aMore", 2]]) arc.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(ARCS * THREADS * k), k).setUsage(THREE.DynamicDrawUsage));
    arc.instanceCount = ARCS * THREADS;
    spark = add(arc, ARC_VERT, ARC_FRAG, { uHex: { value: new THREE.Color() }, uT: num(0), uLift: lift }, 8);
    const flat = new THREE.PlaneGeometry(5.6, 5.6); flat.rotateX(-Math.PI / 2);
    quake = add(flat, WAVE_VERT, WAVE_FRAG, { uHex: { value: new THREE.Color() }, uWay: { value: new THREE.Vector2(0, 1) }, uT: num(9), uFar: num(2.6), uNoise: noise, uLift: lift }, 6);
    burn = add(new THREE.PlaneGeometry(1, 1), SCAR_VERT, SCAR_FRAG, { uA: v3(), uB: { value: new THREE.Vector3(0, 0, 1) }, uT: num(0), uRun: num(1), uPrints: num(0), uHex: { value: new THREE.Color() }, uNoise: noise, uLift: lift }, 5);
    const spot = new THREE.PlaneGeometry(2.8, 2.8); spot.rotateX(-Math.PI / 2);
    stain = add(spot, WAVE_VERT, SCORCH_FRAG, { uHex: { value: new THREE.Color() }, uT: num(9), uFar: num(0.8), uNoise: noise, uLift: lift }, 5);
    uni = { lift };
    if (!seams) crackle();
    ready();
  }
  const all = () => [swarm, ray, spark, quake, burn, stain, ...glare];
  function ready() { if (swarm && !busy) Magic3D.warm(all(), () => busy || !!beamOn || !!arcsOn); }

  // ---------- what flies ----------

  const rnd = (a, b) => a + Math.random() * (b - a);
  function throw_(o) {
    if (!swarm) build(Board3D.scene);
    live[next] = o; next = (next + 1) % MANY;
    if (busy) return;
    busy = true; swarm.visible = true;
    Board3D.addEffect(dt => {
      const A = swarm.geometry.attributes; let any = false;
      dt = Math.min(dt, 0.05);
      uni.lift.value = Math.pow(Gfx3D.dim, -0.6);
      for (let i = 0; i < MANY; i++) {
        const p = live[i];
        if (!p) continue;
        p.age += dt;
        const u = p.age / p.life;
        if (u >= 1 || !busy) { live[i] = null; A.aPos.setXYZ(i, 0, -FAR, 0); continue; }
        any = true;
        p.v.y -= p.fall * dt; p.v.multiplyScalar(1 - Math.min(0.9, p.drag * dt)); p.at.addScaledVector(p.v, dt);
        if (p.kind === SPARK && p.at.y < 0.03 && p.v.y < 0) { p.at.y = 0.03; p.v.y *= -0.35; p.v.x *= 0.6; p.v.z *= 0.6; }       // they skip across the board
        A.aPos.setXYZ(i, p.at.x, p.at.y, p.at.z); A.aVel.setXYZ(i, p.v.x, p.v.y, p.v.z);
        const cool = p.kind === SPARK ? 1 - u * 0.75 : p.kind >= FLAME && p.c.r > p.c.b ? 1 - u * 0.6 : 1;
        A.aCol.setXYZ(i, p.c.r, p.c.g * cool, p.c.b * cool * cool);
        if (p.kind === SPARK || p.kind === MOTE) A.aLook.setXYZW(i, p.size * (1 - 0.6 * u), 0.03, (1 - u * u) * Math.min(1, p.age * 40), p.kind);
        else if (p.kind === FLAME) A.aLook.setXYZW(i, p.size * (0.55 + 0.75 * Math.sqrt(u)), 0.16, Math.min(1, u * 9) * (1 - u) * p.dense, FLAME + p.seed);
        else A.aLook.setXYZW(i, p.size * (0.45 + 1.1 * Math.sqrt(u)), p.turn + p.spin * p.age, Math.min(1, u * 9) * (1 - u) * p.dense, p.kind === BLAZE ? BLAZE + p.seed : p.kind);
      }
      for (const a of Object.values(A)) if (a.isInstancedBufferAttribute) a.needsUpdate = true;
      if (!any) { busy = false; swarm.visible = false; }
      return any;
    });
  }
  const V = () => new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1));
  function sparks(at, n, { dir = null, wide = 1, speed = 3, hex = 0xffb45a, life = 0.6, size = 0.02 } = {}) {
    for (let i = 0; i < n; i++) { const v = V().multiplyScalar(wide); if (dir) v.add(dir); else v.y = Math.abs(v.y); throw_({ kind: SPARK, at: at.clone(), v: v.normalize().multiplyScalar(speed * rnd(0.25, 1.15)), c: new THREE.Color(hex), age: 0, life: life * rnd(0.4, 1.3), size: size * rnd(0.6, 1.3), fall: 6.5, drag: 1.1 }); }
  }
  function smoke(at, n, { dir = null, speed = 0.5, hex = 0x2a2826, life = 1.3, size = 0.34, dense = 0.8, wide = 0.12 } = {}) {
    for (let i = 0; i < n; i++) { const v = V().multiplyScalar(speed * 0.6); if (dir) v.addScaledVector(dir, speed); v.y += speed * 0.8; throw_({ kind: SMOKE, at: at.clone().addScaledVector(V(), wide), v, c: new THREE.Color(hex), age: 0, life: life * rnd(0.6, 1.3), size: size * rnd(0.7, 1.3), fall: -0.25, drag: 1.4, turn: rnd(0, 6.3), spin: rnd(-0.8, 0.8), dense }); }
  }
  function fire(at, n, { dir = null, speed = 1.2, hex = 0xff7a28, life = 0.4, size = 0.34, wide = 0.08, dense = 1, kind = FIRE } = {}) {
    for (let i = 0; i < n; i++) { const v = V().multiplyScalar(speed * (kind === FLAME ? 0.3 : 1)); if (dir) v.addScaledVector(dir, speed); throw_({ kind, seed: rnd(0.02, 0.9), at: at.clone().addScaledVector(V(), wide), v, c: new THREE.Color(hex), age: 0, life: life * rnd(0.6, 1.2), size: size * rnd(0.6, 1.25), fall: -0.6, drag: 3, turn: rnd(0, 6.3), spin: rnd(-2, 2), dense }); }
  }
  const flame = (at, n, o) => fire(at, n, { ...o, kind: FLAME }), blaze = (at, n, o) => fire(at, n, { ...o, kind: BLAZE });

  // Metal so hot that it glows through every seam. set(k) heats it, 0 to 1; end() lets it cool.
  let seams = null;
  function crackle() {
      const N = 256, c = document.createElement("canvas"); c.width = c.height = N;
      const g = c.getContext("2d"), px = g.createImageData(N, N), grid = k => { const a = Array.from({ length: k * k }, Math.random); return (x, y) => { const X = Math.floor(x * k), Y = Math.floor(y * k), u = smooth(x * k - X), v = smooth(y * k - Y), q = (i, j) => a[((j + k) % k) * k + (i + k) % k]; return (q(X, Y) * (1 - u) + q(X + 1, Y) * u) * (1 - v) + (q(X, Y + 1) * (1 - u) + q(X + 1, Y + 1) * u) * v; }; }, A = grid(19), B = grid(41), C = grid(6);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / N, v = y / N, crack = Math.pow(1 - Math.abs(A(u, v) * 0.75 + B(u, v) * 0.25 - 0.5) * 2, 12), k = Math.min(1, crack * (0.55 + 0.9 * C(u, v)) + 0.03 * C(u, v)), i = (y * N + x) * 4;
        px.data[i] = 255 * Math.pow(k, 0.7); px.data[i + 1] = 255 * Math.pow(k, 0.95); px.data[i + 2] = 255 * Math.pow(k, 1.5); px.data[i + 3] = 255;
      }
      g.putImageData(px, 0, 0);
      seams = new THREE.CanvasTexture(c); seams.wrapS = seams.wrapT = THREE.RepeatWrapping; seams.encoding = THREE.sRGBEncoding;
  }
  function furnace(def) {
    if (!seams) crackle();
    const own = [], hot = new THREE.Color();
    def.traverse(o => { if (o.isMesh && o.material.name === "Robot" && o.material.emissiveMap) own.push([o.material, o.material.emissiveIntensity, o.material.emissive.clone(), o.material.emissiveMap]); });
    return {
      set(k) { hot.setRGB(1, 0.16 + 0.34 * k, 0.03 + 0.10 * k * k); for (const [m] of own) { m.emissiveMap = seams; m.emissive.copy(hot); m.emissiveIntensity = 7 * k * k; } },
      end() { for (const [m, k, e, map] of own) { m.emissiveMap = map; m.emissive.copy(e); m.emissiveIntensity = k; } },
    };
  }

  const fly = (at, v, hex, life, size) => throw_({ kind: MOTE, at: at.clone(), v, c: new THREE.Color(hex), age: 0, life, size, fall: 0, drag: 0 });
  const tracer = (from, to, secs) => fly(from, to.clone().sub(from).divideScalar(secs), 0xffd9a0, secs, 0.05);            // a shell in flight
  const bolt = (from, to, secs, hex) => fly(from, to.clone().sub(from).divideScalar(secs), hex, secs, 0.075);               // a blaster's shot
  const ember = (at, secs) => fly(at.clone().add(V().multiplyScalar(0.008)), new THREE.Vector3(), 0xff6a20, secs * rnd(0.7, 1.2), 0.034);
  // light drawn in to a point, as a gun charges
  function draw(at, hex, r = 0.4, size = 0.016) { const o = V().normalize().multiplyScalar(r * rnd(0.6, 1.2)), life = rnd(0.18, 0.32); throw_({ kind: MOTE, at: at.clone().add(o), v: o.clone().multiplyScalar(-0.9 / life), c: new THREE.Color(hex), age: 0, life, size, fall: 0, drag: 0 }); }

  // ---------- the laser ----------

  let beamOn = null;
  function beam(hex, girth = 1) {
    if (!swarm) build(Board3D.scene);
    const c = new THREE.Color(hex), me = beamOn = {
      girth, sizes: [0.5, 0.98],
      // from, to: its ends · power: 0 to 1 · muzzle, hit: how bright the light at either end
      set(from, to, power, muzzle = power, hit = power) {
        if (beamOn !== me) return;
        const t = performance.now() * 0.001 % 60, r = ray.material.uniforms;
        uni.lift.value = Math.pow(Gfx3D.dim, -0.6);
        ray.visible = power > 0.01;
        r.uA.value.copy(from); r.uB.value.copy(to); r.uPow.value = power; r.uT.value = t; r.uHex.value.copy(c); r.uGirth.value = me.girth; r.uWide.value = 0.16 + 0.16 * me.girth;
        [[from, muzzle, me.sizes[0]], [to, hit, me.sizes[1]]].forEach(([p, k, size], i) => { const u = glare[i].material.uniforms; glare[i].visible = k > 0.01; u.uAt.value.copy(p); u.uPow.value = k * rnd(0.85, 1.1); u.uSize.value = size * (0.7 + 0.3 * me.girth) * (0.55 + 0.45 * k) * rnd(0.94, 1.06); u.uT.value = t; u.uHex.value.copy(c); });
      },
      end() { if (beamOn === me) { beamOn = null; ray.visible = false; for (const m of glare) m.visible = false; } },
    };
    return me;
  }

  // ---------- electricity ----------

  let arcsOn = null;
  function arcs(hex) {
    if (!swarm) build(Board3D.scene);
    const c = new THREE.Color(hex), me = arcsOn = {
      set(list) {
        if (arcsOn !== me) return;
        const { aA, aB, aMore } = spark.geometry.attributes, u = spark.material.uniforms;
        uni.lift.value = Math.pow(Gfx3D.dim, -0.6); u.uHex.value.copy(c); u.uT.value = performance.now() * 0.001 % 60;
        let any = false;
        for (let i = 0; i < ARCS; i++) for (let k = 0; k < THREADS; k++) {
          const at = i * THREADS + k, l = list[i], p = l ? l[2] * (k ? 0.45 : 1) : 0;
          if (p > 0.01) { any = true; aA.setXYZ(at, l[0].x, l[0].y, l[0].z); aB.setXYZ(at, l[1].x, l[1].y, l[1].z); }
          aMore.setXY(at, p, at * 0.37 + 0.1);
        }
        aA.needsUpdate = aB.needsUpdate = aMore.needsUpdate = true;
        spark.visible = any;
      },
      end() { if (arcsOn === me) { arcsOn = null; spark.visible = false; } },
    };
    return me;
  }

  // ---------- falling to pieces ----------

  // the middle and size of what each bone carries, in its own space (once for each model)
  function chunks(mesh) {
    const G = mesh.geometry, S = mesh.skeleton;
    if (G.userData.chunks) return G.userData.chunks;
    const pos = G.attributes.position, si = G.attributes.skinIndex, sw = G.attributes.skinWeight, box = {}, v = new THREE.Vector3(), m = {};
    for (let i = 0; i < pos.count; i += 2) {
      const at = sw.getY(i) > sw.getX(i) ? si.getY(i) : si.getX(i);
      if (!m[at]) { m[at] = new THREE.Matrix4().multiplyMatrices(S.boneInverses[at], mesh.bindMatrix); box[at] = new THREE.Box3(); }
      box[at].expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(m[at]));
    }
    return G.userData.chunks = Object.entries(box).map(([at, b]) => ({ at: +at, mid: b.getCenter(new THREE.Vector3()), r: b.getSize(v).length() / 2 }));
  }

  // A cyborg is partly a person, so a queen never comes apart: her lights fail and she falls.
  async function powerDown(def, { hot = 0 } = {}) {
    const U = def.userData, own = [], y0 = def.position.y, at = new THREE.Vector3(), heat = new THREE.Color(hot || 0xffffff);
    Sound.powerDown();
    U.animate = U.postAnimate = null; U.struck = true;
    def.traverse(o => { if (o.isMesh && o.material.name === "Robot") own.push([o.material, o.material.emissiveIntensity, o.material.emissive.clone()]); if (o.isSprite || (o.material && o.material.isShaderMaterial)) o.visible = false; });
    // she stood on straight legs; now they give way, so she comes down with them
    const body = def.children.find(o => o.getObjectByName("mixamorigHips")), high = body ? body.position.y : 0, tilt = body ? body.rotation.x : 0, fall = U.actions.Death_A;
    U.playOnce("Death_A");
    if (fall) fall.timeScale = fall.getClip().duration / 1.25;
    let last = 0;
    await Tween.to({ t: 0 }, { t: 1 }, { duration: 2000, easing: "linear", onUpdate: u => {
      const t = u * 2, lit = Math.max(0, 1 - t * 0.8) * (Math.random() < 0.4 ? 0.1 : 1), warm = hot ? Math.exp(-t * 3) : 0;
      for (const [m, k, e] of own) { m.emissiveIntensity = k * lit + warm * 1.5; m.emissive.copy(e).lerp(heat, warm); }
      if (body) { const k = smooth(t / 0.3); body.position.y = high - 0.138 * k; body.rotation.x = tilt * (1 - k); }
      def.position.y = y0 - 0.7 * smooth((t - 1.5) / 0.5);
      if (t - last > 0.16 && t < 1.2) { last = t; at.copy(def.position).add(new THREE.Vector3(rnd(-0.15, 0.15), (U.height || 1.2) * (0.62 - t * 0.35), rnd(-0.15, 0.15))); sparks(at, 6, { speed: 1.7, life: 0.35, hex: 0xffd8a0 }); smoke(at, 1, { size: 0.24, speed: 0.4 }); }
    } });
    def.visible = false;
  }

  async function breakUp(def, { dir = new THREE.Vector3(), force = 1, hot = 0, lift = 1 } = {}) {
    if (def.userData.type === "q") return powerDown(def, { hot });
    const U = def.userData, mesh = (() => { let hit = null; def.traverse(o => { if (o.isSkinnedMesh && !hit && o.material.name === "Robot") hit = o; }); return hit; })();
    Sound.wreck();
    if (!mesh) { def.visible = false; return; }
    U.mixer = U.animate = U.postAnimate = null; U.struck = true;
    def.updateMatrixWorld(true);
    const floor = 0.02, turn = def.getWorldQuaternion(new THREE.Quaternion()), P = [], list = chunks(mesh), bones = mesh.skeleton.bones;
    const local = dir.clone().applyQuaternion(turn.clone().invert()), mid = (U.height || 1) * 0.5;
    // every part, let go of: from here on each goes its own way
    for (const c of list) def.attach(bones[c.at]);
    for (const c of list) {
      const b = bones[c.at], size = b.scale.x, off = c.mid.clone().multiplyScalar(size), at = off.clone().applyQuaternion(b.quaternion).add(b.position), r = Math.max(0.018, c.r * size * 0.42);
      const out = at.clone().setY(0).normalize().multiplyScalar(rnd(0.3, 1.1)), high = clampy((at.y - mid) / mid);
      P.push({ b, off, at, r, q: b.quaternion.clone(), v: out.multiplyScalar(force).addScaledVector(local, force * rnd(0.9, 2.2) * (0.75 + 0.4 * high)).add(new THREE.Vector3(0, lift * rnd(0.5, 2.0) * (0.6 + 0.5 * high), 0)),
        w: V().multiplyScalar(5 * force), axis: new THREE.Vector3(), still: 0 });
    }
    // capes and the like fall away with him
    const sheets = [];
    def.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o.geometry.type !== "CylinderGeometry" && o.geometry.type !== "TorusGeometry") sheets.push(o); if (o.isSprite) o.visible = false; });
    for (const o of sheets) o.visible = false;
    const m = mesh.material, own = { k: m.emissiveIntensity, e: m.emissive.clone(), c: m.color.clone() }, heat = new THREE.Color(hot || 0xffffff), dq = new THREE.Quaternion(), tmp = new THREE.Vector3();
    const SECS = 1.75; let last = 0, puffed = 0;
    await Tween.to({ t: 0 }, { t: 1 }, {
      duration: SECS * 1000, easing: "linear",
      onUpdate: u => {
        const t = u * SECS; let dt = Math.min(0.05, t - last); last = t;
        const steps = Math.max(1, Math.ceil(dt / 0.012)); dt /= steps;
        for (let k = 0; k < steps; k++) for (const p of P) {
          p.v.y -= 8.2 * dt; p.at.addScaledVector(p.v, dt);
          if (p.at.y < floor + p.r) {
            p.at.y = floor + p.r;
            if (p.v.y < -0.9) { p.v.y *= -0.32; p.w.multiplyScalar(0.6).addScaledVector(V(), 1.6); } else { p.v.y = 0; p.w.multiplyScalar(1 - Math.min(1, 9 * dt)); }
            p.v.x *= 1 - Math.min(1, 5 * dt); p.v.z *= 1 - Math.min(1, 5 * dt);
          }
          const sp = p.w.length();
          if (sp > 0.01) p.q.premultiply(dq.setFromAxisAngle(p.axis.copy(p.w).divideScalar(sp), sp * dt));
        }
        // at the last they sink into the board
        const gone = smooth((t - 1.2) / 0.55);
        for (const p of P) { p.b.quaternion.copy(p.q); p.b.position.copy(p.at).sub(tmp.copy(p.off).applyQuaternion(p.q)); p.b.position.y -= gone * 0.55; }
        for (const o of def.children) if (o.isMesh && (o.geometry.type === "CylinderGeometry" || o.geometry.type === "TorusGeometry")) o.position.y -= gone * 0.012;
        // its lights flicker and go out; hot metal cools
        const flick = Math.max(0, 1 - t * 1.6) * (Math.random() < 0.35 ? 0.15 : 1), warm = hot ? Math.exp(-t * 2.4) : 0;
        m.emissiveIntensity = own.k * flick + warm * 2.2;
        m.emissive.copy(own.e).lerp(heat, warm);
        if (t - puffed > 0.12 && t < 0.9) { puffed = t; const p = P[Math.floor(Math.random() * P.length)]; const w = def.localToWorld(p.at.clone()); Board3D.scene.worldToLocal(w); sparks(w, 5, { speed: 1.6, life: 0.35, hex: 0xffc070 }); smoke(w, 1, { size: 0.26, speed: 0.35 }); }
      },
    });
    m.emissiveIntensity = own.k; m.emissive.copy(own.e);
    def.visible = false;
  }
  const clampy = x => Math.max(-1, Math.min(1, x)), smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

  function stop() {
    if (!swarm) return;
    if (beamOn) beamOn.end();
    if (arcsOn) arcsOn.end();
    quakes++; burns++; stains++; quake.visible = burn.visible = stain.visible = false;
    for (const p of live) if (p) p.age = 1e9;
  }

  return { build, ready, stop, sparks, smoke, fire, flame, blaze, furnace, draw, tracer, bolt, ember, beam, scar, scorch, arcs, wave, breakUp };
})();
