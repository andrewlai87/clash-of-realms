"use strict";

/*
 * advice.js — why is that a good move? Given a position and the move the
 * advisors chose, finds what it really does and returns { clue, reason }:
 * a nudge that doesn't give the move away, and the reason once it is shown.
 * Everything said is checked on the board first. When nothing special is
 * going on, it says so. Pure logic, no drawing.
 */
const Advice = (() => {

  const inNode = typeof module !== "undefined";
  const E = inNode ? require("./engine.js") : Engine;
  const T = inNode ? require("./quests/tactics.js") : Tactics;
  const NAMES = inNode ? null : Pieces.NAMES;
  const V = T.VALUE;
  const nameOf = p => (NAMES ? NAMES[p] : p);
  const HOME = { w: 7, b: 0 };
  const MIDDLE = [27, 28, 35, 36];                    // d5 e5 d4 e4
  const row = sq => sq >> 3, col = sq => sq & 7;

  // ---------- counting ----------

  // What `side` wins by starting to take on `sq`, if both sides take back
  // sensibly. 0 when it's better left alone. The cheapest piece usually goes first, but not always:
  // it may be holding a line shut, so the others are tried too.
  function exchange(B, sq, side) {
    if (!B[sq] || B[sq][0] === side) return 0;
    const foe = E.other(side);
    const takers = [];
    for (let i = 0; i < 64; i++) if (B[i] && B[i][0] === side && T.attacksFrom(B, i).includes(sq)) takers.push(i);
    takers.sort((a, b) => V[B[a][1]] - V[B[b][1]]);
    let best = 0;
    for (const from of takers) {
      const b = B.slice();
      b[sq] = b[from]; b[from] = null;
      if (E.isAttacked(b, b.indexOf(side + "k"), foe)) continue;       // pinned, or a king stepping into danger
      let won = V[B[sq][1]];
      if (b[sq][1] === "p" && row(sq) === HOME[foe]) { b[sq] = side + "q"; won += V.q - V.p; }      // it takes, and becomes a queen
      best = Math.max(best, won - exchange(b, sq, foe));
      if (best >= won) break;                                          // it can't get better than that
    }
    return best;
  }

  // could the piece on `from` really move to `to`, or is it pinned to its king?
  function free(B, from, to) {
    const b = B.slice(), me = B[from][0];
    b[to] = b[from]; b[from] = null;
    return !E.isAttacked(b, b.indexOf(me + "k"), E.other(me));
  }

  // the pieces that the one on `sq` attacks at the same time, and could really go on to take
  const forked = (B, sq) => T.forkTargets(B, sq).filter(t => B[t][1] === "k" || free(B, sq, t));

  // can `side`, if it were to move, give checkmate at once?
  function matesNow(game, side) {
    const g = Object.assign(new E.Game(), { board: game.board.slice(), turn: side, castling: { ...game.castling }, ep: side === game.turn ? game.ep : -1, halfmove: 0, history: [] });
    return g.legalMoves().some(m => { g.make(m); const over = g.inCheck() && !g.legalMoves().length; g.undo(); return over; });
  }

  // a pawn no enemy pawn can stop
  function passed(B, sq) {
    const me = B[sq][0], up = me === "w" ? -1 : 1, foe = E.other(me) + "p";
    for (let y = row(sq) + up; y >= 0 && y < 8; y += up)
      for (let x = Math.max(0, col(sq) - 1); x <= Math.min(7, col(sq) + 1); x++) if (B[y * 8 + x] === foe) return false;
    return true;
  }

  const toMiddle = sq => Math.max(Math.abs(row(sq) - 3.5), Math.abs(col(sq) - 3.5));

  // ---------- the reasons, most important first ----------

  function explain(game, move) {
    const B = game.board, me = game.turn, foe = E.other(me), piece = B[move.from], kind = piece[1];
    const g = Object.assign(new E.Game(), { board: B.slice(), turn: me, castling: { ...game.castling }, ep: game.ep, halfmove: game.halfmove, fullmove: game.fullmove, history: [] });
    const victim = g.make(move).captured, A = g.board, to = move.to;
    const check = g.inCheck(), safe = !exchange(A, to, foe);
    const say = (why, clue, reason) => ({ why, clue, reason });
    const called = p => (p === "bq" ? "" : "the ") + nameOf(p);       // Nyx is her name
    const the = sq => called(A[sq]);

    // --- the end is near
    const replies = g.legalMoves();
    if (check && !replies.length) return say("mate", "You can win right now! Look at every check.", "That's checkmate!");
    if (game.inCheck()) {
      return say("escape", "Your king is in check! You can run, block, or take the attacker.",
        kind === "k" ? (victim ? `Your king takes ${called(victim)} and gets out of check.` : "Your king gets away from the check.") : victim ? "That takes the piece that was giving check." : "That blocks the check.");
    }
    if (check && replies.every(r => { g.make(r); const m = matesNow(g, me); g.undo(); return m; }))
      return say("mate2", "Checkmate is very close! Which check leaves their king nowhere to run?", "Whatever they do, you can checkmate them on your next move.");
    if (matesNow(game, foe) && !matesNow(g, foe)) return say("stopmate", "Careful! They're about to checkmate you. How can you stop it?", "They were threatening checkmate, and this stops it.");
    if (move.promo) return say("promote", "One of your pawns is one step from something great.", `Your pawn turns into ${called(me + move.promo)}!`);

    // --- winning something
    if (victim) {
      const spot = move.flags === "ep" ? -1 : to, v = V[victim[1]], net = v - exchange(A, to, foe);
      const what = called(victim), thing = victim[1] === "p" ? "pawns" : "pieces";
      if (spot < 0) return say("ep", "There's a special pawn capture here. It only works right away!", "That's called en passant. You can only do it on the very next move.");
      if (net === v) {
        if (!T.defended(B, to, move.from)) return say("free", `One of the enemy ${thing} has no guard. Can you find it?`, `Nothing is guarding ${what}, so it's free!`);
        return say("free", `You can take one of the enemy ${thing} safely. Can you find it?`, "They can't safely take back.");
      }
      if (v > V[kind]) return say("bigger", "One of your pieces can take something worth more than itself.", `Even if they take back, ${what} is worth more than your ${nameOf(piece)}.`);
      if (net > 0) return say("count", "Find an enemy piece under attack. If you both keep taking there, who comes out ahead?", "Even if you both keep taking there, you come out ahead.");
      if (net === 0) return say("trade", "Look for a fair trade.", "It's an even trade: both sides lose the same amount.");
      return say("risky", "There's a surprising move here. Look at checks, captures and threats.", "It looks risky, but your advisors think it's your best try.");
    }

    // --- tricks from the quests
    if (safe) {
      const prongs = forked(A, to);
      if (prongs.length > 1) return say("fork", "One of your pieces can attack two things at once. That's a fork!", `That's a fork! It attacks ${the(prongs[0])} and ${the(prongs[1])} at the same time.`);
      const skewer = T.skewers(A, to).find(s => {
        // is the one behind really lost? A king in front has to move: wherever he goes, he mustn't still be guarding it
        if (A[s.front][1] === "k") return replies.filter(r => r.from === s.front).every(r => { g.make(r); const won = r.to !== s.behind && exchange(g.board, s.behind, me) > 0; g.undo(); return won; });
        const b = A.slice();
        b[s.front] = null;
        return exchange(b, s.behind, me) > 0;
      });
      if (skewer) return say("skewer", "Two enemy pieces are standing in a line, with the big one in front.", `That's a skewer! When ${the(skewer.front)} moves away, you can take ${the(skewer.behind)}.`);
      const hidden = T.reveals(A, move.from, to).find(r => A[r.target][1] === "k" || exchange(A, r.target, me) > 0 && free(A, r.by, r.target));
      if (hidden) return say("reveal", "One of your pieces is in another one's way. What happens when it moves?", `That's a discovered attack! Now your ${nameOf(A[hidden.by])} is attacking ${the(hidden.target)}.`);
      const pin = T.pins(A, foe).find(p => p.by === to && A[p.pinned][1] !== "p");
      if (pin) {
        // only the king really nails it down. In front of anything else it may leave, so look at every way it could
        const [front, back] = [the(pin.pinned), the(pin.behind)], cap = s => s[0].toUpperCase() + s.slice(1);
        const inLine = sq => Math.abs(row(sq) - row(to)) * Math.abs(col(pin.behind) - col(to)) === Math.abs(col(sq) - col(to)) * Math.abs(row(pin.behind) - row(to)) && (row(sq) - row(to)) * (row(pin.behind) - row(to)) >= 0 && (col(sq) - col(to)) * (col(pin.behind) - col(to)) >= 0;
        const aside = replies.filter(r => r.from === pin.pinned && !inLine(r.to));
        const falls = aside.length && aside.every(r => { g.make(r); const won = exchange(g.board, pin.behind, me) > 0; g.undo(); return won; });
        return say("pin", "Can you freeze one of their pieces, so it can't step aside?", "That's a pin! " + (pin.absolute ? `${cap(front)} can't step aside, because ${back} is behind it.`
          : falls ? `If ${front} steps aside, ${back} is in danger.` : `${cap(front)} has to be careful, because ${back} is right behind it.`));
      }
    }

    // --- looking after your own
    const danger = [];
    for (let i = 0; i < 64; i++) if (B[i] && B[i][0] === me && B[i][1] !== "k") { const loss = exchange(B, i, foe); if (loss) danger.push([loss, i]); }
    danger.sort((a, b) => b[0] - a[0]);
    if (danger.length) {
      const [, at] = danger[0], now = at === move.from ? to : at;
      if (A[now] && A[now][0] === me && !exchange(A, now, foe)) {
        const thing = B[at][1] === "p" ? "pawns" : "pieces";
        return say("save", `One of your ${thing} is in danger. Which one?`,
          at === move.from ? `Your ${nameOf(piece)} was in danger there. Now it's safe.` : `Your ${nameOf(B[at])} was in danger. Now it's safe.`);
      }
    }
    if (!safe) return say("risky", "There's a surprising move here. Look at checks, captures and threats.", "It looks risky, but your advisors think it's your best try.");

    // --- making threats
    const before = T.attacksFrom(B, move.from);
    const prey = T.attacksFrom(A, to).filter(t => A[t] && A[t][0] === foe && !"kp".includes(A[t][1]) && !before.includes(t) && exchange(A, t, me) > 0 && free(A, to, t))[0];
    if (check) return say("check", "Look at every check you can give. One of them is good.", "Check! Now their king has to deal with it.");
    if (prey !== undefined) return say("threat", "Can you attack something, so they have to save it?", `Now you're threatening to take ${the(prey)}.`);

    // --- good habits
    if (move.flags === "castleK" || move.flags === "castleQ") return say("castle", "Is your king safe in the middle?", "Castling tucks your king away from the middle and brings your rook into the game.");
    const watches = T.attacksFrom(A, to).some(s => MIDDLE.includes(s));
    if ((kind === "n" || kind === "b") && row(move.from) === HOME[me] && (kind === "n" ? [1, 6] : [2, 5]).includes(col(move.from)) && row(to) !== HOME[me] && game.fullmove <= 20)
      return say("develop", "Some of your pieces are still at home. Can you bring one out?", `That brings your ${nameOf(piece)} into the game${watches ? ", and it helps control the middle" : ""}.`);
    if (kind === "p" && passed(A, to) && !replies.some(r => r.flags === "ep") && B.filter(p => p && p[1] !== "p" && p[1] !== "k").length <= 8)
      return say("passed", "One of your pawns has no enemy pawns in its way.", "No enemy pawn can stop this one. It's a step closer to becoming a queen.");
    if (kind === "p" && MIDDLE.includes(to) && game.fullmove <= 12) return say("middle", "The middle of the board matters most at the start. Can you claim some of it?", "That takes space in the middle, where the action is.");
    if (kind === "r" && col(move.from) !== col(to) && ![...Array(8).keys()].some(y => (A[y * 8 + col(to)] || "")[1] === "p"))
      return say("open", "Rooks love a line with no pawns in the way.", "There are no pawns on that line, so your rook has room to work.");
    if (kind === "k" && !B.some(p => p && p[1] === "q") && B.filter(p => p && !"pk".includes(p[1])).length <= 4 && toMiddle(to) < toMiddle(move.from))
      return say("king", "There aren't many pieces left. Who hasn't helped yet?", "With so few pieces left, your king can come out and help.");
    for (let i = 0; i < 64; i++)
      if (i !== to && A[i] && A[i][0] === me && !"kp".includes(A[i][1]) && T.attacksFrom(A, to).includes(i) && !before.includes(i) && !E.isAttacked(B, i, me) && free(A, to, i))
        return say("guard", "One of your pieces has no guard. Can you give it one?", `Now it guards your ${nameOf(A[i])}, which had no guard before.`);
    const reach = T.attacksFrom(A, to).length;
    if (kind !== "p" && kind !== "k" && reach >= before.length + 3)
      return say("reach", "One of your pieces is a bit stuck. Can you find it a better spot?", `From there it covers ${reach} squares instead of ${before.length}.`);
    return say("quiet", "No big tricks that I can see. Try a safe move that helps your army.", "It's a quiet, steady move. Not every move has to attack.");
  }

  // the move itself, as something to do
  function order(game, move) {
    const who = nameOf(game.board[move.from]), foe = move.flags === "ep" ? E.other(game.turn) + "p" : game.board[move.to];
    if (move.flags === "castleK" || move.flags === "castleQ") return `Castle! Move your ${who} to ${E.sqName(move.to)}.`;
    const then = move.promo ? ` It turns into ${game.turn + move.promo === "bq" ? "" : "a "}${nameOf(game.turn + move.promo)}!` : "";
    if (move.flags === "ep") return `Move your ${who} from ${E.sqName(move.from)} to ${E.sqName(move.to)}, and take the ${nameOf(foe)} it passes.`;
    if (foe) return `Take ${foe === "bq" ? "" : "the "}${nameOf(foe)} on ${E.sqName(move.to)} with your ${who} on ${E.sqName(move.from)}.${then}`;
    return `Move your ${who} from ${E.sqName(move.from)} to ${E.sqName(move.to)}.${then}`;
  }

  return { explain, exchange, forked, order };
})();

if (typeof module !== "undefined") module.exports = Advice;
