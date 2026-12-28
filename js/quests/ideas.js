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
 *   { type: "skewer", by, front, behind }            (front is null once it has stepped aside)
 *   { type: "reveal", from, to, by, target }         (who moved, and who was hiding behind)
 *   { type: "gift", on }                             (a piece offered up)
 *   { type: "box", king, cells: [squares] }          (everywhere a lone king can go)
 */
const Ideas = (() => {

  const NAMES = Pieces.NAMES;
  const the = name => (/^(Nyx|Hexa)/.test(name) ? name : "the " + name);       // Nyx is a name, not a kind of creature
  const The = name => { const t = the(name); return t[0].toUpperCase() + t.slice(1); };
  const aNew = name => (/^(Nyx|Hexa)/.test(name) ? name : (/^[AEIOU]/.test(name) ? "an " : "a ") + name);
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

  const skewerMark = (g, by, behind) => {
    const s = Tactics.skewers(g.board, by).find(s => behind == null || s.behind === behind);
    return s ? { type: "skewer", ...s } : behind != null && g.board[behind] ? { type: "skewer", by, front: null, behind } : null;
  };
  const revealMark = (g, { from, to }, target) => {
    const r = Tactics.reveals(g.board, from, to).find(r => target == null || r.target === target);
    return r ? { type: "reveal", from, to, by: r.by, target: r.target } : null;
  };

  // a lesson's mark, written "fork", "trap", "box", "pin c6", "shield g1", "march a4",
  // "skewer h8b2", "reveal e5c6", "gift h7", "threat d7c7" or "threat! c7h2" (a threat of mate)
  function markFor(spec, g) {
    const [type, sq] = spec.split(" ");
    if (type === "fork") return g.history.map(h => h.move.to).reverse().map(t => g.board[t] && g.board[t][0] === "w" && forkMark(g, t)).find(Boolean);
    if (type === "pin") return pinMark(g, Engine.sqIndex(sq), "b");
    if (type === "threat" || type === "threat!") return threatMark(g, sq, type === "threat!");
    if (type === "shield") return { type, on: [Engine.sqIndex(sq)] };
    if (type === "march") { const a = Engine.sqIndex(sq), pawn = g.board[a][1] === "p"; return { type, from: pawn ? a : null, to: pawn ? goalOf(g, a) : a }; }
    if (type === "box") return boxMark(g, "w");
    if (type === "skewer") return skewerMark(g, Engine.sqIndex(sq.slice(0, 2)), Engine.sqIndex(sq.slice(2)));
    if (type === "reveal") return revealMark(g, { from: Engine.sqIndex(sq.slice(0, 2)), to: Engine.sqIndex(sq.slice(2)) });
    if (type === "gift") return { type, on: Engine.sqIndex(sq) };
    const mate = Tactics.backRank(g);
    return mate ? { type: "trap", ...mate } : trapMark(g, "b");
  }

  // ---------- the ideas ----------

  const fork = {
    ask: () => "Your move. Find the fork.",
    next: (p, ply) => (ply > p.key ? "They could only save one. <b>Take your prize!</b>" : "Keep going."),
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
    next: (p, ply, want) => (ply < p.key || p.use === "free" ? "Keep going." : want.to === p.pin ? "It's still stuck there. <b>Take your prize!</b>" : "It got loose, but look where it landed. <b>Can you win it?</b>"),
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

  const skewer = {
    ask: () => "Your move. Find the skewer.",
    next: (p, ply) => (ply > p.key ? "The big one stepped aside. <b>Take what was hiding behind!</b>" : "Keep going."),
    hint: (p, ply) => ({ text: ply < p.key ? "The skewer isn't there yet. Look for a check or a capture that lines two of them up."
      : ply > p.key ? "Somebody was standing behind the piece that just moved. Can you take it?"
      : "Look for <b>two enemy pieces in one line</b>, with the bigger one in front. Who could hit them both?" }),
    slip: (p, ply) => (ply > p.key ? "Your skewer worked! Who was standing behind the piece that moved?"
      : "That lets the chance slip away. Look for two enemy pieces standing in one line."),
    key(p, g) {
      const mark = skewerMark(g, g.history[p.key].move.to, p.pin), by = at(g, mark.by), big = the(at(g, mark.front)), prey = the(at(g, mark.behind));
      return { mark, splash: "Skewer!", text: `Your <b>${by}</b> strikes at <b>${big}</b>. When ${g.board[mark.front][1] === "k" ? "he" : "it"} steps aside, you take <b>${prey}</b>!`,
        praise: `<b>A skewer!</b> Your ${by} went straight through ${big} to win ${prey} behind.` };
    },
    after: (p, g) => skewerMark(g, g.history[p.key].move.to, p.pin),
  };

  const reveal = {
    ask: () => "Your move. One of your pieces is hiding behind another. <b>Find the surprise!</b>",
    next: (p, ply) => (ply > p.key ? "They couldn't stop both. <b>Take your prize!</b>" : "Keep going."),
    hint: (p, ply) => ({ text: ply < p.key ? "The surprise isn't ready yet. Look for a check or a capture that sets it up."
      : ply > p.key ? (p.use === "check" ? "The king had to deal with the check. What is the piece that moved attacking now?" : "Your hidden piece still has its target. Who can take it?")
      : p.use === "check" ? "Which of your pieces is standing <b>between your own piece and their king</b>? Where could it jump to do the most damage?"
      : "Which of your pieces is <b>blocking your own rook, bishop or queen</b>? Move it out of the way with a big threat of its own." }),
    slip: (p, ply) => (ply > p.key ? "Your surprise is still working. What can you take now?"
      : "That lets the chance slip away. Look for one of your own pieces standing in the way of another."),
    key(p, g) {
      const move = g.history[p.key].move, mark = revealMark(g, move, p.pin), it = at(g, move.to), by = at(g, p.by = mark.by), prey = the(at(g, mark.target));
      return p.use === "check"
        ? { mark, splash: "Surprise!", text: `Your <b>${it}</b> stepped aside, and your <b>${by}</b> was hiding behind it. <b>Check!</b>`,
          praise: `<b>A discovered check!</b> While the king dealt with your ${by}, your ${it} was free to take what it liked.` }
        : { mark, splash: "Surprise!", text: `Your <b>${it}</b> stepped aside, and now your <b>${by}</b> is striking at <b>${prey}</b>!`,
          praise: `<b>A discovered attack!</b> Your ${it} moved, but it was your ${by} that won ${prey}. One move put two pieces to work.` };
    },
    // Once the king has answered the check, the piece that moved has its pick. Otherwise the
    // hidden piece still has its target, even if the one that stepped aside has been taken.
    after: (p, g) => (p.use === "check" ? { type: "fork", from: g.history[p.key].move.to, to: [Engine.sqIndex(p.moves[p.key + 2].slice(2, 4))] } : { type: "reveal", from: g.history[p.key].move.from, to: g.history[p.key].move.to, by: p.by, target: p.pin }),
  };

  // the first move gives a piece away, and is worth it
  const gift = {
    ask: p => (p.use === "mate" ? `Your move. There's a checkmate in <b>${p.moves.length / 2} moves</b>, but somebody has to be brave. <b>What would you give up?</b>` : "Your move. Give something up now, and win more back. <b>What would you sacrifice?</b>"),
    next: p => (p.use === "mate" ? "They took your gift. <b>Now finish it!</b>" : "They took your gift. <b>Now win it back, and more!</b>"),
    hint: (p, ply) => ({ text: ply === 1 ? "Look at the checks and captures that seem <b>too expensive</b>. What would happen if they took your piece?"
      : p.use === "mate" ? "Your gift pulled a guard out of place. Look at every check." : "Your gift pulled one of them out of place. Look for a fork, a check or a free piece." }),
    slip: (p, ply) => (ply === 1 ? "That's a safe move, but there's a braver one. Which piece could you give up?" : "You gave something up for this moment! Look again at your checks and captures."),
    key(p, g) {
      const on = lastTo(g);
      p.gave = at(g, on);
      return { mark: { type: "gift", on }, splash: "Sacrifice!", text: `You're offering your <b>${p.gave}</b>! Let's see if they take it…`, praise: "" };
    },
    after: () => null,
    done: (p, g, move) => ({ mark: { type: "shield", on: [move.to] }, splash: "Worth it!", text: `You gave up your ${p.gave}, and won back more!`,
      praise: `<b>It was worth it!</b> You gave up your ${p.gave}, but you ended up ahead. You looked past the first move.` }),
    mate: p => ({ praise: p.gave ? `<b>Checkmate!</b> You gave up your ${p.gave}, and it won the battle. A sacrifice isn't losing a piece. It's <b>paying for something better</b>.` : "<b>Checkmate!</b> You found your own way to win." }),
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
    next: () => "Keep going.",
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
    next: () => "Keep going.",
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
    // best: his fewest moves so far, when he plays the same siege again
    praise: (n, least, best) => {
      const did = `<b>Checkmate!</b> You did it in ${n} ${n === 1 ? "move" : "moves"}.`;
      if (n <= least) return `${did} Nobody could do it faster!`;
      if (!best) return `${did} The fastest way was ${least}.`;
      if (best <= least) return `${did} Your best is ${best}, and nobody could beat that.`;
      return `${did} ${n < best ? `That beats your ${best}!` : n > best ? `Your best is ${best}.` : "The same as your best."} The fastest way is ${least}.`;
    },
    rematch: (best, least) => `The same siege, from the start. ${best > least ? `Your best is ${best} moves. Can you do it in <b>${least}</b>?` : "Can you do it again?"}`,
    box: boxMark,
  };

  return { fork, pin, skewer, reveal, gift, back, hang, mate1, threat, pawn, finish, markFor };
})();
