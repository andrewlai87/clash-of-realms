"use strict";

/*
 * sw.js — offline support for Clash of Realms.
 * Strategy: network-first for code (index/css/js — always fresh when online),
 * cache-first for the big immutable assets (models, vendor libs, icons).
 * Bump VERSION with each release of the code.
 */
const VERSION = "cor-v31";

const CODE = [
  ".",
  "index.html",
  "manifest.webmanifest",
  "css/style.css",
  "js/engine.js",
  "js/pieces.js",
  "js/sound.js",
  "js/ai.js",
  "js/ai-worker.js",
  "js/flatboard.js",
  "js/quests/tactics.js",
  "js/quests/puzzles-forks.js",
  "js/quests/puzzles-pins.js",
  "js/quests/puzzles-backrank.js",
  "js/quests/puzzles-skewers.js",
  "js/quests/puzzles-reveals.js",
  "js/quests/puzzles-gifts.js",
  "js/quests/puzzles-threats.js",
  "js/quests/puzzles-pawns.js",
  "js/quests/mating.js",
  "js/quests/ideas.js",
  "js/quests/realms.js",
  "js/advice.js",
  "js/verdict.js",
  "js/openings.js",
  "js/judge.js",
  "js/review.js",
  "js/analysis.js",
  "js/progress.js",
  "js/quests/quests.js",
  "js/parents.js",
  "js3d/tween3d.js",
  "js3d/gfx3d.js",
  "js3d/scenery3d.js",
  "js3d/hair3d.js",
  "js3d/robots3d.js",
  "js3d/pieces3d.js",
  "js3d/tune3d.js", "js3d/board3d.js",
  "js3d/dragonfire3d.js",
  "js3d/magic3d.js",
  "js3d/voidfire3d.js",
  "js3d/holyfire3d.js",
  "js3d/quake3d.js",
  "js3d/starlight3d.js",
  "js3d/pyre3d.js",
  "js3d/robofx3d.js",
  "js3d/robobattle3d.js",
  "js3d/battle3d.js",
  "js3d/questfx3d.js",
  "js3d/app3d.js",
];

const ASSETS = [
  "assets/portraits/wp-1.jpg", "assets/portraits/wn-2.jpg", "assets/portraits/wb-3.jpg", "assets/portraits/wr-1.jpg", "assets/portraits/wq-2.jpg", "assets/portraits/wk-1.jpg",
  "assets/portraits/bp-1.jpg", "assets/portraits/bn-1.jpg", "assets/portraits/bb-2.jpg", "assets/portraits/br-1.jpg", "assets/portraits/bq-2.jpg", "assets/portraits/bk-2.jpg",
  "js3d/vendor/three.min.js",
  "js3d/vendor/GLTFLoader.js",
  "js3d/vendor/SkeletonUtils.js",
  "js3d/vendor/Pass.js",
  "js3d/vendor/CopyShader.js",
  "js3d/vendor/LuminosityHighPassShader.js",
  "js3d/vendor/UnrealBloomPass.js",
  "assets/textures/oak_veneer_01_diff.webp",
  "assets/textures/oak_veneer_01_nor_gl.webp",
  "assets/textures/oak_veneer_01_arm.webp",
  "assets/textures/dark_wood_diff.webp",
  "assets/textures/dark_wood_nor_gl.webp",
  "assets/textures/dark_wood_arm.webp",
  "assets/textures/meadow_diff.jpg",
  "assets/textures/monastery_stone_floor_diff.webp",
  "assets/textures/monastery_stone_floor_nor_gl.webp",
  "assets/textures/monastery_stone_floor_arm.webp",
  "assets/scenery/two-realms.jpg",
  "assets/icons/icon-180.png",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/models/mx/castleguard.glb",
  "assets/models/mx/props.glb",
  "assets/models/mx/phoenix.glb",
  "assets/models/mx/ganfaul.glb",
  "assets/models/mx/treeman.glb",
  "assets/models/mx/maria.glb",
  "assets/models/mx/wings.glb",
  "assets/models/mx/paladin.glb",
  "assets/models/mx/wyvern-2.glb",
  "assets/models/mx/shadowmage.glb",
  "assets/models/mx/golem.glb",
  "assets/models/mx/nyx-2.glb",
  "assets/models/mx/vampire.glb",
  "assets/models/mx/anim_slash.glb",
  "assets/models/mx/anim_idle.glb",
  "assets/models/mx/anim_walk.glb",
  "assets/models/mx/anim_run.glb",
  "assets/models/mx/anim_hit.glb",
  "assets/models/mx/anim_death.glb",
  "assets/models/mx/anim_victory.glb",
  "assets/models/mx/anim_cast.glb",
  "assets/models/mx/anim_jump.glb",
  ...[..."wb"].flatMap(c => [..."pnbrqk"].map(t => `assets/portraits/robots/${c}${t}-${/[pbrk]/.test(t) ? 2 : 1}.jpg`)),
  "assets/stockfish/stockfish-19-lite-single.js", "assets/stockfish/stockfish-19-lite-single.wasm",
];

