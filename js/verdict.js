"use strict";

/*
 * verdict.js — was that a good move? Takes a move from a finished game, with
 * what Stockfish (or AI.weigh) found, and returns a grade and a few words about it. Every
 * reason is checked on the board first; when there's none to be sure of, it
 * only says there was something better. Pure logic, no drawing.
 *
 * A step is { before, move, after, found, next, last, over }: the game before
 * and after the move, what weighing it found, what weighing the reply found
 * (null at the end of the game), the enemy's move before it as { to, hit, promo } (or
 * null), how the game ended there, if it did, and slip: whether the enemy had just gone wrong.
 */
const Verdict = (() => {

  const inNode = typeof module !== "undefined";
  const E = inNode ? require("./engine.js") : Engine;
  const T = inNode ? require("./quests/tactics.js") : Tactics;
  const A = inNode ? require("./advice.js") : Advice;
  const MATE = (inNode ? require("./ai.js") : AI).MATE;
  const NAMES = inNode ? null : Pieces.NAMES;

  // best first; `sign` is how chess books write it
  const GRADES = {
    brilliant: { sign: "!!", name: "Brilliant move!" },
    great: { sign: "!", name: "Great move!" },
    tricky: { sign: "!?", name: "Tricky move!" },
    best: { sign: "★", name: "Best move" },
    good: { sign: "✓", name: "Good move" },
    only: { sign: "→", name: "Only move" },
    okay: { sign: "?!", name: "Inaccuracy" },
    miss: { sign: "✕", name: "Miss" },
    missedwin: { sign: "♚", name: "Missed win" },
    mistake: { sign: "?", name: "Mistake" },
    blunder: { sign: "??", name: "Blunder" },
  };
  const missing = grade => grade === "miss" || grade === "missedwin";
  const bad = grade => missing(grade) || grade === "mistake" || grade === "blunder";

  // The chance of winning (0 to 100) that goes with a score. A pawn matters
  // when things are even, and hardly at all when somebody is a queen ahead.
  const chance = s => 100 / (1 + Math.exp(-0.00368 * Math.max(-1500, Math.min(1500, s))));

  const same = (a, b) => a.from === b.from && a.to === b.to && a.promo === b.promo;
  const nameOf = p => (NAMES ? NAMES[p] : p);
  const the = p => (p === "bq" ? "" : "the ") + nameOf(p);        // Nyx is her name
  const your = p => (p === "bq" ? "" : "your ") + nameOf(p);
  const their = p => (p === "bq" ? "" : "their ") + nameOf(p);
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const copy = g => Object.assign(new E.Game(), { board: g.board.slice(), turn: g.turn, castling: { ...g.castling }, ep: g.ep, halfmove: g.halfmove, fullmove: g.fullmove, history: [] });
  const victimOf = (g, m) => (m.flags === "ep" ? E.other(g.turn) + "p" : g.board[m.to]);

  // ---------- the grade ----------

  // What the move was really worth. The enemy's answer was weighed a move deeper, so if
  // that looks worse for him than the move itself did, meet it half way.
  function worth({ found, next, over }) {
    if (over) return over.reason === "checkmate" ? MATE + 1000 : 0;
    return next ? Math.min(found.mine, (found.mine - next.top) / 2) : found.mine;
  }

  // Pieces given away: what the enemy's answer wins, less what this move took (in pawns).
  function lost({ before, move, after, next }) {
    if (!next || !victimOf(after, next.best)) return 0;
    const hit = victimOf(before, move);
    return A.exchange(after.board, next.best.to, after.turn) - (hit ? T.VALUE[hit[1]] : 0);
  }

  // The most that was already there to be taken from him, before he moved (in pawns).
  function exposed(before) {
    let most = 0;
    for (let i = 0; i < 64; i++) if (before.board[i] && before.board[i][0] === before.turn && before.board[i][1] !== "k") most = Math.max(most, A.exchange(before.board, i, E.other(before.turn)));
    return most;
  }

  // Weighed again, one move later, the best move doesn't look so good after all: worth a longer look.
  const unsure = step => !step.found.only && same(step.found.best, step.move) && chance(step.found.top) - chance(worth(step)) >= 8;

  // A close call, near the edge between two grades: worth another look. (In 5,168 moves from real games, a
  // look twenty times longer changed a third of these, and hardly any of the others.)
  const close = (step, { grade: g, drop }) => !step.found.only && !step.found.hard && !(step.over && step.over.reason === "checkmate")
    && (g === "okay" || g === "good" && drop >= 6 || bad(g) && (drop < 5 || drop >= 14 && drop < 25));

  // How much of his chance of winning a move may cost before it is okay, a mistake, a blunder.
  // Stockfish's were set by comparing 1,600 moves from real games with how Lichess had marked
  // them; the game's own engine isn't as sure of itself, and works with the older ones.
  const CUTS = { sharp: [8, 14, 22], own: [8, 12, 22] };
  // A checkmate he could be expected to see: in three moves at most.
  const MATE_NEAR = MATE + 1000 - 6;

  // Does the move cost him a piece, now or soon?
  function hurts(step) {
    if (!step.next || step.over) return false;
    const soon = ahead(step.after, step.next.pv, victimOf(step.before, step.move));
    return lost(step) >= 2 || !!soon && T.VALUE[soon.piece[1]] >= 3;
  }

  // Something big he didn't take. "missedwin": a checkmate in three moves at most, or a stalemate when
  // he was winning. "miss": he was winning and now it's about even, or the enemy had just slipped and he
  // let it go. When the move also cost him a piece, or leaves him losing, that's the thing to learn from it.
  const WINNING = 80, LEVEL = [35, 65], CHANCE = 60;
  function letGo(step, got, drop, mistake) {
    const top = chance(step.found.top), now = chance(got);
    if (step.over && step.over.reason === "stalemate" && top >= WINNING) return "missedwin";
    if (now < LEVEL[0] || hurts(step)) return null;
    if (step.found.top >= MATE_NEAR && got < MATE) return "missedwin";
    return top >= WINNING && now <= LEVEL[1] || step.slip && top >= CHANCE && drop >= mistake ? "miss" : null;
  }

  // A piece he lets them take: { piece, at, by } (by: the move that takes it), if it's worth two pawns more
  // than what he took, and wasn't there for the taking already. Whether it was a good idea is for brilliant().
  function offer({ before, move, after, found, over }) {
    if (over || found.only || move.promo) return null;
    const foe = after.turn, hit = victimOf(before, move);
    let most = 0, by = null;
    for (const r of after.legalMoves()) {
      const p = after.board[r.to];
      if (!p || p[1] === "p") continue;
      const loss = A.exchange(after.board, r.to, foe);
      if (loss > most) { most = loss; by = r; }
    }
    return most - (hit ? T.VALUE[hit[1]] : 0) - exposed(before) >= 2 ? { piece: after.board[by.to], at: by.to, by } : null;
  }

  // Did it work? Only Stockfish's longer look is good enough to say so. `other` is the score of the
  // best he could have done without it: when that was winning easily too, there was no need for it,
  // unless it forces checkmate.
  function brilliant(step, result, other) {
    const { found } = step;
    return !!(found.sharp && found.hard && result.drop < 2 && chance(result.got) >= 45 && (chance(other) < 90 || result.got >= MATE) && offer(step));
  }

  // A tricky move: a good one that makes a threat which is hard to see, or hard to defend against. `pass` is
  // what he could do if they did nothing about it (as if he moved again). Gives { mate } (in so many moves),
  // or { piece }, the big thing he'd win, and `hidden`: nothing shows it by simply attacking that piece.
  // Null if there's no such threat, or what he did was plain: getting out of check, taking back, a trade.
  const DEAL = CUTS.sharp[1];
  function threat({ before, move, after, next, last }, result, pass) {
    if (!pass || !next || result.grade !== "best" && result.grade !== "good") return null;
    if (before.inCheck() || after.inCheck() || next.best.to === move.to || last && last.hit && last.to === move.to) return null;
    const { got } = result;
    if (pass.top >= MATE_NEAR && got < MATE && chance(got) < 90) return { mate: (MATE + 1000 - pass.top) / 2, piece: null, hidden: true };
    if (chance(pass.top) - chance(got) < DEAL || clamp(pass.top) - clamp(got) < 250) return null;
    const me = before.turn, again = Object.assign(copy(after), { turn: me, ep: -1 }), soon = ahead(again, pass.pv);
    if (!soon || T.VALUE[soon.piece[1]] < 3) return null;
    const [from, to] = [0, 2].map(k => E.sqIndex(pass.pv[0].slice(k, k + 2))), first = after.board[to];
    const piece = first && T.VALUE[first[1]] >= T.VALUE[soon.piece[1]] ? first : soon.piece;
    // anybody can see a piece being attacked, unless it's by one that was only let out by this move
    const plain = sq => A.exchange(after.board, sq, me) > 0 && (T.attacksFrom(after.board, move.to).includes(sq) || A.exchange(before.board, sq, me) > 0);
    const seen = !!first && (from === move.to || plain(to)) || after.board.some((p, sq) => p === piece && plain(sq));
    if (seen && after.board[E.sqIndex(next.pv[0].slice(0, 2))] === piece) return null;             // it can just move away
    return { mate: 0, piece, hidden: !seen };
  }
  // How many good answers they have, from their best ones ({ top, pv }, best first). None of them may be just
  // moving the piece that's attacked: that isn't hard to find.
  const FEW = 2;
  function answers(threat, after, lines) {
    const good = lines.filter(l => chance(lines[0].top) - chance(l.top) < DEAL);
    const away = !!threat.piece && good.some(l => after.board[E.sqIndex(l.pv[0].slice(0, 2))] === threat.piece);
    return { good: good.length, hard: good.length <= FEW && !away };
  }
  const tricky = (threat, ways) => !!threat && (threat.hidden || ways.hard);

  // When a battle is as good as lost (or won), nothing moves the chance of winning much, and a queen
  // given away would pass for a good move. So what the move gives away counts too, whatever the score.
  const RANK = ["good", "okay", "mistake", "blunder"], clamp = s => Math.max(-1500, Math.min(1500, s)), wide = s => Math.max(-4000, Math.min(4000, s));
  function carelessness(step, got) {
    const top = step.found.top, loss = clamp(top) - clamp(got), gives = lost(step);
    if (loss >= 150 && gives >= 2) return gives >= 5 ? "blunder" : "mistake";              // a rook or a queen, or a smaller piece
    if (step.next && step.next.top >= MATE_NEAR && top > -MATE) return "mistake";           // a checkmate he could have seen coming
    if (loss >= 300 && hurts(step)) return "mistake";
    if (loss >= 300 && top > -1000 && got < 700) return "okay";
    // Far ahead or far behind, even a whole piece hardly shows in the score. If they can take one, and he
    // had something clearly better, it still counts: more so if he has only now put it there, for nothing.
    const real = wide(top) - wide(got);
    if (Math.abs(top) < 400 || real < 75 || gives < 2) return "good";
    if (exposed(step.before) >= gives) return real < 100 ? "good" : "okay";
    const soon = ahead(step.after, step.next.pv, victimOf(step.before, step.move));
    return gives >= 3 && (real >= 150 || soon && soon.clean && T.VALUE[soon.piece[1]] >= 3) ? "mistake" : "okay";
  }

  // The best move, and it had to be found: nothing else would have done nearly as well, and it isn't one
  // that anybody would play, like taking back or saving a piece. `other` is the best score without it.
  const PLAIN = ["escape", "free", "bigger", "trade", "save", "promote"], CLEAR = 10;
  const special = (step, result) => result.grade === "best" && !!step.found.sharp && !step.over && chance(result.got) >= LEVEL[0]
    && !(step.last && step.last.hit && step.last.to === step.move.to) && !PLAIN.includes(A.explain(step.before, step.move).why);
  const great = (step, result, other) => special(step, result) && chance(result.got) - chance(other) >= CLEAR;

  function grade(step) {
    const { before, move, found } = step, got = worth(step), [okay, mistake, blunder] = found.sharp ? CUTS.sharp : CUTS.own;
    const drop = chance(found.top) - chance(got), loss = found.top - got;
    const out = g => ({ grade: g, drop, got });
    if (step.over && step.over.reason === "checkmate") return out("great");
    if (found.only) return out("only");
    const top = same(found.best, move);
    if (top && drop >= 8) return out("good");           // no better move to show him, so nothing to scold
    if (top || loss <= 10) return out("best");              // a great one has to be earned: see great()
    const gone = letGo(step, got, drop, mistake);
    if (gone) return out(gone);
    const byChance = drop >= blunder ? "blunder" : drop >= mistake ? "mistake" : drop >= okay || found.top >= MATE_NEAR && got < MATE ? "okay" : "good";
    const byLoss = carelessness(step, got);
    return out(RANK.indexOf(byLoss) > RANK.indexOf(byChance) ? byLoss : byChance);
  }

  // ---------- how the game would have gone on ----------

  // Follows the moves Stockfish expects (up to eight), and says what the side to move ends up
  // winning by them, once things have settled: { piece, clean }, the biggest piece it takes for
  // nothing or for less. `first` is a piece the other side has just taken. Null if nothing is sure.
  function ahead(game, pv, first) {
    if (!pv) return null;
    const g = copy(game), me = game.turn, won = [], lost = first ? [first] : [], moves = pv.slice(0, 9);
    let settled = null;
    for (let i = 0; i < moves.length; i++) {
      const m = g.legalMoves().filter(v => E.sqName(v.from) + E.sqName(v.to) + (v.promo || "") === moves[i])[0];
      if (!m || m.promo) break;
      const hit = victimOf(g, m);
      if (!hit && i) settled = [won.slice(), lost.slice()];             // a quiet move: the taking is over for now
      if (hit) (g.turn === me ? won : lost).push(hit);
      g.make(m);
    }
    if (!settled) return null;
    const val = p => T.VALUE[p[1]], sum = l => l.reduce((a, p) => a + val(p), 0), [mine, theirs] = settled;
    const net = Math.min(sum(mine) - sum(theirs), sum(won) - sum(lost));          // it mustn't be won back at the end of the line
    for (const p of theirs) {                                           // a piece for its equal is no prize
      const i = mine.findIndex(q => val(q) === val(p));
      if (i >= 0) { mine.splice(i, 1); theirs[theirs.indexOf(p)] = null; }
    }
    const rest = theirs.filter(Boolean), piece = mine.sort((a, b) => val(b) - val(a))[0];
    return piece && (net >= 2 || net === 1 && val(piece) === 1) ? { piece, clean: !rest.length } : null;
  }

  // ---------- the words, said to whoever made the move ----------

  // What the enemy can do about it: { text, from, to, kind }, or null when nothing is certain.
  function punishment({ before, move, after, next, over }) {
    if (over || !next) return null;
    const m = next.best, B = after.board, me = before.turn, foe = after.turn, why = A.explain(after, m).why;
    const by = their(B[m.from]), at = E.sqName(m.to), hit = victimOf(after, m);
    const point = (kind, text, king) => ({ kind, text, from: m.from, to: m.to, king });
    if (why === "mate") return point("mate", `Now ${by} can checkmate you on ${at}.`, after.kingSq(me));
    if (why === "mate2") return point("mate", "Now they can force checkmate in two moves.", after.kingSq(me));
    // (nothing to say about a piece he has just had the price of)
    if (hit && m.flags !== "ep" && lost({ before, move, after, next }) > 0 && (["free", "bigger", "count"].includes(why) || why === "escape" && A.exchange(B, m.to, foe) > 0)) {
      const mine = your(hit), old = m.to === move.to ? move.from : m.to;
      if (m.to === move.to) return point("hang", `On ${at}, ${mine} can be taken by ${by}.`);
      return point("hang", A.exchange(before.board, old, foe) > 0 ? `${cap(mine)} on ${at} was in danger, and it still is. ${cap(by)} can take it.` : `Now ${by} can take ${mine} on ${at}.`);
    }
    if (why === "promote") return point("promote", `Now their pawn can reach the end and turn into ${the(foe + m.promo)}.`);
    const g = copy(after);
    g.make(m);
    if (why === "fork") {
      const [x, y] = A.forked(g.board, m.to);
      return point("fork", `Now ${by} can go to ${at} and attack ${your(g.board[x])} and ${your(g.board[y])} at the same time. That's a fork!`);
    }
    if (why === "skewer") return point("skewer", `Now ${by} can go to ${at} and attack two of your pieces in a line. That's a skewer!`);
    if (why === "reveal") return point("reveal", `Now ${by} can step aside and uncover an attack. That's a discovered attack!`);
    if (next.top > MATE) return point("mate", "Now they can force checkmate, a few moves from here.", after.kingSq(me));
    const soon = ahead(after, next.pv, victimOf(before, move));
    if (soon) return point("later", `${cap(by)} can ${hit ? "take" : "go"} ${hit ? "on" : "to"} ${at}, and soon you'd lose ${your(soon.piece)}${soon.clean ? "" : " and get less back"}.`);
    return null;
  }

  // the best move there was, as { move, order, reason, clue, why }
  function better({ before, move, found }) {
    const it = A.explain(before, found.best);
    const soon = it.why === "quiet" || it.why === "develop" ? ahead(before, found.pv) : null;
    if (soon) it.reason = `A few moves later, it wins ${their(soon.piece)}.`;
    else if (it.why === "quiet") it.reason = "There's no quick trick here. It just leaves your army better placed.";
    // he saw what to take, but took it with the wrong piece
    if (move && move.from !== found.best.from && move.to === found.best.to && ["free", "bigger", "count"].includes(it.why))
      it.clue = `Taking ${the(victimOf(before, move))} was the right idea, but not with that piece. Which one is better?`;
    return Object.assign(it, { move: found.best, order: A.order(before, found.best) });
  }

  // He took back the piece that had just taken his: say what each side got.
  function tookBack({ before, move, after, last }) {
    const got = before.board[move.to];
    if (last.promo) return `Their pawn ${last.hit ? `took ${your(last.hit)} and ` : ""}turned into ${the(got)}, and you took it right away!`;
    const more = T.VALUE[got[1]] - T.VALUE[last.hit[1]], kept = !A.exchange(after.board, move.to, after.turn);
    return `They took ${your(last.hit)}, and you took ${their(got)} back.${more >= 2 && kept ? " That's a good trade for you!" : more <= -2 ? " At least you got something for it." : ""}`;
  }
  // can they win anything of his by taking it?
  const loose = (g, me) => g.board.some((p, i) => p && p[0] === me && p[1] !== "k" && A.exchange(g.board, i, E.other(me)) > 0);

  const QUIET = ["It's a quiet, steady move. Not every move has to attack.", "Nothing flashy, and that's fine. It keeps your army safe.", "A calm move. You didn't give anything away."];
  const PRIZES = ["mate", "mate2", "free", "bigger", "count", "promote", "fork", "skewer", "reveal", "pin"];

  function words(step, result = grade(step)) {
    const { before, move, after, found, over } = step, is = result.grade;
    if (over && over.reason === "checkmate") return { text: "Checkmate! That wins the battle." };
    if (over && found.top > 200 && !found.only) return { text: over.reason === "stalemate" ? "Stalemate! Their king can't move but isn't in check, so it's a draw. You were winning." : "That makes it a draw, and you were ahead." };
    if (over) return { text: "And that's a draw." };
    if (is === "only") return { text: "There was no other move to make here." };
    if (is === "brilliant") {
      const { piece } = offer(step), first = found.pv && found.pv[0] === E.sqName(move.from) + E.sqName(move.to), soon = first ? ahead(before, found.pv) : null;
      const then = result.got >= MATE ? "It leads to checkmate, whatever they do." : result.trap >= MATE ? "If they take it, you can force checkmate!" : soon && T.VALUE[soon.piece[1]] >= 3 ? `A few moves later, you win ${their(soon.piece)}.` : "Your advisors checked it twice: even if they take it, you're doing well.";
      return { text: `You let them take ${your(piece)}, and it works! ${then}` };
    }
    if (is === "tricky") {
      const { mate, piece, good, hard, fell } = result.trap;
      return { text: `This makes a threat that's ${hard ? "hard to stop" : "easy to miss"}! If they don't deal with it, you can ${mate === 1 ? "checkmate them on your next move" : mate ? "force checkmate" : `win ${their(piece)}`}.${good === 1 ? " They have only one good answer." : good === 2 ? " They have only two good answers." : ""}${fell ? " And they missed it!" : ""}` };
    }
    const missed = PRIZES.includes(A.explain(before, found.best).why) ? better(step) : null;
    if (bad(is) || is === "okay") {
      const hit = punishment(step);
      if (is === "missedwin") return { text: `${chance(result.got) >= WINNING ? "You're still winning, but there" : "There"} was a checkmate here! ${missed ? missed.clue.replace("You can win right now! ", "") : ""}`.trim(), missed };
      if (is === "miss") {
        const soon = missed ? null : ahead(before, found.pv), start = chance(found.top) >= WINNING && chance(result.got) <= LEVEL[1] ? "You were winning here, but it slipped away." : "The enemy slipped, and you had a big chance here.";
        if (missed || soon) return { text: `${start} ${missed ? missed.clue : `There was a way to win ${their(soon.piece)} in a few moves.`}`, missed };
        return { text: `${start} ${hit ? hit.text : "There was a stronger move."}`, hit, missed };
      }
      if (bad(is) && hit) return { text: hit.text + (found.top >= MATE_NEAR ? " And there was a checkmate here!" : ""), hit, missed };
      // a small slip that lets them have a piece: the piece is what he should hear about
      if (hit && hit.kind === "hang" && lost(step) >= 2) return { text: `They can take ${your(victimOf(after, step.next.best))} on ${E.sqName(step.next.best.to)}, and you'd get less back.`, hit, missed };
      if (missed) return { text: `You had a chance here. ${missed.clue}`, missed };
      const soon = ahead(before, found.pv);
      if (soon) return { text: `There was a way to win ${their(soon.piece)} in a few moves.`, missed };
      return { text: is === "okay" && found.top - result.got < 300 ? "Not bad, but there was something a little stronger." : "There was a stronger move here.", missed };
    }
    const { why, reason } = A.explain(before, move), { last } = step;
    if (is === "great") {
      // a small reason can't be all there was to it: say where it leads, or only that it was hard to find
      const small = ["quiet", "risky", "reach", "open", "guard", "develop", "middle", "castle", "king"].includes(why);
      const soon = small && found.pv && found.pv[0] === E.sqName(move.from) + E.sqName(move.to) ? ahead(before, found.pv) : null;
      return { text: `${!small ? reason : soon && T.VALUE[soon.piece[1]] >= 3 ? `A few moves later, you win ${their(soon.piece)}.` : "This one was hard to find!"} No other move was nearly as good!` };
    }
    // the enemy's best answer takes something for nothing: say so, even though he had nothing much better
    const gives = lost(step), prey = gives >= (why === "risky" ? 1 : 2) ? victimOf(after, step.next.best) : null;
    const loss = wide(found.top) - wide(result.got), then = loss < 100 ? ", but there was nothing much better" : chance(result.got) >= WINNING ? ", but you're still well ahead" : "";
    const but = prey ? `They can take ${your(prey)} on ${E.sqName(step.next.best.to)}${then}.` : "";
    if (prey && ["risky", "quiet", "trade"].includes(why)) return { text: but };
    if (last && (last.hit || last.promo) && last.to === move.to && why !== "mate2") return { text: `${tookBack(step)}${why === "stopmate" || why === "promote" ? " " + reason : ""} ${but}`.trim() };
    if (why === "risky") return { text: loss < 75 ? "It looks risky, but it holds up. Well judged!" : "It's a bit risky, and there was a stronger move. But you're not losing much by it." };
    if (why === "trade" || why === "count" || why === "free" && !reason.startsWith("Nothing")) return { text: `You took ${the(victimOf(before, move))}. ${reason} ${but}`.trim() };
    if (why === "quiet" && loss >= 100) return { text: "A fair move, but there was a stronger one." };
    return { text: why === "quiet" ? QUIET[loose(after, before.turn) ? 0 : before.fullmove % QUIET.length] : `${reason} ${but}`.trim() };
  }

  // The other army's move, told to him.
  function enemyWords(step, result = grade(step)) {
    const { before, move, after, next, over } = step, hit = victimOf(before, move), me = after.turn;
    const took = move.promo ? `Their pawn ${hit ? `took ${your(hit)} and ` : ""}turned into ${the(before.turn + move.promo)}.` : hit ? `${cap(the(before.board[move.from]))} took ${your(hit)}.` : "";
    if (over) return { text: over.reason === "checkmate" ? "Checkmate. Your king had nowhere left to go." : "And that's a draw." };
    if (result.grade === "missedwin") return { text: `${took} The enemy could have forced checkmate here, and missed it!`.trim() };
    if (result.grade === "miss") return { text: `${took} The enemy had a big chance here and missed it. You're back in the battle!`.trim() };
    if (bad(result.grade) && next) {
      const { why, clue } = A.explain(after, next.best);
      return { text: `${took ? took + " But the" : "The"} enemy slipped, and this is your chance! ${PRIZES.includes(why) ? clue : "What would you play?"}`, chance: true };
    }
    if (after.inCheck()) return { text: `${took} Check! Your king has to be saved first.`.trim() };
    let worst = null;
    for (let i = 0; i < 64; i++) {
      const p = after.board[i];
      if (!p || p[0] !== me || p[1] === "k") continue;
      const loss = A.exchange(after.board, i, before.turn);
      if (loss > (worst ? worst.loss : 0)) worst = { loss, p, i };
    }
    if (worst) return { text: `${took} Watch out: ${your(worst.p)} on ${E.sqName(worst.i)} is in danger.`.trim() };
    return { text: took || (before.fullmove % 2 ? "A steady move. They can't win any of your pieces right now." : "A quiet move. All of your pieces are safe for now.") };
  }

  // ---------- writing a move down, the way chess books do ----------

  function written(game, move) {
    const g = copy(game), p = g.board[move.from], t = p[1], to = E.sqName(move.to);
    let s;
    if (move.flags === "castleK") s = "O-O";
    else if (move.flags === "castleQ") s = "O-O-O";
    else {
      const x = victimOf(g, move) ? "x" : "", from = E.sqName(move.from);
      if (t === "p") s = (x ? from[0] + x : "") + to + (move.promo ? "=" + move.promo.toUpperCase() : "");
      else {
        const twins = g.legalMoves().filter(m => m.to === move.to && m.from !== move.from && g.board[m.from] === p).map(m => E.sqName(m.from));
        const which = !twins.length ? "" : twins.every(q => q[0] !== from[0]) ? from[0] : twins.every(q => q[1] !== from[1]) ? from[1] : from;
        s = t.toUpperCase() + which + x + to;
      }
    }
    g.make(move);
    return s + (g.inCheck() ? (g.legalMoves().length ? "+" : "#") : "");
  }

  return { GRADES, bad, chance, unsure, close, grade, missing, offer, brilliant, special, great, threat, answers, tricky, ahead, words, enemyWords, punishment, better, written };
})();

if (typeof module !== "undefined") module.exports = Verdict;
