"use strict";
/*
 * select.js — builds js/quests/puzzles-*.js from the candidates that filter.py
 * pulls out of the Lichess puzzle database (CC0).
 *
 *   python filter.py lichess_db_puzzle.csv.zst cands.json     (needs zstandard)
 *   node threats.js cands.json threats.json                    (about ten minutes; can be split)
 *   node select.js cands.json threats.json...
 *
 * Every line is replayed through our own rules engine, and each puzzle has to
 * show its idea cleanly: a "fork" must really hit two worthwhile targets and
 * then win one of them with the forking piece; a "pin" must really hold a piece
 * in place and win something because of it; a skewer must drive a big piece away and
 * win the one behind; a discovered attack must win something with the hidden piece
 * or behind its check; a sacrifice must be taken, and must be worth it; a back-rank
 * mate must be one; a pawn ending must finish with a queen, a pawn nobody can catch, or a pawn caught.
 */
const fs = require("fs"), path = require("path");
const E = require("../../js/engine.js");
const Tactics = require("../../js/quests/tactics.js");

const read = f => JSON.parse(fs.readFileSync(f, "utf8"));
const cands = read(process.argv[2]).filter(c => c.k !== "threat");
const threats = [].concat(...process.argv.slice(3).map(read));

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

// Which move is the skewer, and what is it really after? { f: ply, sq }
function skewerUse(steps) {
  for (let i = 1; i + 2 < steps.length; i += 2) {
    const by = steps[i].m.to, next = steps[i + 2].m;
    const s = Tactics.skewers(steps[i].after, by).find(s => steps[i + 1].m.from === s.front && next.from === by && next.to === s.behind);
    if (s) return { f: i, sq: s.behind, king: steps[i].after[s.front][1] === "k" };
  }
  return null;
}

// What does a discovered attack win? { f: ply, sq: what the hidden piece hits, use }
//   attack: the hidden piece takes its target.
//   check: it hits the king, so the piece that moved is free to take what it likes.
function revealUse(steps) {
  const big = v => v && "nbrq".includes(v[1]);
  for (let i = 1; i < steps.length; i += 2) {
    const { m, before, after } = steps[i], next = steps[i + 2];
    for (const r of Tactics.reveals(after, m.from, m.to)) {
      if (after[r.target][1] === "k") {
        if (next && next.m.from === m.to && big(next.before[next.m.to])) return { f: i, sq: r.target, use: "check" };
      } else if (next && next.m.from === r.by && next.m.to === r.target && big(next.before[r.target])) return { f: i, sq: r.target, use: "attack" };
    }
  }
  return null;
}

// Is the first move a real sacrifice that pays off? { use: "mate" | "win" }
function giftUse(steps) {
  const { m, before } = steps[1], me = before[m.from], v = before[m.to];
  if ("pk".includes(me[1]) || Tactics.VALUE[me[1]] - (v ? Tactics.VALUE[v[1]] : 0) < 2 || steps[2].m.to !== m.to) return null;
  const end = steps[steps.length - 1];
  if (end.mate) return { use: "mate" };
  const worth = B => B.reduce((t, p) => t + (p && p[1] !== "k" ? (p[0] === me[0] ? 1 : -1) * Tactics.VALUE[p[1]] : 0), 0);
  return worth(end.after) - worth(before) >= 2 ? { use: "win" } : null;
}

// How is a pawn ending won? { use, sq: where the pawn that matters ends up }
//   run: a pawn races home.   lead: the king goes first, then a pawn gets home.
//   catch: the king hunts down a pawn that was running (or has just queened).
function pawnUse(steps) {
  const me = steps[1].before[steps[1].m.from][0], them = E.other(me);
  const first = steps[1].before[steps[1].m.from][1], end = steps[steps.length - 1], B = end.after;
  const home = Tactics.runner(B, me, them);
  const queened = end.m.promo ? end.m.to : -1;
  if (queened >= 0 && E.isAttacked(B, queened, them)) return null;
  if (first === "p" && (queened >= 0 || home)) return { use: "run", sq: queened >= 0 ? queened : home.from };
  const racing = steps.some((x, i) => i % 2 === 0 && x.m.promo);                    // their pawn queened on the way
  if (first === "k" && !racing && !steps[1].before[steps[1].m.to] && (queened >= 0 || home)) return { use: "lead", sq: queened >= 0 ? queened : home.from };
  const v = end.before[end.m.to];
  if (first === "k" && v && B[end.m.to][1] === "k") {
    const far = them === "w" ? end.m.to >> 3 <= 3 : end.m.to >> 3 >= 4;       // it had got across the middle
    if (v[1] !== "p" || far) return { use: "catch", sq: end.m.to };
  }
  return null;
}

