"use strict";

/*
 * review.js — looking back at a finished game. He steps through his own moves
 * on the real board, and each one says how good it was and why (verdict.js
 * finds the words). The enemy's answers are played in between, without a grade.
 * (Two friends at one board are both looked at.) Where he slipped he can see the better move,
 * or try to find it himself. A line along the bottom shows who was ahead.
 *
 * The moves are weighed in the background, in order, starting the moment the
 * game ends, so there is hardly ever anything to wait for. Stockfish does the
 * weighing (judge.js); where it won't run, the game's own engine does.
 */
const Review = (() => {

  const $ = id => document.getElementById(id);
  const WEIGH_MS = 300, LONGER_MS = 1200;          // for each move; and for one that needs a second look
  const EVEN = 2;                                  // moves this close in winning chances are as good as each other
  const { GRADES, bad } = Verdict;
  const SPECIAL = ["brilliant", "great", "tricky"];

  // ---------- writing a game down, and reading it back ----------

  const nameOf = m => Engine.sqName(m.from) + Engine.sqName(m.to) + (m.promo || "");
  const write = game => game.history.map(h => nameOf(h.move)).join(" ");

  const copy = g => Object.assign(new Engine.Game(), {
    board: g.board.slice(), turn: g.turn, castling: { ...g.castling }, ep: g.ep, halfmove: g.halfmove, fullmove: g.fullmove, history: g.history.slice(),
  });

  // A game being looked at: positions[i] is the board before moves[i].
  function read({ line, mode, color }) {
    const g = new Engine.Game(), S = { line, mode, color: mode === "ai" ? color : "w", moves: [], positions: [copy(g)], names: [], found: [], graded: [], over: null, dropped: false };
    for (const word of line.split(" ")) {
      const m = g.legalMoves().find(m => nameOf(m) === word);
      if (!m) break;
      S.names.push(Verdict.written(g, m));
      g.make(m);
      S.moves.push(m);
      S.positions.push(copy(g));
    }
    S.opening = Openings.find(S.positions);
    const st = g.status();
    S.over = st.over ? st : g.repeats() >= 3 ? { over: true, reason: "repeat" } : null;
    return S;
  }

  // ---------- weighing the moves ----------

  let S = null;                    // the game being looked at
  let line = Promise.resolve();    // one move is weighed at a time
  // How good was this move? With no move, only the best one is wanted. `hard`: take a longer look.
  const ask = (game, move, hard, s = S) => (line = line.then(async () =>
    await Judge.weigh(game, move, hard) || s === S && AI.weighLater(game, move || game.legalMoves()[0], hard ? LONGER_MS : WEIGH_MS)));

  const kept = new Map();          // games already gone through, so coming back to one is instant
  const keyOf = r => [r.mode, r.mode === "ai" ? r.color : "w", r.line].join();

  function drop() {
    if (S && !done()) S.dropped = true;
    S = null;
    AI.stopWeighing();
    Judge.rest();
    line = Promise.resolve();
  }

  function prepare(record) {
    if (S && S.line === record.line && S.mode === record.mode && S.color === (record.mode === "ai" ? record.color : "w")) return S;
    drop();
    S = kept.get(keyOf(record));
    if (S) return S;
    S = read(record);
    weighAll(S);
    return S;
  }

  function stepAt(s, i) {
    const before = s.positions[i], prev = s.moves[i - 1];
    return {
      before, move: s.moves[i], after: s.positions[i + 1], found: s.found[i], next: s.found[i + 1] || null,
      last: prev ? { to: prev.to, hit: before.history[i - 1].captured, promo: prev.promo || null } : null,
      over: i === s.moves.length - 1 ? s.over : null,
      slip: !!s.graded[i - 1] && Verdict.bad(s.graded[i - 1].grade),
    };
  }

  // A move is graded once the reply has been weighed too.
  async function weighAll(s) {
    for (let i = 0; i < s.moves.length; i++) {
      const found = await ask(s.positions[i], s.moves[i]);
      if (s.dropped) return;
      s.found[i] = found;
      if (i) await settle(s, i - 1);
      if (s.dropped) return;
      if (s === S && ui) progress(i - 1);
    }
    await settle(s, s.moves.length - 1);
    if (s.dropped) return;
    kept.set(keyOf(s), s);
    if (kept.size > 12) kept.delete(kept.keys().next().value);
    if (s !== S) return;
    if (ui) progress(s.moves.length - 1);
    else Judge.rest();
  }

  // Is a good move something more: a brilliant sacrifice, a great move, or a tricky one? Each has to stand
  // up to a longer look. Gives the new result, or nothing.
  async function rare(s, i, result) {
    const line = [s.positions[i], s.moves[i]], after = s.positions[i + 1];
    if (result.drop < 2 && Verdict.offer(stepAt(s, i))) {
      if (!await longer(s, i)) return;
      const other = s.found[i].hard ? await Judge.without(...line, true) : null;
      if (s.dropped) return;
      if (other !== null) {
        result = Verdict.grade(stepAt(s, i));
        if (Verdict.brilliant(stepAt(s, i), result, other)) {
          const taken = copy(after);                       // and if they do take it?
          taken.make(Verdict.offer(stepAt(s, i)).by);
          const then = taken.status().over ? null : await ask(taken, undefined, false, s);
          return Object.assign(result, { grade: "brilliant", trap: then ? then.top : 0 });
        }
      }
    }
    // (going back and forth, the same move in the same position is only great once)
    const place = k => s.positions[k].turn + s.positions[k].board.join(), again = s.graded.some((r, k) => k < i && r.grade === "great" && place(k + 1) === place(i + 1));
    if (!again && !s.opening.known[i + 1] && Verdict.special(stepAt(s, i), result)) {
      // a great move? Look at what else there was; only a clear answer is worth the longer look
      const quick = await Judge.without(...line, false);
      if (s.dropped) return;
      if (quick !== null && Verdict.great(stepAt(s, i), result, quick)) {
        if (!await longer(s, i)) return;
        const other = s.found[i].hard ? await Judge.without(...line, true) : null;
        if (s.dropped) return;
        if (other !== null) {
          result = Verdict.grade(stepAt(s, i));
          if (Verdict.great(stepAt(s, i), result, other)) return Object.assign(result, { grade: "great" });
        }
      }
    }
    // a tricky one? What could he do if they didn't see what he's up to, and how many ways out do they have?
    if (!["best", "good"].includes(result.grade) || !s.found[i + 1]) return result;
    let threat = null;
    for (const hard of [false, true]) {
      const pass = await Judge.pass(after, hard);
      if (s.dropped) return;
      threat = Verdict.threat(stepAt(s, i), result, pass);
      if (!threat) return result;
    }
    const before = s.graded[i - 2];                       // still the same threat as last time
    if (before && before.grade === "tricky" && before.trap.piece === threat.piece && !!before.trap.mate === !!threat.mate) return result;
    const lines = await Judge.answers(after);
    if (s.dropped || !lines || !lines.length) return result;
    const ways = Verdict.answers(threat, after, lines), { top, mine } = s.found[i + 1];
    if (!Verdict.tricky(threat, ways)) return result;
    return Object.assign(result, { grade: "tricky", trap: { ...threat, ...ways, fell: Verdict.chance(top) - Verdict.chance(mine) >= 14 } });
  }

  // Take a longer look at a move. False if he left meanwhile.
  async function longer(s, i, hard = true) {
    const found = await ask(s.positions[i], s.moves[i], hard, s);
    if (s.dropped) return false;
    s.found[i] = found;
    if (s.found[i + 1] && found.sharp) {                   // it looked at the reply for longer too (so this is quick)
      const reply = await ask(s.positions[i + 1], s.moves[i + 1], false, s);
      if (s.dropped) return false;
      if (reply.sharp) s.found[i + 1] = reply;
    }
    // and it says more about the move before, that led to it
    const was = s.graded[i - 1];
    if (!was) return true;
    const now = Verdict.grade(stepAt(s, i - 1)), fine = !bad(now.grade) && now.grade !== "okay";
    if (SPECIAL.includes(was.grade) && fine) return true;
    if (now.grade === "okay" && s.opening.known[i]) now.grade = "good";
    s.graded[i - 1] = now;
    return true;
  }

  async function settle(s, i) {
    if (Verdict.unsure(stepAt(s, i)) && !await longer(s, i)) return;
    let result = Verdict.grade(stepAt(s, i));
    const own = s.mode !== "ai" || s.positions[i].turn === s.color;
    if (own && s.found[i].sharp && !(result.grade === "okay" && s.opening.known[i + 1]) && Verdict.close(stepAt(s, i), result)) {
      if (!await longer(s, i, "close")) return;
      result = Verdict.grade(stepAt(s, i));
    }
    if (own && s.found[i].sharp && !Verdict.bad(result.grade) && result.grade !== "okay") {
      const special = await rare(s, i, result);
      if (s.dropped) return;
      result = special || result;
    }
    if (result.grade === "okay" && s.opening.known[i + 1]) result.grade = "good";        // an opening people play on purpose
    s.graded[i] = result;
  }

  const his = i => S.mode !== "ai" || S.positions[i].turn === S.color;
  const done = () => S.graded.length === S.moves.length;

  // Where he can stop: the start, after each move of his, and the end of the game.
  const isStop = k => k === 0 || k === S.moves.length || his(k - 1);
  const next = k => { do k++; while (k < S.moves.length && !isStop(k)); return Math.min(k, S.moves.length); };
  const prev = k => { do k--; while (k > 0 && !isStop(k)); return Math.max(k, 0); };
  const nearest = k => { for (let d = 0; ; d++) for (const x of [k - d, k + d]) if (x >= 0 && x <= S.moves.length && isStop(x)) return x; };
  const isKey = i => his(i) && S.graded[i] && (bad(S.graded[i].grade) || SPECIAL.includes(S.graded[i].grade));

  // ---------- the panel ----------

  let ui = null;                   // null while no game is being looked at
  let at = 0;                      // how many moves have been made on the board he sees
  let view = "move";               // or "better": the better move is on show; or "try": he's looking for it
  let back = null;                 // what to do when he leaves
  let session = 0;

  const face = p => Pieces.portrait(p[1], p[0]);
  const side = c => (c === "w" ? "White" : "Black");

  function build() {
    const el = $("quest-panel");
    el.hidden = false;
    el.className = "rv";
    el.innerHTML = `
      <div class="q-head"><img class="q-face" alt=""><div><h3></h3><div class="q-side"></div></div></div>
      <p class="q-say" aria-live="polite"></p>
      <div class="btn-row"></div>
      <div class="rv-line">
        <button class="btn btn-ghost rv-step" data-by="-1" aria-label="Back one move">‹</button>
        <div class="rv-track" role="slider" tabindex="0" aria-label="Moves" aria-valuemin="0" aria-valuemax="${S.moves.length}">
          <svg viewBox="0 0 ${S.moves.length} 100" preserveAspectRatio="none" aria-hidden="true"><path class="rv-mine"/><path class="rv-foe"/></svg>
          <span class="rv-word">${S.mode === "ai" ? "You're ahead" : "White ahead"}</span><span class="rv-word rv-low">${S.mode === "ai" ? "Enemy ahead" : "Black ahead"}</span>
          <div class="rv-dots"></div><i class="rv-now"></i>
        </div>
        <button class="btn btn-ghost rv-step" data-by="1" aria-label="Forward one move">›</button>
      </div>`;
    const q = s => el.querySelector(s);
    ui = { el, face: q(".q-face"), title: q("h3"), side: q(".q-side"), say: q(".q-say"), row: q(".btn-row"), track: q(".rv-track"), mine: q(".rv-mine"), foe: q(".rv-foe"), dots: q(".rv-dots"), now: q(".rv-now"), steps: [...el.querySelectorAll(".rv-step")] };
    for (const b of ui.steps) b.addEventListener("click", () => walk(+b.dataset.by));
    bindTrack();
  }

  function buttons(list) {
    ui.row.innerHTML = "";
    ui.row.classList.toggle("three", list.length > 2);
    for (const [label, fn, ghost] of list) {
      const b = document.createElement("button");
      b.className = "btn" + (ghost ? " btn-ghost" : "");
      b.textContent = label;
      b.addEventListener("click", fn);
      ui.row.appendChild(b);
    }
  }

  const badge = grade => `<b class="rv-badge ${grade}"><i>${GRADES[grade].sign}</i>${GRADES[grade].name}</b>`;

  // Slide along the line, or tap it, to go to any move. The board follows when he lets go.
  function bindTrack() {
    let held = false;
    const spot = e => { const r = ui.track.getBoundingClientRect(); return nearest(Math.max(0, Math.min(S.moves.length, Math.round((e.clientX - r.left) / r.width * S.moves.length)))); };
    ui.track.addEventListener("pointerdown", e => { held = true; try { ui.track.setPointerCapture(e.pointerId); } catch (err) {} place(spot(e)); });
    ui.track.addEventListener("pointermove", e => { if (held) place(spot(e)); });
    ui.track.addEventListener("pointerup", e => { if (held) { held = false; go(spot(e)); } });
    ui.track.addEventListener("pointercancel", () => { held = false; place(wanted); });
  }
  function place(k) {
    ui.now.style.left = k / S.moves.length * 100 + "%";
    ui.track.setAttribute("aria-valuenow", k);
    ui.track.setAttribute("aria-valuetext", k ? `Move ${Math.ceil(k / 2)}, ${side(S.positions[k - 1].turn)}: ${S.names[k - 1]}` : "The start");
  }

  // who was ahead after each move, from his side, as far as it has been worked out
  function draw() {
    const n = S.graded.length, pts = [50];
    for (let i = 0; i < n; i++) pts.push(Verdict.chance(S.graded[i].got * (S.positions[i].turn === S.color ? 1 : -1)));
    const shape = keep => `M0 50${pts.map((v, x) => `L${x} ${100 - keep(v)}`).join("")}L${pts.length - 1} 50z`;
    ui.mine.setAttribute("d", shape(v => Math.max(50, v)));
    ui.foe.setAttribute("d", shape(v => Math.min(50, v)));
    ui.dots.innerHTML = S.graded.map((g, i) => (isKey(i) ? `<i class="${g.grade}" style="left:${(i + 1) / S.moves.length * 100}%;top:${Math.max(16, Math.min(84, 100 - pts[i + 1]))}%"></i>` : "")).join("");
  }

  // another move has been graded
  function progress(i) {
    draw();
    if (view === "move" && !answering && (wanted === 0 || wanted === i + 1 || done())) tell();
  }

  // ---------- going through the game ----------

  let wanted = 0, walking = false, answering = false;      // answering: the enemy's move is being played

  const walk = by => go(by > 0 ? next(wanted) : view === "move" ? prev(wanted) : wanted);

  async function go(k) {
    const mine = session;
    k = Math.max(0, Math.min(S.moves.length, k));
    const jump = view !== "move", was = wanted;
    if (!jump && k === wanted) return place(k);
    view = "move";
    wanted = k;
    unmark();
    place(k);
    if (!walking && !(k === next(was) && k > was + 1)) tell();
    if (walking) return;                       // the board catches up when the move being shown is over
    walking = true;
    if (jump) show(at = k > was ? was : Math.max(0, wanted - 1));             // the board was showing something else
    while (at !== wanted) {
      if (wanted === next(at)) {
        answering = at + 1 < wanted;
        answering ? tellAnswer(at) : tell();
        await Realm.play(S.moves[at], false);
        if (answering) await new Promise(done => setTimeout(done, 350));       // time to take it in
        answering = false;
        if (mine !== session) return;
        at++;
      } else { show(at = wanted); tell(); }
    }
    walking = false;
    if (view === "move") mark();
  }

  // the board as it was after `k` moves
  function show(k) { Realm.restore({ g: S.positions[k], lastMove: k ? S.moves[k - 1] : null }); }

  function unmark() { QuestFX.clear(); Realm.show({ mark: null, hint: null }); }

  // what the enemy can do about a bad move, in red
  function mark() {
    if (!at || !S.graded[at - 1] || !his(at - 1) || !bad(S.graded[at - 1].grade)) return;
    const { hit } = Verdict.words(stepAt(S, at - 1), S.graded[at - 1]);
    if (hit) point({ type: "threat", from: hit.from, to: hit.to, king: hit.king });
  }
  function point(m) { Realm.show({ mark: m }); QuestFX.show(m); }

  const keys = () => S.moves.map((m, i) => i).filter(isKey);
  const nextKey = () => keys().find(i => i + 1 > wanted);
  const leaveBtn = ["Done", () => leave(), true];
  const listBtn = () => [S.mode === "ai" ? "All my moves" : "All moves", () => openList(), true];

  // the name of the opening, on the first move of his that belongs to it
  function opening(i) {
    const { name, at } = S.opening;
    return name && (i + 1 === at || i === at && !his(i - 1)) && !bad(S.graded[i].grade) ? `This opening is called ${name}. ` : "";
  }

  // the enemy's move, on the way to his next one
  function tellAnswer(i) {
    ui.face.src = face(S.positions[i].board[S.moves[i].from]);
    ui.title.textContent = i ? "The enemy answers" : "The enemy begins";
    ui.side.textContent = S.names[i];
    ui.say.innerHTML = "";
    buttons([listBtn(), leaveBtn]);
    ui.steps[0].disabled = false;
    ui.steps[1].disabled = wanted === S.moves.length;
  }

  // say what there is to say about the move he's looking at
  function tell() {
    place(wanted);
    ui.steps[0].disabled = wanted === 0;
    ui.steps[1].disabled = wanted === S.moves.length;
    if (!wanted) return tellStart();
    const i = wanted - 1, before = S.positions[i], move = S.moves[i], result = S.graded[i], mine = his(i);
    ui.face.src = face(before.board[move.from]);
    ui.title.textContent = `Move ${Math.floor(i / 2) + 1}: ${S.names[i]}`;
    ui.side.textContent = S.mode === "ai" ? (mine ? "You played this" : "The enemy's last move") : `${side(before.turn)} played this`;
    const key = nextKey(), onward = key === undefined ? [] : [["Next big moment", () => go(key + 1)]];
    if (!result) {
      ui.say.innerHTML = `<span class="rv-wait">Your advisors are still looking at this one…</span>`;
      return buttons([...onward, listBtn(), leaveBtn]);
    }
    ui.say.innerHTML = mine ? `${badge(result.grade)} ${opening(i)}${Verdict.words(stepAt(S, i), result).text}` : Verdict.enemyWords(stepAt(S, i), result).text;
    const slip = mine && (bad(result.grade) || result.grade === "okay");
    if (slip) buttons([["Find a better move", () => tryIt(i)], ["Show me", () => showBetter(i), true], leaveBtn]);
    else if (mine && result.grade === "good" && nameOf(S.found[i].best) !== nameOf(S.moves[i])) buttons([...onward, ["See the best move", () => showBetter(i), true], ...(onward.length ? [] : [listBtn()]), leaveBtn]);
    else buttons([...onward, listBtn(), leaveBtn]);
  }

  // How many of each kind he played. Every move is in one of them, so they add up.
  // The rare ones are only there when there's something to count.
  const RARE = ["brilliant", "tricky", "miss", "missedwin"];
  const KINDS = [["brilliant", ["brilliant"], "brilliant"], ["great", ["great"], "great"], ["tricky", ["tricky"], "tricky"], ["best", ["best"], "best"], ["good", ["good", "only"], "good"], ["okay", ["okay"], "inaccuracy", "inaccuracies"], ["miss", ["miss"], "miss", "misses"], ["missedwin", ["missedwin"], "missed win", "missed wins"], ["mistake", ["mistake"], "mistake", "mistakes"], ["blunder", ["blunder"], "blunder", "blunders"]];
  function tally(mine, who = "") {
    return `<span class="rv-tally">${who && `<em>${who}</em>`}${KINDS.map(([tone, grades, one, many = one]) => {
      const n = mine.filter(g => grades.includes(g.grade)).length;
      return !n && (who || RARE.includes(tone)) ? "" : `<b class="rv-badge ${tone}${n ? "" : " none"}"><i>${GRADES[tone].sign}</i>${n} ${n === 1 ? one : many}</b>`;
    }).join("")}</span>`;
  }

  function tellStart() {
    const key = nextKey(), of = c => S.graded.filter((g, i) => his(i) && (!c || S.positions[i].turn === c));
    const total = S.moves.filter((m, i) => his(i)).length, moves = n => `${n} ${n === 1 ? "move" : "moves"}`;
    ui.face.src = face(S.color + "k");
    ui.title.textContent = "Game Review";
    ui.side.textContent = S.mode === "ai" ? `You were ${side(S.color)}` : "White against Black";
    if (!done()) ui.say.innerHTML = `Let's look back at your game! <span class="rv-wait">Your advisors have looked at ${of().length} of ${S.mode === "ai" ? "your " : ""}${moves(total)}…</span>`;
    else ui.say.innerHTML = (S.mode === "ai" ? `You played ${moves(total)}${S.opening.name ? ` in ${S.opening.name}` : ""}: ${tally(of())}` : ["w", "b"].map(c => tally(of(c), side(c))).join(""))
      + (of().some(g => bad(g.grade)) ? tip() : "No big mistakes at all. Well played!");
    buttons([["Start ›", () => walk(1)], ...(key === undefined ? [] : [["Big moments", () => go(key + 1), true]]), ...(key === undefined ? [listBtn()] : []), leaveBtn]);
  }

  // the one thing worth working on, if something came up more than once
  function tip() {
    const seen = {};
    const TIPS = {
      hang: "Before you move, ask: <b>what can they take?</b>",
      mate: "Keep an eye on <b>your king</b> before you attack.",
      fork: "Watch out for <b>forks</b>. The Twin Flames quest can help.",
      "missed free": "Look for <b>pieces with no guard</b>. They're yours to take!",
      "missed bigger": "Look for <b>good trades</b>, where you win the bigger piece.",
      "missed fork": "You had chances for <b>forks</b>. The Twin Flames quest can help.",
      "missed mate": "Look at <b>every check</b>. One of them might be checkmate!",
      win: "When you have a big chance, <b>slow down</b> and look for the strongest move.",
    };
    S.graded.forEach((g, i) => {
      if (!his(i) || !bad(g.grade)) return;
      const s = stepAt(S, i), hit = Verdict.missing(g.grade) ? null : Verdict.punishment(s), missed = "missed " + Verdict.better(s).why, why = hit ? hit.kind : g.grade === "missedwin" ? "missed mate" : g.grade === "miss" && !TIPS[missed] ? "win" : missed;
      seen[why] = (seen[why] || 0) + 1;
    });
    const top = Object.keys(seen).filter(k => TIPS[k] && seen[k] > 1).sort((a, b) => seen[b] - seen[a])[0];
    return top ? TIPS[top] : "Let's see what happened.";
  }

  // ---------- the better move ----------

  const lower = text => text[0].toLowerCase() + text.slice(1);
  const goBack = i => ["Back to my move", () => go(i + 1), true];

  // A button was tapped while a move is still being shown: do it once the board stands still,
  // unless he has gone somewhere else by then.
  async function still() {
    const mine = session, was = wanted, seen = view;
    while (walking) {
      await new Promise(done => setTimeout(done, 50));
      if (mine !== session || was !== wanted || seen !== view) return false;
    }
    return true;
  }

  async function showBetter(i) {
    if (!await still()) return;
    view = "better";
    const it = Verdict.better(stepAt(S, i)), { grade, drop } = S.graded[i], good = grade === "good", even = good && drop < EVEN;
    ui.title.textContent = `Move ${Math.floor(i / 2) + 1}: ${S.names[i]}`;
    ui.side.textContent = even ? "Another good move" : good ? "The best move" : "A better move";
    unmark();
    show(i);
    Realm.show({ hint: it.move });
    point({ type: "march", from: it.move.from, to: it.move.to });
    ui.say.innerHTML = even ? `<b class="q-ok">Both moves are good here.</b> This is the other one: ${lower(it.order)}`
      : good ? `<b class="q-ok">Your move was good.</b> This one is a little stronger: ${lower(it.order)} ${it.reason}`
      : `<b class="q-ok">Better:</b> ${it.order} ${it.reason}`;
    buttons([...(i + 1 < S.moves.length ? [["Next ›", () => walk(1)]] : []), goBack(i), leaveBtn]);
  }

  // He looks for it himself. Any good move will do, not only the very best.
  async function tryIt(i) {
    if (!await still()) return;
    view = "try";
    const before = S.positions[i], mine = session, { clue, why } = Verdict.better(stepAt(S, i));
    const here = () => mine === session && view === "try";
    unmark();
    show(i);
    ui.title.textContent = `Move ${Math.floor(i / 2) + 1}: your turn`;
    ui.side.textContent = `Playing ${side(before.turn)}`;
    ui.say.innerHTML = `<b class="q-go">Find a better move${S.mode === "ai" ? "" : ` for ${side(before.turn)}`}.</b> ${why === "quiet" ? "Look for a safe move that helps your army." : clue}`;
    buttons([["Show me", () => { Realm.lock(true); showBetter(i); }, true], ["Back to my move", () => { Realm.lock(true); go(i + 1); }, true], leaveBtn]);
    Realm.lead(before.turn);
    Realm.enter(async move => {
      Realm.lock(true);
      buttons([leaveBtn]);
      walking = true;
      const was = nameOf(move) === nameOf(S.moves[i]);
      const [, found] = await Promise.all([Realm.play(move, false), was ? null : ask(before, move)]);
      const after = copy(Realm.game), over = after.status(), next = was || over.over ? null : await ask(after);
      walking = false;
      if (!here()) return;
      const step = { before, move, after, found, next, last: null, over: over.over ? over : null }, result = was ? S.graded[i] : Verdict.grade(step);
      const retry = ["Try again", () => tryIt(i)];
      if (was) {
        ui.say.innerHTML = `<b class="q-no">That's the move you played.</b> Look for a different one.`;
        return buttons([retry, ["Show me", () => showBetter(i), true], leaveBtn]);
      }
      if (bad(result.grade) || result.grade === "okay") {
        Sound.creak();
        const hit = Verdict.punishment(step);
        ui.say.innerHTML = `<b class="q-no">✗ Not quite.</b> ${bad(result.grade) ? (hit ? hit.text : "There's a stronger move.") : "That's all right, but there's an even better one."}`;
        if (hit && bad(result.grade)) point({ type: "threat", from: hit.from, to: hit.to, king: hit.king });
        return buttons([retry, ["Show me", () => showBetter(i), true], leaveBtn]);
      }
      Sound.magic();
      ui.say.innerHTML = `<b class="q-ok">✓ Yes! That's better.</b> ${Verdict.words(step, result).text}`;
      buttons([...(i + 1 < S.moves.length ? [["Next ›", () => walk(1)]] : []), goBack(i), leaveBtn]);
    });
    Realm.lock(false);
  }

  // ---------- every move, written down ----------

  function openList() {
    const solo = S.mode === "ai";              // only his own moves
    const cell = i => {
      if (i >= S.moves.length) return "<span></span>";
      const g = S.graded[i], sign = g ? `<i class="${g.grade}" title="${GRADES[g.grade].name}">${GRADES[g.grade].sign}</i>` : "<i></i>";
      return `<button data-i="${i}" class="${i === wanted - 1 ? "now" : ""}" aria-label="${side(S.positions[i].turn)}: ${S.names[i]}${g ? ". " + GRADES[g.grade].name : ""}"><img src="${face(S.positions[i].board[S.moves[i].from])}" alt=""><span>${S.names[i]}</span>${solo && g ? `<small class="${g.grade}">${GRADES[g.grade].name}</small>` : ""}${sign}</button>`;
    };
    const rows = [];
    for (let i = 0; i < S.moves.length; i += 2) {
      const own = i + (S.color === "b" ? 1 : 0);
      if (!solo || own < S.moves.length) rows.push(`<li><em>${i / 2 + 1}</em>${solo ? cell(own) : cell(i) + cell(i + 1)}</li>`);
    }
    const box = Quests.open(solo ? "rv-sheet solo" : "rv-sheet", `<button class="q-close" aria-label="Close">✕</button><h2>${solo ? "All My Moves" : "All Moves"}</h2>
      <p>Tap a move to see it on the board.</p>
      ${solo ? "" : `<div class="rv-heads"><em></em><b>White</b><b>Black</b></div>`}<ol class="rv-moves">${rows.join("")}</ol>
      <p class="rv-key">${Object.keys(GRADES).map(g => `<span><i class="${g}">${GRADES[g].sign}</i> ${GRADES[g].name.replace(/( move)?!?$/, m => (g === "only" ? m : ""))}${g === "okay" ? " (a small slip)" : ""}</span>`).join("")}</p>`);
    box.querySelector(".q-close").addEventListener("click", Quests.close);
    for (const b of box.querySelectorAll("[data-i]")) b.addEventListener("click", () => { Quests.close(); go(+b.dataset.i + 1); });
    const now = box.querySelector(".now");
    if (now) now.scrollIntoView({ block: "center" });
  }

  // ---------- coming and going ----------

  async function open(record, then) {
    const mine = ++session, s = prepare(record);
    if (!s.moves.length) return;
    while (!Realm.idle) await new Promise(r => setTimeout(r, 120));       // a game he's still playing finishes its move first
    if (mine !== session || s !== S) return;
    back = then || null;
    at = wanted = 0;
    view = "move";
    walking = answering = false;
    build();
    document.body.classList.add("reviewing");
    Realm.enter(null);
    Realm.lock(true);
    Realm.lead(S.color, true);
    show(0);
    draw();
    tell();
  }

  async function leave() {
    if (!ui) return;
    session++;
    ui = null;
    if (!done()) drop();                       // no more thinking in the background while he plays
    else Judge.rest();
    unmark();
    Quests.close();
    const el = $("quest-panel");
    el.hidden = true;
    el.className = "";
    document.body.classList.remove("reviewing");
    const then = back;
    back = null;
    await Realm.exit("");
    if (then) then();
  }

  addEventListener("keydown", e => {
    if (!ui || document.querySelector(".modal-overlay:not([hidden]), dialog[open]")) return;
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (by) { e.preventDefault(); walk(by); }
  });

  return { write, prepare, drop, open, leave, get on() { return !!ui; } };
})();
