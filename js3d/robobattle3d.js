"use strict";

/*
 * robobattle3d.js — how the robots fight. Battle3D sets the scene and calls
 * `strike`; it lends its own timing (`T`), which knows when a battle is skipped.
 * Everybody has a weapon of their own: only the queens have the great laser.
 */
const RoboBattle3D = (() => {

  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), rnd = (a, b) => a + Math.random() * (b - a);
  const where = (o, v = V()) => o.getWorldPosition(v).sub(Board3D.scene.position);
  const REACH = { wn: 2.1, bn: 2.3, wb: 2.4, bb: 2.4, wp: 1.3, bp: 0.85, wr: 2.3, br: 1.1, wq: 2.6, bq: 2.6, k: 1.42 };
  // how far back the camera stands, and how high it looks
  const VIEW = { n: [1.0, 0.85], b: [0.5, 0.82], r: [0.75, 0.7], q: [0.45, 0.78], p: [0, 0.55], k: [0.35, 0.68] };
  const reach = (type, color) => REACH[color + type] || REACH[type];
  const view = type => VIEW[type];

  // the metal gives: sparks, a spurt of fire, smoke, and a light that dies away
  function burst(at, dir, { n = 40, hex = 0xffb45a, big = 1, blaze = true, heat = 0xff7a28, thick = 1, rich = false } = {}) {
    const back = dir.clone().multiplyScalar(-0.5).add(UP.clone().multiplyScalar(0.5));
    RoboFX3D.sparks(at, n, { dir: back, wide: 1.1, speed: 3.4 * big, hex, life: 0.6 });
    if (blaze) RoboFX3D[rich ? "blaze" : "fire"](at, Math.round(7 * big), { size: 0.36 * big, speed: 1.1, hex: heat, dense: thick });
    RoboFX3D.smoke(at, Math.round(4 * big), { size: 0.34 * big, wide: rich ? 0.4 * big : 0.12, dense: rich ? 0.35 : 0.8 });
  }

  // How hard each attack lands follows what the piece is worth: a pawn 1, a knight or a
  // bishop 3, a rook 5, a queen 9. (A king stands between the knights and the rooks, and his
  // shockwave shakes the board more than its share: he is the king.)

  // the end of a great attack: it goes up twice, throws molten metal, and raises the dust
  function blast(at, dir, k, T, { heat = 0xff6a18, molten = 0xff7a28, hex = 0xffb45a } = {}) {
    Sound.blast(k);
    if (T.skipped) return;
    burst(at, dir, { n: Math.round(46 * k), big: 1.1 * k, heat, hex, rich: true });
    RoboFX3D.sparks(at, Math.round(13 * k), { dir: UP, wide: 1.2, speed: 2.9 + 1.1 * k, hex: molten, life: 1.0, size: 0.034 });
    const low = at.clone().setY(0.1);
    RoboFX3D.smoke(low, Math.round(4 * k), { hex: 0x5d564c, size: 0.42 * k, speed: 0.9 * k, wide: 0.3, dense: 0.5 });
    T.pause(120).then(() => {
      if (T.skipped) return;
      const up = at.clone().addScaledVector(UP, 0.12 * k).addScaledVector(dir, 0.1 * k);
      RoboFX3D.blaze(up, Math.round(7 * k), { dir: UP, size: 0.44 * k, speed: 0.95 * k, life: 0.62, wide: 0.13 * k, hex: heat });
      RoboFX3D.sparks(up, Math.round(16 * k), { dir: UP, wide: 1.3, speed: 3.6, life: 0.7 });
      return T.pause(260).then(() => { if (!T.skipped) RoboFX3D.smoke(up.addScaledVector(UP, 0.22 * k), Math.round(5 * k), { dir: UP, size: 0.46 * k, speed: 0.6, wide: 0.28 * k, dense: 0.6 }); });       // the smoke comes after the fire
    });
  }
  // flames streaming off something as it flies
  function trail(o, dir, hex, n, { size = 0.24, speed = 0.7, life = 0.3, wide = 0.05, dense = 1 } = {}) {
    if (o.isObject3D) o = where(o);
    RoboFX3D.flame(o, n, { dir, hex, size, speed, life, wide, dense });
  }
  // The laser's last act: what it has struck glows from within, rises off its base, and trembles.
  async function overload(def, T, onUpdate) {
    const body = def.children.filter(o => { let skin = false; o.traverse(q => { skin = skin || q.isSkinnedMesh; }); return skin; }).map(o => [o, o.position.clone()]), heat = RoboFX3D.furnace(def);
    await T.tw({ t: 0 }, { t: 1 }, { duration: 520, easing: "linear", onUpdate: t => {
      if (T.skipped) return;
      const up = 0.30 * (1 - Math.pow(1 - t, 3)), shiver = 0.012 * t;
      for (const [o, at] of body) o.position.set(at.x + rnd(-shiver, shiver), at.y + up, at.z + rnd(-shiver, shiver));
      heat.set(0.25 + 0.75 * t);
      onUpdate(t, up);
    } });
    return heat;
  }
  // the pieces standing near lean away from it, and rock back upright
  function rattle(at, far, k, T, ...but) {
    if (T.skipped) return;
    for (const p of Board3D.piecesGroup.children) {
      const x = p.position.x - at.x, z = p.position.z - at.z, d = Math.hypot(x, z);
      if (but.includes(p) || !p.visible || d > far || d < 0.3 || Math.abs(p.position.y) > 0.001) continue;
      const lean = 0.2 * k * (1 - d / far), order = p.rotation.order;
      T.pause(d * 55).then(() => {
        if (T.skipped) return;
        const yaw = p.rotation.y;
        p.rotation.set(0, yaw, 0, "XZY");           // so that x and z lean it on the board, whichever way it faces
        T.tw({ v: 0 }, { v: 1 }, { duration: 950, easing: "linear", onUpdate: v => {
          const a = v < 1 ? lean * Math.exp(-3.4 * v) * Math.sin(v * 15.7) : 0;
          p.rotation.x = z / d * a; p.rotation.z = -x / d * a; p.position.y = Math.abs(a) * 0.36;
          if (v >= 1) p.rotation.set(0, p.rotation.y, 0, order);
        } });
      });
    }
  }

  // ---------- the queens' laser ----------
  // The greatest attack on the board. She lifts off and levels her gun arm, and light streams
  // into it from all around; it burns a line along the board to her prey, cuts across it from
  // low to high, and the whole thing goes up.
  async function laser(atk, def, dir, T) {
    const RUN = 0.34, CUT = 0.95, FIRE = RUN + CUT, GATHER = 900;
    const queen = def.userData.type === "q", U = atk.userData, u = U.spell, hex = U.color === "w" ? 0x3f9dff : 0xff2a12;
    const mid = T.hitPoint(def), tall = def.userData.height || 1, side = V(-dir.z, 0, dir.x), muzzle = V(), hit = V(), aim = V(), day = { k: 1 }, home = atk.position.clone();
    const light = Board3D.glow(hex, 0, 8), beam = T.skipped ? null : RoboFX3D.beam(hex, 2.3);
    const near = home.clone().addScaledVector(dir, 1.0).setY(0.03), foot = def.position.clone().addScaledVector(dir, -0.44).setY(0.05);
    // where the beam strikes: along the board, up on to its prey, and across it
    const cut = (t, v) => v.copy(mid).addScaledVector(dir, -0.13).addScaledVector(side, 0.17 - 0.34 * t).setY(mid.y + tall * (queen ? -0.22 + 0.24 * t : -0.20 + 0.40 * t));
    const strikes = (t, v) => {
      if (t < RUN) return v.copy(near).lerp(foot, t / RUN);
      const go = (t - RUN) / CUT, e = Math.min(1, Math.max(0, (go - 0.1) / 0.8));
      cut(e * e * (3 - 2 * e), v);
      return go < 0.1 ? v.lerp(foot, 1 - go / 0.1) : v;
    };
    const settle = () => Promise.all([
      T.tw(u, { aim: 0, kick: 0 }, { duration: 480, easing: "inOut" }), T.tw(u, { hover: 0 }, { duration: 620, easing: "inOut" }), T.tw(U, { surge: 0 }, { duration: 500 }),
      T.tw(atk.position, { x: home.x, z: home.z }, { duration: 560, easing: "inOut" }),
      T.tw(day, { k: 1 }, { duration: 420, easing: "out", onUpdate: () => Gfx3D.setDim(day.k) }),
    ]);
    try {
      u.at.copy(near);
      Sound.servo(0.45);
      if (!T.skipped) Board3D.scene.add(light);
      T.tw(u, { hover: 0.6 }, { duration: 620, easing: "inOut" });
      await T.tw(u, { aim: 1 }, { duration: 460, easing: "inOut" });
      // light streams in, from far and near
      Sound.laserCharge(GATHER / 1000);
      const s = { t: 0 };
      T.tw(U, { surge: 1 }, { duration: GATHER, easing: "in" });
      await T.tw(s, { t: 1 }, { duration: GATHER, easing: "linear", onUpdate: () => {
        if (T.skipped) return;
        where(U.muzzle, muzzle);
        RoboFX3D.draw(muzzle, hex, 0.34);
        for (let i = 0; i < 4; i++) RoboFX3D.draw(muzzle, hex, 1.4 - 0.5 * s.t, 0.024);
        beam.set(muzzle, near, s.t > 0.35 ? 0.05 + 0.02 * Math.sin(s.t * 60) : 0, 0.15 + 1.0 * s.t * s.t, 0.08 * s.t);
        light.position.copy(muzzle); light.intensity = 3.6 * s.t * s.t;
        Gfx3D.setDim(day.k = 1 - 0.3 * s.t);
        if (s.t > 0.5) Board3D.shake(0.02 * s.t);
      } });
      await T.pause(70);
      // and pours out
      Sound.laserFire(FIRE);
      Board3D.shake(0.3);
      if (!T.skipped) RoboFX3D.scar(near, foot, RUN, hex);
      const f = { t: 0 }; let struck = false, last = 0;
      T.tw(u, { kick: 1 }, { duration: 70, easing: "out" }).then(() => T.tw(u, { kick: 0.45 }, { duration: 500, easing: "out" }));
      T.tw(atk.position, { x: home.x - dir.x * 0.14, z: home.z - dir.z * 0.14 }, { duration: 420, easing: "out" });         // it pushes her back
      await T.tw(f, { t: 1 }, { duration: FIRE * 1000, easing: "linear", onUpdate: () => {
        if (T.skipped) return;
        const t = f.t * FIRE, swell = Math.max(0, (f.t - 0.84) / 0.16);
        strikes(t, hit); u.at.copy(hit); where(U.muzzle, muzzle);
        const p = Math.min(1, t / 0.05) * rnd(0.92, 1) * (1 + 0.45 * swell * swell);         // it swells at the last
        beam.set(muzzle, hit, p, p, p);
        light.position.copy(hit).addScaledVector(dir, -0.3).setY(Math.max(0.75, hit.y)); light.intensity = (struck ? 4.5 : 2.6) * p * rnd(0.85, 1);
        Board3D.shake(0.03 + 0.05 * swell);
        if (!struck && t >= RUN) { struck = true; Board3D.shake(0.3); T.clip(def, "Hit_A"); T.charred(def, CUT * 1000, 0x14100e, 0xff5a1a); }
        if (t - last > 0.022) {
          last = t;
          if (struck) aim.copy(dir).multiplyScalar(-0.8).add(UP).addScaledVector(side, 0.4); else aim.copy(UP).addScaledVector(dir, 0.5);
          RoboFX3D.sparks(hit, struck ? 5 : 7, { dir: aim, wide: 0.8, speed: 3.6, hex: 0xffc27a, life: 0.5, size: 0.017 });
          if (struck) RoboFX3D.ember(hit, 0.7);           // the cut stays red-hot behind it
          if (Math.random() < 0.4) RoboFX3D.smoke(hit, 1, { size: 0.26, speed: 0.6 });
        }
      } });
      let heat = null;
      if (!queen && !T.skipped) {                            // (never somebody with a face)
        Sound.gather(0.52);
        const c = mid.clone();
        heat = await overload(def, T, (t, up) => {
          c.copy(mid).addScaledVector(UP, up);
          beam.set(muzzle, c, 0, 0, 0.35 + 0.9 * t * t);
          for (let i = 0; i < 3; i++) RoboFX3D.draw(c, hex, 1.0 - 0.3 * t, 0.022);
          if (Math.random() < 0.5) RoboFX3D.sparks(c, 3, { wide: 1, speed: 2.4, hex: 0xcfe0ff, life: 0.3 });
          light.position.copy(c).addScaledVector(dir, -0.3); light.intensity = 3 + 4 * t * t;
          Board3D.shake(0.02 + 0.05 * t);
        });
        mid.copy(c);
      }
      if (beam) beam.end();
      blast(mid, dir, queen ? 1.35 : 1.8, T);
      rattle(def.position, 3.3, 1.1, T, atk, def);
      Board3D.shake(0.6);
      const glow = { k: 6.5 };
      T.tw(glow, { k: 0 }, { duration: 750, easing: "out", onUpdate: () => { if (!T.skipped) light.intensity = glow.k; } });
      def.userData.ending = async () => {
        await Promise.all([T.breakUp(def, { dir: dir.clone().multiplyScalar(0.5), hot: 0xff5a18, force: 2.2, lift: 1.75 }), T.pause(480).then(settle)]);
        if (heat) heat.end();
        Board3D.scene.remove(light);
        Gfx3D.setDim(1);
      };
    } finally {
      if (T.skipped) {
        if (beam) beam.end();
        Board3D.scene.remove(light);
        Gfx3D.setDim(1);
        Object.assign(u, { aim: 0, kick: 0, hover: 0 }); U.surge = 0;
        def.userData.ending = null;
      }
    }
  }

  // ---------- the Titan's broadside ----------
  // It lays both cannons on its prey and fires them in turn. Then they gather their strength,
  // go off together, and what they hit goes up twice.
  async function broadside(atk, def, dir, T) {
    const U = atk.userData, u = U.fort, mid = T.hitPoint(def), home = atk.position.clone(), m = V();
    const light = Board3D.glow(0xffa850, 0, 6), l = { k: 0 }, beam = T.skipped ? null : RoboFX3D.beam(0xff9a38), a = V(), b = V();
    if (beam) beam.sizes = [0.62, 0.62];
    const shot = async (which, last) => {
      if (T.skipped) return;
      Sound.cannon();
      for (const i of which) {
        where(U.muzzles[i], m);
        RoboFX3D[last ? "blaze" : "fire"](m, last ? 9 : 6, { dir, speed: last ? 1.5 : 0.8, size: last ? 0.4 : 0.26, life: last ? 0.24 : 0.17, hex: 0xffa040, wide: 0.02 });
        RoboFX3D.sparks(m, last ? 20 : 8, { dir, wide: 0.35, speed: 5, life: 0.22 });
        RoboFX3D.smoke(m, 2, { dir, speed: 0.9, size: 0.24, hex: 0x55524e, dense: 0.6 });
        RoboFX3D.tracer(m, mid.clone().add(V(rnd(-0.06, 0.06), rnd(-0.1, 0.1), rnd(-0.06, 0.06))), 0.09);
        const k = i ? "kickR" : "kickL";
        T.tw(u, { [k]: 1 }, { duration: 45, easing: "out" }).then(() => T.tw(u, { [k]: 0 }, { duration: 230, easing: "inOut" }));
      }
      light.position.copy(m); light.intensity = 5;
      T.tw(u, { rock: 0.45 * which.length }, { duration: 60, easing: "out" }).then(() => T.tw(u, { rock: 0 }, { duration: 260, easing: "inOut" }));
      T.tw(atk.position, { x: home.x - dir.x * (last ? 0.16 : 0.035), z: home.z - dir.z * (last ? 0.16 : 0.035) }, { duration: last ? 90 : 50, easing: "out" }).then(() => T.tw(atk.position, { x: home.x, z: home.z }, { duration: last ? 480 : 200, easing: "inOut" }));
      await T.pause(90);
      if (T.skipped) return;
      light.position.copy(mid).addScaledVector(dir, -0.35); l.k = last ? 8 : 4;
      T.tw(l, { k: 0 }, { duration: last ? 560 : 160, easing: "out", onUpdate: () => { light.intensity = l.k; } });
      Sound.clank(last);
      if (last) { blast(mid.clone().addScaledVector(dir, -0.12), dir, 1.1, T); T.charred(def, 260, 0x14100e, 0xff5a1a); }
      else burst(mid.clone().addScaledVector(dir, -0.12), dir, { n: 16, big: 0.65 });
      Board3D.shake(last ? 0.47 : 0.12);
      if (!last) { T.clip(def, "Hit_A"); T.tw(def.position, { x: def.position.x + dir.x * 0.03, z: def.position.z + dir.z * 0.03 }, { duration: 80, easing: "out" }); }
    };
    try {
      u.at.copy(mid);
      if (!T.skipped) Board3D.scene.add(light);
      Sound.servo(0.6);
      T.tw(U, { surge: 0.8 }, { duration: 560 });
      await T.tw(u, { aim: 1 }, { duration: 620, easing: "inOut" });
      await T.pause(170);
      for (const i of [0, 1, 0, 1]) { await shot([i]); await T.pause(95); }
      // the great one
      Sound.gather(0.52);
      T.tw(U, { surge: 1.6 }, { duration: 480, easing: "in" });
      await T.tw({ t: 0 }, { t: 1 }, { duration: 520, easing: "linear", onUpdate: t => {
        if (T.skipped) return;
        where(U.muzzles[0], a); where(U.muzzles[1], b);
        beam.set(a, b, 0, 0.2 + 0.9 * t * t, 0.2 + 0.9 * t * t);
        for (const v of [a, b]) RoboFX3D.draw(v, 0xffa040, 0.45, 0.02);
        light.position.copy(a).lerp(b, 0.5); light.intensity = 3.5 * t * t;
        Board3D.shake(0.02 * t);
      } });
      if (beam) beam.end();
      await shot([0, 1], true);
      await T.pause(170);
      blast(mid.clone().addScaledVector(dir, 0.08).addScaledVector(UP, 0.1), dir, 1.35, T);
      rattle(def.position, 2.3, 0.65, T, atk, def);
      Board3D.shake(0.5); l.k = 8;
      T.tw(l, { k: 0 }, { duration: 560, easing: "out", onUpdate: () => { if (!T.skipped) light.intensity = l.k; } });
      def.userData.ending = async () => {
        await Promise.all([T.breakUp(def, { dir, hot: 0xff6a20, force: 1.85, lift: 1.4 }),
          T.pause(520).then(() => { T.tw(U, { surge: 0 }, { duration: 500 }); return T.tw(u, { aim: 0 }, { duration: 620, easing: "inOut" }); })]);
        Board3D.scene.remove(light);
      };
    } finally {
      if (T.skipped) { if (beam) beam.end(); Board3D.scene.remove(light); Object.assign(u, { aim: 0, kickL: 0, kickR: 0, rock: 0 }); U.surge = 0; def.userData.ending = null; }
    }
  }

  // ---------- the Juggernaut's fists ----------
  // It backs off, drives in, and its pistons go to work: left, right; and then, red-hot and
  // with rockets behind them, both. That one sends its prey flying.
  async function pistons(atk, def, dir, T) {
    const U = atk.userData, u = U.fort, mid = T.hitPoint(def), home = atk.position.clone(), step = k => ({ x: home.x + dir.x * k, z: home.z + dir.z * k }), m = V(), a = V(), b = V();
    const light = Board3D.glow(0xff5a20, 0, 6), beam = T.skipped ? null : RoboFX3D.beam(0xff4a18), aft = dir.clone().negate();
    if (beam) beam.sizes = [0.7, 0.7];
    const heat = k => {
      where(U.muzzles[0], a); where(U.muzzles[1], b); beam.set(a, b, 0, k, k);
      light.position.copy(a).lerp(b, 0.5); light.intensity = 3.5 * k;
    };
    const blow = async (which, last) => {
      if (T.skipped) return;
      const out = {}, back = {};
      for (const i of which) { out[i ? "outR" : "outL"] = 1; back[i ? "outR" : "outL"] = last ? 0 : -1; }
      Sound.swoosh(last);
      T.tw(atk.position, step(last ? 0.40 : 0.28), { duration: last ? 90 : 70, easing: "in" });
      await T.tw(u, out, { duration: last ? 90 : 70, easing: "in", onUpdate: () => { if (last && !T.skipped) { heat(1); for (const v of [a, b]) trail(v.clone().addScaledVector(dir, -0.24), aft, 0xff6a18, 3, { size: 0.32, speed: 2.4 }); } } });
      if (T.skipped) return;
      Sound.clank(true);
      for (const i of which) { where(U.muzzles[i], m); burst(m.clone().lerp(mid, 0.35), dir, { n: last ? 26 : 20, big: last ? 0.9 : 0.65, blaze: last }); RoboFX3D.smoke(m.addScaledVector(dir, -0.45), 2, { dir: UP, speed: 0.7, hex: 0x77706a, size: 0.2, dense: 0.5 }); }
      Board3D.shake(last ? 0.4 : 0.17);
      if (last) {
        T.clip(def, "Hit_A"); T.charred(def, 240, 0x14100e, 0xff5a1a);
        const x = def.position.x, z = def.position.z; let puff = 0;
        await T.tw({ t: 0 }, { t: 1 }, { duration: 190, easing: "out", onUpdate: t => {
          if (T.skipped) return;
          def.position.set(x + dir.x * 0.62 * t, 0.13 * Math.sin(Math.PI * t), z + dir.z * 0.62 * t);
          heat(1 - t);
          if (t > puff) { puff += 0.2; RoboFX3D.smoke(def.position.clone().setY(0.08), 1, { hex: 0x5d564c, size: 0.4, dense: 0.5 }); RoboFX3D.sparks(def.position.clone().setY(0.06), 5, { dir: UP, wide: 1, speed: 2.4, life: 0.4 }); }
        } });
        if (beam) beam.end();
        if (T.skipped) return;
        def.position.y = 0;
        mid.addScaledVector(dir, 0.62);
        blast(mid, dir, 1.4, T); rattle(def.position, 2.3, 0.65, T, atk, def);
        Board3D.shake(0.5); light.position.copy(mid).addScaledVector(dir, -0.3); const l = { k: 8 };
        T.tw(l, { k: 0 }, { duration: 560, easing: "out", onUpdate: () => { if (!T.skipped) light.intensity = l.k; } });
      }
      T.tw(u, { rock: last ? 0.9 : 0.35 }, { duration: 60 }).then(() => T.tw(u, { rock: 0 }, { duration: 260, easing: "inOut" }));
      if (!last) { T.clip(def, "Hit_A"); T.tw(def.position, { x: def.position.x + dir.x * 0.05, z: def.position.z + dir.z * 0.05 }, { duration: 100, easing: "out" }); }
      T.tw(u, back, { duration: last ? 420 : 190, easing: "inOut" });
    };
    try {
      u.at.copy(mid);
      if (!T.skipped) Board3D.scene.add(light);
      Sound.servo(0.45); Sound.treads(0.6);
      T.tw(U, { surge: 1 }, { duration: 460 });
      await Promise.all([T.tw(u, { aim: 1, outL: -1, outR: -1 }, { duration: 460, easing: "inOut" }), T.tw(atk.position, step(-0.18), { duration: 460, easing: "inOut" })]);
      await T.pause(130);
      if (!T.skipped) RoboFX3D.smoke(atk.position.clone().addScaledVector(dir, -0.35).setY(0.12), 6, { dir: dir.clone().negate(), hex: 0x4a4540, size: 0.4, speed: 0.9, wide: 0.2, dense: 0.55 });
      await T.tw(atk.position, step(0.2), { duration: 190, easing: "in" });
      for (const i of [0, 1, 0, 1]) { await blow([i]); await T.pause(105); }
      // the great one
      T.tw(atk.position, step(-0.06), { duration: 420, easing: "inOut" });
      Sound.ignite(0.6);
      T.tw(U, { surge: 1.8 }, { duration: 480, easing: "in" });
      await T.tw(u, { outL: -1, outR: -1 }, { duration: 540, easing: "out", onUpdate: t => {
        if (T.skipped) return;
        heat(0.15 + 0.8 * t);
        for (const v of [a, b]) { if (Math.random() < 0.3 + 0.6 * t) trail(v.clone().addScaledVector(dir, -0.24), aft, 0xff6a18, 1, { size: 0.16 + 0.12 * t, speed: 1.6 }); RoboFX3D.draw(v, 0xff7a30, 0.4, 0.018); }
        Board3D.shake(0.025 * t);
      } });
      await blow([0, 1], true);
      def.userData.ending = async () => {
        await Promise.all([T.breakUp(def, { dir: dir.clone().multiplyScalar(1.1), force: 1.85, lift: 1.4, hot: 0xff5a18 }),
          T.pause(420).then(() => { T.tw(U, { surge: 0 }, { duration: 500 }); T.tw(atk.position, step(0.1), { duration: 600, easing: "inOut" }); return T.tw(u, { aim: 0, outL: 0, outR: 0 }, { duration: 600, easing: "inOut" }); })]);
        Board3D.scene.remove(light);
      };
    } finally {
      if (T.skipped) { if (beam) beam.end(); Board3D.scene.remove(light); Object.assign(u, { aim: 0, outL: 0, outR: 0, rock: 0 }); U.surge = 0; def.userData.ending = null; }
    }
  }

  // ---------- the knights ----------

  const rest = u => Object.assign(u, { rear: 0, charge: 0, burn: 0, run: 0, tuck: 0, pitch: 0 });

  // What a knight's beam does to its prey while it burns: lightning crawls over it, metal flies.
  // (Slimmer and shorter than a queen's, which is the greatest on the board.)
  const KNIGHT = 1.25;
  function sear(def, mid, hex, spark) {
    const arcs = RoboFX3D.arcs(hex), ends = [0, 1, 2, 3, 4, 5].map(() => V()), tall = (def.userData.height || 1) * 0.42; let next = 0, last = 0;
    return {
      at(t, from) {
        if (t >= next) { next = t + 0.06; for (const v of ends) { const w = rnd(0, 6.283); v.copy(mid).add(V(Math.cos(w) * 0.34, rnd(-tall, tall), Math.sin(w) * 0.34)); } }
        arcs.set(ends.map(v => [mid, v, rnd(0.6, 1)]));
        if (t - last < 0.022) return;
        last = t;
        const back = from.clone().sub(mid).normalize().add(UP);
        RoboFX3D.sparks(mid, 6, { dir: back, wide: 0.9, speed: 3.6, hex: spark, life: 0.5, size: 0.018 }); RoboFX3D.ember(mid, 0.6);
        if (Math.random() < 0.35) RoboFX3D.smoke(mid, 1, { size: 0.26, speed: 0.6 });
      },
      end() { arcs.end(); },
    };
  }

  // The Jetsteed: high up on her jets she bows her head, and light gathers at her mouth; she hangs there, pours
  // it down on her prey, and glides to earth where it stood.
  async function pounce(atk, def, dir, T) {
    const HEX = 0x3f9dff, FLAME = 0x2f86ff, SECS = 0.62, U = atk.userData, u = U.steed, from = atk.position.clone(), to = def.position.clone().addScaledVector(dir, -0.5), s = { t: 0 }, tall = def.userData.height || 1, mid = T.hitPoint(def);
    const light = Board3D.glow(HEX, 0, 6.5), beam = T.skipped ? null : RoboFX3D.beam(HEX, KNIGHT), c = V(), hang = V();
    if (beam) beam.sizes = [0.8, 0.9];
    const gather = k => { where(U.muzzle, c); beam.set(c, mid, 0, k, 0); light.position.copy(c); light.intensity = 4 * k; };
    const base = atk.children.filter(o => o.isMesh && o.geometry.type === "CylinderGeometry").map(o => [o, o.position.y]), stay = () => { for (const [o, y] of base) o.position.y = y - atk.position.y; };      // its base stays on the board, beneath it
    let burn = null, gone = null;
    U.driven = true;
    try {
      if (!T.skipped) Board3D.scene.add(light);
      Sound.servo(0.3);
      await T.tw(u, { rear: 0.4, burn: 0.35 }, { duration: 330, easing: "inOut", onUpdate: () => { if (!T.skipped) gather(0.1); } });
      Sound.jet(1.2); Sound.gather(1.0);
      if (!T.skipped) RoboFX3D.smoke(from.clone().setY(0.12), 7, { hex: 0x6a655c, size: 0.42, speed: 0.8, wide: 0.25, dense: 0.5 });
      T.tw(u, { rear: 0.45, tuck: 0.6, burn: 1 }, { duration: 500, easing: "inOut" });
      T.tw(U, { surge: 1.4 }, { duration: 900 });
      const top = Math.min(1.12, 0.72 + tall * 0.45);
      await T.tw(s, { t: 1 }, { duration: 720, easing: "out", onUpdate: () => {
        atk.position.lerpVectors(from, to, s.t * 0.22).setY(top * Math.sin(Math.min(1, s.t) * Math.PI / 2)); stay();
        if (T.skipped) return;
        gather(0.1 + 0.8 * s.t * s.t);
        for (let i = 0; i < 2; i++) RoboFX3D.draw(c, HEX, 0.7, 0.022);
      } });
      hang.copy(atk.position);
      // she bows her head to aim
      T.tw(u, { rear: 0.3, tuck: 0.75, pitch: 0.2, charge: 0.35 }, { duration: 220, easing: "inOut" });
      await T.tw({ t: 0 }, { t: 1 }, { duration: 230, easing: "linear", onUpdate: t => { if (T.skipped) return; gather(0.9 + 0.4 * t); for (let i = 0; i < 3; i++) RoboFX3D.draw(c, HEX, 0.8, 0.024); Board3D.shake(0.02 * t); } });
      // and lets it go
      Sound.lance(SECS, true); Sound.zap(SECS, 0.7);
      Board3D.shake(0.3);
      T.clip(def, "Hit_A"); T.charred(def, SECS * 900, 0x14100e, 0x4a9aff);
      if (!T.skipped) { burn = sear(def, mid, HEX, 0xbfdcff); RoboFX3D.scorch(def.position, HEX, 0.95); }
      await T.tw({ t: 0 }, { t: 1 }, { duration: SECS * 1000, easing: "linear", onUpdate: t => {
        const push = Math.min(1, t * 5) * 0.12;                                          // it holds her back in the air
        atk.position.copy(hang).addScaledVector(dir, -push).setY(hang.y + push * 0.5 + 0.015 * Math.sin(t * 40)); stay();
        if (T.skipped) return;
        const p = Math.min(1, t * 14) * rnd(0.9, 1) * (1 + 0.4 * Math.max(0, (t - 0.8) / 0.2));
        u.charge = 0.35 - 0.12 * Math.min(1, t * 6) + 0.02 * Math.sin(t * 55);            // and pushes her head up
        gather(1); beam.set(c, mid, p, p, p);
        burn.at(t * SECS, c);
        light.position.copy(mid).addScaledVector(dir, -0.35); light.intensity = 5 * p;
        Board3D.shake(0.04);
      } });
      if (burn) burn.end();
      if (beam) beam.end();
      Board3D.shake(0.4);
      blast(mid, dir, 0.95, T, { heat: FLAME, molten: 0x7ab8ff, hex: 0xcfe6ff });
      if (!T.skipped) gone = T.breakUp(def, { dir: dir.clone().multiplyScalar(0.8), force: 1.5, lift: 1.2, hot: 0x5aa8ff });
      T.tw(light, { intensity: 0 }, { duration: 500, onUpdate: () => {} });
      T.tw(U, { surge: 0 }, { duration: 900 });
      // down, softly
      await T.pause(260);
      const at = atk.position.clone(); s.t = 0;
      T.tw(u, { rear: 0.12, tuck: 0.3, pitch: 0, charge: 0, burn: 0.6 }, { duration: 380, easing: "inOut" }).then(() => T.tw(u, { rear: 0, tuck: 0, burn: 0 }, { duration: 380, easing: "inOut" }));
      await T.tw(s, { t: 1 }, { duration: 760, easing: "inOut", onUpdate: () => { atk.position.lerpVectors(at, to, s.t).setY(at.y * (1 - s.t * s.t)); stay(); } });
      if (!T.skipped) RoboFX3D.smoke(to.clone().setY(0.1), 5, { hex: 0x6a655c, size: 0.36, speed: 0.7, wide: 0.3, dense: 0.45 });
      Sound.thud();
      def.userData.ending = async () => { await gone; Board3D.scene.remove(light); };
    } finally {
      U.driven = false;
      for (const [o, y] of base) o.position.y = y;
      if (T.skipped) { if (burn) burn.end(); if (beam) beam.end(); Board3D.scene.remove(light); rest(u); U.surge = 0; def.userData.ending = null; }
    }
  }

  // The Warhorse: its horn heats until it glows, and a beam leaps from it; then it goes straight
  // through what is left, wrapped in fire, burning its hoofprints into the board.
  async function charge(atk, def, dir, T) {
    const HEX = 0xff3a16, FLAME = 0xff5212, SECS = 0.58, U = atk.userData, u = U.steed, from = atk.position.clone(), to = def.position.clone(), s = { t: 0 }, mid = T.hitPoint(def), aft = dir.clone().negate();
    const light = Board3D.glow(0xff4a1a, 0, 6.5), beam = T.skipped ? null : RoboFX3D.beam(HEX, KNIGHT), a = V();
    if (beam) beam.sizes = [0.75, 0.9];
    const horn = k => { where(U.muzzle, a); beam.set(a, mid, 0, k, 0); light.position.copy(a); light.intensity = 4 * k; };
    let burn = null, gone = null;
    U.driven = true;
    try {
      if (!T.skipped) Board3D.scene.add(light);
      Sound.servo(0.5); Sound.ignite(0.8);
      T.tw(U, { surge: 1.8 }, { duration: 760, easing: "in" });
      T.tw(u, { charge: 0.85, burn: 0.3 }, { duration: 520, easing: "inOut" });
      T.tw(atk.position, { x: from.x - dir.x * 0.08, z: from.z - dir.z * 0.08 }, { duration: 600, easing: "inOut" });
      await T.tw(s, { t: 1 }, { duration: 780, easing: "linear", onUpdate: () => {
        if (T.skipped) return;
        horn(0.1 + 1.1 * s.t * s.t);
        for (let i = 0; i < 2; i++) RoboFX3D.draw(a, 0xff6a30, 0.6, 0.022);
        if (s.t > 0.35) { trail(a, UP, FLAME, 1, { size: 0.12 + 0.12 * s.t, speed: 0.6 }); if (Math.random() < s.t) trail(U.heart, UP, FLAME, 1, { size: 0.3, speed: 0.7, wide: 0.2 }); }
        Board3D.shake(0.02 * s.t);
      } });
      // it looses
      Sound.lance(SECS, true); Sound.zap(SECS, 0.8);
      Board3D.shake(0.3);
      T.clip(def, "Hit_A"); T.charred(def, SECS * 900, 0x14100e, 0xff5a1a);
      if (!T.skipped) burn = sear(def, mid, 0xff5a30, 0xffb07a);
      const stand = atk.position.clone();
      await T.tw({ t: 0 }, { t: 1 }, { duration: SECS * 1000, easing: "linear", onUpdate: t => {
        atk.position.copy(stand).addScaledVector(dir, -0.10 * Math.min(1, t * 5));                // it digs in
        if (T.skipped) return;
        const p = Math.min(1, t * 14) * rnd(0.9, 1) * (1 + 0.4 * Math.max(0, (t - 0.8) / 0.2));
        horn(1); beam.set(a, mid, p, p, p);
        burn.at(t * SECS, a);
        if (Math.random() < 0.6) trail(U.heart, UP, FLAME, 1, { size: 0.3, speed: 0.7, wide: 0.2 });
        light.position.copy(mid).addScaledVector(dir, -0.35); light.intensity = 5 * p;
        Board3D.shake(0.04);
      } });
      if (burn) burn.end();
      if (beam) beam.set(a, mid, 0, 1, 0);
      Sound.quakeSlam();
      Board3D.shake(0.4);
      blast(mid, dir, 1.0, T, { heat: FLAME, molten: 0xff5a26 });
      if (!T.skipped) gone = T.breakUp(def, { dir: dir.clone().multiplyScalar(1.6), force: 1.6, lift: 1.5, hot: 0xff5a18 });
      if (def.userData.type === "q") { T.tw(light, { intensity: 0 }, { duration: 500, onUpdate: () => {} }); if (beam) beam.set(a, mid, 0, 0, 0); await gone; if (beam) beam.end(); }                   // (it does not ride over somebody with a face: it waits until she is down)
      else await T.pause(150);
      // away, through the fire
      Sound.jet(0.7);
      const at = atk.position.clone(), secs = 0.55; s.t = 0;
      if (!T.skipped) {
        const behind = at.clone().addScaledVector(dir, -0.4).setY(0.25);
        RoboFX3D.smoke(behind, 9, { dir: aft, hex: 0x4a4540, size: 0.46, speed: 1.1, wide: 0.2, dense: 0.6 }); RoboFX3D.blaze(behind, 5, { dir: aft, speed: 1.8, size: 0.34, hex: FLAME });
        RoboFX3D.scar(at.clone().addScaledVector(dir, 0.1), to.clone().addScaledVector(dir, -0.3), secs * 0.75, HEX, true);
        for (const o of def.children) if (o.isMesh && /Cylinder|Torus/.test(o.geometry.type)) o.visible = false;       // it takes the very square
      }
      T.tw(u, { burn: 1, run: 1, charge: 0.6 }, { duration: 130 });
      await T.tw(s, { t: 1 }, { duration: secs * 1000, easing: "inOut", onUpdate: () => {
        atk.position.lerpVectors(at, to, s.t); u.gait += 0.40;
        if (T.skipped) return;
        if (def.userData.type !== "q") horn(1 - s.t);
        trail(U.heart, aft, FLAME, 3, { size: 0.42, speed: 0.9, life: 0.42, wide: 0.2 });
        RoboFX3D.sparks(atk.position.clone().setY(0.06), 3, { dir: aft, wide: 0.8, speed: 2.6, life: 0.4 });
      } });
      if (beam) beam.end();
      if (!T.skipped) RoboFX3D.smoke(atk.position.clone().addScaledVector(dir, 0.3).setY(0.08), 4, { dir, hex: 0x5d564c, size: 0.4, speed: 0.7, dense: 0.5 });
      T.tw(u, { run: 0, burn: 0, charge: 0, rear: 0.3 }, { duration: 420, easing: "out" }).then(() => T.tw(u, { rear: 0 }, { duration: 320, easing: "inOut" }));
      T.tw(U, { surge: 0 }, { duration: 900 });
      T.tw(light, { intensity: 0 }, { duration: 400, onUpdate: () => {} });
      def.userData.ending = async () => { await gone; Board3D.scene.remove(light); };
    } finally {
      U.driven = false;
      if (T.skipped) { if (burn) burn.end(); if (beam) beam.end(); Board3D.scene.remove(light); rest(u); U.surge = 0; def.userData.ending = null; }
    }
  }

  // ---------- the Rover's blasters ----------
  // Up come both arms, and out goes a quick stream of shots, left and right; then both at once.
  async function blasters(atk, def, dir, T) {
    const U = atk.userData, u = U.arms, mid = T.hitPoint(def), home = atk.position.clone(), m = V(), HEX = 0x4fb0ff;
    const light = Board3D.glow(HEX, 0, 4), l = { k: 0 };
    const shot = which => {
      if (T.skipped) return;
      Sound.blaster(which.length > 1);
      for (const i of which) {
        where(U.muzzles[i], m);
        const to = mid.clone().add(V(rnd(-0.07, 0.07), rnd(-0.14, 0.14), rnd(-0.07, 0.07)));
        RoboFX3D.bolt(m, to, 0.075, HEX);
        RoboFX3D.sparks(m, 4, { dir, wide: 0.3, speed: 3.2, hex: 0x9fd4ff, life: 0.16 });
        const k = i ? "kickR" : "kickL";
        T.tw(u, { [k]: 1 }, { duration: 35, easing: "out" }).then(() => T.tw(u, { [k]: 0 }, { duration: 130, easing: "inOut" }));
        T.pause(75).then(() => {
          if (T.skipped) return;
          RoboFX3D.sparks(to, 9, { dir: dir.clone().multiplyScalar(-0.6).add(UP.clone().multiplyScalar(0.5)), wide: 0.9, speed: 2.6, hex: 0xbfe2ff, life: 0.4 });
          RoboFX3D.ember(to, 0.5);
          if (Math.random() < 0.5) RoboFX3D.smoke(to, 1, { size: 0.2, speed: 0.4 });
          light.position.copy(to).addScaledVector(dir, -0.3); l.k = which.length > 1 ? 4.5 : 2.4;
          T.tw(l, { k: 0 }, { duration: 130, onUpdate: () => { light.intensity = l.k; } });
        });
      }
      T.tw(atk.position, { x: home.x - dir.x * 0.03, z: home.z - dir.z * 0.03 }, { duration: 45 }).then(() => T.tw(atk.position, { x: home.x, z: home.z }, { duration: 150 }));
    };
    try {
      u.at.copy(mid);
      if (!T.skipped) Board3D.scene.add(light);
      Sound.servo(0.3);
      T.tw(U, { surge: 0.9 }, { duration: 320 });
      await T.tw(u, { aim: 1 }, { duration: 330, easing: "outBack" });
      await T.pause(130);
      for (let i = 0; i < 6; i++) {
        shot([i % 2]);
        if (i === 1) T.clip(def, "Hit_A");
        T.tw(def.position, { x: def.position.x + dir.x * 0.018, z: def.position.z + dir.z * 0.018 }, { duration: 60 });
        await T.pause(108);
      }
      await T.pause(230);
      shot([0, 1]);
      await T.pause(80);
      Sound.clank();
      if (!T.skipped) burst(mid.clone().addScaledVector(dir, -0.1), dir, { n: 34, big: 0.85 });
      Board3D.shake(0.15);
      def.userData.ending = async () => {
        await Promise.all([T.breakUp(def, { dir, hot: 0xff7a30, force: 1.0 }), T.pause(380).then(() => { T.tw(U, { surge: 0 }, { duration: 400 }); return T.tw(u, { aim: 0 }, { duration: 420, easing: "inOut" }); })]);
        Board3D.scene.remove(light);
      };
    } finally {
      if (T.skipped) { Board3D.scene.remove(light); Object.assign(u, { aim: 0, kickL: 0, kickR: 0, brace: 0 }); U.surge = 0; def.userData.ending = null; }
    }
  }

  // ---------- the Zapper's prongs ----------
  // It rolls right up, thrusts out its prongs, and lets go everything in its coils.
  async function zap(atk, def, dir, T) {
    const U = atk.userData, u = U.arms, mid = T.hitPoint(def), tall = def.userData.height || 1, home = atk.position.clone(), side = V(-dir.z, 0, dir.x), HEX = 0xff4a26;
    const light = Board3D.glow(HEX, 0, 5), arcs = T.skipped ? null : RoboFX3D.arcs(HEX), a = V(), b = V(), SECS = 0.95;
    try {
      u.at.copy(mid);
      if (!T.skipped) Board3D.scene.add(light);
      Sound.servo(0.3);
      await Promise.all([T.tw(u, { aim: 1, brace: -1 }, { duration: 340, easing: "inOut" }), T.tw(U, { surge: 0.7 }, { duration: 340 }), T.tw(atk.position, { x: home.x - dir.x * 0.08, z: home.z - dir.z * 0.08 }, { duration: 340, easing: "inOut" })]);
      // the coils fill: small sparks jump from one arm to the other
      Sound.zap(0.3, 0.4);
      const s = { t: 0 };
      await T.tw(s, { t: 1 }, { duration: 300, easing: "linear", onUpdate: () => { if (T.skipped) return; where(U.muzzles[0], a); where(U.muzzles[1], b); arcs.set([[a, b, 0.7 * s.t]]); light.position.copy(a).lerp(b, 0.5); light.intensity = 1.6 * s.t; } });
      // and empty
      T.tw(atk.position, { x: home.x + dir.x * 0.10, z: home.z + dir.z * 0.10 }, { duration: 110, easing: "out" });
      T.tw(u, { brace: 1 }, { duration: 110, easing: "out" });
      Sound.zap(SECS, 1);
      T.charred(def, SECS * 1000, 0x14100e, 0xff5a1a);
      T.clip(def, "Hit_A");
      Board3D.shake(0.12);
      const from = def.position.clone(), f = { t: 0 }, spots = [0, 1, 2, 3, 4].map(() => V()), far = [0, 0, 0, 0, 0]; let last = -1;
      await T.tw(f, { t: 1 }, { duration: SECS * 1000, easing: "linear", onUpdate: () => {
        if (T.skipped) return;
        const t = f.t * SECS, p = Math.min(1, t / 0.06) * (1 - Math.pow(f.t, 9));
        where(U.muzzles[0], a); where(U.muzzles[1], b);
        // each thread holds on somewhere for a moment, and then finds another place
        spots.forEach((v, i) => { if (t >= far[i]) { far[i] = t + rnd(0.07, 0.2); v.copy(mid).addScaledVector(side, rnd(-0.13, 0.13)).addScaledVector(dir, rnd(-0.12, 0.02)); v.y += tall * rnd(-0.26, 0.30); if (Math.random() < 0.7) RoboFX3D.sparks(v, 4, { wide: 1, speed: 2.4, hex: 0xffb48a, life: 0.35 }); } });
        arcs.set([[a, spots[0], p], [b, spots[1], p], [a, spots[2], p * 0.4], [spots[0], spots[3], p * 0.55], [spots[1], spots[4], p * 0.55]]);
        def.position.set(from.x + side.x * Math.sin(t * 90) * 0.010 * p, from.y, from.z + side.z * Math.sin(t * 90) * 0.010 * p);
        light.position.copy(mid).addScaledVector(dir, -0.3); light.intensity = 3.4 * p * (0.85 + 0.15 * Math.sin(t * 37));
        if (t - last > 0.09) { last = t; RoboFX3D.smoke(spots[2], 1, { size: 0.22, speed: 0.4 }); }
      } });
      if (arcs) arcs.end();
      def.position.copy(from);
      if (!T.skipped) burst(mid, dir, { n: 34, big: 0.85, hex: 0xff9a5a });
      Board3D.shake(0.17);
      def.userData.ending = async () => {
        T.tw(light, { intensity: 0 }, { duration: 350, onUpdate: () => {} });
        await Promise.all([T.breakUp(def, { dir: dir.clone().multiplyScalar(0.7), hot: 0xff5a18, force: 1.05 }), T.pause(330).then(() => { T.tw(U, { surge: 0 }, { duration: 400 }); return T.tw(u, { aim: 0, brace: 0 }, { duration: 420, easing: "inOut" }); })]);
        Board3D.scene.remove(light);
      };
    } finally {
      if (T.skipped) { if (arcs) arcs.end(); Board3D.scene.remove(light); Object.assign(u, { aim: 0, kickL: 0, kickR: 0, brace: 0 }); U.surge = 0; def.userData.ending = null; }
    }
  }

  // ---------- the Orbiter's call ----------
  // It climbs, turns its panels to the sky, and marks its prey with a thread of light; and
  // from far overhead come three lances, straight down: two thin ones, and then a pillar.
  async function skyfall(atk, def, dir, T) {
    const U = atk.userData, X = U.drone, HEX = 0x58b4ff, mid = T.hitPoint(def), tall = def.userData.height || 1, side = V(-dir.z, 0, dir.x), eye = V(), hit = V(), top = V(), day = { k: 1 };
    const light = Board3D.glow(HEX, 0, 7), beam = T.skipped ? null : RoboFX3D.beam(HEX, 1);
    const settle = () => Promise.all([T.tw(X, { watch: 0, rise: 0, open: 0 }, { duration: 640, easing: "inOut" }), T.tw(U, { surge: 0 }, { duration: 500 }), T.tw(day, { k: 1 }, { duration: 420, easing: "out", onUpdate: () => Gfx3D.setDim(day.k) })]);
    const lance = async (x, z, secs, last) => {
      if (T.skipped) return;
      hit.copy(mid).addScaledVector(side, x).addScaledVector(dir, z).setY(def.position.y + tall * (last ? 0.78 : 0.66));
      top.copy(hit).setY(11);
      Sound.lance(secs, last);
      const s = { t: 0 }, tip = V(); let struck = false, sparkAt = 0;
      await T.tw(s, { t: 1 }, { duration: secs * 1000, easing: "linear", onUpdate: () => {
        if (T.skipped) return;
        const t = s.t * secs, down = Math.min(1, t / 0.07), p = 1 - Math.pow(s.t, last ? 5 : 3);
        tip.copy(hit).setY(11 + (hit.y - 11) * down * down);
        beam.girth = last ? 2.4 + 4.2 * Math.min(1, s.t * 3.2) : 1.5;
        beam.set(top, tip, p, 0, down < 1 ? 0.3 : p * (last ? 0.75 : 1));
        if (down < 1) return;
        light.position.copy(hit).addScaledVector(dir, -0.35); light.intensity = (last ? 7.5 : 4.2) * p;
        if (last) Board3D.shake(0.05 * p);
        if (!struck) { struck = true; Board3D.shake(last ? 0.38 : 0.16); if (last) RoboFX3D.scorch(def.position, HEX, 1.05); if (!last) T.clip(def, "Hit_A"); RoboFX3D.sparks(hit, last ? 34 : 20, { dir: UP, wide: 1.1, speed: 3.6, hex: 0xcfe6ff, life: 0.55 }); RoboFX3D.smoke(hit, 2, { size: 0.28 }); }
        if (t - sparkAt > 0.03) { sparkAt = t; RoboFX3D.sparks(hit, 3, { dir: UP, wide: 0.9, speed: 3, hex: 0xffc27a, life: 0.45, size: 0.016 }); RoboFX3D.ember(hit, 0.6); }
      } });
      if (beam) beam.set(top, hit, 0, 0, 0);
      light.intensity = 0;
    };
    try {
      X.at.copy(mid);
      if (!T.skipped) Board3D.scene.add(light);
      Sound.servo(0.5);
      T.tw(U, { surge: 1 }, { duration: 700 });
      T.tw(X, { rise: 1, open: 1 }, { duration: 700, easing: "inOut" });
      await T.tw(X, { watch: 1 }, { duration: 420, easing: "inOut" });
      // the mark
      Sound.mark();
      const s = { t: 0 };
      await T.tw(s, { t: 1 }, { duration: 760, easing: "linear", onUpdate: () => {
        if (T.skipped) return;
        where(U.lens, eye); hit.copy(mid).addScaledVector(dir, -0.12).setY(mid.y + tall * 0.10 * Math.cos(s.t * 9) * (1 - s.t));
        beam.set(eye, hit, 0.10 + 0.03 * Math.sin(s.t * 50), 0.35, 0.28);
        Gfx3D.setDim(day.k = 1 - 0.22 * s.t);
      } });
      if (beam) beam.set(eye, hit, 0, 0, 0);
      await T.pause(130);
      // and the answer
      T.charred(def, 1100, 0x14100e, 0x6ab0ff);
      await lance(-0.13, 0.03, 0.24); await T.pause(70);
      await lance(0.12, -0.05, 0.24); await T.pause(130);
      await lance(0, 0, 0.72, true);
      if (beam) beam.end();
      blast(mid, dir, 0.95, T, { molten: 0x7ab8ff, hex: 0xcfe6ff });
      Board3D.shake(0.4);
      def.userData.ending = async () => {
        await Promise.all([T.breakUp(def, { dir: dir.clone().multiplyScalar(0.35), hot: 0xff6a28, force: 1.5, lift: 1.2 }), T.pause(280).then(settle)]);
        Board3D.scene.remove(light);
        Gfx3D.setDim(1);
      };
    } finally {
      if (T.skipped) { if (beam) beam.end(); Board3D.scene.remove(light); Gfx3D.setDim(1); Object.assign(X, { watch: 0, rise: 0, open: 0 }); U.surge = 0; def.userData.ending = null; }
    }
  }

  // ---------- the Hornet's swarm ----------
  // Its six small ones leave it, close round its prey, and sting by turns. Then they weave a
  // cage of lightning around it, and the cage snaps shut.
  async function swarm(atk, def, dir, T) {
    const U = atk.userData, X = U.drone, HEX = 0xff4326, mid = T.hitPoint(def), tall = def.userData.height || 1, at = U.swarm.map(() => V()), on = U.swarm.map(() => V()), pow = [0, 0, 0, 0, 0, 0];
    const light = Board3D.glow(HEX, 0, 5), arcs = T.skipped ? null : RoboFX3D.arcs(HEX), live = { on: true, cage: 0 };
    const home = () => { for (let i = 0; i < 6; i++) X.dart[i] = 0; };
    const settle = () => Promise.all([T.tw(X, { out: 0, rise: 0, watch: 0 }, { duration: 760, easing: "inOut" }), T.tw(U, { surge: 0 }, { duration: 500 })]);
    // the stings, as long as there are any
    const draw = () => {
      if (T.skipped || !live.on) return false;
      let sum = 0;
      at.forEach((v, i) => { where(U.swarm[i], v); sum += pow[i]; });
      if (live.cage > 0.01) { sum = live.cage * 3; arcs.set([...at.map((v, i) => [v, at[(i + 1) % 6], live.cage]), ...at.map((v, i) => [v, live.shut ? mid : at[(i + 2) % 6], live.cage * 0.8])]); }
      else arcs.set(at.map((v, i) => [v, on[i], pow[i]]));
      light.position.copy(mid).addScaledVector(dir, -0.35); light.intensity += (Math.min(4, sum * 1.7) - light.intensity) * 0.35;
      return true;
    };
    const place = (i, k = 0.5) => { where(U.swarm[i], at[i]); on[i].copy(mid); on[i].y += tall * rnd(-0.2, 0.24); on[i].lerp(at[i], 0.22 * k); };
    const sting = async i => {
      if (T.skipped) return;
      await T.tw(X.dart, { [i]: 1 }, { duration: 130, easing: "in" });
      if (T.skipped) return;
      place(i); pow[i] = 1;
      Sound.zap(0.12, 0.6);
      RoboFX3D.sparks(on[i], 12, { wide: 1, speed: 2.8, hex: 0xffb07a, life: 0.4 }); RoboFX3D.ember(on[i], 0.6);
      T.tw(pow, { [i]: 0 }, { duration: 170, easing: "in" });
      await T.tw(X.dart, { [i]: 0 }, { duration: 230, easing: "out" });
    };
    try {
      X.at.copy(mid); X.tall = Math.min(1.2, tall); X.wide = 0.42 + 0.16 * tall; X.span = 0.24;
      if (!T.skipped) { Board3D.scene.add(light); Board3D.addEffect(draw); }
      Sound.servo(0.3); Sound.buzz(2.7);
      T.tw(U, { surge: 1 }, { duration: 420 });
      T.tw(X, { rise: 0.8, watch: 1 }, { duration: 420, easing: "inOut" });
      await T.pause(200);
      await T.tw(X, { out: 1.02 }, { duration: 760, easing: "inOut" });
      await T.pause(160);
      T.clip(def, "Hit_A");
      const stings = [];
      for (const i of [0, 3, 1, 4, 2, 5]) { stings.push(sting(i)); Board3D.shake(0.03); await T.pause(95); }
      await Promise.all(stings);
      await T.pause(70);
      // together
      if (!T.skipped) { for (let i = 0; i < 6; i++) T.tw(X.dart, { [i]: 0.45 }, { duration: 140, easing: "in" }); }
      T.tw(X, { span: 0.62 }, { duration: 140 });
      await T.pause(140);
      Sound.zap(0.6, 1);
      T.charred(def, 600, 0x14100e, 0xff5a1a);
      T.clip(def, "Hit_A");
      Board3D.shake(0.14);
      const s = { t: 0 }; let next = 0;
      await T.tw(s, { t: 1 }, { duration: 600, easing: "linear", onUpdate: () => {
        if (T.skipped) return;
        live.cage = Math.min(1, s.t * 5) * rnd(0.8, 1);
        if (s.t >= next) for (let i = 0; i < 6; i++) place(i);
        Board3D.shake(0.03 * s.t);
        if (s.t >= next) { next += 0.16; RoboFX3D.sparks(on[Math.floor(rnd(0, 6))], 8, { wide: 1, speed: 2.8, hex: 0xffb07a, life: 0.4 }); }
      } });
      // shut!
      live.shut = true;
      T.tw(X, { span: 0.24 }, { duration: 130 });
      Sound.swoosh(true);
      if (!T.skipped) for (let i = 0; i < 6; i++) T.tw(X.dart, { [i]: 1.05 }, { duration: 130, easing: "in" });
      await T.pause(130);
      T.tw(live, { cage: 0 }, { duration: 240, easing: "in" });
      blast(mid, dir, 0.95, T, { heat: 0xff4a14, molten: 0xff5a26, hex: 0xffa070 });
      Board3D.shake(0.4);
      if (!T.skipped) RoboFX3D.scorch(def.position, HEX, 0.8);
      T.tw(X, { wide: X.wide + 0.6 }, { duration: 220, easing: "out" });
      for (let i = 0; i < 6; i++) T.tw(X.dart, { [i]: 0 }, { duration: 200, easing: "out" });
      def.userData.ending = async () => {
        await Promise.all([T.breakUp(def, { dir: dir.clone().multiplyScalar(0.5), hot: 0xff5a18, force: 1.5, lift: 1.2 }), T.pause(420).then(settle)]);
        live.on = false; if (arcs) arcs.end();
        Board3D.scene.remove(light);
      };
    } finally {
      if (T.skipped) { live.on = false; if (arcs) arcs.end(); Board3D.scene.remove(light); home(); Object.assign(X, { out: 0, rise: 0, watch: 0 }); U.surge = 0; def.userData.ending = null; }
    }
  }

  // ---------- the kings' shockwave ----------
  // A king needs no weapon. The Golden King brings down both fists, the Overlord the front
  // legs of his throne, and the board itself carries the blow to whoever stands before him.
  async function shockwave(atk, def, dir, T) {
    const U = atk.userData, k = U.king, w = U.color === "w", HEX = w ? 0x58b4ff : 0xff4626, SECS = 0.2, side = V(-dir.z, 0, dir.x);
    const mid = T.hitPoint(def), a = V(), b = V(), from = V(), low = def.position.clone().setY(0.08), day = { k: 1 };
    const light = Board3D.glow(HEX, 0, 6), arcs = T.skipped ? null : RoboFX3D.arcs(HEX);
    const settle = () => Promise.all([
      T.tw(k, { arms: 0, bend: 0, squat: 0, rear: 0, slam: 0 }, { duration: 760, easing: "inOut" }), T.tw(k, { might: 0 }, { duration: 900, easing: "out" }), T.tw(U, { surge: 0 }, { duration: 600 }),
      T.tw(day, { k: 1 }, { duration: 420, easing: "out", onUpdate: () => Gfx3D.setDim(day.k) }),
    ]);
    try {
      if (!T.skipped) Board3D.scene.add(light);
      // strength gathers
      Sound.servo(0.5); Sound.gather(0.95);
      T.tw(U, { surge: 1 }, { duration: 800, easing: "in" });
      T.tw(k, { might: 1 }, { duration: 850, easing: "in" });
      const s = { t: 0 };
      const poised = w ? T.tw(k, { arms: 1, bend: -0.16, squat: 0.12 }, { duration: 720, easing: "inOut" })
        : T.tw(k, { squat: 0.8 }, { duration: 240, easing: "inOut" }).then(() => T.tw(k, { squat: 0, rear: 1, arms: 1 }, { duration: 520, easing: "inOut" }));
      await Promise.all([poised, T.tw(s, { t: 1 }, { duration: 900, easing: "linear", onUpdate: () => {
        if (T.skipped) return;
        where(U.fists[0], a); where(U.fists[1], b);
        if (Math.random() < 0.7) RoboFX3D.draw(Math.random() < 0.5 ? a : b, HEX, 0.32);
        arcs.set([[a, b, Math.max(0, s.t - 0.35) * 0.9]]);
        light.position.copy(a).lerp(b, 0.5); light.intensity = 1.6 * s.t * s.t;
        Gfx3D.setDim(day.k = 1 - 0.2 * s.t);
      } })]);
      await T.pause(60);
      // and comes down
      if (arcs) arcs.set([]);
      Sound.swoosh(true);
      await T.tw(k, w ? { arms: 0, slam: 0.85, bend: 0.94, squat: 1.36 } : { rear: 0, squat: 0.7, bend: 0.13, arms: 0.15 }, { duration: w ? 140 : 120, easing: "in" });
      Sound.shockwave(); Sound.clank(true);
      Board3D.shake(0.42);
      if (!T.skipped) {
        where(U.fists[0], a); where(U.fists[1], b);
        from.copy(a).lerp(b, 0.5).setY(0.05);
        for (const p of [a, b]) { p.y = 0.1; RoboFX3D.sparks(p, 20, { dir: UP, wide: 1.3, speed: 3.2, hex: w ? 0xcfe6ff : 0xffb07a, life: 0.5 }); RoboFX3D.smoke(p, 4, { hex: 0x5d564c, size: 0.42, speed: 0.8, wide: 0.12, dense: 0.55 }); }
        RoboFX3D.wave(from, low, HEX, 2.7);
        // those who stand near feel it pass
        for (const p of Board3D.piecesGroup.children) {
          const far = Math.hypot(p.position.x - from.x, p.position.z - from.z);
          if (p === atk || p === def || far > 2.4 || Math.abs(p.position.y) > 0.001) continue;
          T.pause(far * 75).then(() => { if (!T.skipped) T.tw({ v: 0 }, { v: 1 }, { duration: 260, easing: "linear", onUpdate: v => { p.position.y = v < 1 ? Math.sin(Math.PI * v) * 0.07 * (1 - far / 2.6) : 0; } }); });
        }
      }
      // it runs along the ground
      const run = { t: 0 }, ends = [0, 1, 2, 3].map(() => V()), starts = [0, 1, 2, 3].map(() => V()); let puff = 0;
      await T.tw(run, { t: 1 }, { duration: SECS * 1000, easing: "linear", onUpdate: () => {
        if (T.skipped) return;
        ends.forEach((v, i) => { const off = (i - 1.5) * 0.17; v.copy(from).lerp(low, run.t).addScaledVector(side, off + rnd(-0.05, 0.05)).setY(rnd(0.05, 0.14)); starts[i].copy(from).lerp(low, Math.max(0, run.t - 0.55)).addScaledVector(side, off * 0.5).setY(0.05); });
        arcs.set(ends.map((v, i) => [starts[i], v, 0.9]));
        light.position.copy(from).lerp(low, run.t).setY(0.4); light.intensity = 3;
        if (run.t > puff) { puff += 0.2; for (const v of ends) RoboFX3D.smoke(v, 1, { dir, hex: 0x5d564c, size: 0.34, speed: 0.6, dense: 0.5 }); RoboFX3D.sparks(ends[1], 5, { dir: UP, wide: 1, speed: 2.2, hex: w ? 0xcfe6ff : 0xffb07a, life: 0.35 }); }
      } });
      if (arcs) arcs.end();
      Board3D.shake(0.3); Sound.thud();
      if (!T.skipped) { burst(mid, dir, { n: 44, big: 1.1 }); RoboFX3D.smoke(low, 6, { hex: 0x5d564c, size: 0.5, speed: 0.9, wide: 0.3, dense: 0.5 }); }
      def.userData.ending = async () => {
        T.tw(light, { intensity: 0 }, { duration: 380, onUpdate: () => {} });
        await Promise.all([T.breakUp(def, { dir: dir.clone().multiplyScalar(0.8), hot: w ? 0x6ab0ff : 0xff5a18, force: 1.25, lift: 1.45 }), T.pause(420).then(settle)]);
        Board3D.scene.remove(light);
        Gfx3D.setDim(1);
      };
    } finally {
      if (T.skipped) {
        if (arcs) arcs.end();
        Board3D.scene.remove(light); Gfx3D.setDim(1);
        for (const p of Board3D.piecesGroup.children) if (p !== atk && p !== def && p.position.y < 0.08) p.position.y = 0;
        Object.assign(k, { arms: 0, bend: 0, squat: 0, rear: 0, might: 0, slam: 0 }); U.surge = 0; def.userData.ending = null;
      }
    }
  }

  const STRIKE = { wp: blasters, bp: zap, wn: pounce, bn: charge, wb: skyfall, bb: swarm, wr: broadside, br: pistons, wq: laser, bq: laser, wk: shockwave, bk: shockwave };
  const strike = (atk, def, dir, T) => STRIKE[atk.userData.color + atk.userData.type](atk, def, dir, T);

  return { strike, reach, view };
})();
