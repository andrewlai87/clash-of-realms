"use strict";

/*
 * tune3d.js — keeps the game smooth on whatever it is running on.
 * Watches how long frames take. If a device can't keep up it lowers the
 * drawing resolution a step at a time, then drops the costlier lighting
 * extras. Nothing here changes what the shaders are built from, so a step
 * never causes a pause of its own. Resets with the page.
 */
const Tune3D = (() => {

  // scale: share of full resolution · spare: skip soft shading, glow and blur ·
  // shadowEvery: redraw shadows every n-th frame
  const STEPS = [
    { scale: 1, spare: false, shadowEvery: 1 },
    { scale: 0.85, spare: false, shadowEvery: 2 },
    { scale: 0.72, spare: true, shadowEvery: 2 },
    { scale: 0.6, spare: true, shadowEvery: 3 },
  ];
  const SLOW = 23;          // ms: under about 43 frames a second
  const WINDOW = 1500;      // ms of play behind each decision
  const SETTLE = 4000;      // ignore start-up, and the moment after a change

  let level = 0, apply = null, done = false;
  let times = [], sum = 0, quietUntil = 0, before = 0, strikes = 0;

  const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];

  function set(n, now) {
    level = n;
    times = []; sum = 0; strikes = 0;
    quietUntil = now + 800;
    if (apply) apply(STEPS[level]);
  }

  // called once per drawn frame with the time since the last one
  function frame(ms, now) {
    if (done) return;
    if (!quietUntil) quietUntil = now + SETTLE;
    if (now < quietUntil) return;
    if (ms > 250) { times = []; sum = 0; return; }        // hidden tab, or a one-off stall: says nothing about speed
    times.push(ms); sum += ms;
    if (sum < WINDOW) return;
    const m = median(times);
    times = []; sum = 0;
    if (m <= SLOW) { strikes = 0; return; }
    if (++strikes < 2) return;                            // slow twice running, not just once
    if (!before) before = m;
    if (level < STEPS.length - 1) return set(level + 1, now);
    // As light as it goes. If that bought nothing, the device is holding the
    // rate down itself (Low Power Mode does), so put the full picture back.
    if (m > before * 0.9) set(0, now);
    done = true;
  }

  // a different workload (graphics or view switched): judge it afresh
  function reset() {
    before = 0; done = false;
    set(0, performance.now());
  }

  return {
    frame, reset,
    init: fn => { apply = fn; },
    get level() { return level; },
    get step() { return STEPS[level]; },
  };
})();
