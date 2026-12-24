"use strict";

/*
 * mating.js — a lone king against king and queen, king and rook, or two big
 * pieces, solved exactly. Works backwards from every checkmate to learn, for
 * each position, how many moves are left. The enemy king uses it to hold out as
 * long as he can, and the teacher uses it to give hints that are always right.
 *
 * "He" is the lone king; "you" are the side mating him. There are no pawns, so
 * it doesn't matter which army you lead.
 */
const Mating = (() => {

  const E = typeof Engine !== "undefined" ? Engine : require("../engine.js");
  const T = typeof Tactics !== "undefined" ? Tactics : require("./tactics.js");

  const apart = (a, b) => Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a & 7) - (b & 7)));
  const NEAR = [];                      // the squares next to each square
  const RAYS = [];                      // per square: 8 rays of squares; even = straight, odd = diagonal
  for (let s = 0; s < 64; s++) {
    const ray = (dy, dx) => { const out = []; for (let y = (s >> 3) + dy, x = (s & 7) + dx; y >= 0 && y < 8 && x >= 0 && x < 8; y += dy, x += dx) out.push(y * 8 + x); return out; };
    RAYS.push([ray(-1, 0), ray(-1, 1), ray(0, 1), ray(1, 1), ray(1, 0), ray(1, -1), ray(0, -1), ray(-1, -1)]);
    NEAR.push(RAYS[s].filter(r => r.length).map(r => r[0]));
  }
  // direction from a to b along a line, or -1
  const LINE = new Int8Array(4096).fill(-1);
  for (let s = 0; s < 64; s++) RAYS[s].forEach((ray, d) => ray.forEach(t => { LINE[s * 64 + t] = d; }));

  // does a `t` on `from` hit `to`, with other men on p and q?
  function hits(t, from, to, p, q) {
    if (t === "k") return apart(from, to) === 1;
    const d = LINE[from * 64 + to];
    if (d < 0 || t === "r" && d & 1) return false;
    const far = apart(from, to);
    if (p >= 0 && LINE[from * 64 + p] === d && apart(from, p) < far) return false;
    if (q >= 0 && LINE[from * 64 + q] === d && apart(from, q) < far) return false;
    return true;
  }

  // Two of your men move, `t1` and `t2`; with two big pieces your king stays put
  // on `still`. Returns the plies left, his turn (L) and yours (W); -1 = no win.
  const cache = {};
  function solve(t1, t2, still) {
    const name = t1 + t2 + still;
    if (cache[name]) return cache[name];
    const N = 64 * 64 * 64, L = new Int8Array(N).fill(-1), W = new Int8Array(N).fill(-1);
    const legalW = new Uint8Array(N), left = new Int8Array(N);          // left: his replies not yet known to lose
    const king = t1 === "k";
    let layer = [];
    for (let a = 0; a < 64; a++) for (let b = 0; b < 64; b++) {
      if (a === b || a === still || b === still) continue;
      for (let k = 0; k < 64; k++) {
        if (k === a || k === b || k === still || apart(k, king ? a : still) < 2) continue;
        const i = a << 12 | b << 6 | k;
        const check = !king && hits(t1, a, k, b, still) || hits(t2, b, k, a, still);
        legalW[i] = check ? 0 : 1;
        let n = 0, free = false;
        for (const s of NEAR[k]) {
          if (apart(s, king ? a : still) < 2) continue;
          if (s === b) { if (!hits(t1, a, b, -1, still)) free = true; }
          else if (s === a) { if (!hits(t2, b, a, -1, still)) free = true; }
          else if (!(!king && hits(t1, a, s, b, still)) && !hits(t2, b, s, a, still)) n++;
        }
        left[i] = free ? 127 : n;                      // if he can take something, he never loses here
        if (!free && !n && check) { L[i] = 0; layer.push(i); }
      }
    }
    for (let d = 1; layer.length; d += 2) {
      const mine = [];
      for (const i of layer) {
        const a = i >> 12, b = i >> 6 & 63, k = i & 63;
        const back = (t, sq, other, put) => {
          for (let r = 0; r < 8; r++) {
            if (t === "r" && r & 1) continue;
            for (const s of RAYS[sq][r]) {
              if (s === other || s === k || s === still) break;
              const j = put(s);
              if (legalW[j] && W[j] < 0) { W[j] = d; mine.push(j); }
              if (t === "k") break;
            }
          }
        };
        back(t1, a, b, s => s << 12 | b << 6 | k);
        back(t2, b, a, s => a << 12 | s << 6 | k);
      }
      layer = [];
      for (const i of mine) {
        const ab = i & ~63, a = i >> 12, b = i >> 6 & 63;
        for (const s of NEAR[i & 63]) {
          if (s === a || s === b || s === still || apart(s, king ? a : still) < 2) continue;
          const j = ab | s;
          if (left[j] < 127 && --left[j] === 0) { L[j] = d + 1; layer.push(j); }
        }
      }
    }
    return (cache[name] = { L, W });
  }

  // find the table and the place in it for a position; null if it isn't one of ours
  function look(B, me) {
    let k = -1, him = -1;
    const big = [];
    for (let s = 0; s < 64; s++) {
      const p = B[s];
      if (!p) continue;
      if (p[0] !== me) { if (p[1] !== "k") return null; him = s; }
      else if (p[1] === "k") k = s;
      else if (p[1] === "q" || p[1] === "r") big.push([p[1], s]);
      else return null;
    }
    if (big.length === 1) return { t: solve("k", big[0][0], -1), i: k << 12 | big[0][1] << 6 | him };
    if (big.length !== 2) return null;
    big.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return { t: solve(big[0][0], big[1][0], k), i: big[0][1] << 12 | big[1][1] << 6 | him };
  }
  const moves = plies => (plies < 0 ? Infinity : (plies + 1) >> 1);

  // moves until mate with best play: your turn / his turn. Infinity = the win is gone.
  const yours = (B, me) => { const p = look(B, me); return p ? moves(p.t.W[p.i]) : Infinity; };
  const his = (B, me) => { const p = look(B, me); return p ? moves(p.t.L[p.i]) : Infinity; };

  // your quickest move (with two big pieces, the king only helps if he must)
  function best(g) {
    const me = g.turn, all = g.legalMoves(), big = g.board.filter(p => p && p[0] === me).length > 2;
    let win = null, least = Infinity;
    for (const m of all) {
      if (big && g.board[m.from][1] === "k") continue;
      g.make(m);
      const n = his(g.board, me);
      g.undo();
      if (n < least) { least = n; win = m; }
    }
    return win;
  }

  // his most stubborn move: take something if he can, else last as long as possible
  function reply(g) {
    const me = E.other(g.turn);
    let top = -1, out = [];
    for (const m of g.legalMoves()) {
      if (g.board[m.to]) return m;
      g.make(m);
      const n = yours(g.board, me);
      g.undo();
      if (n > top) { top = n; out = []; }
      if (n === top) out.push(m);
    }
    return out[Math.floor(Math.random() * out.length)] || null;
  }

  // every square he could still walk to if you stood still: his "box"
  function box(B, me) {
    const king = B.indexOf(E.other(me) + "k"), A = B.slice(), seen = new Set([king]), todo = [king];
    A[king] = null;                                    // he can't hide behind himself
    while (todo.length) {
      for (const s of NEAR[todo.pop()]) {
        if (seen.has(s) || E.isAttacked(A, s, me)) continue;
        seen.add(s);
        todo.push(s);
      }
    }
    return [...seen];
  }

  // a random start that takes between `lo` and `hi` moves; `men` is "q", "r", "rr" or "qr"
  function start(men, lo, hi, me = "w") {
    const him = E.other(me);
    for (let tries = 0; tries < 20000; tries++) {
      const B = new Array(64).fill(null), used = [];
      const drop = p => { let s; do s = Math.floor(Math.random() * 64); while (B[s]); B[s] = p; used.push(s); };
      // with two big pieces your king waits at home, so one table serves many starts
      if (men.length === 2) { const s = me === "w" ? 62 : 6; B[s] = me + "k"; used.push(s); } else drop(me + "k");
      for (const t of men) drop(me + t);
      drop(him + "k");
      const k = used[used.length - 1];
      if (apart(k, used[0]) < 2 || E.isAttacked(B, k, me)) continue;
      if (used.slice(1, -1).some(s => apart(s, k) < 2)) continue;
      const n = yours(B, me);
      if (n >= lo && n <= hi) return { fen: fenOf(B, me), n };
    }
    return null;
  }
  function fenOf(B, turn) {
    const rows = [];
    for (let r = 0; r < 8; r++) rows.push(B.slice(r * 8, r * 8 + 8).map(p => (p ? (p[0] === "w" ? p[1].toUpperCase() : p[1]) : "1")).join("").replace(/1+/g, m => m.length));
    return `${rows.join("/")} ${turn} - - 0 1`;
  }

  return { yours, his, best, reply, box, start, solve };
})();

if (typeof module !== "undefined") module.exports = Mating;
