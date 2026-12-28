"use strict";

/*
 * quests.js — the campaign: realms that each teach one chess idea.
 *
 * A realm offers a lesson, guided puzzles, trials and a boss, in any order the
 * player likes. Trials adapt to the player and bring missed puzzles back days
 * later. The boss mixes ideas without naming them, because real games never
 * announce "there's a fork here". Rounds are short (about five minutes), and one
 * left in the middle is picked up at the same puzzle. Most puzzles have one right answer; a threat
 * may have several, and a "battle" is a won endgame played out to checkmate.
 * Stars are for getting it right first time. Nothing is ever timed.
 *
 * What the realms contain is in realms.js; how each idea is taught, in ideas.js.
 * The board itself belongs to app3d.js; this drives it through window.Realm.
 * Progress is kept on this device only.
 */
const Quests = (() => {

  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // time to read something; a tap anywhere moves on
  const reading = ms => new Promise(r => {
    const done = () => { clearTimeout(t); removeEventListener("pointerdown", done); r(); };
    const t = setTimeout(done, ms);
    sleep(250).then(() => addEventListener("pointerdown", done, { once: true }));
  });
  const DAY = 86400000;

  const TRIALS = 5, TRIALS_PASS = 3, BOSS = 6, BOSS_PASS = 4;

  // ---------- saved progress ----------

  const KEY = "cor-quests-v1";
  const fresh = () => ({ story: false, guided: false, trials: false, boss: false, rating: 800, played: 0, first: 0, bestTrial: 0, bestBoss: 0, seen: {}, review: {}, part: {} });
  let save = { prizes: {} };
  try { save = { ...save, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) {}
  if ("embers" in save) { save.prizes.embers = save.embers; delete save.embers; }      // saves from when there was one realm
  for (const r of REALMS) save[r.id] = { ...fresh(), ...save[r.id] };
  save.extra = { hang: [0, 0], mate1: [0, 0], ...save.extra };     // [played, first try] for the ideas without a realm
  if (!save.v) {                         // rounds used to be longer: ten puzzles (or five sieges), and eight shields
    const shrink = (best, was, now, need, won) => { const n = Math.round(best * now / was); return won ? Math.max(need, n) : Math.min(need - 1, n); };
    for (const r of REALMS) {
      const P = save[r.id];
      P.bestTrial = shrink(P.bestTrial, r.rounds ? 5 : 10, r.rounds || TRIALS, r.pass || TRIALS_PASS, P.trials);
      P.bestBoss = shrink(P.bestBoss, 8, BOSS, BOSS_PASS, P.boss);
    }
    save.v = 2;
  }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

  // ---------- puzzles ----------

  const all = {}, byKind = {};
  for (const realm of REALMS) {
    for (const set in realm.puzzles || {}) {
      realm.puzzles[set] = realm.puzzles[set].map(([id, fen, moves, rating, kind, key, sq, use, threat, good]) => {
        // guided puzzles are always led from the teacher's side (the enemy moves first)
        if (set === "guided" && fen.split(" ")[1] === realm.teacher[1]) {
          ({ fen, moves } = Tactics.mirror(fen, moves));
          if (sq) sq = sq[0] + (9 - +sq[1]);
        }
        const p = { id, fen, rating, kind, use, moves: moves.split(" "), key: key == null ? -1 : key, pin: sq ? Engine.sqIndex(sq) : -1, threat, good: good && good.split(" ") };
        p.color = fen.split(" ")[1] === "w" ? "b" : "w";       // the enemy moves first
        if (set === "trials") p.home = realm.id;
        if (set !== "guided") (byKind[kind] = byKind[kind] || []).push(p);
        return (all[id] = p);
      });
    }
  }
  const seenAt = id => Math.max(0, ...REALMS.map(r => save[r.id].seen[id] || 0));
  // the unseen puzzle nearest the player's level (or the one seen longest ago)
  function nearest(list, rating, taken) {
    const free = list.filter(p => !taken.has(p.id));
    const unseen = free.filter(p => !seenAt(p.id));
    const from = unseen.length ? unseen : free.slice().sort((a, b) => seenAt(a.id) - seenAt(b.id)).slice(0, 25);
    const near = from.slice().sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, 4);
    return near[Math.floor(Math.random() * near.length)];
  }

  // a new realm starts a little below how the player is doing elsewhere
  function settle(P, least = 0) {
    if (P.played) return;
    const known = REALMS.map(r => save[r.id]).filter(o => o.played >= 5).map(o => o.rating - 100);
    P.rating = Math.max(P.rating, least, ...known);
  }

  // A puzzle counts toward the idea it teaches, whichever realm it was met in.
  function record(realm, p, clean, helped) {
    const home = p.home && p.home !== realm.id ? REALMS.find(r => r.id === p.home) : realm, now = Date.now();
    if (p.id) save[realm.id].seen[p.id] = now;                // battles are dealt fresh each time
    if (save.extra[p.kind]) {
      save.extra[p.kind][0]++;
      if (clean) save.extra[p.kind][1]++;
      return store();
    }
    const P = save[home.id];
    settle(P);
    P.played++;
    if (clean) P.first++;
    // Settle in quickly, then move gently. A miss counts for more than a success, so the
    // puzzles come to rest where about two in three are solved first time.
    const [up, down] = P.played <= 10 ? [80, 120] : [30, 60];
    // An easy one proves little: it never lifts him far above its own level.
    P.rating = clean ? Math.max(P.rating, Math.min(P.rating + up, p.rating + 150)) : P.rating - (helped ? down / 3 : down);
    P.rating = Math.max(550, Math.min(1850, P.rating));
    // spaced review: a miss returns after 1, 3, then 7 days until each is solved cleanly
    if (p.home) {
      const R = save[p.home].review, r = R[p.id];
      if (!clean) R[p.id] = { stage: 0, due: now + DAY };
      else if (r) {
        if (r.stage >= 2) delete R[p.id];
        else R[p.id] = { stage: r.stage + 1, due: now + [3, 7][r.stage] * DAY };
      }
    }
    store();
  }

  // ---------- running a stage; leaving at any moment is safe ----------

  class Left extends Error {}
  let run = 0;
  const guard = async (mine, promise) => { const v = await promise; if (mine !== run) throw new Left(); return v; };

  async function stage(fn) {
    const mine = ++run;
    closeSheet();
    const still = p => guard(mine, p);
    try {
      await still(leaving);
      while (!Realm.idle) await still(sleep(120));          // let the player's own game finish its move
      await still(Parents.open());                           // nothing new starts once play time is up
      Realm.enter(null);
      await fn(still);
    } catch (e) {
      if (!(e instanceof Left)) { console.error(e); leave(); }
    }
  }

  let leaving = Promise.resolve();
  function leave() { return (leaving = doLeave()); }

  async function doLeave() {
    run++;
    resting = false;
    QuestFX.clear();
    $("quest-panel").hidden = true;
    splash(null);
    const kept = current && underway(progress(current));
    await Realm.exit(kept ? "Your quest is saved. Tap Quests to carry on." : "");
  }

  // ---------- the panel under the board ----------

  const face = (type, color) => `<img class="q-face" src="${Pieces.portrait(type, color)}" alt="">`;

  let ui = null;
  let current = null;                  // the realm last played, which the Quests button goes back to
  function panel({ title, teacher, count, boss }) {
    const el = $("quest-panel");
    el.hidden = false;
    el.innerHTML = `
      <div class="q-head">${face(...teacher)}<div><h3>${title}</h3><div class="q-side"></div></div></div>
      <div class="q-pips ${boss ? "q-shields" : ""}">${"<i></i>".repeat(count || 0)}</div>
      <p class="q-say" aria-live="polite"></p>
      <div class="btn-row"></div>`;
    ui = { say: el.querySelector(".q-say"), row: el.querySelector(".btn-row"), pips: [...el.querySelectorAll(".q-pips i")], side: el.querySelector(".q-side"), face: el.querySelector(".q-face"), color: null };
    Realm.layout();                      // the board makes room
  }

  // Which side is his? Puzzles switch about, so say it, show his own king, and call out a change.
  function lead(color) {
    const name = color === "w" ? "White" : "Black", last = ui.color;
    ui.side.textContent = `You are ${name}`;
    ui.face.src = Pieces.portrait("k", color);
    ui.color = color;
    if (last !== color) splash(last ? `Now you're ${name}!` : `You're ${name}!`);
    return last !== color;
  }

  const say = (html, tone) => { ui.say.innerHTML = html; ui.say.className = "q-say " + (tone || ""); };

  // the verdict on a move comes first, so there is never a doubt
  const right = (html, word = "Correct!") => say(`<b class="q-ok">✓ ${word}</b> ${html}`, "good");
  const wrong = html => say(`<b class="q-no">✗ Not quite.</b> ${html}`, "bad");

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
  const leaveBtn = ["Back to my game", () => leave(), true];
  const pressed = label => new Promise(r => { buttons([[label, r], leaveBtn]); waiting = ui.row.firstChild; });

  // Tapping the board while the game waits for a button: point at the button.
  let waiting = null;
  addEventListener("pointerdown", e => {
    if (!waiting || !waiting.isConnected || e.target.closest("button, .modal-overlay, #quest-panel")) return;
    waiting.classList.remove("nudge");
    void waiting.offsetWidth;            // restart the animation
    waiting.classList.add("nudge");
  }, true);

  function splash(text) {
    let el = $("quest-splash");
    if (!el) {
      el = document.createElement("div");
      el.id = "quest-splash";
      $("board3d-wrap").appendChild(el);
    }
    el.className = "";
    el.textContent = text || "";
    void el.offsetWidth;                 // restart the animation
    if (text) el.className = "show";
  }

  // ---------- one puzzle ----------

  const NAMES = Pieces.NAMES;
  const nameAt = sq => NAMES[Realm.game.board[sq]];

  const LOUD = { fork: Sound.whoomp, pin: Sound.zap, threat: Sound.roar, shield: Sound.magic, march: Sound.magic, box: Sound.zap, skewer: Sound.zap, reveal: Sound.clash, gift: Sound.magic };
  function show(mark, loud) {
    if (!mark) return hide();
    Realm.show({ mark });
    QuestFX.show(mark);
    if (loud) (LOUD[mark.type] || Sound.creak)();
  }
  function hide() { QuestFX.clear(); Realm.show({ mark: null }); }

  // the army rattles when a king falls
  function crash() { Board3D.shake(0.3); Sound.boom(); Sound.woodCrack(); }

  const uciOf = m => Engine.sqName(m.from) + Engine.sqName(m.to) + (m.promo || "");
  function isMate(g, move) { g.make(move); const mate = g.status().reason === "checkmate"; g.undo(); return mate; }

  // Why was that move wrong? Plays the enemy's punishment when there is a real one,
  // and otherwise says what `slip` does. `took`: the worth of what the move captured.
  async function explainMiss(slip, took, still) {
    const g = Realm.game;
    const st = g.status();
    if (st.over) return { text: "That ends the battle in a draw, and you had a winning move. Look again.", back: 1 };
    const mates = g.legalMoves().find(m => isMate(g, m));
    if (mates) {
      await still(Realm.play(mates, false));
      return { text: "Careful! That lets the enemy checkmate you.", back: 2 };
    }
    await still(sleep(60));
    const reply = await still(AI.bestMove(Realm.copy(), "advisor"));
    const victim = reply && g.board[reply.to];
    if (victim && Tactics.winsMaterial(g, reply) && Tactics.VALUE[victim[1]] > Math.max(1, took)) {
      const name = NAMES[victim];
      await still(Realm.play(reply, false));
      return { text: `That loses ${/^(Nyx|Hexa)/.test(name) ? name : `your ${name}`}. Before you move, ask: <b>what can they take?</b>`, back: 2 };
    }
    if (took && Tactics.VALUE.n <= took) return { text: "You won something, but there's an even better move.", back: 1 };
    return { text: slip(), back: 1 };
  }

  // Resolves { clean, moves, perfect }. `secret`: don't say what kind of puzzle it is.
  // `best`: he is playing it again, and this was his fewest moves; nothing is written down.
  async function puzzle(realm, p, still, { secret = false, hints = true, intro = "", best = 0 } = {}) {
    const g = Realm.game, idea = Ideas[p.kind];
    let misses = 0, helped = 0, found = null, last = null, was = null, made = null;
    hide();
    splash(null);
    await still(Realm.load(p.fen, p.color));
    const news = lead(p.color);
    buttons([leaveBtn]);
    say("Watch the enemy's move…");
    await still(sleep(news ? 1600 : 800));                    // time to read it before the enemy moves
    await still(Realm.play(Tactics.findMove(g, p.moves[0]), false));

    for (let ply = 1; ply < p.moves.length; ply += 2) {
      const want = Tactics.findMove(g, p.moves[ply]);
      let level = 0;                   // how far down the hint ladder we are, for this move
      const burning = p.key > 0 && ply > p.key ? [() => show(idea.after(p, g))] : [];      // the idea, still working
      let lit = [...burning];          // everything lit up right now
      if (ply === 1) say(intro || (secret ? "Your move. What do you see?" : idea.ask(p, g)));
      else right(secret && (ply <= p.key || p.kind === "back" || p.kind === "pawn") ? "Keep going." : idea.next(p, ply, want));

      for (;;) {
        const hint = () => {
          helped++;
          level = Math.min(3, level + 1);
          if (level === 1) {
            const h = secret ? { text: "Try them in this order: <b>checks, captures, threats</b>. What does each one do?" } : idea.hint(p, ply, g, want);
            say(h.text);
            if (h.mark) { show(h.mark); lit.push(() => show(h.mark)); }
          }
          const from = want.from;
          if (level === 2) { say(`Look at your <b>${nameAt(from)}</b>.`); Realm.show({ hint: { from, to: null } }); lit.push(() => Realm.show({ hint: { from, to: null } })); }
          if (level === 3) { say(`Move the <b>${nameAt(from)}</b> to <b>${Engine.sqName(want.to)}</b>. Can you see why?`); Realm.show({ hint: want }); lit.push(() => Realm.show({ hint: want })); }
        };
        const move = await still(new Promise(r => {
          buttons([...(hints || misses ? [["💡 Hint", hint]] : []), ["↻ Watch again", () => r(null), true], leaveBtn]);
          Realm.enter(r);
          Realm.lock(false);
        }));
        Realm.lock(true);
        buttons([leaveBtn]);
        if (!move) {                   // the enemy's last move once more: it is often the clue, and looking is free
          hide();
          Realm.rewind(1);
          await still(sleep(700));
          await still(Realm.play(Tactics.findMove(g, p.moves[ply - 1]), false));
          for (const light of lit) light();
          continue;
        }

        const victim = g.board[move.to];
        const uci = uciOf(move), solved = uci === uciOf(want) || !!p.good && p.good.includes(uci) || isMate(g, move);     // any checkmate is a right answer
        const lastPly = ply + 2 >= p.moves.length;
        hide();
        was = g.board.slice();
        made = move;

        if (solved) {
          if (victim) last = victim;
          await still(Realm.play(move, Realm.battles && lastPly));       // save the full battle for the winning blow
          break;
        }
        misses++;
        await still(Realm.play(move, false));
        Sound.creak();
        const why = await still(explainMiss(() => idea.slip(p, ply, move, g), victim ? Tactics.VALUE[victim[1]] : 0, still));
        wrong(why.text);
        await still(pressed("Try again"));
        Realm.rewind(why.back);
        lit = [...burning];
        for (const light of lit) light();
      }

      if (g.status().reason === "checkmate") {
        found = idea.mate ? idea.mate(p, g) : { praise: "<b>Checkmate!</b> The king had nowhere left to go." };
        if (found.mark) show(found.mark);
        splash("Checkmate!");
        crash();
        await still(sleep(1500));
        break;
      }
      const end = ply + 2 > p.moves.length - 1 && idea.done;
      if (ply === p.key || end) {
        found = end ? idea.done(p, g, made, was) : idea.key(p, g);
        show(found.mark, true);
        splash(found.splash);
        right(found.text);
        await still(reading(2600));
      }
      if (ply + 1 < p.moves.length) {
        hide();
        await still(Realm.play(Tactics.findMove(g, p.moves[ply + 1]), false));
        if (p.key > 0 && ply >= p.key) show(idea.after(p, g));
      }
    }
    if (g.status().reason !== "checkmate") hide();
    const clean = !misses && !helped;
    Sound.magic();
    right((found ? found.praise : idea.end(last)) + (clean ? "" : " That one took a second look, and that's how you learn it."), "Solved!");
    if (!best) record(realm, p, clean, helped && !misses);
    return { clean, moves: 1, perfect: clean };
  }

  // ---------- one battle: a lone king to checkmate, played to the end ----------

  // how hard a fight each set of pieces can be, in moves to mate
  const REACH = { rr: [3, 6], qr: [3, 5], q: [3, 9], r: [5, 14] };
  function deal(men, rating, color = "w", range = null) {
    const [lo, hi] = REACH[men], hard = Math.max(0, Math.min(1, (rating - 550) / 1300)), at = lo + (hi - lo) * hard;
    const [from, to] = range || [Math.max(lo, Math.floor(at) - 1), Math.min(hi, Math.ceil(at) + 1)];
    const s = Mating.start(men, from, to, color);
    return { kind: "finish", men, color, fen: s.fen, least: s.n, rating };
  }

  // `coach`: the box glows and every move gets a word of advice
  async function battle(realm, p, still, { hints = true, intro = "", coach = false, best = 0 } = {}) {
    const g = Realm.game, idea = Ideas.finish, me = p.color;
    let misses = 0, helped = 0, n = 0;
    hide();
    splash(null);
    await still(Realm.load(p.fen, me));
    lead(me);
    say(best ? idea.rematch(best, p.least) : intro || idea.ask(p));
    for (;;) {
      if (coach) show(idea.box(g, me));
      let level = 0;
      const hint = () => {
        helped++;
        level = Math.min(3, level + 1);
        const want = Mating.best(g);
        if (level === 1) { const h = idea.hint(g, want, me); say(h.text); show(h.mark); }
        if (level === 2) { say(`Look at your <b>${nameAt(want.from)}</b>.`); Realm.show({ hint: { from: want.from, to: null } }); }
        if (level === 3) { say(`Move the <b>${nameAt(want.from)}</b> to <b>${Engine.sqName(want.to)}</b>. Can you see why?`); Realm.show({ hint: want }); }
      };
      const before = Mating.yours(g.board, me), was = Mating.box(g.board, me).length;
      const move = await still(new Promise(r => {
        buttons([...(hints || misses ? [["💡 Hint", hint]] : []), ...(hints && n ? [["↩ Undo", () => r(null), true]] : []), leaveBtn]);
        Realm.enter(r);
        Realm.lock(false);
      }));
      Realm.lock(true);
      buttons([leaveBtn]);
      hide();
      if (!move) {                     // his last move and the reply; like a hint, it helps, so it isn't a first try
        helped++;
        Realm.rewind(2);
        n--;
        Sound.creak();
        say("You're back before that move. <b>What else could you try?</b>");
        continue;
      }
      await still(Realm.play(move, false));
      n++;
      const st = g.status();
      if (st.reason === "checkmate") break;

      // the win is gone: a stalemate, or a piece left where he can take it
      if (st.over || Mating.his(g.board, me) === Infinity) {
        misses++;
        let back = 1;
        if (st.over) { splash("Stalemate!"); Sound.creak(); say(idea.draw(), "bad"); }
        else {
          const grab = Mating.reply(g), name = nameAt(grab.to);
          await still(sleep(300));
          await still(Realm.play(grab, false));
          back = 2;
          Sound.creak();
          say(idea.lost(name), "bad");
        }
        await still(pressed("Try again"));
        Realm.rewind(back);
        n--;
        continue;
      }
      const words = coach && idea.coach(was, Mating.box(g.board, me).length, before, Mating.his(g.board, me), g.board[move.to][1] === "k");
      if (words) say(words, "good");
      else if (n % 8 === 0 && hints) say("Stuck? A hint will show you his box.");
      else if (n === 1) say("");
      await still(sleep(coach ? 700 : 150));
      await still(Realm.play(Mating.reply(g), false));
      if (g.halfmove >= 90) {                    // chess gives you fifty moves; start again before they run out
        misses++;
        say("He has dodged you for almost <b>fifty moves</b>, and that would be a draw. Let's set it up again.", "bad");
        await still(pressed("Try again"));
        await still(Realm.load(p.fen, me));
        n = 0;
      }
    }
    splash("Checkmate!");
    crash();
    await still(sleep(1500));
    Sound.magic();
    const clean = !misses && !helped;
    say(idea.praise(n, p.least, best) + (clean ? "" : " That one took a second look, and that's how you learn it."), "good");
    if (!best) record(realm, p, clean, helped && !misses);
    return { clean, moves: n, perfect: clean && n <= p.least };
  }

  const attempt = (realm, p, still, opts) => (p.kind === "finish" ? battle : puzzle)(realm, p, still, opts);

  // ---------- stages ----------

  const progress = realm => save[realm.id];
  const goal = realm => ({ rounds: realm.rounds || TRIALS, pass: realm.pass || TRIALS_PASS });
  // every finishing screen offers both (the board is already back by then)
  const ways = [["All realms", openMap, true], ["Back to my game", () => {}, true]];

  // The teacher explains and the enemy replies by itself, but every move of his own
  // side is his to make. Right or wrong, he hears about it, and why.
  //
  // A lesson is a row of beats: set up a board, move, tell, and wait for him to read.
  // It stops wherever he has something to do, and each stop is kept, so that
  // "Previous" can take him back to it with the board as it was.
  function beatsOf(L, side) {
    const beats = [{ load: L.fen }];
    let turn = L.fen.split(" ")[1];
    L.steps.forEach((s, i) => {
      const next = L.steps[i + 1];
      if (s.load) { beats.push({ load: s.load }); turn = s.load.split(" ")[1]; }
      (s.play ? s.play.split(" ") : []).forEach((u, n) => {
        beats.push(turn === side ? { his: u, fight: !!s.fight, ask: n ? L.turns[u].ask : "" } : { enemy: u });
        turn = Engine.other(turn);
      });
      const go = next && next.play && !next.load && turn === side ? L.turns[next.play.split(" ")[0]].ask : "";
      beats.push({ tell: s, go });
      if (!go) beats.push({ wait: s.then });
    });
    return beats;
  }

  const lesson = realm => stage(async still => {
    const L = realm.lesson, g = Realm.game, side = realm.teacher[1], beats = beatsOf(L, side);
    const stops = [], BACK = {};
    let text = "", mark = null, arrow = null, made = false;    // what's on show while he thinks; has he moved since the last page?
    const previous = r => (stops.length > 1 ? [["‹ Previous", () => r(BACK), true]] : []);
    const point = () => Realm.show({ hint: arrow && { from: Engine.sqIndex(arrow.slice(0, 2)), to: Engine.sqIndex(arrow.slice(2)) } });

    // his move: resolves BACK if he would rather look at the last page again
    const his = async (u, fight) => {
      const T = L.turns[u], want = Tactics.findMove(g, u);
      let misses = 0, shown = arrow === u;
      for (;;) {
        const move = await still(new Promise(r => {
          const help = () => {
            if (shown) Realm.show({ hint: want });
            buttons([shown ? ["Show me", () => r(want), true] : ["💡 Hint", () => { shown = true; help(); }, true], ...previous(r), leaveBtn]);
          };
          help();
          Realm.enter(r);
          Realm.lock(false);
        }));
        Realm.lock(true);
        if (move === BACK) return BACK;
        buttons([leaveBtn]);
        const uci = uciOf(move), kind = g.board[move.from][1], victim = g.board[move.to];
        const good = uci === u || uci === T.or || isMate(g, move);
        hide();
        Realm.show({ hint: null });
        await still(Realm.play(move, good && fight && Realm.battles));
        if (good) return;
        if (T.same && T.same[uci]) {                           // just as good, but the lesson goes the other way
          Sound.magic();
          right(T.same[uci], "That works too!");
          await still(pressed("Go back"));
          Realm.rewind(1);
        } else {
          misses++;
          Sound.creak();
          const slip = () => (T.miss[kind] || T.miss.other).replace("{box}", () => Mating.box(g.board, side).length);
          const why = T.miss[uci] ? { text: T.miss[uci], back: 1 } : await still(explainMiss(slip, victim ? Tactics.VALUE[victim[1]] : 0, still));
          wrong(why.text);
          await still(pressed("Try again"));
          Realm.rewind(why.back);
        }
        if (misses > 1) shown = true;
        say(text);
        if (mark) show(mark);
      }
    };

    current = realm;
    panel({ title: L.title, teacher: realm.teacher });
    ui.side.textContent = realm.who;
    hide();
    for (let at = 0, again = false; at < beats.length;) {
      const b = beats[at];
      if (b.load) await still(Realm.load(b.load, side));
      if (b.enemy) {
        buttons([leaveBtn]);
        hide();
        mark = arrow = null;           // the picture has changed
        await still(Realm.play(Tactics.findMove(g, b.enemy), false));
      }
      if (b.tell) {
        const s = b.tell;
        hide();
        mark = s.mark ? Ideas.markFor(s.mark, g) : null;
        arrow = s.hint || null;
        point();
        if (mark) show(mark, !!s.splash);
        if (s.splash) splash(s.splash);
        else if (made) Sound.magic();
        if (s.crash) crash();
        text = s.say + (b.go && " " + b.go);
        if (made) right(text); else say(text);
        made = false;
      }
      if (b.his || b.wait) {
        if (b.ask && !again) {
          text = b.ask;
          if (made) right(text); else say(text);
        }
        if (!again) stops.push({ at, text, mark, arrow, kept: Realm.keep() });
        const answer = b.his ? await his(b.his, b.fight) : await still(new Promise(r => {
          buttons([[b.wait, r], ...previous(r), leaveBtn]);
          waiting = ui.row.firstChild;
        }));
        if (answer === BACK) {
          stops.pop();
          const to = stops[stops.length - 1];
          ({ at, text, mark, arrow } = to);
          hide();
          splash(null);
          Realm.restore(to.kept);
          point();
          if (mark) show(mark);
          say(text);
          again = true;
          continue;
        }
        again = false;
        if (b.his) { made = true; mark = arrow = null; }
      }
      at++;
    }
    progress(realm).story = true;
    store();
    guided(realm);
  });

  // After a puzzle: on with the round, or the same one again as often as he likes. The
  // first try is the one that counts, so there is nothing to lose (or to cheat).
  let done = null, resting = false;      // resting: between puzzles, a good place to stop
  async function onward(label, still) {
    for (;;) {
      resting = true;
      const again = await still(new Promise(r => {
        buttons([[label, () => r(false)], [done.perfect ? "↻ Play again" : "↻ Try again", () => r(true), true], leaveBtn]);
        waiting = ui.row.firstChild;
      }));
      resting = false;
      await still(Parents.open());
      if (!again) return;
      const r = await attempt(done.realm, done.p, still, { ...done.opts, best: done.best });
      done.perfect = r.perfect;
      done.best = Math.min(done.best, r.moves);
    }
  }

  // Plays `count` puzzles in a row. Each one is written down as it is finished, and so is
  // the one on the board, so a round left in the middle carries on from there.
  const partOf = (P, what) => P.part[what] || (P.part[what] = { marks: [], ids: [], now: null });
  async function series(realm, what, count, still, pick, opts, after) {
    const P = progress(realm), part = partOf(P, what);
    part.marks.forEach((clean, i) => { ui.pips[i].className = clean ? "star" : "done"; });
    const taken = new Set(part.ids);
    for (let i = part.marks.length; i < count; i++) {
      const now = part.now, p = (typeof now === "string" ? all[now] : now) || pick(i, taken);
      part.now = p.id || p;
      store();
      ui.pips[i].className = "now";
      const how = opts(i, p), r = await attempt(realm, p, still, how);
      done = { realm, p, opts: how, best: r.moves, perfect: r.perfect };
      part.marks.push(r.clean ? 1 : 0);
      if (p.id) { part.ids.push(p.id); taken.add(p.id); }
      part.now = null;
      if (i + 1 === count) delete P.part[what];              // finished: the next one starts afresh
      store();
      if (after) after(r);
      ui.pips[i].className = r.clean ? "star" : "done";
      if (i + 1 < count) await onward("Next", still);
    }
    return part.marks.reduce((a, b) => a + b, 0);
  }

  const guided = realm => stage(async still => {
    const P = progress(realm), coach = !!realm.guided.battles, sets = realm.guided.battles || realm.puzzles.guided;
    current = realm;
    panel({ title: realm.guided.title, teacher: realm.teacher, count: sets.length });
    await series(realm, "guided", sets.length, still, i => (coach ? deal(sets[i][0], 0, "w", sets[i].slice(1)) : sets[i]), i => ({ intro: realm.guided.asks[i], coach }));
    P.guided = true;
    store();
    await onward("Finish", still);
    leave();
    sheet(`${realm.guided.title} complete!`, realm.guided.done, [["⚔ Begin the trials", () => trials(realm)], ...ways]);
  });

  const trials = realm => stage(async still => {
    const P = progress(realm), boss = realm.boss, { rounds, pass: need } = goal(realm);
    current = realm;
    settle(P);
    const again = p => !!(p.id && P.review[p.id]);
    const due = Object.keys(P.review).filter(id => all[id] && P.review[id].due <= Date.now()).slice(0, 2);
    panel({ title: realm.trials, teacher: realm.teacher, count: rounds });
    const firsts = await series(realm, "trials", rounds, still, (i, taken) => {
      const old = due.find(id => !taken.has(id));
      return old ? all[old] : realm.puzzles ? nearest(realm.puzzles.trials, P.rating, taken) : deal(["rr", "q", "r"][i % 3], P.rating, Math.random() < 0.5 ? "w" : "b");
    }, (i, p) => ({ intro: again(p) ? "You've met this one before. Can you get it this time?" : "" }));
    const pass = firsts >= need;
    P.trials = P.trials || pass;
    P.bestTrial = Math.max(P.bestTrial, firsts);
    store();
    await onward("Finish", still);
    leave();
    Sound.fanfare();
    const score = `You ${realm.puzzles ? "solved" : "won"} <b>${firsts} of ${rounds}</b> on the first try.`;
    const fight = [`🛡 Face ${boss.name.replace(/^The /, "the ")}`, () => bossFight(realm)], more = ["Train again", () => trials(realm), true];
    if (pass) sheet("The trials are won!", `${score}${P.boss ? "" : ` You're ready for ${boss.full}.`}`, [fight, more, ...ways]);
    else sheet("Good training!", `${score} Get ${need} to earn the star. Take your time on each one: there is no clock.${realm.puzzles ? " The ones you missed will come back in a few days." : ""}`, [["Try again", () => trials(realm)], ...ways]);
  });

  const bossFight = realm => stage(async still => {
    const P = progress(realm), boss = realm.boss, part = partOf(P, "boss");
    current = realm;
    settle(P, 1000);                    // someone who walks straight up to the boss gets a real fight
    if (!part.kinds) {
      const kinds = part.kinds = [];
      for (const [kind, n] of boss.mix) for (let i = 0; i < n; i++) kinds.push(kind);
      for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    }
    panel({ title: boss.name, teacher: boss.piece, count: BOSS, boss: true });
    ui.side.textContent = "";
    hide();
    const gone = part.marks.length, down = part.marks.filter(Boolean).length;
    part.marks.forEach((clean, i) => { ui.pips[i].className = clean ? "star" : "done"; });
    say(gone ? `“Back for more, general?”<br><br>You've broken <b>${down}</b> ${down === 1 ? "shield" : "shields"} so far, with <b>${BOSS - gone}</b> to go. Break <b>${BOSS_PASS}</b> to win.`
      : `“${boss.taunt}”<br><br>Solve a puzzle first time to break a shield. Break <b>${BOSS_PASS}</b> to win.`);
    await still(pressed(gone ? "Carry on!" : "Attack!"));
    const broken = await series(realm, "boss", BOSS, still, (i, taken) => {
      const kind = part.kinds[i], lone = kind === "finish" && ["q", "r", "qr", "rr"][Math.floor(Math.random() * 4)];
      return lone ? deal(lone, P.rating - 80, Math.random() < 0.5 ? "w" : "b") : nearest(byKind[kind], P.rating - 80, taken);
    }, () => ({ secret: true, hints: false }), r => { if (r.clean) { splash("Shield broken!"); Sound.clash(true); } });
    const win = broken >= BOSS_PASS, firstWin = win && !P.boss;
    P.boss = P.boss || win;
    P.bestBoss = Math.max(P.bestBoss, broken);
    if (firstWin) save.prizes[realm.prize.key] = true;
    store();
    if (firstWin) showPrizes();
    await onward("Finish", still);
    leave();
    if (win) {
      current = null;                   // this realm is free, so the map comes next
      Sound.fanfare();
      sheet(boss.won, `You broke <b>${broken} of ${BOSS}</b> shields, and nobody told you what to look for. That's real chess.${firstWin ? `<br><br>Your prize: ${realm.prize.text}` : ""}`, [["Choose a realm", openMap], ["Fight again", () => bossFight(realm), true], ways[1]]);
    } else {
      sheet(boss.lost, `You broke <b>${broken} of ${BOSS}</b> shields and need ${BOSS_PASS}. ${boss.advice || "In every position, look at checks, captures and threats before you choose."}`, [["Rematch", () => bossFight(realm)], ["Train first", () => trials(realm), true], ...ways]);
    }
  });

  // ---------- map and screens ----------

  let screen = null;
  function closeSheet() { if (screen) screen.remove(); screen = null; }

  function open(cls, html) {
    closeSheet();
    screen = document.createElement("div");
    screen.className = "modal-overlay";
    screen.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
    // a tap outside closes it, but not the second tap of a double tap that opened it
    const shown = performance.now();
    screen.addEventListener("click", e => { if (e.target === e.currentTarget && performance.now() - shown > 600) closeSheet(); });
    document.body.appendChild(screen);
    return screen.firstChild;
  }

  function sheet(title, text, choices) {
    const box = open("q-sheet", `<h2>${title}</h2><p>${text}</p><div class="go-btns"></div>`);
    for (const [label, fn, ghost] of choices) {
      const b = document.createElement("button");
      b.className = "btn" + (ghost ? " btn-ghost" : "");
      b.textContent = label;
      b.addEventListener("click", () => { closeSheet(); fn(); });
      box.querySelector(".go-btns").appendChild(b);
    }
  }

  // one star each for the lesson, the guided puzzles, the trials and the boss
  const starsOf = P => [P.story, P.guided, P.trials, P.boss].filter(Boolean).length;
  const starRow = P => { const n = starsOf(P); return `<span class="q-stars" role="img" aria-label="${n} of 4 stars">${"★".repeat(n)}<i>${"★".repeat(4 - n)}</i></span>`; };
  const underway = P => Object.values(P.part).some(x => x.marks.length || x.now);      // a round left in the middle
  const started = P => starsOf(P) > 0 || underway(P);

  function openMap() {
    current = null;
    const fresh = !REALMS.some(r => started(progress(r)));
    const status = r => {
      const P = progress(r);
      return P.boss ? "Freed!" : started(P) ? "In progress" : fresh && r === REALMS[0] ? "Start here" : r.tricky ? "A bit harder" : "Ready to explore";
    };
    const card = r => `
        <button class="q-realm${fresh && r === REALMS[0] ? " q-first" : ""}" data-id="${r.id}">
          ${face(...r.teacher)}
          <strong>${r.name}</strong><em>${r.idea}</em>${starRow(progress(r))}<small>${status(r)}</small>
        </button>`;
    const box = open("q-map", `<button class="q-close" aria-label="Close">✕</button><h2>The Realms</h2>
      <p>Each realm teaches one secret of chess. They're all open, so pick any one you like.</p>
      <div class="q-lands">${LANDS.map(l => {
        const mine = REALMS.filter(r => r.land === l.id);
        return `<section class="q-land q-land-${l.id}" style="--cards: ${Math.min(3, mine.length)}"><h3>${l.name} <small>${l.what}</small></h3>
        <div class="q-realms">${mine.map(card).join("")}</div></section>`;
      }).join("")}</div>`);
    box.querySelector(".q-close").addEventListener("click", closeSheet);
    for (const b of box.querySelectorAll(".q-realm")) b.addEventListener("click", () => openRealm(REALMS.find(r => r.id === b.dataset.id)));
  }

  // Every step is open. The order is only a suggestion.
  function openRealm(realm) {
    const P = progress(realm), { rounds, pass } = goal(realm);
    const steps = [
      [realm.lesson.title, realm.lesson.what, lesson, P.story, ""],
      [realm.guided.title, realm.guided.what, guided, P.guided, "", "guided", 3],
      [realm.trials, `${realm.trialsWhat || "Five puzzles that adjust to you."} Get ${pass} right first time for the star`, trials, P.trials, P.bestTrial ? `Best ${P.bestTrial}/${rounds}` : "", "trials", rounds],
      [realm.boss.name, `Mixed puzzles, and no clues. Break ${BOSS_PASS} of ${BOSS} shields`, bossFight, P.boss, P.bestBoss ? `Best ${P.bestBoss}/${BOSS}` : "", "boss", BOSS],
    ];
    const half = steps.map(s => (s[5] && P.part[s[5]] && P.part[s[5]].marks.length ? `${P.part[s[5]].marks.length} of ${s[6]} done` : ""));
    const next = half.some(Boolean) ? half.findIndex(Boolean) : P.boss ? -1 : steps.findIndex(s => !s[3]);
    const box = open("q-realm-sheet", `<button class="q-close" aria-label="Close">✕</button>
      <div class="q-title">${face(...realm.teacher)}<div><h2>${realm.name}</h2><p>${realm.story}</p></div></div>
      <ol class="q-steps">${steps.map(([name, what, , done, best], i) => `
        <li><button class="${i === next ? "next" : ""}" data-i="${i}">
          <span class="q-mark">${done ? "★" : i + 1}</span>
          <span><strong>${name}</strong><small>${what}</small></span><em>${half[i] ? `Carry on<br><small>${half[i]}</small>` : best || (i === next ? (i ? "Up next" : "Start here") : "")}</em></button></li>`).join("")}</ol>
      <p class="q-more">Already know this one? Go straight to the boss.</p>
      <div class="go-btns"><button class="btn btn-ghost" data-map>All realms</button></div>`);
    box.querySelector(".q-close").addEventListener("click", closeSheet);
    box.querySelector("[data-map]").addEventListener("click", openMap);
    for (const b of box.querySelectorAll(".q-steps button")) b.addEventListener("click", () => steps[+b.dataset.i][2](realm));
  }

  // what's been won can be switched on and off in the Menu
  function showPrizes() {
    for (const r of REALMS) {
      const { key, label } = r.prize, won = progress(r).boss;
      let row = $("prize-" + key);
      if (won && !row) {
        row = document.createElement("label");
        row.id = "prize-" + key;
        row.innerHTML = `<input type="checkbox"> ${label}`;
        row.firstChild.addEventListener("change", e => { save.prizes[key] = e.target.checked; store(); showPrizes(); });
        document.querySelector("#menu .toggle-row").appendChild(row);
      }
      if (row) row.firstChild.checked = !!save.prizes[key];
      QuestFX.setAmbient(key, won && !!save.prizes[key]);
    }
  }

  const btn = $("btn-quests");
  btn.disabled = true;                 // the armies have to arrive first
  window.addEventListener("armies-ready", () => { btn.disabled = false; showPrizes(); });
  btn.addEventListener("click", () => (current ? openRealm(current) : openMap()));
  window.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });

  return { openMap, openRealm, leave, all, open, close: closeSheet, starsOf, get resting() { return resting; }, get save() { return save; } };
})();
