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
    aiLevel: "manatarms",
    playerColor: "w",
    battles: true,
    selected: null,
    legal: [],
    lastMove: null,
    busy: false,
    over: false,
    helps: 0,           // hints and undos in this battle
    counted: false,     // has this battle been added to My Progress?
    hint: null,         // { from, to } drawn as green rings
    mark: null,         // a chess idea lit up on the board (see js/quests/ideas.js)
  };
  const LEVELS = Progress.LEVELS;
  let assembled = false;           // have all the pieces arrived?
  let epoch = 0;        // bumped whenever the position is replaced, so stale AI replies are dropped

  // While a quest runs it owns the board: moves go to quest.onMove, not the game.
  const quest = { on: false, locked: true, color: "w", side: null, onMove: null, saved: null, hands: null };      // hands: he is arranging the pieces himself (js/analysis.js)

  const statusMsg = document.getElementById("status-msg");
  const turnBanner = document.getElementById("turn-banner");
  const capturedW = document.getElementById("captured-w");
  const capturedB = document.getElementById("captured-b");

  // Giving orders by dragging. A drag ends in the same place as two taps would.
  const orders = {
    canGo: sq => quest.hands ? !!game.board[sq] : mayCommand() && state.legal.some(m => m.from === sq),
    // Take hold of a piece. Returns the squares it may go to, as [{ to, take }], or
    // null if there's nothing of his to command there.
    lift(sq) {
      if (quest.hands) return game.board[sq] ? game.board.map((p, to) => ({ to, take: !!p, square: true })).filter(t => t.to !== sq) : null;
      if (!mayCommand() || (game.board[sq] || " ")[0] !== game.turn) return null;
      if (state.selected !== sq) { state.selected = null; onSquareClick(sq); }
      if (state.selected !== sq) return [];              // it can't move, and he has been told why
      return state.legal.filter(m => m.from === sq).map(m => ({ to: m.to, take: !!game.board[m.to] || m.flags === "ep" }));
    },
    // Let go over `to`. Back where it began, the piece stays picked, as after a tap; over nothing, it's put down.
    // `to` is null when it was let go beside the board, and undefined when he changed his mind.
    drop(from, to) {
      if (quest.hands) { if (to !== undefined && to !== from) quest.hands.move(from, to); return; }
      if (state.selected !== from || to === from) return;           // (or the position changed under his finger)
      if (to != null) return onSquareClick(to);
      state.selected = null;
      refreshMarkers();
    },
  };

  Board3D.init(document.getElementById("board3d"), onSquareClick, sq =>
    !!quest.hands || (game.board[sq] || " ")[0] === game.turn || state.selected != null && state.legal.some(m => m.from === state.selected && m.to === sq), orders);
  FlatBoard.init(document.getElementById("board3d-wrap"), onSquareClick, orders, () => {
    if (FlatBoard.on) Battle3D.skip();       // switching to the flat view ends a fight in progress
    Board3D.setCovered(FlatBoard.on);
    layout();
    refreshMarkers();
  });
  Board3D.setCovered(FlatBoard.on);

  // ---------- fitting the screen ----------

  // The battlefield fills the screen and the buttons float on top. This works
  // out how much is left between them, so no piece hides behind a button.
  function layout() {
    const { clientWidth: w, clientHeight: h } = document.getElementById("board3d-wrap"), tall = h > w;      // (innerWidth shrinks when an iPad zooms the page)
    const box = id => document.getElementById(id).getBoundingClientRect();
    const menu = box("btn-menu"), strip = box("quest-panel"), edge = menu.top;
    const beside = FlatBoard.on && !tall;                   // the words sit left of the flat board
    const free = {
      left: 10, right: 10,
      top: tall ? menu.bottom + 12 : beside ? edge : edge + 54,
      bottom: strip.height ? h - strip.top + 12 : tall ? h - box("dock").top + 12 : 14,
    };
    Board3D.setFree(free);
    const rim = 14, side = tall ? rim : menu.width + 3 * edge;
    const room = h - free.top - free.bottom, size = Math.floor(Math.min(w - 2 * side, room - 2 * rim));
    const css = document.documentElement.style;
    css.setProperty("--free-bottom", free.bottom + "px");
    css.setProperty("--flat-size", size + "px");
    css.setProperty("--flat-top", free.top + (room - size) / 2 + "px");
  }
  window.addEventListener("resize", layout);

  // An iPad can zoom the whole page when a pinch begins on a button, and then most of the
  // board is off the screen. Two fingers are only ever for the camera, so don't let it.
  // (If the page is zoomed all the same, a pinch must still be able to shrink it.)
  const zoomed = () => !!window.visualViewport && visualViewport.scale > 1.01;
  for (const type of ["gesturestart", "gesturechange"]) document.addEventListener(type, e => { if (!zoomed()) e.preventDefault(); }, { passive: false });
  document.addEventListener("touchmove", e => { if (e.touches.length > 1 && !zoomed()) e.preventDefault(); }, { passive: false });

  // Everything back where the whole board can be seen.
  function resetView() {
    // Safari won't shrink a zoomed page when asked, and keeps it zoomed through a reload.
    // Only a fresh address clears it; the game is saved after every move, so nothing is lost.
    if (zoomed()) return location.replace("./?view=" + Date.now());
    layout();
    const free = document.body.classList.contains("analyzing");       // he plays both sides: from whichever he's on
    Board3D.recentre(free ? null : quest.on ? quest.color : state.mode === "ai" ? state.playerColor : null);
    FlatBoard.setSide(free ? FlatBoard.side : quest.on ? quest.color : state.mode === "ai" ? state.playerColor : FlatBoard.side);
  }

  // Now and then a screen is turned, or the game comes back from the background, and the
  // size it reports is an old one. So look again every so often; it costs next to nothing.
  let fitted = "";
  setInterval(() => {
    if (document.hidden) return;
    const wrap = document.getElementById("board3d-wrap"), menu = document.getElementById("btn-menu").getBoundingClientRect(), drawn = Board3D.size();
    const now = [wrap.clientWidth, wrap.clientHeight, Math.round(menu.top), Math.round(menu.right)].join();
    if (now !== fitted || drawn.w !== wrap.clientWidth || drawn.h !== wrap.clientHeight) { fitted = now; layout(); }
    document.getElementById("btn-reset").hidden = !zoomed() && (FlatBoard.on || !Board3D.strayed());
    document.documentElement.classList.toggle("zoomed", zoomed());
  }, 700);

  // ---------- status / trays ----------

  function factionName(c) { return c === "w" ? "The Ivory Order" : "The Obsidian Legion"; }

  function refreshStatus(extra) {
    if (state.over) return;
    if (!assembled) { statusMsg.textContent = extra; return; }
    $("status-panel").hidden = quest.on && !quest.side;
    if (quest.on) return quest.side && showSide(quest.side);
    const c = game.turn;
    turnBanner.innerHTML = `<span class="shield ${c === "w" ? "shield-w" : "shield-b"}"></span> ${factionName(c)} to move`;
    if (extra) statusMsg.textContent = extra;
    else if (game.inCheck()) statusMsg.textContent = "⚠ The " + (c === "w" ? "Ivory" : "Obsidian") + " King is in peril — check!";
    else if (state.mode === "ai" && c !== state.playerColor) statusMsg.textContent = "The enemy plots its move…";
    else statusMsg.textContent = game.repeats() === 2 ? "This position has come up twice. A third time is a draw." : "";
  }

  // in a quest the side changes from puzzle to puzzle, so the banner says which one he is
  function showSide(c) {
    const words = `You are ${c === "w" ? "White" : "Black"}`;
    if (statusMsg.textContent !== factionName(c)) statusMsg.textContent = factionName(c);
    if (turnBanner.textContent.trim() === words) return;          // read aloud once, not after every move
    turnBanner.innerHTML = `<span class="shield shield-${c}"></span> ${words}`;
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
        ? fallen[c].map(p => (Pieces.set === "robots" ? `<img class="fallen-face" src="${Pieces.portrait(p[1], p[0])}" alt="">` : Pieces.svg(p[1], p[0]))).join("")
        : `<span class="none">none yet</span>`;
    }
  }

  // ---------- input ----------

  let refused = false;             // the words on show say why a piece can't move

  // is it his turn, with nothing else going on?
  function mayCommand() {
    if (!assembled || state.busy || state.over) return false;
    return quest.on ? !quest.locked && game.turn === quest.color : state.mode !== "ai" || game.turn === state.playerColor;
  }

  function onSquareClick(i) {
    if (quest.hands) return quest.hands.tap(i);
    if (!mayCommand()) return;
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
      if (refused) { refused = false; refreshStatus(); }
      if (state.selected != null && !state.legal.some(m => m.from === i)) {      // say why nothing lights up
        statusMsg.textContent = game.inCheck() ? "⚠ Your king is in check! You have to save him first." : `Your ${Pieces.NAMES[p]} has nowhere to go right now.`;
        refused = true;
        state.selected = null;
      }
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

  let hintId = 0;
  let clue = null;                 // { move, reason }: a clue is on show, and this is what the next tap tells
  const hintLabel = document.querySelector("#btn-hint span");

  function thinking(on) { document.getElementById("btn-hint").classList.toggle("thinking", on); }

  function clearHint() {
    hintId++;
    thinking(false);
    state.hint = null;
    clue = null;
    hintLabel.textContent = "Hint";
    Board3D.setHint(null);
    syncFlat();
    if (statusMsg.textContent.startsWith("💡")) statusMsg.textContent = "";
  }

  const HINT_MS = 500;

  // The first tap gives a clue to think about. The second shows the move, and why it's good.
  async function showHint() {
    if (clue && !state.busy && !state.over) return tellHint();
    if (!assembled || state.busy || state.over || document.querySelector("#btn-hint.thinking")) return;
    if (state.mode === "ai" && game.turn !== state.playerColor) return;
    const id = ++hintId;
    statusMsg.textContent = "Your advisors confer…";
    thinking(true);
    const move = await AI.bestMove(game, "advisor", HINT_MS);
    if (id !== hintId) return;                            // the position moved on while we thought
    thinking(false);
    if (state.busy || !move) return;
    state.helps++;
    clue = Object.assign(Advice.explain(game, move), { move });
    hintLabel.textContent = "Show me";
    statusMsg.textContent = `💡 ${clue.clue}`;
  }

  function tellHint() {
    const { move, reason } = clue;
    state.selected = null;
    state.hint = move;
    refreshMarkers();
    hintLabel.textContent = "Hint";
    statusMsg.textContent = `💡 ${Advice.order(game, move)} ${reason}`;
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
      document.body.classList.add("fighting");
      await Battle3D.play(move, game);
      document.body.classList.remove("fighting");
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

  let moving = Promise.resolve();       // the move being acted out right now, if any

  async function executeMove(move) {
    const mine = epoch;
    await (moving = performMove(move, state.battles));
    if (mine !== epoch) return;         // a new game was started during the fight
    renderCaptured();
    refreshStatus();

    let st = game.status();
    if (!st.over && game.repeats() >= 3) st = { over: true, result: "draw", reason: "repeat" };
    state.over = st.over;
    keep();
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

  // ---------- remembering the game ----------
  // An iPad may close the game while he's looking at something else, so every
  // move is written down, with the choices he made for this game.

  const KEPT = "cor-game-v1";
  let fromStart = true;            // false once a test has set up a position of its own

  function keep() {
    const own = quest.on ? { g: quest.saved.g, over: quest.saved.over } : { g: game, over: state.over };
    if (!fromStart) return;
    const moves = own.over ? [] : own.g.history.map(({ move: m }) => [m.from, m.to, m.promo || 0]);
    const { mode, aiLevel, playerColor, battles, helps } = state;
    try { localStorage.setItem(KEPT, JSON.stringify({ mode, aiLevel, playerColor, battles, helps, moves })); } catch (e) {}
  }

  function recall() {
    try {
      const k = JSON.parse(localStorage.getItem(KEPT));
      if (!k) return;
      if (k.mode === "ai" || k.mode === "2p") state.mode = k.mode;
      if (LEVELS.some(l => l[0] === k.aiLevel)) state.aiLevel = k.aiLevel;
      if (k.playerColor === "w" || k.playerColor === "b") state.playerColor = k.playerColor;
      state.battles = k.battles !== false;
      const g = new Engine.Game();
      for (const [from, to, promo] of k.moves) {
        const m = g.legalMoves().find(m => m.from === from && m.to === to && (m.promo || 0) === promo);
        if (!m) return;                        // not a game we can follow: start afresh
        g.make(m);
      }
      if (g.status().over) return;
      Object.assign(game, copyOf(g));
      state.helps = k.helps || 0;
      if (g.history.length) state.lastMove = g.history[g.history.length - 1].move;
    } catch (e) { console.warn("saved game:", e); }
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
        btn.innerHTML = portrait(t, color) + `<span>${Pieces.NAMES[color + t]}</span>`;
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
    let title, sub, tally = "";
    if (fromStart) {
      const drawn = st.reason !== "checkmate", me = state.mode === "ai" ? state.playerColor : "w";
      tally = Progress.add({ mode: state.mode, level: state.aiLevel, color: state.playerColor, end: drawn ? 2 : st.result === me ? 0 : 1, moves: Math.ceil(game.history.length / 2), own: !state.helps, line: Review.write(game) });
      state.counted = true;
    }
    if (st.reason === "checkmate") {
      title = st.result === "w" ? "The Ivory Order Triumphs!" : "The Obsidian Legion Triumphs!";
      const humanWon = state.mode !== "ai" || st.result === state.playerColor;
      sub = state.mode !== "ai" ? "Checkmate!" : humanWon ? "Checkmate! You won the battle." : "Checkmate. This time your king has fallen.";
      humanWon ? Sound.fanfare() : Sound.defeat();
    } else {
      title = "An Uneasy Truce";
      sub = st.reason === "stalemate" ? "Stalemate — no legal moves remain."
        : st.reason === "repeat" ? "Draw — the same position came up three times."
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
      ? portrait("k", st.result) : portrait("k", "w") + portrait("k", "b");
    box.innerHTML = `<div class="go-art">${crown}</div><h2>${title}</h2><p>${sub}</p>${tally ? `<p class="go-tally">${tally}</p>` : ""}`;
    const btns = document.createElement("div");
    btns.className = "go-btns";
    const again = document.createElement("button");
    again.className = "btn";
    again.textContent = "⚔ New Game";
    again.addEventListener("click", () => { overlay.remove(); openSetup(); });
    const view = document.createElement("button");
    view.className = "btn btn-ghost";
    view.textContent = "View Board";
    view.addEventListener("click", () => overlay.remove());
    const log = document.createElement("button");
    log.className = "btn btn-ghost";
    log.textContent = "My Progress";
    log.addEventListener("click", () => Progress.show("battles"));
    btns.append(again, log, view);
    if (fromStart && game.history.length > 1) {
      const line = Review.write(game), { mode, playerColor: color } = state;
      Review.prepare({ line, mode, color });              // gets a head start while he reads this
      const look = document.createElement("button");
      look.className = "btn go-review";
      look.innerHTML = "🔍 Review the game<small>See your best moves and your slips</small>";
      look.addEventListener("click", () => { overlay.remove(); Review.open({ line, mode, color }, () => document.body.appendChild(overlay)); });
      btns.prepend(look);
    }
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

  async function newGame() {
    epoch++;
    Review.drop();
    Battle3D.skip();
    await moving;                       // let a move in progress finish before clearing the board
    clearHint();
    document.getElementById("gameover-overlay")?.remove();
    game.load(Engine.START_FEN);
    fromStart = true;
    state.helps = 0;
    state.counted = false;
    state.selected = null;
    state.lastMove = null;
    state.busy = false;
    state.over ? Board3D.fullSync(game) : Board3D.syncTo(game);
    state.over = false;
    faceFrom(state.mode === "ai" ? state.playerColor : "w");
    refreshMarkers();
    renderCaptured();
    refreshStatus();
    keep();
    if (state.mode === "ai" && game.turn !== state.playerColor) aiTurn();
  }

  function faceFrom(color) {
    Board3D.setHome(color);
    FlatBoard.setSide(color);
  }

  function undo() {
    if (!assembled || state.busy || game.history.length === 0) return;
    if (state.mode === "ai" && state.playerColor === "b" && game.history.length === 1) return;     // only the enemy has moved
    clearHint();
    document.getElementById("gameover-overlay")?.remove();
    Review.drop();
    const fallen = state.over;       // somebody's king is on the ground
    state.over = false;
    if (state.counted) { Progress.takeBack(); state.counted = false; }
    state.helps++;
    game.undo();
    if (state.mode === "ai" && game.turn !== state.playerColor && game.history.length) game.undo();
    state.lastMove = game.history.length ? game.history[game.history.length - 1].move : null;
    state.selected = null;
    fallen ? Board3D.fullSync(game) : Board3D.syncTo(game);
    refreshMarkers();
    renderCaptured();
    refreshStatus();
    keep();
  }

  const $ = id => document.getElementById(id);

  // ---------- the menu ----------

  function openMenu() { $("btn-review").hidden = !(state.over && fromStart && game.history.length > 1); $("menu").hidden = false; $("menu").firstElementChild.focus({ preventScroll: true }); }
  function closeMenu() { $("menu").hidden = true; }
  $("btn-menu").addEventListener("click", openMenu);
  $("menu").addEventListener("click", e => { if (e.target === $("menu") || e.target.closest(".q-close")) closeMenu(); });
  window.addEventListener("keydown", e => { if (e.key === "Escape") { closeMenu(); closeSetup(); } });

  // ---------- New Game ----------
  // Nothing about the game on the board changes until Start is pressed.

  const portrait = (type, color) => `<img src="${Pieces.portrait(type, color)}" alt="">`;

  // ---------- which pieces: creatures of myth, or robots ----------

  const SETS = [["myth", "wn", "Mythical Creatures", "Dragons, wizards and spells"], ["robots", "wq", "Robots", "Lasers, jets and steel"]];
  const setCard = ([id, face, label, about], name) => `
      <label class="card"><input type="radio" name="${name}" value="${id}"${id === (mustering || Pieces.set) ? " checked" : ""}>
        <img src="${Pieces.portrait(face[1], face[0], id)}" alt=""><span><strong>${label}</strong><small>${about}</small></span></label>`;
  let mustering = null;              // the set that is on its way, if any

  function showSets(note = "") {
    $("army-row").innerHTML = SETS.map(s => setCard(s, "army")).join("");
    $("army-note").textContent = note;
    $("army-note").hidden = !note;
    $("sound-note").textContent = Pieces.set === "robots" ? "Lasers, engines and steel" : "Swords, spells and dragons";
  }

  // The new figures take the field when all of them are here; until then the old ones stay.
  // Nothing about the game changes, so it can be done at any time.
  async function chooseSet(which) {
    if (which === (mustering || Pieces.set)) return;
    mustering = which === Pieces.set ? null : which;
    if (!mustering) return showSets();
    const say = text => { if (mustering === which) { $("army-note").textContent = text; $("army-note").hidden = false; if (!state.over && !quest.on && game.turn && !state.busy) statusMsg.textContent = text; } };
    const who = which === "robots" ? "The robots" : "The creatures";
    say(`${who} are on their way…`);
    const ok = await Pieces3D.load(null, share => { if (share < 1) say(`${who} are on their way… ${Math.floor(share * 100)}%`); }, which);
    if (mustering !== which) return;                                 // he has changed his mind
    if (!ok) { mustering = null; showSets("They couldn't get here. Check the internet and try again."); refreshStatus("The new pieces couldn't get here. Check the internet and try again."); return; }
    while (state.busy) await new Promise(r => setTimeout(r, 120));     // not in the middle of a move
    if (mustering !== which) return;
    mustering = null;
    Pieces.use(which);
    Pieces3D.use(which);
    Board3D.fullSync(game);
    refreshMarkers();
    renderCaptured();
    refreshStatus(`${who} are ready for battle!`);
    showSets(`${who} are here!`);
  }

  function closeSetup() { const s = $("setup-overlay"); if (s) s.remove(); }

  const card = (name, chosen) => ([value, face, label, about]) => `
      <label class="card"><input type="radio" name="${name}" value="${value}"${value === chosen ? " checked" : ""}>
        ${portrait(face[1], face[0])}<span><strong>${label}</strong><small>${about}</small></span></label>`;
  const strengths = level => `<legend>How strong?</legend><div class="cards cards-six">${LEVELS.map(card("level", level)).join("")}</div>`;
  const armies = (color, first) => `<legend>Which army will you lead?</legend><div class="cards">${[
        ["w", "wq", "The Ivory Order (White)"], ["b", "bq", "The Obsidian Legion (Black)"],
      ].map(a => [...a, a[0] === first ? "You move first" : "The enemy moves first"]).map(card("color", color)).join("")}</div>`;

  function openSetup() {
    closeMenu();
    closeSetup();
    const own = quest.on ? { made: quest.saved.g.history.length, over: quest.saved.over } : { made: game.history.length, over: state.over };      // his own game may be waiting under the analysis board
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.id = "setup-overlay";
    overlay.innerHTML = `<form class="modal sheet setup" role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <button type="button" class="q-close" aria-label="Close">✕</button>
      <h2 id="setup-title">New Game</h2>
      <fieldset><legend>Who will you face?</legend><div class="cards">${[
        ["ai", "bk", "The Computer", "Pick how strong it is"], ["2p", "wk", "A Friend", "Take turns on this screen"],
      ].map(card("mode", state.mode)).join("")}</div></fieldset>
      <fieldset class="versus-computer">${strengths(state.aiLevel)}</fieldset>
      <fieldset class="versus-computer">${armies(state.playerColor, "w")}</fieldset>
      <fieldset><legend>Which pieces?</legend><div class="cards">${SETS.map(s => setCard(s, "set")).join("")}</div></fieldset>
      <p class="versus-friend">The Ivory Order (White) moves first.</p>
      ${own.made && !own.over ? `<p>This ends the game you${quest.on ? " were playing before" : "'re playing now"}.</p>` : ""}
      <button class="btn">⚔ Start</button></form>`;
    const form = overlay.firstChild;
    const show = () => form.classList.toggle("friend", form.elements.mode.value === "2p");
    form.addEventListener("change", show);
    show();
    form.addEventListener("submit", async e => {
      e.preventDefault();
      Object.assign(state, { mode: form.elements.mode.value, aiLevel: form.elements.level.value, playerColor: form.elements.color.value });
      const which = form.elements.set.value;
      closeSetup();
      await Analysis.leave();            // if he was at the analysis board
      newGame();
      chooseSet(which);
    });
    overlay.addEventListener("click", e => { if (e.target === overlay || e.target.closest(".q-close")) closeSetup(); });
    document.body.appendChild(overlay);
  }

  // Asks whom he'll face from the position on the analysis board. Nothing happens if he closes it.
  function askFoe({ level, color, turn }, start) {
    closeSetup();
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.id = "setup-overlay";
    overlay.innerHTML = `<form class="modal sheet setup" role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <button type="button" class="q-close" aria-label="Close">✕</button>
      <h2 id="setup-title">Play From Here</h2>
      <fieldset>${strengths(level || state.aiLevel)}</fieldset>
      <fieldset>${armies(color, turn)}</fieldset>
      <p>This is a practice battle. Your own game stays as it is.</p>
      <button class="btn">⚔ Start</button></form>`;
    const form = overlay.firstChild;
    form.addEventListener("submit", e => {
      e.preventDefault();
      closeSetup();
      start({ level: form.elements.level.value, color: form.elements.color.value });
    });
    overlay.addEventListener("click", e => { if (e.target === overlay || e.target.closest(".q-close")) closeSetup(); });
    document.body.appendChild(overlay);
  }

  // ---------- who's who, and the first visit ----------

  const roll = () => `<div class="whos">${["w", "b"].map(c => `
      <h3>${factionName(c)}</h3><div class="whos-row">${[..."pnbrqk"].map(t => {
        const [who, piece] = Pieces.NAMES[c + t].split(" (");
        return `<figure>${portrait(t, c)}<figcaption><strong>${piece ? piece.slice(0, -1) : "King"}</strong>${who}</figcaption></figure>`;
      }).join("")}</div>`).join("")}</div>`;

  function openWhos() {
    closeMenu();
    const box = Quests.open("whos-sheet", `<button class="q-close" aria-label="Close">✕</button><h2>Who's Who</h2>
      <p>They look different, but every piece moves the way it always does in chess.</p>${roll()}`);
    box.querySelector(".q-close").addEventListener("click", Quests.close);
  }
  $("btn-whos").addEventListener("click", openWhos);

  // Shown once, while the armies are still arriving.
  function welcome() {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.id = "welcome";
    overlay.innerHTML = `<div class="modal sheet whos-sheet" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <h2 id="welcome-title">Welcome, General!</h2>
      <p>It's chess, but the pieces come alive. Meet your armies:</p>${roll()}
      <p class="welcome-how"><b>To move:</b> tap a piece, then tap a glowing spot. Or drag from the piece to the spot.</p>
      <div class="welcome-go"><p class="welcome-wait" role="status">The armies are on their way…</p>
      <div class="muster" aria-hidden="true"><i></i><b>0%</b></div>
      <div class="go-btns" hidden><button class="btn" data-go="play">⚔ Play a game</button><button class="btn" data-go="learn">★ Learn a trick</button></div></div></div>`;
    document.body.classList.add("welcoming");
    document.body.appendChild(overlay);
    // the bar gives way to the buttons when everyone is here
    const ready = () => { overlay.querySelector(".welcome-wait").textContent = "The armies are ready!"; overlay.querySelector(".go-btns").hidden = false; };
    for (const b of overlay.querySelectorAll("[data-go]")) {
      b.addEventListener("click", () => {
        overlay.remove();
        document.body.classList.remove("welcoming");
        keep();                         // so this isn't shown again
        b.dataset.go === "play" ? openSetup() : Quests.openRealm(REALMS[0]);
      });
    }
    window.addEventListener("armies-ready", ready, { once: true });
  }

  $("btn-review").addEventListener("click", () => { closeMenu(); Review.open({ line: Review.write(game), mode: state.mode, color: state.playerColor }); });
  $("btn-new").addEventListener("click", openSetup);
  $("orbit-hint").addEventListener("animationend", e => e.target.remove());       // said once is enough
  $("btn-undo").addEventListener("click", undo);
  $("btn-flip").addEventListener("click", () => { closeMenu(); Board3D.flipCamera(); FlatBoard.flip(); });
  $("btn-view").addEventListener("click", () => { closeMenu(); resetView(); });
  $("btn-reset").addEventListener("click", () => { $("btn-reset").hidden = true; resetView(); });
  $("btn-hint").addEventListener("click", showHint);
  $("toggle-battles").addEventListener("change", e => { state.battles = e.target.checked; keep(); });
  $("toggle-sound").addEventListener("change", e => { Sound.setMuted(!e.target.checked); });
  $("toggle-sound").checked = !Sound.muted;
  $("toggle-gfx").checked = Gfx3D.rich;
  $("toggle-gfx").disabled = !Gfx3D.supported;
  $("toggle-gfx").addEventListener("change", e => { e.target.checked = Board3D.setRichGraphics(e.target.checked); DragonFire3D.ready(); Magic3D.ready(); });

  // ---------- quests (js/quests/quests.js drives these) ----------

  let acting = Promise.resolve();       // the move being acted out right now, if any

  window.Realm = {
    get game() { return game; },
    get idle() { return !state.busy; },
    get battles() { return state.battles; },
    copy: () => copyOf(game),
    layout,

    // set the player's own game aside and hand the board to a quest
    enter(onMove) {
      if (quest.on) { quest.onMove = onMove; return; }
      clearHint();                      // one still being thought out belongs to his own game
      quest.saved = { g: copyOf(game), lastMove: state.lastMove, over: state.over };
      Object.assign(quest, { on: true, locked: true, side: null, onMove });
      state.over = false;
      refreshStatus();
      document.body.classList.add("questing");
      layout();
    },

    // give the board back, exactly as it was
    async exit(note) {
      if (!quest.on) return;
      Battle3D.skip();
      await acting;
      Object.assign(quest, { on: false, onMove: null, hands: null });
      Object.assign(game, quest.saved.g);
      Object.assign(state, { lastMove: quest.saved.lastMove, over: quest.saved.over, selected: null, hint: null, mark: null });
      quest.saved = null;
      document.body.classList.remove("questing");
      layout();
      Board3D.syncTo(game);
      faceFrom(state.mode === "ai" ? state.playerColor : "w");
      refreshMarkers();
      renderCaptured();
      refreshStatus(note);
    },

    async load(fen, color) {
      await acting;
      game.load(fen);
      quest.color = quest.side = color;
      quest.locked = true;
      refreshStatus();
      Object.assign(state, { lastMove: null, selected: null, hint: null, mark: null });
      Board3D.syncTo(game);
      faceFrom(color);
      refreshMarkers();
    },

    // Put a position on the board as it is, without turning it around. With `hands`, he may arrange
    // the pieces: hands.move(from, to) is told of every drag, and hands.tap(sq) of every tap.
    arrange(fen, hands) {
      if (hands !== undefined) quest.hands = hands;
      if (!fen) return;
      game.load(fen);
      quest.locked = true;
      quest.side = null;
      refreshStatus();
      Object.assign(state, { lastMove: null, selected: null, hint: null, mark: null });
      Board3D.syncTo(game);
      refreshMarkers();
    },

    askFoe,
    levelName: id => (LEVELS.find(l => l[0] === id) || [])[2],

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

    // whose men he may move, whose side he sees it from, and which side the banner says he is (null: no banner)
    lead(color, look, side) {
      quest.color = color;
      if (look) faceFrom(color);
      if (side !== undefined) { quest.side = side; refreshStatus(); }
    },

    // remember a position, to come back to it later
    keep: () => ({ g: copyOf(game), lastMove: state.lastMove }),
    restore(kept) {
      Object.assign(game, copyOf(kept.g));
      Object.assign(state, { lastMove: kept.lastMove, selected: null, hint: null, mark: null });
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
  window.debugLoad = (fen, count) => {
    epoch++;
    clearHint();
    fromStart = !!count;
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

  let newcomer = false;
  try { newcomer = !localStorage.getItem(KEPT) && !localStorage.getItem("cor-quests-v1"); } catch (e) {}
  recall();
  if (newcomer) welcome();
  $("toggle-battles").checked = state.battles;
  layout();
  faceFrom(state.mode === "ai" ? state.playerColor : "w");
  refreshStatus("Summoning the armies…");
  // pieces take their squares as they arrive; play starts when all are here
  setTimeout(Sound.prepare, 0);        // while the armies download
  let shown = 0;
  Pieces3D.use(Pieces.set);
  showSets();
  $("army-row").addEventListener("change", e => { if (assembled) chooseSet(e.target.value); else showSets("Wait a moment. Your armies are still arriving."); });
  Pieces3D.load(() => Board3D.syncTo(game), share => {
    const now = Math.floor(share * 100);
    if (now === shown) return;
    shown = now;
    for (const bar of document.querySelectorAll(".muster")) {
      bar.setAttribute("aria-valuenow", now);
      bar.firstElementChild.style.transform = `scaleX(${share})`;
      bar.lastElementChild.textContent = now + "%";
    }
  }).then(ok => {
    if (!ok) console.warn("Some characters are unavailable — using built-in pieces.");
    assembled = true;
    document.body.classList.add("ready");
    Board3D.syncTo(game);
    refreshMarkers();
    renderCaptured();
    refreshStatus(game.history.length ? "Welcome back! Your game is just as you left it." : "");
    if (state.mode === "ai" && game.turn !== state.playerColor) aiTurn();
    DragonFire3D.build(Board3D.scene);
    Magic3D.build(Board3D.scene);
    window.dispatchEvent(new Event("armies-ready"));
  });
})();
