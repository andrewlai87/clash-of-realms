"use strict";

/*
 * pieces3d.js — procedural blocky humanoid chess pieces (Crossy-Road-ish
 * chibi proportions). Each piece is a THREE.Group with origin at the tile
 * center, facing -z (white's forward). Board tile = 1 world unit.
 *
 * Limbs are pivot Groups so they can be animated:
 *   userData.parts = {
 *     legs: [{ g, phase }],   // hip/shoulder pivots for the walk cycle
 *     armR, armL,             // shoulder pivots (weapon arm = armR)
 *   }
 *   userData.restArmR         // resting rotation.x for the weapon arm
 *   userData.height           // approx top of head, for battle targeting
 */
const Pieces3D = (() => {

  function palette(color) {
    return color === "w" ? {
      body: 0xe8e0cc, cloth: 0x3d63ab, clothDark: 0x2b4779,
      trim: 0xc9a04e, steel: 0xc4cbd8, skin: 0xdfae83,
      hair: 0x6b4520, beard: 0xe0dcd2, stone: 0xcfc7b4, stoneDark: 0x9a9182,
      glow: 0x6fd2ff, horse: 0xece5d4,
    } : {
      body: 0x413e4c, cloth: 0x96303f, clothDark: 0x5e1e28,
      trim: 0xa5772e, steel: 0x7e8494, skin: 0xb99a8c,
      hair: 0x241d18, beard: 0xb4aec2, stone: 0x5c5650, stoneDark: 0x403b35,
      glow: 0xc86bff, horse: 0x4e453e,
    };
  }

  const WOOD = 0x6b4e2e;
  const EYE = 0x1c1a24;

  function mat(hex, opts = {}) {
    return new THREE.MeshStandardMaterial({
      color: hex,
      roughness: opts.roughness ?? 0.62,
      metalness: opts.metalness ?? 0.08,
      flatShading: true,
    });
  }
  function goldMat(hex) { return mat(hex, { roughness: 0.35, metalness: 0.75 }); }
  function steelMat(hex) { return mat(hex, { roughness: 0.4, metalness: 0.6 }); }
  function glowMat(hex) {
    return new THREE.MeshStandardMaterial({
      color: 0x111118, emissive: hex, emissiveIntensity: 2.2, roughness: 0.4,
    });
  }

  function add(parent, geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // pivot group (for limbs) at a given position
  function pivot(parent, x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const sph = (r, seg = 10) => new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2));
  const cyl = (rt, rb, h, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);
  const cone = (r, h, seg = 8) => new THREE.ConeGeometry(r, h, seg);

  function eyes(parent, P, y, z, dx = 0.038, r = 0.014) {
    add(parent, sph(r, 6), mat(EYE), -dx, y, z);
    add(parent, sph(r, 6), mat(EYE), dx, y, z);
  }

  // simple two-legged base; returns leg pivots
  function legs(g, P, hipX, hipY, legW, legH, bootMat) {
    const out = [];
    for (const side of [-1, 1]) {
      const hip = pivot(g, side * hipX, hipY, 0);
      add(hip, box(legW, legH, legW * 1.1), mat(P.clothDark), 0, -legH / 2, 0);
      add(hip, box(legW * 1.15, 0.07, legW * 1.6), bootMat || mat(P.clothDark), 0, -legH + 0.015, -legW * 0.25);
      out.push({ g: hip, phase: side === -1 ? 0 : Math.PI });
    }
    return out;
  }

  // ---------- Footman (pawn) ----------
  function pawn(g, P) {
    const parts = { legs: legs(g, P, 0.07, 0.34, 0.09, 0.34, mat(P.clothDark)) };
    // torso: armor with cloth tabard
    add(g, box(0.26, 0.28, 0.17), mat(P.body, { metalness: 0.3, roughness: 0.5 }), 0, 0.48, 0);
    add(g, box(0.15, 0.26, 0.02), mat(P.cloth), 0, 0.46, -0.09);
    add(g, box(0.27, 0.05, 0.18), mat(P.clothDark), 0, 0.355, 0);
    add(g, box(0.07, 0.06, 0.02), goldMat(P.trim), 0, 0.355, -0.09);
    // arms
    parts.armR = pivot(g, 0.16, 0.585, 0);
    parts.armL = pivot(g, -0.16, 0.585, 0);
    for (const a of [parts.armR, parts.armL]) {
      add(a, sph(0.06), mat(P.body, { metalness: 0.3 }), 0, 0.01, 0);
      add(a, box(0.08, 0.26, 0.09), mat(P.cloth), 0, -0.14, 0);
      add(a, sph(0.045), mat(P.skin), 0, -0.28, 0);
    }
    // spear (in right hand, sticking up)
    add(parts.armR, cyl(0.015, 0.015, 0.8, 7), mat(WOOD), 0, -0.08, -0.02);
    add(parts.armR, cone(0.03, 0.1, 8), steelMat(P.steel), 0, 0.37, -0.02);
    // shield (on left forearm)
    add(parts.armL, cyl(0.125, 0.125, 0.035, 12), mat(P.cloth), -0.07, -0.18, 0, 0, 0, Math.PI / 2);
    add(parts.armL, sph(0.04), goldMat(P.trim), -0.095, -0.18, 0);
    // head + helm
    add(g, sph(0.105), mat(P.skin), 0, 0.73, 0);
    eyes(g, P, 0.745, -0.093);
    add(g, new THREE.SphereGeometry(0.115, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
        mat(P.body, { metalness: 0.4, roughness: 0.4 }), 0, 0.735, 0);
    add(g, box(0.24, 0.03, 0.24), mat(P.body, { metalness: 0.4 }), 0, 0.735, 0);
    add(g, box(0.026, 0.08, 0.02), mat(P.body, { metalness: 0.4 }), 0, 0.72, -0.108);
    g.userData.parts = parts;
    g.userData.height = 0.86;
  }

  // ---------- Knight (armored rider on a blocky warhorse) ----------
  function knight(g, P) {
    const parts = { legs: [] };
    const horseMat = mat(P.horse);
    // horse legs (diagonal gallop pairs)
    for (const [x, z, phase] of [[-0.11, -0.21, 0], [0.11, 0.21, 0], [0.11, -0.21, Math.PI], [-0.11, 0.21, Math.PI]]) {
      const hip = pivot(g, x, 0.36, z);
      add(hip, box(0.07, 0.34, 0.08), horseMat, 0, -0.17, 0);
      add(hip, box(0.078, 0.05, 0.09), mat(P.stoneDark), 0, -0.335, 0);
      parts.legs.push({ g: hip, phase });
    }
    // body + caparison (cloth drape)
    add(g, box(0.3, 0.24, 0.62), horseMat, 0, 0.47, 0);
    add(g, box(0.34, 0.12, 0.66), mat(P.cloth), 0, 0.47, 0);
    add(g, box(0.35, 0.04, 0.67), goldMat(P.trim), 0, 0.405, 0);
    // neck + head
    add(g, box(0.13, 0.3, 0.17), horseMat, 0, 0.68, -0.26, -0.45, 0, 0);
    const head = add(g, box(0.11, 0.13, 0.3), horseMat, 0, 0.84, -0.4, -0.1, 0, 0);
    add(g, box(0.115, 0.04, 0.26), goldMat(P.trim), 0, 0.91, -0.42, -0.1, 0, 0);  // chanfron
    add(g, cone(0.03, 0.09, 6), horseMat, -0.045, 0.94, -0.32);
    add(g, cone(0.03, 0.09, 6), horseMat, 0.045, 0.94, -0.32);
    add(g, sph(0.02, 6), glowMat(P.glow), -0.058, 0.85, -0.5);
    add(g, sph(0.02, 6), glowMat(P.glow), 0.058, 0.85, -0.5);
    // mane + tail
    add(g, box(0.06, 0.3, 0.1), mat(P.hair), 0, 0.72, -0.15, -0.45, 0, 0);
    add(g, box(0.06, 0.26, 0.07), mat(P.hair), 0, 0.42, 0.33, 0.5, 0, 0);
    // rider
    const riderArmor = mat(P.body, { metalness: 0.35, roughness: 0.45 });
    add(g, box(0.18, 0.24, 0.13), riderArmor, 0, 0.74, 0.06);
    add(g, box(0.05, 0.16, 0.08), mat(P.clothDark), -0.16, 0.62, 0.04, 0.35, 0, 0);
    add(g, box(0.05, 0.16, 0.08), mat(P.clothDark), 0.16, 0.62, 0.04, 0.35, 0, 0);
    // great-helm fully enclosing the head, with visor slit + plume
    add(g, box(0.15, 0.15, 0.15), riderArmor, 0, 0.93, 0.06);
    add(g, box(0.12, 0.028, 0.02), mat(EYE), 0, 0.945, -0.021);
    add(g, cone(0.035, 0.15, 6), mat(P.cloth), 0, 1.07, 0.06);
    // lance arm
    parts.armR = pivot(g, 0.14, 0.8, 0.06);
    add(parts.armR, box(0.055, 0.16, 0.065), riderArmor, 0, -0.07, 0);
    add(parts.armR, cyl(0.018, 0.018, 0.9, 7), mat(WOOD), 0.025, 0.12, 0);
    add(parts.armR, cone(0.032, 0.1, 8), steelMat(P.steel), 0.025, 0.61, 0);
    add(parts.armR, box(0.018, 0.09, 0.14), mat(P.cloth), 0.025, 0.51, 0.07);
    g.userData.parts = parts;
    g.userData.height = 1.12;
  }

  // ---------- Battlemage (bishop) ----------
  function bishop(g, P) {
    const parts = { legs: [] };  // robed: glides
    add(g, cyl(0.13, 0.24, 0.52, 12), mat(P.cloth), 0, 0.26, 0);
    add(g, cyl(0.235, 0.245, 0.05, 12), mat(P.clothDark), 0, 0.045, 0);
    add(g, box(0.22, 0.2, 0.16), mat(P.cloth), 0, 0.58, 0);
    add(g, box(0.23, 0.04, 0.17), goldMat(P.trim), 0, 0.5, 0);
    parts.armR = pivot(g, 0.14, 0.64, 0);
    parts.armL = pivot(g, -0.14, 0.64, 0);
    for (const a of [parts.armR, parts.armL]) {
      add(a, box(0.11, 0.26, 0.12), mat(P.clothDark), 0, -0.12, 0);
      add(a, sph(0.04), mat(P.skin), 0, -0.26, 0);
    }
    // staff with glowing orb (right hand)
    add(parts.armR, cyl(0.014, 0.014, 0.85, 7), mat(WOOD), 0.02, -0.02, -0.02);
    add(parts.armR, cyl(0.03, 0.045, 0.05, 8), goldMat(P.trim), 0.02, 0.38, -0.02);
    const orb = add(parts.armR, sph(0.055, 8), glowMat(P.glow), 0.02, 0.44, -0.02);
    // head, beard, hat
    add(g, sph(0.1), mat(P.skin), 0, 0.86, 0);
    eyes(g, P, 0.88, -0.088, 0.036);
    const beard = add(g, cone(0.06, 0.17, 8), mat(P.beard), 0, 0.77, -0.06);
    beard.rotation.x = Math.PI;
    add(g, cyl(0.16, 0.16, 0.025, 12), mat(P.clothDark), 0, 0.945, 0);
    add(g, cone(0.11, 0.34, 10), mat(P.cloth), 0.012, 1.12, 0, 0, 0, -0.1);
    add(g, sph(0.024, 6), goldMat(P.trim), 0.045, 1.28, 0);
    g.userData.parts = parts;
    g.userData.height = 1.05;
    g.userData.animate = t => { orb.material.emissiveIntensity = 2.0 + Math.sin(t * 0.004) * 0.7; };
  }

  // ---------- Stone Golem (rook) ----------
  function rook(g, P) {
    const parts = { legs: [] };
    const stone = mat(P.stone, { roughness: 0.85 });
    const stoneD = mat(P.stoneDark, { roughness: 0.9 });
    // stumpy legs
    for (const side of [-1, 1]) {
      const hip = pivot(g, side * 0.12, 0.3, 0);
      add(hip, box(0.14, 0.26, 0.16), stone, 0, -0.13, 0);
      add(hip, box(0.17, 0.07, 0.21), stoneD, 0, -0.275, -0.015);
      parts.legs.push({ g: hip, phase: side === -1 ? 0 : Math.PI });
    }
    // massive torso
    add(g, box(0.42, 0.36, 0.28), stone, 0, 0.5, 0);
    add(g, box(0.3, 0.2, 0.05), stoneD, 0, 0.52, -0.15);
    add(g, box(0.05, 0.09, 0.02), glowMat(P.glow), 0, 0.52, -0.18);           // chest rune
    add(g, box(0.16, 0.15, 0.21), stone, -0.27, 0.66, 0);
    add(g, box(0.16, 0.15, 0.21), stone, 0.27, 0.66, 0);
    // arms with huge fists
    parts.armR = pivot(g, 0.3, 0.64, 0);
    parts.armL = pivot(g, -0.3, 0.64, 0);
    for (const a of [parts.armR, parts.armL]) {
      add(a, box(0.13, 0.3, 0.15), stone, 0, -0.14, 0);
      add(a, box(0.18, 0.16, 0.19), stoneD, 0, -0.36, 0);
    }
    // head with crenellated crown (a nod to the rook tower)
    add(g, box(0.17, 0.15, 0.16), stone, 0, 0.83, 0);
    add(g, sph(0.024, 6), glowMat(P.glow), -0.045, 0.84, -0.085);
    add(g, sph(0.024, 6), glowMat(P.glow), 0.045, 0.84, -0.085);
    for (const [x, z] of [[-0.06, -0.06], [0.06, -0.06], [-0.06, 0.06], [0.06, 0.06]]) {
      add(g, box(0.055, 0.08, 0.055), stone, x, 0.94, z);
    }
    g.userData.parts = parts;
    g.userData.height = 0.98;
    const e = g.children.filter(c => c.material && c.material.emissive);
    g.userData.animate = t => {
      const p = 1.8 + Math.sin(t * 0.003) * 0.5;
      for (const m of e) m.material.emissiveIntensity = p;
    };
  }

  // ---------- Sorceress-Queen ----------
  function queen(g, P) {
    const parts = { legs: [] };  // gowned: glides
    add(g, cyl(0.11, 0.23, 0.58, 12), mat(P.cloth), 0, 0.29, 0);
    add(g, cyl(0.225, 0.235, 0.04, 12), goldMat(P.trim), 0, 0.04, 0);
    add(g, box(0.2, 0.22, 0.14), mat(P.clothDark), 0, 0.66, 0);
    add(g, sph(0.02, 6), glowMat(P.glow), 0, 0.73, -0.075);                    // necklace gem
    parts.armR = pivot(g, 0.13, 0.72, 0);
    parts.armL = pivot(g, -0.13, 0.72, 0);
    for (const a of [parts.armR, parts.armL]) {
      add(a, box(0.06, 0.24, 0.07), mat(P.cloth), 0, -0.11, 0);
      add(a, sph(0.035), mat(P.skin), 0, -0.24, 0);
    }
    // scepter with floating gem
    add(parts.armR, cyl(0.011, 0.011, 0.5, 7), goldMat(P.trim), 0.015, -0.03, -0.015);
    const gem = add(parts.armR, new THREE.OctahedronGeometry(0.05), glowMat(P.glow), 0.015, 0.26, -0.015);
    // head, hair, crown
    add(g, sph(0.095), mat(P.skin), 0, 0.9, 0);
    eyes(g, P, 0.92, -0.083, 0.035);
    add(g, box(0.19, 0.3, 0.08), mat(P.hair), 0, 0.82, 0.08);
    add(g, new THREE.SphereGeometry(0.103, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(P.hair), 0, 0.905, 0.01);
    add(g, cyl(0.068, 0.075, 0.045, 10), goldMat(P.trim), 0, 1.01, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      add(g, cone(0.016, 0.055, 6), goldMat(P.trim), Math.cos(a) * 0.055, 1.055, Math.sin(a) * 0.055);
    }
    add(g, sph(0.02, 6), glowMat(P.glow), 0, 1.02, -0.068);
    g.userData.parts = parts;
    g.userData.height = 1.1;
    g.userData.animate = t => {
      gem.rotation.y = t * 0.0012;
      gem.material.emissiveIntensity = 2.0 + Math.sin(t * 0.0035) * 0.6;
    };
  }

  // ---------- High King ----------
  function king(g, P) {
    const armorMat = mat(P.body, { metalness: 0.35, roughness: 0.45 });
    const parts = { legs: legs(g, P, 0.08, 0.36, 0.1, 0.36, armorMat) };
    // torso, cape, tabard
    add(g, box(0.3, 0.3, 0.19), armorMat, 0, 0.53, 0);
    add(g, box(0.16, 0.28, 0.02), mat(P.cloth), 0, 0.5, -0.1);
    add(g, box(0.31, 0.05, 0.2), mat(P.clothDark), 0, 0.39, 0);
    add(g, box(0.08, 0.07, 0.02), goldMat(P.trim), 0, 0.39, -0.1);
    add(g, box(0.34, 0.52, 0.03), mat(P.clothDark), 0, 0.44, 0.13, 0.08, 0, 0);
    // pauldrons + arms
    parts.armR = pivot(g, 0.19, 0.655, 0);
    parts.armL = pivot(g, -0.19, 0.655, 0);
    for (const a of [parts.armR, parts.armL]) {
      add(a, sph(0.075), goldMat(P.trim), 0, 0.02, 0);
      add(a, box(0.09, 0.28, 0.1), armorMat, 0, -0.15, 0);
      add(a, sph(0.05), mat(P.skin), 0, -0.3, 0);
    }
    // greatsword (right hand, point down)
    add(parts.armR, sph(0.028, 6), goldMat(P.trim), 0, -0.24, 0);
    add(parts.armR, cyl(0.018, 0.018, 0.1, 7), mat(P.clothDark), 0, -0.3, 0);
    add(parts.armR, box(0.19, 0.035, 0.045), goldMat(P.trim), 0, -0.36, 0);
    add(parts.armR, box(0.05, 0.5, 0.016), steelMat(P.steel), 0, -0.62, 0);
    const tip = add(parts.armR, cone(0.026, 0.08, 4), steelMat(P.steel), 0, -0.9, 0);
    tip.rotation.x = Math.PI;
    tip.rotation.y = Math.PI / 4;
    // head, beard, crown
    add(g, sph(0.105), mat(P.skin), 0, 0.8, 0);
    eyes(g, P, 0.825, -0.092);
    const beard = add(g, cone(0.068, 0.19, 8), mat(P.beard), 0, 0.7, -0.055);
    beard.rotation.x = Math.PI;
    add(g, cyl(0.082, 0.09, 0.055, 10), goldMat(P.trim), 0, 0.92, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(g, cone(0.018, 0.06, 6), goldMat(P.trim), Math.cos(a) * 0.068, 0.975, Math.sin(a) * 0.068);
    }
    add(g, box(0.018, 0.09, 0.018), goldMat(P.trim), 0, 1.02, 0);
    add(g, box(0.06, 0.018, 0.018), goldMat(P.trim), 0, 1.035, 0);
    add(g, sph(0.022, 6), glowMat(P.glow), 0, 0.925, -0.085);
    g.userData.parts = parts;
    g.userData.height = 1.06;
    g.userData.restArmR = 0.32;   // sword held slightly forward at rest
  }

  const BUILDERS = { p: pawn, n: knight, b: bishop, r: rook, q: queen, k: king };

  function buildProcedural(type, color) {
    const g = new THREE.Group();
    const P = palette(color);
    g.userData = { type, color, height: 1, restArmR: 0 };
    BUILDERS[type](g, P);
    if (g.userData.parts && g.userData.parts.armR) {
      g.userData.parts.armR.rotation.x = g.userData.restArmR || 0;
    }
    if (color === "b") g.rotation.y = Math.PI;
    return g;
  }

  // ================= loading the characters =================
  // What each kind of piece is made from. A kind is ready the moment its own
  // files are in, so the board fills up as they arrive instead of all at once.

  const DIR = "assets/models/mx/";
  const NEEDS = {
    wp: ["castleguard", "props", "clips"], wn: ["phoenix"], wb: ["ganfaul", "clips"], wr: ["treeman"], wq: ["maria", "wings", "clips"], wk: ["paladin", "clips"],
    bp: ["paladin", "clips"], bn: ["wyvern"], bb: ["shadowmage"], br: ["golem"], bq: ["nyx", "wings"], bk: ["vampire", "clips"],
  };
  // a changed model gets a new name, so that kept downloads are replaced
  const FILE = { wyvern: "wyvern-2", nyx: "nyx-2" };
  // roughly how big each one is (MB, unpacked), so the progress bar moves at an even pace;
  // the clips are all small
  const SIZE = { castleguard: 1.01, props: 0.13, phoenix: 1.21, ganfaul: 0.76, treeman: 1.99, maria: 1.55, wings: 2.33, paladin: 1.10, wyvern: 4.84, shadowmage: 2.07, golem: 4.62, nyx: 0.84, vampire: 1.42 };
  const arrived = new Set();
  const ready = (type, color) => arrived.has(color + type);

  // Calls onArrival(done, total) each time another kind of piece can be built, and
  // onProgress(share) as the downloads come in, from 0 to 1.
  // Resolves when all have; false if any file never came (that piece is then
  // built from simple shapes).
  function load(onArrival, onProgress) {
    const kinds = Object.entries(NEEDS);
    let allThere = !!THREE.GLTFLoader;
    if (!allThere) { for (const [kind] of kinds) arrived.add(kind); return Promise.resolve(false); }
    const loader = new THREE.GLTFLoader();
    const weight = f => SIZE[f] || 0.1, share = {};
    for (const f of [...kinds.flatMap(([, files]) => files).filter(f => f !== "clips"), ...Object.values(MX_ANIMS)]) share[f] = 0;
    const whole = Object.keys(share).reduce((sum, f) => sum + weight(f), 0);
    const got = (file, k) => {
      share[file] = Math.max(share[file], k);          // a second try never takes the bar backwards
      if (onProgress) onProgress(Object.keys(share).reduce((sum, f) => sum + weight(f) * share[f], 0) / whole);
    };
    // (the last tenth of each is for unpacking it)
    const coming = file => e => got(file, Math.min(0.9, 0.9 * e.loaded / (weight(file) * 1e6)));
    const fetchModel = (file, use, tries = 2) => new Promise((res, rej) => loader.load(DIR + (FILE[file] || file) + ".glb", res, coming(file), rej)).then(use).catch(err => {
      if (tries > 1) return fetchModel(file, use, tries - 1);
      console.warn("model load failed:", file, err);
      allThere = false;
    }).then(() => got(file, 1));
    const special = {
      wyvern: g => { mountSrc = g; }, phoenix: g => { phxSrc = g; }, props: g => { armsSrc = g; }, shadowmage: g => { mageSrc = g; },
      ganfaul: g => { MX.ganfaul = g; openMage(g); }, vampire: g => { MX.vampire = g; openRobe(g); }, maria: g => { MX.maria = g; openGown(g); },
      wings: g => { prepWings(g); }, nyx: g => { nyxSrc = g; openNyx(g); }, treeman: g => { heavySrc.w = g; }, golem: g => { heavySrc.b = g; },
    };
    const jobs = {
      clips: Promise.all(Object.entries(MX_ANIMS).map(([name, file]) => fetchModel(file, g => {
        const clip = g.animations[0], hips = g.scene.getObjectByName(HIPS);
        if (!clip) return;
        clip.name = name;
        MX_SRC[name] = { clip, rest: hips ? hips.position.toArray() : [0, 1, 0] };
      }))),
    };
    for (const [, files] of kinds) for (const f of files) if (!jobs[f]) jobs[f] = fetchModel(f, special[f] || (g => { MX[f] = g; }));
    return Promise.all(kinds.map(([kind, files]) => Promise.all(files.map(f => jobs[f])).then(() => {
      arrived.add(kind);
      if (onArrival) onArrival(arrived.size, kinds.length);
    }))).then(() => allThere);
  }

  // small gold crown built from primitives, attached to the head bone
  function makeCrown(color, big) {
    const P = palette(color);
    const c = new THREE.Group();
    const r = big ? 0.13 : 0.11;
    add(c, cyl(r, r * 1.08, 0.09, 10), goldMat(P.trim), 0, 0.045, 0);
    const spikes = big ? 5 : 4;
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2;
      add(c, cone(0.03, 0.09, 6), goldMat(P.trim), Math.cos(a) * r * 0.82, 0.12, Math.sin(a) * r * 0.82);
    }
    add(c, sph(0.035, 6), glowMat(P.glow), 0, 0.05, -r * 0.95);
    return Gfx3D.fuse(c);
  }

  // a king's crown: tall points, a jewelled band, and arches closing over an orb
  function makeRoyalCrown(color) {
    const dark = color === "b";
    const c = new THREE.Group();
    const metal = dark ? mat(0x2b2530, { roughness: 0.3, metalness: 0.9 }) : goldMat(0xe2b23c);
    const trim = goldMat(dark ? 0x8a6a2c : 0xf3d27a);
    const gem = hex => new THREE.MeshStandardMaterial({ color: 0x120608, emissive: hex, emissiveIntensity: 1.6, roughness: 0.2 });
    const r = 0.14;
    metal.flatShading = trim.flatShading = false;
    add(c, cyl(r, r * 1.05, 0.075, 24), metal, 0, 0.04, 0);
    add(c, new THREE.TorusGeometry(r * 1.04, 0.012, 8, 28), trim, 0, 0.008, 0, Math.PI / 2);
    add(c, new THREE.TorusGeometry(r, 0.012, 8, 28), trim, 0, 0.078, 0, Math.PI / 2);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, tall = i % 2 === 0;
      const h = dark ? (tall ? 0.2 : 0.12) : (tall ? 0.13 : 0.08);
      add(c, cone(dark ? 0.02 : 0.028, h, 6), metal, Math.cos(a) * r * 0.95, 0.078 + h / 2, Math.sin(a) * r * 0.95);
      if (!dark && tall) add(c, sph(0.016, 8), trim, Math.cos(a) * r * 0.95, 0.078 + h, Math.sin(a) * r * 0.95);
      // jewels set around the band
      const ga = a + Math.PI / n;
      add(c, sph(0.018, 8), gem(dark ? 0xff1a2a : (i % 2 ? 0x2f7bff : 0xff2a3a)), Math.cos(ga) * r * 1.03, 0.042, Math.sin(ga) * r * 1.03);
    }
    if (!dark) {
      // velvet cap, with four arches meeting under an orb
      const cap = add(c, sph(r * 0.9, 16), new THREE.MeshStandardMaterial({ color: 0x1c3f8f, roughness: 0.95 }), 0, 0.09, 0);
      cap.scale.y = 0.75;
      for (let i = 0; i < 4; i++) {
        const arch = add(c, new THREE.TorusGeometry(r * 0.95, 0.011, 6, 16, Math.PI), trim, 0, 0.085, 0);
        arch.scale.y = 0.95;
        arch.rotation.y = (i / 4) * Math.PI;
      }
      add(c, sph(0.03, 12), trim, 0, 0.245, 0);
      add(c, box(0.014, 0.07, 0.014), trim, 0, 0.3, 0);
      add(c, box(0.045, 0.014, 0.014), trim, 0, 0.305, 0);
    } else {
      add(c, sph(0.026, 10), gem(0xff1a2a), 0, 0.05, -r * 1.04);
    }
    return Gfx3D.fuse(c);
  }

  let softTex = null;
  function softBlot() {
    if (softTex) return softTex;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(255,255,255,0.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return (softTex = new THREE.CanvasTexture(c));
  }

  // The High King's cloak: antique gold silk with woven fleurs-de-lis that
  // catch the light, and an embroidered border down the sides and along the hem.
  let brocade = null;
  function goldBrocade() {
    if (brocade) return brocade;
    const S = 512;
    const paint = (ground, woven, band, thread) => {
      const c = document.createElement("canvas");
      c.width = c.height = S;
      const x = c.getContext("2d");
      x.fillStyle = ground;
      x.fillRect(0, 0, S, S);
      x.fillStyle = x.strokeStyle = woven;
      const lily = () => {                     // a fleur-de-lis, about 40 across
        x.beginPath(); x.moveTo(0, -26); x.quadraticCurveTo(13, -10, 4, 5); x.lineTo(-4, 5); x.quadraticCurveTo(-13, -10, 0, -26); x.fill();
        x.lineWidth = 6; x.lineCap = "round";
        for (const k of [1, -1]) { x.beginPath(); x.moveTo(k * 5, 5); x.bezierCurveTo(k * 7, -10, k * 22, -16, k * 19, -1); x.stroke(); }
        x.fillRect(-12, 5, 24, 5);
        x.beginPath(); x.moveTo(-5, 10); x.lineTo(5, 10); x.lineTo(0, 22); x.fill();
      };
      const DX = 96, DY = 64;
      for (let r = -1; r <= S / DY + 1; r++) for (let k = -1; k <= S / DX + 1; k++) {
        x.save();
        x.translate(k * DX + (r & 1 ? DX / 2 : 0) + 16, r * DY);
        lily();
        x.lineWidth = 3;                       // the lattice they sit in
        x.beginPath(); x.moveTo(0, -DY + 18); x.quadraticCurveTo(DX * 0.42, -DY * 0.62, DX / 2, 0);
        x.moveTo(0, -DY + 18); x.quadraticCurveTo(-DX * 0.42, -DY * 0.62, -DX / 2, 0); x.stroke();
        x.restore();
      }
      const E = 34;                            // the border: left, right and hem
      x.fillStyle = band;
      x.fillRect(0, 0, E, S); x.fillRect(S - E, 0, E, S); x.fillRect(0, S - E, S, E);
      x.strokeStyle = x.fillStyle = thread;
      x.lineWidth = 4;
      for (const k of [4, E]) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k, S - k); x.lineTo(S - k, S - k); x.lineTo(S - k, 0); x.stroke(); }
      const bead = (u, v) => { x.beginPath(); x.moveTo(u, v - 9); x.lineTo(u + 8, v); x.lineTo(u, v + 9); x.lineTo(u - 8, v); x.fill(); };
      for (let i = 0; i < 20; i++) { const t = 10 + i * 25.5; bead(19, t); bead(S - 19, t); bead(t, S - 19); }
      const t = new THREE.CanvasTexture(c);
      t.anisotropy = 4;
      return t;
    };
    brocade = { color: paint("#8e6719", "#ae842a", "#67460f", "#dcb452"), sheen: paint("#a0a0a0", "#707070", "#a8a8a8", "#606060") };
    brocade.color.encoding = THREE.sRGBEncoding;
    return brocade;
  }

  // black steel to white enamel, keeping (and brightening) anything gilded
  const royalMaps = {};
  function royalTexture(tex) {
    if (royalMaps[tex.uuid]) return royalMaps[tex.uuid];
    const img = tex.image, c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i], g = px[i + 1], b = px[i + 2];
      const l = 0.3 * r + 0.59 * g + 0.11 * b;
      // warm, saturated pixels are trim, leather and cloth: turn them gold
      const warm = Math.max(0, Math.min(1, (r - b - 14) / 40));
      const en = Math.min(255, 96 + l * 2.1);
      px[i] = en * (1 - warm) + Math.min(255, 70 + l * 2.6) * warm;
      px[i + 1] = en * 0.97 * (1 - warm) + Math.min(255, 45 + l * 2.0) * warm;
      px[i + 2] = en * 0.9 * (1 - warm) + Math.min(255, l * 0.7) * warm;
    }
    ctx.putImageData(d, 0, 0);
    const out = tex.clone();
    out.source = new THREE.Source(c);
    out.needsUpdate = true;
    return (royalMaps[tex.uuid] = out);
  }

  // The Ivory Order wears white, silver and gold. The cloth in a figure's texture
  // is dyed area by area, keeping its folds, seams and wear; skin and hair are
  // left alone. Boxes are [x0, y0, x1, y1] in the 1024-pixel textures.
  const inBox = (x, y, [a, b, c, d]) => x >= a && x < c && y >= b && y < d;
  const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
  const DYES = {
    // the Legion's footmen: black plate, with every strap, cloth and gilded edge in blood red
    legion: (x, y, r, g, b, l) => {
      const warm = ramp(r - b, 12, 38), k = 10 + l * 0.8;
      return [k * 0.98 * (1 - warm) + (58 + l * 1.25) * warm, k * (1 - warm) + (6 + l * 0.16) * warm, k * 1.1 * (1 - warm) + (12 + l * 0.2) * warm];
    },
    castleguard: (() => {
      const crest = (x, y) => ((x - 148) / 44) ** 2 + ((y - 374) / 54) ** 2 < 1;
      const SKIN = [[245, 0, 530, 136], [824, 0, 1024, 412], [0, 440, 46, 770]], SLEEVES = [[14, 316, 58, 410], [225, 316, 284, 545], [274, 335, 572, 500], [588, 335, 890, 520], [0, 606, 64, 790], [230, 606, 282, 790]];
      const HOSE = [272, 616, 890, 832], KNEES = [272, 780, 892, 896], HEMS = [[28, 146, 252, 172], [28, 920, 256, 948]];
      return (x, y, r, g, b, l) => {
        if (crest(x, y) || SKIN.some(k => inBox(x, y, k)) || (r > 165 && r - b > 45 && g > r * 0.68)) return null;
        const red = ramp(r / (g + 6), 1.25, 1.6);
        if (red > 0.5 && (inBox(x, y, KNEES) || HEMS.some(k => inBox(x, y, k)))) return [70 + l * 2.1, 46 + l * 1.75, 10 + l * 0.95];       // gold bands
        if (red > 0) { const k = 88 + l * 2.1; return [k * red + r * (1 - red), k * 0.945 * red + g * (1 - red), k * 0.83 * red + b * (1 - red)]; }
        if (inBox(x, y, HOSE)) { const k = 70 + l * 1.7; return [k * 0.95, k * 0.98, k * 1.04]; }
        if (SLEEVES.some(k => inBox(x, y, k)) && b > r * 0.92) { const k = 88 + l * 1.5; return [k * 0.97, k * 0.97, k]; }
        if (l > 70 && r - b < 45) { const k = l * 1.3 + 2; return [k * 0.95, k * 0.985, k * 1.05]; }     // armour
        return [r * 1.15, g * 1.12, b * 1.08];                                                              // leather
      };
    })(),
    ganfaul: (() => {
      // [box, how bright the paint there is on average]: what becomes the blue robe
      const ROBE = [[[20, 268, 197, 600], 105], [[198, 0, 374, 176], 92], [[180, 344, 366, 462], 42], [[440, 786, 664, 950], 52], [[0, 740, 440, 992], 46]];
      const FACE = [0, 0, 204, 268], HAIR = [[664, 0, 842, 170], [366, 8, 472, 128]], GLOVE = [198, 176, 472, 364], SASH = [366, 385, 640, 612];
      const gold = l => [96 + l * 1.5, 66 + l * 1.25, 14 + l * 0.5];
      return (x, y, r, g, b, l) => {
        if (inBox(x, y, FACE)) return [r * 0.95 + 44, g * 1.05 + 36, b * 1.05 + 30];
        if (HAIR.some(k => inBox(x, y, k))) return [l * 0.95 + 62, l * 0.95 + 62, l * 0.95 + 64];
        const red = ramp(r / (g + 8), 1.35, 1.8);
        if (inBox(x, y, SASH) && red > 0.4) return [150 + l * 1.1, 146 + l * 1.1, 136 + l * 1.1];
        if (inBox(x, y, GLOVE)) { const k = 150 + l * 0.55; return [k, k * 0.98, k * 0.94]; }
        const robe = ROBE.find(k => inBox(x, y, k[0]));
        if (robe) {
          const skin = robe === ROBE[0], k = 0.8 + 0.22 * Math.min(2, l / robe[1]), blue = [32 * k, 54 * k, 130 * k];
          if (skin) {                                       // the stole down his front
            const off = Math.abs(x - 105);
            return off < 20 ? [226 * k, 220 * k, 206 * k] : off < 25 ? [196 * k, 150 * k, 66 * k] : blue;
          }
          if (red < 0.05) return blue;
          // the red piping is gold; the leather between is dyed with the rest
          const trim = red * ramp(r, 62, 84), thread = gold(l);
          return [0, 1, 2].map(i => blue[i] * (1 - trim) + thread[i] * trim);
        }
        const k = 40 + l * 1.4;
        return [k, k * 0.99, k];
      };
    })(),
  };
  // Touching up a model's paint by hand, before it is dyed.
  const RETOUCH = {
    // Half of this wizard's face was a demon's: the human half is mirrored over it.
    ganfaul: (ctx, img) => {
      const k = img.width / 1024, copy = (sx, sy, w, h, dx, dy) => ctx.drawImage(img, sx * k, sy * k, w * k, h * k, dx * k, dy * k, w * k, h * k);
      ctx.save();
      ctx.translate(202 * k, 0);
      ctx.scale(-1, 1);
      copy(0, 66, 101, 202, 0, 66);
      ctx.restore();
      ctx.fillStyle = "#b98a72";                       // his ears and what was a horn
      ctx.fillRect(36 * k, 0, 168 * k, 66 * k);
      copy(0, 210, 42, 44, 165, 206);                  // and both eyes match
    },
  };
  const dyed = {};
  function dyeTexture(tex, name) {
    if (dyed[name]) return dyed[name];
    const img = tex.image, c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    if (RETOUCH[name]) RETOUCH[name](ctx, img);
    const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data, k = 1024 / c.width;
    for (let i = 0; i < px.length; i += 4) {
      const n = i >> 2, r = px[i], g = px[i + 1], b = px[i + 2];
      const to = DYES[name]((n % c.width) * k, Math.floor(n / c.width) * k, r, g, b, 0.3 * r + 0.59 * g + 0.11 * b);
      if (to) { px[i] = to[0]; px[i + 1] = to[1]; px[i + 2] = to[2]; }
    }
    ctx.putImageData(d, 0, 0);
    const out = tex.clone();
    out.source = new THREE.Source(c);
    out.needsUpdate = true;
    return (dyed[name] = out);
  }

  // The Archmage's model is a warlock in armor. A good bishop wears vestments: the
  // armor, spikes, pouches and split skirt are taken away, along with whatever of him
  // the new robe always covers (so it can't poke through), and a mantle and wide sleeves
  // are sewn to his body in their place. The hat and the robe's skirt come later.
  const VEST = { blue: [0.017, 0.045, 0.27], white: [0.72, 0.69, 0.62], gold: [0.62, 0.36, 0.07] };       // as light, not as paint
  const MAGE_WAIST = 1.3;
  function openMage(gltf) {
    const KEEP = [[250, 1458], [4678, 5644], [6201, 6274], [6335, 7847], [7876, 8676]];      // the parts of the model that stay
    let man = null;
    gltf.scene.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.position.count === 8742) man = o; });
    if (!man) return;
    const { position: p, skinIndex: at, skinWeight: by } = man.geometry.attributes, get = ["getX", "getY", "getZ", "getW"];
    const main = Array.from({ length: p.count }, (_, i) => man.skeleton.bones[at[get.reduce((m, n) => (by[n](i) > by[m](i) ? n : m))](i)].name.replace("mixamorig", ""));
    // one hand was a demon's: its claws are drawn in to a gloved man's fingertips
    const joint = new THREE.Vector3(), toe = new THREE.Vector3(), inv = new THREE.Matrix4().copy(man.bindMatrix).invert();
    man.skeleton.bones.forEach((b, n) => {
      if (!/LeftHand(Thumb|Index|Middle|Ring|Pinky)3$/.test(b.name)) return;
      joint.setFromMatrixPosition(new THREE.Matrix4().copy(man.skeleton.boneInverses[n]).invert()).applyMatrix4(inv);
      main.forEach((bone, i) => {
        if ("mixamorig" + bone !== b.name) return;
        toe.fromBufferAttribute(p, i).sub(joint);
        toe.x *= 0.42; toe.y *= 0.8; toe.z *= /Thumb/.test(bone) ? 0.6 : 0.8;
        toe.add(joint);
        p.setXYZ(i, toe.x, toe.y, toe.z);
      });
    });
    gltf.waist = [];
    const body = [];                       // his bare figure, which the mantle is fitted over
    for (let i = 0; i < p.count; i++) {
      if (!(i >= 6335 && i <= 8221) && !(i >= 250 && i <= 1458)) continue;
      if (/^(Hips|Spine)$/.test(main[i]) && Math.abs(p.getY(i) - MAGE_WAIST) < 0.045) gltf.waist.push([p.getX(i), p.getZ(i)]);
      if (/^(Spine[12]?|Neck|(Left|Right)(Shoulder|Arm|ForeArm))$/.test(main[i])) body.push(i);
    }
    const off = main.map((_, i) => !KEEP.some(([a, b]) => i >= a && i <= b));
    dropTriangles(man.geometry, (a, b, c) => off[a] || off[b] || off[c]);

    // ---- sewing: sheets of cloth that move with whatever part of him lies under them ----
    const pos = [], col = [], idx = [], si = [], sw = [];
    const B = body.map(i => [p.getX(i), p.getY(i), p.getZ(i)]), over = B.slice(), bones = man.skeleton.bones.length;
    const sew = (rows, cols, shape, hue, fit, ring) => {
      const P = [], wrap = c => (c + cols) % cols;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) P.push(shape(r / (rows - 1), c / cols * Math.PI * 2));
      if (fit) {
        // lay it over him: wherever he stands out past the cloth, it is let out
        const N = P.map((q, k) => {
          const r = Math.floor(k / cols), c = k % cols, a = P[r * cols + wrap(c - 1)], b = P[r * cols + wrap(c + 1)], u = P[Math.max(0, r - 1) * cols + c], d = P[Math.min(rows - 1, r + 1) * cols + c];
          const e = [0, 1, 2].map(n => b[n] - a[n]), f = [0, 1, 2].map(n => d[n] - u[n]);
          const x = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...x) || 1;
          return x.map(n => n / l);
        });
        let out = P.map((q, k) => {
          let most = 0;
          for (const b of over) {
            const x = b[0] - q[0], y = b[1] - q[1], z = b[2] - q[2], h = x * N[k][0] + y * N[k][1] + z * N[k][2];
            if (h + fit > most && h < 0.09 && x * x + y * y + z * z - h * h < 0.0016) most = h + fit;
          }
          return most;
        });
        for (let n = 0; n < 3; n++) out = out.map((h, k) => { const r = Math.floor(k / cols), c = k % cols; return Math.max(h * 0.9, (out[r * cols + wrap(c - 1)] + out[r * cols + wrap(c + 1)] + out[Math.max(0, r - 1) * cols + c] + out[Math.min(rows - 1, r + 1) * cols + c]) / 4); });
        P.forEach((q, k) => { for (let n = 0; n < 3; n++) q[n] += N[k][n] * out[k]; });
      }
      let W = P.map(q => {
        const near = [], w = new Float32Array(bones);                // the ten nearest points of his body
        for (let k = 0; k < B.length; k++) {
          const b = B[k], x = b[0] - q[0], y = b[1] - q[1], z = b[2] - q[2], d = x * x + y * y + z * z;
          if (near.length === 10 && d >= near[9][0]) continue;
          let n = near.length === 10 ? 9 : near.length;
          for (; n && near[n - 1][0] > d; n--) near[n] = near[n - 1];
          near[n] = [d, body[k]];
        }
        for (const [d, i] of near) for (const n of get) w[at[n](i)] += by[n](i) / (0.0004 + d);
        const all = w.reduce((a, b) => a + b, 0);
        return w.map(x => x / all);
      });
      for (let n = 0; n < 4; n++) W = W.map((w, k) => {
        const r = Math.floor(k / cols), c = k % cols, a = W[r * cols + wrap(c - 1)], b = W[r * cols + wrap(c + 1)], u = W[Math.max(0, r - 1) * cols + c], d = W[Math.min(rows - 1, r + 1) * cols + c];
        return w.map((x, i) => (x * 2 + a[i] + b[i] + u[i] + d[i]) / 6);
      });
      // each strip between two rows has one hue; where the hue changes, the row is laid twice
      let last = null, from = 0;
      const lay = (r, h) => {
        const start = pos.length / 3;
        for (let c = 0; c < cols; c++) {
          const k = r * cols + c, top = Array.from(W[k], (w, i) => [w, i]).sort((a, b) => b[0] - a[0]).slice(0, 4), all = top.reduce((n, t) => n + t[0], 0);
          pos.push(...P[k]); col.push(...h);
          si.push(...top.map(t => t[1])); sw.push(...top.map(t => t[0] / all));
        }
        return start;
      };
      for (let r = 0; r + 1 < rows; r++) {
        const h = hue(r);
        if (h !== last) from = lay(r, h);
        const to = lay(r + 1, h);
        for (let c = 0; c < cols; c++) { const d = wrap(c + 1); idx.push(from + c, to + c, from + d, from + d, to + c, to + d); }
        last = h; from = to;
      }
    };
    // wide sleeves, closed round the upper arm and open at the wrist
    for (const s of [1, -1]) sew(11, 28, (t, a) => {
      const w = 0.084 + 0.062 * Math.pow(t, 2.2), f = 1 + 0.05 * t * Math.sin(a * 7 + s);
      return [s * (0.3 + 0.42 * t), 1.628 - 0.022 * t * t + Math.cos(a * s) * w * f, 0.002 + Math.sin(a * s) * w * f * 0.95];
    }, r => (r === 9 ? VEST.gold : r === 8 ? VEST.white : VEST.blue), 0.016);
    for (let n = 0; n < pos.length; n += 3) over.push(pos.slice(n, n + 3));                 // (the mantle lies over the sleeves)
    // the mantle: from his collar over the shoulders, lower in front and behind than on the arms
    const bend = (a, b, c, t) => a * (1 - t) * (1 - t) + 2 * b * t * (1 - t) + c * t * t;
    sew(15, 64, (t, a) => {
      const x = Math.cos(a), z = Math.sin(a), side = Math.pow(Math.abs(x), 2.4), deep = z > 0 ? 0.235 : 0.27;
      const fold = 0.009 * t * t * (Math.sin(a * 13 + 0.6 * Math.sin(a * 3)) + 0.5 * Math.sin(a * 21 + 1));
      return [x * (bend(0.078, 0.25, 0.4, t) + fold), bend(1.80, 1.775, 1.41 + 0.275 * side, t), -0.012 + z * (bend(0.085, deep, deep + 0.012, t) + fold)];
    }, r => (r === 0 || r === 13 ? VEST.gold : VEST.white), 0.014);
    const geo = new THREE.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    geo.computeVertexNormals();
    const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide });
    cloth.name = "Vestment";
    const worn = new THREE.SkinnedMesh(geo, cloth);
    worn.name = "Vestments";
    man.parent.add(worn);
    worn.position.copy(man.position); worn.quaternion.copy(man.quaternion); worn.scale.copy(man.scale);
    worn.bind(man.skeleton, man.bindMatrix);
  }

  // The bishop's hat: a tall mitre, two stiff white shields that rise to a point in front
  // and behind with a fold between them, bordered and banded in gold, and two ribbons
  // down his back. In the model's own units, standing on y = 0.
  function makeMitre() {
    const hat = new THREE.Group(), W = 0.118, D = 0.145, LOW = 0.2, HIGH = 0.44, N = 72, ROWS = 12;
    const tall = x => HIGH - (HIGH - LOW) * Math.pow(Math.min(1, Math.abs(x)), 1.35);
    const wall = (a, t) => {                                             // a round his head, t from brow to edge
      const x = Math.cos(a), z = Math.sin(a), y = tall(x) * t, k = y / HIGH, belly = 1 + 0.13 * Math.sin(Math.min(1, k * 1.5) * Math.PI);
      return [x * W * belly, y, z * D * (belly - 0.62 * k * k)];
    };
    const pos = [], uv = [], idx = [];
    const put = (q, u, v) => { pos.push(...q); uv.push(u, v); return pos.length / 3 - 1; };
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= N; c++) {
      const q = wall(c / N * Math.PI * 2, r / ROWS);
      put(q, 0.5 + q[0] / (W * 2.4), q[1] / HIGH);
      if (r < ROWS && c < N) { const k = r * (N + 1) + c; idx.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2); }
    }
    // the fold between the two points: it dips in the middle
    const half = N / 2, first = pos.length / 3;
    for (let c = 0; c <= half; c++) for (let n = 0; n <= 6; n++) {
      const f = wall(c / N * Math.PI * 2, 1), b = wall(-c / N * Math.PI * 2, 1), t = n / 6;
      put([f[0], f[1] - 0.55 * (f[1] - LOW * 0.8) * Math.sin(t * Math.PI), f[2] + (b[2] - f[2]) * t], 0.27, 0.4);
      if (c < half && n < 6) { const k = first + c * 7 + n; idx.push(k, k + 1, k + 7, k + 1, k + 8, k + 7); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    hat.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: mitreCloth(), roughness: 0.62, side: THREE.DoubleSide })));
    const gold = new THREE.MeshStandardMaterial({ color: 0xdca63a, roughness: 0.38, metalness: 0.7 });
    const path = f => new THREE.CatmullRomCurve3(Array.from({ length: N }, (_, c) => new THREE.Vector3(...f(c / N * Math.PI * 2))), true);
    hat.add(new THREE.Mesh(new THREE.TubeGeometry(path(a => wall(a, 1)), 96, 0.0065, 6, true), gold));      // gold cord along the edges
    for (const y of [0.0, 0.17]) hat.add(new THREE.Mesh(new THREE.TubeGeometry(path(a => { const q = wall(a, y * HIGH / tall(Math.cos(a))); q[0] *= 1.02; q[2] *= 1.02; return q; }), 72, 0.006, 6, true), gold));
    const gem = new THREE.MeshStandardMaterial({ color: 0x1747d8, roughness: 0.12, metalness: 0.1, emissive: 0x0a2a9a, emissiveIntensity: 0.6 });
    for (const s of [1, -1]) {
      const q = wall(s * Math.PI / 2, 0.52), set = add(hat, sph(0.021, 12), gold, 0, q[1], q[2]), stone = add(hat, sph(0.016, 12), gem, 0, q[1], q[2] + s * 0.009);
      set.scale.set(1, 1.35, 0.4); stone.scale.set(1, 1.4, 0.6);
      add(hat, new THREE.OctahedronGeometry(0.017), gold, 0, HIGH + 0.014, wall(s * Math.PI / 2, 1)[2]).scale.y = 1.5;
    }
    hat.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    return Gfx3D.fuse(hat);
  }
  // white silk embroidered in gold: a broad band at the brow, a stripe up to the point
  let mitreSilk = null;
  function mitreCloth() {
    if (mitreSilk) return mitreSilk;
    const S = 256, c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = c.height = S;
    g.fillStyle = "#f1ece0"; g.fillRect(0, 0, S, S);
    g.fillStyle = "#cf9a34";
    g.fillRect(0, S * 0.83, S, S * 0.17);
    g.fillRect(S * 0.43, 0, S * 0.14, S);
    g.fillStyle = "#f7e2a4";
    for (let i = 0; i < 16; i++) { g.beginPath(); g.arc((i + 0.5) * S / 16, S * 0.915, 4.2, 0, 7); g.fill(); }
    for (let i = 0; i < 11; i++) { g.beginPath(); g.arc(S * 0.5, (i + 0.5) * S * 0.83 / 11, 4.2, 0, 7); g.fill(); }
    g.fillStyle = "#cf9a34";
    for (const s of [-1, 1]) for (const [y, r] of [[0.65, 19], [0.42, 13]]) {          // gold stars either side
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = k * Math.PI / 5 - Math.PI / 2, d = k % 2 ? r * 0.42 : r;
        g.lineTo(S * (0.5 + s * 0.17) + Math.cos(a) * d, S * y + Math.sin(a) * d * 0.72);
      }
      g.fill();
    }
    mitreSilk = new THREE.CanvasTexture(c);
    mitreSilk.encoding = THREE.sRGBEncoding;
    mitreSilk.anisotropy = 4;
    return mitreSilk;
  }

  // His staff: a white rod ringed with gold that ends in a great golden crook, curled
  // round a light. In hand units (about a centimetre), the grip at the origin.
  const CROOK = 134;                          // where the light burns
  function makeCrozier() {
    const g = new THREE.Group();
    const rod = new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.5 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe0a93a, roughness: 0.34, metalness: 0.75 });
    add(g, cyl(2.1, 2.3, 150, 10), rod, 0, 22, 0);
    for (const y of [-52, -14, 40, 70]) add(g, cyl(3, 3, 3, 12), gold, 0, y, 0);
    add(g, cone(2.6, 9, 10), gold, 0, -57, 0, Math.PI);
    const knop = add(g, sph(6.4, 14), gold, 0, 97, 0);
    knop.scale.y = 0.8;
    add(g, cyl(4.6, 3, 6, 12), gold, 0, 104, 0);
    // the crook leans out from the rod, sweeps up and over, and curls in on itself
    const pts = [[0, 104], [6, 110], [15, 114]];
    for (let i = 0; i <= 26; i++) { const t = i / 26, a = -0.72 + t * 7.6, r = 24.5 * (1 - 0.62 * Math.pow(t, 1.25)); pts.push([Math.cos(a) * r, CROOK + Math.sin(a) * r]); }
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))), LONG = 130, ROUND = 8;
    const tube = new THREE.TubeGeometry(curve, LONG, 1, ROUND, false), tp = tube.attributes.position, mid = new THREE.Vector3();
    for (let i = 0; i <= LONG; i++) {                          // stout at the rod, tapering to the tip
      const r = 3.6 - 2.1 * Math.pow(i / LONG, 1.4);
      curve.getPointAt(i / LONG, mid);
      for (let k = 0; k <= ROUND; k++) { const n = i * (ROUND + 1) + k; tp.setXYZ(n, mid.x + (tp.getX(n) - mid.x) * r, mid.y + (tp.getY(n) - mid.y) * r, (tp.getZ(n) - mid.z) * r * 1.15); }
    }
    const curl = new THREE.Mesh(tube, gold);
    curl.castShadow = true;
    g.add(curl);
    // beads along the outside of the curl
    for (const a of [-0.35, 0.35, 1.05, 1.75, 2.45, 3.1]) {
      const r = 28 - (a + 0.72) * 1.7;
      add(g, sph(2.7, 10), gold, Math.cos(a) * r, CROOK + Math.sin(a) * r, 0);
    }
    return Gfx3D.fuse(g);
  }

  // The disc a piece stands on, so the two armies read at a glance: ivory with a
  // gold rim, or black and crimson.
  // Wide enough for a fighting stance: nobody's boots hang over the rim.
  // STAND is the height of its top, where everyone's feet rest.
  const STAND = { w: 0.05, b: 0.046 };
  function addBase(g, color, k = 1.15) {
    if (color === "b") return [
      add(g, cyl(0.31 * k, 0.34 * k, 0.035, 28), mat(0x1d1a22, { roughness: 0.4 }), 0, 0.018, 0),
      add(g, cyl(0.325 * k, 0.325 * k, 0.012, 28), goldMat(0x9a2f3c), 0, 0.04, 0),
    ];
    return [
      add(g, cyl(0.31 * k, 0.34 * k, 0.035, 36), mat(0xd9d0bb, { roughness: 0.5 }), 0, 0.018, 0),
      add(g, cyl(0.325 * k, 0.325 * k, 0.012, 36), goldMat(palette("w").trim), 0, 0.04, 0),
      add(g, cyl(0.29 * k, 0.29 * k, 0.004, 36), mat(0xb3a88f, { roughness: 0.75 }), 0, 0.048, 0),
    ];
  }

  // Kings rule by majesty, not might: a stepped dais, a royal cape, and an
  // omen that follows them (rising gold motes, or bats and a red mist).
  const DAIS = 0.1;           // height of its upper step
  function makeKing(g, char, color, h) {
    const dark = color === "b";
    const RISE = DAIS;
    g.userData.height = h + RISE;
    // --- the dais ---
    const stone = new THREE.MeshStandardMaterial(dark
      ? { color: 0x17141c, roughness: 0.22, metalness: 0.35 } : { color: 0xb8ad95, roughness: 0.6, metalness: 0.05 });
    const trim = goldMat(dark ? 0x9a2f3c : 0xe2b23c);
    trim.flatShading = false;
    add(g, cyl(0.475, 0.49, 0.05, 48), stone, 0, 0.025, 0);
    add(g, cyl(0.435, 0.445, 0.05, 48), stone, 0, 0.075, 0);
    add(g, new THREE.TorusGeometry(0.478, 0.011, 8, 56), trim, 0, 0.05, 0, Math.PI / 2);
    add(g, new THREE.TorusGeometry(0.437, 0.011, 8, 56), trim, 0, 0.1, 0, Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      add(g, sph(0.018, 8), trim, Math.cos(a) * 0.449, 0.075, Math.sin(a) * 0.449);
    }

    // --- the cape: hangs from the shoulders, behind him (his back is +z) ---
    const neck = char.getObjectByName("mixamorigNeck");
    const cape = new THREE.Group();
    g.add(cape);
    const shL = char.getObjectByName("mixamorigLeftShoulder"), shR = char.getObjectByName("mixamorigRightShoulder");
    const at = new THREE.Vector3(), pl = new THREE.Vector3(), pr = new THREE.Vector3(), back = new THREE.Vector3();
    const anchor = () => { g.updateMatrixWorld(true); return g.worldToLocal(neck.getWorldPosition(at)); };
    // which way his back points, from the line of his shoulders (he may stand side-on)
    let flip = 1;
    const backDir = () => {
      g.worldToLocal(shL.getWorldPosition(pl)); g.worldToLocal(shR.getWorldPosition(pr));
      return back.set(pl.z - pr.z, 0, pr.x - pl.x).normalize().multiplyScalar(flip);
    };
    if (shL && shR) { g.updateMatrixWorld(true); if (backDir().z < 0) flip = -1; }     // in the bind pose he faces -z
    let len = h * 0.72;
    if (neck) len = anchor().y - 0.16;
    const W0 = h * (dark ? 0.165 : 0.2), W1 = h * (dark ? 0.4 : 0.34);
    const geo = new THREE.PlaneGeometry(1, 1, 10, 14);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) * 2, v = 0.5 - pos.getY(i);          // u: -1..1 across, v: 0 at the shoulders, 1 at the hem
      const w = W0 + (W1 - W0) * Math.pow(v, 0.8);
      const wrap = (1 - v) * 0.55 + 0.12;                         // curls round the shoulders, flatter at the hem
      pos.setXYZ(i, u * w * (1 - wrap * 0.12 * u * u), -v * len - (dark ? u * u * u * u * h * 0.035 * (1 - v) : 0),
        -u * u * w * wrap + v * h * 0.1 + Math.sin(v * 7 + u * 2.5) * 0.012 * v);
    }
    geo.computeVertexNormals();
    const outer = dark ? new THREE.MeshStandardMaterial({ color: 0x19151f, roughness: 0.62, side: THREE.FrontSide })
      : new THREE.MeshStandardMaterial({ map: goldBrocade().color, roughnessMap: goldBrocade().sheen, roughness: 1, metalness: 0.3, side: THREE.FrontSide });
    const lining = new THREE.MeshStandardMaterial({ color: dark ? 0x8a1524 : 0xe9e2d2, roughness: 0.95, side: THREE.BackSide });
    // The sheet is real cloth: a grid of points hung from the shoulders, pulled
    // by gravity and pushed off his body, simulated in world space so it trails
    // and settles on its own. Its vertices are written back in the piece's space.
    const folds = dark ? foldedSheet(11, 15, h) : null;
    for (const m of [outer, lining]) { const sheet = new THREE.Mesh(folds ? folds.geo : geo, m); sheet.castShadow = true; sheet.frustumCulled = false; g.add(sheet); }
    const COLS = 11, ROWS = 15, N = COLS * ROWS;
    const rest = [], P = [], Q = [];           // rest shape (cape space), position, previous position (world)
    for (let i = 0; i < N; i++) { rest.push(new THREE.Vector3().fromBufferAttribute(pos, i)); P.push(new THREE.Vector3()); Q.push(new THREE.Vector3()); }
    const links = [];
    const link = (a, b) => links.push([a, b, rest[a].distanceTo(rest[b])]);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      if (r + 1 < ROWS) link(i, i + COLS);
      if (c + 1 < COLS) link(i, i + 1);
      if (r + 1 < ROWS && c + 1 < COLS) { link(i, i + COLS + 1); link(i + 1, i + COLS); }
      if (r + 2 < ROWS) link(i, i + 2 * COLS);          // resists folding
      if (c + 2 < COLS && !dark) link(i, i + 2);         // (the velvet cape is left free to fold)
    }
    const tether = rest.map((p, i) => p.distanceTo(rest[i % COLS]) * 1.03);    // never stretches past its own length
    // his body, as capsules between joints: [from, to, radius]
    const B = n => char.getObjectByName("mixamorig" + n);
    const body = [
      ["Hips", "Spine2", dark ? 0.15 : 0.118], ["Spine2", "Neck", dark ? 0.125 : 0.112], ["Neck", "Head", 0.075],
      ["LeftUpLeg", "LeftLeg", 0.074], ["LeftLeg", "LeftFoot", 0.058], ["RightUpLeg", "RightLeg", 0.074], ["RightLeg", "RightFoot", 0.058],
      ["LeftArm", "LeftForeArm", 0.056], ["LeftForeArm", "LeftHand", 0.05], ["RightArm", "RightForeArm", 0.056], ["RightForeArm", "RightHand", 0.05],
    ].filter(([a]) => !(dark && /Leg/.test(a)))              // (his robe is between his legs and the cape)
      .map(([a, b, r]) => ({ a: B(a), b: B(b), r: r * h, pa: new THREE.Vector3(), pb: new THREE.Vector3() })).filter(k => k.a && k.b);
    // the vampire's robe hangs from his belt, and the cape lies over it
    const robe = dark ? hangRobe(g, char, h, RISE) : null;
    if (robe) robe.lined = true;
    const d = new THREE.Vector3(), cpt = new THREE.Vector3(), inv = new THREE.Matrix4();
    const pushOut = (p, k) => {
      d.subVectors(k.pb, k.pa);
      const t = Math.max(0, Math.min(1, cpt.subVectors(p, k.pa).dot(d) / (d.lengthSq() || 1)));
      cpt.copy(k.pa).addScaledVector(d, t);
      d.subVectors(p, cpt);
      const l = d.length();
      if (l < k.r && l > 1e-5) p.addScaledVector(d, (k.r - l) / l);
    };
    let live = false, clock = 0;
    const cloth = () => {
      const now = performance.now(), dt = Math.min(1 / 30, Math.max(1 / 240, (now - clock) / 1000));
      const jumped = now - clock > 400;
      clock = now;
      cape.updateMatrixWorld(true);
      // the top edge is sewn to the shoulders
      let far = false;
      for (let c = 0; c < COLS; c++) {
        d.copy(rest[c]).applyMatrix4(cape.matrixWorld);
        if (P[c].distanceTo(d) > 0.7) far = true;
        P[c].copy(d); Q[c].copy(d);
      }
      if (!live || jumped || far) {
        // first frame, or he was just placed somewhere new: hang at rest
        for (let i = COLS; i < N; i++) { P[i].copy(rest[i]).applyMatrix4(cape.matrixWorld); Q[i].copy(P[i]); }
        live = true;
      }
      for (const k of body) { k.pa.setFromMatrixPosition(k.a.matrixWorld); k.pb.setFromMatrixPosition(k.b.matrixWorld); }
      const floor = g.position.y + RISE + 0.03;
      const s = now * 0.001, k2 = dt * dt;
      for (let i = COLS; i < N; i++) {
        const p = P[i], q = Q[i];
        d.subVectors(p, q).multiplyScalar(0.965);
        q.copy(p);
        p.add(d);
        p.y -= 11 * k2;
        // a breath of wind keeps the hem alive
        const v = Math.floor(i / COLS) / (ROWS - 1);
        p.x += Math.sin(s * 1.1 + i * 0.37) * 0.25 * k2 * v;
        p.z += Math.cos(s * 0.8 + i * 0.21) * 0.25 * k2 * v;
      }
      for (let it = 0; it < 6; it++) {
        for (const [a, b, len] of links) {
          d.subVectors(P[b], P[a]);
          const l = d.length() || 1e-6, f = (l - len) / l * 0.5;
          if (a >= COLS) P[a].addScaledVector(d, b >= COLS ? f : f * 2);
          if (b >= COLS) P[b].addScaledVector(d, a >= COLS ? -f : -f * 2);
        }
        for (let i = COLS; i < N; i++) {
          const p = P[i];
          for (const k of body) pushOut(p, k);
          if (robe) robe.clear(p);
          if (p.y < floor) p.y = floor;
        }
      }
      for (let i = COLS; i < N; i++) {
        const pin = P[i % COLS];
        d.subVectors(P[i], pin);
        const l = d.length();
        if (l > tether[i]) P[i].copy(pin).addScaledVector(d, tether[i] / l);
      }
      inv.copy(g.matrixWorld).invert();
      if (folds) return folds(P, inv, s);
      for (let i = 0; i < N; i++) { d.copy(P[i]).applyMatrix4(inv); pos.setXYZ(i, d.x, d.y, d.z); }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    };
    if (dark) {
      // a high standing collar: low behind his head, sweeping up to a point on either
      // side, and curling outward at the top
      const span = Math.PI * 0.62, cg = new THREE.CylinderGeometry(1, 1, 1, 32, 8, true, -span, span * 2), cp = cg.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        const v = cp.getY(i) + 0.5, a = Math.atan2(cp.getX(i), cp.getZ(i)), side = Math.min(1, Math.abs(a) / span);
        const tall = h * (0.115 + 0.075 * Math.pow(side, 2.2)), out = h * (0.1 + 0.018 * v + 0.05 * v * v * v);
        cp.setXYZ(i, Math.sin(a) * out, v * tall - h * 0.085, Math.cos(a) * out);
      }
      cg.computeVertexNormals();
      add(cape, cg, new THREE.MeshStandardMaterial({ color: 0x19151f, roughness: 0.62, side: THREE.FrontSide }), 0, h * 0.045, -h * 0.085);
      add(cape, cg, new THREE.MeshStandardMaterial({ color: 0x8a1524, roughness: 0.9, side: THREE.BackSide }), 0, h * 0.045, -h * 0.085);
    } else {
      // an ermine mantle across the shoulders, clasped in gold
      const fur = new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 1 });
      const mantle = add(cape, new THREE.TorusGeometry(h * 0.105, h * 0.032, 10, 28), fur, 0, -h * 0.02, -h * 0.075, Math.PI / 2);
      mantle.scale.set(1.3, 1, 0.75);
      const spot = new THREE.MeshStandardMaterial({ color: 0x1a1614, roughness: 1 });
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.3;
        add(cape, sph(h * 0.009, 6), spot, Math.cos(a) * h * 0.13 * 1.3, -h * 0.004, -h * 0.075 + Math.sin(a) * h * 0.13);
      }
      add(cape, sph(h * 0.024, 12), trim, 0, -h * 0.03, -h * 0.205);
    }
    // hem trim
    const hem = add(cape, new THREE.TorusGeometry(1, 0.012, 6, 20, Math.PI), trim, 0, 0, 0);
    hem.visible = false;

    // --- the omen ---
    const omen = [];
    if (!dark) {
      // gold motes drifting up around him
      for (let i = 0; i < 12; i++) {
        const m = new THREE.Sprite(new THREE.SpriteMaterial({
          map: softBlot(), color: new THREE.Color(0xffd98a).multiplyScalar(1.6), transparent: true,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        m.scale.setScalar(0.045);
        m.layers.set(1);
        g.add(m);
        omen.push({ m, a: i * 2.4, r: 0.18 + (i % 5) * 0.06, sp: 0.1 + (i % 4) * 0.03, off: i / 12 });
      }
      g.userData.omen = s => {
        for (const o of omen) {
          const u = (s * o.sp + o.off) % 1;
          o.m.position.set(Math.cos(o.a + s * 0.3) * o.r, 0.15 + u * 2.0, Math.sin(o.a + s * 0.3) * o.r);
          o.m.material.opacity = Math.sin(Math.PI * u) * 0.9;
        }
      };
    } else {
      // bats wheeling overhead, and a red mist about his feet
      const wing = new THREE.Shape();
      wing.moveTo(0, 0.012); wing.lineTo(0.05, 0.03); wing.lineTo(0.1, 0.012);
      wing.quadraticCurveTo(0.08, 0.0, 0.075, -0.022); wing.quadraticCurveTo(0.055, -0.005, 0.045, -0.026);
      wing.quadraticCurveTo(0.03, -0.006, 0, -0.016); wing.closePath();
      const wg = new THREE.ShapeGeometry(wing);
      wg.rotateX(-Math.PI / 2);
      const black = new THREE.MeshBasicMaterial({ color: 0x08060b, side: THREE.DoubleSide });
      for (let i = 0; i < 5; i++) {
        const bat = new THREE.Group();
        const l = new THREE.Mesh(wg, black), r = new THREE.Mesh(wg, black);
        r.scale.x = -1;
        const body = new THREE.Mesh(sph(0.014, 6), black);
        body.scale.set(1, 0.8, 1.9);
        bat.add(l, r, body);
        g.add(bat);
        omen.push({ bat, l, r, a: i * 1.26, rad: 0.42 + (i % 3) * 0.11, y: h + 0.32 + (i % 4) * 0.13, sp: (0.9 + (i % 3) * 0.25) * (i % 2 ? 1 : -1), fl: 13 + i * 1.7 });
      }
      const mist = [];
      for (let i = 0; i < 7; i++) {
        const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softBlot(), color: 0x9a1020, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending }));
        m.layers.set(1);
        g.add(m);
        mist.push({ m, a: i * 0.9, sp: 0.18 + (i % 3) * 0.07 });
      }
      g.userData.omen = s => {
        for (const o of omen) {
          const a = o.a + s * o.sp;
          o.bat.position.set(Math.cos(a) * o.rad, o.y + Math.sin(s * 1.3 + o.a) * 0.07, Math.sin(a) * o.rad);
          o.bat.rotation.y = -a + (o.sp > 0 ? Math.PI : 0);          // nose along its path
          const f = Math.sin(s * o.fl) * 0.75;
          o.l.rotation.z = f; o.r.rotation.z = -f;
        }
        for (const o of mist) {
          const a = o.a + s * o.sp;
          o.m.position.set(Math.cos(a) * 0.36, 0.2 + Math.sin(s * 0.7 + o.a) * 0.04, Math.sin(a) * 0.36);
          o.m.scale.setScalar(0.5 + Math.sin(s * 0.5 + o.a * 2) * 0.1);
          o.m.material.opacity = 0.16 + Math.sin(s * 0.8 + o.a) * 0.06;
        }
      };
    }

    // per frame: the mantle follows the shoulders, and the cloth hangs from it
    const prev = g.userData.animate;
    let yaw = 0;
    g.userData.animate = t => {
      if (prev) prev(t);
      const s = t * 0.001;
      g.userData.omen(s);
    };
    const post = g.userData.postAnimate;
    g.userData.postAnimate = () => {
      if (post) post();
      if (!neck) return;
      const p = anchor();
      if (shL && shR) {
        const b = backDir();
        yaw += Math.atan2(Math.sin(Math.atan2(b.x, b.z) - yaw), Math.cos(Math.atan2(b.x, b.z) - yaw)) * 0.25;
      }
      cape.rotation.y = yaw;
      cape.position.set(p.x + Math.sin(yaw) * h * 0.1, p.y - h * 0.005, p.z + Math.cos(yaw) * h * 0.1);
      if (robe) robe();
      cloth();
    };
    g.userData.postAnimate();
  }

  // The Vampire Lord's robe below the belt: heavy velvet, open to his stride.
  function hangRobe(g, char, h, rise) {
    let cloth = null, gold = null;
    char.traverse(o => { if (o.isSkinnedMesh) { if (o.material.name === "GownCloth") cloth = o; if (o.material.name === "GownGold") gold = o; } });
    if (!cloth || !gold || !MX.vampire.waist) return null;
    const at = cloth.skeleton.bones.findIndex(b => b.name === "mixamorigHips"), hip = cloth.skeleton.bones[at];
    const sewn = new THREE.Matrix4().multiplyMatrices(cloth.skeleton.boneInverses[at], cloth.bindMatrix);
    const line = MX.vampire.waist, mx = line.reduce((n, p) => n + p[0], 0) / line.length, mz = line.reduce((n, p) => n + p[1], 0) / line.length;
    const belt = beltOf(line.map(([x, z]) => [x - mx, z - mz]));
    const rows = [], top = ROBE_WAIST + 0.012, hem = 0.115, n = 13;
    for (let r = 0; r < n; r++) {
      const v = r / (n - 1), k = Math.min(1, v * 2);
      rows.push({ x: mx, z: mz - 0.03 * v, y: top + (hem - top) * v, r: belt.map(b => (b + (0.265 - b) * k) * (v ? 1.01 : 0.965) + 0.25 * Math.pow(v, 0.9)) });
    }
    // velvet, and gold thread rather than polished plate, which mirrored the dark ground
    cloth.material.roughness = 0.75;
    gold.material.metalness = 0.45; gold.material.roughness = 0.5;
    gold.material.color.setHex(0xb8892f);
    // it turns with his hips but always hangs straight down
    const hang = new THREE.Object3D(), B = m => char.getObjectByName("mixamorig" + m);
    return makeSkirt(g, {
      rows, fitted: 1, hang, stride: true, sway: h * 0.5, pleats: 11, depth: 0.12, floor: rise + 0.014, bands: [[24, 27], [33, 36]],
      cloth: cloth.material.clone(), trim: gold.material.clone(),
      legs: ["Left", "Right"].reduce((all, s) => all.concat([[B(s + "UpLeg"), B(s + "Leg"), 0.09 * h], [B(s + "Leg"), B(s + "Foot"), 0.084 * h], [B(s + "Foot"), B(s + "ToeBase"), 0.05 * h]]), []),
      pin: m => {
        hip.updateWorldMatrix(true, false);
        m.multiplyMatrices(hip.matrixWorld, sewn);
        hang.rotation.y = Math.atan2(m.elements[8], m.elements[10]);
      },
    });
  }

  // The surface drawn over a sheet of hanging cloth: rounded between its points,
  // with uneven folds that are gathered at the top and deepen toward the hem.
  function foldedSheet(COLS, ROWS, h) {
    const SU = 6, SV = 2, U = (COLS - 1) * SU + 1, V = (ROWS - 1) * SV + 1;
    const pos = new Float32Array(U * V * 3), nor = new Float32Array(U * V * 3), smooth = new Float32Array(U * V * 3), row = new Float32Array(ROWS * U * 3);
    const uv = new Float32Array(U * V * 2), idx = [];
    for (let v = 0; v < V; v++) for (let u = 0; u < U; u++) {
      uv.set([u / (U - 1), 1 - v / (V - 1)], (v * U + u) * 2);
      if (u < U - 1 && v < V - 1) { const p = v * U + u; idx.push(p, p + U, p + 1, p + U, p + U + 1, p + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    const cr = t => [(-t + 2 * t * t - t * t * t) / 2, (2 - 5 * t * t + 3 * t * t * t) / 2, (t + 4 * t * t - 3 * t * t * t) / 2, (t * t * t - t * t) / 2];
    const WU = Array.from({ length: SU }, (_, i) => cr(i / SU));
    const phase = [], deep = [];
    for (let u = 0; u < U; u++) {
      const a = u / (U - 1);
      phase.push(a * Math.PI * 2 * 6.5 + 1.3 * Math.sin(a * 5 + 0.7) + 0.6 * Math.sin(a * 13));
      deep.push((0.8 + 0.35 * Math.sin(a * 9 + 1)) * Math.min(1, 0.35 + 5 * Math.min(a, 1 - a)));
    }
    const facing = from => {
      for (let v = 0; v < V; v++) for (let u = 0; u < U; u++) {
        const o = (v * U + u) * 3, a = (v * U + Math.max(0, u - 1)) * 3, b = (v * U + Math.min(U - 1, u + 1)) * 3, c = (Math.max(0, v - 1) * U + u) * 3, d = (Math.min(V - 1, v + 1) * U + u) * 3;
        const ux = from[b] - from[a], uy = from[b + 1] - from[a + 1], uz = from[b + 2] - from[a + 2], vx = from[c] - from[d], vy = from[c + 1] - from[d + 1], vz = from[c + 2] - from[d + 2];
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z) || 1;
        nor[o] = x / l; nor[o + 1] = y / l; nor[o + 2] = z / l;
      }
    };
    const draw = (P, inv, s) => {
      const E = inv.elements, L = U * 3;
      for (let r = 0; r < ROWS; r++) for (let u = 0; u < U; u++) {
        const c = Math.min(COLS - 2, Math.floor(u / SU)), w = u === U - 1 ? [0, 0, 1, 0] : WU[u % SU], o = (r * U + u) * 3, i = r * COLS;
        const a = P[i + Math.max(0, c - 1)], b = P[i + c], d = P[i + c + 1], e = P[i + Math.min(COLS - 1, c + 2)];
        const x = a.x * w[0] + b.x * w[1] + d.x * w[2] + e.x * w[3], y = a.y * w[0] + b.y * w[1] + d.y * w[2] + e.y * w[3], z = a.z * w[0] + b.z * w[1] + d.z * w[2] + e.z * w[3];
        row[o] = E[0] * x + E[4] * y + E[8] * z + E[12]; row[o + 1] = E[1] * x + E[5] * y + E[9] * z + E[13]; row[o + 2] = E[2] * x + E[6] * y + E[10] * z + E[14];
      }
      for (let v = 0; v < V; v++) {
        const r = v >> 1, half = v & 1, r0 = Math.max(0, r - 1) * L, r1 = r * L, r2 = Math.min(ROWS - 1, r + 1) * L, r3 = Math.min(ROWS - 1, r + 2) * L;
        for (let j = 0; j < L; j++) smooth[v * L + j] = half ? (9 * (row[r1 + j] + row[r2 + j]) - row[r0 + j] - row[r3 + j]) / 16 : row[r1 + j];
      }
      facing(smooth);
      for (let v = 0; v < V; v++) {
        const f = v / (V - 1), k = h * (0.006 + 0.03 * Math.pow(f, 0.75));
        for (let u = 0; u < U; u++) {
          const o = (v * U + u) * 3, e = (Math.sin(phase[u] + 0.35 * f * Math.sin(s * 0.9 + u * 0.12)) + 0.55) * deep[u] * k;
          for (let q = 0; q < 3; q++) pos[o + q] = smooth[o + q] + nor[o + q] * e;
        }
      }
      facing(pos);
      geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    };
    draw.geo = geo;
    return draw;
  }

  // wrap a rigged character with a mixer and the play/playOnce helpers the
  // board and battle code drive
  function rigUp(char, clips, type, color, scale, attack, height) {
    const g = new THREE.Group();
    char.scale.setScalar(scale);
    char.rotation.y = Math.PI;   // glTF characters face +z; our forward is -z
    g.add(char);
    const mixer = new THREE.AnimationMixer(char);
    const actions = {};
    for (const clip of clips) actions[clip.name] = mixer.clipAction(clip);
    let current = null;
    const play = (name, fade = 0.25) => {
      const a = actions[name];
      if (!a || a === current) return a;
      a.reset();
      a.setLoop(THREE.LoopRepeat, Infinity);
      a.clampWhenFinished = false;
      a.enabled = true;
      a.setEffectiveWeight(1);
      a.fadeIn(fade).play();
      if (current) current.fadeOut(fade);
      current = a;
      return a;
    };
    const playOnce = (name, fade = 0.15) => new Promise(res => {
      const a = actions[name];
      if (!a) return res();
      a.reset();
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.enabled = true;
      a.setEffectiveWeight(1);
      a.fadeIn(fade).play();
      if (current && current !== a) current.fadeOut(fade);
      current = a;
      const onFin = e => {
        if (e.action === a) {
          mixer.removeEventListener("finished", onFin);
          res();
        }
      };
      mixer.addEventListener("finished", onFin);
    });
    play("Idle");
    // desync idle cycles so the army doesn't breathe in unison
    mixer.update(Math.random() * 2);
    g.userData = {
      type, color, skinned: true, mixer, actions, play, playOnce,
      attack,
      height,
      parts: null,
    };
    if (color === "b") g.rotation.y = Math.PI;
    return g;
  }

  // ================= human characters (Mixamo) =================

  const MX = {};          // model name -> gltf
  let armsSrc = null;     // sword + shield props (assets/models/mx/props.glb)
  const MX_SRC = {};      // clip name -> { clip, hipY }
  // game clip name -> animation file
  const MX_ANIMS = {
    Slash: "anim_slash",
    Idle: "anim_idle",
    Walking_A: "anim_walk",
    Running_A: "anim_run",
    Hit_A: "anim_hit",
    Death_A: "anim_death",
    Cheer: "anim_victory",
    Spellcast_Shoot: "anim_cast",
    Jump_Full_Long: "anim_jump",
  };
  // locomotion clips carry forward root motion; the board moves the piece
  // itself, so these are pinned in place
  const MX_IN_PLACE = new Set(["Walking_A", "Running_A", "Jump_Full_Long"]);
  // h = standing height on the board (a tile is 1 unit wide)
  // soles = where the model's own stance puts its feet: middle of the two (x, z)
  // and height of the soles (y), measured with every clip. It is moved by exactly
  // that much, so the feet stand on top of the base and in the middle of it.
  const MX_ROLE = {
    w: {
      k: { model: "paladin", h: 1.42, crown: true, royal: true, metal: 0.4, rough: 0.34, tint: 1, soles: [0.05, -0.002, -0.035] },
      q: { model: "maria", h: 1.32, seraph: true },
      b: { model: "ganfaul", h: 1.25, dye: true, metal: 0.25, rough: 0.6, tint: 1.25, prop: "crozier", archmage: true },
      p: { model: "castleguard", h: 0.904, dye: true, metal: 0.25, rough: 0.68, tint: 1.25, arms: true, shieldOut: 9, halberd: true, soles: [0.051, -0.0286, -0.037] },
    },
    b: {
      k: { model: "vampire", h: 1.4, crown: true, crownY: 0.1, soles: [0.05, -0.034, -0.03] },
      p: { model: "paladin", h: 1.095, dye: "legion", metal: 0.55, rough: 0.42, tint: 1, soles: [0.042, -0.001, -0.026] },
    },
  };
  // the hips rest along one axis of their parent; its length is our size gauge
  const upAxis = v => [0, 1, 2].reduce((m, k) => (Math.abs(v[k]) > Math.abs(v[m]) ? k : m), 0);
  const HIPS = "mixamorigHips";

  // Mixamo clips are authored for one character's proportions: keep the
  // rotations, drop bone offsets, and rescale the hip travel to fit.
  function retarget(src, char) {
    const hips = char.getObjectByName(HIPS);
    const up = upAxis(src.rest);
    const ratio = hips && src.rest[up] ? hips.position.getComponent(up) / src.rest[up] : 1;
    const tracks = [];
    for (const t of src.clip.tracks) {
      const dot = t.name.lastIndexOf(".");
      const node = t.name.slice(0, dot), prop = t.name.slice(dot + 1);
      if (!char.getObjectByName(node)) continue;
      if (prop === "quaternion") tracks.push(t);
      else if (prop === "position" && node === HIPS) {
        const c = t.clone(), v = c.values;
        if (MX_IN_PLACE.has(src.clip.name)) {
          // keep only the vertical bob (the axis the hips rest along)
          for (let i = 0; i < v.length; i++) if (i % 3 !== up) v[i] = v[i % 3];
        }
        for (let i = 0; i < v.length; i++) v[i] *= ratio;
        tracks.push(c);
      }
    }
    return new THREE.AnimationClip(src.clip.name, src.clip.duration, tracks);
  }

  // simple hand props for characters that ship empty-handed (sizes in the
  // rig's own centimetre space; the grip runs along the prop's Y axis)
  function makeProp(kind, color) {
    if (kind === "crozier") return makeCrozier();
    const P = palette(color), g = new THREE.Group();
    if (kind === "sword") {
      add(g, cyl(1.5, 1.5, 15, 8), mat(0x3a2a1c), 0, 0, 0);
      add(g, sph(2.4, 8), goldMat(P.trim), 0, -8.5, 0);
      add(g, box(20, 2.4, 3.4), goldMat(P.trim), 0, 8.5, 0);
      add(g, box(4.6, 72, 1.1), steelMat(0xd6dbe6), 0, 45.5, 0);
      const tip = add(g, cone(2.4, 8, 4), steelMat(0xd6dbe6), 0, 85.5, 0);
      tip.scale.z = 0.3;
      tip.rotation.y = Math.PI / 4;
    } else {
      add(g, cyl(1.7, 2.0, 165, 8), mat(WOOD), 0, 30, 0);
      add(g, cyl(3.2, 4.2, 6, 8), goldMat(P.trim), 0, 113, 0);
      add(g, sph(6.5, 10), glowMat(P.glow), 0, 121, 0);
    }
    return g;
  }

  // An efreet: the demon's legs are folded away and replaced by a whirling
  // column of fire, his skin smoulders, and he teleports instead of walking.
  function makeEfreet(g, char, h, opts = {}) {
    if (!opts.keepLegs) {
      for (const n of ["mixamorigLeftUpLeg", "mixamorigRightUpLeg"]) {
        const b = char.getObjectByName(n);
        if (b) b.scale.setScalar(0.001);
      }
    }
    const lift = opts.lift || 0;
    char.traverse(o => {
      if (o.isMesh && o.material.emissive) {
        o.material.emissive.setHex(0xff5a14);
        o.material.emissiveIntensity = opts.glow ?? 0.22;
      }
    });
    const fire = (hex, k, opacity) => new THREE.MeshBasicMaterial({
      color: new THREE.Color(hex).multiplyScalar(k), transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const top = h * (opts.top ?? 0.6);          // roughly the waist
    const column = new THREE.Group();
    const shells = [];
    // nested flame funnels: narrow at the ground, flaring out under the torso
    for (const [rTop, rBot, hex, k, op, spin] of [
      [0.22, 0.05, 0xff3a0a, 1.1, 0.24, 1.7], [0.15, 0.035, 0xff6a12, 1.4, 0.3, -2.6], [0.08, 0.02, 0xffa030, 1.7, 0.5, 3.9],
    ]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, top, 9, 4, true), fire(hex, k, op));
      // twist the funnel so it reads as a vortex
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const a = (pos.getY(i) / top + 0.5) * 1.6;
        const x = pos.getX(i), z = pos.getZ(i);
        pos.setXYZ(i, x * Math.cos(a) - z * Math.sin(a), pos.getY(i), x * Math.sin(a) + z * Math.cos(a));
      }
      m.position.y = top / 2;
      column.add(m);
      shells.push({ m, spin });
    }
    const embers = [];
    for (let i = 0; i < 7; i++) {
      const e = new THREE.Mesh(new THREE.IcosahedronGeometry(0.022, 0), fire(0xffb347, 4, 1));
      column.add(e);
      embers.push({ e, off: i / 7, r: 0.1 + (i % 3) * 0.07, a: i * 2.4 });
    }
    // tongues of flame swirling up the funnel, so its outline is never still
    const tongues = [];
    const tongueGeo = new THREE.IcosahedronGeometry(0.06, 1);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(tongueGeo, fire(i % 3 === 0 ? 0xffa838 : i % 3 === 1 ? 0xff6412 : 0xff3a0a, i % 3 === 0 ? 1.7 : 1.4, 0.6));
      column.add(m);
      tongues.push({ m, off: i / 16, a: i * 2.399, sp: 0.9 + (i % 5) * 0.12 });
    }
    g.add(column);
    g.userData.teleport = true;
    g.userData.flameColor = 0xff6a1a;
    const prev = g.userData.animate;
    g.userData.animate = t => {
      if (prev) prev(t);
      const s = t * 0.001;
      for (const { m, spin } of shells) {
        m.rotation.y = s * spin;
        const w = 1 + Math.sin(s * 7 + spin) * 0.08;
        m.scale.set(w, 1 + Math.sin(s * 5 + spin * 2) * 0.05, w);
      }
      for (const b of embers) {
        const u = (s * 0.7 + b.off) % 1;
        b.e.position.set(Math.cos(b.a + s * 2) * b.r * (0.4 + u), u * top * 1.5, Math.sin(b.a + s * 2) * b.r * (0.4 + u));
        b.e.material.opacity = 1 - u;
      }
      for (const f of tongues) {
        const u = (s * f.sp + f.off) % 1;
        const r = 0.03 + u * 0.2;
        const a = f.a + s * 3 + u * 2.5;
        f.m.position.set(Math.cos(a) * r, u * top * 1.08, Math.sin(a) * r);
        const k = 0.5 + u * 1.3;
        f.m.scale.set(k, k * 2.3, k);
        f.m.material.opacity = 0.85 * Math.sin(Math.PI * Math.min(1, u * 1.15));
      }
      char.position.y = lift + Math.sin(s * 2.2) * 0.025;     // hover
    };
  }

  // ---- the Ivory footmen are halberdiers ----
  // A halberd in hand units (about a centimetre), butt at the origin, head up +y,
  // axe blade toward -z (the way the piece faces).
  function makeHalberd() {
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3423, roughness: 0.8 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9d0da, roughness: 0.36, metalness: 0.7 });
    const forged = new THREE.MeshStandardMaterial({ color: 0x8d95a3, roughness: 0.5, metalness: 0.7 });
    const honed = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.22, metalness: 0.6, flatShading: true });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe2b23c, roughness: 0.35, metalness: 0.8 });
    add(g, cyl(2.3, 2.5, 196, 10), wood, 0, 98, 0);
    add(g, cone(2.7, 8, 8), steel, 0, 4, 0, Math.PI);                 // butt spike
    add(g, cyl(3, 3, 34, 10), steel, 0, 186, 0);                     // socket and langets
    add(g, cyl(3.5, 3.5, 2.6, 12), gold, 0, 169, 0);
    add(g, cyl(3.5, 3.5, 2.6, 12), gold, 0, 203, 0);
    const spike = add(g, cone(3.6, 52, 4), honed, 0, 230, 0);            // top spike, diamond in section
    spike.scale.z = 0.5;
    const plate = (pts, depth, edge) => {                              // edge: how wide the cutting edge is ground
      const sh = new THREE.Shape();
      sh.moveTo(pts[0][0], pts[0][1]);
      for (const q of pts.slice(1)) q.length === 4 ? sh.quadraticCurveTo(q[0], q[1], q[2], q[3]) : sh.lineTo(q[0], q[1]);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: edge ? 0.9 : 0.35, bevelSize: edge || 0.5, bevelSegments: 1, curveSegments: 10 });
      geo.translate(0, 0, -depth / 2);
      geo.rotateY(Math.PI / 2);                                           // shape +x becomes the blade's reach, toward -z
      return geo;
    };
    // a crescent axe blade swept up and down to horns, its edge ground bright;
    // a hooked beak behind it
    add(g, plate([[1, -9], [10, -9, 15, -27], [30, -14, 30, 1], [30, 17, 13, 31], [11, 11, 1, 10]], 0.3, 3.4), honed, 0, 187, 0);
    add(g, plate([[0, -8], [10, -8, 14.5, -22], [25, -11, 25, 1], [25, 14, 13, 25], [10, 10, 0, 9]], 2), forged, 0, 187, 0);
    add(g, plate([[0, 7], [-13, 8, -23, -5], [-12, -2, 0, -6]], 0.5, 1.6), honed, 0, 190, 0);
    g.traverse(o => { if (o.isMesh) o.receiveShadow = false; });
    return Gfx3D.fuse(g);
  }

  // a small round buckler; its face looks along +y
  function makeBuckler() {
    const g = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0xd9dee8, roughness: 0.32, metalness: 0.9 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe2b23c, roughness: 0.35, metalness: 0.8 });
    const face = add(g, sph(15, 20), steel, 0, 0, 0);
    face.scale.y = 0.22;
    add(g, new THREE.TorusGeometry(14.5, 1.1, 8, 28), gold, 0, 0.4, 0, Math.PI / 2);
    const boss = add(g, sph(4.4, 12), gold, 0, 2.4, 0);
    boss.scale.y = 0.8;
    return Gfx3D.fuse(g);
  }

  // The halberd stands upright in his fist, butt on the ground, whatever the
  // arm is doing; when he strikes (or falls) it goes with the hand instead.
  function makeHalberdier(g, char) {
    const hand = char.getObjectByName("mixamorigRightHand");
    if (!hand) return;
    const grip = new THREE.Group(), halberd = makeHalberd();
    halberd.scale.setScalar(0.9);
    grip.add(halberd);
    hand.add(grip);
    grip.position.set(0, 9, 2);
    const inFist = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));   // head out of the top of the fist
    const hq = new THREE.Quaternion(), gq = new THREE.Quaternion(), up = new THREE.Quaternion();
    const hp = new THREE.Vector3(), hs = new THREE.Vector3(), fp = new THREE.Vector3(), mid = new THREE.Vector3();
    // the curled fingers: the shaft runs through the hollow they close around
    const fingers = [1, 2, 3, 4].map(i => char.getObjectByName("mixamorigRightHandIndex" + i)).filter(Boolean);
    let stand = 1;
    const post = g.userData.postAnimate;
    g.userData.postAnimate = () => {
      if (post) post();
      const acts = g.userData.actions || {};
      const busy = ["Slash", "Death_A"].some(n => acts[n] && acts[n].isRunning() && acts[n].getEffectiveWeight() > 0.3);
      stand += ((busy ? 0 : 1) - stand) * 0.22;
      hand.getWorldQuaternion(hq);
      g.getWorldQuaternion(gq);
      up.copy(hq).invert().multiply(gq);                  // upright, blade toward his front
      grip.quaternion.copy(inFist).slerp(up, stand);
      if (fingers.length === 4) {
        mid.set(0, 0, 0);
        for (const f of fingers) mid.add(hand.worldToLocal(f.getWorldPosition(fp)));
        grip.position.copy(mid.multiplyScalar(0.25));
      }
      // slide the shaft through the fist so the butt rests on the base (or on the
      // board, if his hand is out past the rim)
      grip.getWorldPosition(hp);
      hand.getWorldScale(hs);
      const reach = Math.max(20, Math.min(120, (hp.y - g.position.y - (Math.hypot(hp.x - g.position.x, hp.z - g.position.z) < 0.37 ? STAND.w : 0)) / hs.y));
      halberd.position.y = -(62 + (reach - 62) * stand);
    };
  }

  function buildMixamo(type, color) {
    const cfg = MX_ROLE[color] && MX_ROLE[color][type];
    if (!cfg || !MX[cfg.model] || !MX_SRC.Slash) return null;
    const char = THREE.SkeletonUtils.clone(MX[cfg.model].scene);
    char.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        o.material = o.material.clone();
        if (o.material.name === "Vestment") return;
        if (cfg.metal != null) { o.material.metalness = cfg.metal; o.material.roughness = cfg.rough; }
        if (cfg.royal && o.material.map && o.material.map.image) o.material.map = royalTexture(o.material.map);
        if (cfg.dye && o.material.map && o.material.map.image) o.material.map = dyeTexture(o.material.map, cfg.dye === true ? cfg.model : cfg.dye);
        // lift the Ivory army's albedo so the sides read apart even in silhouette
        o.material.color.multiplyScalar(cfg.tint ?? (color === "w" ? 1.45 : 0.95));
      }
    });
    // size every model to its role, whatever its native proportions
    const hips = char.getObjectByName(HIPS);
    const hipLen = hips ? Math.abs(hips.position.getComponent(upAxis(hips.position.toArray()))) : 100;
    const scale = cfg.h / (hipLen * 0.0185);
    if (cfg.arms && armsSrc) {
      // the Paladin's own sword and shield, carried on the same bones he uses
      const k = hipLen / 95.6;                 // sized to this character
      for (const [name, boneName] of [["sword", "mixamorigRightHand"], ["shield", "mixamorigLeftForeArm"]]) {
        const src = armsSrc.scene.getObjectByName(name), bone = char.getObjectByName(boneName);
        if (!src || !bone) continue;
        if (cfg.halberd && name === "sword") continue;
        const prop = src.clone(true);
        prop.position.set(0, 0, 0); prop.rotation.set(0, 0, 0); prop.scale.setScalar(k);
        if (name === "shield") {
          // larger, and pushed out along its face normal so the arm sits behind it
          const grow = 1.35;
          const box = new THREE.Box3().setFromObject(prop);
          const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
          const e = size.toArray(), thin = e.indexOf(Math.min(...e));
          prop.scale.setScalar(k * grow);
          prop.position.copy(c).multiplyScalar(1 - grow);           // grow about its own centre
          const out = new THREE.Vector3().setComponent(thin, Math.sign(c.getComponent(thin)) || 1);
          prop.position.addScaledVector(out, (cfg.shieldOut || 0) * k);
          if (cfg.halberd) {
            // a buckler strapped to the forearm, where the big shield's centre was
            const b = makeBuckler();
            b.scale.setScalar(k * 2.275);
            b.position.copy(c).addScaledVector(out, (cfg.shieldOut || 0) * k);
            // slide it down the forearm toward the wrist
            const wrist = char.getObjectByName("mixamorigLeftHand");
            if (wrist) {
              const axis = wrist.position.clone().normalize(), len = wrist.position.length();
              b.position.addScaledVector(axis, len * 0.8 - b.position.dot(axis));
            }
            b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
            bone.add(b);
            continue;
          }
        }
        prop.traverse(o => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.material = o.material.clone();
          o.material.metalness = 0.8; o.material.roughness = 0.4; o.material.color.multiplyScalar(1.5);
        });
        bone.add(prop);
      }
    }
    if (cfg.prop) {
      const hand = char.getObjectByName("mixamorigRightHand");
      if (hand) {
        const prop = makeProp(cfg.prop, color);
        prop.position.set(0, 9, 2);
        prop.rotation.x = -Math.PI / 2;      // blade up out of the fist
        hand.add(prop);
        char.userData.propObj = prop;
      }
    }
    if (cfg.crown) {
      const head = char.getObjectByName("mixamorigHead");
      if (head) {
        const crown = type === "k" ? makeRoyalCrown(color) : makeCrown(color, false);
        crown.scale.setScalar(hipLen * 0.72);
        crown.position.y = hipLen * (cfg.crownY ?? 0.2);
        head.add(crown);
      }
    }
    const clips = Object.values(MX_SRC).map(src => retarget(src, char));
    if (!MX_SRC.Idle) {
      // no idle downloaded yet: hold the guard stance the slash starts from
      const slash = clips.find(c => c.name === "Slash");
      clips.push(THREE.AnimationUtils.subclip(slash, "Idle", 0, 2, 30));
    }
    // bind-pose leg rotations, captured before any animation plays
    char.userData.legRest = ["LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg", "LeftFoot", "RightFoot"]
      .map(n => char.getObjectByName("mixamorig" + n)).filter(Boolean).map(bn => [bn, bn.quaternion.clone()]);
    if (cfg.seraph) {
      // find the sword blade in the hand's own space while still in the bind pose
      const hand = char.getObjectByName("mixamorigRightHand");
      let sword = null;
      char.traverse(o => { if (o.isSkinnedMesh && /sword/i.test(o.name)) sword = o; });
      if (hand && sword) {
        // the sword is rigid on the hand, so the hand's inverse bind matrix
        // maps its vertices straight into the hand's own space
        const idx = sword.skeleton.bones.indexOf(hand);
        const toHand = sword.skeleton.boneInverses[Math.max(0, idx)];
        const v = new THREE.Vector3(), tip = new THREE.Vector3();
        const pos = sword.geometry.attributes.position;
        let far = 0;
        for (let i = 0; i < pos.count; i += 3) {
          v.fromBufferAttribute(pos, i).applyMatrix4(sword.bindMatrix).applyMatrix4(toHand);
          if (v.lengthSq() > far) { far = v.lengthSq(); tip.copy(v); }
        }
        char.userData.sword = { hand, mesh: sword, tip };
      }
    }
    const g = rigUp(char, clips, type, color, scale, "Slash", cfg.h);
    if (cfg.soles) char.position.set(-cfg.soles[0], (type === "k" ? DAIS : STAND[color]) - cfg.soles[1], -cfg.soles[2]);
    if (type === "k") { makeKing(g, char, color, cfg.h); return g; }
    const base = addBase(g, color);
    if (cfg.seraph) makeSeraph(g, char, hipLen, cfg.h, base);
    if (cfg.archmage) makeArchmage(g, char, hipLen, cfg.h);
    if (cfg.halberd) makeHalberdier(g, char);
    return g;
  }

  // ================= flying mounts: the knights =================
  // Knights are winged drakes: they stand on their square, and fly to move
  // or attack, which is why they alone can pass over other pieces.
  const MOUNT_CLIPS = { Idle: "metarig|idol", Fly: "metarig|flaping", Jump_Full_Long: "metarig|flaping" };
  let mountSrc = null;       // loaded gltf
  let mountBox = null;       // idle-pose bounds in the model's own units
  let ivoryMaps = null;      // original texture uuid -> pale recolour

  // true bounds of a skinned model in its current pose (Box3 can't see skinning)
  function skinnedBounds(root) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3(), v = new THREE.Vector3();
    root.traverse(o => {
      if (!o.isSkinnedMesh) return;
      o.skeleton.update();
      const pos = o.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 1200));
      for (let i = 0; i < pos.count; i += step) {
        o.boneTransform(i, v);
        box.expandByPoint(v.applyMatrix4(o.matrixWorld));
      }
    });
    return box;
  }

  // bleach a colour texture to ivory, keeping the golden belly plates
  function paleTexture(tex, gain = 1.55, lift = 38) {
    const img = tex.image;
    const c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i], g = px[i + 1], b = px[i + 2];
      if (r > 150 && g > 105 && g > b * 1.7) continue;          // gold stays gold
      const l = 0.3 * r + 0.59 * g + 0.11 * b;
      const k = Math.min(255, l * gain + lift);
      px[i] = k * 0.98 + r * 0.04; px[i + 1] = k * 0.95 + g * 0.03; px[i + 2] = k * 0.9 + b * 0.03;
    }
    ctx.putImageData(d, 0, 0);
    const out = tex.clone();
    out.source = new THREE.Source(c);
    out.needsUpdate = true;
    return out;
  }

  // The lowest points of its feet, each fixed to one bone, found once by looking
  // through the resting clip.
  let mountSoles = null;
  function wyvernSoles(root, ud) {
    if (mountSoles) return mountSoles;
    const points = {}, idle = ud.actions.Idle, was = idle.time, m = new THREE.Matrix4(), v = new THREE.Vector3();
    root.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const P = o.geometry.attributes.position, J = o.geometry.attributes.skinIndex.array, W = o.geometry.attributes.skinWeight.array;
      for (let i = 0; i < P.count; i++) {
        let k = i * 4;
        for (let n = 1; n < 4; n++) if (W[i * 4 + n] > W[k]) k = i * 4 + n;
        const b = o.skeleton.bones[J[k]];
        if (!/^foot[LR]/.test(b.name)) continue;
        m.multiplyMatrices(o.skeleton.boneInverses[J[k]], o.bindMatrix);
        (points[b.name] = points[b.name] || { b, all: [] }).all.push(new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(m));
      }
    });
    const found = new Map();
    for (let t = 0; t < 8; t++) {
      idle.time = idle.getClip().duration * t / 8;
      ud.mixer.update(0);
      for (const { b, all } of Object.values(points)) {
        b.updateWorldMatrix(true, false);
        let low = Infinity, best = null;
        for (const p of all) { const y = v.copy(p).applyMatrix4(b.matrixWorld).y; if (y < low) { low = y; best = p; } }
        found.set(best, [b.name, best]);
      }
    }
    idle.time = was;
    ud.mixer.update(0);
    return (mountSoles = [...found.values()]);
  }

  // Fire showing through from inside: `at` is where it is (it climbs from the chest
  // to the throat), `heat` how fierce. Shared by all of one wyvern's materials.
  function inward(material, fire) {
    material.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uFireAt: fire.at, uFireHeat: fire.heat });
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vFirePos;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvFirePos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vFirePos; uniform vec3 uFireAt; uniform float uFireHeat;")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          float fireNear = distance(vFirePos, uFireAt);
          totalEmissiveRadiance += (vec3(1.5, 0.3, 0.03) * exp(-fireNear * fireNear * 42.0) + vec3(0.5, 0.05, 0.005) * exp(-fireNear * fireNear * 11.0)) * uFireHeat * (0.2 + 1.8 * diffuseColor.rgb);`);
    };
  }

  function buildMount(type, color) {
    if (type !== "n" || !mountSrc) return null;
    if (!mountBox) {
      const probe = THREE.SkeletonUtils.clone(mountSrc.scene);
      const idle = mountSrc.animations.find(a => a.name === MOUNT_CLIPS.Idle);
      const m = new THREE.AnimationMixer(probe);
      if (idle) { m.clipAction(idle).play(); m.setTime(0.01); }
      mountBox = skinnedBounds(probe);
    }
    const root = THREE.SkeletonUtils.clone(mountSrc.scene);
    const fire = { at: { value: new THREE.Vector3() }, heat: { value: 0 } };
    if (color === "w" && !ivoryMaps) ivoryMaps = {};
    root.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      o.material = o.material.clone();
      if (color === "w" && o.material.map && o.material.map.image) {
        const key = o.material.map.uuid;
        if (!ivoryMaps[key]) ivoryMaps[key] = paleTexture(o.material.map);
        o.material.map = ivoryMaps[key];
        if (o.material.emissive) o.material.emissive.multiplyScalar(0.6);
      }
      if (o.material.isMeshStandardMaterial) inward(o.material, fire);
    });
    // centre the model on its square and stand it on the board
    const size = mountBox.getSize(new THREE.Vector3());
    const ctr = mountBox.getCenter(new THREE.Vector3());
    const shift = new THREE.Group();
    shift.position.set(-ctr.x, -mountBox.min.y, -ctr.z);
    shift.add(root);
    const char = new THREE.Group();
    char.add(shift);
    const scale = 1.45 / size.z;
    const clips = [];
    for (const [name, srcName] of Object.entries(MOUNT_CLIPS)) {
      const src = mountSrc.animations.find(a => a.name === srcName);
      if (src) { const c = src.clone(); c.name = name; clips.push(c); }
    }
    const g = rigUp(char, clips, type, color, scale, null, size.y * scale * 0.8);
    g.userData.flyer = true;
    // fire breath: the battle rears the neck (headPitch) and opens the jaw (jawOpen)
    const bones = {};
    root.traverse(o => { if (o.isBone) bones[o.name] = o; });
    const head = bones.head_021, jaw = bones.jaw_022, neck = bones.spine017_020;
    if (head && jaw) {
      const tip = bones.mouth7L_029 || jaw;
      const posed = [neck, head, jaw].filter(Boolean);
      // bones the clips leave alone would otherwise keep turning every frame
      const tracked = new Set(clips.flatMap(c => c.tracks.map(t => t.name.split(".")[0])));
      const rest = posed.map(b => (tracked.has(b.name) ? null : b.quaternion.clone()));
      const found = posed.map(() => new THREE.Quaternion()), left = [];
      const side = new THREE.Vector3(), rot = new THREE.Quaternion(), pq = new THREE.Quaternion();
      const turn = (b, angle) => {
        b.parent.getWorldQuaternion(pq);
        rot.setFromAxisAngle(side, angle);
        b.quaternion.premultiply(pq).premultiply(rot).premultiply(pq.invert());
      };
      g.userData.breath = true;
      g.userData.headPitch = 0;
      g.userData.jawOpen = 0;
      g.userData.mouth = v => tip.getWorldPosition(v);
      // the fire inside: k is how fierce, t where it has got to (0 the chest, 1 the throat)
      const chest = bones.spine009_017 || neck || head, from = new THREE.Vector3(), to = new THREE.Vector3();
      g.userData.stoke = (k, t) => {
        fire.heat.value = k;
        chest.getWorldPosition(from);
        jaw.getWorldPosition(to);
        fire.at.value.copy(from.lerp(to, t));
      };
      g.userData.postAnimate = () => {
        // (nor does a clip held still write its pose again: put back what we turned)
        posed.forEach((b, i) => {
          if (rest[i]) b.quaternion.copy(rest[i]);
          else if (left[i] && b.quaternion.equals(left[i])) b.quaternion.copy(found[i]);
          found[i].copy(b.quaternion);
          left[i] = null;
        });
        const hp = g.userData.headPitch, jo = g.userData.jawOpen;
        if (Math.abs(hp) < 0.001 && jo < 0.001) return;
        side.set(1, 0, 0).applyQuaternion(g.quaternion);
        if (neck) turn(neck, hp * 0.5);
        turn(head, hp * 0.5);
        turn(jaw, jo);
        posed.forEach((b, i) => { left[i] = b.quaternion.clone(); });
      };
    }
    const base = addBase(g, color);
    // At rest its feet stay planted on the base, however its body heaves as it
    // breathes; the more it beats its wings, the more it is let go.
    const soles = wyvernSoles(root, g.userData), at = new THREE.Vector3(), turnHead = g.userData.postAnimate;
    const claws = soles.map(([name, p]) => [bones[name], p]);
    g.userData.postAnimate = () => {
      const a = g.userData.actions.Idle, k = a && a.isRunning() ? Math.min(1, a.getEffectiveWeight()) : 0;
      let low = Infinity;
      char.position.y = 0;
      char.updateMatrix();
      if (k > 0.001) for (const [b, p] of claws) { b.updateWorldMatrix(true, false); low = Math.min(low, at.copy(p).applyMatrix4(b.matrixWorld).y - g.position.y); }
      if (low < Infinity) char.position.y = (STAND[color] - low) * k;
      if (turnHead) turnHead();
    };
    // the base stays behind when the drake takes off
    g.userData.animate = () => { const down = g.position.y < 0.03; for (const b of base) b.visible = down; };
    return g;
  }

  // ================= the queens: a seraph and a goddess of night =================
  // The most powerful piece never walks. Both queens float above their
  // square on feathered wings, ringed by an aura, and fly low when they move.
  let wingsProto = null, nyxSrc = null;

  // The wing model is one stiff shape. Give each wing three bones, one inside the
  // other: the shoulder, which beats, then two across the feathers, which trail
  // behind the beat so the wing bends. In the model's own space the wing hangs in
  // the x-y plane with its feathers down, reaching 0.6 out from the spine.
  const WING_BONES = [[0.028, -0.077, -0.077], [0.2, -0.1, -0.02], [0.38, -0.2, 0.05]];
  function prepWings(gltf) {
    const root = gltf.scene, v = new THREE.Vector3();
    root.updateMatrixWorld(true);
    wingsProto = [];
    root.traverse(o => {
      if (!o.isMesh) return;
      const geometry = o.geometry.clone().applyMatrix4(o.matrixWorld);
      geometry.computeBoundingBox();
      const left = geometry.boundingBox.getCenter(v).x >= 0;
      const p = geometry.attributes.position, idx = new Uint8Array(p.count * 4), wt = new Float32Array(p.count * 4);
      const ease = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      for (let i = 0; i < p.count; i++) {
        const x = Math.abs(p.getX(i)), mid = ease(x, 0.1, 0.32), tip = ease(x, 0.3, 0.5), k = left ? 0 : 3;
        idx.set([k, k + 1, k + 2, 0], i * 4);
        wt.set([1 - mid, mid * (1 - tip), mid * tip, 0], i * 4);
      }
      geometry.setAttribute("skinIndex", new THREE.BufferAttribute(idx, 4));
      geometry.setAttribute("skinWeight", new THREE.BufferAttribute(wt, 4));
      wingsProto.push({ geometry, material: o.material });
    });
  }

  function makeWings(tint, emissive) {
    const w = new THREE.Group(), bones = [];
    for (const side of [1, -1]) {
      let up = w, at = [0, 0, 0];
      for (const [x, y, z] of WING_BONES) {
        const b = new THREE.Bone();
        b.position.set((x - at[0]) * side, y - at[1], z - at[2]);
        up.add(b);
        bones.push(b);
        up = b;
        at = [x, y, z];
      }
    }
    w.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones), skins = [];
    for (const { geometry, material } of wingsProto) {
      const m = material.clone(), mesh = new THREE.SkinnedMesh(geometry, m);
      m.transparent = false;
      m.alphaTest = 0.4;
      m.depthWrite = true;
      m.side = THREE.DoubleSide;
      m.color.setHex(tint);
      if (m.emissive) { m.emissive.setHex(emissive); m.emissiveIntensity = 0.25; skins.push(m); }
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.raycast = THREE.Mesh.prototype.raycast;       // taps test the folded wing, which is quick
      w.add(mesh);
      mesh.bind(skeleton);
    }
    const dusk = new THREE.Color(emissive), violet = new THREE.Color(0x5c1c96);
    w.userData.shine = k => { for (const m of skins) { m.emissive.copy(dusk).lerp(violet, k); m.emissiveIntensity = 0.25 + 0.3 * k; } };
    // pitch turns the feathers from hanging down to trailing behind; beat then
    // lifts (+) and lowers (-) the wing; bend curls the tips; raise tilts it in its own plane
    w.userData.pose = (pitch, beat, bend, raise, reach) => {
      for (let i = 0; i < 6; i++) {
        const k = i < 3 ? 1 : -1;
        if (i % 3) bones[i].rotation.y = k * bend * (i % 3 === 1 ? 0.45 : 0.55);
        else { bones[i].rotation.set(pitch, k * beat, k * raise); bones[i].scale.x = reach; }
      }
    };
    return w;
  }

  // glowing ground disc + drifting motes; returns a per-frame updater
  function makeAura(g, hex, h, base) {
    const glow = (k, op) => new THREE.MeshBasicMaterial({
      color: new THREE.Color(hex).multiplyScalar(k), transparent: true, opacity: op,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.46, 28), glow(1.6, 0.4));
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.062;
    g.add(disc);
    const motes = [];
    const geo = new THREE.OctahedronGeometry(0.02);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(geo, glow(4, 1));
      g.add(m);
      motes.push({ m, off: i / 10, a: i * 2.399, r: 0.2 + (i % 4) * 0.07 });
    }
    // the ring and the base close up while she is in the air
    const stand = base.concat(disc);
    return (s, open = 1) => {
      for (const m of stand) { m.visible = open > 0.02; m.scale.setScalar(Math.max(0.02, open)); }
      disc.material.opacity = 0.32 + Math.sin(s * 2) * 0.1;
      for (const b of motes) {
        const u = (s * 0.22 + b.off) % 1;
        b.m.position.set(Math.cos(b.a + s * 0.6) * b.r, 0.1 + u * h * 1.15, Math.sin(b.a + s * 0.6) * b.r);
        b.m.material.opacity = Math.sin(Math.PI * u);
      }
    };
  }

  // How a winged queen travels. g.userData.fly = { u, beats, dist } while she is in
  // the air (u runs 0..1, set by Board3D.walkToPos): she throws her wings up, lifts
  // off on the downstroke, leans into the flight, then tips back and spreads her
  // wings to brake. She stays low, along her path: only knights go over other pieces.
  function wingFlight(g, wings, body, style) {
    const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    const mix = (a, b, t) => a + (b - a) * t;
    g.userData.wingbeat = style.beat;
    return s => {
      const f = g.userData.fly;
      const idle = Math.sin(s * style.idleSpeed), stir = idle * style.idle;
      if (!f) {
        g.userData.stand = 1;
        // `spell`: a queen gathering her power. rise: off the ground; spread: wings thrown open; lean: back (+) or into it (-)
        const c = g.userData.spell, w = c ? c.spread : 0;
        if (wings) wings.userData.pose(0, mix(stir, 0.35 + Math.sin(s * 17) * 0.025, w), mix(stir * 0.6, -0.2, w), w * 1.08, 1 + w * 0.35);
        if (wings && c && g.userData.color === "b") wings.userData.shine(Math.max(0, w));
        body.rotation.x = c ? c.lean : 0;
        body.position.z = 0;
        return c ? c.rise : 0;
      }
      g.userData.stand = 1 - smooth(f.u / 0.2) * smooth((1 - f.u) / 0.2);
      const u = f.u, air = smooth(u / 0.16) * smooth((1 - u) / 0.2), brake = smooth((u - 0.68) / 0.16) * smooth((1 - u) / 0.12);
      const th = u * f.beats * Math.PI * 2, ph = th + 0.3 * (1 - Math.cos(th));      // the downstroke is the quicker half
      const down = Math.sin(ph);                                                     // + pressing down, - lifting
      const amp = style.sweep * (1 - brake * 0.45);
      const lean = (style.lean * (1 - brake) - 0.24 * brake) * air;
      if (wings) wings.userData.pose(
        mix(0, 1.25 - Math.max(0, lean) * 0.6 - brake * 0.65, air),
        mix(stir, 0.22 + brake * 0.2 + Math.cos(ph) * amp, air),
        mix(stir * 0.6, down > 0 ? down * 0.5 : down * 0.75, air),
        air * 0.32,
        1 + air * (0.24 + down * 0.1));
      body.rotation.x = -lean;
      body.position.z = Math.sin(lean) * style.height * 0.45;                        // lean about her middle, feet trailing
      return smooth(u / 0.3) * smooth((1 - u) / 0.32) * f.height - Math.cos(ph) * 0.045 * air;
    };
  }

  // Ivory's bishop: an archmage of light, in a tall white mitre and a royal blue robe
  // to the ground. He hovers inside a turning ring of runes with crystals in orbit, his
  // crook blazes, and he travels as starlight instead of walking (see starlight3d.js).
  function makeArchmage(g, char, hipLen, h) {
    const hex = 0x7fc8ff, lift = 0.11;
    const glow = (k, op) => new THREE.MeshBasicMaterial({
      color: new THREE.Color(hex).multiplyScalar(k), transparent: true, opacity: op,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    // rune circle on the ground: two rings and a band of glyph marks
    const circle = new THREE.Group();
    circle.rotation.x = -Math.PI / 2;
    circle.position.y = 0.066;
    circle.add(new THREE.Mesh(new THREE.RingGeometry(0.4, 0.425, 48), glow(2.2, 0.9)));
    circle.add(new THREE.Mesh(new THREE.RingGeometry(0.27, 0.285, 40), glow(2.2, 0.8)));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(i % 3 ? 0.035 : 0.06, 0.085), glow(2.6, 0.9));
      m.position.set(Math.cos(a) * 0.343, Math.sin(a) * 0.343, 0);
      m.rotation.z = a + Math.PI / 2 + (i % 2 ? 0.5 : -0.3);
      circle.add(m);
    }
    g.add(circle);
    // crystals orbiting at chest height
    const crystals = [];
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), glow(3.2, 0.95));
      c.scale.y = 1.8;
      g.add(c);
      crystals.push(c);
    }
    // the staff head burns with light
    const hand = char.getObjectByName("mixamorigRightHand");
    const staff = char.userData.propObj;
    let flare = null;
    if (staff) {
      flare = new THREE.Mesh(new THREE.IcosahedronGeometry(8.5, 2), glow(3, 0.8));
      flare.position.set(0, CROOK, 0);
      staff.add(flare);
      g.userData.castFrom = flare;          // spells leave from the staff head
    }
    const head = char.getObjectByName("mixamorigHead");
    if (head) {
      const hat = makeMitre();
      hat.scale.setScalar(hipLen / 1.201);                                // the model's metres, in the bones' units
      hat.position.set(0, hipLen * 0.118, hipLen * 0.0);
      hat.rotation.x = -0.12;
      head.add(hat);
    }
    const robe = hangVestment(g, char, h);
    // hold the staff upright, its crook across his front, whatever the hand is doing; and
    // let his legs hang straight inside the robe instead of following a fighter's stance
    const hq = new THREE.Quaternion(), gq = new THREE.Quaternion(), legRest = char.userData.legRest || [];
    // raise his right arm, over whatever the animation has it doing. The animation only
    // writes to a bone that has changed, so remember where it last left this one
    const arm = char.getObjectByName("mixamorigRightArm"), was = new THREE.Quaternion(), set = new THREE.Quaternion(9, 9, 9, 9), turn = new THREE.Quaternion(), side = new THREE.Vector3();
    const lift_ = () => {
      if (!arm.quaternion.equals(set)) was.copy(arm.quaternion);
      const k = g.userData.spell.raise;
      if (!k) { if (set.x !== 9) { arm.quaternion.copy(was); set.x = 9; } return; }
      arm.parent.getWorldQuaternion(hq);
      side.set(1, 0, 0).applyQuaternion(g.getWorldQuaternion(gq)).applyQuaternion(hq.invert());
      arm.quaternion.copy(was).premultiply(turn.setFromAxisAngle(side, k));
      set.copy(arm.quaternion);
    };
    g.userData.postAnimate = () => {
      for (const [bn, q] of legRest) bn.quaternion.copy(q);
      if (arm) lift_();
      if (staff) {
        hand.getWorldQuaternion(hq);
        staff.quaternion.copy(hq.invert()).multiply(g.getWorldQuaternion(gq));
      }
      if (robe) robe();
    };
    g.userData.teleport = true;
    g.userData.teleportStyle = "starlight";
    g.userData.crystals = crystals;
    // on his way as starlight. way: which side of `cut` still shows; ring: how open the circle is; charge: how brightly it burns
    const st = g.userData.star = { way: 0, cut: 0, ring: 1, charge: 0 };
    // casting. raise: his crook held high; ring: the crystals gone from him (0) to stand round `at` (1)
    const sp = g.userData.spell = { raise: 0, ring: 0, charge: 0, at: new THREE.Vector3(), wide: 0.6, tall: 1 };
    const seen = y => (st.way ? Math.max(0, Math.min(1, 0.5 + (y - st.cut) * st.way * 8)) : 1);
    const UP = new THREE.Vector3(0, 1, 0), far = new THREE.Vector3(), signs = g.userData.runes && g.userData.runes.color.clone();
    g.userData.flameColor = hex;
    const prev = g.userData.animate;
    g.userData.animate = t => {
      if (prev) prev(t);
      const s = t * 0.001;
      char.position.y = lift + Math.sin(s * 1.8) * 0.03;
      circle.rotation.z = s * 0.5;
      const lit = Math.max(st.charge, sp.charge);
      circle.scale.setScalar(Math.max(0.01, st.ring));
      circle.children.forEach((m, i) => { m.material.opacity = Math.min(1, 0.65 + Math.sin(s * 3 + i) * 0.25 + lit * 0.5) * st.ring; });
      crystals.forEach((c, i) => {
        const a = s * 1.1 + (i / crystals.length) * Math.PI * 2;
        c.position.set(Math.cos(a) * 0.36, h * 0.55 + Math.sin(s * 2 + i * 1.7) * 0.1, Math.sin(a) * 0.36);
        c.rotation.y = s * 2 + i;
        c.material.opacity = 0.95 * seen(h * 0.55);
        c.scale.setScalar(1 + sp.ring * 0.25); c.scale.y *= 1.8;
        if (sp.ring > 0) {
          // one after another, over his prey's head and round it
          let k = Math.max(0, Math.min(1, sp.ring * 1.45 - i * 0.15));
          k = k * k * (3 - 2 * k);
          const b = s * 1.7 + (i / crystals.length) * Math.PI * 2;
          far.set(Math.cos(b) * sp.wide, sp.tall * (i % 2 ? 0.92 : 0.42), Math.sin(b) * sp.wide).add(sp.at).sub(g.position).applyAxisAngle(UP, -g.rotation.y);
          c.position.lerp(far, k).y += Math.sin(k * Math.PI) * 0.4;
          c.rotation.y += k * s * 6;
        }
      });
      const r = g.userData.runes;
      if (r) { r.opacity = (0.72 + Math.sin(s * 1.6) * 0.2) * seen(0.1); r.color.copy(signs).multiplyScalar(1 + lit * 1.4); }
      if (flare) { flare.scale.setScalar(0.85 + Math.sin(s * 8) * 0.18 + sp.charge * 0.55); flare.material.opacity = 0.8 * seen(h + 0.35); }
    };
  }

  // eight signs of light, side by side, for the hem of his robe
  let runeMarks = null;
  function runeSheet() {
    if (runeMarks) return runeMarks;
    const S = 64, c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = S * 8; c.height = S;
    // moons, stars and suns: signs of our own, since real runes can carry meanings that
    // don't belong in a child's game
    g.strokeStyle = g.fillStyle = "#fff"; g.lineWidth = 6; g.lineCap = g.lineJoin = "round";
    const TAU = Math.PI * 2, H = S / 2;
    const ring = r => { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); };
    const dot = r => { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); };
    const star = (points, r, inner) => {
      g.beginPath();
      for (let k = 0; k < points * 2; k++) { const a = k * Math.PI / points - Math.PI / 2, d = k % 2 ? r * inner : r; g.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
      g.closePath();
    };
    const moon = () => { g.beginPath(); g.arc(0, 0, 21, 0.75, TAU - 0.75); g.arc(12, 0, 14.7, -1.337, 1.337, true); g.closePath(); g.fill(); };
    [
      () => moon(),
      () => { star(4, 25, 0.3); g.fill(); },
      () => { ring(10); for (let k = 0; k < 8; k++) { const a = k * TAU / 8; g.beginPath(); g.moveTo(Math.cos(a) * 18, Math.sin(a) * 18); g.lineTo(Math.cos(a) * 24, Math.sin(a) * 24); g.stroke(); } },
      () => { star(5, 24, 0.42); g.fill(); },
      () => { ring(20); dot(7); },
      () => { star(4, 25, 0.3); g.fill(); },
      () => moon(),
      () => { star(5, 24, 0.42); g.fill(); },
    ].forEach((sign, n) => { g.save(); g.translate(n * S + H, H); sign(); g.restore(); });
    runeMarks = new THREE.CanvasTexture(c);
    runeMarks.anisotropy = 4;
    return runeMarks;
  }

  // The robe below his belt: cloth to the ground, a white stole edged in gold down the front and back.
  function hangVestment(g, char, h) {
    let man = null;
    char.traverse(o => { if (o.isSkinnedMesh && o.material.name === "Vestment") man = o; });
    if (!man || !MX.ganfaul.waist.length) return null;
    const at = man.skeleton.bones.findIndex(b => b.name === "mixamorigHips"), hip = man.skeleton.bones[at];
    const sewn = new THREE.Matrix4().multiplyMatrices(man.skeleton.boneInverses[at], man.bindMatrix);
    // the widest he is in each direction, so the belt goes round him
    const belt = Array.from({ length: SKIRT_C }, (_, c) => {
      const a = c / SKIRT_C * Math.PI * 2;
      return Math.max(0.15, ...MX.ganfaul.waist.filter(([x, z]) => Math.cos(Math.atan2(z, x) - a) > 0.96).map(([x, z]) => Math.hypot(x, z)));
    });
    const rows = [], top = MAGE_WAIST + 0.02, hem = 0.05, n = 14;
    for (let r = 0; r < n; r++) {
      const v = r / (n - 1), k = Math.min(1, v * 2.4);
      rows.push({ x: 0, z: -0.01 * v, y: top + (hem - top) * v, r: belt.map(b => (b + (0.2 - b) * k) * (v ? 1.09 : 1.05) + 0.235 * Math.pow(v, 0.95)) });
    }
    const cloth = ([r, g, b], rough, metal) => { const m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: metal }); m.color.setRGB(r, g, b); return m; };
    const runes = new THREE.MeshBasicMaterial({
      map: runeSheet(), color: new THREE.Color(0x7fc8ff).multiplyScalar(2.2), transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    g.userData.runes = runes;
    // it turns with his hips but always hangs straight down
    const hang = new THREE.Object3D();
    return makeSkirt(g, {
      runes,
      rows, fitted: 1, hang, sway: h * 0.3, pleats: 12, depth: 0.105, sash: 1, hem: 2,
      cloth: cloth(VEST.blue, 0.72, 0), trim: cloth(VEST.gold, 0.5, 0.35), panel: cloth(VEST.white, 0.7, 0),
      bands: [[24, 25], [35, 36], [84, 85], [95, 96]], panels: [[25, 35], [85, 95]],
      pin: m => {
        hip.updateWorldMatrix(true, false);
        m.multiplyMatrices(hip.matrixWorld, sewn);
        hang.rotation.y = Math.atan2(m.elements[8], m.elements[10]);
      },
    });
  }

  // ================= the queens' skirts: real cloth =================
  // A ring of points hangs from her waist and is simulated like the king's cloak:
  // it falls, sways, trails behind her in the air and settles again. That moves the
  // skirt as a whole; the finer pleats are laid over it when the smooth surface is
  // drawn through the points.
  //   rows:   rest shape, waist to hem, in her own units: [{ y, x, z, r: [radius per direction] }]
  //   fitted: how many rows from the top are sewn to her body
  //   pin(m): writes the matrix taking her units to the world at the waist
  //   hang:   the object whose bearing the skirt hangs from
  //   legs:   [[joint, joint, radius]] the cloth lies over
  //   wind(): a gale to blow it about (a vector), or nothing
  const SKIRT_C = 24;
  const WAVE = 1024, turnOf = WAVE / (Math.PI * 2);
  const CREST = Float32Array.from({ length: WAVE }, (_, i) => 2 * Math.pow(0.5 + 0.5 * Math.cos(i / turnOf), 0.7) - 1);
  const COSINE = Float32Array.from({ length: WAVE }, (_, i) => Math.cos(i / turnOf));
  const wave = (table, x) => table[(x * turnOf + 65536.5) & (WAVE - 1)];
  function makeSkirt(g, opts) {
    const C = SKIRT_C, R = opts.rows.length, N = C * R, K = opts.fitted, TAU = Math.PI * 2;
    const rest = new Float32Array(N * 3), P = new Float32Array(N * 3), Q = new Float32Array(N * 3), G = new Float32Array(N * 3);
    opts.rows.forEach((w, r) => {
      for (let c = 0; c < C; c++) rest.set([w.x + Math.cos(c / C * TAU) * w.r[c], w.y, w.z + Math.sin(c / C * TAU) * w.r[c]], (r * C + c) * 3);
    });
    const mid = [0, 0, 0];
    for (let c = 0; c < C; c++) for (let k = 0; k < 3; k++) mid[k] += rest[((K - 1) * C + c) * 3 + k] / C;
    const between = (a, b) => Math.hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1], rest[a * 3 + 2] - rest[b * 3 + 2]);
    const la = [], lb = [], ll = [];
    const link = (a, b) => { la.push(a); lb.push(b); ll.push(between(a, b)); };
    const at = (r, c) => r * C + (c + C) % C;
    for (let r = K - 1; r < R; r++) for (let c = 0; c < C; c++) {
      if (r + 1 < R) { link(at(r, c), at(r + 1, c)); link(at(r, c), at(r + 1, c + 1)); link(at(r, c + 1), at(r + 1, c)); }
      if (r >= K) link(at(r, c), at(r, c + 1));
    }
    const free = new Float32Array(R);                       // 0 at the last sewn row, 1 at the hem
    for (let r = 0; r < R; r++) free[r] = Math.max(0, (r - K + 1) / (R - K));

    // ---- the surface that is drawn ----
    const SU = 5, SV = 2, U = C * SU, V = (R - 1) * SV + 1;
    const pos = new Float32Array(U * V * 3), nor = new Float32Array(U * V * 3), col = new Float32Array(U * V * 3);
    const cr = t => [(-t + 2 * t * t - t * t * t) / 2, (2 - 5 * t * t + 3 * t * t * t) / 2, (t + 4 * t * t - 3 * t * t * t) / 2, (t * t * t - t * t) / 2];
    const WU = Array.from({ length: SU }, (_, i) => cr(i / SU));
    // uneven pleats, rounded on the crest and pinched in the valley
    const phase = new Float32Array(U), minor = new Float32Array(U), deep = new Float32Array(U), n = opts.pleats || 13;
    for (let u = 0; u < U; u++) {
      const a = u / U * TAU;
      phase[u] = a * n + 1.7 * Math.sin(a * 2 + 1.1) + 1.1 * Math.sin(a * 5 + 0.3);
      deep[u] = 0.75 + 0.35 * Math.sin(a * 3 + 0.6) + 0.2 * Math.sin(a * 7 + 2.2);      // some folds are deeper than others
      minor[u] = a * (n + 6) + 1.2 * Math.sin(a * 2 + 2);
    }
    const fold = (u, v, s) => (wave(CREST, phase[u] + wave(COSINE, s * 0.8 + u * 0.1) * 0.22 * v) + 0.35 * wave(COSINE, minor[u] + v * 1.5)) / 1.35 * deep[u];
    const depth = new Float32Array(V);
    for (let v = 0; v < V; v++) {
      const f = Math.max(0, (v / SV - K + 1) / (R - K));
      depth[v] = (opts.depth || 0.1) * Math.min(1, f * 1.15 + 0.12 * Math.min(1, f * 12));
      for (let u = 0; u < U; u++) {
        const k = 1 - Math.min(1, depth[v] * 9) * 0.34 * (0.5 - 0.5 * fold(u, f, 0));      // valleys hold shadow
        col.fill(k, (v * U + u) * 3, (v * U + u) * 3 + 3);
      }
    }
    const idx = [], geo = new THREE.BufferGeometry();
    const strip = (a, b) => { for (let v = a; v < b; v++) for (let u = 0; u < U; u++) { const p = v * U + u, q = v * U + (u + 1) % U; idx.push(p, q, p + U, q, q + U, p + U); } };
    const mats = [opts.cloth, opts.trim].concat(opts.panel || []), cut = opts.sash || 0;
    if (cut) strip(0, cut);
    strip(V - 1 - (opts.hem || 1), V - 1);
    const trimmed = idx.length;
    strip(cut, V - 1 - (opts.hem || 1));
    if (opts.bands) {
      // strips of trim down its length: [from, to] in steps round the skirt
      const banded = t => { const u = Math.min(...[0, 1, 2].map(k => idx[t + k] % U)); return opts.bands.some(([a, b]) => u >= a && u < b); };
      const panelled = t => { const u = Math.min(...[0, 1, 2].map(k => idx[t + k] % U)); return opts.panels && opts.panels.some(([a, b]) => u >= a && u < b); };
      const plain = [], band = [], panel = [];             // panels: the same, in a cloth of their own
      for (let t = trimmed; t < idx.length; t += 3) (banded(t) ? band : panelled(t) ? panel : plain).push(idx[t], idx[t + 1], idx[t + 2]);
      idx.length = trimmed;
      idx.push(...band, ...plain, ...panel);
      geo.addGroup(0, trimmed + band.length, 1);
      geo.addGroup(trimmed + band.length, plain.length, 0);
      if (panel.length) geo.addGroup(trimmed + band.length + plain.length, panel.length, 2);
    } else {
      geo.addGroup(0, trimmed, 1);
      geo.addGroup(trimmed, idx.length - trimmed, 0);
    }
    geo.setIndex(idx);
    const pa = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), na = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", pa);
    geo.setAttribute("normal", na);
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    for (const m of mats) { m.side = THREE.DoubleSide; m.vertexColors = true; }
    const sheet = new THREE.Mesh(geo, mats);
    sheet.castShadow = sheet.receiveShadow = true;
    sheet.frustumCulled = false;
    g.add(sheet);
    if (opts.runes) {
      // signs woven in above the hem: the same moving points, drawn once more in light
      const signs = [], where = new Float32Array(U * V * 2), low = V - 2 - (opts.hem || 1), tall = 3, wide = 6, plain = u => !(opts.bands || []).concat(opts.panels || []).some(([a, b]) => u + wide > a && u < b);
      for (let n = 0; n * 8 + 7 < U; n++) {
        const u0 = n * 8 + 1;
        if (!plain(u0)) continue;
        for (let r = 0; r <= tall; r++) for (let c = 0; c <= wide; c++) {
          const k = (low - r) * U + u0 + c;
          where.set([(n * 5 % 8 + 1 - c / wide) / 8, r / tall], k * 2);          // (seen from outside, u runs right to left)
          if (r < tall && c < wide) signs.push(k, k - U, k + 1, k + 1, k - U, k - U + 1);
        }
      }
      const over = new THREE.BufferGeometry();
      over.setIndex(signs);
      over.setAttribute("position", pa);
      over.setAttribute("uv", new THREE.BufferAttribute(where, 2));
      const light = new THREE.Mesh(over, opts.runes);
      light.frustumCulled = false;
      light.renderOrder = 1;
      light.layers.set(1);
      g.add(light);
    }

    const M = new THREE.Matrix4(), inv = new THREE.Matrix4(), turn = new THREE.Matrix4(), qt = new THREE.Quaternion(), v3 = new THREE.Vector3(), size = new THREE.Vector3();
    const legs = (opts.legs || []).filter(l => l[0] && l[1]).map(([a, b, r]) => ({ a, b, r, p: new THREE.Vector3(), q: new THREE.Vector3() }));
    const fine = new Float32Array(R * U * 3);
    let hung = 0, clock = 0, last = 1 / 60;            // hung: how often it was laid at rest since she was made

    // legs that stride: wherever one reaches past the cloth, the cloth is carried out in
    // front of it (never pushed in behind it)
    const stride = first => {
      for (let r = first / C; r < R; r++) {
        let cx = 0, cy = 0, cz = 0;
        for (let c = 0; c < C; c++) { const j = (r * C + c) * 3; cx += G[j] / C; cy += P[j + 1] / C; cz += G[j + 2] / C; }
        for (const k of legs) {
          const dy = k.q.y - k.p.y, t = Math.max(0, Math.min(1, Math.abs(dy) < 1e-4 ? 1 : (cy - k.p.y) / dy)), off = cy - k.p.y - dy * t;
          const wide = k.r * k.r - off * off;
          if (wide <= 0) continue;
          const lx = k.p.x + (k.q.x - k.p.x) * t - cx, lz = k.p.z + (k.q.z - k.p.z) * t - cz;
          for (let c = 0; c < C; c++) {
            const j = (r * C + c) * 3, x = P[j] - cx, z = P[j + 2] - cz, l = Math.hypot(x, z) || 1e-6, along = (lx * x + lz * z) / l, side = (lx * z - lz * x) / l, w = wide - side * side;
            if (along <= 0 || w <= 0) continue;
            const e = (along + Math.sqrt(w)) / l;
            if (e > 1) { P[j] = cx + x * e; P[j + 2] = cz + z * e; }
          }
        }
      }
    };

    const soft = opts.stride && new Float32Array(N * 3);
    const settle = (now, dt) => {
      const E = M.elements, T = turn.elements, s = now * 0.001;
      // where every point would hang if she stood still
      const ox = E[0] * mid[0] + E[4] * mid[1] + E[8] * mid[2] + E[12], oy = E[1] * mid[0] + E[5] * mid[1] + E[9] * mid[2] + E[13], oz = E[2] * mid[0] + E[6] * mid[1] + E[10] * mid[2] + E[14];
      let far = 0;
      for (let i = 0, j = 0; i < N; i++, j += 3) {
        let x = rest[j], y = rest[j + 1], z = rest[j + 2];
        if (i < K * C) {
          G[j] = E[0] * x + E[4] * y + E[8] * z + E[12]; G[j + 1] = E[1] * x + E[5] * y + E[9] * z + E[13]; G[j + 2] = E[2] * x + E[6] * y + E[10] * z + E[14];
          if (!i) far = Math.hypot(P[0] - G[0], P[1] - G[1], P[2] - G[2]);
        } else {
          x -= mid[0]; y -= mid[1]; z -= mid[2];
          G[j] = ox + T[0] * x + T[4] * y + T[8] * z; G[j + 1] = oy + T[1] * x + T[5] * y + T[9] * z; G[j + 2] = oz + T[2] * x + T[6] * y + T[10] * z;
        }
      }
      if (hung < 3 || now - clock > 400 || far > 0.7) { P.set(G); if (opts.stride) stride(K * C); Q.set(P); hung++; clock = now; last = 1 / 60; return; }
      for (let j = 0; j < K * C * 3; j++) { P[j] = G[j]; Q[j] = G[j]; }
      const keep = Math.pow(0.955, dt * 60) * dt / last, k2 = dt * dt;
      last = dt; clock = now;
      const blow = opts.wind && opts.wind();
      for (let r = K; r < R; r++) {
        const f = free[r], pull = Math.min(0.5, (70 - 48 * f) * k2), wind = 0.75 * f * k2;
        for (let c = 0; c < C; c++) {
          const j = (r * C + c) * 3, a = c / C * TAU;
          const gust = Math.sin(s * 1.5 + a * 2 - r * 0.35) + 0.6 * Math.sin(s * 0.9 - a + r * 0.2);
          for (let k = 0; k < 3; k++) {
            const p = P[j + k];
            P[j + k] = p + (p - Q[j + k]) * keep + (G[j + k] - p) * pull;
            Q[j + k] = p;
          }
          if (blow) {                                       // a gale, in flurries
            const w = f * k2 * (0.65 + 0.35 * Math.sin(s * 12 + a * 3 - r * 0.8));
            P[j] += blow.x * w; P[j + 1] += blow.y * w; P[j + 2] += blow.z * w;
          }
          P[j] += (Math.cos(a) * gust + Math.sin(s * 1.1) * 0.8) * wind;
          P[j + 2] += (Math.sin(a) * gust + Math.cos(s * 0.8) * 0.8) * wind;
        }
      }
      const floor = g.position.y + (opts.floor || 0.06), first = K * C, sc = size.x;
      for (let it = 0; it < 4; it++) {
        for (let i = 0; i < ll.length; i++) {
          const a = la[i] * 3, b = lb[i] * 3;
          const x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6;
          const pinned = la[i] < first, e = (l - ll[i] * sc) / l * (pinned ? 0.9 : 0.45);
          if (!pinned) { P[a] += x * e; P[a + 1] += y * e; P[a + 2] += z * e; }
          P[b] -= x * e; P[b + 1] -= y * e; P[b + 2] -= z * e;
        }
        if (opts.stride) stride(first);
        else for (const k of legs) {
          const dx = k.q.x - k.p.x, dy = k.q.y - k.p.y, dz = k.q.z - k.p.z, dd = dx * dx + dy * dy + dz * dz || 1;
          for (let j = first * 3; j < N * 3; j += 3) {
            let t = ((P[j] - k.p.x) * dx + (P[j + 1] - k.p.y) * dy + (P[j + 2] - k.p.z) * dz) / dd;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const x = P[j] - k.p.x - dx * t, y = P[j + 1] - k.p.y - dy * t, z = P[j + 2] - k.p.z - dz * t, l = x * x + y * y + z * z;
            if (l < k.r * k.r && l > 1e-9) { const e = k.r / Math.sqrt(l) - 1; P[j] += x * e; P[j + 1] += y * e; P[j + 2] += z * e; }
          }
        }
      }
      if (opts.stride) {
        // heavy cloth: no sharp creases where a knee lifts it
        soft.set(P);
        for (let r = K; r < R; r++) for (let c = 0; c < C; c++) {
          const j = at(r, c) * 3, a = at(r, c - 1) * 3, b = at(r, c + 1) * 3, u = at(r - 1, c) * 3, d = at(r + 1 < R ? r + 1 : r, c) * 3;
          for (let k = 0; k < 3; k++) {
            const round = (soft[a + k] + soft[b + k]) / 2 - soft[j + k], down = r + 1 < R ? (soft[u + k] + soft[d + k]) / 2 - soft[j + k] : 0;
            P[j + k] += round * 0.3 + down * 0.35;
          }
        }
      }
      // never far from where it should hang, so it always covers her
      for (let r = K; r < R; r++) {
        const most = (0.06 + 0.5 * free[r]) * opts.sway;
        for (let c = 0; c < C; c++) {
          const j = (r * C + c) * 3, x = P[j] - G[j], y = P[j + 1] - G[j + 1], z = P[j + 2] - G[j + 2], l = Math.hypot(x, y, z);
          if (l > most) { const e = most / l; P[j] = G[j] + x * e; P[j + 1] = G[j + 1] + y * e; P[j + 2] = G[j + 2] + z * e; }
          if (P[j + 1] < floor) P[j + 1] = floor;
        }
      }
    };

    const drape = now => {
      const s = now * 0.001, I = inv.elements;
      // round each ring, in her own space
      for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
        const a = at(r, c - 1) * 3, b = at(r, c) * 3, d = at(r, c + 1) * 3, e = at(r, c + 2) * 3;
        for (let i = 0; i < SU; i++) {
          const w = WU[i], o = (r * U + c * SU + i) * 3;
          const x = P[a] * w[0] + P[b] * w[1] + P[d] * w[2] + P[e] * w[3];
          const y = P[a + 1] * w[0] + P[b + 1] * w[1] + P[d + 1] * w[2] + P[e + 1] * w[3];
          const z = P[a + 2] * w[0] + P[b + 2] * w[1] + P[d + 2] * w[2] + P[e + 2] * w[3];
          fine[o] = I[0] * x + I[4] * y + I[8] * z + I[12]; fine[o + 1] = I[1] * x + I[5] * y + I[9] * z + I[13]; fine[o + 2] = I[2] * x + I[6] * y + I[10] * z + I[14];
        }
      }
      // down the length, then the pleats
      const L = U * 3;
      for (let v = 0; v < V; v++) {
        const r = v >> 1, half = v & 1, r0 = Math.max(0, r - 1) * L, r1 = r * L, r2 = Math.min(R - 1, r + 1) * L, r3 = Math.min(R - 1, r + 2) * L, o = v * L;
        let cx = 0, cy = 0, cz = 0;
        for (let j = 0; j < L; j += 3) {
          for (let k = 0; k < 3; k++) pos[o + j + k] = half ? (9 * (fine[r1 + j + k] + fine[r2 + j + k]) - fine[r0 + j + k] - fine[r3 + j + k]) / 16 : fine[r1 + j + k];
          cx += pos[o + j]; cy += pos[o + j + 1]; cz += pos[o + j + 2];
        }
        cx /= U; cy /= U; cz /= U;
        const f = Math.max(0, (v / SV - K + 1) / (R - K));
        if (depth[v] > 0) for (let u = 0, j = o; u < U; u++, j += 3) {
          const e = 1 + fold(u, f, s) * depth[v];
          pos[j] = cx + (pos[j] - cx) * e; pos[j + 1] = cy + (pos[j + 1] - cy) * e; pos[j + 2] = cz + (pos[j + 2] - cz) * e;
        }
      }
      for (let v = 0; v < V; v++) {
        const up = Math.max(0, v - 1) * L, dn = Math.min(V - 1, v + 1) * L, o = v * L;
        for (let u = 0; u < U; u++) {
          const j = u * 3, a = o + (u ? j - 3 : L - 3), b = o + (u < U - 1 ? j + 3 : 0);
          const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
          const vx = pos[dn + j] - pos[up + j], vy = pos[dn + j + 1] - pos[up + j + 1], vz = pos[dn + j + 2] - pos[up + j + 2];
          const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z) || 1;
          nor[o + j] = x / l; nor[o + j + 1] = y / l; nor[o + j + 2] = z / l;
        }
      }
      pa.needsUpdate = na.needsUpdate = true;
    };

    const was = new THREE.Vector3(1e9, 0, 0);
    let rested = false;
    const move = () => {
      // standing still, every other frame is plenty
      const still = !g.userData.fly && was.distanceToSquared(g.position) < 1e-8;
      was.copy(g.position);
      if (still && hung > 2 && (rested = !rested)) return;
      const now = performance.now(), dt = Math.min(1 / 30, Math.max(1 / 240, (now - clock) / 1000));
      opts.pin(M);
      size.setFromMatrixScale(M);
      opts.hang.getWorldQuaternion(qt);
      turn.compose(v3.set(0, 0, 0), qt, size);
      for (const k of legs) { k.a.updateWorldMatrix(false, false); k.b.updateWorldMatrix(false, false); k.p.setFromMatrixPosition(k.a.matrixWorld); k.q.setFromMatrixPosition(k.b.matrixWorld); }
      settle(now, dt);
      inv.copy(g.matrixWorld).invert();
      drape(now);
      if (move.lined) line();
    };
    // for a cape that lies over it: where each ring of the skirt is, and how wide in each direction
    const ring = new Float32Array(R * 4), wide = new Float32Array(N);
    const line = () => {
      for (let r = 0; r < R; r++) {
        let x = 0, y = 0, z = 0;
        for (let c = 0; c < C; c++) { const j = (r * C + c) * 3; x += P[j] / C; y += P[j + 1] / C; z += P[j + 2] / C; }
        ring.set([x, y, z, Math.atan2(P[r * C * 3 + 2] - z, P[r * C * 3] - x)], r * 4);
        for (let c = 0; c < C; c++) { const j = (r * C + c) * 3; wide[r * C + c] = Math.hypot(P[j] - x, P[j + 2] - z); }
      }
    };
    // moves a point (in the world) out of the skirt
    move.clear = p => {
      if (p.y > ring[1]) return;
      let r = 0;
      while (r < R - 2 && ring[r * 4 + 5] > p.y) r++;
      const t = Math.max(0, Math.min(1, (ring[r * 4 + 1] - p.y) / (ring[r * 4 + 1] - ring[r * 4 + 5] || 1))), n = r * 4;
      const x = p.x - ring[n] - (ring[n + 4] - ring[n]) * t, z = p.z - ring[n + 2] - (ring[n + 6] - ring[n + 2]) * t, l = Math.hypot(x, z);
      const c = ((Math.atan2(z, x) - ring[n + 3]) / TAU * C + C * 4) % C, c0 = Math.floor(c), c1 = (c0 + 1) % C, m = c - c0;
      const at0 = wide[r * C + c0] + (wide[r * C + c1] - wide[r * C + c0]) * m, at1 = wide[r * C + C + c0] + (wide[r * C + C + c1] - wide[r * C + C + c0]) * m;
      const out = (at0 + (at1 - at0) * t) * 1.1 + 0.03;
      if (l < out && l > 1e-5) { p.x += x * (out / l - 1); p.z += z * (out / l - 1); }
    };
    move();
    return move;
  }

  // drops the triangles of a mesh that `gone(a, b, c)` picks out by corner number
  function dropTriangles(geo, gone) {
    const src = geo.index.array, out = [];
    for (let i = 0; i < src.length; i += 3) if (!gone(src[i], src[i + 1], src[i + 2])) out.push(src[i], src[i + 1], src[i + 2]);
    geo.setIndex(out);
  }

  // The Vampire Lord's robe keeps its fitted top and belt; below the belt it is cloth.
  // What the robe and cape cover (thighs, plate armor, the weapons slung on his back) is
  // not drawn, so it can't poke through.
  const ROBE_WAIST = 1.2258;
  function openRobe(gltf) {
    gltf.scene.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const p = o.geometry.attributes.position;
      if (/gown/i.test(o.material.name)) {
        if (!gltf.waist) gltf.waist = [];
        for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - ROBE_WAIST) < 0.002) gltf.waist.push([p.getX(i), p.getZ(i)]);
        dropTriangles(o.geometry, (a, b, c) => Math.min(p.getY(a), p.getY(b), p.getY(c)) < ROBE_WAIST - 0.002);
        return;
      }
      const at = o.geometry.attributes.skinIndex, by = o.geometry.attributes.skinWeight, get = ["getX", "getY", "getZ", "getW"];
      const under = Array.from({ length: p.count }, (_, i) => {
        const k = get.reduce((m, n) => (by[n](i) > by[m](i) ? n : m));
        const bone = o.skeleton.bones[at[k](i)].name.replace("mixamorig", "");
        return /^(Hips|Spine1?|(Left|Right)UpLeg)$|_skirt\d|_horn\d/.test(bone) || (/^(Left|Right)Leg$/.test(bone) && p.getY(i) > 0.45);
      });
      dropTriangles(o.geometry, (a, b, c) => under[a] && under[b] && under[c]);
    });
  }

  // how far a belt line (points [x, z]) stands out in each direction the cloth is hung
  const beltOf = line => Array.from({ length: SKIRT_C }, (_, c) => {
    const a = c / SKIRT_C * Math.PI * 2;
    let best = null, off = 9;
    for (const [x, z] of line) { const d = Math.abs(Math.atan2(Math.sin(Math.atan2(z, x) - a), Math.cos(Math.atan2(z, x) - a))); if (d < off) { off = d; best = Math.hypot(x, z); } }
    return best;
  });

  // The Seraph's gown keeps its fitted bodice and belt; below the belt it is cloth.
  // What the skirt always covers (legs and hip armor) is not drawn, so it can't poke through.
  const SERAPH_WAIST = 1.0622;
  function openGown(gltf) {
    gltf.scene.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const p = o.geometry.attributes.position;
      if (/gown/i.test(o.name) || /gown/i.test(o.material.name)) {
        if (!gltf.waist) gltf.waist = [];
        for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - SERAPH_WAIST) < 0.001) gltf.waist.push([p.getX(i), p.getZ(i)]);
        dropTriangles(o.geometry, (a, b, c) => Math.min(p.getY(a), p.getY(b), p.getY(c)) < SERAPH_WAIST - 0.001);
      } else if (!/sword/i.test(o.name)) {
        // her carved hair (these corners of the model) is a cap under the real hair, and
        // her bangs: warmed to the same gold
        const tint = new Float32Array(p.count * 3).fill(1);
        for (let i = 0; i < p.count; i++) if (i >= 9200 || i < 21) {
          tint.set([0.5, 0.42, 0.3], i * 3);
          if (p.getY(i) > 1.71) p.setY(i, 1.71 + (p.getY(i) - 1.71) * 0.75);
        }
        o.geometry.setAttribute("color", new THREE.BufferAttribute(tint, 3));
        o.material.vertexColors = true;
        dropTriangles(o.geometry, (a, b, c) => Math.min(p.getY(a), p.getY(b), p.getY(c)) < SERAPH_WAIST);
      } else {
        // (the sword is painted from the same material, and keeps its own colors)
        o.geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
      }
    });
  }

  // Nyx is one sculpture: her carved skirt is taken away (not the staff beside it),
  // and a silk one hung from a sash round her waist.
  // Her carved hair goes too, below the shoulders; what's left above is her scalp,
  // tucked in and darkened, for real hair (hair3d.js) to grow over.
  const nearStaff = (x, y, z) => Math.hypot(x + 0.062 + 0.115 * y, z + 0.34 - 0.48 * y) < 0.062;
  const carvedHair = (x, y, z) => y > 0.42 && !nearStaff(x, y, z) && !(x < -0.125 && y > 0.62 && z > -0.045)
    && (x > 0.125 ? y < 0.83 && z < -0.008 : y < 0.735 && z < (Math.abs(x - 0.045) < 0.08 ? (y < 0.665 ? -0.058 : -0.076) : -0.03));
  function openNyx(gltf) {
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position, v = new THREE.Vector3(), at = new Float32Array(p.count * 3);
      const tint = new Float32Array(p.count * 3).fill(1), back = new THREE.Matrix4().copy(o.matrixWorld).invert();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(at, i * 3);
        // (the flat pale lock carved beside her face as well)
        if (v.y > 0.74 && v.y < 0.888 && v.x > -0.125 && v.x < -0.036 + (v.y - 0.8) * 0.75 && v.z > -0.06) tint.fill(0.05, i * 3, i * 3 + 3);
        // (and any pale fleck of it left against her back)
        if (v.y > 0.45 && v.y < 0.74 && v.z < -0.02 && v.x > -0.1 && !nearStaff(v.x, v.y, v.z)) tint.fill(0.1, i * 3, i * 3 + 3);
        if (v.y < 0.7 || v.y > 0.87 || v.z > -0.045 || v.x < -0.125) continue;
        tint.fill(0.05, i * 3, i * 3 + 3);
        const t = Math.max(0, Math.min(1, (0.85 - v.y) / 0.12));
        v.z = Math.max(v.z, -0.14 + 0.055 * t);
        v.x = Math.max(-0.08, Math.min(0.13, v.x));
        v.applyMatrix4(back);
        p.setXYZ(i, v.x, v.y, v.z);
      }
      o.geometry.setAttribute("color", new THREE.BufferAttribute(tint, 3));
      o.material.vertexColors = true;
      dropTriangles(o.geometry, (a, b, c) => {
        const m = k => (at[a * 3 + k] + at[b * 3 + k] + at[c * 3 + k]) / 3, x = m(0), y = m(1), z = -m(2);
        if (carvedHair(x, y, -z)) return true;
        if (y > 0.5) return false;
        const staff = Math.hypot(x + 0.062 + 0.115 * y, z - 0.34 + 0.48 * y);
        return staff > 0.04 && (y > 0.13 ? Math.hypot(x - 0.07, (z - 0.03) * 0.9) < 0.2 : staff > 0.055);
      });
    });
  }
  // her figure at the waist and hips, measured from the sculpture every 15 degrees
  const NYX_FIT = [
    [0.565, [88, 97, 99, 93, 82, 73, 72, 77, 80, 83, 90, 100, 102, 103, 100, 98, 95, 88, 82, 82, 86, 90, 88, 86]],
    [0.52, [108, 110, 109, 102, 90, 78, 76, 79, 82, 88, 100, 116, 118, 118, 116, 116, 116, 105, 95, 94, 98, 101, 102, 104]],
    [0.475, [116, 116, 112, 108, 98, 86, 84, 90, 102, 112, 119, 123, 125, 128, 127, 126, 123, 112, 102, 102, 112, 116, 119, 116]],
  ];

  const UPRIGHT = new THREE.Quaternion();

  // Ivory: the animated queen becomes a seraph (wings and halo ride her bones)
  function makeSeraph(g, char, hipLen, h, base) {
    const lift = 0.2;
    const spine = char.getObjectByName("mixamorigSpine2");
    const head = char.getObjectByName("mixamorigHead");
    let wings = null;
    if (wingsProto && spine) {
      wings = makeWings(0xffffff, 0xfff1c8);
      wings.scale.setScalar(hipLen * 1.75);
      wings.position.set(0, hipLen * 0.08, -hipLen * 0.14);
      spine.add(wings);
    }
    if (head) {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(hipLen * 0.24, hipLen * 0.016, 8, 40), new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xffd36a).multiplyScalar(4),
      }));
      halo.rotation.x = Math.PI / 2;                 // lies flat, hovering over her head
      halo.position.set(0, hipLen * 0.3, 0);
      head.add(halo);
    }
    // The fitted top of her gown is part of the model (built in Blender and skinned
    // to her body); the skirt is cloth hung from her belt. She floats, so her legs hang straight beneath it instead of
    // following the fighting stance in the animations.
    const legRest = char.userData.legRest || [];
    const spell = g.userData.spell = { rise: 0, spread: 0, lean: 0, blaze: 0, gale: new THREE.Vector3() };       // driven by the battle code
    let skirt = null;
    let gown = null, gold = null;
    char.traverse(o => { if (o.isSkinnedMesh) { if (o.material.name === "GownCloth") gown = o; if (o.material.name === "GownGold") gold = o; } });
    if (gown && gold && MX.maria.waist) {
      const at = gown.skeleton.bones.findIndex(b => b.name === "mixamorigHips"), hip = gown.skeleton.bones[at];
      const sewn = new THREE.Matrix4().multiplyMatrices(gown.skeleton.boneInverses[at], gown.bindMatrix);
      // her belt line, read off the gown in even steps
      const belt = beltOf(MX.maria.waist);
      const rows = [], hem = -0.04, top = SERAPH_WAIST + 0.012, n = 13;
      for (let r = 0; r < n; r++) {
        const v = r / (n - 1), y = top + (hem - top) * v, k = Math.min(1, v * 2.2);
        rows.push({ x: 0, z: 0.012 * v, y, r: belt.map(b => (b + (0.178 - b) * k) * (v ? 1.01 : 0.965) + 0.215 * Math.pow(v, 0.92)) });
      }
      const cloth = gown.material.clone();
      cloth.roughness = 0.55;
      // gold thread, not polished plate, which mirrored the dark ground
      gold.material.metalness = 0.45; gold.material.roughness = 0.5;
      gold.material.color.setHex(0xe0ae3e);
      skirt = makeSkirt(g, {
        rows, fitted: 1, hang: char, sway: h * 0.5, pleats: 13, depth: 0.115, cloth, trim: gold.material.clone(),
        pin: m => { hip.updateWorldMatrix(true, false); m.multiplyMatrices(hip.matrixWorld, sewn); },
        wind: () => (spell.gale.x || spell.gale.y || spell.gale.z ? spell.gale : null),
      });
    }
    // Her sword stance twists her at the waist; in the air her wings square up to
    // her path, so both sides beat evenly.
    const twist = new THREE.Quaternion(), square = new THREE.Quaternion();
    // long hair grows from her head and hangs down her back
    let hair = null;
    if (gown && head && spine) {
      const ride = bone => {
        const k = gown.skeleton.bones.indexOf(bone), sewn = new THREE.Matrix4().multiplyMatrices(gown.skeleton.boneInverses[k], gown.bindMatrix);
        return m => { bone.updateWorldMatrix(true, false); m.multiplyMatrices(bone.matrixWorld, sewn); };
      };
      hair = Hair3D.seraph.follow(g, { head: ride(head), back: ride(spine), moving: () => g.userData.fly, folded: () => g.userData.stand ?? 1 });
    }
    g.userData.postAnimate = () => {
      for (const [bn, q] of legRest) bn.quaternion.copy(q);
      if (skirt) skirt();
      if (hair) hair();
      if (!wings) return;
      const air = Math.max(1 - (g.userData.stand ?? 1), Math.min(1, spell.spread));
      if (air < 0.001) { wings.quaternion.identity(); return; }
      twist.identity();
      for (let b = spine; b && b !== char; b = b.parent) twist.premultiply(b.quaternion);
      wings.quaternion.copy(twist).invert().multiply(square.copy(twist).slerp(UPRIGHT, air));
    };
    // her sword burns: flames climb the blade from the guard to the tip
    const flames = [];
    const sw = char.userData.sword;
    if (sw) {
      if (sw.mesh.material.emissive) { sw.mesh.material.emissive.setHex(0xff6a14); sw.mesh.material.emissiveIntensity = 0.35; }
      const L = sw.tip.length();
      const fire = (hex, k) => new THREE.MeshBasicMaterial({
        color: new THREE.Color(hex).multiplyScalar(k), transparent: true, opacity: 0.8,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const geo = new THREE.IcosahedronGeometry(1, 1);
      const blade = new THREE.Group();
      blade.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sw.tip.clone().normalize());
      sw.hand.add(blade);
      for (let i = 0; i < 18; i++) {
        const m = new THREE.Mesh(geo, fire(i % 3 === 0 ? 0xffd27a : i % 3 === 1 ? 0xff7a1e : 0xff3a0a, i % 3 === 0 ? 2.2 : 1.5));
        blade.add(m);
        flames.push({ m, off: i / 18, a: i * 2.399, sp: 0.8 + (i % 4) * 0.15 });
      }
      blade.userData.L = L;
      flames.blade = blade;
      g.userData.tip = v => { blade.updateWorldMatrix(true, false); return v.set(0, L, 0).applyMatrix4(blade.matrixWorld); };
    }
    const aura = makeAura(g, 0xffd98a, h, base);
    g.userData.glide = true;
    const prev = g.userData.animate;
    const flight = wingFlight(g, wings, char, { idle: 0.13, idleSpeed: 1.7, sweep: 0.72, lean: 0.42, height: h, beat: 0.4 });
    g.userData.animate = t => {
      if (prev) prev(t);
      const s = t * 0.001;
      char.position.y = lift + Math.sin(s * 1.6) * 0.03 + flight(s);
      aura(s, g.userData.stand);
      if (flames.blade) {
        const L = flames.blade.userData.L, big = 1 + 1.1 * spell.blaze;
        sw.mesh.material.emissiveIntensity = 0.35 + 1.4 * spell.blaze;
        for (const f of flames) {
          const u = (s * f.sp + f.off) % 1;
          const r = L * 0.022 * (1 - u * 0.5);
          f.m.position.set(Math.cos(f.a + s * 4) * r, L * (0.22 + u * 0.82), Math.sin(f.a + s * 4) * r);
          const k = L * (0.022 + 0.02 * Math.sin(Math.PI * u)) * big;
          f.m.scale.set(k, k * 3, k);
          f.m.material.opacity = 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.1));
        }
      }
    };
  }

  // Obsidian: Nyx, a goddess of night. A single sculpted pose that drifts.
  function buildNyx(type, color) {
    if (type !== "q" || color !== "b" || !nyxSrc) return null;
    const h = 1.5, lift = 0.2;
    const fig = nyxSrc.scene.clone(true);
    fig.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.material = o.material.clone();
    });
    const body = new THREE.Group();
    fig.scale.setScalar(h);
    fig.rotation.y = Math.PI;
    body.add(fig);
    let wings = null;
    if (wingsProto) {
      wings = makeWings(0x2a2233, 0x35186a);
      wings.scale.setScalar(h * 0.95);
      wings.position.set(0, h * 0.72, 0.1);
      wings.rotation.y = Math.PI;
      body.add(wings);
    }
    const g = new THREE.Group();
    g.add(body);
    const base = addBase(g, color);
    const aura = makeAura(g, 0x9a4dff, h, base);
    let flight = null;
    const wingStyle = { idle: 0.16, idleSpeed: 1.4, sweep: 0.84, lean: 0.36, height: h, beat: 0.54 };
    g.userData = {
      type, color, height: h, parts: null, restArmR: 0,
      animate: t => {
        const s = t * 0.001;
        body.position.y = lift + Math.sin(s * 1.4) * 0.035 + flight(s);
        body.rotation.y = Math.sin(s * 0.7) * 0.06;
        aura(s, g.userData.stand);
      },
    };
    flight = wingFlight(g, wings, body, wingStyle);
    const spell = g.userData.spell = { rise: 0, spread: 0, lean: 0, gale: new THREE.Vector3() };       // driven by the battle code
    const wind = () => (spell.gale.x || spell.gale.y || spell.gale.z ? spell.gale : null);
    g.rotation.y = Math.PI;
    // a black silk skirt, fitted over the hips and opening toward the floor
    const rows = NYX_FIT.map(([y, r]) => ({ x: 0.065, z: -0.02, y, r: r.map(k => k / 1000 + 0.004) }));
    const hip = rows[rows.length - 1], n = 11;
    for (let i = 1; i <= n; i++) {
      const v = i / n;
      rows.push({ x: 0.065 + 0.03 * v, z: -0.02 - 0.02 * v, y: hip.y + (0.005 - hip.y) * v, r: hip.r.map(k => k + (0.118 - k) * Math.min(1, v * 1.6) + 0.02 * v + 0.125 * v * v) });
    }
    const skirt = makeSkirt(g, {
      rows, fitted: NYX_FIT.length, hang: fig, sway: h * 0.5, pleats: 10, depth: 0.14, sash: 1,
      cloth: new THREE.MeshStandardMaterial({ color: 0x2b2638, roughness: 0.4, metalness: 0.3 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x6a5a9c, roughness: 0.35, metalness: 0.7 }),
      pin: m => { fig.updateWorldMatrix(true, false); m.copy(fig.matrixWorld); },
      wind,
    });
    const hair = Hair3D.nyx.grow(fig, { moving: () => g.userData.fly || wind(), wind });
    g.userData.postAnimate = () => { skirt(); hair(); };
    return g;
  }

  // ================= the pyromancer: Obsidian's bishop =================
  // A masked dark mage wreathed in fire. The model ships as a single pose,
  // so everything he does is layered on in code: he hovers in a vortex of
  // flame, his cloak stirs, fire burns in his hands, and he raises an arm
  // to cast. He teleports instead of walking.
  let mageSrc = null;

  function buildFireMage(type, color) {
    if (type !== "b" || color !== "b" || !mageSrc) return null;
    const char = THREE.SkeletonUtils.clone(mageSrc.scene);
    char.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      o.material = o.material.clone();
    });
    const pose = mageSrc.animations.find(a => /ActionPose/.test(a.name)) || mageSrc.animations[0];
    const idle = pose.clone();
    idle.name = "Idle";
    const h = 1.3;
    const g = rigUp(char, [idle], type, color, h, null, h);
    makeEfreet(g, char, h, { keepLegs: true, lift: 0.16, top: 0.5, glow: 0.02 });

    const bone = re => { let hit = null; char.traverse(o => { if (!hit && o.isBone && re.test(o.name)) hit = o; }); return hit; };
    // fire held in both hands
    const handFire = [];
    for (const re of [/L_Hand_\d+$/, /R_Hand_\d+$/]) {
      const hand = bone(re);
      if (!hand) continue;
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 1), new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xff7a1e).multiplyScalar(2.4), transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      hand.add(orb);
      handFire.push(orb);
    }
    const cloak = [];
    char.traverse(o => { if (o.isBone && /^Cloak\d/.test(o.name)) cloak.push({ b: o, q: o.quaternion.clone() }); });
    const armR = bone(/R_Upperarm_\d+$/), armL = bone(/L_Upperarm_\d+$/);
    const rest = [armR, armL].map(b => b && b.quaternion.clone());
    const side = new THREE.Vector3(), rot = new THREE.Quaternion(), pq = new THREE.Quaternion(), tmp = new THREE.Quaternion();
    const X = new THREE.Vector3(1, 0, 0);
    g.userData.castAmt = 0;       // 0..1, driven by the battle code
    g.userData.postAnimate = () => {
      const s = performance.now() * 0.001;
      cloak.forEach((c, i) => {
        tmp.setFromAxisAngle(X, Math.sin(s * 2.4 - i * 0.6) * 0.07);
        c.b.quaternion.copy(c.q).multiply(tmp);
      });
      handFire.forEach((o, i) => {
        // the rig's bones are in centimetres; size the flame in board units
        if (!o.userData.k) { o.parent.getWorldScale(side); o.userData.k = 1 / side.x; o.position.set(0, 0.09 * o.userData.k, 0); }
        o.scale.setScalar(o.userData.k * (0.85 + Math.sin(s * 9 + i * 2) * 0.2 + g.userData.castAmt * 0.9));
      });
      // raise both arms toward the target while casting
      side.set(1, 0, 0).applyQuaternion(g.quaternion);
      [armR, armL].forEach((b, i) => {
        if (!b) return;
        b.quaternion.copy(rest[i]);
        if (g.userData.castAmt < 0.001) return;
        b.parent.getWorldQuaternion(pq);
        rot.setFromAxisAngle(side, g.userData.castAmt * 1.25);
        b.quaternion.premultiply(pq).premultiply(rot).premultiply(pq.invert());
      });
    };
    addBase(g, color);
    return g;
  }

  // ================= the sun phoenix: Ivory's knight =================
  // A firebird in white and gold. It never lands: it hovers over its square
  // on slow wingbeats, trailing flame, dives burning onto its prey, and
  // burns down to ash when it is taken.
  let phxSrc = null;
  const phxMaps = {};

  // recolour a texture: plumage to ivory and gold, or (glow maps) to sunfire
  function sunTexture(tex, glowMap) {
    const key = tex.uuid + (glowMap ? "g" : "c");
    if (phxMaps[key]) return phxMaps[key];
    const img = tex.image, c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i], g = px[i + 1], b = px[i + 2];
      const l = 0.3 * r + 0.59 * g + 0.11 * b, sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (glowMap) {
        const k = Math.min(255, l * 1.5);
        px[i] = k; px[i + 1] = k * 0.8; px[i + 2] = k * 0.4;
      } else {
        // dull feathers turn ivory; the vivid ones turn gold
        const w = Math.min(1, sat / 110);
        const iv = Math.min(255, l * 1.5 + 85);
        px[i] = iv * (1 - w) + Math.min(255, l * 1.9 + 60) * w;
        px[i + 1] = iv * 0.96 * (1 - w) + Math.min(255, l * 1.45 + 30) * w;
        px[i + 2] = iv * 0.86 * (1 - w) + l * 0.55 * w;
      }
    }
    ctx.putImageData(d, 0, 0);
    const out = tex.clone();
    out.source = new THREE.Source(c);
    out.needsUpdate = true;
    return (phxMaps[key] = out);
  }

  function buildPhoenix(type, color) {
    if (type !== "n" || color !== "w" || !phxSrc) return null;
    const clip0 = phxSrc.animations[0];
    const root = THREE.SkeletonUtils.clone(phxSrc.scene);
    root.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.frustumCulled = false;
      const m = o.material = o.material.clone();
      m.transparent = false; m.alphaTest = 0.3; m.depthWrite = true; m.side = THREE.DoubleSide;
      if (m.map && m.map.image) m.map = sunTexture(m.map, false);
      if (m.emissiveMap && m.emissiveMap.image) { m.emissiveMap = sunTexture(m.emissiveMap, true); m.emissive.setHex(0xffffff); m.emissiveIntensity = 1.5; }
    });
    // the file is one unit tall, tail-tip on the ground, beak along +x
    root.rotation.y = -Math.PI / 2;
    const char = new THREE.Group();
    char.add(root);
    const scale = 1.2;
    const clips = [];
    if (clip0) for (const n of ["Idle", "Fly", "Jump_Full_Long"]) { const c = clip0.clone(); c.name = n; clips.push(c); }
    const lift = 0.47;                 // her longest tail feathers just clear the base
    const g = rigUp(char, clips, type, color, scale, null, lift + 0.3);
    g.userData.flyer = true;
    g.userData.fireDive = true;
    // for her attack: the bones along each wing from shoulder to tip, a way to
    // hold the wings at a moment of the beat (0.83 s: up at 0, folded at 0.42,
    // spread at 0.75; null lets them beat again), and a way to make her blaze
    g.userData.wings = ["Left", "Right"].map(side => [0, 1, 2, 6, 7, 8].map(n => {
      let bone = null;
      root.traverse(o => { if (o.isBone && o.name.startsWith("B_" + side + "_Wing_" + n + "_")) bone = o; });
      return bone;
    }).filter(Boolean));
    g.userData.wingPose = t => {
      g.userData.mixer.timeScale = t === null ? 1 : 0;
      if (t !== null) for (const a of Object.values(g.userData.actions)) a.time = t;
    };
    const skins = [];
    root.traverse(o => { if (o.isMesh && o.material.emissive) skins.push([o.material, o.material.emissiveIntensity]); });
    g.userData.blaze = k => { for (const [m, i] of skins) m.emissiveIntensity = i * (1 + k * 0.2); };
    g.userData.ashDeath = true;
    g.userData.lift = lift;
    // tongues of sunfire streaming off the bird
    const flames = [];
    const geo = new THREE.IcosahedronGeometry(0.05, 1);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: new THREE.Color(i % 3 ? 0xffb347 : 0xfff0b0).multiplyScalar(i % 3 ? 1.3 : 1.9), transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      g.add(m);
      flames.push({ m, off: i / 14, a: i * 2.399, sp: 0.7 + (i % 4) * 0.14 });
    }
    const base = addBase(g, color);
    g.userData.animate = t => {
      const s = t * 0.001;
      char.position.y = lift + Math.sin(s * 1.5) * 0.05;
      const down = Math.abs(g.position.y) < 0.03;
      for (const b of base) b.visible = down;
      for (const f of flames) {
        const u = (s * f.sp + f.off) % 1;
        const r = 0.16 * (1 - u * 0.6);
        f.m.position.set(Math.cos(f.a + s) * r, char.position.y + 0.5 - u * 0.7, Math.sin(f.a + s) * r + 0.1 + u * 0.45);
        const k = 0.5 + Math.sin(Math.PI * u) * 0.9;
        f.m.scale.set(k, k * 2, k);
        f.m.material.opacity = 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.1));
      }
    };
    return g;
  }

  // ================= colossi: the rooks =================
  // Obsidian fields a molten rock golem, Ivory an ancient tree giant.
  // Both files are pre-normalised (1 unit tall, feet at the origin).
  const HEAVY = {
    w: { h: 1.7, pale: true, soles: [0.01, 0, 0.08] },
    b: { h: 1.4, soles: [0, 0, 0.04] },
  };
  const heavySrc = {};
  const heavyMaps = {};

  function buildHeavy(type, color) {
    const cfg = HEAVY[color], src = heavySrc[color];
    if (type !== "r" || !src) return null;
    const char = THREE.SkeletonUtils.clone(src.scene);
    char.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      o.material = o.material.clone();
      if (cfg.pale && o.material.map && o.material.map.image) {
        const key = o.material.map.uuid;
        if (!heavyMaps[key]) heavyMaps[key] = paleTexture(o.material.map, 3.2, 96);   // silver birch
        o.material.map = heavyMaps[key];
      }
    });
    const idle = src.animations[0].clone();
    idle.name = "Idle";
    const g = rigUp(char, [idle], type, color, cfg.h, null, cfg.h * 0.9);
    g.userData.heavy = true;
    char.position.set(-cfg.soles[0], STAND[color] - cfg.soles[1], -cfg.soles[2]);
    // These models ship with an idle only, so the walk is layered on top of
    // it: thighs, knees and upper arms are swung about the body's side axis.
    const bone = re => { let hit = null; char.traverse(o => { if (!hit && o.isBone && re.test(o.name)) hit = o; }); return hit; };
    const limbs = [
      { thigh: bone(/L_Thigh_\d+$|^L_leg/), calf: bone(/L_Calf_\d+$|^L_knee/), arm: bone(/R_Upperarm_\d+$|^R_arm/), off: 0 },
      { thigh: bone(/R_Thigh_\d+$|^R_leg/), calf: bone(/R_Calf_\d+$|^R_knee/), arm: bone(/L_Upperarm_\d+$|^L_arm/), off: Math.PI },
    ];
    const walk = g.userData.walk = { phase: 0, amp: 0 };
    const side = new THREE.Vector3(), rot = new THREE.Quaternion(), pq = new THREE.Quaternion();
    const swing = (b, angle) => {
      if (!b) return;
      // rotate in world space about the side axis: local' = P^-1 * R * P * local
      b.parent.getWorldQuaternion(pq);
      rot.setFromAxisAngle(side, angle);
      b.quaternion.premultiply(pq).premultiply(rot).premultiply(pq.invert());
    };
    // for their slams: armLift (0 to 1) takes both arms out of the idle and points them at
    // armAngle (0 hangs straight down, 1.57 reaches forward, 3.14 overhead); armGrow swells
    // them, and bend leans the body from the waist (+ back, - forward)
    const pose = g.userData.pose = { armLift: 0, armAngle: 0.6, armGrow: 0, bend: 0 };
    const facing = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3();
    limbs[0].hand = bone(/R_Hand_\d+$|^R_wrist/);
    limbs[1].hand = bone(/L_Hand_\d+$|^L_wrist/);
    const waist = bone(/Waist_\d+$|^spine|^Spine|^waist/);
    if (color === "w") g.userData.slam = true;
    const armRest = limbs.map(l => l.arm && l.arm.scale.clone());
    // the idle leaves a bone alone while its value isn't changing, so a bend added on top
    // would pile up frame after frame: start each frame from the bone as the idle left it
    const held = [waist, ...limbs.map(l => l.arm)].filter(Boolean).map(b => ({ b, idle: b.quaternion.clone(), left: new THREE.Quaternion(9, 9, 9, 9) }));
    g.userData.postAnimate = () => {
      for (const h of held) { if (h.b.quaternion.equals(h.left)) h.b.quaternion.copy(h.idle); else h.idle.copy(h.b.quaternion); }
      moveLimbs();
      for (const h of held) h.left.copy(h.b.quaternion);
    };
    const moveLimbs = () => {
      limbs.forEach((l, i) => { if (l.arm) l.arm.scale.copy(armRest[i]).multiplyScalar(1 + pose.armGrow * 0.75); });
      if (walk.amp < 0.001 && pose.armLift < 0.001 && Math.abs(pose.bend) < 0.001) return;
      side.set(1, 0, 0).applyQuaternion(g.quaternion);
      if (Math.abs(pose.bend) > 0.001) swing(waist, pose.bend);
      if (pose.armLift > 0.001) {
        facing.set(0, 0, -1).applyQuaternion(g.quaternion);
        for (const l of limbs) {
          if (!l.arm || !l.hand) continue;
          l.hand.updateWorldMatrix(true, false);
          to.setFromMatrixPosition(l.hand.matrixWorld).sub(from.setFromMatrixPosition(l.arm.matrixWorld));
          swing(l.arm, (pose.armAngle - Math.atan2(to.dot(facing), -to.y)) * pose.armLift);
        }
      }
      if (walk.amp < 0.001) return;
      for (const l of limbs) {
        const ph = walk.phase + l.off;
        swing(l.thigh, Math.sin(ph) * 0.6 * walk.amp);
        swing(l.calf, -Math.max(0, Math.cos(ph)) * 0.75 * walk.amp);
        swing(l.arm, Math.sin(ph) * 0.4 * walk.amp);
      }
    };
    addBase(g, color);
    return g;
  }

  function build(type, color) {
    return Starlight3D.weave(trim(assemble(type, color)));
  }

  // Same figure, less work to draw.
  function trim(g) {
    // a stand lies flat on the board, so its shadow is never seen
    for (const o of g.children) if (o.isMesh && o.geometry.type === "CylinderGeometry" && o.position.y < 0.05) o.castShadow = false;
    // each mesh of a model arrives with its own copy of the skeleton: share one
    const seen = [];
    g.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const a = o.skeleton;
      const twin = seen.find(b => b.bones.length === a.bones.length && b.bones.every((x, i) => x === a.bones[i]) &&
        b.boneInverses.every((m, i) => m.elements.every((e, k) => Math.abs(e - a.boneInverses[i].elements[k]) < 1e-5)));
      if (twin) o.skeleton = twin; else seen.push(a);
    });
    // skip figures the camera can't see. A posed figure strays from its model's
    // own bounds, so test a roomy sphere around where it stands instead.
    const h = g.userData.height || 1.2, reach = g.userData.flyer || g.userData.type === "q" ? 2.4 : 1.8;
    const at = new THREE.Vector3(), inv = new THREE.Matrix4(), root = new THREE.Matrix4();
    g.updateMatrixWorld(true);
    root.copy(g.matrixWorld).invert();
    g.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const rel = inv.multiplyMatrices(root, o.matrixWorld);
      const r = Math.max(reach, h * 1.3) / Math.max(1e-6, rel.getMaxScaleOnAxis());
      const old = o.geometry.userData.roomy;
      at.set(0, (g.userData.lift || 0) + h * 0.5, 0).applyMatrix4(rel.invert());
      if (!old || r > old) { o.geometry.boundingSphere = new THREE.Sphere(at.clone(), r); o.geometry.userData.roomy = r; }
      o.frustumCulled = true;
    });
    return g;
  }

  function assemble(type, color) {
    const mount = buildPhoenix(type, color) || buildMount(type, color) || buildHeavy(type, color) || buildFireMage(type, color) || buildNyx(type, color);
    if (mount) return mount;
    return buildMixamo(type, color) || buildProcedural(type, color);
  }

  return { build, palette, load, ready };
})();
