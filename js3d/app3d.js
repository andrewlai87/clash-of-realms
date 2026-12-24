"use strict";

/*
 * app3d.js — game flow for the 3D board: input, AI turns, battles,
 * promotion, undo, status text, captured trays. Mirrors app.js but
 * renders through Board3D instead of the DOM board.
 */
(() => {

  const game = new Engine.Game();

  const state = {
    mode: "ai",
    aiLevel: "knight",
    playerColor: "w",
    battles: true,
    selected: null,
    legal: [],
    lastMove: null,
    busy: false,
    over: false,
    hint: null,         // { from, to } drawn as green rings
    mark: null,         // a chess idea lit up on the board (see js/quests/ideas.js)
  };
  let epoch = 0;        // bumped whenever the position is replaced, so stale AI replies are dropped

  // While a quest runs it owns the board: moves go to quest.onMove, not the game.
  const quest = { on: false, locked: true, color: "w", onMove: null, saved: null };

  const statusMsg = document.getElementById("status-msg");
  const turnBanner = document.getElementById("turn-banner");
  const capturedW = document.getElementById("captured-w");
  const capturedB = document.getElementById("captured-b");

  Board3D.init(document.getElementById("board3d"), onSquareClick);
  FlatBoard.init(document.getElementById("board3d-wrap"), onSquareClick, () => {
    if (FlatBoard.on) Battle3D.skip();       // switching to the flat view ends a fight in progress
    Board3D.setCovered(FlatBoard.on);
    refreshMarkers();
  });
  Board3D.setCovered(FlatBoard.on);

  // ---------- status / trays ----------

  function factionName(c) { return c === "w" ? "The Ivory Order" : "The Obsidian Legion"; }

  function refreshStatus(extra) {
    if (state.over) return;
    const c = game.turn;
    turnBanner.innerHTML = `<span class="shield ${c === "w" ? "shield-w" : "shield-b"}"></span> ${factionName(c)} to move`;
    if (extra) statusMsg.textContent = extra;
    else if (game.inCheck()) statusMsg.textContent = "⚠ The " + (c === "w" ? "Ivory" : "Obsidian") + " King is in peril — check!";
    else statusMsg.textContent = state.mode === "ai" && c !== state.playerColor ? "The enemy plots its move…" : "";
  }

  function refreshMarkers() {
    state.legal = state.over ? [] : game.legalMoves();
    Board3D.setLastMove(state.lastMove);
    Board3D.setCheck(game.inCheck() ? game.kingSq(game.turn) : null);
    Board3D.setSelection(state.selected, state.legal, game);
    Board3D.setHint(state.hint);
    syncFlat();
  }

  function syncFlat() {
    FlatBoard.render({
      board: game.board, selected: state.selected, legal: state.legal, last: state.lastMove,
      check: game.inCheck() ? game.kingSq(game.turn) : null, hint: state.hint, mark: state.mark,
    });
  }

  function renderCaptured() {
    const fallen = { w: [], b: [] };
    for (const u of game.history) if (u.captured) fallen[u.captured[0]].push(u.captured);
    const order = { q: 0, r: 1, b: 2, n: 3, p: 4 };
    for (const c of ["w", "b"]) {
      const host = c === "w" ? capturedW : capturedB;
      fallen[c].sort((a, b) => order[a[1]] - order[b[1]]);
      host.innerHTML = fallen[c].length
        ? fallen[c].map(p => Pieces.svg(p[1], p[0])).join("")
        : `<span class="none">none yet</span>`;
    }
  }

  // ---------- input ----------

  let assembled = false;           // have all the pieces arrived?

  function onSquareClick(i) {
    if (!assembled || state.busy || state.over) return;
    if (quest.on) { if (quest.locked || game.turn !== quest.color) return; }
    else if (state.mode === "ai" && game.turn !== state.playerColor) return;
    const p = game.board[i];
    if (state.selected != null) {
      const candidates = state.legal.filter(m => m.from === state.selected && m.to === i);
      if (candidates.length) {
        state.selected = null;
        Board3D.setSelection(null, [], game);
        if (candidates[0].promo) {
          choosePromotion(game.turn).then(promoType => {
            submitMove(candidates.find(m => m.promo === promoType));
          });
        } else {
          submitMove(candidates[0]);
        }
        return;
      }
    }
    if (p && p[0] === game.turn) {
      state.selected = state.selected === i ? null : i;
      if (state.selected != null) Sound.select();
    } else {
      state.selected = null;
    }
    refreshMarkers();
  }

  function submitMove(move) {
    if (!quest.on) return executeMove(move);
    if (!quest.locked && quest.onMove) quest.onMove(move);
  }

  // ---------- hints ----------

  const SQ = i => "abcdefgh"[i % 8] + (8 - Math.floor(i / 8));
  let hintId = 0;

  function clearHint() {
    hintId++;
    state.hint = null;
    Board3D.setHint(null);
    syncFlat();
    if (statusMsg.textContent.startsWith("💡")) statusMsg.textContent = "";
  }

  async function showHint() {
    if (state.busy || state.over) return;
    if (state.mode === "ai" && game.turn !== state.playerColor) return;
    const id = ++hintId;
    statusMsg.textContent = "Your advisors confer…";
    await new Promise(r => setTimeout(r, 30));      // let the message paint before the search
    const move = await AI.bestMove(game, "warlord");
    if (id !== hintId || state.busy || !move) return;     // the position moved on while we thought
    state.selected = null;
    state.hint = move;
    refreshMarkers();
    const foe = move.flags === "ep" ? Engine.other(game.turn) + "p" : game.board[move.to];
    const action = foe ? `takes ${Pieces.NAMES[foe]} on` : "to";
    statusMsg.textContent = `💡 Your advisors suggest: ${Pieces.NAMES[game.board[move.from]]} on ${SQ(move.from)} ${action} ${SQ(move.to)}.`;
  }

  // ---------- moving ----------

  // Act a move out on the board, then make it in the game.
  async function performMove(move, battle) {
    state.busy = true;
    clearHint();
    Board3D.setSelection(null, [], game);
    const attacker = game.board[move.from];
    const capSq = move.flags === "ep" ? move.to + (attacker[0] === "w" ? 8 : -8) : move.to;
    const victim = game.board[capSq];

    const flat = FlatBoard.on;          // the flat view is for thinking: no fights, and no waiting for figures nobody can see
    if (flat) {
      victim ? Sound.clang() : Sound.move();
      await FlatBoard.slide(move);
    } else if (victim && battle) {
      await Battle3D.play(move, game);
    } else if (victim) {
      Sound.clang();
      await Board3D.quickCapture(move, capSq);
    } else {
      Sound.move();
      await Board3D.animateMove(move, game);
    }

    game.make(move);
    flat ? Board3D.syncTo(game) : Board3D.commitMove(move, game);
    state.lastMove = move;
    state.selected = null;
    state.busy = false;
    refreshMarkers();
  }

  async function executeMove(move) {
    await performMove(move, state.battles);
    renderCaptured();
    refreshStatus();

    const st = game.status();
    if (st.over) return endGame(st);
    if (game.inCheck()) Sound.check();

    if (state.mode === "ai" && game.turn !== state.playerColor) aiTurn();
  }

  function aiTurn() {
    state.busy = true;
    const mine = epoch;
    refreshStatus("The enemy plots its move…");
    setTimeout(async () => {
      if (mine !== epoch) return;
      const move = await AI.bestMove(copyOf(game), state.aiLevel);
      if (mine !== epoch) return;       // a new game began while it was thinking
      state.busy = false;
      if (move) executeMove(move);
    }, 450);
  }

  // ---------- promotion ----------

  function choosePromotion(color) {
    return new Promise(resolve => {
      const overlay = document.createElement("div");
      overlay.className = "modal-overlay";
      const box = document.createElement("div");
      box.className = "modal promo-modal";
      box.innerHTML = `<h2>Your Pawn Is Promoted!</h2><p>Choose your champion:</p>`;
      const row = document.createElement("div");
      row.className = "promo-row";
      for (const t of ["q", "r", "b", "n"]) {
        const btn = document.createElement("button");
        btn.className = "promo-btn";
        let art = Pieces.svg(t, color);
        try { art = `<img src="${Board3D.portrait(t, color, 160)}" alt="">`; } catch (e) {}      // the drawn icon is the fallback
        btn.innerHTML = art + `<span>${Pieces.NAMES[color + t]}</span>`;
        btn.addEventListener("click", () => { overlay.remove(); resolve(t); });
        row.appendChild(btn);
      }
      box.appendChild(row);
      overlay.appendChild(box);
      document.body.appendChild(overlay);
    });
  }

  // ---------- game over ----------

  function endGame(st) {
    state.over = true;
    refreshMarkers();
    let title, sub;
    if (st.reason === "checkmate") {
      title = st.result === "w" ? "The Ivory Order Triumphs!" : "The Obsidian Legion Triumphs!";
      sub = "Checkmate — the enemy king has fallen.";
      const humanWon = state.mode !== "ai" || st.result === state.playerColor;
      humanWon ? Sound.fanfare() : Sound.defeat();
    } else {
      title = "An Uneasy Truce";
      sub = st.reason === "stalemate" ? "Stalemate — no legal moves remain."
        : st.reason === "fifty" ? "Draw — fifty moves without progress."
        : "Draw — neither army can force victory.";
      Sound.check();
    }
    turnBanner.textContent = "";
    statusMsg.textContent = sub;

    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.id = "gameover-overlay";
    const box = document.createElement("div");
    box.className = "modal gameover-modal";
    const crown = st.reason === "checkmate"
      ? Pieces.svg("k", st.result) : Pieces.svg("k", "w") + Pieces.svg("k", "b");
    box.innerHTML = `<div class="go-art">${crown}</div><h2>${title}</h2><p>${sub}</p>`;
    const btns = document.createElement("div");
    btns.className = "go-btns";
    const again = document.createElement("button");
    again.className = "btn";
    again.textContent = "⚔ New Campaign";
    again.addEventListener("click", () => { overlay.remove(); newGame(); });
    const view = document.createElement("button");
    view.className = "btn btn-ghost";
    view.textContent = "View Board";
    view.addEventListener("click", () => overlay.remove());
    btns.append(again, view);
    box.appendChild(btns);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
  }

  // ---------- controls ----------

  // a separate copy to think on, so the board is never read mid-search
  function copyOf(g) {
    const c = new Engine.Game();
    Object.assign(c, {
      board: g.board.slice(), turn: g.turn, castling: { ...g.castling }, ep: g.ep,
      halfmove: g.halfmove, fullmove: g.fullmove, history: g.history.slice(),
    });
    return c;
  }

  function newGame() {
    epoch++;
    clearHint();
    document.getElementById("gameover-overlay")?.remove();
    game.load(Engine.START_FEN);
    state.selected = null;
    state.lastMove = null;
    state.busy = false;
    state.over = false;
    Board3D.fullSync(game);
    faceFrom(state.mode === "ai" ? state.playerColor : "w");
    refreshMarkers();
    renderCaptured();
    refreshStatus();
    if (state.mode === "ai" && game.turn !== state.playerColor) aiTurn();
  }

  function faceFrom(color) {
    Board3D.setHome(color, quest.on ? 13 : undefined);      // puzzles need every square in view
    FlatBoard.setSide(color);
  }

  function undo() {
    if (state.busy || game.history.length === 0) return;
    clearHint();
    document.getElementById("gameover-overlay")?.remove();
    state.over = false;
    game.undo();
    if (state.mode === "ai" && game.turn !== state.playerColor && game.history.length) game.undo();
    state.lastMove = game.history.length ? game.history[game.history.length - 1].move : null;
    state.selected = null;
    Board3D.fullSync(game);
    refreshMarkers();
    renderCaptured();
    refreshStatus();
  }

  const $ = id => document.getElementById(id);

  $("mode-select").addEventListener("change", e => {
    state.mode = e.target.value;
    $("ai-options").style.display = state.mode === "ai" ? "" : "none";
    newGame();
  });
  $("level-select").addEventListener("change", e => { state.aiLevel = e.target.value; });
  $("color-select").addEventListener("change", e => { state.playerColor = e.target.value; newGame(); });
  $("btn-new").addEventListener("click", newGame);
  for (const id of ["mode-select", "color-select", "btn-new"]) $(id).disabled = true;      // until the armies are here
  $("btn-undo").addEventListener("click", undo);
  $("btn-flip").addEventListener("click", () => { Board3D.flipCamera(); FlatBoard.flip(); });
  $("btn-hint").addEventListener("click", showHint);
  $("toggle-battles").addEventListener("change", e => { state.battles = e.target.checked; });
  $("toggle-sound").addEventListener("change", e => { Sound.setMuted(!e.target.checked); });
  $("toggle-sound").checked = !Sound.muted;
  $("toggle-scene").checked = Scenery3D.enabled;
  $("toggle-scene").addEventListener("change", e => { e.target.checked = Board3D.setScenery(e.target.checked); });
  $("toggle-gfx").checked = Gfx3D.rich;
  $("toggle-gfx").disabled = !Gfx3D.supported;
  $("toggle-gfx").addEventListener("change", e => { e.target.checked = Board3D.setRichGraphics(e.target.checked); });

  // ---------- quests (js/quests/quests.js drives these) ----------

  let acting = Promise.resolve();       // the move being acted out right now, if any

  window.Realm = {
    get game() { return game; },
    get idle() { return !state.busy; },
    get battles() { return state.battles; },
    copy: () => copyOf(game),

    // set the player's own game aside and hand the board to a quest
    enter(onMove) {
      if (quest.on) { quest.onMove = onMove; return; }
      quest.saved = { g: copyOf(game), lastMove: state.lastMove, over: state.over };
      Object.assign(quest, { on: true, locked: true, onMove });
      state.over = false;
      document.body.classList.add("questing");
      window.dispatchEvent(new Event("resize"));      // the board may change size
      window.scrollTo(0, 0);
    },

    // give the board back, exactly as it was
    async exit() {
      if (!quest.on) return;
      Battle3D.skip();
      await acting;
      Object.assign(quest, { on: false, onMove: null });
      Object.assign(game, quest.saved.g);
      Object.assign(state, { lastMove: quest.saved.lastMove, over: quest.saved.over, selected: null, hint: null, mark: null });
      quest.saved = null;
      document.body.classList.remove("questing");
      window.dispatchEvent(new Event("resize"));
      Board3D.syncTo(game);
      faceFrom(state.mode === "ai" ? state.playerColor : "w");
      refreshMarkers();
      renderCaptured();
      refreshStatus();
    },

    async load(fen, color) {
      await acting;
      game.load(fen);
      quest.color = color;
      quest.locked = true;
      Object.assign(state, { lastMove: null, selected: null, hint: null, mark: null });
      Board3D.syncTo(game);
      faceFrom(color);
      refreshMarkers();
    },

    play(move, battle) {
      acting = performMove(move, battle).then(() => { if (game.inCheck()) Sound.check(); });
      return acting;
    },

    // take back the last `n` half-moves
    rewind(n) {
      while (n-- > 0 && game.history.length) game.undo();
      const h = game.history;
      Object.assign(state, { lastMove: h.length ? h[h.length - 1].move : null, selected: null, hint: null, mark: null });
      Board3D.syncTo(game);
      refreshMarkers();
    },

    lock(on) { quest.locked = on; if (on) state.selected = null; refreshMarkers(); },
    show(marks) { Object.assign(state, marks); refreshMarkers(); },
  };

  // Debug hooks (used by dev tooling; harmless in production)
  window.debugState = () => ({ turn: game.turn, busy: state.busy, over: state.over });
  window.debugBoard = () => game.board.map((p, i) => p ? `${i}:${p}` : null).filter(Boolean).join(" ");
  window.debugClick = sq => onSquareClick(sq);
  window.debugLoad = fen => {
    epoch++;
    clearHint();
    game.load(fen);
    state.selected = null;
    state.lastMove = null;
    state.over = false;
    state.busy = false;
    Board3D.fullSync(game);
    refreshMarkers();
    renderCaptured();
    refreshStatus();
  };

  refreshStatus("Summoning the armies…");
  // pieces take their squares as they arrive; play starts when all are here
  Pieces3D.load((done, total) => {
    Board3D.syncTo(game);
    if (done < total) refreshStatus(`Summoning the armies… ${done} of ${total}`);
  }).then(ok => {
    if (!ok) console.warn("Some characters are unavailable — using built-in pieces.");
    assembled = true;
    for (const id of ["mode-select", "color-select", "btn-new"]) $(id).disabled = false;
    Board3D.syncTo(game);
    refreshMarkers();
    renderCaptured();
    refreshStatus();
    window.dispatchEvent(new Event("armies-ready"));
  });
})();
