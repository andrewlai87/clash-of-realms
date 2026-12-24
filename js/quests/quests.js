"use strict";

/*
 * quests.js — the campaign: realms that each teach one chess idea.
 *
 * A realm offers a lesson, guided puzzles, trials and a boss, in any order the
 * player likes. Trials adapt to the player and bring missed puzzles back days
 * later. The boss mixes ideas without naming them, because real games never
 * announce "there's a fork here". Most puzzles have one right answer; a threat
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
  const DAY = 86400000;

  const TRIALS = 10, TRIALS_PASS = 6, BOSS = 8, BOSS_PASS = 6;

  // ---------- saved progress ----------

  const KEY = "cor-quests-v1";
  const fresh = () => ({ story: false, guided: false, trials: false, boss: false, rating: 800, played: 0, first: 0, bestTrial: 0, bestBoss: 0, seen: {}, review: {} });
  let save = { prizes: {} };
  try { save = { ...save, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) {}
  if ("embers" in save) { save.prizes.embers = save.embers; delete save.embers; }      // saves from when there was one realm
  for (const r of REALMS) save[r.id] = { ...fresh(), ...save[r.id] };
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

  function record(realm, p, clean, helped) {
    const P = save[realm.id], now = Date.now();
    if (p.id) P.seen[p.id] = now;                             // battles are dealt fresh each time
    P.played++;
    if (clean) P.first++;
    const step = P.played < 25 ? 70 : 35;                     // settle in quickly, then move gently
    P.rating += clean ? step : helped ? 0 : -step * 0.7;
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
    QuestFX.clear();
    $("quest-panel").hidden = true;
    splash(null);
    await Realm.exit();
  }

  // ---------- the panel under the board ----------

  const faces = {};
  function face(type, color) {
    const k = type + color;
    if (!faces[k]) {
      try { faces[k] = Board3D.portrait(type, color); } catch (e) { console.warn("portrait:", e); return ""; }
    }
    return `<img class="q-face" src="${faces[k]}" alt="">`;
  }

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
    ui = { say: el.querySelector(".q-say"), row: el.querySelector(".btn-row"), pips: [...el.querySelectorAll(".q-pips i")], side: el.querySelector(".q-side") };
    Realm.layout();                      // the board makes room
  }

  const say = (html, tone) => { ui.say.innerHTML = html; ui.say.className = "q-say " + (tone || ""); };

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
  const leaveBtn = ["Back to my game", () => leave(), true];
  const pressed = label => new Promise(r => buttons([[label, r], leaveBtn]));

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

  // Why was that move wrong? Plays the enemy's punishment when there is a real one.
  async function explainMiss(p, ply, move, took, still) {
    const g = Realm.game;
    const st = g.status();
    if (st.over) return { text: "That ends the battle in a draw, and you had a winning move. Look again.", back: 1 };
    const mates = g.legalMoves().find(m => { g.make(m); const over = g.status().reason === "checkmate"; g.undo(); return over; });
    if (mates) {
      await still(Realm.play(mates, false));
      return { text: "Careful! That lets the enemy checkmate you.", back: 2 };
    }
    await still(sleep(60));
    const reply = await still(AI.bestMove(Realm.copy(), "warlord"));
    const victim = reply && g.board[reply.to];
    if (victim && Tactics.winsMaterial(g, reply) && Tactics.VALUE[victim[1]] > Math.max(1, took)) {
      const name = NAMES[victim];
      await still(Realm.play(reply, false));
      return { text: `That loses your ${name}. Before you move, ask: <b>what can they take?</b>`, back: 2 };
    }
    if (took && Tactics.VALUE.n <= took) return { text: "You won something, but there's an even better move.", back: 1 };
    return { text: Ideas[p.kind].slip(p, ply, move, g), back: 1 };
  }

  // Resolves { clean, helped }. `secret`: don't say what kind of puzzle it is.
  async function puzzle(realm, p, still, { secret = false, hints = true, intro = "" } = {}) {
    const g = Realm.game, idea = Ideas[p.kind];
    let misses = 0, helped = 0, found = null, last = null, was = null, made = null;
    hide();
    splash(null);
    await still(Realm.load(p.fen, p.color));
    ui.side.textContent = p.color === "w" ? "You lead the Ivory Order" : "You lead the Obsidian Legion";
    buttons([leaveBtn]);
    say("Watch the enemy's move…");
    await still(sleep(800));
    await still(Realm.play(Tactics.findMove(g, p.moves[0]), false));

    for (let ply = 1; ply < p.moves.length; ply += 2) {
      const want = Tactics.findMove(g, p.moves[ply]);
      let level = 0;                   // how far down the hint ladder we are, for this move
      if (ply === 1) say(intro || (secret ? "Your move. What do you see?" : idea.ask(p, g)));
      else say(secret && (ply <= p.key || p.kind === "back" || p.kind === "pawn") ? "Good! Keep going." : idea.next(p, ply, want), "good");

      for (;;) {
        const hint = () => {
          helped++;
          level = Math.min(3, level + 1);
          if (level === 1) {
            const h = secret ? { text: "Try them in this order: <b>checks, captures, threats</b>. What does each one do?" } : idea.hint(p, ply, g, want);
            say(h.text);
            if (h.mark) show(h.mark);
          }
          if (level === 2) { say(`Look at your <b>${nameAt(want.from)}</b>.`); Realm.show({ hint: { from: want.from, to: null } }); }
          if (level === 3) { say(`Move the <b>${nameAt(want.from)}</b> to <b>${Engine.sqName(want.to)}</b>. Can you see why?`); Realm.show({ hint: want }); }
        };
        buttons(hints || misses ? [["💡 Hint", hint], leaveBtn] : [leaveBtn]);
        const move = await still(new Promise(r => { Realm.enter(r); Realm.lock(false); }));
        Realm.lock(true);
        buttons([leaveBtn]);

        const victim = g.board[move.to];
        let right = move.from === want.from && move.to === want.to && (move.promo || null) === (want.promo || null) || !!p.good && p.good.includes(Engine.sqName(move.from) + Engine.sqName(move.to) + (move.promo || ""));
        if (!right) { g.make(move); right = g.status().reason === "checkmate"; g.undo(); }     // any checkmate is a right answer
        const lastPly = ply + 2 >= p.moves.length;
        hide();
        was = g.board.slice();
        made = move;

        if (right) {
          if (victim) last = victim;
          await still(Realm.play(move, Realm.battles && lastPly));       // save the full battle for the winning blow
          break;
        }
        misses++;
        await still(Realm.play(move, false));
        Sound.creak();
        const why = await still(explainMiss(p, ply, move, victim ? Tactics.VALUE[victim[1]] : 0, still));
        say(why.text, "bad");
        await still(pressed("Try again"));
        Realm.rewind(why.back);
        if (p.key > 0 && ply > p.key) show(idea.after(p, g));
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
        say(found.text, "good");
        await still(sleep(2600));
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
    say((found ? found.praise : idea.end(last)) + (clean ? "" : " That one took a second look, and that's how you learn it."), "good");
    record(realm, p, clean, helped && !misses);
    return { clean };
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
  async function battle(realm, p, still, { hints = true, intro = "", coach = false } = {}) {
    const g = Realm.game, idea = Ideas.finish, me = p.color;
    let misses = 0, helped = 0, n = 0;
    hide();
    splash(null);
    await still(Realm.load(p.fen, me));
    ui.side.textContent = me === "w" ? "You lead the Ivory Order" : "You lead the Obsidian Legion";
    say(intro || idea.ask(p));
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
      buttons(hints || misses ? [["💡 Hint", hint], leaveBtn] : [leaveBtn]);
      const before = Mating.yours(g.board, me), was = Mating.box(g.board, me).length;
      const move = await still(new Promise(r => { Realm.enter(r); Realm.lock(false); }));
      Realm.lock(true);
      buttons([leaveBtn]);
      hide();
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
    say(idea.praise(n, p.least) + (clean ? "" : " That one took a second look, and that's how you learn it."), "good");
    record(realm, p, clean, helped && !misses);
    return { clean };
  }

  const attempt = (realm, p, still, opts) => (p.kind === "finish" ? battle : puzzle)(realm, p, still, opts);

  // ---------- stages ----------

  const progress = realm => save[realm.id];
  const goal = realm => ({ rounds: realm.rounds || TRIALS, pass: realm.pass || TRIALS_PASS });
  // every finishing screen offers both (the board is already back by then)
  const ways = [["All realms", openMap, true], ["Back to my game", () => {}, true]];

  const lesson = realm => stage(async still => {
    const L = realm.lesson, g = Realm.game, side = realm.teacher[1];
    current = realm;
    panel({ title: L.title, teacher: realm.teacher });
    ui.side.textContent = realm.who;
    hide();
    await still(Realm.load(L.fen, side));
    for (const s of L.steps) {
      hide();
      Realm.show({ hint: null });
      if (s.load) await still(Realm.load(s.load, side));
      if (s.play) buttons([leaveBtn]);
      for (const u of s.play ? s.play.split(" ") : []) await still(Realm.play(Tactics.findMove(g, u), !!s.fight && Realm.battles));
      if (s.hint) Realm.show({ hint: { from: Engine.sqIndex(s.hint.slice(0, 2)), to: Engine.sqIndex(s.hint.slice(2)) } });
      if (s.mark) show(Ideas.markFor(s.mark, g), !!s.splash);
      if (s.splash) splash(s.splash);
      if (s.crash) crash();
      say(s.say);
      await still(pressed(s.then));
    }
    progress(realm).story = true;
    store();
    guided(realm);
  });

  const guided = realm => stage(async still => {
    const coach = !!realm.guided.battles, set = coach ? realm.guided.battles.map(([men, lo, hi]) => deal(men, 0, "w", [lo, hi])) : realm.puzzles.guided;
    current = realm;
    panel({ title: realm.guided.title, teacher: realm.teacher, count: set.length });
    for (let i = 0; i < set.length; i++) {
      ui.pips[i].className = "now";
      const r = await attempt(realm, set[i], still, { intro: realm.guided.asks[i], coach });
      ui.pips[i].className = r.clean ? "star" : "done";
      await still(pressed(i + 1 < set.length ? "Next" : "Finish"));
    }
    progress(realm).guided = true;
    store();
    leave();
    sheet(`${realm.guided.title} complete!`, realm.guided.done, [["⚔ Begin the trials", () => trials(realm)], ...ways]);
  });

  const trials = realm => stage(async still => {
    const P = progress(realm), taken = new Set(), boss = realm.boss, { rounds, pass: need } = goal(realm);
    current = realm;
    settle(P);
    const due = Object.keys(P.review).filter(id => all[id] && P.review[id].due <= Date.now()).slice(0, 3);
    let firsts = 0;
    panel({ title: realm.trials, teacher: realm.teacher, count: rounds });
    for (let i = 0; i < rounds; i++) {
      const again = due[i];
      const p = again ? all[again] : realm.puzzles ? nearest(realm.puzzles.trials, P.rating, taken) : deal(["rr", "q", "r", "q", "r"][i], P.rating, Math.random() < 0.5 ? "w" : "b");
      taken.add(p.id);
      ui.pips[i].className = "now";
      const r = await attempt(realm, p, still, { intro: again ? "You've met this one before. Can you get it this time?" : "" });
      if (r.clean) firsts++;
      ui.pips[i].className = r.clean ? "star" : "done";
      await still(pressed(i + 1 < rounds ? "Next" : "Finish"));
    }
    const pass = firsts >= need;
    P.trials = P.trials || pass;
    P.bestTrial = Math.max(P.bestTrial, firsts);
    store();
    leave();
    Sound.fanfare();
    const score = `You ${realm.puzzles ? "solved" : "won"} <b>${firsts} of ${rounds}</b> on the first try.`;
    const fight = [`🛡 Face ${boss.name.replace(/^The /, "the ")}`, () => bossFight(realm)], again = ["Train again", () => trials(realm), true];
    if (pass) sheet("The trials are won!", `${score}${P.boss ? "" : ` You're ready for ${boss.full}.`}`, [fight, again, ...ways]);
    else sheet("Good training!", `${score} Get ${need} to earn the star. Take your time on each one: there is no clock.${realm.puzzles ? " The ones you missed will come back in a few days." : ""}`, [["Try again", () => trials(realm)], ...ways]);
  });

  const bossFight = realm => stage(async still => {
    const P = progress(realm), boss = realm.boss, taken = new Set(), kinds = [];
    current = realm;
    settle(P, 1000);                    // someone who walks straight up to the boss gets a real fight
    for (const [kind, n] of boss.mix) for (let i = 0; i < n; i++) kinds.push(kind);
    for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    let broken = 0;
    panel({ title: boss.name, teacher: boss.piece, count: BOSS, boss: true });
    ui.side.textContent = "";
    hide();
    say(`“${boss.taunt}”<br><br>Solve a puzzle first time to break a shield. Break <b>${BOSS_PASS}</b> to win.`);
    await still(pressed("Attack!"));
    for (let i = 0; i < BOSS; i++) {
      ui.pips[i].className = "now";
      const lone = kinds[i] === "finish" && ["q", "r", "qr", "rr"][Math.floor(Math.random() * 4)];
      const p = lone ? deal(lone, P.rating - 80, Math.random() < 0.5 ? "w" : "b") : nearest(byKind[kinds[i]], P.rating - 80, taken);
      taken.add(p.id);
      const r = await attempt(realm, p, still, { secret: true, hints: false });
      if (r.clean) { broken++; splash("Shield broken!"); Sound.clash(true); }
      ui.pips[i].className = r.clean ? "star" : "done";
      await still(pressed(i + 1 < BOSS ? "Next" : "Finish"));
    }
    const win = broken >= BOSS_PASS, firstWin = win && !P.boss;
    P.boss = P.boss || win;
    P.bestBoss = Math.max(P.bestBoss, broken);
    if (firstWin) save.prizes[realm.prize.key] = true;
    store();
    leave();
    if (firstWin) showPrizes();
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

  function openMap() {
    current = null;
    const status = P => (P.boss ? "★ Freed" : P.played || P.story ? "In progress" : "Ready to explore");
    const card = r => `
        <button class="q-realm" data-id="${r.id}">
          ${face(...r.teacher)}
          <strong>${r.name}</strong><em>${r.idea}</em><small>${status(progress(r))}</small>
        </button>`;
    const box = open("q-map", `<button class="q-close" aria-label="Close">✕</button><h2>The Realms</h2>
      <p>Each realm teaches one secret of chess. Start with any one you like.</p>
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
      [realm.guided.title, realm.guided.what, guided, P.guided, ""],
      [realm.trials, `${realm.trialsWhat || "Ten puzzles that adjust to you."} Get ${pass} first time for the star`, trials, P.trials, P.bestTrial ? `Best ${P.bestTrial}/${rounds}` : ""],
      [realm.boss.name, `Mixed puzzles, and no clues. Break ${BOSS_PASS} of ${BOSS} shields`, bossFight, P.boss, P.bestBoss ? `Best ${P.bestBoss}/${BOSS}` : ""],
    ];
    const next = P.boss ? -1 : steps.findIndex(s => !s[3]);
    const box = open("q-realm-sheet", `<button class="q-close" aria-label="Close">✕</button>
      <div class="q-title">${face(...realm.teacher)}<div><h2>${realm.name}</h2><p>${realm.story}</p></div></div>
      <ol class="q-steps">${steps.map(([name, what, , done, best], i) => `
        <li><button class="${i === next ? "next" : ""}" data-i="${i}">
          <span class="q-mark">${done ? "★" : i + 1}</span>
          <span><strong>${name}</strong><small>${what}</small></span><em>${best || (i === next ? (i ? "Up next" : "Start here") : "")}</em></button></li>`).join("")}</ol>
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

  return { openMap, openRealm, leave, all, get save() { return save; } };
})();
