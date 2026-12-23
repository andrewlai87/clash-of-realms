"use strict";

/*
 * quests.js — the campaign: realms that each teach one chess idea.
 *
 * A realm runs story → guided puzzles → trials → boss. Trials adapt to the
 * player and bring missed puzzles back days later. The boss mixes ideas without
 * naming them, because real games never announce "there's a fork here".
 * Stars are for getting it right first time. Nothing is ever timed.
 *
 * The board itself belongs to app3d.js; this drives it through window.Realm.
 * Progress is kept on this device only.
 */
const Quests = (() => {

  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const DAY = 86400000;

  const TRIALS = 10, TRIALS_PASS = 6, BOSS = 8, BOSS_PASS = 6;

  const REALMS = [
    { id: "forks", name: "The Twin Flames", idea: "Forks", teacher: ["n", "w"], who: "Sun Phoenix (Knight)", open: true,
      story: "The Vampire Lord (King) has seized the Twin Flames, home of the Sun Phoenix (Knight). She can win it back, with your help. First, she'll teach you her secret: <b>never strike one enemy when you can strike two.</b>" },
    { name: "The Frozen Pass", idea: "Pins", teacher: ["b", "w"] },
    { name: "The Void Rift", idea: "Skewers", teacher: ["q", "b"] },
    { name: "The Hidden Blade", idea: "Discovered attacks", teacher: ["q", "w"] },
    { name: "The Fallen Keep", idea: "Back-rank mates", teacher: ["r", "w"] },
    { name: "The King's Gambit", idea: "Sacrifices", teacher: ["k", "w"] },
  ];

  // creature first, then the real chess name, so both get learned
  const NAMES = {
    wp: "Halberdier (Pawn)", wn: "Phoenix (Knight)", wb: "Archmage (Bishop)", wr: "Treant (Rook)", wq: "Seraph (Queen)", wk: "High King",
    bp: "Legionnaire (Pawn)", bn: "Wyvern (Knight)", bb: "Pyromancer (Bishop)", br: "Golem (Rook)", bq: "Nyx (Queen)", bk: "Vampire Lord (King)",
  };

  // ---------- saved progress ----------

  const KEY = "cor-quests-v1";
  const fresh = () => ({ story: false, guided: false, trials: false, boss: false, rating: 800, played: 0, first: 0, bestTrial: 0, bestBoss: 0, seen: {}, review: {} });
  let save = { forks: fresh(), embers: false };
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.forks) save = { ...save, ...s, forks: { ...fresh(), ...s.forks } };
  } catch (e) {}
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

  // ---------- puzzles ----------

  const all = {};
  for (const set of ["guided", "trials", "mixed"]) {
    PUZZLES_FORKS[set] = PUZZLES_FORKS[set].map(([id, fen, moves, rating, kind, fork]) => {
      let p = { id, fen, moves, rating, kind, fork: fork == null ? -1 : fork };
      if (set === "guided" && fen.split(" ")[1] === "w") p = { ...p, ...Tactics.mirror(fen, moves) };   // led by the Phoenix herself
      p.moves = p.moves.split(" ");
      p.color = p.fen.split(" ")[1] === "w" ? "b" : "w";       // the enemy moves first
      return (all[id] = p);
    });
  }

  // the unseen puzzle nearest the player's level (or the one seen longest ago)
  function nearest(list, rating, taken) {
    const P = save.forks, free = list.filter(p => !taken.has(p.id));
    const unseen = free.filter(p => !P.seen[p.id]);
    const from = unseen.length ? unseen : free.slice().sort((a, b) => P.seen[a.id] - P.seen[b.id]).slice(0, 25);
    const near = from.slice().sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, 4);
    return near[Math.floor(Math.random() * near.length)];
  }

  function record(p, clean, helped) {
    const P = save.forks, now = Date.now();
    P.seen[p.id] = now;
    P.played++;
    if (clean) P.first++;
    const step = P.played < 25 ? 70 : 35;                     // settle in quickly, then move gently
    P.rating += clean ? step : helped ? 0 : -step * 0.7;
    P.rating = Math.max(550, Math.min(1850, P.rating));
    // spaced review: a miss returns after 1, 3, then 7 days until each is solved cleanly
    const r = P.review[p.id];
    if (!clean) P.review[p.id] = { stage: 0, due: now + DAY };
    else if (r) {
      if (r.stage >= 2) delete P.review[p.id];
      else P.review[p.id] = { stage: r.stage + 1, due: now + [3, 7][r.stage] * DAY };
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
    QuestFX.clearFork();
    $("quest-panel").hidden = true;
    splash(null);
    await Realm.exit();
  }

  // ---------- the panel beside the board ----------

  const faces = {};
  function face(type, color) {
    const k = type + color;
    if (!faces[k]) {
      try { faces[k] = Board3D.portrait(type, color); } catch (e) { console.warn("portrait:", e); return ""; }
    }
    return `<img class="q-face" src="${faces[k]}" alt="">`;
  }

  let ui = null;
  function panel({ title, teacher, count, boss }) {
    const el = $("quest-panel");
    el.hidden = false;
    el.innerHTML = `
      <div class="q-head">${face(...teacher)}<div><h3>${title}</h3><div class="q-side"></div></div></div>
      <div class="q-pips ${boss ? "q-shields" : ""}">${"<i></i>".repeat(count || 0)}</div>
      <p class="q-say" aria-live="polite"></p>
      <div class="btn-row"></div>`;
    ui = { say: el.querySelector(".q-say"), row: el.querySelector(".btn-row"), pips: [...el.querySelectorAll(".q-pips i")], side: el.querySelector(".q-side") };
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
  const leaveBtn = ["Leave", () => leave().then(openRealm), true];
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

  const nameAt = sq => NAMES[Realm.game.board[sq]];
  const the = name => (name.startsWith("Nyx") ? name : "the " + name);       // Nyx is a name, not a kind of creature
  const list = names => names.map(the).join(" and ");

  function showFork(sq) {
    const targets = Tactics.forkTargets(Realm.game.board, sq);
    Realm.show({ fork: { from: sq, to: targets } });
    QuestFX.fork(sq, targets);
    Sound.whoomp();
    return targets;
  }
  function hideFork() { QuestFX.clearFork(); Realm.show({ fork: null }); }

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
    if (p.kind === "fork" && ply === p.fork && Tactics.forkTargets(g.board, move.to).length > 1)
      return { text: "That does attack two things, but the enemy has a way out. There's a stronger one.", back: 1 };
    if (p.kind === "fork" && ply > p.fork) return { text: "Your fork is still working! Which target can you take now?", back: 1 };
    if (took) return { text: "You won something, but there's an even better move.", back: 1 };
    return { text: p.kind === "fork" ? "That lets the chance slip away. Look for one move that hits two targets." : "That lets the chance slip away. Check every capture and every check.", back: 1 };
  }

  function hintText(p, ply, secret) {
    if (secret) return "Try them in this order: <b>checks, captures, threats</b>. What does each one do?";
    if (ply < p.fork) return "The fork isn't there yet. Look for a check or a capture that pulls an enemy onto a worse square.";
    if (ply > p.fork) return "Your fork worked. Which target is still there to take?";
    return "Which of your pieces could attack <b>two targets at once</b>? Try the checks first.";
  }

  function praise(p, forkInfo, last) {
    if (p.kind === "fork" && forkInfo) return `<b>A fork!</b> Your ${forkInfo.by} attacked ${list(forkInfo.on)} at the same time. They couldn't save both.`;
    if (p.kind === "hang") return `<b>Free piece!</b> Nothing was protecting ${last.victim ? the(NAMES[last.victim]) : "that piece"}. Always look for undefended pieces.`;
    return "<b>Checkmate!</b> The king had nowhere left to go.";
  }

  // Resolves { clean, helped }. `secret`: don't say what kind of puzzle it is.
  async function puzzle(p, still, { secret = false, hints = true, intro = "" } = {}) {
    const g = Realm.game;
    let misses = 0, helped = 0, forkInfo = null, last = {};
    hideFork();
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
      if (ply === 1) say(intro || (secret ? "Your move. What do you see?" : "Your move. Find the fork."));
      else if (p.kind === "fork" && ply > p.fork) say("They could only save one. <b>Take your prize!</b>");
      else say("Good! Keep going.", "good");

      for (;;) {
        const showHints = hints || misses > 0;
        const hint = () => {
          helped++;
          level = Math.min(3, level + 1);
          if (level === 1) say(hintText(p, ply, secret));
          if (level === 2) { say(`Look at your <b>${nameAt(want.from)}</b>.`); Realm.show({ hint: { from: want.from, to: null } }); }
          if (level === 3) { say(`Move the <b>${nameAt(want.from)}</b> to <b>${Engine.sqName(want.to)}</b>. Can you see why?`); Realm.show({ hint: want }); }
        };
        buttons(showHints ? [["💡 Hint", hint], leaveBtn] : [leaveBtn]);
        const move = await still(new Promise(r => { Realm.enter(r); Realm.lock(false); }));
        Realm.lock(true);
        buttons([leaveBtn]);

        const victim = g.board[move.to];
        let right = move.from === want.from && move.to === want.to && (move.promo || null) === (want.promo || null);
        if (!right) { g.make(move); right = g.status().reason === "checkmate"; g.undo(); }     // any checkmate is a right answer
        const lastPly = ply + 2 >= p.moves.length;

        if (right) {
          hideFork();
          if (victim) last = { victim };
          await still(Realm.play(move, Realm.battles && lastPly));       // save the full battle for the winning blow
          break;
        }
        misses++;
        hideFork();
        await still(Realm.play(move, false));
        Sound.creak();
        const why = await still(explainMiss(p, ply, move, victim ? Tactics.VALUE[victim[1]] : 0, still));
        say(why.text, "bad");
        await still(pressed("Try again"));
        Realm.rewind(why.back);
        if (p.kind === "fork" && ply === p.fork + 2) showFork(want.from);
      }

      if (ply === p.fork) {
        const sq = g.history[g.history.length - 1].move.to;
        const targets = showFork(sq);
        forkInfo = { by: nameAt(sq), on: targets.map(nameAt) };
        splash("Fork!");
        say(`Your <b>${forkInfo.by}</b> attacks <b>${list(forkInfo.on)}</b>, both at once!`, "good");
        await still(sleep(2300));
      }
      if (g.status().reason === "checkmate") break;
      if (ply + 1 < p.moves.length) {
        const keep = ply >= p.fork && p.fork > 0;
        const reply = Tactics.findMove(g, p.moves[ply + 1]);
        hideFork();
        await still(Realm.play(reply, false));
        if (keep) {
          const from = g.history[p.fork].move.to;              // the forking piece, still burning toward what's left
          const t = Tactics.forkTargets(g.board, from);
          if (g.board[from] && g.board[from][0] === p.color && t.length) { Realm.show({ fork: { from, to: t } }); QuestFX.fork(from, t); }
        }
      }
    }
    hideFork();
    const clean = !misses && !helped;
    Sound.magic();
    say(praise(p, forkInfo, last) + (clean ? "" : " That one took a second look, and that's how you learn it."), "good");
    record(p, clean, helped && !misses);
    return { clean };
  }

  // ---------- stages ----------

  const realm = REALMS[0];

  const story = () => stage(async still => {
    const g = Realm.game, at = E => Engine.sqIndex(E), mv = u => Tactics.findMove(g, u);
    panel({ title: "The Phoenix's Secret", teacher: realm.teacher });
    ui.side.textContent = realm.who;
    hideFork();
    await still(Realm.load("4k3/p4ppp/q7/3N4/8/8/PPP2PPP/4K3 w - - 0 1", "w"));
    say("My secret is called a <b>fork</b>: one piece attacks <b>two targets at the same time</b>.");
    await still(pressed("Show me"));
    Realm.show({ hint: { from: at("d5"), to: at("c7") } });
    say("I'm on d5, and I can jump to c7. Before I go, look: what could I attack from there?");
    await still(pressed("Jump!"));
    await still(Realm.play(mv("d5c7"), false));
    showFork(at("c7"));
    splash("Fork!");
    say("<b>Check!</b> And I'm attacking Nyx (Queen) too. Two targets, one Phoenix (Knight).");
    await still(pressed("What happens next?"));
    hideFork();
    await still(Realm.play(mv("e8f8"), false));
    showFork(at("c7"));
    say("A king in check must get safe first, so the Vampire Lord (King) ran. And Nyx (Queen) is still standing there…");
    await still(pressed("Take Nyx (Queen)"));
    hideFork();
    await still(Realm.play(mv("c7a6"), Realm.battles));
    say("Remember this: <b>forks with check are the strongest</b>, because the enemy must deal with the check first. And I'm not the only one who can do it. Any piece can fork, even a pawn!");
    await still(pressed("My turn!"));
    save.forks.story = true;
    store();
    guided();
  });

  const guided = () => stage(async still => {
    const set = PUZZLES_FORKS.guided;
    panel({ title: "First Flight", teacher: realm.teacher, count: set.length });
    for (let i = 0; i < set.length; i++) {
      ui.pips[i].className = "now";
      const r = await puzzle(set[i], still, { intro: i ? "Your move. Where can the Phoenix (Knight) strike twice?" : "Your move. The Phoenix (Knight) has one jump that attacks two targets. Find it!" });
      ui.pips[i].className = r.clean ? "star" : "done";
      await still(pressed(i + 1 < set.length ? "Next" : "Finish"));
    }
    save.forks.guided = true;
    store();
    leave();
    sheet("First flight complete!", "The Phoenix (Knight) is impressed. Now try her trials: ten puzzles that adjust to you. Other pieces can fork too!", [["⚔ Begin the trials", trials], ["Back to the map", openRealm, true]]);
  });

  const trials = () => stage(async still => {
    const P = save.forks, taken = new Set();
    const due = Object.keys(P.review).filter(id => all[id] && all[id].kind === "fork" && P.review[id].due <= Date.now()).slice(0, 3);
    let firsts = 0;
    panel({ title: "Trials of Fire", teacher: realm.teacher, count: TRIALS });
    for (let i = 0; i < TRIALS; i++) {
      const again = due[i];
      const p = again ? all[again] : nearest(PUZZLES_FORKS.trials, P.rating, taken);
      taken.add(p.id);
      ui.pips[i].className = "now";
      const r = await puzzle(p, still, { intro: again ? "You've met this one before. Can you get it this time?" : "" });
      if (r.clean) firsts++;
      ui.pips[i].className = r.clean ? "star" : "done";
      await still(pressed(i + 1 < TRIALS ? "Next" : "Finish"));
    }
    const pass = firsts >= TRIALS_PASS, had = P.trials;
    P.trials = P.trials || pass;
    P.bestTrial = Math.max(P.bestTrial, firsts);
    store();
    leave();
    Sound.fanfare();
    const score = `You solved <b>${firsts} of ${TRIALS}</b> on the first try.`;
    if (pass && !had) sheet("The trials are won!", `${score} The way to the Vampire Lord (King) is open.`, [["🛡 Face the Vampire Lord", boss], ["Back to the map", openRealm, true]]);
    else if (P.trials) sheet("Trials complete!", score, [["Train again", trials], ["Back to the map", openRealm, true]]);
    else sheet("Good training!", `${score} Get ${TRIALS_PASS} to reach the Vampire Lord (King). Take your time on each one: there is no clock. The ones you missed will come back in a few days.`, [["Try again", trials], ["Back to the map", openRealm, true]]);
  });

  const boss = () => stage(async still => {
    const P = save.forks, taken = new Set(), set = [];
    const level = P.rating - 80;
    const mixed = k => PUZZLES_FORKS.mixed.filter(p => p.kind === k);
    for (const [pool, n] of [[PUZZLES_FORKS.trials, 4], [mixed("hang"), 2], [mixed("mate1"), 2]])
      for (let i = 0; i < n; i++) { const p = nearest(pool, level, taken); taken.add(p.id); set.push(p); }
    for (let i = set.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [set[i], set[j]] = [set[j], set[i]]; }
    let broken = 0;
    panel({ title: "The Vampire Lord", teacher: ["k", "b"], count: BOSS, boss: true });
    ui.side.textContent = "";
    say(`“You learned one trick, little general? I have eight shields, and I won't tell you <i>which</i> trick breaks each one.”<br><br>Solve a puzzle first time to break a shield. Break <b>${BOSS_PASS}</b> to win.`);
    await still(pressed("Attack!"));
    for (let i = 0; i < BOSS; i++) {
      ui.pips[i].className = "now";
      const r = await puzzle(set[i], still, { secret: true, hints: false });
      if (r.clean) { broken++; splash("Shield broken!"); Sound.clash(true); }
      ui.pips[i].className = r.clean ? "star" : "done";
      await still(pressed(i + 1 < BOSS ? "Next" : "Finish"));
    }
    const win = broken >= BOSS_PASS, firstWin = win && !P.boss;
    P.boss = P.boss || win;
    P.bestBoss = Math.max(P.bestBoss, broken);
    if (firstWin) save.embers = true;
    store();
    leave();
    if (firstWin) showEmbers();
    if (win) {
      Sound.fanfare();
      sheet("The Twin Flames are free!", `You broke <b>${broken} of ${BOSS}</b> shields, and nobody told you what to look for. That's real chess.${firstWin ? "<br><br>Your prize: <b>Phoenix embers</b> now drift around your battlefield." : ""}`, [["Back to the map", openMap], ["Fight again", boss, true]]);
    } else {
      sheet("He's still standing… for now", `You broke <b>${broken} of ${BOSS}</b> shields and need ${BOSS_PASS}. In every position, look at checks, captures and threats before you choose.`, [["Rematch", boss], ["Train more", trials, true], ["Back to the map", openRealm, true]]);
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
    const box = open("q-map", `<button class="q-close" aria-label="Close">✕</button><h2>The Realms</h2>
      <p>Each realm teaches one secret of chess.</p>
      <div class="q-realms">${REALMS.map((r, i) => `
        <button class="q-realm" ${r.open ? "" : "disabled"} data-i="${i}">
          ${face(...r.teacher)}
          <span class="q-num">${i + 1}</span>
          <strong>${r.name}</strong><em>${r.idea}</em>
          <small>${r.open ? (save.forks.boss ? "★ Freed" : save.forks.story ? "In progress" : "Begin here") : "Not yet discovered"}</small>
        </button>`).join("")}</div>`);
    box.querySelector(".q-close").addEventListener("click", closeSheet);
    box.querySelector('[data-i="0"]').addEventListener("click", openRealm);
  }

  function openRealm() {
    const P = save.forks;
    const steps = [
      ["The Phoenix's Secret", "See how a fork works", story, true, P.story, ""],
      ["First Flight", "Three puzzles with the Phoenix (Knight)", guided, P.story, P.guided, ""],
      ["Trials of Fire", `Ten puzzles that adjust to you. Get ${TRIALS_PASS} first time`, trials, P.guided, P.trials, P.bestTrial ? `Best ${P.bestTrial}/${TRIALS}` : ""],
      ["The Vampire Lord", "Mixed puzzles, and no clues", boss, P.trials, P.boss, P.bestBoss ? `Best ${P.bestBoss}/${BOSS}` : ""],
    ];
    const next = steps.findIndex(s => s[3] && !s[4]);
    const box = open("q-realm-sheet", `<button class="q-close" aria-label="Close">✕</button>
      <div class="q-title">${face(...realm.teacher)}<div><h2>${realm.name}</h2><p>${realm.story}</p></div></div>
      <ol class="q-steps">${steps.map(([name, what, , ok, done, best], i) => `
        <li><button ${ok ? "" : "disabled"} class="${i === next ? "next" : ""}" data-i="${i}">
          <span class="q-mark">${done ? "★" : ok ? i + 1 : "🔒"}</span>
          <span><strong>${name}</strong><small>${what}</small></span><em>${best}</em></button></li>`).join("")}</ol>
      <div class="go-btns"><button class="btn btn-ghost" data-map>All realms</button></div>`);
    box.querySelector(".q-close").addEventListener("click", closeSheet);
    box.querySelector("[data-map]").addEventListener("click", openMap);
    for (const b of box.querySelectorAll(".q-steps button")) b.addEventListener("click", () => steps[+b.dataset.i][2]());
  }

  function showEmbers() {
    $("embers-row").hidden = !save.forks.boss;
    $("toggle-embers").checked = save.embers;
    QuestFX.setEmbers(save.forks.boss && save.embers);
  }
  $("toggle-embers").addEventListener("change", e => { save.embers = e.target.checked; store(); showEmbers(); });

  const btn = $("btn-quests");
  btn.disabled = true;                 // the armies have to arrive first
  window.addEventListener("armies-ready", () => { btn.disabled = false; showEmbers(); });
  btn.addEventListener("click", openMap);

  return { openMap, openRealm, leave, all, get save() { return save; } };
})();
