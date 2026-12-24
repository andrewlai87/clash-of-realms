"use strict";

/*
 * scenery3d.js — the land around the board.
 * Real photographed country wraps all the way round (one picture, made by
 * tools/scenery/landscape.py): snowy peaks, pine forest and blue sky behind the
 * Ivory side (+z), bare hills under a storm behind the Obsidian side (-z).
 * Underfoot, the Ivory meadow gives way to the Legion's flagstones.
 */
const Scenery3D = (() => {

  const PHOTO = "assets/scenery/two-realms.jpg";
  const LOW = -12, HIGH = 65;            // the slice of the world the picture covers, in degrees

  let root = null, sky = null;
  const tickers = [];

  // ---------- sky and mountains ----------

  const SKY_VERT = "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
  const SKY_FRAG = `
    varying vec3 vDir;
    uniform sampler2D uPhoto;
    uniform float uShown, uFlash;
    void main(){
      vec3 d = normalize(vDir);
      float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
      float turn = fract(atan(d.x, -d.z) / 6.2831853);      // 0 straight behind Obsidian, 0.5 behind Ivory
      float side = smoothstep(-0.6, 0.6, d.z);
      // plain dusk until the picture has arrived
      vec3 dusk = mix(vec3(0.05, 0.02, 0.05), vec3(0.25, 0.36, 0.55), side) * smoothstep(-6.0, 10.0, el) + vec3(0.02, 0.012, 0.022);
      vec3 col = texture2D(uPhoto, vec2(turn, clamp((el - ${LOW}.0) / ${HIGH - LOW}.0, 0.001, 0.999))).rgb;
      col *= 1.0 + 1.6 * uFlash * (1.0 - side) * smoothstep(1.0, 12.0, el);
      col = mix(dusk, col, uShown) * mix(0.72, 0.95, side);  // keep the board the brightest thing
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }`;

  function buildSky() {
    sky = new THREE.Mesh(
      new THREE.SphereGeometry(70, 40, 20),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide,
        depthWrite: false, fog: false,
        uniforms: { uPhoto: { value: null }, uShown: { value: 0 }, uFlash: { value: 0 } },
      })
    );
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    root.add(sky);
    const u = sky.material.uniforms;
    // the pieces come first; the view can follow a moment later
    window.addEventListener("armies-ready", () => new THREE.TextureLoader().load(PHOTO, t => {
      t.encoding = THREE.sRGBEncoding;
      t.wrapS = THREE.RepeatWrapping;
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      u.uPhoto.value = t;
      Tween.to(u.uShown, { value: 1 }, { duration: 900 });
    }), { once: true });
    // now and then, a slow flicker of distant lightning in the storm
    let next = 8;
    tickers.push(s => {
      if (s > next + 0.7) next = s + 9 + Math.random() * 12;
      const t = s - next;
      u.uFlash.value = t > 0 ? Math.sin(Math.min(1, t / 0.7) * Math.PI) * 0.8 : 0;
    });
  }

  // ---------- the ground ----------

  const GRASS_GLSL = `
    // how much meadow there is here: all of it well behind Ivory, none behind
    // Obsidian; in between it comes up through the joints of the stones first
    float meadow(vec2 at, float stone){
      float n = sin(at.x * 0.9 + 1.7 * sin(at.y * 0.55)) * 0.5 + sin(at.y * 1.7 + at.x * 0.6) * 0.3 + sin(at.x * 2.9 - at.y * 2.3) * 0.2;
      return smoothstep(0.36, 0.64, 0.5 + (at.y - 0.8) * 0.06 + n * 0.12 + (0.13 - stone) * 1.6);
    }
    vec3 grass(sampler2D g, vec2 at){
      vec3 a = texture2D(g, at * 0.31).rgb, b = texture2D(g, mat2(0.8, 0.6, -0.6, 0.8) * at * 0.117 + 0.37).rgb;
      float patches = 0.88 + 0.12 * sin(at.x * 0.37 + 2.0 * sin(at.y * 0.23));
      return mix(a, b, 0.42) * vec3(0.80, 1.0, 0.70) * patches;
    }`;

  // stone that turns to grass as it nears the Ivory side, starting `from` further back
  function growGrass(mat, grass, tint, from) {
    const stone = new THREE.Color(tint);
    mat.color.set(0xffffff);
    mat.customProgramCacheKey = () => "meadow" + from;
    mat.onBeforeCompile = sh => {
      sh.uniforms.uGrass = { value: grass };
      sh.uniforms.uStone = { value: stone };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vAt; uniform sampler2D uGrass; uniform vec3 uStone; float green;\n" + GRASS_GLSL)
        .replace("#include <map_fragment>", `
          vec3 stone = texture2D(map, vUv).rgb;
          green = meadow(vAt - vec2(0.0, ${from.toFixed(1)}), dot(stone, vec3(0.33)));
          diffuseColor.rgb *= mix(stone * uStone, grass(uGrass, vAt), green);`)
        .replace("vec3 mapN = texture2D( normalMap, vUv ).xyz * 2.0 - 1.0;", "vec3 mapN = mix(texture2D( normalMap, vUv ).xyz * 2.0 - 1.0, vec3(0.0, 0.0, 1.0), green);");
    };
  }

  // the ground, fading at the edge into the land in the picture
  function buildGround(gfx) {
    const geo = gfx.remapUV(new THREE.PlaneGeometry(96, 96, 48, 48), 21.6, 21.6);
    const p = geo.attributes.position, shade = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      const far = Math.hypot(p.getX(i), p.getY(i));
      shade.set([1, 1, 1, 1 - THREE.MathUtils.smoothstep(far, 20, 44)], i * 4);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(shade, 4));
    const grass = gfx.tex("meadow_diff.jpg", true);
    const mat = gfx.pbr("monastery_stone_floor", { roughness: 1, normal: 1.2, env: 0.6 });
    mat.vertexColors = true;
    mat.transparent = true;
    mat.fog = false;
    growGrass(mat, grass, 0x8d86a0, 0);
    const ground = new THREE.Mesh(geo, mat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.47;
    ground.receiveShadow = true;
    ground.renderOrder = -9;
    root.add(ground);
    // a stone terrace under the board
    const paving = gfx.pbr("monastery_stone_floor", { roughness: 1, env: 0.5 });
    growGrass(paving, grass, 0xb8b0c2, 5);
    const block = gfx.remapUV(new THREE.BoxGeometry(12.6, 0.14, 12.6, 1, 1, 21), 3, 3), bp = block.attributes.position;
    // on the Ivory side it slopes down into the grass, instead of ending in a step
    for (let i = 0; i < bp.count; i++) bp.setY(i, bp.getY(i) - 0.16 * THREE.MathUtils.smoothstep(bp.getZ(i), 4.8, 6.3));
    const slab = new THREE.Mesh(block, paving);
    slab.position.y = -0.4;
    slab.receiveShadow = true;
    root.add(slab);
  }

  // ---------- drifting motes and embers ----------

  function buildDrift() {
    const make = (count, hex, size, zMin, zMax, rise) => {
      const pos = new Float32Array(count * 3), seed = [];
      for (let i = 0; i < count; i++) seed.push([Math.random() * 20 - 10, Math.random(), zMin + Math.random() * (zMax - zMin), 0.6 + Math.random() * 0.8, Math.random() * 6.28]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({
        color: new THREE.Color(hex).multiplyScalar(2.5), size, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      }));
      pts.layers.set(1);      // not in the soft-shading pass: it gives dots no size, and some come out as huge squares that flicker
      pts.frustumCulled = false;
      root.add(pts);
      tickers.push(s => {
        for (let i = 0; i < count; i++) {
          const [x, off, z, sp, ph] = seed[i];
          const u = (s * rise * sp * 0.12 + off) % 1;
          pos[i * 3] = x + Math.sin(s * 0.7 + ph) * 0.5;
          pos[i * 3 + 1] = -0.3 + u * 5.5;
          pos[i * 3 + 2] = z + Math.cos(s * 0.5 + ph) * 0.4;
        }
        geo.attributes.position.needsUpdate = true;
      });
    };
    make(40, 0xff5a1e, 0.07, -11, -5.5, 1.3);     // embers over the Obsidian ground
    make(26, 0xfff0c0, 0.055, 5.5, 11, 0.5);      // pollen in the sun over the Ivory ground
  }

  // ---------- public ----------

  function build(scene, gfx) {
    root = new THREE.Group();
    scene.add(root);
    buildSky();
    buildGround(gfx);
    buildDrift();
  }

  function update(nowMs) {
    if (!root) return;
    const s = nowMs * 0.001;
    for (const t of tickers) t(s);
  }

  return { build, update };
})();
