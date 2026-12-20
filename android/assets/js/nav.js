// Moving between pages: tab bar pages, sub pages with a back button, and the Android back key.
"use strict";

const Nav = { stack: ["pHome"], renderers: {} };

/** Each page file registers how to draw itself: registerPage("pSleep", renderSleep). */
function registerPage(id, render) { Nav.renderers[id] = render; }

function current() { return Nav.stack[Nav.stack.length - 1]; }

/** Open a page. Tab pages reset the stack; sub pages push onto it. */
function openPage(id, opts) {
  const isTab = !!document.querySelector(`.tab[data-tab="${id}"]`);
  if (isTab) Nav.stack = id === "pHome" ? ["pHome"] : ["pHome", id];
  else if (current() !== id) Nav.stack.push(id);
  showCurrent({ ...opts, entered: true });
}

function goBack() {
  if (Nav.stack.length <= 1) return false;
  Nav.stack.pop();
  showCurrent();
  return true;
}

function showCurrent(opts) {
  const id = current();
  for (const p of document.querySelectorAll("main.page")) p.hidden = p.id !== id;
  for (const t of document.querySelectorAll(".tab")) t.classList.toggle("on", t.dataset.tab === tabOf());
  renderPage(id, opts);
  window.scrollTo(0, 0);
}

/** The tab to light up: the page itself, or the tab page it was opened from. */
function tabOf() {
  for (let i = Nav.stack.length - 1; i >= 0; i--) {
    if (document.querySelector(`.tab[data-tab="${Nav.stack[i]}"]`)) return Nav.stack[i];
  }
  return "pHome";
}

function renderPage(id, opts) {
  const r = Nav.renderers[id];
  if (r) r(document.getElementById(id), opts || {});
}

/** Redraw whatever is on screen (after a sync). */
function renderAll() { renderPage(current()); renderSyncState(); }

function initNav() {
  const tabIcons = { pHome: "home", pSteps: "steps", pSleep: "moon", pHeart: "heart", pActivities: "run", pSettings: "gear" };
  for (const t of document.querySelectorAll(".tab")) {
    t.innerHTML = icon(tabIcons[t.dataset.tab]);
    t.addEventListener("click", () => openPage(t.dataset.tab));
  }
  // one listener for every [data-back] and [data-open] in the pages
  document.addEventListener("click", (e) => {
    const back = e.target.closest("[data-back]");
    if (back) { goBack(); return; }
    const open = e.target.closest("[data-open]");
    if (open) openPage(open.dataset.open, { ...open.dataset });
  });
  window.onBack = goBack;
}