const pools = { fork: [], mate1: [], hang: [], pin: [], back: [], pawn: [], skewer: [], reveal: [], gift: [] };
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
  } else if (c.k === "pawn") {
    const u = pawnUse(st);
    if (!u) continue;
    Object.assign(rec, u, { turn: c.fen.split(" ")[1], n: st.length / 2, men: st[0].after.filter(Boolean).length });
  } else if (c.k === "skewer" || c.k === "reveal") {
    const u = (c.k === "skewer" ? skewerUse : revealUse)(st);
    if (!u || u.f > 1 && c.r < 1100) continue;
    Object.assign(rec, u, { piece: st[u.f].after[st[u.f].m.to][1], quiet: !st[1].before[st[1].m.to], turn: c.fen.split(" ")[1], men: st[0].after.filter(Boolean).length });
  } else if (c.k === "gift") {
    const u = giftUse(st);
    if (!u) continue;
    Object.assign(rec, u, { piece: st[1].before[st[1].m.from][1], n: st.length / 2, men: st[0].after.filter(Boolean).length });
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

// ---------- pawn endings ----------
const pawnGuided = ["run", "lead", "catch"].map(use => take(pools.pawn.filter(p => p.use === use && p.turn === "b" && (use === "lead" ? p.men <= 8 && /q$/.test(p.mv) : p.n <= 3))
  .sort((a, b) => a.r - b.r).slice(0, use === "lead" ? 1 : 12).sort((a, b) => a.men - b.men), 1)[0]);
let pawnTrials = [];
for (let lo = 500; lo < 1900; lo += 100) {
  const b = band(pools.pawn, lo, lo + 100), of = use => b.filter(p => p.use === use);
  pawnTrials = pawnTrials.concat(take(of("run"), 5), take(of("lead"), 4), take(of("catch"), 4));
}

// ---------- threats ----------
// The rating is for the mate the enemy missed out on; stopping it is harder with fewer ways to do it.
for (const t of threats) { t.id += "t"; t.r += t.use === "mate" ? (t.good.length < 3 ? 100 : 0) : -150; }
threats.sort((a, b) => a.cost - b.cost || a.men - b.men);
const prizes = (g, but) => g.legalMoves().filter(m => g.board[m.to] && Tactics.VALUE[g.board[m.to][1]] >= 3 && Tactics.winsMaterial(g, m) && m.to !== but);
for (const t of threats) {
  const g = new E.Game(t.fen), [a, b] = t.mv.split(" ");
  const to = E.sqIndex(t.t.slice(2));
  t.busy = t.use === "piece" && prizes(g, -1).some(m => m.to === to);          // it was hanging already
  g.make(Tactics.findMove(g, a));
  if (!t.good.includes(b) || !t.good.every(u => Tactics.findMove(g, u))) throw new Error("bad threat " + t.id);
  if (t.use === "piece") {                          // one thing under attack at a time
    const them = E.other(g.turn);
    for (let sq = 0; sq < 64; sq++) {
      const v = g.board[sq];
      if (!v || v[0] === them || sq === to || Tactics.VALUE[v[1]] < 3 || v[1] === "k") continue;
      for (let by = 0; by < 64; by++) if (g.board[by] && g.board[by][0] === them && Tactics.attacksFrom(g.board, by).includes(sq) &&
        (Tactics.VALUE[v[1]] > Tactics.VALUE[g.board[by][1]] || !Tactics.defended(g.board, sq, by))) t.busy = true;
    }
  }
}
threats.splice(0, threats.length, ...threats.filter(t => !t.busy));
// guided, picked by hand: a rook hits a bishop; the classic queen raid on the castled king; a knight's mate
const threatGuided = ["2sNrTt", "2Nsmzt", "39Eekt"].map(id => take(threats.filter(p => p.id === id), 1)[0]);
let threatTrials = [];
for (let lo = 300; lo < 2000; lo += 100) {
  const b = band(threats, lo, lo + 100);
  threatTrials = threatTrials.concat(take(b.filter(p => p.use === "mate"), 9), take(b.filter(p => p.use === "piece"), 6));
}

// ---------- skewers, discovered attacks, sacrifices ----------
const pickBands = (pool, wants) => { let out = []; for (let lo = 500; lo < 1900; lo += 100) for (const [f, n] of wants) out = out.concat(take(band(pool, lo, lo + 100).filter(f), n)); return out; };
const easiest = (pool, f, n = 12) => take(pool.filter(p => !used.has(p.id) && f(p)).sort((a, b) => a.r - b.r).slice(0, n).sort((a, b) => a.men - b.men), 1)[0];
const skewerGuided = [p => p.piece === "q" && p.king, p => p.piece === "r" && p.king, p => p.piece === "b"].map(f => easiest(pools.skewer, p => p.f === 1 && p.quiet && p.men >= 8 && f(p)));
const skewerTrials = pickBands(pools.skewer, [[p => p.piece === "r", 5], [p => p.piece === "b", 4], [p => p.piece === "q", 4]]);
const revealGuided = [["check", "n", true], ["attack", "", true], ["check", "b", false]].map(([use, piece, quiet]) => easiest(pools.reveal, p => p.f === 1 && p.use === use && p.quiet === quiet && p.piece !== "k" && (!piece || p.piece === piece) && p.men >= 12 && p.men <= 26));
const revealTrials = pickBands(pools.reveal, [[p => p.use === "check", 7], [p => p.use === "attack", 6]]);
const giftGuided = [["q", "mate", 2], ["r", "mate", 2], ["", "win", 3]].map(([piece, use, n]) => easiest(pools.gift, p => p.n === n && p.use === use && (!piece || p.piece === piece)));
const giftTrials = pickBands(pools.gift, [[p => p.use === "mate" && p.n === 2, 6], [p => p.use === "win", 5], [p => p.use === "mate" && p.n === 3, 2]]);

const byR = (a, b) => a.r - b.r;
const line = p => "    " + JSON.stringify([p.id, p.fen, p.mv, p.r, p.k].concat(p.k === "fork" ? [p.f] : p.k === "pin" ? [p.f, E.sqName(p.sq), p.use]
  : p.k === "skewer" ? [p.f, E.sqName(p.sq)] : p.k === "reveal" ? [p.f, E.sqName(p.sq), p.use] : p.k === "gift" ? [1, null, p.use]
  : p.k === "pawn" ? [null, null, p.use] : p.k === "threat" ? [null, null, p.use, p.t, p.good.join(" ")] : []));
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
write("puzzles-pawns.js", "PUZZLES_PAWNS", ROW + ", -, -, how the ending is won]", { guided: pawnGuided, trials: pawnTrials.sort(byR) });
write("puzzles-skewers.js", "PUZZLES_SKEWERS", ROW + ", key ply, the piece behind]", { guided: skewerGuided, trials: skewerTrials.sort(byR) });
write("puzzles-reveals.js", "PUZZLES_REVEALS", ROW + ", key ply, what the hidden piece hits, what that wins]", { guided: revealGuided, trials: revealTrials.sort(byR) });
write("puzzles-gifts.js", "PUZZLES_GIFTS", ROW + ", key ply, -, what the sacrifice wins]", { guided: giftGuided, trials: giftTrials.sort(byR) });
write("puzzles-threats.js", "PUZZLES_THREATS", ROW + ", -, -, what's at stake, the enemy's threat, every reply that stops it]", { guided: threatGuided, trials: threatTrials.sort(byR) });

const tally = (list, f) => JSON.stringify(list.reduce((o, p) => (o[f(p)] = (o[f(p)] || 0) + 1, o), {}));
console.log("forks", forks.length, tally(forks, p => p.piece), "hang", hang.length, "mate", mate.length);
console.log("pins", pinTrials.length, tally(pinTrials, p => p.use), tally(pinTrials, p => p.pinner), pinTrials[0].r + "-" + pinTrials[pinTrials.length - 1].r);
console.log("back", backTrials.length, tally(backTrials, p => p.n), tally(backTrials, p => p.by), backTrials[0].r + "-" + backTrials[backTrials.length - 1].r);
for (const [name, list] of [["pawns", pawnTrials], ["threats", threatTrials], ["skewers", skewerTrials], ["reveals", revealTrials], ["gifts", giftTrials]]) console.log(name, list.length, tally(list, p => p.use || p.piece), tally(list, p => Math.floor(p.r / 200) * 200));
for (const p of guided.concat(pinGuided, backGuided, pawnGuided, threatGuided, skewerGuided, revealGuided, giftGuided)) console.log(p.k, p.id, p.r, p.use || p.n || "", p.fen, p.mv);
