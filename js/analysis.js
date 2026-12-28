"use strict";

/*
 * analysis.js — the analysis board: a place to try things out. First he sets
 * up any position he likes, dragging pieces from the box onto the board, around
 * it, and off it again. Then he plays moves for both sides, and his advisors say
 * who is ahead, how good each move was, and what they would play. Or he plays it
 * out against the computer: a practice battle, which counts for nothing.
 *
 * His own game waits underneath, as it does during a quest. The last position
 * he set up is remembered.
 */
const Analysis = (() => {

  const $ = id => document.getElementById(id);
  const KEPT = "cor-analysis-v1";
  const BATTLE = "cor-analysis-battle-v1";
  const EMPTY = "8/8/8/8/8/8/8/8 w - - 0 1";
  const FULL = AI.MATE + 1000;                      // the score of a checkmate on the board
  const TYPES = [..."kqrbnp"];
  const side = c => (c === "w" ? "White" : "Black");
  const nameOf = m => Engine.sqName(m.from) + Engine.sqName(m.to) + (m.promo || "");

  let ui = null;                   // null while it's closed
  let mode = "set";                // "set": putting the pieces out; "play": trying moves; "battle": against the computer
  let board = [], turn = "w";      // what he has set up
  let brush = null;                // the piece from the box that a tap on the board puts down; "x" takes one off
  let picked = null;               // a square he tapped, whose piece goes where he taps next
  let root = "";                   // where the moves begin
  let later = [];                  // moves he took back, which "forward" plays again
  let told = null;                 // { badge, text } about the last move
  let found = null;                // what the advisors make of the position on the board
  let foe = null;                  // in a battle: { level, color (his), from (how many moves had been made when it began) }
  let tips = false;                // is the best move on show?
  let crowded = false;             // were there ever more figures out than in a real game?
  let session = 0, look = 0;       // bumped when he leaves, and when the position changes

  // ---------- setting up ----------

  const row = sq => sq >> 3;
  const count = f => board.filter(f).length;
  function rights() {                               // a king and rook that are still at home may castle
    const has = (sq, p) => board[sq] === p, out = [];
    if (has(60, "wk")) { if (has(63, "wr")) out.push("K"); if (has(56, "wr")) out.push("Q"); }
    if (has(4, "bk")) { if (has(7, "br")) out.push("k"); if (has(0, "br")) out.push("q"); }
    return { wK: out.includes("K"), wQ: out.includes("Q"), bK: out.includes("k"), bQ: out.includes("q") };
  }
  const fen = () => Engine.toFEN({ board, turn, castling: rights() });

  function store() { try { localStorage.setItem(KEPT, fen()); } catch (e) {} }

  // Why a piece can't be put there, or nothing if it can.
  function refuse(p, to) {
    if (p[1] === "p" && (row(to) === 0 || row(to) === 7)) return "Pawns can't stand on the first or last row.";
    return "";
  }

  // Put `p` on a square. `from`: the square it comes from, if it was on the board already.
  function put(p, to, from) {
    const no = refuse(p, to);
    if (no) { Sound.creak(); return say(no, "q-no"); }
    if (from != null) board[from] = null;
    else if (p[1] === "k") board = board.map(q => (q === p ? null : q));
    board[to] = p;
    Sound.move();
    changed();
  }

  function takeOff(sq) {
    if (!board[sq]) return;
    board[sq] = null;
    Sound.select();
    changed();
  }

  function changed() {
    picked = null;
    crowded = crowded || count(p => p) > 32;
    store();
    Realm.arrange(fen());
    tellSet();
  }

  // What's wrong with the position, if it can't be played from.
  function trouble() {
    for (const c of "wb") if (!board.includes(c + "k")) return `${side(c)} needs a king.`;
    const g = new Engine.Game(fen());
    if (!g.inCheck(Engine.other(turn))) return "";
    const kings = ["wk", "bk"].map(k => board.indexOf(k));
    if (Math.max(Math.abs(row(kings[0]) - row(kings[1])), Math.abs((kings[0] & 7) - (kings[1] & 7))) === 1) return "The two kings can't stand next to each other.";
    return `${side(Engine.other(turn))}'s king is in check, so it has to be ${side(Engine.other(turn))}'s turn.`;
  }

  // Why this could never come up in a real game, if that's plain to see. He may play it all the same.
  function unreal() {
    for (const c of "wb") {
      const n = t => count(p => p === c + t), all = count(p => p && p[0] === c);
      if (n("p") > 8) return `${side(c)} has ${n("p")} pawns, and an army starts with 8.`;
      if (all > 16) return `${side(c)} has ${all} pieces, and an army starts with 16.`;
      const light = board.filter((p, i) => p === c + "b" && (row(i) + i) % 2 === 0).length, over = (have, start) => Math.max(0, have - start);
      const extra = over(n("q"), 1) + over(n("r"), 2) + over(n("n"), 2) + over(light, 1) + over(n("b") - light, 1);
      if (extra > 8 - n("p")) return `Extra pieces come from promoted pawns, and ${side(c)} isn't missing enough pawns.`;
    }
    const king = board.indexOf(turn + "k");
    if (king >= 0 && board.filter((p, i) => p && p[0] !== turn && Tactics.attacksFrom(board, i).includes(king)).length > 2) return "A king can't be in check from three pieces at once.";
    return "";
  }

  // what a drag or a tap on the board does while he's setting up
  const hands = {
    move(from, to) { to == null ? takeOff(from) : put(board[from], to, from); },
    tap(sq) {
      if (brush === "x") return takeOff(sq);
      if (brush) return board[sq] === brush ? takeOff(sq) : put(brush, sq);
      if (picked != null && picked !== sq) return put(board[picked], sq, picked);
      picked = picked === sq || !board[sq] ? null : sq;
      if (picked != null) Sound.select();
      Realm.show({ hint: picked == null ? null : { from: picked } });
      tellSet();
    },
  };

  // ---------- the box of pieces ----------

  function pick(p) {
    brush = brush === p ? null : p;
    picked = null;
    Realm.show({ hint: null });
    tellSet();
  }

  // Drag a piece out of the box. Under a finger it's drawn a little higher, so he can see it.
  function bindBox(el) {
    let start = null, ghost = null, dragged = false;
    const over = e => {
      const lift = e.pointerType === "mouse" ? 0.5 : 1.05;
      ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, ${-lift * 100}%)`;
      const sq = FlatBoard.on ? FlatBoard.squareAtPoint(e.clientX, e.clientY) : Board3D.squareAtPoint(e.clientX, e.clientY);
      FlatBoard.spot(sq);
      Board3D.spot(FlatBoard.on ? null : sq, sq != null && !!board[sq]);
      return sq;
    };
    const end = () => {
      if (ghost) ghost.remove();
      start = ghost = null;
      FlatBoard.spot(null);
      Board3D.spot(null);
    };
    el.addEventListener("pointerdown", e => {
      const b = e.target.closest("[data-piece]");
      dragged = false;
      if (start) return end();                       // a second finger: never mind
      if (!b || e.button !== 0 || b.dataset.piece === "x") return;
      start = { id: e.pointerId, x: e.clientX, y: e.clientY, p: b.dataset.piece };
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.addEventListener("pointermove", e => {
      if (!start || e.pointerId !== start.id) return;
      if (!ghost && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 7) {
        dragged = true;
        ghost = document.createElement("div");
        ghost.className = "an-ghost";
        ghost.innerHTML = face(start.p);
        document.body.appendChild(ghost);
      }
      if (ghost) over(e);
    });
    el.addEventListener("pointerup", e => {
      if (!start || e.pointerId !== start.id) return;
      const { p, x, y } = start, sq = ghost ? over(e) : null, held = !!ghost;
      end();
      if (held) { if (sq != null) put(p, sq); return; }
      const b = document.elementFromPoint(x, y), hit = b && b.closest("[data-piece]");
      if (hit) { dragged = true; pick(p); }           // (a tap; the click that follows is for keyboards)
    });
    el.addEventListener("pointercancel", end);
    el.addEventListener("click", e => {
      if (dragged && e.detail) { dragged = false; return; }
      const b = e.target.closest("[data-piece]");
      if (b) pick(b.dataset.piece);
    });
  }

  // a figure's face with the 3D board, a chess symbol with the flat one
  const face = p => FlatBoard.glyph(p) + `<img src="${Pieces.portrait(p[1], p[0])}" alt="" draggable="false">`;

  // ---------- the panel ----------

  function frame(html) {
    const el = $("quest-panel");
    el.hidden = false;
    el.className = "rv an " + mode;
    el.innerHTML = html;
    const q = s => el.querySelector(s);
    ui = { el, face: q(".q-face"), side: q(".q-side"), say: q(".q-say"), row: q(".btn-row"), box: q(".an-box"), turn: q(".an-turn"), bar: q(".an-bar i"), word: q(".an-bar b"), score: q(".an-bar small"), steps: [...el.querySelectorAll(".rv-step")] };
  }
  const HEAD = `<div class="q-head"><img class="q-face" alt=""><div><h3>Analysis Board</h3><div class="q-side"></div></div></div><p class="q-say" aria-live="polite"></p><div class="btn-row"></div>`;

  function buttons(list) {
    ui.row.innerHTML = "";
    for (const [label, fn, ghost] of list) {
      const b = document.createElement("button");
      b.className = "btn" + (ghost ? " btn-ghost" : "");
      b.textContent = label;
      b.addEventListener("click", fn);
      ui.row.appendChild(b);
    }
  }

  function say(text, tone) { ui.say.innerHTML = tone ? `<b class="${tone}">${text}</b>` : text; }

  // --- setting up

  function openSet() {
    mode = "set";
    look++;
    brush = picked = null;
    QuestFX.clear();
    frame(`${HEAD}<div class="rv-line an-tools">
        <div class="an-box">${["w", "b"].map(c => TYPES.map(t => `<button type="button" data-piece="${c + t}" aria-pressed="false" aria-label="${Pieces.NAMES[c + t]}">${face(c + t)}</button>`).join("")).join("")}
          <button type="button" data-piece="x" aria-pressed="false" aria-label="Take pieces off"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.3 10.5v6M13.7 10.5v6"/></svg></button></div>
        <div class="an-turn" role="group" aria-label="Whose turn is it?">${["w", "b"].map(c => `<button type="button" data-turn="${c}"><span class="shield shield-${c}"></span>${side(c)}'s turn</button>`).join("")}</div></div>`);
    ui.face.src = Pieces.portrait("b", "w");
    ui.side.textContent = "Set up the pieces";
    bindBox(ui.box);
    ui.turn.addEventListener("click", e => {
      const b = e.target.closest("[data-turn]");
      if (b) { turn = b.dataset.turn; changed(); }
    });
    buttons([["⚔ Play", () => askPlay()], ["Analyze", () => begin()], ["Start position", () => setTo(Engine.START_FEN), true], ["Clear", () => setTo(EMPTY), true], ["Done", () => leave(), true]]);
    Realm.arrange(fen(), hands);
    tellSet();
    Realm.layout();
  }

  function setTo(position) {
    ({ board, turn } = new Engine.Game(position));
    changed();
  }

  function tellSet() {
    for (const b of ui.box.children) b.setAttribute("aria-pressed", b.dataset.piece === brush);
    for (const b of ui.turn.children) b.setAttribute("aria-pressed", b.dataset.turn === turn);
    const odd = unreal();
    say((brush === "x" ? "Tap any piece to take it off the board."
      : brush ? `Tap a square to put down the ${Pieces.NAMES[brush]}. Tap the box again to stop.`
      : picked != null ? "Now tap where it should go. Or drag it off the board."
      : odd ? "" : "Drag a piece from the box onto the board. Drag it off the board to take it away.")
      + (odd ? ` <span class="an-odd"><b>This couldn't happen in a real game.</b> ${odd} You can still play it!</span>` : ""));
  }

  // --- trying moves

  // `on`: from the position on the board, with the moves that led to it; else from what he set up
  function begin(on) {
    const no = !on && trouble();
    if (no) { Sound.creak(); return say(no, "q-no"); }
    mode = "play";
    if (!on) root = fen();
    later = [];
    told = found = null;
    frame(`${HEAD}<div class="rv-line">
        <button class="btn btn-ghost rv-step" data-by="-1" aria-label="Take back a move">‹</button>
        <div class="an-bar" role="img"><i></i><b></b><small></small></div>
        <button class="btn btn-ghost rv-step" data-by="1" aria-label="Forward one move">›</button></div>`);
    for (const b of ui.steps) b.addEventListener("click", () => step(+b.dataset.by));
    on ? Realm.lead(Realm.game.turn, false, null) : Realm.arrange(root, null);
    Realm.layout();
    settle();
  }

  // the position on the board, with where it came from, so Stockfish knows how it got there
  const here = () => Object.assign(Realm.copy(), { root });

  // Advisors answer one question at a time. One about a position he has left by then isn't asked at all.
  let line = Promise.resolve();
  function ask(game, hard) {
    const id = look;
    return line = line.then(async () => (id !== look ? null : await Judge.weigh(game, undefined, hard) || (id !== look ? null : await AI.weighLater(game, game.legalMoves()[0], hard ? 1200 : 300)))).catch(() => null);
  }

  let moving = false;

  async function onMove(move) {
    if (moving) return;
    if (mode === "battle") return charge(move);
    const mine = session, before = here(), known = found;
    const again = later.length && nameOf(later[later.length - 1]) === nameOf(move);
    later = again ? later.slice(0, -1) : [];
    await act(move);
    if (mine !== session || mode !== "play") return;
    told = null;
    settle({ before, move, known });
  }

  // show a move on the board
  async function act(move, battle) {
    moving = true;
    look++;
    Realm.lock(true);
    unmark();
    await Realm.play(move, !!battle);
    moving = false;
  }

  function step(by) {
    if (moving) return;
    if (by > 0) return later.length ? onMove(later[later.length - 1]) : undefined;
    const h = Realm.game.history;
    if (!h.length) return;
    later.push(h[h.length - 1].move);
    look++;
    told = null;
    unmark();
    Realm.rewind(1);
    settle();
  }

  function unmark() { QuestFX.clear(); Realm.show({ mark: null, hint: null }); }

  // A new position: whose turn it is, who is ahead, and how good the move before it was.
  async function settle(last) {
    const id = ++look, game = here(), st = game.status(), current = () => id === look && !!ui;
    found = null;
    Realm.lead(game.turn);
    Realm.lock(st.over);
    tellPlay();
    const over = st.over ? { best: null, top: st.reason === "checkmate" ? -FULL : 0, over: st } : null;
    for (const hard of over ? [false] : [false, true]) {
      if (hard) {                                     // stay on it a little longer, if he does
        await new Promise(done => setTimeout(done, 500));
        if (!current()) return;
      }
      const now = over || await ask(game, hard);
      if (!current()) return;
      if (!now) return say("Your advisors can't make sense of this one.");
      found = now;
      if (last && Engine.ordinary(last.before.board)) {       // a guess isn't good enough to rate a move by
        const first = last.known && last.known.best && !(hard && !last.known.hard) ? last.known : await ask(last.before, hard);
        if (!current()) return;
        if (first && first.best) told = judge(last, first, game, now);
      }
      tellPlay();
      if (tips) showBest();
    }
  }

  function judge({ before, move }, first, after, now) {
    const over = now.over || null, only = before.legalMoves().length === 1;
    const it = { before, move, after, over, last: null, next: over ? null : now, found: { ...first, only, mine: over ? (over.reason === "checkmate" ? FULL : 0) : -now.top } };
    const result = Verdict.grade(it), g = Verdict.GRADES[result.grade];
    return { badge: `<b class="rv-badge ${result.grade}"><i>${g.sign}</i>${g.name}</b>`, text: Verdict.words(it, result).text };
  }

  function tellPlay() {
    const g = Realm.game, h = g.history, st = g.status(), last = h.length ? h[h.length - 1].move : null;
    ui.face.src = Pieces.portrait("k", g.turn);
    ui.side.textContent = st.over ? "The battle is over" : `${side(g.turn)} to move`;
    ui.steps[0].disabled = !h.length;
    ui.steps[1].disabled = !later.length;
    const best = tips && found && found.best ? `<span class="an-best"><b class="q-ok">Best:</b> ${Advice.order(g, found.best)} ${Advice.explain(g, found.best).reason}</span>` : "";
    say(told ? `${told.badge} ${told.text} ${best}`
      : st.over ? (st.reason === "checkmate" ? `Checkmate! ${side(Engine.other(g.turn))} wins.` : st.reason === "stalemate" ? "Stalemate! It's a draw." : "It's a draw.")
      : best || (!Engine.ordinary(g.board) ? "What a battle! With armies this big, your advisors can only make a quick guess." : last && !found ? `<span class="rv-wait">Your advisors are looking at that move…</span>` : "Play a move for either side, and see what your advisors think of it."));
    buttons([[tips ? "Hide best move" : "Best move", () => { tips = !tips; tips ? showBest() : unmark(); tellPlay(); }], ["⚔ Play", () => askPlay(), true], ["Set up", () => backToSet(), true], ["Done", () => leave(), true]]);
    drawBar();
  }

  function showBest() {
    if (moving || !found || !found.best) return;
    const mark = { type: "march", from: found.best.from, to: found.best.to };
    QuestFX.clear();
    Realm.show({ hint: found.best, mark });
    QuestFX.show(mark);
  }

  function drawBar() {
    const bar = ui.bar.parentNode;
    bar.classList.toggle("wait", !found);
    if (!found) return;                             // the last one stays until there's a new one
    const white = found.over && found.over.reason === "checkmate" ? (Realm.game.turn === "w" ? -FULL : FULL) : found.top * (Realm.game.turn === "w" ? 1 : -1);
    const share = Verdict.chance(white), ahead = side(white > 0 ? "w" : "b"), far = Math.max(share, 100 - share), mate = Math.abs(white) >= AI.MATE;
    const n = Math.round((FULL - Math.abs(white)) / 2);          // (only Stockfish counts the moves)
    ui.bar.style.width = (mate ? (white > 0 ? 100 : 0) : Math.max(3, Math.min(97, share))) + "%";
    const words = found.over ? (mate ? `${ahead} wins` : "A draw") : mate ? found.pv ? `${ahead} can checkmate in ${n} ${n === 1 ? "move" : "moves"}` : `${ahead} can force checkmate` : far < 57 ? "About even" : far < 70 ? `${ahead} is a little ahead` : far < 80 ? `${ahead} is ahead` : `${ahead} is winning`;
    ui.word.textContent = words;
    ui.score.textContent = mate || found.over ? "" : (white > 0 ? "+" : white < 0 ? "−" : "") + Math.abs(white / 100).toFixed(1);
    bar.setAttribute("aria-label", words);
  }

  // carry on arranging from the position he has reached; after a battle, from where it began
  function backToSet() {
    if (moving) return;
    if (mode === "battle") { look++; dropBattle(); Realm.rewind(Realm.game.history.length - foe.from); }
    ({ board, turn } = Realm.copy());
    store();
    openSet();
  }

  // --- a battle against the computer

  function askPlay() {
    if (moving) return;
    const no = mode === "set" && trouble(), g = mode === "set" ? new Engine.Game(fen()) : Realm.game;
    if (no) { Sound.creak(); return say(no, "q-no"); }
    if (g.status().over) { Sound.creak(); return say("This battle is already over. Change something first, and then you can play it.", "q-no"); }
    const mine = session;
    Realm.askFoe({ level: foe && foe.level, color: g.turn, turn: g.turn }, chosen => {
      if (mine !== session || mode === "battle") return;
      if (mode === "set") { root = fen(); Realm.arrange(root, null); }
      fight({ ...chosen, from: Realm.game.history.length });
    });
  }

  // take up a battle, new or remembered, from the position on the board
  function fight(battle) {
    mode = "battle";
    foe = battle;
    look++;
    later = [];
    told = found = null;
    unmark();
    frame(HEAD.replace("Analysis Board", "Practice Battle"));
    Realm.lead(foe.color, true, foe.color);
    Realm.layout();
    next();
  }

  // whoever's turn it is
  async function next() {
    const id = ++look, g = Realm.game;
    let st = g.status();
    if (!st.over && g.repeats() >= 3) st = { over: true, reason: "repeat" };
    keepBattle(st.over);
    const his = g.turn === foe.color;
    Realm.lock(st.over || !his);
    tellBattle(st, his ? "" : "The enemy plots its move…");
    if (st.over) return st.reason !== "checkmate" ? Sound.check() : his ? Sound.defeat() : Sound.fanfare();
    if (his) return;
    await new Promise(done => setTimeout(done, 450));
    if (id !== look) return;
    const move = await AI.bestMove(Realm.copy(), foe.level);
    if (id === look && move) charge(move);
  }

  async function charge(move) {
    const mine = session;
    await act(move, Realm.battles);
    if (mine === session && mode === "battle") next();
  }

  const ENDS = { stalemate: "Stalemate! There are no moves left, so it's a draw.", repeat: "It's a draw. The same position came up three times.", fifty: "It's a draw. Fifty moves went by without progress." };

  function tellBattle(st, text) {
    const g = Realm.game, his = g.turn === foe.color, made = g.history.length - foe.from;
    ui.face.src = Pieces.portrait("k", foe.color === "w" ? "b" : "w");
    ui.side.textContent = `Against: ${Realm.levelName(foe.level)}`;
    say(st.over ? (st.reason === "checkmate" ? `<b class="${his ? "q-no" : "q-ok"}">${his ? "Checkmate. This time your king has fallen." : "Checkmate! You won the battle."}</b>` : ENDS[st.reason] || "It's a draw. Neither army can force checkmate.")
      : text || (g.inCheck() ? `<b class="q-no">Your king is in check!</b> You have to save him.` : made ? "Your move, general." : "Your move, general. This is a practice battle, so it doesn't count in your Progress."));
    const setUp = ["Set up", () => backToSet(), true], done = ["Done", () => leave(), true];
    buttons(st.over ? [["Play again", () => again()], ["Analyze", () => { dropBattle(); begin(true); }, true], setUp, done] : [["Hint", () => hint()], ["Undo", () => undo(), true], setUp, done]);
    const [first, second] = ui.row.children;
    if (!st.over) { first.disabled = !his; second.disabled = !his || made < 2; }
  }

  // The first tap gives a clue, the second shows the move, as in his own games.
  let clue = null;
  async function hint() {
    if (moving) return;
    const id = look, g = Realm.copy(), [btn] = ui.row.children;
    if (clue && clue.id === id) {
      Realm.show({ hint: clue.move });
      btn.textContent = "Hint";
      const { move, reason } = clue;
      clue = null;
      return say(`💡 ${Advice.order(g, move)} ${reason}`);
    }
    btn.disabled = true;
    say("Your advisors confer…");
    const move = await AI.bestMove(g, "advisor", 500);
    if (id !== look || !ui || !move) return;
    clue = { ...Advice.explain(g, move), move, id };
    btn.disabled = false;
    btn.textContent = "Show me";
    say(`💡 ${clue.clue}`);
  }

  function rewindTo(n) {
    look++;
    unmark();
    Realm.rewind(Realm.game.history.length - n);
    next();
  }
  function undo() { if (!moving) rewindTo(Math.max(foe.from, Realm.game.history.length - 2)); }
  function again() { if (!moving) rewindTo(foe.from); }

  // An iPad may close the game at any time, so every move is written down.
  function dropBattle() { try { localStorage.removeItem(BATTLE); } catch (e) {} }
  function keepBattle(over) {
    if (over) return dropBattle();
    const moves = Realm.game.history.map(({ move: m }) => nameOf(m));
    try { localStorage.setItem(BATTLE, JSON.stringify({ root, moves, ...foe })); } catch (e) {}
  }
  // the battle he was in, if there was one: puts it on the board
  function recall() {
    try {
      const k = JSON.parse(localStorage.getItem(BATTLE));
      if (!k || !Realm.levelName(k.level) || !"wb".includes(k.color)) return null;
      const g = new Engine.Game(k.root);
      for (const name of k.moves) g.make(g.legalMoves().find(m => nameOf(m) === name));
      root = k.root;
      Realm.arrange(root, null);
      Realm.restore({ g, lastMove: g.history.length ? g.history[g.history.length - 1].move : null });
      return { level: k.level, color: k.color, from: k.from };
    } catch (e) { return null; }
  }

  // ---------- coming and going ----------

  async function open() {
    const mine = ++session;
    while (!Realm.idle) await new Promise(r => setTimeout(r, 120));        // his own game finishes its move first
    if (mine !== session) return;
    Review.drop();
    let start = null;
    try { start = localStorage.getItem(KEPT); } catch (e) {}
    ({ board, turn } = new Engine.Game(start && start.split("/").length === 8 ? start : Engine.START_FEN));
    tips = false;
    crowded = count(p => p) > 32;
    document.body.classList.add("analyzing");
    Realm.enter(onMove);
    const battle = recall();
    battle ? fight(battle) : openSet();
  }

  async function leave() {
    if (!ui) return;
    session++;
    look++;
    moving = false;
    foe = clue = null;
    QuestFX.clear();
    const el = $("quest-panel");
    el.hidden = true;
    el.className = "";
    el.innerHTML = "";
    ui = null;
    Judge.rest();
    AI.stopWeighing();
    Realm.arrange(null, null);
    await Realm.exit("");
    document.body.classList.remove("analyzing");
    if (crowded) Tune3D.reset();                    // drawing them all may have cost some sharpness
    crowded = false;
  }

  addEventListener("keydown", e => {
    if (!ui || mode !== "play" || moving || document.querySelector(".modal-overlay:not([hidden]), dialog[open]")) return;
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (by) { e.preventDefault(); step(by); }
  });

  $("btn-analysis").addEventListener("click", () => { $("menu").hidden = true; open(); });

  return { open, leave, get on() { return !!ui; } };
})();
