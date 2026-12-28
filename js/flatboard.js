"use strict";

/*
 * flatboard.js — the "flat view": a plain top-down board with ordinary chess
 * symbols, laid over the 3D scene. For thinking clearly, and for getting used
 * to the kind of set he'll meet in real games. Drawing only: app3d.js says what
 * to show.
 */
const FlatBoard = (() => {

  // Plain Staunton shapes on a 45×45 box.
  const BASE = `<path d="M11 39h23v-3.2c0-1.3-1.2-2-2.6-2H13.6c-1.4 0-2.6.7-2.6 2z"/>`;
  const SHAPES = {
    p: `<path d="M17.2 22.5h10.6c-.6 5 1.6 8 4.2 11.3H13c2.6-3.3 4.8-6.3 4.2-11.3z"/><path d="M16 20.4h13v2.6H16z"/><circle cx="22.5" cy="15.2" r="5.6"/>${BASE}`,
    r: `<path d="M16 18h13l1.6 15.8H14.4z"/><path d="M12.5 8.5h4.4v3.2h3.4V8.5h4.4v3.2h3.4V8.5h4.4v7.2L29.6 18H15.4l-2.9-2.3z"/>${BASE}`,
    n: `<path d="M13.5 33.8c-.4-6.6 5-9 6.3-13.6-2 .5-3.4 2-5 3.4-1.2 1.6-3.3 1.8-4.7.4-1.3-1.4-1-3 .1-4.7 1.7-2.6 2.6-5.6 4.8-8l-.4-4.6 4.6 3c8.6-.3 13.6 6 13.6 14.8 0 3.4-.7 6-.8 9.3z"/><circle class="ink" cx="17.6" cy="14.6" r="1.15"/>${BASE}`,
    b: `<path d="M17.6 27h9.8c.4 3 2 5 4 6.8H13.6c2-1.8 3.6-3.8 4-6.8z"/><path d="M22.5 9.4c-5.6 4.4-8.6 9.6-5.4 15.4h10.8c3.2-5.8.2-11-5.4-15.4z"/><path d="M15.6 24.6h13.8v2.6H15.6z"/><circle cx="22.5" cy="7.6" r="2.3"/><path class="line" d="M25.6 13.4l-4 5.4"/>${BASE}`,
    q: `<path d="M9.4 14.4l5.2 19.4h15.8l5.2-19.4-6.6 8.4-1.6-11.4-4.9 10.8-4.9-10.8L16 22.8z"/><circle cx="9" cy="13" r="2.2"/><circle cx="17.4" cy="9.8" r="2.2"/><circle cx="27.6" cy="9.8" r="2.2"/><circle cx="36" cy="13" r="2.2"/>${BASE}`,
    k: `<path d="M21.2 5h2.6v2.8h2.8v2.6h-2.8V15h-2.6v-4.6h-2.8V7.8h2.8z"/><path d="M22.5 14.6c-2.7 0-4.4 2.6-3.4 5.4-4.6-3.4-10.5-.9-9.7 4 .6 3.6 3.8 5.6 4.8 9.8h16.6c1-4.2 4.2-6.2 4.8-9.8.8-4.9-5.1-7.4-9.7-4 1-2.8-.7-5.4-3.4-5.4z"/><path class="line" d="M22.5 20v10"/>${BASE}`,
  };
  const glyph = (p, cls = "") => `<svg class="fp fp-${p[0]} ${cls}" viewBox="0 0 45 45">${SHAPES[p[1]]}</svg>`;

  const KEY = "cor-flat-view";
  let host, grid, art, button, onClick;
  let on = false, side = "w", last = null;
  let held = null;               // the piece in his hand: { from, targets, to, ghost, aim }
  let placed = null;             // the move he has just made by hand, which needn't slide as well
  const cells = [];

  function init(wrap, click, orders, onToggle) {
    onClick = click;
    host = document.createElement("div");
    host.id = "flatboard";
    host.hidden = true;
    grid = document.createElement("div");
    grid.className = "fb-grid";
    for (let i = 0; i < 64; i++) {
      const d = document.createElement("div");
      d.addEventListener("click", () => onClick(squareAt(i)));
      cells.push(d);
      grid.appendChild(d);
    }
    bindDrag(orders);
    art = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    art.setAttribute("viewBox", "0 0 8 8");
    art.setAttribute("class", "fb-art");
    grid.appendChild(art);
    host.appendChild(grid);
    button = document.getElementById("btn-flat");
    button.addEventListener("click", () => { setOn(!on); onToggle(); });
    wrap.appendChild(host);
    let stored = false;
    try { stored = localStorage.getItem(KEY) === "1"; } catch (e) {}
    setOn(stored);
  }

  // ---------- dragging a piece ----------

  function bindDrag(orders) {
    let start = null, dragged = false;       // where the finger went down; and whether it then dragged

    const put = e => {
      const box = grid.getBoundingClientRect(), one = box.width / 8;
      const x = (e.clientX - box.left) / one, y = (e.clientY - box.top) / one;        // in squares
      const away = sq => { const c = cellOf(sq); return Math.hypot(x - (c & 7) - 0.5, y - (c >> 3) - 0.5); };
      let hit = null, least = 0.75;
      for (const t of held.targets) if (away(t.to) < least) { least = away(t.to); hit = t; }
      if (away(held.from) < Math.max(0.5, least)) hit = null, held.to = held.from;
      else held.to = hit && hit.to;
      const lift = e.pointerType === "mouse" ? 0 : 0.55;         // so a finger doesn't hide it
      held.ghost.style.transform = `translate(${(x - 0.5) * one}px, ${(y - 0.5 - lift) * one}px) scale(${lift ? 1.45 : 1.15})`;
      held.aim.hidden = !hit;
      if (hit) {
        const c = cellOf(hit.to);
        held.aim.className = "fb-aim" + (hit.take ? " fb-take" : "");
        held.aim.style.transform = `translate(${(c & 7) * 100}%, ${(c >> 3) * 100}%)`;
      }
    };

    const finish = given => {
      if (!held) return;
      const { from, to, ghost, aim } = held;
      held = null;
      ghost.remove(); aim.remove();
      cells[cellOf(from)].classList.remove("held");
      placed = given && to != null && to !== from ? { from, to } : null;
      orders.drop(from, given ? to : undefined);
    };

    grid.addEventListener("pointerdown", e => {
      if (start) { finish(false); start = null; return; }       // a second finger: never mind
      dragged = false;
      placed = null;
      if (e.button === 0) start = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    grid.addEventListener("pointermove", e => {
      if (!start || e.pointerId !== start.id) return;
      if (!dragged && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 7) {
        dragged = true;
        const box = grid.getBoundingClientRect(), at = v => Math.max(0, Math.min(7, Math.floor(v / box.width * 8)));
        const from = squareAt(at(start.y - box.top) * 8 + at(start.x - box.left)), targets = orders.lift(from);
        if (targets && targets.length) {
          const el = cls => { const d = document.createElement("div"); d.className = cls; grid.appendChild(d); return d; };
          held = { from, targets, to: from, aim: el("fb-aim"), ghost: el("fb-ghost") };
          held.ghost.innerHTML = glyph(last.board[from]);
          cells[cellOf(from)].classList.add("held");
          try { grid.setPointerCapture(e.pointerId); } catch (err) {}
        }
      }
      if (held) put(e);
    });
    const release = e => {
      if (!start || e.pointerId !== start.id) return;
      start = null;
      if (held && e.type === "pointerup") put(e);
      finish(e.type === "pointerup");
    };
    grid.addEventListener("pointerup", release);
    grid.addEventListener("pointercancel", release);
    // the click that some browsers send after a drag isn't a tap
    grid.addEventListener("click", e => { if (dragged) { dragged = false; e.stopPropagation(); } }, true);
  }

  const squareAt = cell => (side === "w" ? cell : 63 - cell);     // turning the board around is its own inverse
  const cellOf = squareAt;

  function setOn(v) {
    on = v;
    host.hidden = !on;
    button.querySelector("span").textContent = on ? "3D view" : "2D view";
    document.body.classList.toggle("flat", on);
    try { localStorage.setItem(KEY, on ? "1" : "0"); } catch (e) {}
  }

  function setSide(color) { side = color; if (last) render(last); }
  function flip() { setSide(side === "w" ? "b" : "w"); }

  function render(view) {
    last = view;
    if (!on) return;
    const mark = drawn(view.mark);
    grid.dataset.mark = view.mark ? view.mark.type : "";
    for (let c = 0; c < 64; c++) {
      const sq = squareAt(c), p = view.board[sq], x = c & 7, y = c >> 3;
      const cls = ["sq", (x + y) % 2 ? "dark" : "light"];
      if (view.last && (view.last.from === sq || view.last.to === sq)) cls.push("last");
      if (view.selected === sq) cls.push("sel");
      if (held && held.from === sq) cls.push("held");
      if (view.check === sq) cls.push("check");
      let html = p ? glyph(p) : "";
      if (view.selected != null) {
        const m = view.legal.find(m => m.from === view.selected && m.to === sq);
        if (m) html += `<i class="marker ${p || m.flags === "ep" ? "marker-cap" : "marker-mv"}"></i>`;
      }
      if (view.hint && (view.hint.from === sq || view.hint.to === sq)) html += `<i class="marker marker-hint"></i>`;
      if (mark.rings.includes(sq)) html += `<i class="marker marker-ring"></i>`;
      if (mark.cells.includes(sq)) html = `<i class="marker marker-box"></i>` + html;
      if (mark.walls.includes(sq)) html += `<i class="marker marker-wall"></i>`;
      if (x === 0) html += `<b class="coord coord-rank">${8 - (sq >> 3)}</b>`;
      if (y === 7) html += `<b class="coord coord-file">${"abcdefgh"[sq & 7]}</b>`;
      cells[c].className = cls.join(" ");
      cells[c].innerHTML = html;
    }
    art.innerHTML = mark.arrows.map(([a, b]) => arrow(cellOf(a), cellOf(b))).join("");
  }

  // an idea's mark, as arrows, ringed squares, walls and glowing cells
  function drawn(m) {
    const d = { arrows: [], rings: [], walls: [], cells: [] };
    if (!m) return d;
    if (m.type === "fork") return { ...d, arrows: m.to.map(t => [m.from, t]), rings: m.to };
    if (m.type === "pin") return { ...d, arrows: [[m.by, m.behind]], rings: [m.pinned] };
    if (m.type === "skewer") return { ...d, arrows: [[m.by, m.behind]], rings: m.front == null ? [m.behind] : [m.front, m.behind] };
    if (m.type === "reveal") return { ...d, arrows: [[m.by, m.target]], rings: [m.target] };
    if (m.type === "gift") return { ...d, rings: [m.on] };
    if (m.type === "threat") return { ...d, arrows: [[m.from, m.to]], rings: [m.king == null ? m.to : m.king] };
    if (m.type === "shield") return { ...d, rings: m.on };
    if (m.type === "march") return { ...d, arrows: m.from == null ? [] : [[m.from, m.to]], rings: [m.to] };
    if (m.type === "box") return { ...d, cells: m.cells };
    return { ...d, arrows: m.by == null ? [] : [[m.by, m.king]], rings: [m.king], walls: m.walls };
  }

  function arrow(a, b) {
    const ax = (a & 7) + 0.5, ay = (a >> 3) + 0.5, bx = (b & 7) + 0.5, by = (b >> 3) + 0.5;
    const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
    const tx = bx - ux * 0.3, ty = by - uy * 0.3, hx = tx - ux * 0.32, hy = ty - uy * 0.32;
    return `<path class="fb-shaft" d="M${ax + ux * 0.35} ${ay + uy * 0.35}L${hx} ${hy}"/>` +
      `<path class="fb-head" d="M${tx} ${ty}L${hx - uy * 0.2} ${hy + ux * 0.2}L${hx + uy * 0.2} ${hy - ux * 0.2}z"/>`;
  }

  // the square at a point on the screen, or null beside the board
  function squareAtPoint(x, y) {
    const box = grid.getBoundingClientRect(), cx = Math.floor((x - box.left) / box.width * 8), cy = Math.floor((y - box.top) / box.height * 8);
    return cx < 0 || cx > 7 || cy < 0 || cy > 7 ? null : squareAt(cy * 8 + cx);
  }

  // light up the square a piece is about to be put on
  function spot(sq) {
    for (const c of cells) c.classList.remove("fb-spot");
    if (sq != null) cells[cellOf(sq)].classList.add("fb-spot");
  }

  // slide the moving symbol across, in step with the 3D figure behind it
  function slide(move) {
    const done = placed && placed.from === move.from && placed.to === move.to;
    placed = null;
    if (!on || done) return Promise.resolve();
    const a = cellOf(move.from), b = cellOf(move.to);
    const el = cells[a].querySelector(".fp");
    if (!el || !el.animate) return Promise.resolve();
    const w = cells[a].clientWidth;
    cells[a].style.zIndex = 3;
    const base = "translate(-50%, -50%)";
    const anim = el.animate(
      [{ transform: base }, { transform: `translate(${((b & 7) - (a & 7)) * w}px, ${((b >> 3) - (a >> 3)) * w}px) ${base}` }],
      { duration: 380, easing: "ease-in-out", fill: "forwards" });
    return new Promise(done => {
      const end = () => { cells[a].style.zIndex = ""; done(); };
      anim.onfinish = end;
      setTimeout(end, 700);           // animations pause in a hidden tab; don't hang the game
    });
  }

  return { init, render, slide, squareAtPoint, spot, setSide, flip, setOn, glyph, get side() { return side; }, get on() { return on; } };
})();