// The robots: only fetched if somebody chooses them, but kept once they are here.
const KINDS = [..."wb"].flatMap(c => [..."pnbrqk"].map(t => c + t));
const WANTED = KINDS.map(k => `assets/models/robots/${k}${/[pbrk]$/.test(k) ? "-2" : ""}.glb`);

// Models, pictures and libraries live in their own store, which updates to the
// game leave alone: nobody downloads the armies twice. To change one of these
// files, give it a new name.
const STORE = "cor-assets-1";

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const store = await caches.open(STORE);
    await Promise.all(ASSETS.map(async u => {
      const have = await caches.match(u);          // from this store, or from a version before it existed
      if (have) return store.put(u, have);
      return store.add(u).catch(() => {});         // a miss is fetched, and kept, when it's next needed
    }));
    await (await caches.open(VERSION)).addAll(CODE.map(u => new Request(u, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== STORE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(tidy)
  );
});

// let go of models and pictures that have since been replaced
async function tidy() {
  const store = await caches.open(STORE), keep = new Set([...ASSETS, ...WANTED].map(u => new URL(u, self.registration.scope).href));
  for (const r of await store.keys()) if (!keep.has(r.url)) await store.delete(r);
}

const DEV = self.location.hostname === "localhost";

// While developing, a stopped server must say so: quietly showing the offline
// copy looks just like a game whose changes didn't work. (The live game does
// show its offline copy.) The page comes back by itself with the server.
const STOPPED = `<!DOCTYPE html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Local server stopped</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;
padding:24px;box-sizing:border-box;background:#171224;color:#f0e6d0;font:18px/1.5 Georgia,serif}
h1{color:#e8c66a;font-size:28px;margin:0 0 8px}p{margin:4px 0}</style>
<h1>The local server isn't running</h1>
<p>Start it again and the game will open here by itself.</p>
<p>Your saved game and progress are safe.</p>
<script>setInterval(() => fetch("sw.js", { method: "HEAD", cache: "no-store" })
  .then(r => { if (r.ok) location.reload(); }, () => {}), 2000);</script></html>`;

function offline(req) {
  if (DEV && req.mode === "navigate")
    return new Response(STOPPED, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
  return caches.match(req, { ignoreSearch: true });
}

function isAsset(url) {
  // while developing locally, always fetch fresh so replaced models show up
  if (DEV) return false;
  return url.includes("/assets/") || url.includes("/js3d/vendor/");
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || !req.url.startsWith(self.location.origin)) return;
  if (isAsset(req.url)) {
    // cache-first: these are big and effectively immutable
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(resp => {
        if (resp.ok) {            // never cache a 404 or server error
          const copy = resp.clone();
          caches.open(STORE).then(c => c.put(req, copy));
        }
        return resp;
      }))
    );
  } else {
    // network-first: pick up code changes when online, fall back offline.
    // "no-cache" re-checks every file with the server, so an old page can never
    // be paired with new scripts (that mix stops the game from starting).
    e.respondWith(
      fetch(req, { cache: "no-cache" }).then(resp => {
        if (resp.ok) {            // never cache a 404 or server error
          const copy = resp.clone();
          caches.open(VERSION).then(c => c.put(req, copy));
        }
        return resp;
      }).catch(() => offline(req))
    );
  }
});
