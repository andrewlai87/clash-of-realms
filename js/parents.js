"use strict";

/*
 * parents.js — For Parents: a passcode opens the game for as long as a grown-up
 * chooses, and the game winds down kindly when that time is up.
 *
 *  - Off until a grown-up sets it up. A game opened from the home screen asks
 *    once; it is always there in the Menu.
 *  - Only time spent with the game on screen counts, and what is left waits for
 *    him until the end of the day. A clock is never shown running down: he is
 *    told once, five minutes before.
 *  - When time is up he finishes the puzzle or the move he is on. The board
 *    stays as it is behind the gate.
 *  - A forgotten passcode is replaced with the recovery code shown at setup.
 *
 * This is a promise between a child and a grown-up more than a lock: everything
 * is kept on this device, so removing the game from it removes the passcode too.
 */
const Parents = (() => {

  const MIN = 60000, SOON = 5 * MIN, GRACE = 5 * MIN;
  const TIMES = [15, 30, 45, 60], DIGITS = 4, SPARE = 8;
  const KEY = "cor-parents-v1", WEEKS = 8;

  // ---------- what is remembered ----------

  // left: ms of play still to come. free: minutes given each day without the passcode.
  // log: ms played each day, as { "2026-01-31": [quests, battles] }.
  let save = { asked: false, on: false, salt: "", pass: "", spare: "", free: 0, left: 0, day: "", wrong: 0, until: 0, log: {} };
  try { save = { ...save, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) {}
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

  const dayOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = () => dayOf(new Date());
  const daysAgo = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n); return d; };

  // A new day: what was left of yesterday is gone, and any free minutes arrive.
  // (Only ever forwards, so setting the clock back gives nothing.)
  function newDay() {
    const now = today();
    if (now <= save.day) return false;
    save.day = now;
    save.left = save.free * MIN;
    const old = dayOf(daysAgo(WEEKS * 7));
    for (const d in save.log) if (d < old) delete save.log[d];
    store();
    return true;
  }

  // Codes are kept scrambled, so that they can't simply be read off the device.
  function scramble(code) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    const s = save.salt + code;
    for (let round = 0; round < 500; round++) {
      for (let i = 0; i < s.length; i++) {
        a = Math.imul(a ^ s.charCodeAt(i), 2654435761);
        b = Math.imul(b ^ s.charCodeAt(i), 1597334677);
      }
      a ^= b >>> 13; b ^= a >>> 16;
    }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  const randomDigits = n => [...crypto.getRandomValues(new Uint32Array(n))].map(v => v % 10).join("");

  // Is this the code? Five wrong tries bring a wait, so it can't be found by trying them all.
  function matches(code, kept) {
    const ok = scramble(code) === kept;
    save.wrong = ok ? 0 : save.wrong + 1;
    if (save.wrong && save.wrong % 5 === 0) save.until = Date.now() + (save.wrong >= 10 ? 5 : 1) * MIN;
    store();
    return ok;
  }
  function waitLeft() {
    const ms = save.until - Date.now();
    return ms > 5 * MIN ? 0 : Math.max(0, ms);          // (further off than any wait: the clock was changed)
  }

  // ---------- the screen all of this happens on ----------

  // A <dialog> sits above everything else and keeps taps and keys away from it.
  const box = document.createElement("dialog");
  box.id = "gate";
  box.setAttribute("aria-labelledby", "gate-title");
  document.body.appendChild(box);
  let gated = false;                   // shut until a grown-up opens it (or a new day does)

  function openBox() {
    if (box.open) return;
    if (box.showModal) box.showModal(); else box.setAttribute("open", "");
  }
  function closeBox() {
    gated = false;
    onKey = null;
    if (box.open) { if (box.close) box.close(); else box.removeAttribute("open"); }
    box.innerHTML = "";
    last = performance.now();
  }
  box.addEventListener("close", () => { if (gated) openBox(); });        // some browsers let a second Escape through

  let onKey = null;
  window.addEventListener("keydown", e => {
    if (!box.open) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (!gated) closeBox(); return; }
    if (onKey && onKey(e.key)) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  function draw(cls, html) {
    openBox();
    onKey = null;
    box.innerHTML = `<div class="gate-card ${cls}">${html}</div>`;
    return box.firstChild;
  }
  const art = (piece = "wk") => `<img class="gate-face" src="${Pieces.portrait(piece[1], piece[0])}" alt="">`;

  // A page of choices. Resolves with the one that was tapped.
  function choose({ title, text, choices, piece, cls = "", extra = "" }) {
    return new Promise(done => {
      const card = draw(cls, `${art(piece)}<h2 id="gate-title">${title}</h2><p>${text}</p>${extra}<div class="gate-choices"></div>`);
      for (const [label, value, ghost] of choices) {
        const b = document.createElement("button");
        b.className = "btn" + (ghost ? " btn-ghost" : "");
        b.innerHTML = label;
        b.addEventListener("click", () => done(value));
        card.querySelector(".gate-choices").appendChild(b);
      }
    });
  }

  const BACK = {}, FORGOT = {};
  // A number pad. Resolves with the digits, or BACK, or FORGOT.
  function keypad({ title, text, size = DIGITS, note = "", back = "", forgot = false, piece, check = false }) {
    return new Promise(done => {
      let code = "", ended = false;
      const pad = [1, 2, 3, 4, 5, 6, 7, 8, 9, "", 0, "⌫"].map(k => (k === "" ? "<span></span>"
        : `<button data-k="${k}"${k === "⌫" ? ' aria-label="Delete"' : ""}>${k}</button>`)).join("");
      const card = draw("gate-pad", `
        <div class="gate-words">${art(piece)}<h2 id="gate-title">${title}</h2><p>${text}</p></div>
        <div class="gate-entry">
          <div class="gate-dots${size > 4 ? " long" : ""}" role="img">${"<i></i>".repeat(size)}</div>
          <p class="gate-note" role="alert">${note}</p>
          <div class="gate-keys">${pad}</div>
          <div class="gate-links">${back ? `<button data-back>${back}</button>` : ""}${forgot ? "<button data-forgot>Forgot passcode?</button>" : ""}</div>
        </div>`);
      const dots = card.querySelector(".gate-dots"), words = card.querySelector(".gate-note"), keys = card.querySelector(".gate-keys");
      const end = v => { if (!ended) { ended = true; clearInterval(timer); onKey = null; done(v); } };
      const paint = () => {
        [...dots.children].forEach((d, i) => { d.className = i < code.length ? "on" : ""; });
        dots.setAttribute("aria-label", `${code.length} of ${size} numbers entered`);
      };
      const press = k => {
        if (ended || (check && waitLeft())) return;
        if (k === "⌫") code = code.slice(0, -1);
        else if (code.length < size) { code += k; words.textContent = ""; }
        paint();
        if (code.length === size) setTimeout(() => end(code), 160);          // let him see the last dot fill
      };
      // too many wrong tries: the keys rest for a while
      const resting = () => {
        if (!card.isConnected) return clearInterval(timer);
        const ms = check ? waitLeft() : 0, was = keys.classList.contains("off");
        keys.classList.toggle("off", ms > 0);
        for (const b of keys.querySelectorAll("button")) b.disabled = ms > 0;
        if (ms) words.textContent = ms > MIN ? `Too many tries. Wait ${Math.ceil(ms / MIN)} minutes, then try again.` : "Too many tries. Wait a minute, then try again.";
        else if (was) words.textContent = "";
      };
      const timer = setInterval(resting, 500);
      card.addEventListener("click", e => {
        const b = e.target.closest("button");
        if (!b) return;
        if (!b.dataset.k) return end("back" in b.dataset ? BACK : FORGOT);
        if (b !== touched) press(b.dataset.k);              // (a click without a touch: a screen reader)
        touched = null;
      });
      // numbers count as the finger lands, so none is lost however quickly they're typed
      let touched = null;
      keys.addEventListener("pointerdown", e => {
        const b = e.target.closest("button");
        if (!b || b.disabled) return;
        touched = b;
        press(b.dataset.k);
      });
      onKey = key => {
        if (/^\d$/.test(key)) press(key);
        else if (key === "Backspace") press("⌫");
        else return false;
        return true;
      };
      paint();
      resting();
    });
  }

  // ---------- codes ----------

  // Resolves true once the passcode is right, or false if they went back.
  async function unlock({ title, text, back, piece }) {
    for (let note = ""; ;) {
      const code = await keypad({ title, text, piece, note, back, forgot: true, check: true });
      if (code === BACK) return false;
      if (code === FORGOT) { if (await recover()) return true; note = ""; }
      else if (matches(code, save.pass)) return true;
      else note = "That isn't it. Try again.";
    }
  }

  async function recover() {
    for (let note = ""; ;) {
      const code = await keypad({
        title: "Forgot your passcode?", text: "Enter the 8-number recovery code you saved when you set this up.",
        size: SPARE, note, back: "‹ Back", check: true,
      });
      if (code === BACK) return false;
      if (matches(code, save.spare)) break;
      note = "That isn't it. Try again.";
    }
    await newPasscode("Choose a new passcode", "Your recovery code stays the same.");
    return true;
  }

  // Resolves false if they went back.
  async function newPasscode(title, text, back) {
    for (let note = ""; ;) {
      const one = await keypad({ title, text, note, back });
      if (one === BACK) return false;
      const two = await keypad({ title: "Enter it once more", text: "Just to be sure.", back: "‹ Start again" });
      if (one === two) {
        if (!save.salt) save.salt = randomDigits(12);
        save.pass = scramble(one);
        save.wrong = save.until = 0;
        store();
        return true;
      }
      note = two === BACK ? "" : "Those two didn't match. Try again.";
    }
  }

  function newSpare() {
    const code = randomDigits(SPARE);
    save.spare = scramble(code);
    store();
    return choose({
      title: "Your recovery code", cls: "gate-spare",
      text: "If you forget the passcode, this gets you back in. <b>Take a photo of it with your own phone</b>, or write it down somewhere safe. It won't be shown again.",
      extra: `<div class="gate-code">${code.slice(0, 4)} ${code.slice(4)}</div>`,
      choices: [["I've saved it"]],
    });
  }

  // ---------- setting up ----------

  const onApple = /iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches || /[?&]homescreen\b/.test(location.search);       // (?homescreen: to try it on a computer)
  const ADD_FIRST = "Add the game to the Home Screen first (tap <b>Share</b>, then <b>Add to Home Screen</b>), and set this up after opening it from the new icon. The icon and this browser each keep their own passcode and progress.";

  async function setUp(asking) {
    const go = await choose({
      title: asking ? "Is this for a child?" : "For Parents", piece: asking ? "wq" : "wk",
      text: `A grown-up can choose how long they play. You set a passcode, and enter it to open the game.${onApple && !installed ? `<br><br>${ADD_FIRST}` : ""}`,
      choices: [["Set up play time", true], [asking ? "Skip, no limits" : "Not now", false, true]],
      extra: asking ? '<p class="gate-small">You can change this later in the Menu.</p>' : "",
    });
    if (!go) {
      save.asked = true;
      store();
      return closeBox();
    }
    if (!await newPasscode("Choose a passcode", "Four numbers that only grown-ups will know.", "‹ Back")) return setUp(asking);
    await newSpare();
    const free = await choose({
      title: "How should each day start?", cls: "gate-days",
      text: "Always ask for the passcode, or allow some time every day without it?",
      choices: [["Always ask a grown-up", 0], ...TIMES.map(m => [`${m} minutes a day without asking`, m, true])],
    });
    Object.assign(save, { asked: true, on: true, free, left: free * MIN, day: today() });        // (interrupted before this, it asks again next time)
    store();
    if (navigator.storage && navigator.storage.persist && !/Firefox/.test(navigator.userAgent)) navigator.storage.persist().catch(() => {});
    if (!free) { gated = true; await pickTime(); }
    begin();
  }

  // ---------- the gate ----------

  const playedToday = () => (save.log[today()] || [0, 0]).reduce((a, b) => a + b);

  async function pickTime() {
    const played = playedToday(), more = played >= MIN;
    const v = await choose({
      title: more ? "How much more time today?" : "How long can they play today?", cls: "gate-times",
      text: `${more ? `<b>Played today: ${words(played)}</b><br>` : ""}The clock stops when the game is closed. Unused minutes last until the end of the day.`,
      choices: [...TIMES.map(m => [`<b>${m}</b> minutes`, m]), ["Settings and play time", "page", true]],
    });
    if (v === "page") { await page(true); if (save.on && save.left <= 0) return pickTime(); }
    else give(v);
  }

  function give(minutes) {
    save.day = today();
    save.left = Math.max(0, save.left) + minutes * MIN;
    store();
  }

  let told = 0;                        // what he has been told: 1, that time is short; 2, that it's up
  let calm = 0;                        // seconds since he came to a good place to stop
  function begin() { told = calm = 0; closeBox(); }

  // `ended`: he was playing until a moment ago
  async function shut(ended) {
    if (gated || box.open) return;
    save.left = 0;
    store();
    gated = true;
    const kept = !ended ? "" : looking() ? "Well fought, general! " : questing() ? "Well fought, general! Your quest will be waiting. " : "Well fought, general! Your battle is saved. ";
    const more = save.free ? "Come back tomorrow, or ask a grown-up for more time." : ended ? "Ask a grown-up when you'd like to play again." : "They have the passcode.";
    await unlock({ title: ended || save.free ? "The armies are resting" : "Ask a grown-up to open the gates", text: kept + more, piece: ended || save.free ? "wr" : "wk" });
    await pickTime();
    begin();
  }

  // ---------- counting the time ----------

  const ready = () => document.body.classList.contains("ready");
  const questing = () => document.body.classList.contains("questing");
  const looking = () => Review.on || Analysis.on;          // nothing there that can't be left at any time
  const fighting = () => document.body.classList.contains("fighting");

  let last = performance.now(), ticks = 0;
  function tick() {
    const now = performance.now(), spent = Math.min(now - last, 2000);        // asleep in between: that wasn't playing
    last = now;
    if (!save.on) return;
    if (box.open) {
      if (gated && save.free && newDay()) begin();       // it's tomorrow
      return;
    }
    if (document.hidden || !ready()) return;
    const log = save.log[today()] = save.log[today()] || [0, 0];
    log[questing() ? 0 : 1] += spent;
    save.left -= spent;
    if (++ticks % 5 === 0) store();
    if (save.left <= 0) return windDown();
    if (save.left <= SOON && !told && !fighting()) {
      told = 1;
      const n = Math.ceil(save.left / MIN);
      note(`About ${n} ${n === 1 ? "minute" : "minutes"} left. Time to finish up soon.`);
    }
  }
  setInterval(tick, 1000);

  // Time is up, but never in the middle of something: wait for a good place to stop, within reason.
  function windDown() {
    const rest = questing() && !looking() ? Quests.resting : Realm.idle;
    if (told < 2) {
      told = 2;
      if (!rest) note(questing() && !looking() ? "Time's up! Finish this one, and then the armies will rest." : "Time's up! The armies will rest after this move.");
    }
    calm = rest ? calm + 1 : 0;
    const look = questing() || document.querySelector(".modal-overlay:not([hidden])") ? 4 : 1;         // there may be something to read
    if (calm > look || save.left < -GRACE && !fighting()) shut(true);
  }

  // Quests ask before they start something new. Resolves when he may.
  async function open() {
    if (save.on && save.left <= 0) shut(true);
    while (gated) await new Promise(r => setTimeout(r, 150));
  }

  // coming back to it later: the same day carries on, a new one starts afresh
  function returning() {
    last = performance.now();
    if (!save.on) return;
    if (newDay()) told = calm = 0;
    if (gated) { if (save.left > 0) begin(); }
    else if (save.left <= 0) shut(false);
  }
  document.addEventListener("visibilitychange", () => (document.hidden ? save.on && store() : returning()));
  window.addEventListener("pagehide", () => { if (save.on) store(); });

  function note(text) {
    let el = document.getElementById("time-note");
    if (el) el.remove();
    el = document.createElement("div");
    el.id = "time-note";
    el.setAttribute("role", "status");
    el.textContent = text;
    el.addEventListener("animationend", () => el.remove());
    document.body.appendChild(el);
    Sound.select();
  }

  // ---------- the grown-ups' page ----------

  const words = ms => { const m = Math.round(ms / MIN); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`; };

  function week() {
    const days = [6, 5, 4, 3, 2, 1, 0].map(n => { const d = daysAgo(n); return { d, n, t: save.log[dayOf(d)] || [0, 0] }; });
    const sum = (list, i) => list.reduce((a, x) => a + x.t[i], 0);
    const before = [7, 8, 9, 10, 11, 12, 13].reduce((a, n) => a + (save.log[dayOf(daysAgo(n))] || [0, 0]).reduce((x, y) => x + y), 0);
    const [q, b] = [sum(days, 0), sum(days, 1)], top = Math.max(30 * MIN, ...days.map(x => x.t[0] + x.t[1]));
    const name = x => (x.n ? x.d.toLocaleDateString(undefined, { weekday: "long" }) : "Today");
    return `<div class="gate-sum"><b>${words(q + b)}</b> in the last 7 days${before ? `<span>${words(before)} the week before</span>` : ""}</div>
      <div class="gate-week">${days.map(x => {
        const [quests, battles] = x.t, all = quests + battles, tall = v => `height:${v ? Math.max(2, v / top * 100) : 0}%`;
        return `<button data-day="${name(x)}: ${all ? `${words(all)} (quests ${words(quests)}, battles ${words(battles)})` : "no play"}" aria-label="${name(x)}: ${words(all)}, quests ${words(quests)}, battles ${words(battles)}">
          <span class="gate-bars"><em>${all >= MIN / 2 ? Math.round(all / MIN) : ""}</em>${battles ? `<i class="battles" style="${tall(battles)}"></i>` : ""}${quests ? `<i class="quests" style="${tall(quests)}"></i>` : ""}</span>
          <small>${x.n ? x.d.toLocaleDateString(undefined, { weekday: "short" }) : "Today"}</small></button>`;
      }).join("")}</div>
      <div class="gate-key"><span><i class="quests"></i>Quests ${words(q)}</span><span><i class="battles"></i>Battles ${words(b)}</span></div>
      <p class="gate-small gate-day" role="status">Minutes played each day. Tap a day to see more.</p>`;
  }

  // `gate`: reached from the gate, so leaving goes back to choosing a time.
  // Resolves when they are finished here.
  function page(gate) {
    return new Promise(done => {
      const show = () => {
        const card = draw("gate-page", `<h2 id="gate-title">For Parents</h2>
          ${week()}
          <h3>Right now</h3>
          <div class="gate-row"><span>${save.left > 0 ? `About ${words(Math.max(MIN, save.left))} left today` : "No time left"}</span>
            <button class="btn btn-ghost" data-add="15">+15 min</button><button class="btn btn-ghost" data-add="30">+30 min</button>${gate ? "" : '<button class="btn btn-ghost" data-stop>Stop now</button>'}</div>
          <h3>Minutes each day without asking</h3>
          <div class="gate-seg">${[0, ...TIMES].map(m => `<button data-free="${m}" aria-pressed="${m === save.free}">${m || "None"}</button>`).join("")}</div>
          <h3>Passcode</h3>
          <div class="gate-row"><button class="btn btn-ghost" data-pass>Change passcode</button><button class="btn btn-ghost" data-spare>New recovery code</button><button class="btn btn-ghost" data-off>Turn off limits</button></div>
          <p class="gate-small">Everything here stays on this device. Deleting the game's icon also deletes the passcode and all progress.</p>
          <button class="btn gate-done" data-done>Done</button>`);
        const on = (what, fn) => { for (const b of card.querySelectorAll(`[data-${what}]`)) b.addEventListener("click", () => fn(b)); };
        on("day", b => { card.querySelector(".gate-day").textContent = b.dataset.day; });
        on("add", b => { give(+b.dataset.add); told = calm = 0; show(); });
        on("stop", () => { save.left = 0; store(); closeBox(); shut(true); done(); });
        // a change to the daily minutes counts from today, less what has been played already
        on("free", b => {
          const free = +b.dataset.free, played = playedToday();
          if (free > save.free) save.left = Math.max(save.left, free * MIN - played);
          save.free = free;
          store();
          show();
        });
        on("pass", async () => { await newPasscode("Choose a new passcode", "Four numbers that only grown-ups will know.", "‹ Back"); show(); });
        on("spare", async () => { await newSpare(); show(); });
        on("off", async () => {
          const sure = await choose({ title: "Turn off limits?", text: "The game will open without a passcode, for as long as anyone likes.", choices: [["Keep limits", false], ["Turn them off", true, true]] });
          if (!sure) return show();
          Object.assign(save, { on: false, pass: "", spare: "", salt: "", left: 0 });
          store();
          done();
        });
        on("done", done);
      };
      show();
    });
  }

  // from the Menu
  async function visit() {
    document.getElementById("menu").hidden = true;
    if (!save.on) return setUp(false);
    if (!await unlock({ title: "For Parents", text: "Enter your passcode to see play time and settings.", back: "‹ Back to the game" })) return closeBox();
    await page(false);
    if (!gated) closeBox();
  }
  document.getElementById("btn-parents").addEventListener("click", visit);
  document.getElementById("btn-menu").addEventListener("click", () => {
    const n = Math.max(1, Math.round(save.left / MIN));
    document.getElementById("time-left").textContent = save.on && save.left > 0 ? `About ${n} ${n === 1 ? "minute" : "minutes"} left to play` : "";
  });

  // ---------- opening the game ----------

  if (save.on) returning();
  else if (installed && !save.asked) setUp(true);
  else if (onApple && !installed) {                      // in the browser, on the way to the home screen
    const words = document.querySelector("#welcome .welcome-how");
    if (words) words.insertAdjacentHTML("afterend", `<p class="welcome-child"><b>For a child?</b> Tap <b>Share</b>, then <b>Add to Home Screen</b>, and open the game from its new icon. There, a grown-up can set how long they play.</p>`);
  }

  return { open };
})();
