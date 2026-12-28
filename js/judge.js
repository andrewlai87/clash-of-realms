"use strict";

/*
 * judge.js — asks Stockfish how good a move was, for the Game Review. The
 * engine (assets/stockfish) runs in a worker of its own and is only awake
 * while there is something to judge. The levels he plays against don't use it.
 *
 * Answers have the same shape as AI.weigh, plus sharp: true and pv, how it
 * expects the game to go on. If the engine
 * can't be used here, the answer is null, and AI.weigh does the job instead.
 */
const Judge = (() => {

  const ENGINE = "assets/stockfish/stockfish-19-lite-single.js";
  const NODES = 100000, CLOSE = 250000, HARD = 500000;      // positions to look at: about a tenth of a second on a computer; for a close call; and a really long look
  const PATIENCE = 15000;                          // silent for this long: it has died
  const DOWNLOAD = 15000, START = 10000;            // the first time it has to be fetched; after that it starts at once, or never
  const FULL = AI.MATE + 1000;

  let worker = null, awake = null, hear = null, failures = 0, laps = 0;      // laps: how often it has been put to rest
  let turn = Promise.resolve();                    // one question at a time
  const known = new Map();                         // the game so far -> what was found, so no position is searched twice

  // Say something, and collect what comes back up to the line that matches. Null if it stays silent.
  function say(lines, until, patience) {
    const w = worker;
    return new Promise(resolve => {
      const got = [], end = v => { clearTimeout(timer); if (hear === listen) hear = null; resolve(v); };
      const timer = setTimeout(() => end(null), patience);
      const listen = hear = l => {
        if (l === null) return end(null);             // told to rest: whoever is next mustn't wait for this
        if (w !== worker) return;
        got.push(l);
        if (until.test(l)) end(got);
      };
      for (const l of lines) w.postMessage(l);
    });
  }

  function wake() {
    return awake = awake || (async () => {
      if (failures > 1 || typeof Worker === "undefined" || typeof WebAssembly === "undefined") return false;
      let w = null;
      const lap = laps;
      try {
        // fetched here first, so a slow connection can be told from an engine that won't start
        const there = await Promise.race([
          Promise.all([ENGINE, ENGINE.replace(/js$/, "wasm")].map(u => fetch(u).then(r => r.arrayBuffer().then(() => r.ok)))),
          new Promise(done => setTimeout(() => done([false]), DOWNLOAD)),
        ]);
        if (lap !== laps) return false;                // told to rest meanwhile
        if (!there.every(Boolean)) throw new Error("not here");
        w = worker = new Worker(ENGINE);
        w.onmessage = e => { if (hear && w === worker) hear(String(e.data)); };
        w.onerror = e => { if (e.preventDefault) e.preventDefault(); if (hear && w === worker) hear(null); };
        if (await say(["uci"], /^uciok/, START) && await say(["isready"], /^readyok/, START)) return true;
      } catch (e) { /* no connection, or a browser that won't run it */ }
      if (lap === laps) { failures += w ? 2 : 1; rest(); }       // (otherwise it was told to rest)
      return false;
    })();
  }

  // let go of the engine and the memory it uses; it wakes again when asked something
  function rest() {
    laps++;
    if (worker) worker.terminate();
    worker = awake = null;
    const h = hear;
    hear = null;
    if (h) h(null);
    known.clear();
  }

  const nameOf = m => Engine.sqName(m.from) + Engine.sqName(m.to) + (m.promo || "");

  // the last thing it said about each line it looked at, best line first: { top, depth, pv }
  function read(out) {
    const lines = [];
    for (const l of out) {
      const m = l.match(/ depth (\d+) .*score (cp|mate) (-?\d+)\b(?! (?:upper|lower)bound)/), n = l.match(/ multipv (\d+)/);
      if (m) lines[n ? n[1] - 1 : 0] = { depth: +m[1], pv: (l.split(" pv ")[1] || "").split(" "), top: m[2] === "cp" ? +m[3] : +m[3] > 0 ? FULL - 2 * m[3] : -FULL - 2 * m[3] };
    }
    return lines.filter(Boolean);
  }

  // The best move in a position, and its score for the side to move.
  // `hard`: look for longer ("close": not quite as long). `but`: as if this move weren't allowed. A game that didn't begin like any other says where in `root`.
  async function look(game, hard, but) {
    if (!Engine.ordinary(game.board)) return null;      // it's only made for armies of up to 16
    const start = game.root ? "fen " + game.root : "startpos";
    const line = game.history.map(h => nameOf(h.move)).join(" ") + (but ? " but " + nameOf(but) : "");
    if (!game.root && game.history.length !== (game.fullmove - 1) * 2 + (game.turn === "b" ? 1 : 0)) return null;      // not a whole game: it wouldn't know the position
    const have = known.get(start + line);
    const nodes = !hard ? NODES : hard === "close" ? CLOSE : HARD;
    if (have && have.nodes >= nodes) return have;
    if (!await wake()) return null;
    const w = worker, out = await say([`position ${start} moves ${line.split(" but ")[0]}`, `go nodes ${nodes} movetime ${{ [NODES]: 700, [CLOSE]: 1500, [HARD]: 2500 }[nodes]}` + (but ? " searchmoves " + game.legalMoves().map(nameOf).filter(n => n !== nameOf(but)).join(" ") : "")], /^bestmove/, PATIENCE);
    if (!out) {
      if (w === worker) { failures++; rest(); }
      return null;
    }
    const word = out[out.length - 1].split(" ")[1], best = game.legalMoves().find(m => nameOf(m) === word);
    const said = read(out)[0];
    if (!best || !said) return null;
    const { top, depth, pv } = said;
    const found = { best, top, depth, pv, nodes, hard: nodes === HARD };
    known.set(start + line, found);
    return found;
  }

  // What he could do if the enemy did nothing about his last move: the same board, with him to move again.
  async function passNow(after, hard) {
    const there = Engine.toFEN({ board: after.board, turn: Engine.other(after.turn), castling: after.castling });
    if (after.inCheck() || !await wake()) return null;
    const out = await say([`position fen ${there}`, hard ? `go nodes ${HARD} movetime 2500` : `go nodes ${NODES / 2} movetime 400`], /^bestmove/, PATIENCE);
    const l = out && read(out);
    return l && l[0] ? l[0] : null;
  }

  // the enemy's best answers (up to four), best first
  async function answersNow(after) {
    if (!await wake()) return null;
    const w = worker, line = after.history.map(h => nameOf(h.move)).join(" ");
    const out = await say(["setoption name MultiPV value 4", `position startpos moves ${line}`, `go nodes ${HARD / 2} movetime 2000`], /^bestmove/, PATIENCE);
    if (w === worker) w.postMessage("setoption name MultiPV value 1");
    return out && read(out);
  }

  // How good was this move, next to the best there was? Without a move, only the best.
  async function weighNow(game, move, hard) {
    const here = await look(game, hard);
    if (!here) return null;
    const { best, top, depth, pv } = here, long = here.hard, only = game.legalMoves().length === 1;
    if (!move) return { best, top, mine: top, depth, pv, only, sharp: true, hard: long };
    const after = Object.assign(new Engine.Game(), game, { board: game.board.slice(), castling: { ...game.castling }, history: game.history.slice() });
    after.make(after.legalMoves().find(m => nameOf(m) === nameOf(move)));
    const st = after.status();
    if (st.over) return { best, top, mine: st.reason === "checkmate" ? FULL : 0, depth, pv, only, sharp: true, hard: long };
    const next = await look(after, hard);
    return next && { best, top, mine: -next.top, depth, pv, only, sharp: true, hard: long && next.hard };
  }

  const weigh = (game, move, hard) => (turn = turn.then(() => weighNow(game, move, hard)).catch(() => null));

  // the score of the best move there was apart from this one; null if it can't say
  const without = (game, move, hard) => (turn = turn.then(() => look(game, hard, move)).then(found => found && found.top).catch(() => null));

  const pass = (after, hard) => (turn = turn.then(() => passNow(after, hard)).catch(() => null));
  const answers = after => (turn = turn.then(() => answersNow(after)).catch(() => null));

  return { weigh, without, pass, answers, rest };
})();
