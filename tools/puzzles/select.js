"use strict";
/*
 * select.js — builds js/quests/puzzles-*.js from the candidates that filter.py
 * pulls out of the Lichess puzzle database (CC0).
 *
 *   python filter.py lichess_db_puzzle.csv.zst cands.json     (needs zstandard)
 *   node select.js cands.json
 *
 * Every line is replayed through our own rules engine, and each puzzle has to
 * show its idea cleanly: a "fork" must really hit two worthwhile targets and
 * then win one of them with the forking piece; a "pin" must really hold a piece
 * in place and win something because of it; a back-rank mate must be one.
 */
const fs = require("fs"), path = require("path");
const E = require("../../js/engine.js");
const Tactics = require("../../js/quests/tactics.js");

const cands = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));

function replay(c) {
  const g = new E.Game(c.fen), steps = [];
  for (const u of c.mv.split(" ")) {
    const m = Tactics.findMove(g, u);
    if (!m) return null;
    const before = g.board.slice();
    g.make(m);
    steps.push({ m, before, after: g.board.slice(), mate: g.status().reason === "checkmate", legalReplies: g.legalMoves() });
  }
  return steps;
}

// Which of the solver's moves is the fork? (ply index, or -1 if it isn't a clean one)
function forkPly(steps) {
  for (let i = 1; i + 2 < steps.length + 0; i += 2) {
    const sq = steps[i].m.to;
    const targets = Tactics.forkTargets(steps[i].after, sq);
    if (targets.length < 2) continue;
    const next = steps[i + 2].m, victim = steps[i + 2].before[next.to];
    const takesTarget = next.from === sq && victim && "qrbn".includes(victim[1]) &&
      (targets.includes(next.to) || targets.includes(steps[i + 1].m.from));
    if (takesTarget) return i;
  }
  return -1;
}

// How is a pin used, and where? { f: ply, sq: pinned square, use }
//   make: pin a piece, then win it.   pile: attack a piece that's already pinned.
//   free: take something whose guard is pinned and can't take back.
function pinUse(steps) {
  const them = E.other(steps[1].before[steps[1].m.from][0]);
  for (let i = 1; i < steps.length; i += 2) {
    const { m, before, after } = steps[i];
    // a pin to a piece that's already under attack anyway isn't holding anything
    const real = B => Tactics.pins(B, them).filter(p => p.absolute || !E.isAttacked(B, p.behind, E.other(them)));
    const was = real(before), now = real(after);
    const victim = before[m.to];
    if (victim && "nbrq".includes(victim[1]) && !steps[i].legalReplies.some(x => x.to === m.to)) {
      const guard = now.find(p => p.absolute && Tactics.attacksFrom(after, p.pinned).includes(m.to));
      if (guard) return { f: i, sq: guard.pinned, use: "free" };
    }
    if (i + 2 >= steps.length) break;
    const later = steps.slice(i + 2).filter((s, k) => k % 2 === 0), reply = steps[i + 1].m;
    for (const p of now) {
      if (!"nbrq".includes(after[p.pinned][1])) continue;
      const won = later.some(s => s.m.to === p.pinned && s.before[s.m.to] === after[p.pinned]) && reply.from !== p.pinned;
      const traded = reply.from === p.pinned && reply.to === p.by && later[0].m.to === p.by && Tactics.VALUE[after[p.pinned][1]] > Tactics.VALUE[after[p.by][1]];
      const old = was.some(q => q.pinned === p.pinned);
      if (!old && p.by === m.to && (won || traded)) return { f: i, sq: p.pinned, use: "make" };
      if (old && won && !victim && p.by !== m.to && Tactics.attacksFrom(after, m.to).includes(p.pinned)) return { f: i, sq: p.pinned, use: "pile" };
    }
  }
  return null;
}

const pools = { fork: [], mate1: [], hang: [], pin: [], back: [] };
// Most-played first, and no more of each kind and level than we could need.
const quota = {};
cands.sort((a, b) => b.pl * b.pop - a.pl * a.pop);
for (const c of cands) {
  const slot = c.k + Math.floor(c.r / 100);
  quota[slot] = (quota[slot] || 0) + 1;
  if (quota[slot] > (c.k === "mate1" ? 40 : 500)) continue;
  const st = replay(c);
  if (!st) { console.log("illegal line", c.id); continue; }
  const rec = { id: c.id, fen: c.fen, mv: c.mv, r: c.r, pl: c.pl, pop: c.pop, k: c.k };
  if (c.k === "fork") {
    rec.f = forkPly(st);
    if (rec.f < 0) continue;
    if (rec.f > 1 && c.r < 1200) continue;          // keep the early ones direct
    rec.piece = st[rec.f].before[st[rec.f].m.from][1];
    rec.king = Tactics.forkTargets(st[rec.f].after, st[rec.f].m.to).some(s => st[rec.f].after[s][1] === "k");
    rec.turn = c.fen.split(" ")[1];
    rec.men = st[0].after.filter(Boolean).length;
    rec.quiet = !st[1].before[st[1].m.to];
  } else if (c.k === "pin") {
    const u = pinUse(st);
    if (!u || u.f > 1 && c.r < 1100) continue;
    Object.assign(rec, u, { pinner: st[u.f].after[Tactics.pins(st[u.f].after, E.other(c.fen.split(" ")[1] === "w" ? "b" : "w")).find(p => p.pinned === u.sq).by][1] });
    rec.men = st[0].after.filter(Boolean).length;
  } else if (c.k === "back") {
    const g = new E.Game(c.fen);
    for (const u of c.mv.split(" ")) g.make(Tactics.findMove(g, u));
    const b = Tactics.backRank(g);
    if (!b) continue;
    rec.by = g.board[b.by][1];
    rec.n = st.length / 2;
    rec.men = st[0].after.filter(Boolean).length;
  } else if (c.k === "mate1") {
    if (st.length !== 2 || !st[1].mate) continue;
  } else {
    const v = st[1].before[st[1].m.to];
    if (!v || !"qrbn".includes(v[1])) continue;
    if (st[1].legalReplies.some(m => m.to === st[1].m.to)) continue;    // it can be recaptured: not simply free
  }
  pools[c.k].push(rec);
}
for (const k in pools) pools[k].sort((a, b) => b.pl * b.pop - a.pl * a.pop);
console.log(Object.keys(pools).map(k => k + " " + pools[k].length).join(", "));

