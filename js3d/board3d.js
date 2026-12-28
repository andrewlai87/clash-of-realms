"use strict";

/*
 * board3d.js — the 3D scene: renderer, camera + orbit controls, board,
 * lighting, piece placement/movement, selection markers, particles,
 * camera cinematics and screen shake. Chess logic stays in engine.js;
 * this file only draws and animates.
 */
const Board3D = (() => {

  let renderer, scene, camera, container;
  let lookTarget = new THREE.Vector3(0, 0.2, 0);
  const LOOK = 0.63;               // how far the camera leans from straight overhead: 54 degrees above the board, so the rows stand clear of each other
  const orbit = { theta: 0, phi: LOOK, radius: 11.6 };
  let home = { phi: LOOK, radius: 11.6 };                  // the view that fits the whole board: see fit()
  let free = { top: 0, right: 0, bottom: 0, left: 0 };     // screen edges taken up by buttons and words
  let cinematic = false;
  let covered = false;       // the flat view is on top
  let sun = null;            // the light that casts shadows
  let shakeAmp = 0;

  const tiles = [];
  const pieces = new Array(64).fill(null);
  let piecesGroup, markerGroup, statusGroup;
  const effects = [];       // frame-updated particles: {update(dt,t) -> alive}
  const flames = [];
  const animExtra = new Set();   // detached groups (e.g. battle victims) still animating
  let onSquareClick = null, isUseful = null, orders = null;

  function tickPiece(p, now, mixerDt) {
    if (p.userData.animate) p.userData.animate(now);
    if (p.userData.mixer) p.userData.mixer.update(mixerDt);
    if (p.userData.postAnimate) p.userData.postAnimate();
  }

  function trackAnim(g) { animExtra.add(g); }
  function untrackAnim(g) { animExtra.delete(g); }

  const worldX = sq => (sq & 7) - 3.5;
  const worldZ = sq => (sq >> 3) - 3.5;

  // yaw so a piece (modeled facing -z) faces direction d
  const yawFor = d => Math.atan2(-d.x, -d.z);
  const factionYaw = color => (color === "w" ? 0 : Math.PI);

  // ---------- init ----------

  // `useful`: would a tap on this square do anything right now?
  // `commands`: { canGo(sq), lift(sq), drop(from, to) }, for giving orders by dragging (see app3d.js)
  function init(containerEl, clickHandler, useful, commands) {
    isUseful = useful;
    orders = commands;
    container = containerEl;
    onSquareClick = clickHandler;

    if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x14101d);
    scene.fog = new THREE.Fog(0x14101d, 16, 34);

    camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);

    piecesGroup = new THREE.Group();
    markerGroup = new THREE.Group();
    statusGroup = new THREE.Group();
    buildAim();
    scene.add(piecesGroup, markerGroup, statusGroup, aimGroup);

    camera.layers.enable(1);     // see Gfx3D: things on layer 1 are drawn but cast no ambient shadow
    Gfx3D.init(renderer, scene, camera, { hideInDepth: [markerGroup, statusGroup, aimGroup] });
    buildLights();
    Tune3D.init(applyQuality);
    applyQuality();
    buildBoard();
    buildSurroundings();

    bindInput();
    resize();

    let last = performance.now();
    let lastFrameAt = 0, frameNo = 0;
    let dof = 0;                // battle close-ups ease into depth of field
    const safeFrame = () => {
      try {
        lastFrameAt = performance.now();
        frame();
      } catch (err) {
        if (!window.__loopErr) {
          window.__loopErr = String(err && err.stack || err);
          console.error("render loop error:", err);
        }
      }
    };
    renderer.setAnimationLoop(safeFrame);
    // rAF stops in hidden tabs, which would freeze battles/AI mid-animation.
    // Keep the game ticking (at low rate) whenever rAF stalls.
    setInterval(() => {
      if (performance.now() - lastFrameAt > 250) safeFrame();
    }, 120);

    function frame() {
      const now = performance.now();
      const rawDt = (now - last) / 1000;
      const dt = Math.min(0.05, rawDt);          // physics/effects step
      const mixerDt = Math.min(rawDt, 1.0);       // animations may fast-forward after a stall
      last = now;
      Tween.update(now);
      for (const p of pieces) if (p) tickPiece(p, now, mixerDt);
      for (const p of animExtra) tickPiece(p, now, mixerDt);
      for (const f of flames) f(now);
      for (let i = effects.length - 1; i >= 0; i--) if (!effects[i](dt, now)) effects.splice(i, 1);
      if (!cinematic) {
        camera.position.set(
          lookTarget.x + orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta),
          lookTarget.y + orbit.radius * Math.cos(orbit.phi),
          lookTarget.z + orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta)
        );
        turnLetters(orbit.theta);
      }
      camera.lookAt(lookTarget);
      if (shakeAmp > 0.002) {
        scene.position.set((Math.random() - 0.5) * shakeAmp, (Math.random() - 0.5) * shakeAmp * 0.5, (Math.random() - 0.5) * shakeAmp);
        shakeAmp *= 0.86;
      } else {
        scene.position.set(0, 0, 0);
        shakeAmp = 0;
      }
      dof += ((cinematic ? 1 : 0) - dof) * Math.min(1, dt * 5);
      if (covered) return;                         // the flat view hides all this: don't draw it
      Tune3D.frame(rawDt * 1000, now);
      shineGlows();
      const every = Gfx3D.rich ? Tune3D.step.shadowEvery : Math.max(2, Tune3D.step.shadowEvery);
      if (every > 1 && frameNo++ % every === 0) renderer.shadowMap.needsUpdate = true;
      Gfx3D.render(dof, camera.position.distanceTo(lookTarget));
    }
  }

  // how sharply to draw, and how often to redraw shadows
  function applyQuality() {
    const { spare, shadowEvery } = Tune3D.step;
    Gfx3D.setSpare(spare);
    renderer.shadowMap.autoUpdate = Gfx3D.rich && shadowEvery === 1;
    renderer.shadowMap.needsUpdate = true;
    const size = Gfx3D.rich && !spare ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    if (container.clientWidth) resize();
  }

  function setRichGraphics(on) {
    const rich = Gfx3D.setRich(on);
    Tune3D.reset();                                       // applies the new quality too
    return rich;
  }

  // ---------- battle lights ----------
  // Three.js rebuilds every lit shader when the number of lights changes, which
  // froze the game for seconds in the middle of a spell. So two lights are
  // always in the scene, dark, and effects take turns with them: glow() hands
  // out a stand-in to add, move, dim and remove like a real light, and each
  // frame the brightest stand-ins are lit for real.
  const lamps = [];
  let glows = [];

  function glow(hex, intensity, distance) {
    const g = new THREE.Object3D();
    Object.assign(g, { color: new THREE.Color(hex), intensity, distance, lit: false, born: performance.now() });
    glows.push(g);
    return g;
  }

  function shineGlows() {
    if (glows.length) {
      const now = performance.now();
      glows = glows.filter(g => { if (g.parent) g.lit = true; return g.parent || (!g.lit && now - g.born < 10000); });
      glows.sort((a, b) => (b.parent ? b.intensity : -1) - (a.parent ? a.intensity : -1));
    }
    lamps.forEach((l, i) => {
      const g = glows[i];
      if (!g || !g.parent) { l.intensity = 0; return; }
      l.position.copy(g.position);
      l.color.copy(g.color);
      l.intensity = g.intensity;
      l.distance = g.distance;
    });
  }

  // Dots per point. Filling the screen takes far more of them than a small
  // board did, so there is a limit on the total, lower on a tablet.
  const touch = window.matchMedia && matchMedia("(pointer: coarse)").matches;
  function sharpness(w, h) {
    const cap = Gfx3D.rich ? 2 : 1.5;                    // "off" is a genuinely lighter picture
    const most = (Gfx3D.rich ? 2.6e6 : 1.8e6) * (touch ? 1 : 1.7);
    return Math.min(window.devicePixelRatio, cap, Math.sqrt(most / (w * h))) * Tune3D.step.scale;
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    const was = home;
    home = fit(w, h);
    orbit.radius = clampRadius(orbit.radius * home.radius / was.radius);      // keep whatever zoom the player chose
    if (Math.abs(orbit.phi - was.phi) < 0.01) orbit.phi = home.phi;
    camera.setViewOffset(w, h, -home.dx, -home.dy, w, h);
    const away = Math.max(0, home.radius - 11.6);        // a camera that stands further off mustn't lose the board in the mist
    scene.fog.near = 16 + away;
    scene.fog.far = 34 + away;
    renderer.setPixelRatio(sharpness(w, h));
    renderer.setSize(w, h);
    Gfx3D.resize(w, h);
  }

  // The closest view that shows every square and every figure inside the free
  // part of the screen, and how far to slide the picture to centre it there.
  const OUTLINE = [[-4.45, 0, 4.45], [4.45, 0, 4.45], [-4.45, 0, -4.45], [4.45, 0, -4.45], [0, 2.1, -3.5], [-4, 1.6, -3.5], [4, 1.6, -3.5], [-4.2, 1.6, 3.5], [4.2, 1.6, 3.5]];
  function fit(w, h) {
    const W = Math.max(80, w - free.left - free.right), H = Math.max(80, h - free.top - free.bottom);
    const phi = LOOK;
    const cam = new THREE.PerspectiveCamera(camera.fov, w / h, 0.1, 100), v = new THREE.Vector3();
    const bounds = r => {
      cam.position.set(0, 0.2 + r * Math.cos(phi), r * Math.sin(phi));
      cam.lookAt(0, 0.2, 0);
      cam.updateMatrixWorld();
      const xs = [], ys = [];
      for (const p of OUTLINE) { v.set(...p).project(cam); xs.push((v.x + 1) / 2 * w); ys.push((1 - v.y) / 2 * h); }
      return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    };
    let lo = 7, hi = 60;
    for (let i = 0; i < 24; i++) {
      const r = (lo + hi) / 2, [x0, x1, y0, y1] = bounds(r);
      if (x1 - x0 <= W && y1 - y0 <= H) hi = r; else lo = r;
    }
    const [x0, x1, y0, y1] = bounds(hi);
    return { phi, radius: hi, dx: free.left + W / 2 - (x0 + x1) / 2, dy: free.top + H / 2 - (y0 + y1) / 2 };
  }

  function setFree(edges) { free = edges; resize(); }

  // how much further back a fight must be filmed to fit the free part of the screen
  function shotScale() {
    const w = container.clientWidth, h = container.clientHeight;
    return Math.max(1, Math.min(1.8, 0.9 * h / Math.min(w - free.left - free.right, h - free.top - free.bottom)));
  }

  const clampRadius = r => Math.max(6, Math.min(Math.max(18, home.radius * 1.3), r));

  function buildLights() {
    scene.add(new THREE.HemisphereLight(0x9585b8, 0x241a2a, 0.28));
    const key = new THREE.DirectionalLight(0xffe8c4, 1.7);
    key.position.set(5, 10, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -6.5; key.shadow.camera.right = 6.5;
    key.shadow.camera.top = 6.5; key.shadow.camera.bottom = -6.5;
    key.shadow.camera.near = 2; key.shadow.camera.far = 26;
    key.shadow.bias = -0.0015;
    key.shadow.normalBias = 0.02;
    scene.add(key);
    sun = key;
    for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xffffff, 0, 7); lamps.push(l); scene.add(l); }
    const fill = new THREE.DirectionalLight(0x9aa0d8, 0.2);
    fill.position.set(-6, 5, -5);
    scene.add(fill);
  }

  // deterministic per-tile variation (so the board looks the same every load)
  const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

  function buildBoard() {
    // oak and mahogany squares, each cut from a different patch of the plank
    const matLight = Gfx3D.pbr("oak_veneer_01", { color: 0xf2dfc0, roughness: 0.55, normal: 0.6 });
    const matDark = Gfx3D.pbr("dark_wood", { color: 0xa98672, roughness: 0.62, normal: 0.6, env: 0.7 });
    const tileGeo = new THREE.BoxGeometry(0.98, 0.14, 0.98);
    // 64 separate squares to tap, but drawn as two
    const touch = new THREE.Group(), drawn = new THREE.Group(), edge = new THREE.Group();
    touch.visible = false;
    scene.add(edge);
    for (let i = 0; i < 64; i++) {
      const r = i >> 3, c = i & 7;
      const light = ((r + c) & 1) === 0;
      const geo = Gfx3D.remapUV(tileGeo.clone(), 0.22, 0.22, hash(i) * 0.78, hash(i + 64) * 0.78, !light);
      const t = new THREE.Mesh(geo, light ? matLight : matDark);
      t.position.set(worldX(i), -0.07, worldZ(i));
      t.receiveShadow = true;
      t.userData.sq = i;
      tiles.push(t);
      touch.add(t);
      drawn.add(t.clone());
    }
    scene.add(touch, Gfx3D.fuse(drawn));
    // wooden frame, grain running along each rail
    const wood = Gfx3D.pbr("dark_wood", { color: 0x6b4a3a, roughness: 0.72, normal: 0.8, env: 0.6 });
    const frameLong = Gfx3D.remapUV(new THREE.BoxGeometry(9.2, 0.22, 0.6), 2.4, 0.16);
    const frameSide = Gfx3D.remapUV(new THREE.BoxGeometry(0.6, 0.22, 8.0), 2.1, 0.16, 0.3, 0.5, true);
    for (const [g, x, z] of [[frameLong, 0, 4.3], [frameLong, 0, -4.3], [frameSide, 4.3, 0], [frameSide, -4.3, 0]]) {
      const m = new THREE.Mesh(g, wood);
      m.position.set(x, -0.05, z);
      m.receiveShadow = true;
      m.castShadow = true;
      edge.add(m);
    }
    const plinthGeo = Gfx3D.remapUV(new THREE.BoxGeometry(9.6, 0.3, 9.6), 2.5, 2.5);
    const plinth = new THREE.Mesh(plinthGeo, Gfx3D.pbr("dark_wood", { color: 0x3e2a20, roughness: 0.85, env: 0.5 }));
    plinth.position.y = -0.31;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    scene.add(plinth);
    // gold trim strips on frame top
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xc9a04e, roughness: 0.28, metalness: 1 });
    const trimGeoL = new THREE.BoxGeometry(8.2, 0.03, 0.05);
    const trimGeoS = new THREE.BoxGeometry(0.05, 0.03, 8.2);
    for (const [g, x, z] of [[trimGeoL, 0, 4.06], [trimGeoL, 0, -4.06], [trimGeoS, 4.06, 0], [trimGeoS, -4.06, 0]]) {
      const m = new THREE.Mesh(g, trimMat);
      m.position.set(x, 0.07, z);
      edge.add(m);
    }
    Gfx3D.fuse(edge);
    buildLetters();
  }

  // a to h and 1 to 8, inlaid in gold along all four rails. They turn on the spot
  // so they read upright from whichever side the board is being looked at.
  let turnLetters = null;
  function buildLetters() {
    const S = 128, canvas = document.createElement("canvas");
    canvas.width = S * 8; canvas.height = S * 2;
    const x = canvas.getContext("2d");
    x.font = `bold ${S * 0.8}px Palatino, "Palatino Linotype", "Book Antiqua", Georgia, serif`;
    x.textAlign = "center";
    x.lineJoin = "round";
    [..."abcdefgh12345678"].forEach((ch, i) => {
      const cx = (i % 8 + 0.5) * S, cy = ((i >> 3) + (i < 8 ? 0.68 : 0.76)) * S;
      x.lineWidth = S * 0.09;
      x.strokeStyle = "#1c0f08";                     // a dark cut edge around the gold
      x.strokeText(ch, cx, cy);
      x.fillStyle = "#f3cf7a";
      x.fillText(ch, cx, cy);
    });
    const map = new THREE.CanvasTexture(canvas);
    map.encoding = THREE.sRGBEncoding;
    map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const RAIL = 4.335, SIZE = 0.44, marks = [];
    for (let i = 0; i < 8; i++) for (const side of [-RAIL, RAIL]) {
      marks.push([i, i - 3.5, side]);                // files, along the two ends
      marks.push([8 + i, side, 3.5 - i]);            // ranks, along the two sides
    }
    const pos = new Float32Array(marks.length * 12), uv = [], idx = [];
    marks.forEach(([cell], k) => {
      const u = (cell % 8) / 8, v = cell < 8 ? 0.5 : 0;
      uv.push(u, v + 0.5, u + 1 / 8, v + 0.5, u, v, u + 1 / 8, v);
      idx.push(k * 4, k * 4 + 2, k * 4 + 1, k * 4 + 2, k * 4 + 3, k * 4 + 1);
    });
    const geo = new THREE.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 6.5);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: 0xd8d0c4, transparent: true, depthWrite: false }));
    m.layers.set(1);                               // flat paint: casts no soft shading
    let quarter = null;
    turnLetters = theta => {
      const q = theta / (Math.PI / 2);
      if (quarter !== null && Math.abs(q - quarter) < 0.6) return;     // a little past halfway, so they never dither
      quarter = Math.round(q);
      const c = Math.cos(quarter * Math.PI / 2), n = Math.sin(quarter * Math.PI / 2), h = SIZE / 2;
      marks.forEach(([, px, pz], k) => [[-h, -h], [h, -h], [-h, h], [h, h]].forEach(([a, b], j) => {
        pos.set([px + a * c + b * n, 0.064, pz - a * n + b * c], (k * 4 + j) * 3);
      }));
      geo.attributes.position.needsUpdate = true;
    };
    turnLetters(orbit.theta);
    scene.add(m);
  }

  function buildSurroundings() {
    // corner torch pillars
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3a3140, roughness: 0.8, flatShading: true });
    for (const [x, z] of [[4.9, 4.9], [-4.9, 4.9], [4.9, -4.9], [-4.9, -4.9]]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 1.15, 8), pillarMat);
      p.position.set(x, 0.12, z);
      p.castShadow = true;
      scene.add(p);
      const flame = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.1),
        new THREE.MeshStandardMaterial({ color: 0x331503, emissive: 0xff9440, emissiveIntensity: 2.4 })
      );
      flame.position.set(x, 0.82, z);
      scene.add(flame);
      const phase = (x + z * 3) * 10;
      flames.push(t => {
        const f = 1 + Math.sin(t * 0.011 + phase) * 0.18 + Math.sin(t * 0.023 + phase * 2) * 0.1;
        flame.scale.set(f, f * (1 + Math.sin(t * 0.017 + phase) * 0.25), f);
        flame.material.emissiveIntensity = 2.6 + f * 0.6;
      });
    }
    Scenery3D.build(scene, Gfx3D);
    flames.push(t => Scenery3D.update(t));
    const l1 = new THREE.PointLight(0xff9440, 0.45, 9);
    l1.position.set(4.9, 1.2, 4.9);
    const l2 = new THREE.PointLight(0xff9440, 0.45, 9);
    l2.position.set(-4.9, 1.2, -4.9);
    scene.add(l1, l2);
  }

  // ---------- input: orbit, tap, and drag to command ----------

  function bindInput() {
    const el = renderer.domElement;
    el.style.touchAction = "none";

    // pointerId -> {x, y}; supports mouse and multi-touch (iPad).
    const ptrs = new Map();
    let tapStart = null;        // where the (single) pointer went down, for tap-vs-drag
    let dragging = false;
    let orderly = false;        // the right mouse button only ever turns the camera
    let pinch = null;           // { dist, radius } captured when a 2nd finger lands

    el.addEventListener("pointerdown", e => {
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
      if (ptrs.size === 1) {
        tapStart = { x: e.clientX, y: e.clientY };
        dragging = false;
        orderly = e.button === 0;
      } else if (ptrs.size === 2) {
        tapStart = null;        // two fingers is never a tap, nor an order
        endAim(false);
        const [a, b] = [...ptrs.values()];
        pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), radius: orbit.radius };
      } else {
        tapStart = null;
      }
    });

    el.addEventListener("pointermove", e => {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (ptrs.size === 2 && pinch) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 0 && !cinematic) orbit.radius = clampRadius(pinch.radius * pinch.dist / d);
        return;
      }
      if (ptrs.size !== 1) return;
      if (tapStart && !dragging &&
          Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) > 7) {
        dragging = true;
        if (orderly && !cinematic) startAim(tapStart.x, tapStart.y);
      }
      if (aim) aimAt(e.clientX, e.clientY);
      else if (dragging && !cinematic) {
        orbit.theta -= dx * 0.0055;
        orbit.phi = Math.max(0.28, Math.min(1.28, orbit.phi - dy * 0.0045));
      }
    });

    const release = e => {
      const wasTap = ptrs.size === 1 && tapStart && !dragging && e.type === "pointerup";
      if (aim && ptrs.has(e.pointerId)) {
        if (e.type === "pointerup") aimAt(e.clientX, e.clientY);
        endAim(e.type === "pointerup");
      }
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (wasTap) {
        if (cinematic) { if (skipHandler) skipHandler(); }
        else pick(e);
      }
      if (ptrs.size === 0) { tapStart = null; dragging = false; }
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);

    el.addEventListener("wheel", e => {
      e.preventDefault();
      if (cinematic) return;
      orbit.radius = clampRadius(orbit.radius * (1 + e.deltaY * 0.0011));
    }, { passive: false });
  }

  let skipHandler = null;
  function onSkip(fn) { skipHandler = fn; }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function pick(e) {
    const sq = squareUnder(e.clientX, e.clientY);
    if (sq != null) onSquareClick(sq);
  }

  // the line of sight through a point on the screen
  function lookThrough(x, y) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((x - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((y - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray;
  }

  function squareUnder(x, y) {
    lookThrough(x, y);
    const hits = raycaster.intersectObjects([...tiles, ...piecesGroup.children], true);
    let sq = null;
    for (const h of hits) {
      let o = h.object, seen = o.visible;          // rays also hit hidden things, such as an effect waiting its turn
      while (o && o.userData.sq === undefined) { o = o.parent; seen = seen && !!o && o.visible; }
      if (o && seen) { sq = o.userData.sq; break; }
    }
    // fingers are blunt: a tap that would do nothing goes to a figure it just missed
    if (sq == null || !isUseful(sq)) sq = nearMiss(raycaster.ray) ?? sq;
    return sq;
  }

  // how far a line of sight passes from the figure on `sq`
  function missedBy(ray, sq) {
    const foot = new THREE.Vector3(worldX(sq), 0.1, worldZ(sq));
    return Math.sqrt(Math.max(0, ray.distanceSqToSegment(foot, foot.clone().setY(1))));       // a dead-on hit can come out a hair below zero
  }

  function nearMiss(ray) {
    let best = null, least = 0.28;
    for (let i = 0; i < 64; i++) {
      const g = pieces[i];
      if (!g || !isUseful(i)) continue;
      const d = missedBy(ray, i);
      if (d < least) { least = d; best = i; }
    }
    return best;
  }

  // ---------- drag to command ----------
  // Dragging from one of his own pieces gives it an order. The figure stays where
  // it is, so he can see the board, and a trail of light runs to his finger. When
  // he lets go it makes its own way there: walking, flying or fighting as always.

  let aimGroup, trail, trailMat, spot, spotRing;
  let aim = null;                 // { from, targets, x, y, slip, to, end, goal }

  const AIM = { none: 0xf0c85a, move: 0x4fe08a, take: 0xff5a42 };
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.08);

  function paint(w, h, shade) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const x = c.getContext("2d"), img = x.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      img.data.fill(255, i * 4, i * 4 + 3);
      img.data[i * 4 + 3] = 255 * shade((i % w + 0.5) / w, (Math.floor(i / w) + 0.5) / h);
    }
    x.putImageData(img, 0, 0);
    return new THREE.CanvasTexture(c);
  }

  function buildAim() {
    aimGroup = new THREE.Group();
    aimGroup.visible = false;
    // the trail: a bright thread in a soft haze, with pulses running along it
    const flow = paint(64, 32, (u, v) => {
      const off = Math.abs(v - 0.5) * 2, pulse = Math.pow(0.5 + 0.5 * Math.cos((u - 0.5) * 2 * Math.PI), 2);
      return Math.min(1, Math.exp(-off * off * 26) + Math.exp(-off * off * 4) * (0.22 + 0.6 * pulse) * (1 - off));
    });
    flow.wrapS = THREE.RepeatWrapping;
    trailMat = new THREE.MeshBasicMaterial({ map: flow, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const strip = new THREE.PlaneGeometry(1, 0.6);
    strip.translate(0.5, 0, 0);
    strip.rotateX(-Math.PI / 2);
    trail = new THREE.Mesh(strip, trailMat);
    const pool = paint(64, 64, (u, v) => { const r = Math.hypot(u - 0.5, v - 0.5) * 2; return r > 1 ? 0 : 0.75 * (1 - r * r) + 0.12; });
    spot = flatMesh(new THREE.PlaneGeometry(0.98, 0.98), AIM.move, 1, 0.088, 0, 0);
    spot.material.map = pool;
    spotRing = flatMesh(new THREE.RingGeometry(0.42, 0.485, 40), AIM.move, 1, 0.09, 0, 0);
    aimGroup.add(trail, spot, spotRing);
  }

  // The piece he takes hold of. The big ones stand in front of their pawns, so if
  // the one in front can't move and one just behind it can, that's the one he means.
  function heldAt(x, y) {
    const sq = squareUnder(x, y);
    if (sq == null || orders.canGo(sq) || !pieces[sq]) return sq;
    const color = pieces[sq].userData.color, ray = lookThrough(x, y);
    let best = sq, least = 0.28;
    for (let i = 0; i < 64; i++) {
      if (!pieces[i] || pieces[i].userData.color !== color || !orders.canGo(i)) continue;
      const d = missedBy(ray, i);
      if (d < least) { least = d; best = i; }
    }
    return best;
  }

  // x, y: where on the screen the drag began
  function startAim(x, y) {
    const from = heldAt(x, y), targets = from == null ? null : orders.lift(from);
    if (!targets) return;
    const at = lookThrough(x, y).intersectPlane(floor, new THREE.Vector3());
    aim = {
      from, targets, x, y, to: from,
      // he takes hold of the figure, not the square it's on: that slip fades out as he moves away
      slip: at ? { x: at.x - worldX(from), z: at.z - worldZ(from) } : { x: 0, z: 0 },
      end: new THREE.Vector3(worldX(from), 0, worldZ(from)), goal: null,
    };
    const mine = aim;
    effects.push((dt, now) => {
      if (aim !== mine) return false;
      showAim(dt, now);
      return true;
    });
  }

  // Which square does he mean? The nearest one this piece may go to, unless he's still close to home.
  function aimAt(x, y) {
    const ray = lookThrough(x, y), at = ray.intersectPlane(floor, new THREE.Vector3());
    const held = Math.max(0, 1 - Math.hypot(x - aim.x, y - aim.y) / 45);
    if (at) { at.x -= aim.slip.x * held; at.z -= aim.slip.z * held; }
    const ground = sq => (at ? Math.hypot(at.x - worldX(sq), at.z - worldZ(sq)) : Infinity);
    const home = ground(aim.from);
    let to = null, take = false, least = 0.75;
    for (const t of aim.targets) {
      let d = ground(t.to);
      if (pieces[t.to] && held < 0.5 && !t.square) {           // pointing at the enemy itself counts too
        d = Math.min(d, 0.25 + 1.6 * missedBy(ray, t.to));
      }
      if (d < least) { least = d; to = t.to; take = t.take; }
    }
    if (home < 0.5 || home < least) to = aim.from;
    Object.assign(aim, { to, take, goal: to != null && to !== aim.from ? new THREE.Vector3(worldX(to), 0, worldZ(to)) : to == null && at && home < 12 ? at : null });
  }

  function showAim(dt, now) {
    aimGroup.visible = !!aim.goal;
    if (!aim.goal) { aim.end.set(worldX(aim.from), 0, worldZ(aim.from)); return; }
    aim.end.lerp(aim.goal, 1 - Math.exp(-dt * 26));
    const locked = aim.to != null, color = locked ? (aim.take ? AIM.take : AIM.move) : AIM.none;
    const x = worldX(aim.from), z = worldZ(aim.from), dx = aim.end.x - x, dz = aim.end.z - z, far = Math.hypot(dx, dz);
    const near = 0.42, len = far - near - (locked ? 0.4 : 0);
    trail.visible = len > 0.05;
    if (trail.visible) {
      trail.position.set(x + dx / far * near, 0.095, z + dz / far * near);
      trail.rotation.y = Math.atan2(-dz, dx);
      trail.scale.x = len;
      trailMat.map.repeat.x = len / 0.7;
      trailMat.map.offset.x = -(now * 0.0016) % 1;
      trailMat.color.setHex(color);
      trailMat.opacity = locked ? 1 : 0.7;
    }
    spot.visible = spotRing.visible = locked;
    if (locked) {
      for (const m of [spot, spotRing]) { m.position.x = aim.goal.x; m.position.z = aim.goal.z; m.material.color.setHex(color); }
      spot.material.opacity = 0.62 + 0.16 * Math.sin(now * 0.007);
    }
  }

  // the square at a point on the screen, going by the floor, not by the figures; null beside the board
  function squareAtPoint(x, y) {
    const at = lookThrough(x, y).intersectPlane(floor, new THREE.Vector3());
    for (let i = 0; at && i < 64; i++) if (Math.abs(at.x - worldX(i)) <= 0.5 && Math.abs(at.z - worldZ(i)) <= 0.5) return i;
    return null;
  }

  // light up the square a piece from outside the board is about to be put on
  function showSpot(sq, take) {
    aimGroup.visible = spot.visible = spotRing.visible = sq != null;
    trail.visible = false;
    if (sq == null) return;
    for (const m of [spot, spotRing]) { m.position.x = worldX(sq); m.position.z = worldZ(sq); m.material.color.setHex(take ? AIM.take : AIM.move); }
    spot.material.opacity = 0.7;
  }

  function endAim(given) {
    if (!aim) return;
    const { from, to } = aim;
    aim = null;
    aimGroup.visible = false;
    orders.drop(from, given ? to : undefined);
  }

  // ---------- pieces ----------

  function addPiece(type, color, sq) {
    if (!Pieces3D.ready(type, color)) return null;      // still downloading: syncTo adds it when it's here
    const g = Pieces3D.build(type, color);
    g.position.set(worldX(sq), 0, worldZ(sq));
    g.userData.sq = sq;
    pieces[sq] = g;
    piecesGroup.add(g);
    return g;
  }

  function removePiece(sq) {
    const g = pieces[sq];
    if (g) { piecesGroup.remove(g); pieces[sq] = null; }
    return g;
  }

  function fullSync(game) {
    for (let i = 0; i < 64; i++) if (pieces[i]) { retire(pieces[i]); pieces[i] = null; }
    for (let i = 0; i < 64; i++) {
      const p = game.board[i];
      if (p) addPiece(p[1], p[0], i);
    }
  }

  // Like fullSync, but keeps every figure it can: stays put if its square is
  // unchanged, else walks onto a square that needs one. Rebuilding an army is
  // slow, and quests change position constantly.
  function syncTo(game) {
    const spare = [], need = [];
    for (let i = 0; i < 64; i++) {
      const g = pieces[i], p = game.board[i];
      if (g && p && g.userData.type === p[1] && g.userData.color === p[0]) { place(g, i); continue; }
      if (g) { spare.push(g); pieces[i] = null; }
      if (p) need.push(i);
    }
    for (const i of need) {
      const p = game.board[i];
      const k = spare.findIndex(g => g.userData.type === p[1] && g.userData.color === p[0]);
      if (k < 0) { addPiece(p[1], p[0], i); continue; }
      const g = spare.splice(k, 1)[0];
      pieces[i] = g;
      place(g, i);
    }
    spare.forEach(retire);
  }

  // take a figure away for good, and free the texture that posed it
  function retire(g) {
    piecesGroup.remove(g);
    g.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
  }

  function place(g, sq) {
    g.userData.sq = sq;
    g.position.set(worldX(sq), 0, worldZ(sq));
    g.rotation.set(0, factionYaw(g.userData.color), 0);
    g.visible = true;
  }

  // A still picture of one character, for the quest screens.
  // Only for making the pictures in assets/portraits (see tools/portraits/make.js):
  // posing a figure takes far too long to do while somebody waits for a menu.
  function portrait(type, color, size = 256, { back = 3, look = 0.55, ticks = 80, turn = 0.45 } = {}) {
    const stage = new THREE.Scene();
    stage.environment = scene.environment;
    const g = Pieces3D.build(type, color);
    g.rotation.y = Math.PI + turn;        // three-quarter view, facing us
    stage.add(g, new THREE.HemisphereLight(0xfff0d8, 0x3a2c50, 0.9));
    const key = new THREE.DirectionalLight(0xffe2b0, 1.9);
    key.position.set(2, 3, 4);
    stage.add(key);
    const now = performance.now();
    for (let i = 0; i < ticks; i++) { tickPiece(g, now + i * 16, 0.016); stage.updateMatrixWorld(true); }       // long enough for cloth to hang
    stage.updateMatrixWorld(true);
    const h = (g.userData.lift || 0) + (g.userData.height || 1.1);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
    cam.layers.enable(1);
    cam.position.set(0, h * 0.72, back);
    cam.lookAt(0, h * look, 0);
    const rt = new THREE.WebGLRenderTarget(size, size);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x4a3c6c, 1);
    renderer.clear();
    renderer.render(stage, cam);
    const px = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
    renderer.setRenderTarget(null);
    rt.dispose();
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const x = c.getContext("2d"), img = x.createImageData(size, size);
    for (let r = 0; r < size; r++) for (let i = 0; i < size * 4; i++) {
      const v = px[(size - 1 - r) * size * 4 + i];
      img.data[r * size * 4 + i] = i % 4 === 3 ? 255 : 255 * Math.pow(v / 255, 1 / 2.2);    // linear → screen
    }
    x.putImageData(img, 0, 0);
    return c;
  }

  function getPiece(sq) { return pieces[sq]; }

  // Reconcile the piece map after game.make(move). All visual motion has
  // already happened; this snaps groups to exact centers and fixes the map.
  function commitMove(move, game) {
    const g = pieces[move.from];
    pieces[move.from] = null;
    // any capture group should already be removed visually; clear map slots
    if (pieces[move.to] && pieces[move.to] !== g) removePiece(move.to);
    if (move.flags === "ep") {
      const capSq = move.to + (g.userData.color === "w" ? 8 : -8);
      removePiece(capSq);
    }
    pieces[move.to] = g;
    if (g) {
      g.userData.sq = move.to;
      g.position.set(worldX(move.to), 0, worldZ(move.to));
      g.rotation.set(0, factionYaw(g.userData.color), 0);
      g.scale.set(1, 1, 1);
      g.visible = true;
      if (g.userData.skinned) g.userData.play("Idle", 0.2);
      else resetPose(g);
    }
    if (move.flags === "castleK" || move.flags === "castleQ") {
      const rookFrom = move.flags === "castleK" ? move.to + 1 : move.to - 2;
      const rookTo = move.flags === "castleK" ? move.to - 1 : move.to + 1;
      const rk = pieces[rookFrom];
      pieces[rookFrom] = null;
      pieces[rookTo] = rk;
      if (rk) {
        rk.userData.sq = rookTo;
        rk.position.set(worldX(rookTo), 0, worldZ(rookTo));
      }
    }
    if (move.promo && g) {
      removePiece(move.to);
      addPiece(move.promo, g.userData.color, move.to);
    }
  }

  // ---------- movement animations ----------

  // restore limbs to their resting pose
  function resetPose(g) {
    const parts = g.userData.parts;
    if (!parts) return;
    for (const l of parts.legs || []) l.g.rotation.set(0, 0, 0);
    if (parts.armR) parts.armR.rotation.set(g.userData.restArmR || 0, 0, 0);
    if (parts.armL) parts.armL.rotation.set(0, 0, 0);
  }

  // The bishops travel by magic: the Archmage as starlight, the Pyromancer as flame. He comes
  // apart from the hem up, streams along his diagonal, and forms again on the new square.
  const WAYS = {
    starlight: { magic: () => Starlight3D, sound: s => Sound.starlight(s), light: 0x9fd4ff },
    flame: { magic: () => Pyre3D, sound: s => Sound.flameTravel(s), light: 0xff8a30 },
  };
  async function magicTravel(g, tx, tz) {
    const U = g.userData, from = g.position.clone(), to = new THREE.Vector3(tx, 0, tz), dist = from.distanceTo(to);
    const WAKE = 0.1, PART = 0.28, FLY = 0.32 + dist * 0.026, LAST = PART + FLY + 0.03, tall = (U.height || 1.2) + 0.5;
    const staff = new THREE.Vector3();
    if (U.castFrom) U.castFrom.getWorldPosition(staff).sub(from).sub(scene.position);
    const way = WAYS[U.teleport], magic = way.magic(), light = glow(way.light, 0, 5), c = U.star;
    const level = t => -0.1 + (tall + 0.2) * Math.max(0, Math.min(1, t / PART));
    let gone = false;
    way.sound(LAST);
    magic.travel({ from, to, tall, staff, part: PART, fly: FLY });
    if (U.teleport === "flame") Starlight3D.kindle(g);
    Starlight3D.loosen(g, true);
    scene.add(light);
    await Tween.to({ t: 0 }, { t: 1 }, {
      duration: (WAKE + LAST) * 1000, easing: "linear",
      onUpdate: v => {
        const t = v * (WAKE + LAST) - WAKE, u = Math.max(0, Math.min(1, (t - PART * 0.5) / FLY)), e = u * u * (3 - 2 * u);
        magic.at(t);
        light.position.lerpVectors(from, to, e).y = 0.55;
        light.intensity = 3.2 * Math.min(1, (t + WAKE) / 0.2, (LAST - t) / 0.16);
        c.charge = Math.max(0, t < PART ? Math.min(1, (t + WAKE) / WAKE) : (LAST - t) / (LAST - PART));
        if (t >= PART && !gone) { gone = true; g.position.set(tx, 0, tz); Starlight3D.shadow(g, false); }
        if (v === 1) { c.way = 0; c.ring = 1; Starlight3D.cut(g, 0, 0); return; }
        c.way = gone ? -1 : 1;
        c.cut = level(gone ? t - FLY : t);
        c.ring = gone ? Math.min(1, (t - PART) / Math.max(0.01, FLY - PART + 0.12)) : 1 - Math.max(0, Math.min(1, (t - PART * 0.4) / (PART * 0.6)));
        if (gone && t > FLY + PART * 0.5) Starlight3D.shadow(g, true);
        Starlight3D.cut(g, c.cut, c.way);
      },
    });
    Starlight3D.shadow(g, true);
    scene.remove(light);
    Starlight3D.loosen(g, false);
    magic.arrive();
    g.position.set(tx, 0, tz);
  }

  // the queens fly: a whole number of wingbeats, however far they go, turning
  // to face the way they travel (Pieces3D.wingFlight moves the wings and body)
  function flyToPos(g, tx, tz) {
    const fx = g.position.x, fz = g.position.z, dist = Math.hypot(tx - fx, tz - fz);
    const beats = Math.max(2, Math.round((0.86 + Math.min(1, dist / 7) * 0.54) / g.userData.wingbeat));
    const yaw0 = g.rotation.y;
    let turn = (yawFor({ x: tx - fx, z: tz - fz }) - yaw0) % (Math.PI * 2);
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    const fly = g.userData.fly = { u: 0, beats, height: 0.26 + Math.min(1, dist / 4) * 0.16 };
    return Tween.to({ t: 0 }, { t: 1 }, {
      duration: 860 + Math.min(1, dist / 7) * 540, easing: "linear",
      onUpdate: u => {
        const go = smooth((u - 0.06) / 0.88);
        fly.u = u;
        g.position.x = fx + (tx - fx) * go;
        g.position.z = fz + (tz - fz) * go;
        g.rotation.y = yaw0 + turn * smooth(u / 0.26) * smooth((1 - u) / 0.24);
      },
    }).then(() => { g.userData.fly = null; g.rotation.y = yaw0; });
  }

  // on treads: turn where it stands, drive there, and turn back
  function rollTo(g, tx, tz, duration, yaw0, turn) {
    const fx = g.position.x, fz = g.position.z, ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    const part = Math.abs(turn) > 0.05 ? 180 + Math.abs(turn) * 100 : 60, all = duration * 0.72 + part * 2, a = part / all;
    Sound.treads(all / 1000);
    return Tween.to({ t: 0 }, { t: 1 }, {
      duration: all, easing: "linear",
      onUpdate: u => {
        const go = ease((u - a * 0.85) / (1 - a * 1.7));
        g.position.x = fx + (tx - fx) * go;
        g.position.z = fz + (tz - fz) * go;
        g.rotation.y = yaw0 + turn * ease(u / a) * ease((1 - u) / a);
      },
    }).then(() => { g.rotation.y = yaw0; });
  }

  // stride (or fly, or glide, or animation-clip walk) to a world position
  function walkToPos(g, tx, tz, duration = 420) {
    if (g.userData.teleport && Math.hypot(tx - g.position.x, tz - g.position.z) > 0.05) return magicTravel(g, tx, tz);
    if (g.userData.wingbeat && Math.hypot(tx - g.position.x, tz - g.position.z) > 0.3) return flyToPos(g, tx, tz);
    const fx = g.position.x, fz = g.position.z;
    const distTiles = Math.hypot(tx - fx, tz - fz);
    const cycles = Math.max(1, Math.round(distTiles * 1.3));
    const parts = g.userData.parts || {};
    const skinned = g.userData.skinned;
    const glide = !skinned && (!parts.legs || parts.legs.length === 0);
    if (skinned && !g.userData.glide) g.userData.play(distTiles > 1.3 ? "Running_A" : "Walking_A", 0.12);
    // heavies take one full stride per tile, slowly, and turn toward their path
    const steps = Math.max(1, Math.round(distTiles));
    const yaw0 = g.rotation.y;
    let yawDelta = 0;
    if (g.userData.heavy && distTiles > 0.05) {
      duration = Math.max(duration, 650 * steps);
      yawDelta = (yawFor({ x: tx - fx, z: tz - fz }) - yaw0) % (Math.PI * 2);
      if (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      if (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
    }
    if (g.userData.pace) duration = Math.max(duration, g.userData.pace * distTiles);
    if (g.userData.rolls && distTiles > 0.05) return rollTo(g, tx, tz, duration, yaw0, yawDelta);
    const s = { t: 0 };
    return Tween.to(s, { t: 1 }, {
      duration, easing: "inOut",
      onUpdate: () => {
        g.position.x = fx + (tx - fx) * s.t;
        g.position.z = fz + (tz - fz) * s.t;
        if (g.userData.heavy) {
          // heavy stride: real leg and arm swing, turning to face the way it walks
          const env = Math.min(1, s.t / 0.15, (1 - s.t) / 0.15);
          const ph = s.t * Math.PI * 2 * steps;
          g.userData.walk.phase = ph;
          g.userData.walk.amp = env;
          g.position.y = Math.abs(Math.cos(ph)) * 0.035 * env;
          g.rotation.z = Math.sin(ph) * 0.045 * env;
          g.rotation.y = yaw0 + yawDelta * env;
          const foot = Math.floor(ph / Math.PI + 0.5);
          if (foot !== g.userData._step) { g.userData._step = foot; if (foot > 0) { shake(0.045); Sound.thud(); } }
          return;
        }
        if (skinned) return;
        const env = Math.sin(Math.PI * Math.min(1, s.t * 1.15));
        if (glide) {
          g.position.y = Math.abs(Math.sin(s.t * Math.PI * cycles)) * 0.045 * env;
        } else {
          const w = s.t * Math.PI * 2 * cycles;
          for (const l of parts.legs) l.g.rotation.x = Math.sin(w + l.phase) * 0.55 * env;
          if (parts.armL) parts.armL.rotation.x = Math.sin(w + Math.PI) * 0.3 * env;
          g.position.y = Math.abs(Math.sin(w)) * 0.025;
        }
      },
    }).then(() => {
      g.position.y = 0;
      if (g.userData.heavy) { g.rotation.z = 0; g.rotation.y = yaw0; g.userData.walk.amp = 0; g.userData._step = 0; shake(0.06); }
      if (skinned) g.userData.play("Idle", 0.15);
      else resetPose(g);
    });
  }

  function walkTo(g, toSq, duration) {
    return walkToPos(g, worldX(toSq), worldZ(toSq), duration);
  }

  function slide(g, toSq, duration = 420) {
    return walkTo(g, toSq, duration);
  }

  function leap(g, toSq, duration = 620, height = 1.1) {
    const fx = g.position.x, fz = g.position.z;
    const tx = worldX(toSq), tz = worldZ(toSq);
    const parts = g.userData.parts || {};
    if (g.userData.skinned) g.userData.play("Jump_Full_Long", 0.1);
    const s = { t: 0 };
    return Tween.to(s, { t: 1 }, {
      duration, easing: "inOut",
      onUpdate: () => {
        g.position.x = fx + (tx - fx) * s.t;
        g.position.z = fz + (tz - fz) * s.t;
        g.position.y = Math.sin(s.t * Math.PI) * height;
        if (g.userData.skinned) return;
        // legs stretch mid-leap: front legs forward, back legs trailing
        const tuck = Math.sin(s.t * Math.PI);
        for (const l of parts.legs || []) {
          l.g.rotation.x = (l.g.position.z < 0 ? -0.7 : 0.7) * tuck;
        }
      },
    }).then(() => {
      g.position.y = 0;
      if (g.userData.skinned) g.userData.play("Idle", 0.15);
      else resetPose(g);
    });
  }

  async function animateMove(move, game) {
    const g = pieces[move.from];
    if (!g) return;
    const d = dist(move.from, move.to);
    if (g.userData.type === "n") await leap(g, move.to);
    else await walkTo(g, move.to, 340 + Math.min(560, d * 130));
    if (move.flags === "castleK" || move.flags === "castleQ") {
      const rookFrom = move.flags === "castleK" ? move.to + 1 : move.to - 2;
      const rookTo = move.flags === "castleK" ? move.to - 1 : move.to + 1;
      if (pieces[rookFrom]) await walkTo(pieces[rookFrom], rookTo, 420);
    }
  }

  function dist(a, b) {
    return Math.hypot((a & 7) - (b & 7), (a >> 3) - (b >> 3));
  }

  // quick capture (battles off): victim topples & sinks while attacker slides in
  async function quickCapture(move, capSq) {
    const victim = pieces[capSq];
    const g = pieces[move.from];
    if (victim) {
      piecesGroup.remove(victim);
      scene.add(victim);       // keep it visible while the map slot is reused
      pieces[capSq] = null;
      (async () => {
        await Tween.to(victim.rotation, { x: victim.rotation.x - 1.5 }, { duration: 300, easing: "in" });
        spawnBurst(new THREE.Vector3(worldX(capSq), 0.4, worldZ(capSq)), 0x999999, 10);
        await Tween.to(victim.position, { y: -1.6 }, { duration: 380, easing: "in" });
        scene.remove(victim);
      })();
    }
    if (g) {
      if (g.userData.type === "n") await leap(g, move.to);
      else await walkTo(g, move.to, 340 + Math.min(560, dist(move.from, move.to) * 130));
    }
  }

  // ---------- markers ----------

  const MARKER_Y = { last: 0.075, check: 0.078, select: 0.081, move: 0.085 };

  // a king's dais is taller than the other bases, so his marks lie on top of it
  const markY = (sq, y) => y + (pieces[sq] && pieces[sq].userData.type === "k" ? 0.036 : 0);

  function flatMesh(geo, color, opacity, y, x, z) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    return m;
  }

  function setSelection(sq, moves, game) {
    markerGroup.clear();
    if (sq == null) return;
    markerGroup.add(flatMesh(new THREE.RingGeometry(0.34, 0.44, 24), 0xd8ab4a, 0.9, markY(sq, MARKER_Y.select), worldX(sq), worldZ(sq)));
    for (const m of moves) {
      if (m.from !== sq) continue;
      const isCap = game.board[m.to] || m.flags === "ep";
      if (isCap) {
        markerGroup.add(flatMesh(new THREE.RingGeometry(0.3, 0.42, 24), 0xdc4a3c, 0.95, MARKER_Y.move, worldX(m.to), worldZ(m.to)));
      } else {
        markerGroup.add(flatMesh(new THREE.CircleGeometry(0.14, 18), 0xd8ab4a, 0.85, MARKER_Y.move, worldX(m.to), worldZ(m.to)));
      }
    }
  }

  let lastMoveMeshes = [], checkMesh = null;

  function setLastMove(move) {
    for (const m of lastMoveMeshes) statusGroup.remove(m);
    lastMoveMeshes = [];
    if (!move) return;
    for (const sq of [move.from, move.to]) {
      const m = flatMesh(new THREE.PlaneGeometry(0.95, 0.95), 0xf0c85a, 0.22, MARKER_Y.last, worldX(sq), worldZ(sq));
      statusGroup.add(m);
      lastMoveMeshes.push(m);
    }
  }

  // a suggested move: a green ring under the piece and on its destination
  let hintMeshes = [];
  function setHint(move) {       // move.to may be missing: "look at this piece"
    for (const m of hintMeshes) statusGroup.remove(m);
    hintMeshes = [];
    if (!move) return;
    for (const [sq, geo] of [[move.from, new THREE.RingGeometry(0.36, 0.46, 28)], [move.to, new THREE.RingGeometry(0.2, 0.32, 28)]]) {
      if (sq == null) continue;
      const m = flatMesh(geo, 0x4fe08a, 0.95, markY(sq, MARKER_Y.select), worldX(sq), worldZ(sq));
      statusGroup.add(m);
      hintMeshes.push(m);
    }
  }

  function setCheck(sq) {
    if (checkMesh) { statusGroup.remove(checkMesh); checkMesh = null; }
    if (sq == null) return;
    checkMesh = flatMesh(new THREE.CircleGeometry(0.46, 24), 0xdc2828, 0.5, markY(sq, MARKER_Y.check), worldX(sq), worldZ(sq));
    statusGroup.add(checkMesh);
  }

  // ---------- effects ----------

  function spawnBurst(pos, color, count = 16, speed = 2.6) {
    const geo = new THREE.TetrahedronGeometry(0.045);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true }));
      m.position.copy(pos);
      const v = new THREE.Vector3(
        (Math.random() - 0.5) * speed,
        Math.random() * speed * 0.9 + 0.6,
        (Math.random() - 0.5) * speed
      );
      const spin = new THREE.Vector3(Math.random() * 8, Math.random() * 8, 0);
      let life = 0.7 + Math.random() * 0.4;
      scene.add(m);
      effects.push((dt) => {
        life -= dt;
        v.y -= 7.5 * dt;
        m.position.addScaledVector(v, dt);
        m.rotation.x += spin.x * dt;
        m.rotation.y += spin.y * dt;
        m.material.opacity = Math.max(0, life * 1.6);
        if (life <= 0 || m.position.y < -0.4) { scene.remove(m); return false; }
        return true;
      });
    }
  }

  function dustRing(pos, color = 0xbea573) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.55, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(pos.x, 0.09, pos.z);
    scene.add(m);
    const s = { k: 1 };
    Tween.to(s, { k: 3.2 }, {
      duration: 550, easing: "out",
      onUpdate: () => { m.scale.set(s.k, s.k, 1); m.material.opacity = 0.8 * Math.max(0, 1 - (s.k - 1) / 2.2); },
    }).then(() => scene.remove(m));
  }

  function shake(amp) { shakeAmp = Math.max(shakeAmp, amp); }

  // ---------- camera ----------

  function syncOrbitFromCamera() {
    const off = camera.position.clone().sub(lookTarget);
    orbit.radius = clampRadius(off.length());
    orbit.phi = Math.max(0.28, Math.min(1.28, Math.acos(off.y / off.length())));
    orbit.theta = Math.atan2(off.x, off.z);
  }

  async function cinematicTo(pos, look, duration = 600) {
    cinematic = true;
    if (duration <= 0) {
      camera.position.copy(pos);
      lookTarget.set(look.x, look.y, look.z);
      return;
    }
    await Promise.all([
      Tween.to(camera.position, { x: pos.x, y: pos.y, z: pos.z }, { duration, easing: "inOut" }),
      Tween.to(lookTarget, { x: look.x, y: look.y, z: look.z }, { duration, easing: "inOut" }),
    ]);
  }

  async function cinematicRestore(duration = 650) {
    const home = new THREE.Vector3(
      orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta),
      0.2 + orbit.radius * Math.cos(orbit.phi),
      orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta)
    );
    if (duration <= 0) {
      camera.position.copy(home);
      lookTarget.set(0, 0.2, 0);
      cinematic = false;
      return;
    }
    await Promise.all([
      Tween.to(camera.position, { x: home.x, y: home.y, z: home.z }, { duration, easing: "inOut" }),
      Tween.to(lookTarget, { x: 0, y: 0.2, z: 0 }, { duration, easing: "inOut" }),
    ]);
    cinematic = false;
  }

  function flipCamera() {
    const s = { th: orbit.theta };
    Tween.to(s, { th: orbit.theta + Math.PI }, {
      duration: 800, easing: "inOut",
      onUpdate: () => { orbit.theta = s.th; },
    });
  }

  function setHome(color) {
    orbit.theta = color === "w" ? 0 : Math.PI;
    orbit.phi = home.phi;
    orbit.radius = home.radius;
  }

  // Has he turned, tilted or zoomed far enough that some of the board may be out of sight?
  // (Seen straight from the other side is fine: that's "Turn the board".)
  function strayed() {
    const side = Math.abs(Math.sin(orbit.theta)), zoom = orbit.radius / home.radius;
    return !cinematic && (side > 0.3 || Math.abs(orbit.phi - home.phi) > 0.16 || zoom < 0.93 || zoom > 1.2);
  }

  // Back to the view that shows the whole board, whatever went wrong. Unlike setHome it
  // measures the screen again, and centres the camera. `color` null: from the nearer side.
  function recentre(color) {
    if (!document.body.classList.contains("fighting")) { cinematic = false; lookTarget.set(0, 0.2, 0); }
    resize();
    const back = color ? color === "b" : Math.cos(orbit.theta) < 0, turn = Math.PI * 2;
    const goal = back ? Math.PI : 0, off = ((goal - orbit.theta) % turn + turn * 1.5) % turn - Math.PI;
    Tween.to(orbit, { theta: orbit.theta + off, phi: home.phi, radius: home.radius }, { duration: 450, easing: "inOut" });
  }

  const size = () => ({ w: renderer.domElement.clientWidth, h: renderer.domElement.clientHeight });

  return {
    strayed, recentre, size, squareAtPoint, spot: showSpot,
    init, fullSync, syncTo, portrait, getPiece, addPiece, removePiece, commitMove,
    animateMove, quickCapture, slide, leap, walkTo, walkToPos, resetPose,
    setSelection, setLastMove, setCheck, setHint,
    spawnBurst, dustRing, shake, trackAnim, untrackAnim,
    addEffect: fn => { effects.push(fn); },
    cinematicTo, cinematicRestore, flipCamera, setHome, setFree, shotScale, onSkip,
    setRichGraphics, glow,
    setCovered: on => { covered = on; },
    worldX, worldZ, factionYaw, yawFor,
    get camera() { return camera; },
    get scene() { return scene; },
    get piecesGroup() { return piecesGroup; },
  };
})();
