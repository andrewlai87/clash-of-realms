"use strict";

/*
 * ideas.js — what the game knows how to teach. One entry per kind of puzzle:
 * what to ask, how to hint, why a wrong move misses the point, how to light the
 * idea up on the board, and what to say when it's found.
 *
 * Marks are drawn by QuestFX (3D) and FlatBoard:
 *   { type: "fork", from, to: [squares] }
 *   { type: "pin", by, pinned, behind }
 *   { type: "trap", king, walls: [squares], by }     (by is null until it's mate)
 *   { type: "threat", from, to, king }               (king: only if it would be mate)
 *   { type: "shield", on: [squares] }
 *   { type: "march", from, to }                      (from is null once it has arrived)
 *   { type: "box", king, cells: [squares] }          (everywhere a lone king can go)
 */
const Ideas = (() => {

  const NAMES = Pieces.NAMES;
  const the = name => (name.startsWith("Nyx") ? name : "the " + name);       // Nyx is a name, not a kind of creature
  const The = name => { const t = the(name); return t[0].toUpperCase() + t.slice(1); };
  const aNew = name => (name.startsWith("Nyx") ? name : "a " + name);
  const at = (g, sq) => NAMES[g.board[sq]];
  const lastTo = g => g.history[g.history.length - 1].move.to;
  const GENERAL = "That lets the chance slip away. Check every capture and every check.";

  // ---------- marks ----------

  function forkMark(g, from, need = 1) {
    if (!g.board[from]) return null;
    const to = Tactics.forkTargets(g.board, from);
    return to.length >= need ? { type: "fork", from, to } : null;
  }
  function pinMark(g, sq, them) {
    const p = Tactics.pins(g.board, them).find(p => p.pinned === sq);
    return p ? { type: "pin", by: p.by, pinned: sq, behind: p.behind, absolute: p.absolute } : null;
  }
  function trapMark(g, color) {
    const king = g.kingSq(color), walls = Tactics.wallsOf(g.board, king);
    return king >> 3 === (color === "w" ? 7 : 0) && walls.length ? { type: "trap", king, walls, by: null } : null;
  }

  const threatMark = (g, uci, mate) => ({ type: "threat", from: Engine.sqIndex(uci.slice(0, 2)), to: Engine.sqIndex(uci.slice(2, 4)), king: mate ? g.kingSq(Engine.other(g.board[Engine.sqIndex(uci.slice(0, 2))][0])) : null });
  const goalOf = (g, sq) => (g.board[sq][0] === "w" ? 0 : 56) + (sq & 7);
  const boxMark = (g, me) => ({ type: "box", king: g.kingSq(Engine.other(me)), cells: Mating.box(g.board, me) });

  // a lesson's mark, written "fork", "trap", "box", "pin c6", "shield g1", "march a4",
  // "threat d7c7" or "threat! c7h2" (a threat of mate)
  function markFor(spec, g) {
    const [type, sq] = spec.split(" ");
    if (type === "fork") return g.history.map(h => h.move.to).reverse().map(t => g.board[t] && g.board[t][0] === "w" && forkMark(g, t)).find(Boolean);
    if (type === "pin") return pinMark(g, Engine.sqIndex(sq), "b");
    if (type === "threat" || type === "threat!") return threatMark(g, sq, type === "threat!");
    if (type === "shield") return { type, on: [Engine.sqIndex(sq)] };
    if (type === "march") { const a = Engine.sqIndex(sq), pawn = g.board[a][1] === "p"; return { type, from: pawn ? a : null, to: pawn ? goalOf(g, a) : a }; }
    if (type === "box") return boxMark(g, "w");
    const mate = Tactics.backRank(g);
    return mate ? { type: "trap", ...mate } : trapMark(g, "b");
  }

  // ---------- the ideas ----------

  const fork = {
    ask: () => "Your move. Find the fork.",
    next: (p, ply) => (ply > p.key ? "They could only save one. <b>Take your prize!</b>" : "Good! Keep going."),
    hint: (p, ply) => ({ text: ply < p.key ? "The fork isn't there yet. Look for a check or a capture that pulls an enemy onto a worse square."
      : ply > p.key ? "Your fork worked. Which target is still there to take?"
      : "Which of your pieces could attack <b>two targets at once</b>? Try the checks first." }),
    slip: (p, ply, move, g) => (ply === p.key && Tactics.forkTargets(g.board, move.to).length > 1 ? "That does attack two things, but the enemy has a way out. There's a stronger one."
      : ply > p.key ? "Your fork is still working! Which target can you take now?"
      : "That lets the chance slip away. Look for one move that hits two targets."),
    key(p, g) {
      const mark = forkMark(g, lastTo(g)), by = at(g, mark.from), on = mark.to.map(sq => the(at(g, sq))).join(" and ");
      return { mark, splash: "Fork!", text: `Your <b>${by}</b> attacks <b>${on}</b>, both at once!`,
        praise: `<b>A fork!</b> Your ${by} attacked ${on} at the same time. They couldn't save both.` };
    },
    after: (p, g) => forkMark(g, g.history[p.key].move.to),       // still burning toward what's left
  };

  const pin = {
    ask: p => ({ make: "Your move. Find the pin.", pile: "Your move. One of their pieces is pinned. Make the most of it!", free: "Your move. One of their guards is pinned. What does that let you do?" })[p.use],
    next: (p, ply, want) => (ply < p.key || p.use === "free" ? "Good! Keep going." : want.to === p.pin ? "It's still stuck there. <b>Take your prize!</b>" : "It got loose, but look where it landed. <b>Can you win it?</b>"),
    hint(p, ply, g, want) {
      if (ply < p.key) return { text: "Set it up first. Look for a check or a capture that forces them to move." };
      if (ply > p.key && p.use === "free") return { text: "You're winning. Look at your checks and captures." };
      if (ply > p.key) return { text: want.to === p.pin ? "The pinned piece still can't get away. Who can take it?" : "One of their pieces just moved. Can you take it?" };
      if (p.use === "make") return { text: "Look for an enemy piece standing <b>in front of its king or queen</b>. Can you freeze it there?" };
      return { text: p.use === "pile" ? "This piece is <b>pinned</b>, so it's stuck. How can you attack it?" : "This guard is <b>pinned</b>, so it can't take back. What is it failing to protect?", mark: pinMark(g, p.pin, Engine.other(p.color)) };
    },
    slip: (p, ply) => (ply > p.key ? "You're still on top. Look again for what you can win."
      : p.use === "make" ? "That lets the chance slip away. Look for an enemy piece in front of its king or queen."
      : "That lets the chance slip away. Which enemy piece can't move, and why?"),
    key(p, g) {
      const mark = pinMark(g, p.pin, Engine.other(p.color));
      const it = at(g, p.pin), by = at(g, mark.by), big = at(g, mark.behind);
      if (p.use === "free") return { mark, splash: "Pinned!", text: `${The(it)} is <b>pinned</b> by your ${by}, so it can't take back!`,
        praise: `<b>It was pinned!</b> ${The(it)} looked like a guard, but it couldn't take back. A pinned piece makes a terrible guard.` };
      if (p.use === "pile") return { mark, splash: "No escape!", text: `${The(it)} is <b>pinned</b> by your ${by}. ${mark.absolute ? "It can't run" : `If it runs, you take ${the(big)}`}, and now you're attacking it!`,
        praise: `<b>Well hunted!</b> ${The(it)} was pinned, so when you attacked it, it had no good way out.` };
      return { mark, splash: "Pinned!", text: `Your <b>${by}</b> pins <b>${the(it)}</b>. ${mark.absolute ? `If it steps aside, ${the(big)} would be in check, and that's not allowed!` : `If it steps aside, you take ${the(big)} behind it!`}`,
        praise: `<b>A pin!</b> Your ${by} held ${the(it)} in place, in front of ${the(big)}.` };
    },
    after: (p, g) => pinMark(g, p.pin, Engine.other(p.color)),
  };

  const back = {
    ask(p) {
      const n = p.moves.length / 2;
      return n === 1 ? "Your move. One move wins the battle. Find the checkmate!" : `Your move. There's a checkmate in <b>${n} moves</b>. Break in!`;
    },
    next: () => "Good! He's still boxed in. Keep going.",
    hint(p, ply, g) {
      const more = ply + 1 < p.moves.length;
      return { text: `Look at the enemy king. His own army blocks his way out. ${more ? "What's guarding his back row, and can you <b>trade it off or lure it away</b>?" : "Can a rook or a queen reach <b>his row</b>?"}`, mark: trapMark(g, Engine.other(p.color)) };
    },
    slip: () => "That gives the king time to escape. His back row is the weak spot. How can you get there?",
    mate(p, g) {
      const m = Tactics.backRank(g);
      return { mark: m && { type: "trap", ...m },
        praise: m ? `<b>Checkmate!</b> ${The(at(g, m.king))} was trapped behind his own army. Always give your own king a way out!` : "<b>Checkmate!</b> You found your own way to win." };
    },
  };

  const hang = {
    ask: () => "Your move. What do you see?",
    next: () => "Good! Keep going.",
    hint: () => ({ text: "Is anything of theirs unprotected?" }),
    slip: () => GENERAL,
    end: last => `<b>Free piece!</b> Nothing was protecting ${last ? the(NAMES[last]) : "that piece"}. Always look for undefended pieces.`,
  };

  const mate1 = { ...hang, hint: () => ({ text: "Try every check." }) };

  const threat = {
    ask: (p, g) => `${The(at(g, lastTo(g)))} just moved to <b>${Engine.sqName(lastTo(g))}</b>. What do they want? Stop it!`,
    hint: (p, ply, g) => ({ text: p.use === "mate" ? "Look at the red flames. They're threatening <b>checkmate</b>! Can you <b>take</b> the attacker, <b>block</b> it, or give your king <b>room</b>?"
      : `Look at the red flames. They want to take <b>your ${at(g, Engine.sqIndex(p.threat.slice(2)))}</b>. Can you move it, guard it, or block the way?`, mark: threatMark(g, p.threat, p.use === "mate") }),
    slip: () => "The danger isn't gone. Before every move, ask: <b>what do they want to do next?</b>",
    // `B` is the board as it was before the saving move
    done(p, g, move, B) {
      const from = Engine.sqIndex(p.threat.slice(0, 2)), to = Engine.sqIndex(p.threat.slice(2, 4)), foe = NAMES[B[from]], mine = B[to];
      const mate = p.use === "mate", king = g.kingSq(p.color), kept = mate ? null : move.from === to ? move.to : to;
      let how;
      const hit = Tactics.findMove(g, p.threat);
      if (move.to === from) how = `You took ${the(foe)} before it could strike.`;
      else if (mate && B[move.from][1] === "k") how = "Your king slipped away just in time.";
      else if (!mate && move.from === to) how = `You moved your ${NAMES[mine]} out of danger.`;
      else if (g.inCheck()) how = "You gave check, so they had to answer you first.";
      else if (!hit) how = `You shut out ${the(foe)}.`;
      else {
        g.make(hit);
        const back = g.legalMoves().some(m => m.to === to), run = g.legalMoves().some(m => m.from === king);
        g.undo();
        how = back ? (mate ? `Now ${Engine.sqName(to)} is guarded, so ${the(foe)} can't land there safely.` : `Now your ${NAMES[mine]} is guarded, so taking it would cost them.`)
          : run && mate ? "Now your king has a way out." : "You found a stronger plan of your own.";
      }
      return { mark: { type: "shield", on: [mate ? king : kept] }, splash: "Safe!", text: how,
        praise: `<b>Threat stopped!</b> ${how} ${mate ? "It would have been checkmate." : "Always ask what their last move was for."}` };
    },
  };

  const pawn = {
    ask: p => ({ run: "Your move. This is a race to the far side. Every step counts!", lead: "Your move. Your pawn can't do this alone. <b>Where should your king go?</b>", catch: "Your move. Their pawn is dangerous. <b>Send your king to stop it!</b>" })[p.use],
    next: () => "Good! Keep going.",
    hint: (p, ply, g, want) => (g.board[want.from][1] === "p"
      ? { text: "Count the steps to the far side. Can their king get there in time?", mark: { type: "march", from: want.from, to: goalOf(g, want.from) } }
      : { text: p.use === "catch" ? "Kings are strong in the endgame. Which step brings yours <b>closer to their pawn</b>?" : "Your king is a bodyguard. Which step <b>clears the road</b> or keeps their king away?" }),
    slip: (p, ply, move) => (move.promo && move.promo !== "q" ? "You made it to the far side! But choose the strongest piece."
      : p.use === "catch" ? "That gives their pawn time to get away. Count its steps, then count your king's."
      : "That lets the win slip away. Count the steps: yours, then theirs."),
    done(p, g, move, B) {
      const me = NAMES[p.color + "p"];
      if (p.use === "catch") {
        const v = NAMES[B[move.to]];
        return { mark: { type: "shield", on: [move.to] }, splash: "Caught!", text: `Your king caught ${the(v)}!`, praise: `<b>Caught!</b> Your king ran down ${the(v)}. In the endgame, the king is a fighter.` };
      }
      if (move.promo) return { mark: { type: "march", from: null, to: move.to }, splash: "Promoted!", text: `Your ${me} became <b>${aNew(at(g, move.to))}</b>!`,
        praise: `<b>Promoted!</b> ${p.use === "lead" ? "Your king led the way, and your" : "You counted the race right, and your"} ${me} became ${aNew(at(g, move.to))}.` };
      const r = Tactics.runner(g.board, p.color, g.turn);
      return { mark: { type: "march", from: r.from, to: r.to }, splash: "Unstoppable!", text: `Nobody can catch your ${me} now!`,
        praise: `<b>Unstoppable!</b> ${r.steps === 1 ? "One more step" : `${r.steps} more steps`} and your ${me} will be a queen. Their king is too far away.` };
    },
  };

  // A lone king to checkmate, played out against the computer. Not a puzzle
  // with one answer, so it has its own words (see `battle` in quests.js).
  const TOOLS = { q: "a queen", r: "a rook", rr: "two rooks", qr: "a queen and a rook" };
  const finish = {
    ask: p => `Only their king is left, and you have <b>${TOOLS[p.men]}</b>. Checkmate him!`,
    hint(g, want, me) {
      const mark = boxMark(g, me), size = mark.cells.length;
      if (g.board[want.from][1] === "k") return { mark, text: "Your big pieces can't do it alone. <b>Bring your king closer.</b>" };
      g.make(want);
      const over = g.status().reason === "checkmate", check = g.inCheck(), less = Mating.box(g.board, me).length < size;
      g.undo();
      return { mark, text: over ? "You can finish it <b>right now</b>. Look for the checkmate!" : less ? "The glow shows his box: everywhere he can go. <b>Can you make it smaller?</b>"
        : check ? "A <b>check</b> would push him back here." : "Sometimes the best move is a quiet one. <b>Keep him boxed in</b> and make him move." };
    },
    // how was that move? `was` and `now` are box sizes, `n0` and `n1` moves left
    coach(was, now, n0, n1, king) {
      if (n1 > n0 + 1) return now > was ? `Oops, his box grew to <b>${now}</b> squares. Close it again!` : "That gave him some time. Look for a stronger squeeze.";
      if (now < was) return `<b>Smaller!</b> He has ${now} ${now === 1 ? "square" : "squares"} left.`;
      if (king) return "Good. Your king is coming to help.";
      return n1 < n0 ? "Good. He's running out of time." : "Keep squeezing. How can you make his box smaller?";
    },
    draw: () => "<b>Stalemate!</b> He isn't in check, but he can't move, so it's a draw. Always leave him a square until it's checkmate.",
    lost: name => `That left your ${name} unprotected, and he took it. Keep your big pieces <b>out of his reach</b>.`,
    praise: (n, least) => `<b>Checkmate!</b> You did it in ${n} ${n === 1 ? "move" : "moves"}. ${n <= least ? "Nobody could do it faster!" : `The fastest way was ${least}.`}`,
    box: boxMark,
  };

  return { fork, pin, back, hang, mate1, threat, pawn, finish, markFor };
})();
