"use strict";

/*
 * progress.js — My Progress: battles won, lost and drawn, and how each chess
 * idea is coming along in the quests. Battles are counted when they finish.
 * Everything stays on this device. No streaks, rankings or reminders: it is
 * here to show him how far he has come, and what to try next.
 */
const Progress = (() => {

  // the computer's strengths, weakest first: [id, face, name, how hard]
  const LEVELS = [
    ["squire", "wp", "Squire", "Beginner"], ["manatarms", "bp", "Man-at-Arms", "Easy"], ["knight", "wk", "Knight", "Medium"],
    ["champion", "br", "Champion", "Hard"], ["warlord", "bk", "Warlord", "Expert"], ["archmage", "wb", "Archmage", "Master"],
  ];
  const nameOf = id => LEVELS.find(l => l[0] === id)[2];
  const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

  const KEY = "cor-record-v1", KEPT = 40, SHOWN = 10;
  const W = 0, L = 1, D = 2, OWN = 3;                 // OWN: wins without a hint or an undo
  const save = { ai: {}, friend: [0, 0, 0], last: [] };
  try { Object.assign(save, JSON.parse(localStorage.getItem(KEY))); } catch (e) {}
  for (const [id] of LEVELS) save.ai[id] = save.ai[id] || [0, 0, 0, 0];
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

  // ---------- counting ----------

  function tally(b, by) {
    if (b.mode === "2p") save.friend[b.end] += by;
    else {
      save.ai[b.level][b.end] += by;
      if (b.end === W && b.own) save.ai[b.level][OWN] += by;
    }
  }

  // A finished battle. `end` is 0, 1 or 2: won, lost or drawn (between friends: Ivory won, Legion won, drawn).
  function add(b) {
    b.at = Date.now();
    tally(b, 1);
    save.last.push(b);
    if (save.last.length > KEPT) save.last.shift();
    for (const old of save.last.slice(0, -SHOWN)) delete old.line;          // the moves, for looking back at it
    store();
    if (navigator.storage && navigator.storage.persist && !/Firefox/.test(navigator.userAgent)) navigator.storage.persist().catch(() => {});
    if (b.mode === "2p") return "";
    const [w, , , own] = save.ai[b.level], who = nameOf(b.level);
    if (b.end === L) return "Every general loses battles. A quest or a hint can help you win the next one.";
    if (b.end === D) return "";
    return (w === 1 ? `Your first win against the ${who}!` : `That's ${w} wins against the ${who}.`) + (b.own ? (own === 1 ? " And you did it with no hints!" : " No hints needed!") : "");
  }

  // the last move was taken back, so the battle isn't over after all
  function takeBack() {
    const b = save.last.pop();
    if (b) tally(b, -1);
    store();
  }

  // ---------- what to try next ----------

  function advice() {
    const ai = save.last.filter(b => b.mode !== "2p");
    if (!ai.length) return "Win, lose or draw, every battle you finish is counted here.";
    const level = ai[ai.length - 1].level, i = LEVELS.findIndex(l => l[0] === level);
    const run = ai.filter(b => b.level === level).slice(-4), won = run.filter(b => b.end === W).length, lost = run.filter(b => b.end === L).length;
    if (won >= 3 && LEVELS[i + 1]) return `You've won ${won} of your last ${run.length} against the ${nameOf(level)}. <b>Ready to face the ${LEVELS[i + 1][2]}?</b>`;
    if (lost >= 3 && i) return `The ${nameOf(level)} is tough! <b>Try the ${LEVELS[i - 1][2]} for a while</b>, or learn a new trick in the quests.`;
    return `Keep going! Win 3 out of 4 against the ${nameOf(level)}${LEVELS[i + 1] ? `, and you're ready for the ${LEVELS[i + 1][2]}` : " and you're a true master"}.`;
  }

  // ---------- the screen ----------

  const face = (piece, cls = "q-face") => `<img class="${cls}" src="${Pieces.portrait(piece[1], piece[0])}" alt="">`;

  function battles() {
    const rows = LEVELS.map(([id, piece, name, hard]) => {
      const [w, l, d, own] = save.ai[id], any = w + l + d;
      return `<li class="${w ? "beaten" : ""}">${face(piece)}<strong>${name}</strong><small>${hard}</small>
        <span>${any ? `<b>${plural(w, "win")}</b>${plural(l, "loss", "losses")}${d ? `, ${plural(d, "draw")}` : ""}` : "Not yet"}</span>
        <em>${own ? `${own} with no hints` : ""}</em></li>`;
    }).join("");
    const last = save.last.filter(b => b.mode !== "2p").slice(-SHOWN);
    const word = ["Won", "Lost", "Drew"], [iv, ob, dr] = save.friend;
    return `<p class="pg-say">${advice()}</p>
      <ul class="pg-levels">${rows}</ul>
      ${last.length ? `<div class="pg-line"><span>Your last ${last.length === 1 ? "battle" : `${last.length} battles`}</span><span class="pg-last">${last.map(b => {
        const about = `${word[b.end]} against the ${nameOf(b.level)}`;
        return b.line ? `<button class="e${b.end}" data-review="${save.last.indexOf(b)}" aria-label="${about}. Review it.">${word[b.end][0]}</button>` : `<i class="e${b.end}" title="${about}">${word[b.end][0]}</i>`;
      }).join("")}</span></div>${last.some(b => b.line) ? `<p class="pg-tip">Tap a battle with a gold ring to review it.</p>` : ""}` : ""}
      ${iv + ob + dr ? `<div class="pg-line"><span>Battles with a friend</span><span>Ivory Order won ${iv}, Obsidian Legion won ${ob}${dr ? `, ${plural(dr, "draw")}` : ""}</span></div>` : ""}`;
  }

  // The puzzles get harder as he improves, so the level says more than the score does.
  const levelOf = P => Math.min(10, 1 + Math.floor((P.rating - 550) / 130));

  function ideas() {
    const S = Quests.save, tried = REALMS.filter(r => S[r.id].played >= 5).sort((a, b) => S[b.id].rating - S[a.id].rating);
    const [best, worst] = [tried[0], tried[tried.length - 1]];
    const say = tried.length < 2 ? "Tap an idea to practice it. Puzzles get harder as you improve, and your level goes up."
      : levelOf(S[best.id]) === levelOf(S[worst.id]) ? "You're good at all of these. <b>Try an idea you haven't met yet!</b>"
      : `You're strongest at <b>${best.idea}</b>. To grow, practice <b>${worst.idea}</b>.`;
    const rows = REALMS.map(r => {
      const P = S[r.id], n = Quests.starsOf(P), lv = levelOf(P);
      return `<li><button data-id="${r.id}">${face(r.teacher[1] + r.teacher[0])}
        <span class="pg-idea"><strong>${r.idea}</strong><span class="q-stars" role="img" aria-label="${n} of 4 stars">${"★".repeat(n)}<i>${"★".repeat(4 - n)}</i></span></span>
        ${P.played ? `<span class="pg-level"><small>Level ${lv}${lv === 10 ? " (top!)" : ""}</small><span class="pg-bar"><i style="width:${lv * 10}%"></i></span></span>
        <small class="pg-first">${P.first} of ${P.played} first try</small>` : `<span class="pg-level"><small>Not tried yet</small></span><small class="pg-first"></small>`}</button></li>`;
    }).join("");
    return `<p class="pg-say">${say}</p><ul class="pg-ideas">${rows}</ul>`;
  }

  let tab = "battles";
  function show(which = tab) {
    tab = which;
    const sum = i => LEVELS.reduce((n, [id]) => n + save.ai[id][i], 0);
    const stars = REALMS.reduce((n, r) => n + Quests.starsOf(Quests.save[r.id]), 0);
    const tile = (n, what) => `<div><b>${n}</b>${what}</div>`;
    const tabs = [["battles", "⚔ Battles"], ["ideas", "★ Chess ideas"]];
    const box = Quests.open("pg", `<button class="q-close" aria-label="Close">✕</button><h2>My Progress</h2>
      <div class="pg-tiles">${tile(sum(W), sum(W) === 1 ? "win" : "wins")}${tile(sum(L), sum(L) === 1 ? "loss" : "losses")}${tile(sum(D), sum(D) === 1 ? "draw" : "draws")}${tile(`${stars}<small>/${REALMS.length * 4}</small>`, "quest stars")}</div>
      <div class="pg-tabs" role="tablist">${tabs.map(([id, name]) => `<button role="tab" aria-selected="${id === tab}" data-tab="${id}">${name}</button>`).join("")}</div>
      <div class="pg-page" role="tabpanel">${tab === "battles" ? battles() : ideas()}</div>
      <p class="pg-note">Saved on this device only.</p>`);
    box.querySelector(".q-close").addEventListener("click", Quests.close);
    for (const b of box.querySelectorAll("[data-tab]")) b.addEventListener("click", () => show(b.dataset.tab));
    for (const b of box.querySelectorAll("[data-review]")) b.addEventListener("click", () => {
      const { line, mode, color } = save.last[+b.dataset.review];
      Quests.close();
      Review.open({ line, mode, color }, () => show("battles"));
    });
    for (const b of box.querySelectorAll("[data-id]")) b.addEventListener("click", () => Quests.openRealm(REALMS.find(r => r.id === b.dataset.id)));
  }
  document.getElementById("btn-progress").addEventListener("click", () => show());

  return { LEVELS, add, takeBack, show, winsAt: id => save.ai[id][W], get save() { return save; } };
})();
