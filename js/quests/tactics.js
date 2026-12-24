"use strict";

/*
 * tactics.js — small, exact helpers for spotting tactical patterns on a
 * board array (see engine.js for the board format). Pure logic, no drawing.
 */
const Tactics = (() => {

  const E = typeof Engine !== "undefined" ? Engine : require("../engine.js");
  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

  // squares attacked by the piece standing on `sq`
  function attacksFrom(B, sq) {
    const p = B[sq], out = [];
    if (!p) return out;
    const r = sq >> 3, c = sq & 7, t = p[1];
    const on = (y, x) => y >= 0 && y < 8 && x >= 0 && x < 8;
    if (t === "p") {
      const y = r + (p[0] === "w" ? -1 : 1);
      for (const x of [c - 1, c + 1]) if (on(y, x)) out.push(y * 8 + x);
      return out;
    }
    const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]], orth = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    if (t === "n" || t === "k") {
      const D = t === "k" ? diag.concat(orth) : [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
      for (const [dy, dx] of D) if (on(r + dy, c + dx)) out.push((r + dy) * 8 + c + dx);
      return out;
    }
    for (const [dy, dx] of t === "b" ? diag : t === "r" ? orth : diag.concat(orth)) {
      let y = r + dy, x = c + dx;
      while (on(y, x)) {
        out.push(y * 8 + x);
        if (B[y * 8 + x]) break;
        y += dy; x += dx;
      }
    }
    return out;
  }

  // Would `sq`'s owner be able to take back on it?
  function defended(B, sq, attackerSq) {
    const b = B.slice(), owner = B[sq][0];
    b[sq] = B[attackerSq]; b[attackerSq] = null;       // picture the capture, so x-rays count
    return E.isAttacked(b, sq, owner);
  }

  // The targets a piece truly threatens: the king, anything worth more than
  // itself, and anything (other than a pawn) left undefended.
  function forkTargets(B, sq) {
    const me = B[sq];
    if (!me) return [];
    return attacksFrom(B, sq).filter(t => {
      const v = B[t];
      if (!v || v[0] === me[0]) return false;
      if (v[1] === "k") return true;
      if (v[1] === "p") return false;
      return VALUE[v[1]] > VALUE[me[1]] || !defended(B, t, sq);
    });
  }

  // Every pin against `color`: a rook, bishop or queen looks through `pinned`
  // at the king (absolute: moving is illegal) or at something worth more.
  function pins(B, color) {
    const out = [];
    for (let by = 0; by < 64; by++) {
      const a = B[by];
      if (!a || a[0] === color || !"brq".includes(a[1])) continue;
      for (const [dy, dx] of [[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
        if (a[1] === "b" && !(dy && dx) || a[1] === "r" && dy && dx) continue;
        let y = (by >> 3) + dy, x = (by & 7) + dx, pinned = -1;
        for (; y >= 0 && y < 8 && x >= 0 && x < 8; y += dy, x += dx) {
          const sq = y * 8 + x, p = B[sq];
          if (!p) continue;
          if (p[0] !== color) break;
          if (pinned < 0) { if (p[1] === "k") break; pinned = sq; continue; }
          const absolute = p[1] === "k";
          if (absolute || VALUE[p[1]] > VALUE[B[pinned][1]] && VALUE[p[1]] > VALUE[a[1]]) out.push({ by, pinned, behind: sq, absolute });
          break;
        }
      }
    }
    return out;
  }

  const RAYS = { b: [[-1, -1], [-1, 1], [1, -1], [1, 1]], r: [[-1, 0], [1, 0], [0, -1], [0, 1]] };
  RAYS.q = RAYS.b.concat(RAYS.r);

  // the pieces met along each line of the rook, bishop or queen on `by`, nearest first
  function lines(B, by) {
    return (B[by] && RAYS[B[by][1]] || []).map(([dy, dx]) => {
      const out = [];
      for (let y = (by >> 3) + dy, x = (by & 7) + dx; y >= 0 && y < 8 && x >= 0 && x < 8; y += dy, x += dx) if (B[y * 8 + x]) out.push(y * 8 + x);
      return out;
    });
  }

  // A skewer is a pin turned round: the big piece is in front, and when it steps
  // aside, the one behind is lost. Every skewer by the piece on `by`.
  function skewers(B, by) {
    const out = [];
    for (const [front, behind] of lines(B, by)) {
      if (behind === undefined || B[front][0] === B[by][0] || B[behind][0] === B[by][0]) continue;
      const f = B[front][1], b = B[behind][1];
      if (b === "p" || b === "k" || VALUE[f] <= VALUE[b] || !(f === "k" || VALUE[f] > VALUE[B[by][1]] || !defended(B, front, by))) continue;
      out.push({ by, front, behind });
    }
    return out;
  }

  // A discovered attack: something stepped off `from` (to `to`), and the piece
  // hidden behind it now hits an enemy. Returns [{ by, target }].
  function reveals(B, from, to) {
    const me = B[to][0], out = [];
    for (let by = 0; by < 64; by++) {
      if (!B[by] || B[by][0] !== me || by === to || !RAYS[B[by][1]]) continue;
      for (const [target] of lines(B, by)) {
        if (target === undefined || B[target][0] === me || B[target][1] === "p") continue;
        // is `from` on the way?
        const dy = (target >> 3) - (by >> 3), dx = (target & 7) - (by & 7), n = Math.max(Math.abs(dy), Math.abs(dx));
        for (let i = 1; i < n; i++) if (by + (dy / n) * i * 8 + (dx / n) * i === from) out.push({ by, target });
      }
    }
    return out;
  }

  // A back-rank mate: the king is checked along his own home row, and his own
  // men block the way out. Returns { king, by, walls } or null.
  function backRank(game) {
    const B = game.board, c = game.turn, king = game.kingSq(c), row = c === "w" ? 7 : 0;
    if (king >> 3 !== row || game.status().reason !== "checkmate") return null;
    const walls = wallsOf(B, king);
    for (let by = row * 8; by < row * 8 + 8; by++) {
      const p = B[by];
      if (p && p[0] !== c && "rq".includes(p[1]) && attacksFrom(B, by).includes(king)) return walls.length >= 2 ? { king, by, walls } : null;
    }
    return null;
  }

  // the king's own men standing on the squares in front of him
  function wallsOf(B, king) {
    const c = B[king][0], y = (king >> 3) + (c === "w" ? -1 : 1), out = [];
    if (y < 0 || y > 7) return out;
    for (let x = Math.max(0, (king & 7) - 1); x <= Math.min(7, (king & 7) + 1); x++) if (B[y * 8 + x] && B[y * 8 + x][0] === c) out.push(y * 8 + x);
    return out;
  }

  // A pawn of `me` that nobody can stop, once `turn` has moved: { from, to, steps }.
  // Kings and pawns only. This is "the rule of the square", counted out exactly.
  function runner(B, me, turn) {
    const them = E.other(me), up = me === "w" ? -8 : 8, king = B.indexOf(them + "k");
    let best = null;
    for (let sq = 0; sq < 64; sq++) {
      if (B[sq] !== me + "p") continue;
      const goal = (me === "w" ? 0 : 56) + (sq & 7), rows = Math.abs((goal >> 3) - (sq >> 3));
      const steps = rows - (rows === 6 ? 1 : 0);
      let clear = true;
      for (let s = sq + up; s >= 0 && s < 64; s += up) {
        if (B[s]) clear = false;
        for (const x of [(s & 7) - 1, (s & 7) + 1]) if (x >= 0 && x < 8 && B[(s >> 3) * 8 + x] === them + "p") clear = false;
      }
      if (!clear) continue;
      const walk = Math.max(Math.abs((king >> 3) - (goal >> 3)), Math.abs((king & 7) - (goal & 7)));
      if (walk - (turn === them ? 1 : 0) <= steps) continue;
      if (E.isAttacked(B, sq, them)) continue;
      if (!best || steps < best.steps) best = { from: sq, to: goal, steps };
    }
    return best;
  }

  // "e2e4" / "e7e8q" → the matching legal move
  function findMove(game, uci) {
    const from = E.sqIndex(uci.slice(0, 2)), to = E.sqIndex(uci.slice(2, 4)), promo = uci[4] || null;
    return game.legalMoves().find(m => m.from === from && m.to === to && (m.promo || null) === promo) || null;
  }

  // Does this capture win material outright (free piece, or a bigger one)?
  function winsMaterial(game, move) {
    const v = game.board[move.to];
    if (!v) return false;
    const me = game.board[move.from];
    return VALUE[v[1]] > VALUE[me[1]] || !defended(game.board, move.to, move.from);
  }

  // Swap the two armies (and turn the board to match), so the same position can
  // be led from the other side. Returns { fen, moves }.
  function mirror(fen, moves) {
    const [place, turn, castle, ep, half, full] = fen.split(" ");
    const swap = t => t.replace(/[a-z]/gi, c => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()));
    const rank = t => t.replace(/([a-h])([1-8])/g, (_, f, r) => f + (9 - +r));
    return {
      fen: [swap(place.split("/").reverse().join("/")), turn === "w" ? "b" : "w", castle === "-" ? "-" : swap(castle), rank(ep), half, full].join(" "),
      moves: rank(moves),
    };
  }

  return { VALUE, attacksFrom, defended, forkTargets, pins, skewers, reveals, backRank, wallsOf, runner, findMove, winsMaterial, mirror };
})();

if (typeof module !== "undefined") module.exports = Tactics;