const used = new Set();
const take = (list, n) => { const out = []; for (const p of list) { if (out.length === n) break; if (!used.has(p.id)) { used.add(p.id); out.push(p); } } return out; };
const band = (list, lo, hi) => list.filter(p => p.r >= lo && p.r < hi);

// guided: three gentle knight forks on uncluttered boards
const guided = take(pools.fork.filter(p => p.piece === "n" && p.f === 1 && p.king && p.quiet && p.r < 800 && p.men <= 22), 3)
  .sort((a, b) => a.r - b.r);

let forks = [];
for (let lo = 500; lo < 1900; lo += 100) {
  const b = band(pools.fork, lo, lo + 100);
  forks = forks.concat(take(b.filter(p => p.piece === "n"), 6), take(b.filter(p => p.piece === "q"), 3),
    take(b.filter(p => p.piece === "p"), 2), take(b.filter(p => "rbk".includes(p.piece)), 3));
}
let hang = [], mate = [];
for (let lo = 500; lo < 1700; lo += 100) {
  hang = hang.concat(take(band(pools.hang, lo, lo + 100), 4));
  mate = mate.concat(take(band(pools.mate1, lo, lo + 100), 4));
}

// ---------- pins ----------
const isPin = (use, by) => p => p.use === use && (!by || p.pinner === by);
// guided: one of each use, on open boards; the Archmage (a bishop) does the first pin himself
// guided: one of each use, the least crowded of the easy ones; a bishop makes the first pin
const pinGuided = ["make", "pile", "free"].map(use => take(pools.pin.filter(p => isPin(use, use === "make" ? "b" : "")(p) && p.f === 1)
  .sort((a, b) => a.r - b.r).slice(0, 10).sort((a, b) => a.men - b.men), 1)[0]);
let pinTrials = [];
for (let lo = 500; lo < 1900; lo += 100) {
  const b = band(pools.pin, lo, lo + 100);
  pinTrials = pinTrials.concat(take(b.filter(isPin("make")), 5), take(b.filter(isPin("pile")), 4), take(b.filter(isPin("free")), 4));
}

// ---------- back-rank mates ----------
const backGuided = [1, 1, 2].map(n => take(pools.back.filter(p => p.n === n && p.by === "r" && p.r < (n === 1 ? 700 : 900) && p.men <= 24), 1)[0]);
let backTrials = [];
for (let lo = 400; lo < 1900; lo += 100) {
  const b = band(pools.back, lo, lo + 100);
  backTrials = backTrials.concat(take(b.filter(p => p.n === 1), lo < 1000 ? 5 : 2), take(b.filter(p => p.n === 2), 7), take(b.filter(p => p.n === 3), 3));
}

const byR = (a, b) => a.r - b.r;
const line = p => "    " + JSON.stringify([p.id, p.fen, p.mv, p.r, p.k].concat(p.k === "fork" ? [p.f] : p.k === "pin" ? [p.f, E.sqName(p.sq), p.use] : []));
function write(file, name, what, sets) {
  fs.writeFileSync(path.join(__dirname, "../../js/quests", file),
`"use strict";

/*
 * ${file} — GENERATED by tools/puzzles/select.js; don't edit by hand.
 * Puzzles from the Lichess puzzle database (database.lichess.org), released CC0.
 * ${what}
 */
const ${name} = {
${Object.keys(sets).map(k => `  ${k}: [\n${sets[k].map(line).join(",\n")}\n  ],`).join("\n")}
};

if (typeof module !== "undefined") module.exports = ${name};
`);
}
const ROW = "[id, position, moves (the first is the enemy's), rating, kind";
write("puzzles-forks.js", "PUZZLES_FORKS", ROW + ", which ply is the fork]", { guided, trials: forks.sort(byR), mixed: hang.concat(mate).sort(byR) });
write("puzzles-pins.js", "PUZZLES_PINS", ROW + ", key ply, pinned square, how the pin is used]", { guided: pinGuided, trials: pinTrials.sort(byR) });
write("puzzles-backrank.js", "PUZZLES_BACKRANK", ROW + "]", { guided: backGuided, trials: backTrials.sort(byR) });

const tally = (list, f) => JSON.stringify(list.reduce((o, p) => (o[f(p)] = (o[f(p)] || 0) + 1, o), {}));
console.log("forks", forks.length, tally(forks, p => p.piece), "hang", hang.length, "mate", mate.length);
console.log("pins", pinTrials.length, tally(pinTrials, p => p.use), tally(pinTrials, p => p.pinner), pinTrials[0].r + "-" + pinTrials[pinTrials.length - 1].r);
console.log("back", backTrials.length, tally(backTrials, p => p.n), tally(backTrials, p => p.by), backTrials[0].r + "-" + backTrials[backTrials.length - 1].r);
for (const p of guided.concat(pinGuided, backGuided)) console.log(p.k, p.id, p.r, p.use || p.n || "", p.fen, p.mv);
