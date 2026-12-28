// Makes the round character pictures used in the menus (assets/portraits/*-N.jpg).
// Run this in the browser console once the armies have arrived; it downloads twelve
// files. If a character's looks change, make them again under the next number
// and change it in Pieces.portrait (js/pieces.js) and sw.js: old files are kept by devices.
const FRAMES = {         // how far back the camera stands, and how high up the figure it looks
  wp: { back: 2.6, look: 0.6, ticks: 150 }, wn: { back: 3.6, look: 0.62, ticks: 94 }, wb: { back: 3.75, look: 0.69, ticks: 150 }, wr: { back: 3.7, look: 0.54 }, wq: { back: 3.4, look: 0.55 }, wk: { back: 3.3, look: 0.55, ticks: 200 },
  bp: { back: 2.3, look: 0.52 }, bn: { back: 3.6, look: 0.5 }, bb: { back: 3.4, look: 0.55 }, br: { back: 3.4, look: 0.52 }, bq: { back: 3.7, look: 0.56 }, bk: { back: 3.3, look: 0.52, ticks: 200 },
};
const ROBOT_FRAMES = {   // the robots (assets/portraits/robots): choose them in the menu first
  wp: { back: 2.35, look: 0.53 }, wn: { back: 2.6, look: 0.66 }, wb: { back: 2.7, look: 0.62 }, wr: { back: 2.75, look: 0.57 }, wq: { back: 1.9, look: 0.8, ticks: 150, turn: 0.3 }, wk: { back: 2.6, look: 0.86, turn: 0.2 },
  bp: { back: 2.35, look: 0.53 }, bn: { back: 2.6, look: 0.66 }, bb: { back: 2.7, look: 0.62 }, br: { back: 2.8, look: 0.6 }, bq: { back: 1.9, look: 0.8, ticks: 150, turn: 0.3 }, bk: { back: 2.6, look: 0.86, turn: -0.2 },
};
async function makePortraits(save, version = 1, size = 320) {
  // the same pose every time, and a clock that gives cloth time to settle
  const { random } = Math, { now } = performance;
  let clock = now.call(performance);
  let seed = 5;             // the same numbers every time, but not all alike: animations are told apart by them
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  performance.now = () => (clock += 16);
  for (const color of "wb") for (const type of "pnbrqk") {
    const big = Board3D.portrait(type, color, size * 4, (Pieces.set === "robots" ? ROBOT_FRAMES : FRAMES)[color + type]);      // drawn large, then shrunk, for smooth edges
    const half = document.createElement("canvas"), c = document.createElement("canvas");
    half.width = half.height = size * 2;
    c.width = c.height = size;
    half.getContext("2d").drawImage(big, 0, 0, size * 2, size * 2);
    c.getContext("2d").drawImage(half, 0, 0, size, size);
    await save(`${color}${type}-${version}.jpg`, await new Promise(r => c.toBlob(r, "image/jpeg", 0.86)));
  }
  Math.random = random;
  delete performance.now;
}
const download = (name, blob) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); };
if (!window.testing) makePortraits(download);
