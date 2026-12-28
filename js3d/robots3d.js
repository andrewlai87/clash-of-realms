"use strict";

/*
 * robots3d.js — the robot armies: how each machine stands, moves and holds itself.
 * Their models are made by tools/robots. The queens share the people's skeleton; all the
 * others have skeletons of their own, posed here every frame. Every part is fixed to one bone, which lets a beaten
 * robot fall to pieces (RoboFX3D.breakUp). Their attacks are in robobattle3d.js.
 *
 *   Robots3D.build(type, color, kit)   kit: what pieces3d.js lends (see its `assemble`)
 */
const Robots3D = (() => {

  const src = {};                    // "wp" -> its model
  // h: standing height · soles: where its feet stand in its idle (middle x, height, middle z)
  const HUMAN = {
    wq: { h: 1.5, soles: [0, -0.140, 0] }, bq: { h: 1.5, soles: [0, -0.142, 0] },
  };
  const LIGHT = { w: 0x59b4ff, b: 0xff3a1c };
  const clamp = x => Math.max(0, Math.min(1, x)), smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const arch = (u, a, b, c, d) => smooth((u - a) / (b - a)) * smooth((d - u) / (d - c));       // up from a to b, down from c to d

  // ---------- jets ----------
  // A flame that streams from a nozzle along its own -z: two crossed sheets, so that it is there from every side.
  const JET_VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
  const JET_FRAG = `
    uniform vec3 uHex; uniform float uPow, uT; varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + 1.0), f.x), f.y); }
    void main() {
      float t = 1.0 - vUv.y, x = abs(vUv.x - 0.5) * 2.0, reach = 0.35 + 0.65 * uPow;
      float rough = n(vec2(vUv.x * 5.0, t * 5.0 - uT * 13.0)) * 0.6 + n(vec2(vUv.x * 11.0, t * 12.0 - uT * 24.0)) * 0.4;
      float u = t / reach + (rough - 0.5) * 0.5 * t, wide = mix(0.30, 0.10, clamp(u, 0.0, 1.0)) * (1.0 + 0.5 * t * rough);
      float body = exp(-pow(x / wide, 2.0)) * (1.0 - smoothstep(0.25, 1.0, u)), core = exp(-pow(x / (wide * 0.45), 2.0)) * (1.0 - smoothstep(0.0, 0.55, u));
      vec3 c = uHex * body * 1.7 + (uHex * 0.4 + 0.6) * core * 1.9;
      gl_FragColor = vec4(c * uPow, 1.0);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }`;
  let sheet = null;
  function jet(hex, long, wide) {
    if (!sheet) {
      sheet = new THREE.PlaneGeometry(1, 1);
      sheet.translate(0, -0.5, 0); sheet.rotateX(Math.PI / 2);                    // hangs from its nozzle, along -z
    }
    const m = new THREE.ShaderMaterial({ vertexShader: JET_VERT, fragmentShader: JET_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uHex: { value: new THREE.Color(hex) }, uPow: { value: 0 }, uT: { value: Math.random() * 9 } } });
    const j = new THREE.Group();
    for (const turn of [0, Math.PI / 2]) { const s = new THREE.Mesh(sheet, m); s.rotation.z = turn; s.layers.set(1); j.add(s); }
    j.scale.set(wide, wide, long);
    j.visible = false;
    j.power = (p, t) => { j.visible = p > 0.02; m.uniforms.uPow.value = p; m.uniforms.uT.value = t % 50 + j.id; };
    return j;
  }

  // ---------- parts they share ----------

  function body(kind) {
    const char = THREE.SkeletonUtils.clone(src[kind].scene), glow = [];
    char.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      o.material = o.material.clone();
      o.material.envMapIntensity = kind[0] === "w" ? 1 : 1.5;                     // dark steel is seen by what it mirrors
      glow.push(o.material);
    });
    return { char, glow };
  }

  // a point of the model (in Blender's axes, metres) that stays with a bone. Before anything has moved.
  function pin(char, bone, [x, y, z], what = new THREE.Object3D()) {
    char.updateMatrixWorld(true);
    what.position.set(x, z, -y);
    char.add(what);
    bone.attach(what);
    return what;
  }

  // its lights breathe, and flare when it fights (U.surge)
  function lights(U, glow, seed) {
    const base = U.color === "w" ? 1.7 : 2.0;
    U.surge = 0;
    return s => { const k = base * (1 + 0.12 * Math.sin(s * 1.7 + seed)) * (1 + U.surge * 1.6); if (!U.struck) for (const m of glow) m.emissiveIntensity = k; };
  }

  // turns a bone so that the way to its child lies along `dir` (in the world), `k` of the way there
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), way = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), WHOLE = new THREE.Quaternion();
  function point(bone, child, dir, k = 1) {
    if (!bone || !child || k <= 0) return;
    bone.updateWorldMatrix(true, false); child.updateWorldMatrix(false, false);
    way.setFromMatrixPosition(child.matrixWorld).sub(p0.setFromMatrixPosition(bone.matrixWorld)).normalize();
    q0.setFromUnitVectors(way, p1.copy(dir).normalize());
    if (k < 1) q0.slerp(WHOLE, 1 - k);
    bone.parent.getWorldQuaternion(q1);
    bone.quaternion.premultiply(q1).premultiply(q0).premultiply(q1.invert());
  }

  // ---------- the queens, who are partly people ----------

  function person(type, color, kit) {
    const kind = color + type, cfg = HUMAN[kind], { char, glow } = body(kind);
    const B = n => char.getObjectByName("mixamorig" + n), hips = B("Hips"), hipLen = Math.abs(hips.position.getComponent(kit.upAxis(hips.position.toArray())));
    const nozzles = [], C = v => v.map(x => x);
    const J = n => { const v = B(n).getWorldPosition(new THREE.Vector3()); return [v.x, -v.z, v.y]; };
    char.updateMatrixWorld(true);
    const hz = J("Hips"), nz = J("Neck"), hand = J("RightHand"), fore = J("RightForeArm"), z = hz[2] + (nz[2] - hz[2]) * 0.78, yb = nz[1] + 0.085;
    const muzzle = pin(char, B("RightForeArm"), [hand[0] - 0.222, hand[1], hand[2]]);
    const breech = pin(char, B("RightForeArm"), C(fore));
    for (const s of [1, -1]) {
      const j = jet(LIGHT[color], 0.34, 0.15);
      j.rotation.x = -Math.PI / 2 + 0.12;                                       // downward, and a little back
      nozzles.push(pin(char, B("Spine2"), [0.0925 * s, yb + 0.066, z - 0.17], j));
      const f = jet(LIGHT[color], 0.2, 0.1), foot = J(s > 0 ? "LeftFoot" : "RightFoot");
      f.rotation.x = -Math.PI / 2;
      nozzles.push(pin(char, B(s > 0 ? "LeftFoot" : "RightFoot"), [foot[0], foot[1] + 0.03, 0.01], f));
    }
    const legRest = ["LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg", "LeftFoot", "RightFoot"].map(n => [B(n), B(n).quaternion.clone()]);
    const g = kit.rigUp(char, kit.clips(char), type, color, cfg.h / (hipLen * 0.0185), "Slash", cfg.h * 1.02), U = g.userData;
    U.robot = true;
    const breathe = lights(U, glow, Math.random() * 6);
    char.position.set(-cfg.soles[0], kit.STAND[color] - cfg.soles[1], -cfg.soles[2]);
    kit.addBase(g, color);

    // The cyborg queen. She stands upright, her gun arm at her side, and flies on her jets.
    // aim (0 to 1) raises the gun to point at `at` (in the world); kick is its recoil; hover lifts her off the ground.
    const u = U.spell = { aim: 0, kick: 0, hover: 0, at: new THREE.Vector3() };
    U.wingbeat = 0.62;                                                            // (the board's way of asking a queen to fly)
    U.muzzle = muzzle;
    const f = new THREE.Vector3(), r = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Vector3(), home = char.position.clone();
    U.animate = t => {
      const s = t * 0.001;
      breathe(s);
      const fly = U.fly, up = fly ? arch(fly.u, 0.02, 0.28, 0.72, 0.98) : 0, go = fly ? arch(fly.u, 0.06, 0.32, 0.6, 0.9) : 0;
      U.air = Math.max(up, u.hover);
      char.position.y = home.y + up * fly_(fly) + u.hover * 0.3 + (U.air > 0.01 ? Math.sin(s * 3.1) * 0.012 * U.air : 0);
      char.rotation.x = -go * 0.42 + u.aim * 0.03 * u.kick;                      // (she faces her own +z, turned about: forward is negative)
      const p = Math.max(0, U.air * (0.75 + 0.25 * go)) * (0.92 + 0.08 * Math.sin(s * 41));
      nozzles.forEach((j, i) => j.power(i % 2 ? p * 0.8 : p, s));
    };
    const fly_ = fly => (fly ? fly.height : 0);
    U.postAnimate = () => {
      const air = U.air || 0;
      for (const [b, q] of legRest) b.quaternion.slerp(q, 0.88);
      g.updateMatrixWorld(true);
      f.set(0, 0, -1).applyQuaternion(g.quaternion); r.set(1, 0, 0).applyQuaternion(g.quaternion);      // her front, and her right
      const down = (x, z) => d.set(0, -1, 0).addScaledVector(r, x).addScaledVector(f, z);
      if (air > 0.01) for (const [side, n, trail] of [[-1, "Left", -0.34], [1, "Right", -0.62]]) {       // legs trail behind her
        point(B(n + "UpLeg"), B(n + "Leg"), down(side * 0.05, trail * 0.5), air); point(B(n + "Leg"), B(n + "Foot"), down(side * 0.03, trail * 1.9), air);
      }
      const L = B("LeftArm"), LF = B("LeftForeArm"), LH = B("LeftHand"), R = B("RightArm"), RF = B("RightForeArm");
      point(L, LF, down(-0.36 - air * 0.3, -0.12)); point(LF, LH, down(-0.10 - air * 0.35, 0.34 - air * 0.4));
      point(R, RF, down(0.34 + air * 0.1, -0.16)); point(RF, muzzle, down(0.12, 0.26 - air * 0.4));
      if (u.aim > 0.001) {
        // the arm comes up first, and then the gun is laid on its mark
        R.getWorldPosition(m); d.copy(u.at).sub(m).normalize().addScaledVector(r, 0.18).addScaledVector(f, -0.12 * u.kick); d.y -= 0.32;
        point(R, RF, d, smooth(u.aim * 1.25));
        breech.getWorldPosition(m); d.copy(u.at).sub(m).normalize(); d.y += 0.1 * u.kick;
        point(RF, muzzle, d, smooth(u.aim));
      }
    };
    return g;
  }

  // ---------- those with skeletons of their own ----------
  // In a bone's own axes +x is the robot's left, +y up, +z the way it faces. Turning about x
  // by a positive angle nods it forward, and swings a hanging leg or arm back.

  function machine(type, color, kit, height) {
    const kind = color + type, { char, glow } = body(kind), g = new THREE.Group(), b = {}, rest = {};
    char.rotation.y = Math.PI;
    char.position.y = type === "k" ? kit.DAIS : kit.STAND[color] + (type === "n" ? 0.012 : 0);
    char.traverse(o => { if (o.isBone) { b[o.name] = o; rest[o.name] = o.position.clone(); } });
    g.add(char);
    const U = g.userData = { type, color, robot: true, skinned: true, height, parts: null, actions: {}, attack: "Slash", state: "Idle", since: 0, jolt: 0, cheer: 0 };
    U.play = name => { if (U.state !== name) { U.state = name; U.since = performance.now(); if (name === "Jump_Full_Long") Sound.jet(0.6); } };
    // struck, it reels; having won, it salutes
    U.playOnce = name => {
      const key = name === "Hit_A" ? "jolt" : name === "Cheer" ? "cheer" : null;
      return key ? Tween.to({ v: 0 }, { v: 1 }, { duration: key === "jolt" ? 480 : 700, easing: "linear", onUpdate: v => { U[key] = v > 0 && v < 1 ? Math.sin(Math.PI * Math.pow(v, key === "jolt" ? 0.45 : 0.7)) : 0; } }) : Tween.wait(350);
    };
    const breathe = lights(U, glow, Math.random() * 6), seed = Math.random() * 20;
    if (color === "b") g.rotation.y = Math.PI;
    if (type === "k") kit.dais(g, color); else kit.addBase(g, color);
    return { g, U, b, rest, char, breathe, seed };
  }

  // The knights: iron horses with jets on their shoulders. They leap on them, over anyone's head.
  function steed(type, color, kit) {
    const { g, U, b, rest, char, breathe, seed } = machine(type, color, kit, 1.16), jets = [];
    for (const [s, n] of [[1, "wingL"], [-1, "wingR"]]) { const j = jet(LIGHT[color], 0.5, 0.17); jets.push(pin(char, b[n], [0.15 * s, 0.155, 0.745], j)); }
    // rear: up on its hind legs · charge: head down, ready to ram · burn: its jets · run: a gallop's stride, turning with `gait`
    const u = U.steed = { rear: 0, charge: 0, burn: 0, run: 0, gait: 0, tuck: 0, pitch: 0 };
    U.muzzle = pin(char, b.head, color === "b" ? [0, -0.485, 1.215] : [0, -0.585, 0.885]);      // where its beam comes from: his horn, her mouth
    U.heart = pin(char, b.body, [0, -0.1, 0.64]);
    U.animate = t => {
      const s = t * 0.001 + seed;
      breathe(s);
      let leap = 0, pitch = u.pitch, tuck = u.tuck, crouch = 0, burn = u.burn;
      if (U.state === "Jump_Full_Long") {
        leap = clamp((performance.now() - U.since) / 620);
        crouch = arch(leap, -0.02, 0.08, 0.08, 0.2) + arch(leap, 0.84, 0.95, 0.95, 1.05);
        tuck = arch(leap, 0.1, 0.4, 0.55, 0.9);
        pitch += -0.42 * Math.cos(Math.PI * leap) * arch(leap, 0.02, 0.2, 0.8, 0.99);
        burn = Math.max(burn, arch(leap, 0.02, 0.12, 0.5, 0.8));
      }
      if (U.state === "Running_A" || U.state === "Walking_A") { u.run += (1 - u.run) * 0.2; u.gait = s * 11; } else if (!U.driven) u.run *= 0.8;
      const idle = 1 - Math.max(clamp(tuck), u.run, u.rear), rear = u.rear + U.cheer * 0.55, jolt = U.jolt;
      // now and then it paws the ground
      const c = (s * 0.21) % 1, paw = idle * (c < 0.14 ? Math.sin(c / 0.14 * Math.PI) * (0.6 + 0.4 * Math.sin(c / 0.14 * Math.PI * 3)) : 0);
      const B = b.body, stride = u.gait;
      B.position.copy(rest.body);
      B.position.y += Math.sin(s * 1.6) * 0.004 * idle - 0.075 * crouch + Math.sin(stride * 2) * 0.016 * u.run - 0.03 * u.charge;
      B.rotation.set(pitch - rear * 0.72 + 0.05 * u.charge + jolt * -0.16 + Math.sin(stride) * 0.05 * u.run, 0, jolt * 0.10);
      if (rear > 0) { B.position.z += -0.15 * rear; B.position.y += 0.105 * rear; }           // it turns about its hind hooves
      b.neck.rotation.set(Math.sin(s * 0.9) * 0.035 * idle + rear * 0.42 + u.charge * 0.55 - tuck * 0.12 - jolt * 0.3, Math.sin(s * 0.43) * 0.12 * idle, 0);
      b.head.rotation.set(Math.sin(s * 0.9 + 0.8) * 0.05 * idle + rear * 0.22 + u.charge * 0.30 - pitch * 0.4, Math.sin(s * 0.43 + 0.5) * 0.12 * idle, 0);
      b.tail.rotation.set(-0.05 + Math.sin(s * 1.1) * 0.05 - tuck * 0.6 - u.run * 0.4 - burn * 0.3, 0, Math.sin(s * 1.7) * 0.13);
      for (const n of ["FL", "FR", "BL", "BR"]) {
        const fr = n[0] === "F", lf = n[1] === "L", w = stride + (fr ? 0 : 2.4) + (lf ? 0 : 0.7), sw = Math.sin(w) * u.run, lift = Math.max(0, Math.cos(w)) * u.run;
        const pw = n === "FR" ? paw : 0;
        let up, lo, ft;
        if (fr) { up = -sw * 0.6 - tuck * 0.95 - rear * (lf ? 0.72 : 1.05) - pw * 0.5 + crouch * 0.42; lo = lift * 0.9 + tuck * 1.45 + rear * (lf ? 1.45 : 1.15) + pw * 0.85 - crouch * 0.75; ft = lift * 0.5 + tuck * 0.5 + rear * 0.5 + pw * 0.3 + crouch * 0.33; }
        else { up = -sw * 0.6 + tuck * 0.55 + rear * 0.72 - crouch * 0.52; lo = lift * 0.7 + tuck * 0.35 + crouch * 0.95; ft = lift * 0.5 + tuck * 0.5 - crouch * 0.43; }
        b["up" + n].rotation.x = up; b["lo" + n].rotation.x = lo; b["ft" + n].rotation.x = ft;
      }
      const open = Math.max(burn, tuck * 0.7);
      b.wingL.rotation.set(open * 0.30, 0, open * 0.34); b.wingR.rotation.set(open * 0.30, 0, -open * 0.34);
      for (const j of jets) j.power(burn * (0.92 + 0.08 * Math.sin(s * 47)), s);
    };
    U.animate(performance.now());
    return g;
  }

  // How fast it is going, in its own axes, smoothed: machines lean the way they go.
  function drift(g) {
    const was = g.position.clone(), v = new THREE.Vector3(), lean = new THREE.Vector3();
    lean.on = 0;                                                                  // how far it went forward since last time
    return dt => {
      v.subVectors(g.position, was); was.copy(g.position);
      if (v.length() / dt > 14) v.set(0, 0, 0);                                   // (set down somewhere else)
      v.applyAxisAngle(THREE.Object3D.DefaultUp, -g.rotation.y);
      lean.on = -v.z;
      lean.lerp(v.divideScalar(dt), Math.min(1, dt * 7));
      return lean;
    };
  }
  const mark = new THREE.Vector3(), turned = new THREE.Vector3();
  // the turn about its own x that points something at `at` (on the board) from a bone
  function pitchTo(bone, at, g) {
    bone.getWorldPosition(mark);
    turned.copy(at); if (g.parent) g.parent.localToWorld(turned);
    turned.sub(mark);
    return Math.atan2(-turned.y, Math.max(0.05, Math.hypot(turned.x, turned.z)));
  }

  // The pawns: the Rover balances on its one wheel, the Zapper runs on treads.
  // aim (0 to 1) levels both arms at `at` (on the board); kickL and kickR throw them back.
  function roller(type, color, kit) {
    const { g, U, b, rest, char, breathe, seed } = machine(type, color, kit, 0.95), w = color === "w", R = w ? 0.165 : 0.078, go = drift(g);
    U.glide = true;
    const u = U.arms = { aim: 0, kickL: 0, kickR: 0, brace: 0, at: new THREE.Vector3() };
    const wheels = Object.values(b).filter(o => /^wh/.test(o.name));
    U.muzzles = [["L", 1], ["R", -1]].map(([n, s]) => pin(char, b["gun" + n], [0.19 * s, w ? -0.236 : -0.235, 0.5]));
    let before = performance.now(), roll = 0, look = 0, tip = 0, wait = 0, to = [0, 0];
    U.animate = t => {
      const s = t * 0.001 + seed, dt = Math.max(0.004, Math.min(0.05, (t - before) / 1000));
      before = t;
      breathe(s);
      const v = go(dt), calm = 1 - Math.min(1, v.length() / 1.2), jolt = U.jolt, cheer = U.cheer, hold = Math.max(u.aim, u.brace);
      // on one wheel it is never quite still: it rolls a little to and fro beneath itself
      const sway = w ? (Math.sin(s * 1.7) * 0.6 + Math.sin(s * 2.9 + 1) * 0.4) * 0.028 * calm * (1 - 0.8 * hold) : 0;
      roll += v.on / R;
      for (const q of wheels) q.rotation.x = roll + sway * 2.2;
      if (w) b.wheel.position.z = rest.wheel.z + sway * 0.45;
      const B = b.body;
      B.position.copy(rest.body);
      B.position.y += Math.sin(s * 2.1) * 0.003 + (w ? 0 : Math.sin(roll * 2.0) * 0.004 * (1 - calm)) + 0.02 * cheer;
      B.rotation.set(THREE.MathUtils.clamp(-v.z * 0.11, -0.3, 0.3) - sway * 1.3 - jolt * (w ? 0.34 : 0.22) - 0.05 * u.aim + 0.10 * u.brace, 0, THREE.MathUtils.clamp(-v.x * 0.08, -0.2, 0.2) + (w ? Math.sin(s * 1.1) * 0.014 * calm : 0));
      // it looks about: a quick turn of the head, then a long look, sometimes with a tilt
      if (s > wait) { wait = s + 1.2 + Math.random() * 3.2; to = [Math.random() < 0.4 ? 0 : (Math.random() - 0.5) * 1.1, Math.random() < 0.6 ? 0 : (Math.random() - 0.5) * 0.36]; }
      const free = calm * (1 - hold), k = Math.min(1, dt * 9);
      look += (to[0] * free - look) * k; tip += (to[1] * free - tip) * k;
      b.head.rotation.set(0.04 * Math.sin(s * 0.9) * free + v.z * 0.05 + sway - jolt * 0.35 + cheer * Math.sin(cheer * 9) * 0.12, look + cheer * Math.sin(s * 14) * 0.25, tip + jolt * 0.2);
      for (const [n, q] of [["L", 1], ["R", -1]]) {
        const A = b["arm" + n], G = b["gun" + n], easy = 0.34 + 0.07 * Math.sin(s * 1.3 + q) - 0.25 * (1 - calm);
        A.rotation.set((1 - u.aim) * easy * 0.4 - cheer * 0.9 + jolt * 0.5, 0, q * (0.06 * Math.sin(s * 1.1) * free + 0.35 * cheer));
        G.rotation.x = (1 - u.aim) * easy * 0.6 - cheer * 0.5;
        const back = n === "L" ? u.kickL : u.kickR;
        G.position.copy(rest["gun" + n]); G.position.z -= back * 0.055;
        if (u.aim > 0.001) { g.updateMatrixWorld(true); G.rotation.x += (pitchTo(G, u.at, g) - B.rotation.x - A.rotation.x - back * 0.16) * u.aim; }
      }
    };
    U.animate(performance.now());
    return g;
  }

  // The bishops: drones, held off the ground by an engine. They glide.
  function hoverer(type, color, kit) {
    const { g, U, b, rest, char, breathe, seed } = machine(type, color, kit, 1.36), w = color === "w", go = drift(g);
    const under = pin(char, b.body, [0, 0, 0.392], jet(LIGHT[color], 0.36, 0.30));
    under.rotation.x = -Math.PI / 2;
    U.glide = true;
    U.lens = pin(char, b.eye, [0, -0.24, 0.8]);
    // watch: how surely its eye is on `at` (on the board) · rise: how far it has climbed · open: its panels turned to the sky
    const X = U.drone = { watch: 0, rise: 0, open: 0, at: new THREE.Vector3() };
    // the Hornet's own: out, how far each of the six has gone from it to its prey; dart, how far in it has dived
    const swarm = [0, 1, 2, 3, 4, 5].map(i => b["star" + i]).filter(Boolean);
    if (swarm.length) Object.assign(X, { out: 0, dart: [0, 0, 0, 0, 0, 0], tall: 1, wide: 0.55, span: 0.24 }), U.swarm = swarm;
    const here = new THREE.Vector3(), there = new THREE.Vector3(), face = new THREE.Quaternion(), ahead = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
    let before = performance.now(), look = 0, nod = 0, wait = 0, to = [0, 0];
    U.animate = t => {
      const s = t * 0.001 + seed, dt = Math.max(0.004, Math.min(0.05, (t - before) / 1000));
      before = t;
      breathe(s);
      const lean = go(dt), speed = Math.min(1, lean.length() / 3), jolt = U.jolt, cheer = U.cheer, B = b.body;
      B.position.copy(rest.body);
      B.position.y += Math.sin(s * 1.5) * 0.016 + 0.04 * speed + 0.16 * X.rise + 0.05 * cheer;
      if (!w) { B.position.x += Math.sin(s * 5.3) * 0.004; B.position.y += Math.sin(s * 7.1) * 0.003; }      // it is never as still as the satellite
      B.rotation.set(-lean.z * 0.10 - jolt * 0.26, (w ? Math.sin(s * 0.31) * 0.10 : 0) * (1 - X.watch) + cheer * Math.sin(cheer * 3) * 0.6, -lean.x * 0.10 + Math.sin(s * 1.1) * 0.016 + jolt * 0.12);
      if (s > wait) { wait = s + 0.9 + Math.random() * 2.8; to = [(Math.random() - 0.5) * 0.36, (Math.random() - 0.4) * 0.3]; }
      const k = Math.min(1, dt * 11);
      look += (to[0] * (1 - X.watch) - look) * k; nod += (to[1] * (1 - X.watch) - nod) * k;
      b.eye.rotation.set(nod, look, 0);
      if (X.watch > 0.001) { g.updateMatrixWorld(true); b.eye.rotation.x += THREE.MathUtils.clamp(pitchTo(b.eye, X.at, g) - B.rotation.x, -0.5, 0.5) * X.watch; }
      for (const [n, q] of [["L", 1], ["R", -1]]) {
        const W = b["wing" + n];
        if (w) W.rotation.set(1.12 + Math.sin(s * 0.4) * 0.08 + 0.45 * X.open + lean.z * 0.05, 0, q * 0.10 * Math.sin(s * 0.9) * (1 - X.open));      // turned to the light
        else { const hum = Math.sin(s * 58 + (q > 0 ? 0 : 0.5)); W.rotation.set(hum * 0.10, q * (0.10 + 0.25 * speed), q * (hum * 0.20 + 0.08)); }
      }
      swarm.forEach((st, i) => {
        // they circle it; and then they circle somebody else
        const a = s * 0.9 + i * Math.PI / 3, up = i % 2 ? 1 : -1;
        here.set(Math.cos(a) * 0.345, 0.80 + up * 0.10 + Math.sin(s * 2.1 + i * 1.7) * 0.04, Math.sin(a) * 0.345);
        ahead.set(-Math.sin(a), 0, Math.cos(a));
        if (X.out > 0) {
          const o = smooth(clamp(X.out * 1.5 - i * 0.1)), c = s * 3.4 + i * Math.PI / 3, r = X.wide * (1 - 0.68 * X.dart[i]);
          there.set(X.at.x + Math.cos(c) * r, X.at.y + X.tall * (0.10 + up * X.span * (1 - X.dart[i])) + Math.sin(s * 4.7 + i * 2.1) * 0.04, X.at.z + Math.sin(c) * r);
          if (g.parent) g.parent.localToWorld(there);
          char.worldToLocal(there);
          mark.copy(X.at); if (g.parent) g.parent.localToWorld(mark); char.worldToLocal(mark);
          here.lerp(there, o); here.y += Math.sin(Math.PI * o) * 0.28;
          ahead.lerp(mark.sub(there).normalize(), o);
        }
        st.position.copy(here);
        st.quaternion.copy(face.setFromUnitVectors(Z, ahead.normalize()));
        st.rotateZ(Math.sin(s * 41 + i * 2) * 0.16);
      });
      under.power(0.70 + 0.2 * speed + 0.25 * X.rise + 0.05 * Math.sin(s * 31), s);
    };
    U.animate(performance.now());
    return g;
  }

  // The rooks: castles on treads, whose towers turn.
  // aim (0 to 1) brings the tower round and lays its arms on `at` (on the board); kickL and kickR throw a
  // cannon back in its housing; outL and outR drive a fist forward (1), or draw it in (-1).
  function fortress(type, color, kit) {
    const { g, U, b, rest, char, breathe, seed } = machine(type, color, kit, 1.12), w = color === "w", go = drift(g);
    U.heavy = U.glide = U.rolls = true;
    const u = U.fort = { aim: 0, kickL: 0, kickR: 0, outL: 0, outR: 0, rock: 0, at: new THREE.Vector3() };
    const wheels = Object.values(b).filter(o => /^wh/.test(o.name)).map(o => [o, o.name[2] === "L" ? 1 : -1]);
    U.muzzles = [["L", 1], ["R", -1]].map(([n, s]) => pin(char, b["ram" + n], [0.318 * s, w ? -0.415 : -0.405, 0.64]));
    let before = performance.now(), yaw = g.rotation.y, roll = 0, spin = 0, look = 0, wait = 0, to = 0, speed = 0, push = 0;
    U.animate = t => {
      const s = t * 0.001 + seed, dt = Math.max(0.004, Math.min(0.05, (t - before) / 1000));
      before = t;
      breathe(s);
      const v = go(dt), jolt = U.jolt, cheer = U.cheer;
      let round = g.rotation.y - yaw; yaw = g.rotation.y;
      if (Math.abs(round) > 0.6) round = 0;                                       // (set down facing another way)
      roll += v.on / 0.092; spin += round * 0.262 / 0.092;                        // turning, one tread goes forward and the other back
      for (const [q, side] of wheels) q.rotation.x = roll - spin * side;
      push += ((-v.z - speed) / dt * 0.02 - push) * Math.min(1, dt * 8); speed = -v.z;        // it squats as it pulls away, and dips as it stops
      const busy = Math.min(1, Math.abs(speed) + Math.abs(round) / dt), H = b.hull;
      H.position.copy(rest.hull);
      H.position.y += Math.sin(s * 23) * 0.0012 + Math.sin(roll * 1.7) * 0.005 * busy - 0.012 * jolt;       // its engine is never still
      H.rotation.set(THREE.MathUtils.clamp(-push, -0.07, 0.07) - 0.10 * jolt - 0.09 * u.rock, 0, Math.sin(roll * 0.9) * 0.008 * busy + 0.04 * jolt);
      if (s > wait) { wait = s + 2.4 + Math.random() * 4; to = Math.random() < 0.45 ? 0 : (Math.random() - 0.5) * 0.7; }
      const free = (1 - u.aim) * (1 - busy);
      look += THREE.MathUtils.clamp(to * free - look, -dt * 0.55, dt * 0.55);     // the tower comes round at its own steady pace
      b.tower.rotation.set(0, look * (1 - u.aim) + cheer * Math.sin(cheer * 6) * 0.35, 0);
      for (const [n, q] of [["L", 1], ["R", -1]]) {
        const G = b["gun" + n], M = b["ram" + n], kick = n === "L" ? u.kickL : u.kickR, out = n === "L" ? u.outL : u.outR;
        G.rotation.x = (1 - u.aim) * (0.05 + 0.03 * Math.sin(s * 0.8 + q)) - cheer * 0.75 + jolt * 0.12;
        M.position.copy(rest["ram" + n]); M.position.z += -0.10 * kick + (out < 0 ? 0.075 : 0.22) * out;
        if (u.aim > 0.001) { g.updateMatrixWorld(true); G.rotation.x += (pitchTo(G, u.at, g) - H.rotation.x) * u.aim; }
      }
    };
    U.animate(performance.now());
    return g;
  }

  // ---------- the kings ----------
  // Their feet stay where they are put: each leg is bent to reach its own spot on the
  // ground, whatever the body above it does. `foot` is that spot, from the piece's middle.
  const AX = new THREE.Vector3(), AY = new THREE.Vector3(), AQ = new THREE.Quaternion();
  function leg(body, up, lo, rest, end, flat) {
    const hip = rest[up.name], A = rest[lo.name].clone(), B = end.clone(), n = A.clone().cross(B).normalize(), a = A.length(), l = B.length(), open = A.angleTo(B);
    return foot => {
      // from the hip, as the body sees it
      AX.copy(foot).sub(body.position).applyQuaternion(AQ.copy(body.quaternion).invert()).sub(hip);
      const far = Math.max(Math.abs(a - l) + 0.01, Math.min(a + l - 0.002, AX.length()));
      lo.quaternion.setFromAxisAngle(n, Math.acos(clamp2((far * far - a * a - l * l) / (2 * a * l))) - open);
      AY.copy(B).applyQuaternion(lo.quaternion).add(A).normalize();
      up.quaternion.setFromUnitVectors(AY, AX.normalize());
      if (flat) flat.quaternion.copy(body.quaternion).multiply(up.quaternion).multiply(lo.quaternion).invert();       // the sole stays level
    };
  }
  const clamp2 = x => Math.max(-1, Math.min(1, x));
  // how it steps: which way (in the bones' axes), and how far through a stride
  function strides(g, reach) {
    const go = drift(g), way = new THREE.Vector2(0, 1), out = { amp: 0, turn: 0, way, lean: null };
    let was = g.position.clone();
    return dt => {
      const v = out.lean = go(dt), far = Math.min(0.3, Math.hypot(g.position.x - was.x, g.position.z - was.z)), speed = Math.hypot(v.x, v.z);
      was.copy(g.position);
      if (speed > 0.15) way.set(-v.x / speed, -v.z / speed);
      out.amp += (Math.min(1, speed / 0.7) - out.amp) * Math.min(1, dt * 12);
      out.turn += far * Math.PI * 2 / (4 * reach);
      return out;
    };
  }

  // What both kings share: a floating crown, and what their attack asks of them.
  // arms: 0 at rest, 1 raised · bend: + forward · squat: how far they sink · rear: the throne on its hind legs · might: light gathering in the crown
  function monarch(type, color, kit, height) {
    const m = machine(type, color, kit, height), U = m.U, motes = kit.motes(m.g, color === "w" ? 0x8fd0ff : 0xff5a30);
    U.glide = true; U.pace = 780;
    const k = U.king = { arms: 0, bend: 0, squat: 0, rear: 0, might: 0, slam: 0 };
    let spin = 0, last = performance.now();
    const crown = (s, t) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      spin += dt * (0.35 + 5 * k.might);
      m.b.crown.position.copy(m.rest.crown); m.b.crown.position.y += Math.sin(s * 1.3) * 0.007 + 0.05 * k.might + 0.03 * U.cheer;
      m.b.crown.rotation.set(Math.sin(s * 0.9) * 0.03 - 0.25 * U.jolt, spin, Math.cos(s * 0.7) * 0.03);
      motes(s);
    };
    return { ...m, k, crown };
  }

  // The Golden King: a colossus of armour. He is slow, and the ground knows it.
  function colossus(type, color, kit) {
    const { g, U, b, rest, char, breathe, seed, k, crown } = monarch(type, color, kit, 1.45), step = strides(g, 0.12);
    const feet = [["L", 1, 0], ["R", -1, Math.PI]].map(([n, q, off]) => {
      const home = rest.hips.clone().add(rest["up" + n]).add(rest["lo" + n]).add(rest["ft" + n]);
      return { n, q, off, home, at: home.clone(), put: leg(b.hips, b["up" + n], b["lo" + n], rest, rest["ft" + n], b["ft" + n]) };
    });
    U.fists = [["L", 1], ["R", -1]].map(([n, s]) => pin(char, b["fore" + n], [0.372 * s, -0.03, 0.36]));
    let before = performance.now(), look = 0, wait = 0, to = 0;
    U.animate = t => {
      const s = t * 0.001 + seed, dt = Math.max(0.004, Math.min(0.05, (t - before) / 1000));
      before = t;
      breathe(s); crown(s, t);
      const st = step(dt), a = st.amp, jolt = U.jolt, cheer = U.cheer, still = 1 - a, side = Math.sin(st.turn), H = b.hips, T = b.torso;
      H.position.copy(rest.hips);
      H.position.y += Math.sin(s * 1.3) * 0.004 * still - 0.012 * a + Math.abs(side) * 0.016 * a - 0.13 * k.squat;
      H.position.x += Math.cos(st.turn) * 0.022 * a; H.position.z += -0.04 * k.squat - 0.02 * jolt;
      H.rotation.set(0.10 * k.squat, side * 0.10 * a, Math.cos(st.turn) * 0.035 * a);
      for (const f of feet) {
        const w = st.turn + f.off, on = Math.sin(w) * 0.12 * a, up = Math.max(0, Math.cos(w)) * 0.085 * a;
        f.at.copy(f.home); f.at.x += st.way.x * on * 0.8 + f.q * 0.03 * k.squat; f.at.z += st.way.y * on; f.at.y += up;
        f.put(f.at);
      }
      const breath = Math.sin(s * 1.3) * 0.012 * still;
      T.rotation.set(k.bend + 0.04 * a - 0.20 * jolt + breath, -side * 0.16 * a + Math.sin(s * 0.33) * 0.05 * still * (1 - k.arms), 0.05 * jolt);
      if (s > wait) { wait = s + 1.8 + Math.random() * 3.5; to = Math.random() < 0.4 ? 0 : (Math.random() - 0.5) * 0.9; }
      look += (to * still * (1 - k.arms) - look) * Math.min(1, dt * 4);
      b.head.rotation.set(-k.bend * 0.45 - 0.25 * jolt, look, 0);
      for (const f of feet) {
        const A = b["arm" + f.n], F = b["fore" + f.n], sw = Math.sin(st.turn + f.off + Math.PI) * a, up = Math.max(k.arms, cheer * (f.n === "R" ? 0.95 : 0));
        A.rotation.set(-2.75 * up - 0.30 * sw - 0.10 - k.slam * 0.95 + 0.3 * jolt, 0, f.q * (0.09 + breath * 1.5 - 0.10 * up - 0.12 * k.slam));
        F.rotation.set(-0.30 - 0.45 * up + 0.22 * k.slam - 0.15 * a, 0, -f.q * (0.05 + 0.30 * up + 0.10 * k.slam));
      }
      b.mantle.rotation.set(0.03 + Math.sin(s * 1.1) * 0.012 + 0.10 * a + Math.sin(st.turn * 2) * 0.02 * a - 0.08 * jolt, 0, -Math.cos(st.turn) * 0.03 * a);
    };
    U.animate(performance.now());
    return g;
  }

  // The Overlord: a throne on four legs. They go in pairs, corner by corner.
  function throne(type, color, kit) {
    const { g, U, b, rest, char, breathe, seed, k, crown } = monarch(type, color, kit, 1.45), step = strides(g, 0.105);
    const feet = [["FL", 1, 1, 0], ["BR", -1, -1, 0.35], ["FR", -1, 1, Math.PI], ["BL", 1, -1, Math.PI + 0.35]].map(([n, x, z, off]) => {
      const home = new THREE.Vector3(0.292 * x, 0, 0.290 * z), end = home.clone().sub(rest.body).sub(rest["up" + n]).sub(rest["lo" + n]);
      return { n, x, z, off, home, at: home.clone(), put: leg(b.body, b["up" + n], b["lo" + n], rest, end) };
    });
    U.fists = [["FL", 1], ["FR", -1]].map(([n, x]) => pin(char, b["lo" + n], [0.292 * x, -0.29, 0.03]));
    let before = performance.now(), look = 0, nod = 0, wait = 0, to = [0, 0];
    U.animate = t => {
      const s = t * 0.001 + seed, dt = Math.max(0.004, Math.min(0.05, (t - before) / 1000));
      before = t;
      breathe(s); crown(s, t);
      const st = step(dt), a = st.amp, jolt = U.jolt, cheer = U.cheer, still = 1 - a, B = b.body, rear = k.rear + cheer * 0.28;
      B.position.copy(rest.body);
      B.position.y += Math.sin(s * 1.2) * 0.006 * still + Math.sin(st.turn * 2) * 0.012 * a - 0.10 * k.squat + 0.10 * rear - 0.02 * jolt;
      B.position.z += -0.10 * rear - 0.04 * k.squat - 0.03 * jolt;
      B.rotation.set(-0.50 * rear + k.bend - 0.14 * jolt, Math.sin(s * 0.4) * 0.02 * still, Math.sin(st.turn) * 0.025 * a + Math.sin(s * 0.7) * 0.006);
      for (const f of feet) {
        const w = st.turn + f.off, on = Math.sin(w) * 0.105 * a, up = Math.max(0, Math.cos(w)) * 0.095 * a, high = f.z > 0 ? rear : 0;
        f.at.copy(f.home); f.at.x += st.way.x * on - f.x * 0.03 * high; f.at.z += st.way.y * on + 0.10 * high; f.at.y += up + high * (0.46 + 0.02 * Math.sin(s * 9 + f.x));
        // now and then a claw taps the stone
        const c = (s * 0.17 + (f.x > 0 ? 0 : 0.5)) % 1;
        if (f.z > 0 && c < 0.10) f.at.y += Math.abs(Math.sin(c / 0.10 * Math.PI * 2)) * 0.022 * still * (1 - Math.min(1, k.rear + k.squat));
        f.put(f.at);
      }
      b.torso.rotation.set(0.02 * Math.sin(s * 1.2) + 0.06 * a - k.bend * 0.3 + 0.10 * rear - 0.10 * k.arms, look * 0.25, 0);
      if (s > wait) { wait = s + 1.6 + Math.random() * 3.2; to = [Math.random() < 0.35 ? 0 : (Math.random() - 0.5) * 1.0, (Math.random() - 0.4) * 0.18]; }
      const q = Math.min(1, dt * 4), free = still * (1 - k.arms);
      look += (to[0] * free - look) * q; nod += (to[1] * free - nod) * q;
      b.head.rotation.set(nod + 0.35 * rear - k.bend * 0.5 - 0.2 * jolt, look, 0);
      // his hands lie on the arms of his throne, until he raises them
      for (const [n, x, off] of [["L", 1, 0], ["R", -1, 1.4]]) {
        const up = Math.max(k.arms, cheer * (n === "R" ? 0.9 : 0)), tap = Math.max(0, Math.sin(s * 5 + off)) * (Math.sin(s * 0.6 + off) > 0.75 ? 0.05 : 0) * free;
        b["arm" + n].rotation.set(-1.75 * up - 0.02 * Math.sin(s * 1.2), 0, x * 0.55 * up);
        b["fore" + n].rotation.set(-tap - 0.55 * up, 0, -x * 0.10 * up);
      }
    };
    U.animate(performance.now());
    return g;
  }

  function build(type, color, kit) {
    if (!src[color + type]) return null;
    return type === "p" ? roller(type, color, kit) : type === "n" ? steed(type, color, kit) : type === "b" ? hoverer(type, color, kit) : type === "r" ? fortress(type, color, kit)
      : type === "q" ? person(type, color, kit) : color === "w" ? colossus(type, color, kit) : throne(type, color, kit);
  }

  return { build, src, jet, LIGHT };
})();
