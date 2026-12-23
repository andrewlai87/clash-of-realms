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
 */
const Ideas = (() => {

  const NAMES = Pieces.NAMES;
  const the = name => (name.startsWith("Nyx") ? name : "the " + name);       // Nyx is a name, not a kind of creature
  const The = name => { const t = the(name); return t[0].toUpperCase() + t.slice(1); };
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

  // a lesson's mark, written "fork", "trap" or "pin c6"
  function markFor(spec, g) {
    const [type, sq] = spec.split(" ");
    if (type === "fork") return g.history.map(h => h.move.to).reverse().map(t => g.board[t] && g.board[t][0] === "w" && forkMark(g, t)).find(Boolean);
    if (type === "pin") return pinMark(g, Engine.sqIndex(sq), "b");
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

  return { fork, pin, back, hang, mate1, markFor };
})();
