"use strict";

/*
 * battle3d.js — cinematic capture battles fought ON the board.
 * The camera swoops down to the action, the attacker charges the defender,
 * strikes (melee / spell / golem slam), the defender topples and sinks,
 * and the attacker claims the square. Click anywhere to skip.
 */
const Battle3D = (() => {

  let skipped = false;
  let skipResolvers = [];

  const tw = (obj, props, opts) =>
    skipped ? (Object.assign(obj, props), opts?.onUpdate?.(1), Promise.resolve()) : Tween.to(obj, props, opts);
  const pause = ms => (skipped ? Promise.resolve() : Tween.wait(ms));

  // play an animation clip once; resolves early if the battle is skipped
  function clip(g, name) {
    if (skipped || !g.userData.skinned) return Promise.resolve();
    return Promise.race([
      g.userData.playOnce(name),
      new Promise(res => skipResolvers.push(res)),
    ]);
  }

  function skip() {
    if (skipped) return;
    skipped = true;
    DragonFire3D.stop();
    Magic3D.stop();
    Gfx3D.setDim(1);
    Tween.skipAll();
    for (const r of skipResolvers) r();
    skipResolvers = [];
  }

  const fighterName = piece => Pieces.NAMES[piece];

  function faceYaw(g, targetYaw, duration = 220) {
    const cur = g.rotation.y;
    let delta = (targetYaw - cur) % (Math.PI * 2);
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    return tw(g.rotation, { y: cur + delta }, { duration, easing: "inOut" });
  }

  async function meleeStrike(atk, def, dir, glowColor) {
    if (atk.userData.skinned) {
      const swing = clip(atk, atk.userData.attack);
      const heavy = /^[kr]$/.test(atk.userData.type) || (atk.userData.type === "p" && atk.userData.color === "w");   // halberds and great blades
      setTimeout(() => { if (!skipped) Sound.swoosh(heavy); }, 170);
      tw(atk.position, { x: atk.position.x + dir.x * 0.22, z: atk.position.z + dir.z * 0.22 },
         { duration: 260, easing: "inOut" });
      await pause(380);   // impact lands mid-clip
      Sound.clash(heavy);
      Board3D.spawnBurst(hitPoint(def), glowColor, 16);
      Board3D.shake(0.09);
      flashHit(def);
      clip(def, "Hit_A");
      await swing;
      return;
    }
    const armR = atk.userData.parts && atk.userData.parts.armR;
    const isLance = atk.userData.type === "n";
    // windup: raise the weapon arm (lancers couch instead of chopping)
    await Promise.all([
      tw(atk.rotation, { x: 0.24 }, { duration: 240, easing: "out" }),
      armR && !isLance ? tw(armR.rotation, { x: 2.4 }, { duration: 240, easing: "out" }) : null,
    ].filter(Boolean));
    await pause(90);
    // lunge + swing
    Sound.swoosh();
    setTimeout(() => { if (!skipped) Sound.clash(); }, 140);
    const lx = atk.position.x + dir.x * 0.45, lz = atk.position.z + dir.z * 0.45;
    await Promise.all([
      tw(atk.position, { x: lx, z: lz }, { duration: 150, easing: "in" }),
      tw(atk.rotation, { x: -0.32 }, { duration: 150, easing: "in" }),
      armR ? tw(armR.rotation, { x: isLance ? 1.5 : 0.5 }, { duration: 140, easing: "in" }) : null,
    ].filter(Boolean));
    Board3D.spawnBurst(hitPoint(def), glowColor, 16);
    Board3D.shake(0.09);
    flashHit(def);
    await pause(160);
    await Promise.all([
      tw(atk.position, { x: atk.position.x - dir.x * 0.3, z: atk.position.z - dir.z * 0.3 }, { duration: 260, easing: "out" }),
      tw(atk.rotation, { x: 0 }, { duration: 260, easing: "out" }),
      armR ? tw(armR.rotation, { x: atk.userData.restArmR || 0 }, { duration: 260, easing: "out" }) : null,
    ].filter(Boolean));
  }

  // ================= spells =================
  // Each caster has its own: the Ivory mage throws lightning, the Ivory
  // queen sends a wave of light off her blade, the Obsidian mage hurls a
  // fireball and the Obsidian queen calls a storm down from above.
  const SPELLS = { wb: "lightning", wq: "blade", bb: "fireball", bq: "void" };
  const SPELL_REACH = { lightning: 2.4, fireball: 2.4, storm: 2.6, void: 2.6, blade: 2.1 };
  const SPELL_COLOR = { lightning: 0x7fc8ff, blade: 0xffa53a, fireball: 0xff7a1e, storm: 0xb36bff, void: 0xb36bff };

  const hdr = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

  // unlit additive mesh, bright enough to bloom
  function glowMesh(geo, hex, k = 3, opacity = 1) {
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: hdr(hex, k), transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
  }

  function discard(obj) {
    Board3D.scene.remove(obj);
    obj.traverse(o => { if (o.material) o.material.dispose(); });
  }

  function flashLight(pos, hex, intensity, ms, range = 7) {
    if (skipped) return;
    const l = Board3D.glow(hex, intensity, range);
    l.position.copy(pos);
    Board3D.scene.add(l);
    const s = { i: intensity };
    Tween.to(s, { i: 0 }, { duration: ms, easing: "out", onUpdate: () => { l.intensity = s.i; } })
      .then(() => Board3D.scene.remove(l));
  }

  const castOrigin = (atk, dir) => atk.position.clone()
    .add(new THREE.Vector3(0, (atk.userData.height || 1.2) * 0.8, 0))
    .addScaledVector(dir, 0.3);

  // casting gesture; resolves when the caster has finished it
  function castPose(atk) {
    if ("castAmt" in atk.userData) {
      // pose-only caster: its arms are raised in code
      return (async () => {
        await tw(atk.userData, { castAmt: 1 }, { duration: 320, easing: "out" });
        await pause(650);
        await tw(atk.userData, { castAmt: 0 }, { duration: 380, easing: "inOut" });
      })();
    }
    if (atk.userData.skinned) return clip(atk, "Spellcast_Shoot");
    const armR = atk.userData.parts && atk.userData.parts.armR;
    return (async () => {
      await Promise.all([
        tw(atk.rotation, { x: 0.14 }, { duration: 300, easing: "out" }),
        armR ? tw(armR.rotation, { x: 2.9 }, { duration: 300, easing: "out" }) : null,
      ].filter(Boolean));
      await pause(500);
      tw(atk.rotation, { x: 0 }, { duration: 250, easing: "out" });
      if (armR) tw(armR.rotation, { x: atk.userData.restArmR || 0 }, { duration: 250, easing: "out" });
    })();
  }

  const UNIT_TUBE = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
  const Y_AXIS = new THREE.Vector3(0, 1, 0);

  // one jagged bolt between two points (rebuilt every few frames to flicker)
  function makeBolt(from, to, hex, width = 0.05, jag = 0.22, forks = 2) {
    const g = new THREE.Group();
    const axis = to.clone().sub(from);
    const side = new THREE.Vector3(axis.z, 0, -axis.x);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const up = axis.clone().cross(side).normalize();
    const n = Math.max(5, Math.round(axis.length() / 0.26));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const p = from.clone().lerp(to, i / n);
      if (i > 0 && i < n) {
        p.addScaledVector(side, (Math.random() - 0.5) * jag).addScaledVector(up, (Math.random() - 0.5) * jag);
      }
      pts.push(p);
    }
    const seg = (a, b, w, color, k, op) => {
      const m = glowMesh(UNIT_TUBE, color, k, op);
      const d = b.clone().sub(a), len = d.length();
      m.position.copy(a).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(Y_AXIS, d.normalize());
      m.scale.set(w, len, w);
      g.add(m);
    };
    for (let i = 0; i < n; i++) {
      seg(pts[i], pts[i + 1], width * 0.4, 0xffffff, 6, 1);
      seg(pts[i], pts[i + 1], width, hex, 2.2, 0.55);
    }
    for (let f = 0; f < forks; f++) {
      let a = pts[1 + Math.floor(Math.random() * (n - 1))].clone();
      for (let j = 0; j < 3; j++) {
        const b = a.clone().addScaledVector(axis, 0.07)
          .addScaledVector(side, (Math.random() - 0.5) * 0.5).addScaledVector(up, (Math.random() - 0.5) * 0.5);
        seg(a, b, width * 0.45, hex, 3, 0.8);
        a = b;
      }
    }
    return g;
  }

  async function flickerBolt(from, to, hex, times, width, jag) {
    for (let i = 0; i < times && !skipped; i++) {
      const b = makeBolt(from, to, hex, width, jag);
      Board3D.scene.add(b);
      await pause(48);
      discard(b);
    }
  }

  async function lightningSpell(atk, def, dir, hex) {
    Sound.magic();
    const cast = castPose(atk);
    const origin = () => (atk.userData.castFrom
      ? atk.userData.castFrom.getWorldPosition(new THREE.Vector3()) : castOrigin(atk, dir));
    const start = origin();
    const spark = glowMesh(new THREE.IcosahedronGeometry(0.07, 1), hex, 5);
    spark.position.copy(start);
    if (!skipped) Board3D.scene.add(spark);
    flashLight(start, hex, 2.5, 420, 4);
    const s = { k: 0.3 };
    await tw(s, { k: 1.5 }, { duration: 300, easing: "in", onUpdate: () => { spark.position.copy(origin()); spark.scale.setScalar(s.k * (0.8 + Math.random() * 0.4)); } });
    start.copy(origin());
    const end = hitPoint(def);
    Sound.zap();
    Board3D.shake(0.12);
    flashHit(def, 0xbfe4ff);
    clip(def, "Hit_A");
    flashLight(end, hex, 9, 480);
    Board3D.spawnBurst(end, 0xd8eeff, 22, 3.4);
    await flickerBolt(start, end, hex, 6, 0.05, 0.24);
    discard(spark);
    Board3D.spawnBurst(end, hex, 10, 1.6);
    await pause(140);
    await cast;
  }

  async function stormSpell(atk, def, dir, hex) {
    Sound.magic();
    const cast = castPose(atk);
    await pause(320);
    const end = hitPoint(def);
    Board3D.dustRing(def.position, hex);
    for (let j = 0; j < 5 && !skipped; j++) {
      const from = end.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 5.5, (Math.random() - 0.5) * 1.6));
      const foot = def.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.05, (Math.random() - 0.5) * 0.25));
      Sound.zap();
      Board3D.shake(0.1 + j * 0.035);
      flashHit(def, 0xe2c8ff);
      if (j === 0) clip(def, "Hit_A");
      flashLight(end, hex, 8, 320);
      Board3D.spawnBurst(foot, 0xe9d8ff, 12, 3);
      await flickerBolt(from, foot, hex, 3, 0.065, 0.34);
      await pause(70);
    }
    await pause(120);
    await cast;
  }

  // Nyx's void lance. She rises with her wings flung open while the light fails and
  // night streams into a small eclipse before her; then it pours out, drives her prey
  // back, and unmakes it (voidDeath). The magic itself is in voidfire3d.js.
  async function voidSpell(atk, def, dir, hex) {
    const POUR = 1.45, home = atk.position.clone(), prey = def.position.clone();
    const u = atk.userData.spell || { rise: 0, spread: 0, lean: 0, gale: new THREE.Vector3() };
    const tall = def.userData.height || 1, chest = (atk.userData.height || 1.5) * 0.72;
    const from = v => v.copy(atk.position).addScaledVector(dir, 0.46).setY(atk.position.y + chest + u.rise);
    const lift = def.userData.lift || 0, target = hitPoint(def).addScaledVector(dir, 0.08), eye = new THREE.Vector3();
    target.y += lift;
    const light = Board3D.glow(hex, 0, 7), back = new THREE.Vector3(-dir.x, 0, -dir.z);
    const dark = { k: 1 };
    // her wings fold and the light comes back once her prey is gone
    const settle = () => Promise.all([
      tw(u, { rise: 0, spread: 0, lean: 0 }, { duration: 620, easing: "inOut", onUpdate: () => u.gale.multiplyScalar(0.9) }),
      tw(dark, { k: 1 }, { duration: 420, easing: "out", onUpdate: () => Gfx3D.setDim(dark.k) }),
    ]);
    try {
      // 1. night gathers
      Sound.voidGather(0.95);
      if (!skipped) {
        Board3D.scene.add(light);
        VoidFire3D.gather(0.95, { from, hit: target, body: def, tall, lift });
      }
      const s = { t: 0 };
      tw(u, { spread: 1 }, { duration: 520, easing: "outBack" });
      await Promise.all([
        tw(u, { rise: 0.4, lean: 0.17 }, { duration: 850, easing: "inOut" }),
        tw(dark, { k: 0.45 }, { duration: 850, easing: "inOut", onUpdate: () => Gfx3D.setDim(dark.k) }),
        tw(s, { t: 1 }, {
          duration: 850, easing: "linear",
          onUpdate: () => {
            u.gale.copy(back).multiplyScalar(3.5 * s.t).setY(6.5 * s.t);          // the air is dragged up round her
            light.position.copy(from(eye));
            light.intensity = 3.2 * s.t * s.t;
          },
        }),
      ]);
      await pause(100);

      // 2. the lance
      Sound.voidLance(POUR);
      if (!skipped) VoidFire3D.loose({ pour: POUR, burn: POUR + 0.5, ground: prey });
      tw(u, { lean: -0.13 }, { duration: 130, easing: "out" });
      tw(atk.position, { x: home.x - dir.x * 0.1, z: home.z - dir.z * 0.1 }, { duration: 130, easing: "out" });
      Board3D.shake(0.07);
      let hit = false;
      const b = { t: 0 };
      await tw(b, { t: 1 }, {
        duration: POUR * 1000,
        onUpdate: () => {
          if (skipped) return;
          const now = performance.now(), full = Math.min(1, b.t * 9) * Math.min(1, (1 - b.t) * 8);
          u.gale.copy(back).multiplyScalar(13 * full).setY(2.5 * full);
          light.position.copy(target).addScaledVector(dir, -0.4).setY(target.y + 0.3);
          light.intensity = full * (6.5 + Math.sin(now * 0.037) * 1.2 + Math.random() * 1.6);
          Board3D.shake(0.03 * full);
          if (!hit && b.t > 0.1) {
            hit = true;
            Sound.voidHit();
            Board3D.shake(0.3);
            clip(def, "Hit_A");
            charred(def, 1500, 0x07040f, 0x6a1cff);
            // driven back, heels dug in
            tw(def.position, { x: prey.x + dir.x * 0.2, z: prey.z + dir.z * 0.2 }, { duration: 420, easing: "out" });
          }
          if (hit) def.rotation.z = Math.sin(now * 0.05) * 0.018;
        },
      });
      Board3D.scene.remove(light);
      def.userData.ending = () => voidDeath(def, settle);
      tw(atk.position, { x: home.x, z: home.z }, { duration: 420, easing: "inOut" });
    } finally {
      Board3D.scene.remove(light);
      if (skipped) {
        VoidFire3D.stop();
        Gfx3D.setDim(1);
        Object.assign(u, { rise: 0, spread: 0, lean: 0 });
        u.gale.set(0, 0, 0);
        def.userData.ending = null;
      }
    }
  }

  // Unmade: it comes apart into embers, which are drawn into a dark swirl, and the swirl snaps shut.
  async function voidDeath(def, settle) {
    const LAST = 1.15;
    const mid = (def.userData.height || 1) * 0.55 + (def.userData.lift || 0), base = def.position.clone(), sc = def.scale.clone();
    const sink = base.clone().setY(base.y + mid + 0.18), light = Board3D.glow(0x8a3cff, 0, 5);
    Sound.voidSwallow(LAST);
    if (!skipped) {
      VoidFire3D.unmake(sink, LAST);
      light.position.copy(sink);
      Board3D.scene.add(light);
    }
    const s = { t: 0 };
    await tw(s, { t: 1 }, {
      duration: LAST * 1000, easing: "linear",
      onUpdate: () => {
        // it holds for a moment, embers streaming off it, then goes all at once
        const k = Math.pow(Math.max(0, (s.t - 0.22) / 0.72), 2.2), left = Math.max(0.001, 1 - k);
        def.scale.set(sc.x * left, sc.y * left, sc.z * left);
        def.position.y = sink.y - (sink.y - base.y) * left;
        def.rotation.y += k * 0.16;
        light.intensity = 2.5 * s.t;
      },
    });
    def.visible = false;
    Board3D.scene.remove(light);
    if (!skipped) { Board3D.shake(0.16); flashLight(sink, 0xb58cff, 9, 420, 7); }
    await Promise.all([settle(), pause(420)]);
    Gfx3D.setDim(1);
  }

  async function fireballSpell(atk, def, dir, hex) {
    Sound.magic();
    const cast = castPose(atk);
    const start = castOrigin(atk, dir);
    const ball = glowMesh(new THREE.IcosahedronGeometry(0.11, 2), 0xffc45a, 5);
    const halo = glowMesh(new THREE.IcosahedronGeometry(0.2, 2), hex, 1.6, 0.6);
    ball.add(halo);
    ball.position.copy(start);
    const light = Board3D.glow(hex, 0, 6);
    if (!skipped) Board3D.scene.add(ball, light);
    const g = { k: 0.1 };
    await tw(g, { k: 1 }, {
      duration: 360, easing: "out",
      onUpdate: () => { ball.scale.setScalar(g.k); light.position.copy(ball.position); light.intensity = g.k * 3; },
    });
    Sound.fire();
    const end = hitPoint(def);
    const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 0.45, 0));
    const puffGeo = new THREE.IcosahedronGeometry(0.07, 0);
    const s = { t: 0 };
    await tw(s, { t: 1 }, {
      duration: 430, easing: "in",
      onUpdate: () => {
        const a = start.clone().lerp(mid, s.t), b = mid.clone().lerp(end, s.t);
        ball.position.copy(a.lerp(b, s.t));
        ball.rotation.x += 0.5;
        light.position.copy(ball.position);
        if (skipped) return;
        // flame trail
        const puff = glowMesh(puffGeo, Math.random() < 0.5 ? 0xffb347 : 0xff4a12, 2.6, 0.9);
        puff.position.copy(ball.position).add(new THREE.Vector3((Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1));
        Board3D.scene.add(puff);
        let life = 0.36;
        Board3D.addEffect(dt => {
          life -= dt;
          puff.position.y += dt * 0.5;
          puff.scale.setScalar(Math.max(0.01, life / 0.36) * 1.4);
          puff.material.opacity = Math.max(0, life / 0.36) * 0.9;
          if (life <= 0) { discard(puff); return false; }
          return true;
        });
      },
    });
    discard(ball);
    Board3D.scene.remove(light);
    // explosion
    Sound.whoomp();
    Board3D.shake(0.16);
    flashHit(def, 0xffb070);
    clip(def, "Hit_A");
    flashLight(end, hex, 10, 650, 9);
    Board3D.dustRing(def.position, hex);
    Board3D.spawnBurst(end, 0xffb347, 26, 3.6);
    Board3D.spawnBurst(end, 0x3a2418, 10, 2.4);
    if (!skipped) {
      for (const [color, k, size, ms] of [[0xffe6a0, 5, 0.75, 300], [hex, 2.5, 1.15, 460]]) {
        const shell = glowMesh(new THREE.SphereGeometry(1, 28, 18), color, k, 0.6);
        shell.position.copy(end);
        shell.scale.setScalar(0.12);
        Board3D.scene.add(shell);
        const e = { k: 0.12 };
        Tween.to(e, { k: size }, {
          duration: ms, easing: "out",
          onUpdate: v => { shell.scale.setScalar(e.k); shell.material.opacity = 0.6 * (1 - v); },
        }).then(() => discard(shell));
      }
    }
    await pause(260);
    await cast;
  }

  // The Seraph's judgement. She rises with her wings open while the sky brightens and
  // gold streams into her raised sword; as it falls, so does a pillar of holy fire, and
  // her prey goes up in sparks and feathers. The fire itself is in holyfire3d.js.
  async function bladeSpell(atk, def, dir, hex) {
    const POUR = 1.5, home = atk.position.clone(), prey = def.position.clone(), U = atk.userData;
    const u = U.spell || { rise: 0, spread: 0, lean: 0, blaze: 0, gale: new THREE.Vector3() };
    const lift = def.userData.lift || 0, tall = def.userData.height || 1, ground = prey.clone().setY(0);
    const tip = v => (U.tip ? U.tip(v).sub(Board3D.scene.position) : v.copy(castOrigin(atk, dir)));
    const light = Board3D.glow(0xffc860, 0, 9), eye = new THREE.Vector3(), day = { k: 1 };
    // the swing is held at its height while she gathers the light, then let go
    const swing = U.actions && U.actions[U.attack], HIGH = 0.43;
    const hold = t => { if (swing && !skipped) { swing.paused = true; swing.time = t; } };
    const ease = () => { if (swing) swing.paused = false; if (!skipped && U.play) U.play("Idle", 0.45); };
    const settle = () => Promise.all([
      tw(u, { rise: 0, spread: 0, lean: 0, blaze: 0 }, { duration: 560, easing: "inOut", onUpdate: () => u.gale.multiplyScalar(0.9) }),
      tw(day, { k: 1 }, { duration: 420, easing: "out", onUpdate: () => Gfx3D.setDim(day.k) }),
      ease(),
    ]);
    try {
      // 1. the sky opens
      Sound.holyGather(0.95);
      if (!skipped) {
        Board3D.scene.add(light);
        HolyFire3D.gather(1.05, { tip, at: ground, body: def, tall, lift });
      }
      clip(atk, U.attack);
      hold(0);
      const s = { t: 0 };
      tw(u, { spread: 1 }, { duration: 560, easing: "outBack" });
      await Promise.all([
        tw(u, { rise: 0.42, lean: 0.12, blaze: 1 }, { duration: 850, easing: "inOut" }),
        tw(day, { k: 1.08 }, { duration: 850, easing: "inOut", onUpdate: () => Gfx3D.setDim(day.k) }),
        tw(s, { t: 1 }, {
          duration: 850, easing: "inOut",
          onUpdate: () => {
            hold(HIGH * s.t);
            u.gale.set(0, 6 * s.t, 0);
            light.position.copy(tip(eye));
            light.intensity = 3 * s.t;
          },
        }),
      ]);
      await pause(110);

      // 2. the sword comes down
      Sound.swoosh(true);
      const f = { t: 0 };
      tw(u, { lean: -0.2, rise: 0.26 }, { duration: 210, easing: "in" });
      await tw(f, { t: 1 }, { duration: 210, easing: "in", onUpdate: () => hold(HIGH + 0.43 * f.t) });

      // 3. and the sky with it
      Sound.holyPillar(POUR);
      if (!skipped) HolyFire3D.loose({ pour: POUR });
      Board3D.shake(0.12);
      let hit = false;
      const b = { t: 0 };
      await tw(b, { t: 1 }, {
        duration: 620,
        onUpdate: () => {
          if (skipped) return;
          const now = performance.now();
          light.position.copy(ground).setY(0.7).addScaledVector(dir, -0.25);
          light.intensity = 5 + Math.sin(now * 0.041) * 0.7 + Math.random();
          u.gale.copy(dir).multiplyScalar(-9 * (1 - b.t * 0.6)).setY(3);
          Gfx3D.setDim(day.k = 1.08 + 0.4 * Math.pow(1 - b.t, 3));
          Board3D.shake(0.03);
          if (!hit && b.t > 0.14) {
            hit = true;
            Board3D.shake(0.32);
            clip(def, "Hit_A");
            charred(def, 520, 0xffe2a0, 0xffb347, 2.6);
          }
        },
      });
      def.userData.ending = () => holyDeath(def, POUR - 0.62, settle, light);
    } finally {
      if (skipped) {
        if (swing) swing.paused = false;
        Board3D.scene.remove(light);
        HolyFire3D.stop();
        Gfx3D.setDim(1);
        Object.assign(u, { rise: 0, spread: 0, lean: 0, blaze: 0 });
        u.gale.set(0, 0, 0);
        def.userData.ending = null;
      }
    }
  }

  // Taken by the light: it thins and rises, going up in sparks inside the pillar.
  async function holyDeath(def, secs, settle, light) {
    const base = def.position.clone(), sc = def.scale.clone(), s = { t: 0 };
    if (!skipped) HolyFire3D.unmake(secs * 0.85);
    await tw(s, { t: 1 }, {
      duration: secs * 1000, easing: "linear",
      onUpdate: () => {
        const k = Math.pow(s.t, 1.7), thin = Math.max(0.001, 1 - k);
        def.scale.set(sc.x * thin, sc.y * (1 + 0.35 * k) * Math.min(1, thin * 5), sc.z * thin);
        def.position.y = base.y + 0.55 * k;
        light.intensity = 5 * (1 - s.t * 0.7);
      },
    });
    def.visible = false;
    Board3D.scene.remove(light);
    Sound.holyChime();
    await Promise.all([settle(), pause(520)]);
    Gfx3D.setDim(1);
  }

  // ================= flying knights =================
  const HOVER = 0.85;

  // lift off and fly to a hover point short of the defender
  async function flyApproach(atk, to) {
    atk.userData.play("Fly", 0.15);
    const from = atk.position.clone();
    const s = { t: 0 };
    await tw(s, { t: 1 }, {
      duration: 760, easing: "inOut",
      onUpdate: () => {
        atk.position.x = from.x + (to.x - from.x) * s.t;
        atk.position.z = from.z + (to.z - from.z) * s.t;
        atk.position.y = HOVER * Math.sin(Math.min(1, s.t * 1.25) * Math.PI / 2);
      },
    });
  }

  // a soft round blot, so flames blend into each other instead of reading as balls
  const PUFF_TEX = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const SUNFIRE = [0xffe08a, 0xffc24a, 0xffa520];        // the phoenix burns white-gold
  const EMBERFIRE = [0xffa030, 0xff7a18, 0xff5210];      // deeper, so it shows against her gold
  const DRAGONFIRE = [0xffc45a, 0xff7a1e, 0xff3a12];     // the wyvern burns orange-red

  // one drifting puff of flame (or smoke): swells, then fades
  function puff(pos, vel, hex, size, life, smoke) {
    if (skipped) return;
    const m = new THREE.Sprite(new THREE.SpriteMaterial(smoke
      ? { map: PUFF_TEX, color: hex, transparent: true, opacity: 0.5, depthWrite: false }
      : { map: PUFF_TEX, color: hdr(hex, 1.25), transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
    const top = m.material.opacity;
    m.layers.set(1);                          // light and haze: the soft-shading pass must not take it for something solid
    m.position.copy(pos);
    m.scale.setScalar(size * 0.12);
    Board3D.scene.add(m);
    let age = 0;
    Board3D.addEffect(dt => {
      age += dt;
      const u = age / life;
      if (u >= 1 || skipped) { discard(m); return false; }
      m.position.addScaledVector(vel, dt);
      vel.y += dt * (smoke ? 0.9 : 1.6);        // heat rises
      const k = 0.3 * size * (0.4 + u * (smoke ? 1.8 : 1.1));
      m.scale.set(k, k * (smoke ? 1 : 1.45), 1);     // tongues of flame stand taller than wide
      m.material.opacity = top * (1 - u) * Math.min(1, u * 6);
      return true;
    });
  }

  const jitter = k => new THREE.Vector3((Math.random() - 0.5) * k, (Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
  const pick = a => a[Math.floor(Math.random() * a.length)];

  // the defender is wreathed in flame for a while
  function burnOn(def, ms, colors) {
    if (skipped) return;
    const h = def.userData.height || 1;
    let left = ms / 1000, acc = 0;
    Board3D.addEffect(dt => {
      left -= dt; acc += dt;
      if (left <= 0 || skipped || !def.parent) return false;
      while (acc > 0.012) {
        acc -= 0.012;
        const a = Math.random() * Math.PI * 2, r = 0.12 + Math.random() * 0.16;
        const p = def.position.clone().add(new THREE.Vector3(Math.cos(a) * r, (def.userData.lift || 0) + Math.random() * h * 0.75, Math.sin(a) * r));
        puff(p, new THREE.Vector3(0, 0.7 + Math.random() * 0.6, 0), pick(colors), 0.55 + Math.random() * 0.45, 0.42);
      }
      return true;
    });
  }

  // a ring of flame licking up around a square
  function fireRing(pos, ms, colors) {
    if (skipped) return;
    let left = ms / 1000, acc = 0;
    const total = left;
    Board3D.addEffect(dt => {
      left -= dt; acc += dt;
      if (left <= 0 || skipped) return false;
      const r = 0.2 + 0.32 * Math.min(1, (total - left) * 5);     // the ring races outward
      while (acc > 0.01) {
        acc -= 0.01;
        const a = Math.random() * Math.PI * 2;
        puff(new THREE.Vector3(pos.x + Math.cos(a) * r, 0.08, pos.z + Math.sin(a) * r),
          new THREE.Vector3(0, 0.5 + Math.random() * 0.5, 0), pick(colors), 0.5 + Math.random() * 0.4, 0.4);
      }
      return true;
    });
  }

  // a scorch mark that slowly fades from the board
  function scorch(pos) {
    if (skipped) return;
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.46, 28), new THREE.MeshBasicMaterial({ color: 0x0a0706, transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(pos.x, 0.012, pos.z);
    Board3D.scene.add(m);
    const s = { o: 0 };
    Tween.to(s, { o: 0.6 }, { duration: 500, onUpdate: () => { m.material.opacity = s.o; } })
      .then(() => Tween.wait(1400))
      .then(() => Tween.to(s, { o: 0 }, { duration: 1600, onUpdate: () => { m.material.opacity = s.o; } }))
      .then(() => { discard(m); m.geometry.dispose(); });
  }

  // Burnt black: the figure darkens and chars while embers smoulder in the cracks.
  function charred(def, ms, sootHex = 0x0b0807, coalHex = 0x8a1c02, blaze = 0) {
    const skins = new Set();
    def.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.color && m.emissive) skins.add(m); });
    const was = [...skins].map(m => ({ m, color: m.color.clone(), emissive: m.emissive.clone(), k: m.emissiveIntensity, rough: m.roughness }));
    const soot = new THREE.Color(sootHex), coal = new THREE.Color(coalHex), s = { t: 0 };
    Tween.to(s, { t: 1 }, {
      duration: ms, easing: "out",
      onUpdate: () => {
        // coals flare and die down; a blaze only grows
        const glowing = blaze ? blaze * Math.min(1, s.t * 1.3) : Math.sin(Math.min(1, s.t * 1.15) * Math.PI) * (0.75 + Math.random() * 0.25);
        for (const { m, color, emissive, k, rough } of was) {
          m.color.copy(color).lerp(soot, s.t * 0.86);
          m.emissive.copy(emissive).lerp(coal, Math.min(1, s.t * 2));
          m.emissiveIntensity = k * (1 - s.t) + 0.55 * glowing;
          if (rough !== undefined) m.roughness = rough + (1 - rough) * s.t;
        }
      },
    });
  }

  // The wyvern hangs in the air, draws fire up from its belly, and pours it down on its prey.
  async function breathStrike(atk, def, dir) {
    const u = atk.userData, home = atk.position.clone(), BREATH = 1.3;
    const target = hitPoint(def), light = Board3D.glow(0xff6a1e, 0, 6.5);
    light.position.copy(target).addScaledVector(dir, -0.35);
    light.position.y += 0.35;

    // Its wings go up, clear of the fire, and stay there: two places in the beat have
    // them raised, so carry on to whichever comes next.
    const beat = u.actions.Fly, span = beat ? beat.getClip().duration : 1, at = beat ? (beat.time / span) % 1 : 0;
    const raise = [0.04, 0.53, 1.04, 1.53].find(p => p - at > 0.16) - at;
    const wings = p => { if (beat && !skipped) { beat.paused = true; beat.time = ((at + p) % 1) * span; } };

    try {
      // 1. rear back, the fire climbing from chest to throat
      Sound.roar();
      if (!skipped) {
        Board3D.scene.add(light);
        DragonFire3D.draw(0.9, { mouth: u.mouth, hit: target, body: def, tall: def.userData.height || 1 });
      }
      const s = { t: 0 };
      await Promise.all([
        tw(u, { headPitch: -0.62, jawOpen: 0.2 }, { duration: 610, easing: "inOut" }),
        tw(atk.rotation, { x: 0.27 }, { duration: 610, easing: "inOut" }),
        tw(atk.position, { x: home.x - dir.x * 0.12, y: home.y + 0.08, z: home.z - dir.z * 0.12 }, { duration: 610, easing: "inOut" }),
        tw(s, { t: 1 }, { duration: 610, easing: "inOut", onUpdate: () => { wings(raise * s.t); u.stoke(1.5 * s.t, s.t * 0.75); light.intensity = 0.8 * s.t; } }),
      ]);
      await pause(70);

      // 2. lunge, and let it go
      await Promise.all([
        tw(u, { headPitch: 0.38, jawOpen: 0.66 }, { duration: 140, easing: "in" }),
        tw(atk.rotation, { x: -0.1 }, { duration: 140, easing: "in" }),
        tw(atk.position, { x: home.x, y: home.y, z: home.z }, { duration: 140, easing: "in" }),
      ]);
      Sound.dragonBreath(BREATH + 0.15);
      if (!skipped) DragonFire3D.loose({ breath: BREATH, burn: BREATH + 0.75 });
      scorch(def.position);
      let hit = false;
      const b = { t: 0 };
      await tw(b, { t: 1 }, {
        duration: BREATH * 1000,
        onUpdate: () => {
          if (skipped) return;
          const now = performance.now(), full = Math.min(1, b.t * 7);
          light.intensity = full * (3.4 + Math.sin(now * 0.031) * 0.5 + Math.random() * 0.9);
          wings(raise + 0.035 * Math.sin(b.t * 13) * b.t);
          u.stoke(0.9 + Math.random() * 0.3, 0.7);
          u.headPitch = 0.38 + 0.05 * Math.sin(now * 0.011);
          Board3D.shake(0.014);
          if (!hit && b.t > 0.17) {
            hit = true;
            Board3D.shake(0.13);
            clip(def, "Hit_A");
            charred(def, 1250);
          }
        },
      });

      // 3. the last of it gutters out
      const e = { k: 1 };
      await Promise.all([
        tw(u, { headPitch: 0, jawOpen: 0 }, { duration: 300, easing: "out" }),
        tw(atk.rotation, { x: 0 }, { duration: 300, easing: "out" }),
        tw(e, { k: 0 }, { duration: 300, easing: "out", onUpdate: () => { u.stoke(0.9 * e.k, 0.7); light.intensity = 3 * e.k; } }),
      ]);
    } finally {
      Board3D.scene.remove(light);
      u.stoke(0, 0);
      if (beat) beat.paused = false;
      if (skipped) DragonFire3D.stop();
    }
  }

  // a burst of fire: two expanding shells, sparks and a flash
  function fireBlast(pos, hex) {
    flashLight(pos, hex, 10, 650, 9);
    Board3D.spawnBurst(pos, 0xffd27a, 26, 3.6);
    if (skipped) return;
    for (const [color, k, size, ms] of [[0xfff0b0, 4, 0.42, 280], [hex, 1.6, 0.68, 420]]) {
      const shell = glowMesh(new THREE.SphereGeometry(1, 28, 18), color, k, 0.6);
      shell.position.copy(pos);
      shell.scale.setScalar(0.12);
      Board3D.scene.add(shell);
      const e = { k: 0.12 };
      Tween.to(e, { k: size }, {
        duration: ms, easing: "out",
        onUpdate: v => { shell.scale.setScalar(e.k); shell.material.opacity = 0.6 * (1 - v); },
      }).then(() => discard(shell));
    }
  }

  // the phoenix burns down to a pile of glowing ash
  async function ashDeath(def) {
    const hex = 0xffb347;
    const body = def.position.clone().add(new THREE.Vector3(0, def.userData.lift || 0.6, 0));
    Sound.fire();
    fireBlast(body, hex);
    const pile = new THREE.Group();
    pile.position.set(def.position.x, 0.065, def.position.z);
    const heap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.14, 12), new THREE.MeshStandardMaterial({ color: 0x2b2623, roughness: 1, flatShading: true }));
    heap.position.y = 0.07;
    pile.add(heap);
    const coals = [];
    for (let i = 0; i < 9; i++) {
      const c = glowMesh(new THREE.IcosahedronGeometry(0.022, 0), i % 2 ? 0xff7a1e : 0xffd27a, 3.5);
      const a = i * 2.4, r = 0.05 + (i % 4) * 0.045;
      c.position.set(Math.cos(a) * r, 0.05 + (0.2 - r) * 0.4, Math.sin(a) * r);
      pile.add(c);
      coals.push(c);
    }
    pile.scale.setScalar(0.01);
    if (!skipped) Board3D.scene.add(pile);
    const s = { k: 1 };
    await tw(s, { k: 0.02 }, {
      duration: 620, easing: "in",
      onUpdate: v => {
        def.scale.setScalar(s.k);
        def.position.y = -(def.userData.lift || 0.6) * v * 0.9;       // the embers fall to the square
        pile.scale.setScalar(Math.max(0.01, v));
        if (!skipped && Math.random() < 0.5) Board3D.spawnBurst(body.clone().setY(body.y * (1 - v) + 0.15), hex, 3, 1.6);
      },
    });
    def.visible = false;
    await pause(700);
    // the coals die, then the ash blows away
    const f = { k: 1 };
    Tween.to(f, { k: 0 }, {
      duration: 1100, easing: "in",
      onUpdate: () => { for (const c of coals) c.material.opacity = f.k; pile.scale.set(1, Math.max(0.05, f.k), 1); },
    }).then(() => discard(pile));
  }

  // a soft halo of light, for the heart of a fire
  function halo(hex, k, opacity) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({
      map: PUFF_TEX, color: hdr(hex, k), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    m.layers.set(1);
    return m;
  }

  // fire bursting out along the ground from a square
  function fireWave(pos, colors) {
    if (skipped) return;
    for (let i = 0; i < 54; i++) {
      const a = (i / 54) * Math.PI * 2 + Math.random() * 0.1, v = 1.9 + Math.random() * 1.1;
      puff(new THREE.Vector3(pos.x + Math.cos(a) * 0.18, 0.1 + Math.random() * 0.08, pos.z + Math.sin(a) * 0.18),
        new THREE.Vector3(Math.cos(a) * v, 0.1, Math.sin(a) * v), pick(colors), 1.1 + Math.random() * 0.8, 0.45 + Math.random() * 0.2);
    }
  }

  // a pillar of flame roaring up from a square
  function firePillar(pos, ms, colors) {
    if (skipped) return;
    let left = ms / 1000, acc = 0;
    const total = left;
    Board3D.addEffect(dt => {
      left -= dt; acc += dt;
      if (left <= 0 || skipped) return false;
      const k = Math.sqrt(left / total);                  // it sinks as it burns out
      while (acc > 0.005) {
        acc -= 0.005;
        const a = Math.random() * Math.PI * 2, r = Math.random() * 0.24;
        puff(new THREE.Vector3(pos.x + Math.cos(a) * r, 0.1, pos.z + Math.sin(a) * r),
          new THREE.Vector3(Math.cos(a) * 0.25, (1.9 + Math.random() * 2) * k, Math.sin(a) * 0.25), pick(colors), 1.1 + Math.random() * 1.1, 0.55 + Math.random() * 0.2);
      }
      if (Math.random() < 0.12) puff(new THREE.Vector3(pos.x, 1.2, pos.z).add(jitter(0.4)), new THREE.Vector3(0, 0.7, 0), 0x15100e, 1.5, 1.2, true);
      return true;
    });
  }

  // The phoenix's attack. She rises and sets herself alight, wings first; falls
  // on her prey as a comet; and climbs out of the blaze with her wings flung open.
  async function sunDive(atk, def, dir) {
    const u = atk.userData, lift = u.lift || 0;
    const up = atk.position.clone(), top = up.y + 0.22;
    const heart = () => new THREE.Vector3(0, lift + 0.42, 0).applyQuaternion(atk.quaternion).add(atk.position);
    const light = Board3D.glow(0xffb347, 0, 8), core = halo(0xff9a30, 0.9, 0);
    if (!skipped) Board3D.scene.add(light, core);
    const from = new THREE.Vector3(), to = new THREE.Vector3();
    let acc = 0, last = performance.now();
    // how many puffs are due since the last frame, at so many a second
    const due = rate => {
      const now = performance.now();
      acc += Math.min(0.1, (now - last) / 1000) * rate;
      last = now;
      const n = Math.floor(acc);
      acc -= n;
      return n;
    };
    // flame along the wings, reaching out from the shoulders: 0 = shoulder, 1 = tip.
    // The feathers run on well past the last bone, so the final stretch is longer.
    const wingFire = (n, reach, vel, size, life) => {
      for (let i = 0; i < n; i++) {
        const wing = pick(u.wings), last = wing.length - 2;
        const at = Math.pow(Math.random(), 0.5) * reach * (last + 2.1), k = Math.min(last, Math.floor(at));
        wing[k].getWorldPosition(from);
        wing[k + 1].getWorldPosition(to);
        puff(from.lerp(to, at - k).add(jitter(0.12)), vel.clone().add(jitter(0.25)), pick(EMBERFIRE), size * (0.6 + Math.random() * 0.6), life);
      }
    };
    // and over the rest of her, beak to tail
    const ahead = new THREE.Vector3();
    const bodyFire = (n, vel, size, life) => {
      ahead.set(0, 0, -1).applyQuaternion(atk.quaternion);
      for (let i = 0; i < n; i++) {
        puff(heart().addScaledVector(ahead, 0.45 - Math.random() * 1.2).add(jitter(0.5)), vel.clone().add(jitter(0.3)), pick(EMBERFIRE), size * (0.6 + Math.random() * 0.7), life);
      }
    };
    const shine = k => {
      const f = 0.9 + Math.random() * 0.2;
      light.position.copy(heart()).setY(Math.max(1.1, atk.position.y + lift + 0.42));
      light.intensity = 1.1 * k * f;
      core.position.copy(heart());
      core.scale.setScalar(1.7 * k * f);
      core.material.opacity = 0.22 * k;
      u.blaze(k);
    };

    try {
      // 1. ignite: a slow lift of the wings, and fire running out along them
      Sound.ignite(1);
      const s = { t: 0 };
      await Promise.all([
        tw(atk.position, { y: top }, { duration: 950, easing: "out" }),
        tw(atk.rotation, { x: 0.3 }, { duration: 950, easing: "inOut" }),
        tw(s, { t: 1 }, {
          duration: 950,
          onUpdate: () => {
            if (skipped) return;
            u.wingPose(0.6 + 0.2 * s.t);
            shine(s.t * 0.8);
            const n = due(110 + 230 * s.t * s.t);
            wingFire(Math.ceil(n * 0.7), Math.min(1, 0.15 + s.t * 1.3), new THREE.Vector3(0, 0.75, 0), 0.65 + 0.25 * s.t, 0.5);
            if (s.t > 0.35) bodyFire(Math.floor(n * 0.45), new THREE.Vector3(0, 0.8, 0), 0.8, 0.45);
            if (Math.random() < 0.4) {                     // the air itself is drawn in
              const c = heart(), p = c.clone().add(jitter(1).normalize().multiplyScalar(0.9));
              puff(p, c.sub(p).multiplyScalar(2.6), pick(SUNFIRE), 0.35, 0.34);
            }
          },
        }),
      ]);

      // 2. dive: wings folded, a comet with its tail hanging in the air behind
      Sound.screech();
      Sound.fire();
      const d = { t: 0 }, was = heart(), prev = heart(), pace = new THREE.Vector3();
      let clock = performance.now();
      await Promise.all([
        tw(atk.position, { x: def.position.x - dir.x * 0.62, z: def.position.z - dir.z * 0.62, y: 0.42 - lift }, { duration: 440, easing: "in" }),
        tw(atk.rotation, { x: -0.6 }, { duration: 300, easing: "inOut" }),
        tw(d, { t: 1 }, {
          duration: 440,
          onUpdate: () => {
            if (skipped) return;
            u.wingPose(0.8 + 0.42 * Math.min(1, d.t * 1.6));
            shine(0.8 + 0.4 * d.t);
            // laid down by distance, not time, so the trail is even however fast she falls
            const now = heart(), n = Math.floor(was.distanceTo(now) / 0.024);
            for (let i = 0; i < n; i++) {
              const p = was.clone().lerp(now, i / n);
              puff(p.clone().add(jitter(0.42)), dir.clone().multiplyScalar(-0.4).add(jitter(0.35)), pick(EMBERFIRE), 0.8 + Math.random() * 0.7, 0.4);
              if (i % 2 === 0) puff(p.add(jitter(0.2)), jitter(0.15), pick(DRAGONFIRE), 0.6 + Math.random() * 0.45, 0.9);      // the trail that lingers
            }
            if (n) was.copy(now);
            // wrapped around her: these flames fall with her, at nearly her own speed
            const t = performance.now(), here = heart(), m = due(330);
            if (t > clock) pace.copy(here).sub(prev).multiplyScalar(850 / (t - clock));
            prev.copy(here); clock = t;
            wingFire(m >> 1, 0.8, pace, 0.75, 0.26);
            bodyFire(m >> 1, pace, 0.85, 0.26);
          },
        }),
      ]);

      // 3. impact
      const hit = hitPoint(def);
      Sound.whoomp();
      Sound.boom();
      Sound.thud();
      flashLight(hit.clone().setY(1.5), 0xffa838, 5, 700, 9);
      for (let i = 0; i < 26; i++) {                         // embers thrown wide
        const v = jitter(1).normalize().multiplyScalar(1.2 + Math.random() * 1.6);
        puff(hit.clone(), v.setY(Math.abs(v.y) + 0.4), pick(EMBERFIRE), 0.22 + Math.random() * 0.12, 0.7 + Math.random() * 0.5);
      }
      fireWave(def.position, EMBERFIRE);
      firePillar(def.position, 800, EMBERFIRE);
      burnOn(def, 1700, SUNFIRE);
      scorch(def.position);
      Board3D.shake(0.2);
      flashHit(def, 0xff9a2a);
      clip(def, "Hit_A");
      await pause(130);

      // 4. out of the fire, wings flung wide
      Sound.wingbeat();
      const r = { t: 0 };
      last = performance.now();
      await Promise.all([
        tw(atk.position, { x: up.x, z: up.z, y: top }, { duration: 560, easing: "out" }),
        tw(atk.rotation, { x: 0.34 }, { duration: 420, easing: "out" }),
        tw(r, { t: 1 }, {
          duration: 820,
          onUpdate: () => {
            if (skipped) return;
            u.wingPose(1.42 + 0.17 * Math.min(1, r.t * 2.2));
            shine(1.1 * (1 - r.t * 0.75));
            const n = due(420 * (1 - r.t * 0.8));
            wingFire(Math.ceil(n * 0.7), 1, new THREE.Vector3(0, 0.2, 0), 0.95, 0.45);
            bodyFire(Math.floor(n * 0.3), new THREE.Vector3(0, -0.2, 0), 0.8, 0.4);
          },
        }),
      ]);
    } finally {
      Board3D.scene.remove(light);
      discard(core);
      u.blaze(0);
      u.wingPose(null);
    }
    await tw(atk.rotation, { x: 0 }, { duration: 200, easing: "out" });
  }

  // dive onto the defender, strike, and pull back up
  async function swoopStrike(atk, def, dir, glowColor) {
    const up = atk.position.clone();
    await tw(atk.rotation, { x: 0.35 }, { duration: 200, easing: "out" });     // rear back
    await Promise.all([
      tw(atk.position, { x: def.position.x - dir.x * 0.35, z: def.position.z - dir.z * 0.35, y: 0.3 }, { duration: 230, easing: "in" }),
      tw(atk.rotation, { x: -0.5 }, { duration: 230, easing: "in" }),
    ]);
    Sound.thud();
    Sound.clang();
    Board3D.spawnBurst(hitPoint(def), glowColor, 20, 3.2);
    Board3D.dustRing(def.position);
    Board3D.shake(0.15);
    flashHit(def);
    clip(def, "Hit_A");
    await pause(120);
    await Promise.all([
      tw(atk.position, { x: up.x, z: up.z, y: HOVER * 0.8 }, { duration: 380, easing: "out" }),
      tw(atk.rotation, { x: 0 }, { duration: 380, easing: "out" }),
    ]);
  }

  const SPELL_FN = { lightning: lightningSpell, storm: stormSpell, void: voidSpell, fireball: fireballSpell, blade: bladeSpell };

  // ---- the treant's attack: roots burst from the earth and drag its prey under ----
  const BARK = new THREE.MeshStandardMaterial({ color: 0x8d7c66, roughness: 0.95 });

  // a tapering root that coils up and inward around a piece
  function makeRoot(center, h, a0, turns, r0) {
    const pts = [];
    for (let i = 0; i <= 9; i++) {
      const u = i / 9, a = a0 + u * turns * Math.PI * 2;
      const r = r0 * (1 - u * 0.62) + Math.sin(u * 9 + a0) * 0.02;
      pts.push(new THREE.Vector3(center.x + Math.cos(a) * r, -0.12 + Math.pow(u, 0.8) * (h + 0.12), center.z + Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts), SEG = 40, RAD = 7;
    const geo = new THREE.TubeGeometry(curve, SEG, 0.075, RAD, false);
    const pos = geo.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= SEG; i++) {
      curve.getPointAt(i / SEG, c);
      const k = 1 - 0.85 * (i / SEG);                      // thick at the ground, a whip at the tip
      for (let j = 0; j <= RAD; j++) {
        const n = i * (RAD + 1) + j;
        v.fromBufferAttribute(pos, n).sub(c).multiplyScalar(k).add(c);
        pos.setXYZ(n, v.x, v.y, v.z);
      }
    }
    geo.computeVertexNormals();
    geo.setDrawRange(0, 0);
    const m = new THREE.Mesh(geo, BARK);
    m.castShadow = true;
    m.userData.full = geo.index.count;
    return m;
  }

  async function rootStrike(atk, def, dir) {
    const u = atk.userData, D = def.position.clone();
    Sound.magic();
    // rear up, limbs overhead
    await Promise.all([
      tw(u, { armRaise: 1 }, { duration: 520, easing: "out" }),
      tw(atk.rotation, { x: 0.16 }, { duration: 520, easing: "out" }),
    ]);
    await pause(140);
    // and bring them down on the earth
    await Promise.all([
      tw(u, { armRaise: 0.28 }, { duration: 170, easing: "in" }),
      tw(atk.rotation, { x: -0.3 }, { duration: 170, easing: "in" }),
    ]);
    Sound.thud();
    Sound.boom();
    Board3D.shake(0.22);
    const front = atk.position.clone().addScaledVector(dir, 0.45);
    Board3D.dustRing(front);
    // the ground splits in a jagged line toward the prey
    const cracks = [];
    if (!skipped) {
      const perp = new THREE.Vector3(-dir.z, 0, dir.x), len = front.distanceTo(D);
      const n = Math.max(3, Math.round(len / 0.22));
      let from = front.clone().setY(0.013);
      for (let i = 1; i <= n; i++) {
        const to = front.clone().lerp(D, i / n).addScaledVector(perp, i === n ? 0 : (Math.random() - 0.5) * 0.2).setY(0.013);
        const seg = new THREE.Mesh(new THREE.PlaneGeometry(0.05 + Math.random() * 0.04, from.distanceTo(to) * 1.08),
          new THREE.MeshBasicMaterial({ color: 0x120c08, transparent: true, opacity: 0.9, depthWrite: false }));
        seg.position.copy(from).lerp(to, 0.5);
        seg.rotation.x = -Math.PI / 2;
        seg.rotation.z = Math.atan2(to.x - from.x, to.z - from.z) + Math.PI;
        seg.visible = false;
        Board3D.scene.add(seg);
        cracks.push(seg);
        from = to;
      }
      const c = { k: 0 };
      let shown = 0;
      await tw(c, { k: 1 }, {
        duration: 90 + len * 150,
        onUpdate: () => {
          const upTo = Math.round(c.k * cracks.length);
          for (; shown < upTo; shown++) {
            cracks[shown].visible = true;
            Board3D.spawnBurst(cracks[shown].position, 0xbea573, 3, 1.4);
          }
        },
      });
    }
    // roots erupt around the prey and coil shut
    Sound.thud();
    Board3D.shake(0.16);
    Board3D.dustRing(D);
    Board3D.spawnBurst(D.clone().setY(0.15), 0x7fbf5a, 22, 3);
    const h = (def.userData.height || 1) + (def.userData.lift || 0) * 0.6;
    const roots = [];
    if (!skipped) {
      for (let i = 0; i < 6; i++) {
        const r = makeRoot(D, h * (0.7 + (i % 3) * 0.14), i * Math.PI / 3 + Math.random() * 0.4, (i % 2 ? 1 : -1) * (0.7 + Math.random() * 0.35), def.userData.heavy ? 0.52 : 0.4);
        Board3D.scene.add(r);
        roots.push(r);
      }
    }
    const grow = { k: 0 };
    let struck = false;
    await tw(grow, { k: 1 }, {
      duration: 520, easing: "out",
      onUpdate: () => {
        for (const r of roots) r.geometry.setDrawRange(0, Math.floor(grow.k * r.userData.full / 3) * 3);
        if (!struck && grow.k > 0.5) {
          struck = true;
          flashHit(def, 0x6fae4a);
          clip(def, "Hit_A");
          Board3D.spawnBurst(hitPoint(def), 0x7fbf5a, 14, 2.4);
        }
      },
    });
    def.userData.entangled = { roots, cracks };
    await Promise.all([
      tw(u, { armRaise: 0 }, { duration: 380, easing: "out" }),
      tw(atk.rotation, { x: 0 }, { duration: 380, easing: "out" }),
    ]);
  }

  // held fast by roots, the piece is drawn down into the earth
  async function rootDeath(def) {
    const { roots, cracks } = def.userData.entangled;
    const drop = (def.userData.height || 1) + (def.userData.lift || 0) + 0.35;
    Sound.death();
    const y0 = def.position.y, s = { k: 0 };
    let puffAt = 0;
    await tw(s, { k: 1 }, {
      duration: 900, easing: "in",
      onUpdate: () => {
        def.position.y = y0 - drop * s.k;
        def.rotation.z = Math.sin(s.k * 26) * 0.05 * (1 - s.k);           // struggling
        for (const r of roots) r.position.y = -drop * s.k;
        if (!skipped && s.k - puffAt > 0.12) { puffAt = s.k; Board3D.spawnBurst(new THREE.Vector3(def.position.x, 0.08, def.position.z), 0xbea573, 6, 1.8); }
      },
    });
    def.visible = false;
    Sound.thud();
    Board3D.dustRing(new THREE.Vector3(def.position.x, 0, def.position.z));
    Board3D.spawnBurst(new THREE.Vector3(def.position.x, 0.2, def.position.z), 0x7fbf5a, 16, 2.6);
    for (const r of roots) { Board3D.scene.remove(r); r.geometry.dispose(); }
    // the earth closes over
    const f = { o: 0.9 };
    Tween.to(f, { o: 0 }, { duration: 1400, onUpdate: () => { for (const c of cracks) c.material.opacity = f.o; } })
      .then(() => { for (const c of cracks) { discard(c); c.geometry.dispose(); } });
    await pause(250);
  }

  // the treant heaves both limbs overhead, swollen into great boughs, and brings them down
  async function branchSlam(atk, def, dir) {
    const u = atk.userData, D = def.position.clone();
    Sound.creak();
    await Promise.all([
      tw(u, { armRaise: 1.6, armGrow: 1 }, { duration: 620, easing: "out" }),
      tw(atk.rotation, { x: 0.24 }, { duration: 620, easing: "out" }),
      tw(atk.position, { y: 0.06 }, { duration: 620, easing: "out" }),
    ]);
    await pause(200);
    Sound.swoosh(true);
    const home = atk.position.clone();
    await Promise.all([
      tw(u, { armRaise: 0.62 }, { duration: 150, easing: "in" }),
      tw(atk.rotation, { x: -0.42 }, { duration: 150, easing: "in" }),
      tw(atk.position, { x: home.x + dir.x * 0.3, z: home.z + dir.z * 0.3, y: 0 }, { duration: 150, easing: "in" }),
    ]);
    Sound.woodCrack();
    Board3D.shake(0.3);
    Board3D.dustRing(D);
    flashHit(def);
    clip(def, "Hit_A");
    Board3D.spawnBurst(hitPoint(def), 0x8d6a45, 24, 3.6);                 // splinters
    Board3D.spawnBurst(hitPoint(def).setY(0.9), 0x7fbf5a, 18, 2.8);       // leaves shaken loose
    if (!skipped) {
      // the board cracks under the blow, and a shockwave rolls out
      const marks = [];
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * Math.PI * 2 + Math.random() * 0.5, len = 0.32 + Math.random() * 0.3;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.045, len),
          new THREE.MeshBasicMaterial({ color: 0x120c08, transparent: true, opacity: 0.85, depthWrite: false }));
        m.position.set(D.x + Math.sin(a) * (0.12 + len / 2), 0.013, D.z + Math.cos(a) * (0.12 + len / 2));
        m.rotation.x = -Math.PI / 2;
        m.rotation.z = a + Math.PI;
        Board3D.scene.add(m);
        marks.push(m);
      }
      const f = { o: 0.85 };
      Tween.wait(1100).then(() => Tween.to(f, { o: 0 }, { duration: 1500, onUpdate: () => { for (const m of marks) m.material.opacity = f.o; } }))
        .then(() => { for (const m of marks) { discard(m); m.geometry.dispose(); } });
      const wave = glowMesh(new THREE.RingGeometry(0.3, 0.42, 40), 0xd9c9a0, 1.2, 0.7);
      wave.rotation.x = -Math.PI / 2;
      wave.position.set(D.x, 0.05, D.z);
      Board3D.scene.add(wave);
      const w = { k: 1 };
      Tween.to(w, { k: 4.5 }, { duration: 480, easing: "out", onUpdate: v => { wave.scale.set(w.k, w.k, 1); wave.material.opacity = 0.7 * (1 - v); } })
        .then(() => { discard(wave); wave.geometry.dispose(); });
      // the blow drives the victim down for a moment
      const sq = { k: 1 };
      const sy = def.scale.y;
      Tween.to(sq, { k: 0.78 }, { duration: 80, onUpdate: () => { def.scale.y = sy * sq.k; } })
        .then(() => Tween.to(sq, { k: 1 }, { duration: 260, easing: "outBack", onUpdate: () => { def.scale.y = sy * sq.k; } }));
    }
    await pause(380);
    await Promise.all([
      tw(u, { armRaise: 0, armGrow: 0 }, { duration: 420, easing: "inOut" }),
      tw(atk.rotation, { x: 0 }, { duration: 420, easing: "out" }),
      tw(atk.position, { x: home.x, z: home.z }, { duration: 420, easing: "out" }),
    ]);
  }

  async function golemStrike(atk, def, dir, glowColor) {
    const p = atk.userData.parts || {};
    Sound.magic();
    // wind up: both fists overhead
    await Promise.all([
      p.armR ? tw(p.armR.rotation, { x: 2.7 }, { duration: 420, easing: "out" }) : null,
      p.armL ? tw(p.armL.rotation, { x: 2.7 }, { duration: 420, easing: "out" }) : null,
      tw(atk.rotation, { x: 0.18 }, { duration: 420, easing: "out" }),
    ].filter(Boolean));
    await pause(150);
    // double-fist slam
    Sound.thud();
    const lx = atk.position.x + dir.x * 0.4, lz = atk.position.z + dir.z * 0.4;
    await Promise.all([
      tw(atk.position, { x: lx, z: lz }, { duration: 150, easing: "in" }),
      tw(atk.rotation, { x: -0.35 }, { duration: 150, easing: "in" }),
      p.armR ? tw(p.armR.rotation, { x: 0.4 }, { duration: 140, easing: "in" }) : null,
      p.armL ? tw(p.armL.rotation, { x: 0.4 }, { duration: 140, easing: "in" }) : null,
    ].filter(Boolean));
    Board3D.dustRing(def.position);
    Board3D.spawnBurst(hitPoint(def), 0xbea573, 18, 3);
    Board3D.shake(0.2);
    flashHit(def);
    clip(def, "Hit_A");
    await pause(220);
    await Promise.all([
      tw(atk.position, { x: atk.position.x - dir.x * 0.25, z: atk.position.z - dir.z * 0.25 }, { duration: 280, easing: "out" }),
      tw(atk.rotation, { x: 0 }, { duration: 280, easing: "out" }),
      p.armR ? tw(p.armR.rotation, { x: 0 }, { duration: 280, easing: "out" }) : null,
      p.armL ? tw(p.armL.rotation, { x: 0 }, { duration: 280, easing: "out" }) : null,
    ].filter(Boolean));
  }

  function hitPoint(def) {
    return def.position.clone().add(new THREE.Vector3(0, (def.userData.height || 1) * 0.55, 0));
  }

  // brief emissive flash on every mesh of the defender
  function flashHit(def, hex = 0xff2222) {
    def.traverse(o => {
      if (o.isMesh && o.material && o.material.emissive) {
        const orig = o.material.emissive.getHex();
        const origI = o.material.emissiveIntensity;
        o.material.emissive.setHex(hex);
        o.material.emissiveIntensity = 0.9;
        setTimeout(() => {
          o.material.emissive.setHex(orig);
          o.material.emissiveIntensity = origI;
        }, 180);
      }
    });
  }

  async function death(def) {
    if (def.userData.ending) return def.userData.ending();
    if (def.userData.entangled) return rootDeath(def);
    if (def.userData.ashDeath) return ashDeath(def);
    Sound.death();
    if (def.userData.skinned && def.userData.actions.Death_A) {
      await clip(def, "Death_A");
      await pause(220);
      Board3D.spawnBurst(def.position.clone().add(new THREE.Vector3(0, 0.2, 0)),
        def.userData.color === "w" ? 0xd8d4c4 : 0x554e5e, 14);
      await tw(def.position, { y: -1.4 }, { duration: 500, easing: "in" });
      return;
    }
    const p = def.userData.parts || {};
    await Promise.all([
      tw(def.rotation, { x: def.rotation.x - 1.55 }, { duration: 420, easing: "in" }),
      p.armR ? tw(p.armR.rotation, { x: 2.4 }, { duration: 400, easing: "out" }) : null,
      p.armL ? tw(p.armL.rotation, { x: 2.1 }, { duration: 440, easing: "out" }) : null,
    ].filter(Boolean));
    Board3D.spawnBurst(def.position.clone().add(new THREE.Vector3(0, 0.25, 0)),
      def.userData.color === "w" ? 0xd8d4c4 : 0x554e5e, 14);
    await tw(def.position, { y: -1.7 }, { duration: 460, easing: "in" });
  }

  /**
   * move: the capture move about to be made (game not yet updated).
   * Returns when the scene completes or is skipped.
   */
  async function play(move, game) {
    skipped = !!window.__instantBattles;   // debug/testing hook
    const attackerPiece = game.board[move.from];
    const capSq = move.flags === "ep"
      ? move.to + (attackerPiece[0] === "w" ? 8 : -8)
      : move.to;
    const defenderPiece = game.board[capSq];
    const atk = Board3D.getPiece(move.from);
    const def = Board3D.removePiece(capSq);   // take over the map slot; keep visible
    if (!atk || !def) return;
    Board3D.scene.add(def);
    Board3D.trackAnim(def);   // keep the victim's animations running while detached

    const banner = document.getElementById("battle3d-banner");
    banner.innerHTML = `<span>${fighterName(attackerPiece)}</span><span class="bt-vs">⚔</span><span>${fighterName(defenderPiece)}</span><small>Tap to skip</small>`;
    banner.hidden = false;

    Board3D.onSkip(skip);

    const A = atk.position.clone();
    const D = def.position.clone();
    const dir = D.clone().sub(A).setY(0).normalize();

    // how close the attacker gets: sword's reach, or casting range
    const type = attackerPiece[1];
    const spell = (type === "b" || type === "q") ? SPELLS[attackerPiece] : null;
    const flyer = !!atk.userData.flyer;
    const reach = spell ? SPELL_REACH[spell] : flyer ? 1.25 : atk.userData.roots ? 2.1 : atk.userData.slam ? 1.0 : 0.95;
    const gap = Math.hypot(D.x - A.x, D.z - A.z);
    const stop = (flyer || gap - reach > 0.35) ? D.clone().sub(dir.clone().multiplyScalar(reach)) : A.clone();
    const fightGap = Math.hypot(D.x - stop.x, D.z - stop.z);

    // camera: swoop to a low side view of where the fight happens
    const mid = stop.clone().lerp(D, 0.5).setY(0);
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    if (perp.dot(Board3D.camera.position.clone().sub(mid)) < 0) perp.negate();
    // (stand further back, and look higher, for a phoenix's dive or a queen with her wings up)
    const grand = atk.userData.fireDive ? [0.9, 0.95] : spell === "void" || spell === "blade" ? [0.3 + (2.6 - fightGap) * 0.65, 0.78] : [0, 0.55];
    const camPos = perp.multiplyScalar(3.2 + fightGap * 0.65 + grand[0]).setY(1.9).multiplyScalar(Board3D.shotScale()).add(mid);
    const camRestore = Board3D.cinematicRestore;
    // clear the shot: hide bystanders standing between the camera and the fight
    const hidden = [];
    if (!skipped) {
      const look = mid.clone().setY(0.6);
      const view = look.clone().sub(camPos);
      const viewLen = view.length();
      view.normalize();
      for (const p of Board3D.piecesGroup.children) {
        if (p === atk || p === def || !p.visible) continue;
        const rel = p.position.clone().setY(0.6).sub(camPos);
        const along = rel.dot(view);
        const off = rel.clone().addScaledVector(view, -along).length();
        if (along > 0 && along < viewLen - 0.4 && off < 0.75 + fightGap * 0.5 * (along / viewLen)) {
          p.visible = false;
          hidden.push(p);
        }
      }
    }
    if (!skipped) await Board3D.cinematicTo(camPos, mid.clone().add(new THREE.Vector3(0, grand[1], 0)), 620);

    // square off
    await Promise.all([faceYaw(atk, Board3D.yawFor(dir)), faceYaw(def, Board3D.yawFor(dir.clone().negate()))]);

    // approach: stop short of the defender
    const approachDist = Math.hypot(stop.x - A.x, stop.z - A.z);
    if (flyer) {
      if (skipped) atk.position.set(stop.x, 0, stop.z);
      else await flyApproach(atk, stop);
    } else if (approachDist > 0.35) {
      if (type === "n" && !atk.userData.skinned) {
        // gallop-leap over the battlefield
        const s = { t: 0 };
        await tw(s, { t: 1 }, {
          duration: 640, easing: "inOut",
          onUpdate: () => {
            atk.position.x = A.x + (stop.x - A.x) * s.t;
            atk.position.z = A.z + (stop.z - A.z) * s.t;
            atk.position.y = Math.sin(s.t * Math.PI) * 1.0;
            const tuck = Math.sin(s.t * Math.PI);
            for (const l of (atk.userData.parts && atk.userData.parts.legs) || []) {
              l.g.rotation.x = (l.g.position.z < 0 ? -0.7 : 0.7) * tuck;
            }
          },
        });
        Board3D.resetPose(atk);
      } else if (skipped) {
        atk.position.set(stop.x, 0, stop.z);
      } else {
        await Board3D.walkToPos(atk, stop.x, stop.z, 380 + approachDist * 170);
      }
    }
    await pause(240);

    const glowColor = Pieces3D.palette(attackerPiece[0]).glow;
    if (spell) await SPELL_FN[spell](atk, def, dir, SPELL_COLOR[spell]);
    else if (flyer && atk.userData.breath) await breathStrike(atk, def, dir);
    else if (atk.userData.fireDive) await sunDive(atk, def, dir);
    else if (flyer) await swoopStrike(atk, def, dir, glowColor);
    else if (atk.userData.roots) await rootStrike(atk, def, dir);
    else if (atk.userData.slam) await branchSlam(atk, def, dir);
    else if (type === "r" && (!atk.userData.skinned || atk.userData.heavy)) await golemStrike(atk, def, dir, glowColor);
    else await meleeStrike(atk, def, dir, glowColor);

    await death(def);
    Board3D.scene.remove(def);
    Board3D.untrackAnim(def);

    // claim the square
    const claimDist = Math.hypot(D.x - atk.position.x, D.z - atk.position.z);
    if (flyer) {
      // glide in and land on the captured square
      await Promise.all([
        tw(atk.position, { x: D.x, z: D.z, y: 0 }, { duration: 520, easing: "inOut" }),
        faceYaw(atk, Board3D.factionYaw(atk.userData.color), 520),
      ]);
      atk.rotation.x = 0;
      if (!skipped) atk.userData.play("Idle", 0.3);
    } else if (!skipped && claimDist > (atk.userData.wingbeat ? 0.4 : 1.3)) {
      await Board3D.walkToPos(atk, D.x, D.z, 320 + claimDist * 170);
      await faceYaw(atk, Board3D.factionYaw(atk.userData.color), 220);
    } else {
      await Promise.all([
        tw(atk.position, { x: D.x, z: D.z, y: 0 }, { duration: 320, easing: "inOut" }),
        faceYaw(atk, Board3D.factionYaw(atk.userData.color), 320),
      ]);
    }
    atk.position.set(D.x, 0, D.z);
    if (!skipped && atk.userData.skinned) {
      clip(atk, "Cheer");     // victory flourish; commitMove fades back to Idle
      await pause(700);
    }
    await pause(skipped ? 0 : 240);

    for (const p of hidden) p.visible = true;
    banner.hidden = true;
    Board3D.onSkip(null);
    await camRestore(skipped ? 0 : 650);
  }

  return { play, skip, makeRoot };
})();
