"use strict";
/*
 * threats.js — makes "spot the threat" puzzles for the defense realm.
 *
 *   node threats.js cands.json out.json [part parts [lowest highest rating]]
 *
 * A "mate in 1" puzzle starts with somebody's blunder. Step back one move and
 * you have a real game where a player was about to miss a threat. We keep the
 * positions where the enemy truly threatens mate (or to win a piece), rebuild
 * the enemy move that made the threat, and search every reply to learn which
 * ones hold. All of those count as right answers.
 */
const fs = require("fs");
global.performance = global.performance || require("perf_hooks").performance;
const E = require("../../js/engine.js"), T = require("../../js/quests/tactics.js"), AI = require("../../js/ai.js");
const [, , inFile, outFile, part = "0", parts = "1", lo = "0", hi = "3000"] = process.argv;
const MATE = 90000, uci = m => E.sqName(m.from) + E.sqName(m.to) + (m.promo || "");

const seenAt = {};
const cands = JSON.parse(fs.readFileSync(inFile, "utf8")).filter(c => c.k === "threat" && c.r >= +lo && c.r < +hi)
  .sort((a, b) => b.pl * b.pop - a.pl * a.pop)
  .filter((c, i) => i % +parts === +part);

const flip = fen => { const f = fen.split(" "); f[1] = f[1] === "w" ? "b" : "w"; f[3] = "-"; return f.join(" "); };
const mates = g => g.legalMoves().filter(m => { g.make(m); const r = g.status().reason; g.undo(); return r === "checkmate"; });
function place(B) {
  let s = "";
  for (let r = 0; r < 8; r++) {
    let e = 0;
    for (let c = 0; c < 8; c++) { const p = B[r * 8 + c]; if (!p) { e++; continue; } if (e) s += e; e = 0; s += p[0] === "w" ? p[1].toUpperCase() : p[1]; }
    if (e) s += e;
    if (r < 7) s += "/";
  }
  return s;
}

// The enemy move that just created the threat: the attacker (or a helper)
// slid in from somewhere it could have been, and before that there was no threat.
function lastMove(fen, threat, isThreat) {
  const f = fen.split(" "), me = f[1], them = E.other(me), B = new E.Game(fen).board, out = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = B[sq];
    if (!p || p[0] !== them || p[1] === "k" || p[1] === "r" && f[2] !== "-") continue;
    let from;
    if (p[1] === "p") {
      const d = them === "w" ? 8 : -8, home = them === "w" ? 6 : 1, one = sq + d;
      from = [];
      if (one >> 3 >= 1 && one >> 3 <= 6 && !B[one] && (one >> 3) !== (them === "w" ? 7 : 0)) from.push(one);
    } else from = T.attacksFrom(B, sq).filter(s => !B[s]);
    for (const s of from) {
      const A = B.slice(); A[s] = p; A[sq] = null;
      const pre = new E.Game([place(A), them, f[2], "-", "0", f[5]].join(" "));
      if (pre.inCheck(me) || pre.inCheck(them)) continue;
      const m = T.findMove(pre, E.sqName(s) + E.sqName(sq));
      if (!m || isThreat(pre)) continue;
      const r = Math.abs((s >> 3) - (sq >> 3)), c = Math.abs((s & 7) - (sq & 7));
      // most natural: the attacker itself, coming from a safe square, moving forward
      const fwd = them === "w" ? (s >> 3) - (sq >> 3) : (sq >> 3) - (s >> 3);
      const cost = (sq === threat.from ? 0 : 4) + (E.isAttacked(A, s, me) ? 5 : 0) + (fwd > 0 ? 0 : 2) + (Math.max(r, c) > 5 ? 1 : 0);
      out.push({ cost, fen: [place(A), them, f[2], "-", "0", f[5]].join(" "), mv: uci(m), by: sq });
    }
  }
  return out.sort((a, b) => a.cost - b.cost)[0] || null;
}

const out = [], t0 = Date.now(), why = {};
const no = r => { why[r] = (why[r] || 0) + 1; };
const LIMIT = 52000;
for (const c of cands) {
  if (Date.now() - t0 > LIMIT) { no("out of time"); break; }
  const slot = Math.floor(c.r / 100) + (c.th.includes("mateIn1") ? "m" : "p");
  if ((seenAt[slot] || 0) >= 4) continue;                        // enough of these from this part
  const f = c.fen.split(" ");
  if (f[3] !== "-") continue;
  const g = new E.Game(c.fen);
  if (g.inCheck() || mates(g).length) { no("busy"); continue; }
  const n = new E.Game(flip(c.fen));
  let use, threat;
  const M = mates(n);
  if (M.length) {
    use = "mate";
    threat = M.find(m => uci(m) === c.mv.split(" ")[1]) || M[0];
  } else if (!c.th.includes("mateIn1")) {
    use = "piece";
    threat = T.findMove(n, c.mv.split(" ")[1]);
    const v = threat && n.board[threat.to];
    if (!v || !"nbrq".includes(v[1]) || !T.winsMaterial(n, threat)) { no("no threat"); continue; }
  } else { no("no threat"); continue; }

  const legal = g.legalMoves();
  if (legal.length < 12) { no("few moves"); continue; }
  if (use === "mate") {
    const safe = legal.filter(m => { g.make(m); const bad = mates(g).length; g.undo(); return !bad; });
    if (!safe.length || safe.length > 6) { no("too easy or lost"); continue; }
  }
  // two looks: a quick one to throw out the unsuitable, then a deep one
  let ok = null;
  for (const depth of [3, 5]) {
    if (depth === 5 && g.board.filter(Boolean).length > 26) { no("crowded"); ok = null; break; }
    const R = AI.rate(g, depth).sort((a, b) => b.s - a.s), best = R[0].s;
    const now = (f[1] === "w" ? 1 : -1) * AI.evaluate(g);
    ok = null;
    if (best < -250 || Math.abs(best) > MATE) { no("lost anyway"); break; }
    if (best - now > 350) { no("really an attack"); break; }      // better taught elsewhere
    if (R.some(x => best - x.s > 170 && best - x.s < 260)) { no("unclear"); break; }
    const good = R.filter(x => best - x.s <= 170);
    if (good.length > (use === "mate" ? 5 : 9) || good.length > legal.length * 0.4) { no("too easy"); break; }
    ok = { good, best };
  }
  if (!ok) continue;
  const isThreat = use === "mate" ? pre => mates(pre).length > 0
    : pre => { const m = T.findMove(pre, uci(threat)); return !!m && T.winsMaterial(pre, m); };
  const last = lastMove(c.fen, threat, isThreat);
  if (!last) { no("no lead-in"); continue; }
  seenAt[slot] = (seenAt[slot] || 0) + 1;
  out.push({ id: c.id, fen: last.fen, mv: last.mv + " " + uci(ok.good[0].m), k: "threat", use, r: c.r, t: uci(threat), good: ok.good.map(x => uci(x.m)),
    n: legal.length, men: g.board.filter(Boolean).length, cost: last.cost, by: last.by === threat.from });
}
fs.writeFileSync(outFile, JSON.stringify(out));
console.log(part, "kept", out.length, "of", cands.length, JSON.stringify(why), Math.round((Date.now() - t0) / 1000) + "s");
