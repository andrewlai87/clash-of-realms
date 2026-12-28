"use strict";

/*
 * ai.js — computer opponent. Iterative-deepening negamax with alpha-beta
 * pruning, quiescence search (captures + forced check-evasions), killer-move
 * + MVV-LVA move ordering, and a material + piece-square-table evaluation
 * (bishop pair, doubled/passed pawns, tapered king safety).
 *
 * Six difficulty levels, made for a nine-year-old to climb: Medium is meant to
 * be a fair fight for a solid young player. The first five look a fixed number
 * of moves ahead, and now and then they overlook what can be taken back, as
 * children do (see `overlook`). Only Archmage gets a few seconds to search as
 * deep as it can. The advisor isn't an opponent: hints and the quests ask it.
 *
 * In the page the search runs in a worker (ai-worker.js), so nothing freezes.
 */
const AI = (() => {

  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
  const MATE_SCORE = 100000;
  const MAX_QPLY = 8;

  // Piece-square tables from white's perspective, index 0 = a8.
  const PST = {
    p: [
       0,  0,  0,  0,  0,  0,  0,  0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 30, 30, 20, 10, 10,
       5,  5, 10, 25, 25, 10,  5,  5,
       0,  0,  0, 20, 20,  0,  0,  0,
       5, -5,-10,  0,  0,-10, -5,  5,
       5, 10, 10,-20,-20, 10, 10,  5,
       0,  0,  0,  0,  0,  0,  0,  0,
    ],
    n: [
      -50,-40,-30,-30,-30,-30,-40,-50,
      -40,-20,  0,  0,  0,  0,-20,-40,
      -30,  0, 10, 15, 15, 10,  0,-30,
      -30,  5, 15, 20, 20, 15,  5,-30,
      -30,  0, 15, 20, 20, 15,  0,-30,
      -30,  5, 10, 15, 15, 10,  5,-30,
      -40,-20,  0,  5,  5,  0,-20,-40,
      -50,-40,-30,-30,-30,-30,-40,-50,
    ],
    b: [
      -20,-10,-10,-10,-10,-10,-10,-20,
      -10,  0,  0,  0,  0,  0,  0,-10,
      -10,  0,  5, 10, 10,  5,  0,-10,
      -10,  5,  5, 10, 10,  5,  5,-10,
      -10,  0, 10, 10, 10, 10,  0,-10,
      -10, 10, 10, 10, 10, 10, 10,-10,
      -10,  5,  0,  0,  0,  0,  5,-10,
      -20,-10,-10,-10,-10,-10,-10,-20,
    ],
    r: [
       0,  0,  0,  0,  0,  0,  0,  0,
       5, 10, 10, 10, 10, 10, 10,  5,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
       0,  0,  0,  5,  5,  0,  0,  0,
    ],
    q: [
      -20,-10,-10, -5, -5,-10,-10,-20,
      -10,  0,  0,  0,  0,  0,  0,-10,
      -10,  0,  5,  5,  5,  5,  0,-10,
       -5,  0,  5,  5,  5,  5,  0, -5,
        0,  0,  5,  5,  5,  5,  0, -5,
      -10,  5,  5,  5,  5,  5,  0,-10,
      -10,  0,  5,  0,  0,  0,  0,-10,
      -20,-10,-10, -5, -5,-10,-10,-20,
    ],
    k: [
      -30,-40,-40,-50,-50,-40,-40,-30,
      -30,-40,-40,-50,-50,-40,-40,-30,
      -30,-40,-40,-50,-50,-40,-40,-30,
      -30,-40,-40,-50,-50,-40,-40,-30,
      -20,-30,-30,-40,-40,-30,-30,-20,
      -10,-20,-20,-20,-20,-20,-20,-10,
       20, 20,  0,  0,  0,  0, 20, 20,
       20, 30, 10,  0,  0, 10, 30, 20,
    ],
    // used once material thins out — encourages king centralization for endgames
    k_end: [
      -50,-40,-30,-20,-20,-30,-40,-50,
      -30,-20,-10,  0,  0,-10,-20,-30,
      -30,-10, 20, 30, 30, 20,-10,-30,
      -30,-10, 30, 40, 40, 30,-10,-30,
      -30,-10, 30, 40, 40, 30,-10,-30,
      -30,-10, 20, 30, 30, 20,-10,-30,
      -30,-30,  0,  0,  0,  0,-30,-30,
      -50,-30,-30,-30,-30,-30,-30,-50,
    ],
  };

  // bonus for a passed pawn, indexed by ranks advanced from its start rank
  const PASSED_BONUS = [0, 6, 10, 18, 28, 42, 60, 0];

  // `slips`: how often a move is made carelessly; `worst`: the most such a move may
  // cost, in hundredths of a pawn. `jitter` blurs the choice between similar moves.
  const LEVELS = {
    squire:    { label: "Squire",      depth: 1, jitter: 140, slips: 0.35, worst: 1000 },
    manatarms: { label: "Man-at-Arms", depth: 1, jitter: 140, slips: 0.2,  worst: 550 },
    knight:    { label: "Knight",      depth: 2, jitter: 80,  slips: 0.4,  worst: 350 },
    champion:  { label: "Champion",    depth: 2, jitter: 50,  slips: 0.1,  worst: 350 },
    warlord:   { label: "Warlord",     depth: 3, jitter: 30,  slips: 0.1,  worst: 350 },
    archmage:  { label: "Archmage",    timeMs: 2800, maxDepth: 14 },
    advisor:   { label: "Advisor",     timeMs: 900,  maxDepth: 10 },
  };

  // thrown to unwind the search stack the instant the time budget expires;
  // every make()/undo() pair below is wrapped in try/finally specifically
  // so this exception can propagate through many recursion levels without
  // ever leaving the live `game` object with an un-undone move.
  class TimeUp extends Error {}
  const TIME_UP = new TimeUp();

  let deadline = Infinity;
  let nodeCount = 0;
  let seen = new Set();   // positions this game has already been through
  let rungs = MAX_QPLY;   // how many captures in a row quiesce() follows
  let killers = [];   // killers[ply] = [move, move] — quiet moves that caused cutoffs

  function resetSearch(dl) {
    deadline = dl;
    nodeCount = 0;
    killers = [];
  }

  function checkTime() {
    if (performance.now() > deadline) throw TIME_UP;
  }

  function isPassed(B, i, color) {
    const file = i & 7, rank = i >> 3;
    const dir = color === "w" ? -1 : 1;
    for (let r = rank + dir; r >= 0 && r < 8; r += dir) {
      for (let df = -1; df <= 1; df++) {
        const f = file + df;
        if (f < 0 || f > 7) continue;
        const q = B[r * 8 + f];
        if (q && q[1] === "p" && q[0] !== color) return false;
      }
    }
    return true;
  }

  // Evaluation from white's perspective.
  function evaluate(game) {
    const B = game.board;
    let score = 0;
    let wBishops = 0, bBishops = 0;
    const filesW = new Array(8).fill(0), filesB = new Array(8).fill(0);
    let nonPawnMaterial = 0;
    for (let i = 0; i < 64; i++) {
      const p = B[i];
      if (!p) continue;
      if (p[1] === "p") (p[0] === "w" ? filesW : filesB)[i & 7]++;
      else if (p[1] !== "k") nonPawnMaterial += VAL[p[1]];
      if (p[1] === "b") { if (p[0] === "w") wBishops++; else bBishops++; }
    }
    const endgame = nonPawnMaterial <= 2400;
    for (let i = 0; i < 64; i++) {
      const p = B[i];
      if (!p) continue;
      const idx = p[0] === "w" ? i : i ^ 56;
      const pst = p[1] === "k" ? (endgame ? PST.k_end[idx] : PST.k[idx]) : PST[p[1]][idx];
      let v = VAL[p[1]] + pst;
      if (p[1] === "p" && isPassed(B, i, p[0])) {
        const rank = i >> 3;
        v += PASSED_BONUS[p[0] === "w" ? 7 - rank : rank];
      }
      score += p[0] === "w" ? v : -v;
    }
    if (wBishops >= 2) score += 30;
    if (bBishops >= 2) score -= 30;
    for (let f = 0; f < 8; f++) {
      if (filesW[f] > 1) score -= 14 * (filesW[f] - 1);
      if (filesB[f] > 1) score += 14 * (filesB[f] - 1);
    }
    return score;
  }

  function isCapture(game, m) {
    return !!game.board[m.to] || m.flags === "ep";
  }

  function sameMove(a, b) {
    return a.from === b.from && a.to === b.to && a.promo === b.promo;
  }

  function moveScore(game, m, ply) {
    if (isCapture(game, m)) {
      const victim = m.flags === "ep" ? VAL.p : VAL[game.board[m.to][1]];
      const attacker = VAL[game.board[m.from][1]];
      return 100000 + victim * 10 - attacker;   // MVV-LVA
    }
    if (m.promo === "q") return 95000;
    const k = killers[ply];
    if (k) {
      if (sameMove(k[0], m)) return 90000;
      if (k[1] && sameMove(k[1], m)) return 89000;
    }
    return 0;
  }

  function orderMoves(game, moves, ply) {
    moves.sort((a, b) => moveScore(game, b, ply) - moveScore(game, a, ply));
  }

  function addKiller(ply, m) {
    const k = killers[ply] || [];
    if (k[0] && sameMove(k[0], m)) return;
    killers[ply] = [m, k[0]].filter(Boolean).slice(0, 2);
  }

  // Quiescence: resolve captures (and, if in check, all evasions — a check
  // can't be safely ignored just because there's no capture available) so
  // the fixed-depth cutoff doesn't mistake "about to lose the queen" for a
  // quiet position.
  function quiesce(game, alpha, beta, qply) {
    nodeCount++;
    if ((nodeCount & 255) === 0) checkTime();
    const mover = game.turn;
    const inCheck = game.inCheck(mover);
    let best = inCheck ? -Infinity : (mover === "w" ? evaluate(game) : -evaluate(game));
    if (!inCheck) {
      if (best >= beta) return beta;
      if (best > alpha) alpha = best;
    }
    // still in check after all that: judge the board as it stands. (An endless score
    // here once spoiled every move, and the computer had none to play.)
    if (qply >= rungs) return inCheck ? (mover === "w" ? evaluate(game) : -evaluate(game)) : alpha;
    const pseudo = game.pseudoMoves(mover);
    const moves = inCheck ? pseudo : pseudo.filter(m => isCapture(game, m) || m.promo === "q");
    orderMoves(game, moves, qply);
    let hasLegal = false;
    for (const m of moves) {
      game.make(m);
      if (game.inCheck(mover)) { game.undo(); continue; }
      hasLegal = true;
      let score;
      try { score = -quiesce(game, -beta, -alpha, qply + 1); }
      finally { game.undo(); }
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    if (inCheck && !hasLegal) return -MATE_SCORE - (MAX_QPLY - qply);
    return best;
  }

  function search(game, depth, alpha, beta, ply) {
    nodeCount++;
    if ((nodeCount & 255) === 0) checkTime();
    if (depth <= 0) return quiesce(game, alpha, beta, 0);
    if (game.halfmove >= 100 || game.insufficient()) return 0;
    const mover = game.turn;
    const moves = game.pseudoMoves(mover);
    orderMoves(game, moves, ply);
    let hasLegal = false;
    let best = -Infinity;
    for (const m of moves) {
      game.make(m);
      if (game.inCheck(mover)) { game.undo(); continue; }
      hasLegal = true;
      let score;
      try { score = -search(game, depth - 1, -beta, -alpha, ply + 1); }
      finally { game.undo(); }
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (!isCapture(game, m)) addKiller(ply, m);
        break;
      }
    }
    if (!hasLegal) return game.inCheck(mover) ? -MATE_SCORE - depth : 0;
    return best;
  }

  // Going back to a position is a step toward a draw, so it's worth nothing: whoever
  // is winning finds something better, and whoever is losing is glad of it.
  const again = game => seen.size > 1 && seen.has(game.key());

  // A careless move: it likes how the board looks right after moving, and doesn't
  // think about the answer. So a piece is left where it can be taken, or a threat
  // is missed. Moves that would cost more than `worst` are spared.
  function overlook(game, scored, top, worst) {
    const side = game.turn === "w" ? 1 : -1;
    let best = null, bestLook = -Infinity;
    for (const { m, s } of scored) {
      if (top - s > worst) continue;
      game.make(m);
      const look = side * evaluate(game) + (Math.random() * 2 - 1) * 120;
      game.undo();
      if (look > bestLook) { bestLook = look; best = m; }
    }
    return best;
  }

  // Levels 1-5: a single fixed-depth search, fast enough to stay synchronous.
  function bestMoveFixed(game, cfg) {
    const moves = game.legalMoves();
    if (moves.length === 0) return null;
    for (let i = moves.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [moves[i], moves[j]] = [moves[j], moves[i]];
    }
    orderMoves(game, moves, 0);
    let best = null, bestScore = -Infinity, top = -Infinity;
    const scored = [];
    for (const m of moves) {
      game.make(m);
      let s;
      try { s = again(game) ? 0 : -search(game, cfg.depth - 1, -Infinity, Infinity, 1); }
      finally { game.undo(); }
      scored.push({ m, s });
      top = Math.max(top, s);
      if (cfg.jitter) s += (Math.random() * 2 - 1) * cfg.jitter;
      if (s > bestScore) { bestScore = s; best = m; }
    }
    if (top < MATE_SCORE - 1000 && Math.random() < cfg.slips) return overlook(game, scored, top, cfg.worst) || best;
    return best || moves[0];
  }

  // Archmage and the advisor: iterative deepening against a wall-clock budget. Only a
  // fully-completed depth's result is ever trusted — if TimeUp cuts a
  // deeper iteration short, its partial results are discarded and the
  // previous (shallower) iteration's best move is returned instead.
  // Root moves are re-ordered by score after each completed depth so the
  // next iteration tries the likely-best move first (a cheap stand-in for
  // full PV move ordering).
  // `sharp` stops looking at a root move once it can't beat the best so far. It
  // sees further in the same time; hints use it, and Archmage keeps the
  // strength it was tuned to.
  async function iterativeDeepen(game, cfg, sharp) {
    let ordering = game.legalMoves();
    if (ordering.length === 0) return null;
    if (ordering.length === 1) return ordering[0];
    let best = null;
    for (let depth = 1; depth <= cfg.maxDepth; depth++) {
      let iterBest = null, iterScore = -Infinity;
      const scored = [];
      try {
        for (const m of ordering) {
          game.make(m);
          let s;
          try { s = again(game) ? 0 : -search(game, depth - 1, -Infinity, sharp ? -iterScore : Infinity, 1); }
          finally { game.undo(); }
          scored.push({ m, s });
          if (s > iterScore) { iterScore = s; iterBest = m; }
        }
      } catch (e) {
        if (e === TIME_UP) break;
        throw e;
      }
      best = iterBest;
      scored.sort((a, b) => b.s - a.s);
      ordering = scored.map(x => x.m);
      if (Math.abs(iterScore) > MATE_SCORE - 1000) break;   // forced mate found — no need to go deeper
      if (performance.now() > deadline) break;
      await new Promise(res => setTimeout(res, 0));         // yield so the board keeps animating while "thinking"
    }
    return best || ordering[0];
  }

  async function decide(game, level, hintMs) {
    const cfg = LEVELS[level] || LEVELS.knight;
    seen = new Set(game.seen || game.recent());
    if (!Engine.ordinary(game.board)) return decideHuge(game, cfg, hintMs);
    if (typeof cfg.timeMs === "number") {
      resetSearch(performance.now() + (hintMs || cfg.timeMs));
      return await iterativeDeepen(game, cfg, !!hintMs);
    }
    resetSearch(Infinity);
    return bestMoveFixed(game, cfg);
  }

  // Armies too big for a real game (from the analysis board): every level looks as far as
  // it can in about a second, and the easy ones are still careless now and then.
  async function decideHuge(game, cfg, hintMs) {
    rungs = 2;
    try {
      const careless = !hintMs && cfg.slips && Math.random() < cfg.slips;
      resetSearch(performance.now() + (hintMs || 900));
      if (careless) {
        try { return bestMoveFixed(game, { depth: 1, slips: 1, worst: cfg.worst }); }
        catch (e) { if (e !== TIME_UP) throw e; return game.legalMoves()[0] || null; }
      }
      return await iterativeDeepen(game, { maxDepth: cfg.maxDepth || cfg.depth }, true);
    } finally { rungs = MAX_QPLY; }
  }

  // Looking back at a move that was played: how good was it, next to the best there was?
  // Both are searched equally deep, so the scores can be compared. Scores are in hundredths
  // of a pawn, for the side that moved. At least two moves deep, however long that takes.
  // With armies too big for a real game, that could be minutes: then it's a quick guess.
  function weigh(game, move, ms) {
    const before = [deadline, nodeCount, killers, seen], huge = !Engine.ordinary(game.board);
    if (huge) rungs = 2;
    const legal = game.legalMoves(), played = legal.find(m => sameMove(m, move));
    seen = new Set(game.seen || game.recent());
    resetSearch(Infinity);
    const until = performance.now() + ms;
    let order = [played, ...legal.filter(m => m !== played)], found = null;
    try {
      for (let depth = 1; depth <= 12; depth++) {
        if (depth > (huge ? 1 : 2)) deadline = until;
        const scored = [];
        let top = -Infinity, best = null, mine = null;
        for (const m of order) {
          game.make(m);
          let s;
          try { s = again(game) ? 0 : -search(game, depth - 1, -Infinity, m === played ? Infinity : -top, 1); }
          finally { game.undo(); }
          if (m === played) mine = s;
          if (s > top) { top = s; best = m; }
          scored.push({ m, s });
        }
        found = { best: mine >= top ? played : best, top, mine, depth, only: legal.length === 1 };
        if (found.only || mine > MATE_SCORE - 1000 || top < 1000 - MATE_SCORE || performance.now() > until) break;
        order = scored.sort((a, b) => b.s - a.s).map(x => x.m);
      }
    } catch (e) {
      if (e !== TIME_UP) throw e;
    } finally {
      [deadline, nodeCount, killers, seen] = before;
      rungs = MAX_QPLY;
    }
    return found;
  }

  // ---------- thinking in the background ----------

  const PATIENCE = 20000;               // a worker silent for this long has died
  let worker = null, asked = 0, waiting = null;
  let alone = typeof window === "undefined" || typeof Worker === "undefined";     // no worker to ask: think right here

  function dismiss() {
    if (worker) worker.terminate();
    worker = null;
  }

  function hire() {
    worker = new Worker("js/ai-worker.js");
    worker.onmessage = ({ data }) => { if (waiting && data.id === waiting.id) waiting.answer(data.move); };
    worker.onerror = () => { if (waiting) waiting.giveUp(); };
  }

  // Resolves the chosen move. `hintMs` asks for a hint: the best move that can be
  // found in that time (ask the advisor).
  // Only the latest question matters: asking again drops the one before, which
  // then resolves null.
  function bestMove(game, level, hintMs) {
    if (alone) return decide(game, level, hintMs);
    if (waiting) { dismiss(); waiting.answer(null); }
    const { board, turn, castling, ep, halfmove, fullmove } = game;
    const position = { board: board.slice(), turn, castling: { ...castling }, ep, halfmove, fullmove, seen: game.recent() };
    return new Promise((resolve, reject) => {
      const id = ++asked;
      const finish = () => { clearTimeout(timer); waiting = null; };
      const giveUp = () => {
        finish();
        dismiss();
        alone = true;
        const copy = Object.assign(new Engine.Game(), position);
        setTimeout(() => decide(copy, level, hintMs).then(resolve, reject), 30);      // let the screen paint first
      };
      const timer = setTimeout(giveUp, PATIENCE);
      waiting = { id, answer: move => { finish(); resolve(move); }, giveUp };
      try {
        if (!worker) hire();
        worker.postMessage({ id, position, level, hintMs });
      } catch (e) { giveUp(); }
    });
  }

  // Weighs a move in the background, with a helper of its own, so a game being played
  // isn't disturbed. Ask for one at a time.
  let judge = null, judging = null;
  function weighLater(game, move, ms) {
    const { board, turn, castling, ep, halfmove, fullmove } = game;
    const position = { board: board.slice(), turn, castling: { ...castling }, ep, halfmove, fullmove, seen: game.recent() };
    const here = () => new Promise(r => setTimeout(() => r(weigh(Object.assign(new Engine.Game(), position), move, ms)), 30));
    if (alone) return here();
    return new Promise(resolve => {
      const giveUp = () => { stopWeighing(); alone = true; here().then(resolve); };
      const timer = setTimeout(giveUp, PATIENCE);
      judging = { answer: v => { clearTimeout(timer); judging = null; resolve(v); }, drop: () => { clearTimeout(timer); judging = null; } };
      try {
        if (!judge) {
          judge = new Worker("js/ai-worker.js");
          judge.onmessage = ({ data }) => { if (judging) judging.answer(data.verdict); };
          judge.onerror = giveUp;
        }
        judge.postMessage({ position, move, ms });
      } catch (e) { giveUp(); }
    });
  }
  function stopWeighing() {
    if (judging) judging.drop();
    if (judge) judge.terminate();
    judge = null;
  }

  // Every legal move with its score for the side to move. Used by tools/puzzles.
  function rate(game, depth) {
    resetSearch(Infinity);
    return game.legalMoves().map(m => {
      game.make(m);
      try { return { m, s: -search(game, depth - 1, -Infinity, Infinity, 1) }; }
      finally { game.undo(); }
    });
  }

  return { bestMove, weigh, weighLater, stopWeighing, rate, evaluate, LEVELS, MATE: MATE_SCORE - 1000 };
})();

if (typeof module !== "undefined") module.exports = AI;
