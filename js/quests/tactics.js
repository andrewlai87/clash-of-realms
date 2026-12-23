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

  return { VALUE, attacksFrom, defended, forkTargets, findMove, winsMaterial, mirror };
})();

if (typeof module !== "undefined") module.exports = Tactics;
