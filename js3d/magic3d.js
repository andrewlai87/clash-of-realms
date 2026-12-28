"use strict";

/*
 * magic3d.js — what the great attacks (voidfire3d.js, holyfire3d.js, quake3d.js, starlight3d.js, pyre3d.js) share:
 * how light and darkness are blended, swarms of particles that live on the graphics
 * chip, and getting it all ready before the first fight.
 */
const Magic3D = (() => {

  // four random numbers from four, for the vertex shaders
  const RND = `
    vec4 rnd(vec4 p) { return fract(sin(vec4(dot(p.xy, vec2(127.1, 311.7)), dot(p.yz, vec2(269.5, 183.3)), dot(p.zw, vec2(419.2, 371.9)), dot(p.wx, vec2(71.7, 157.3)))) * 43758.5453); }`;

  // The end of every fragment shader: `lit` is how much light it adds, `veil` how much
  // it hides. Plain graphics settle colours here, which washes them out: `deep` is the
  // power each channel is raised to, to keep them strong.
  const finish = deep => `
      gl_FragColor.rgb *= uLift;
      #include <tonemapping_fragment>
      #include <encodings_fragment>
      #ifdef TONE_MAPPING
        lit *= 1.15; veil = min(1.0, veil * 1.3);
        gl_FragColor.rgb = pow(gl_FragColor.rgb, vec3(${deep}));
      #endif
      gl_FragColor = vec4(gl_FragColor.rgb * lit, veil);`;

  let noise = null;
  const shared = () => ({ uNoise: noise || (noise = { value: DragonFire3D.clouds(128) }) });

  function layer(scene, geo, vert, frag, uniforms, order) {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    m.layers.set(1);                   // light and haze: the soft-shading pass must not take it for something solid
    m.frustumCulled = false;
    m.renderOrder = order;
    m.visible = false;
    scene.add(m);
    return m;
  }

  // many small squares drawn at once. counts: [[kind, how many]], in the order they're drawn
  function swarm(counts) {
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1), seeds = [], kinds = [];
    g.index = quad.index;
    g.setAttribute("position", quad.attributes.position);
    for (const [kind, n] of counts) for (let i = 0; i < n; i++) { seeds.push((i + Math.random()) / n, Math.random(), Math.random(), Math.random()); kinds.push(kind); }
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(new Float32Array(seeds), 4));
    g.setAttribute("kind", new THREE.InstancedBufferAttribute(new Float32Array(kinds), 1));
    g.instanceCount = kinds.length;
    return g;
  }

  // Shown for a moment with nothing alight, so the graphics chip has it prepared.
  function warm(meshes, busy) {
    let frames = 0;
    for (const m of meshes) m.visible = true;
    Board3D.addEffect(() => {
      if (busy()) return false;
      if (++frames < 4) return true;
      for (const m of meshes) m.visible = false;
      return false;
    });
  }

  const parts = () => [VoidFire3D, HolyFire3D, Quake3D, Starlight3D, Pyre3D, RoboFX3D];
  return {
    RND, finish, shared, layer, swarm, warm,
    build: scene => { for (const p of parts()) p.build(scene); Battle3D.ready(); },
    ready: () => { for (const p of parts()) p.ready(); Battle3D.ready(); },        // again whenever the graphics setting changes
    stop: () => { for (const p of parts()) p.stop(); },
  };
})();
