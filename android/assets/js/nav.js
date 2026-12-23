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
  showCurrent({ ...opts, entered: true }, isTab ? "fade" : "push");
}

/** A tap in the tab bar. On the page you are already looking at it only scrolls to the top: nothing is drawn again. */
function tapTab(id) {
  if (current() === id) window.scrollTo({ top: 0, behavior: animScale() ? "smooth" : "auto" });
  else openPage(id);
}

function goBack() {
  if (Nav.stack.length <= 1) return false;
  Nav.stack.pop();
  showCurrent(undefined, "pop");
  return true;
}

/** Shows the page on top of the stack, coming in as `anim`: push (from the right), pop (back, from the left) or fade (a tab). */
function showCurrent(opts, anim) {
  const id = current();
  for (const p of document.querySelectorAll("main.page")) p.hidden = p.id !== id;
  for (const t of document.querySelectorAll(".tab")) t.classList.toggle("on", t.dataset.tab === tabOf());
  const el = document.getElementById(id), isTab = !!document.querySelector(`.tab[data-tab="${id}"]`);
  if (!(isTab && plainOpen(opts) && pageKept(el))) { // a tab page unchanged since: shown as it is
    renderPage(id, opts);
    if (isTab && opts && opts.entered && plainOpen(opts)) keepPage(el);
  } else if (el._swipe && el._swipe.pending) preparePeeks(el); // its swipe pages were not drawn while hidden
  window.scrollTo(0, 0);
  if (anim) pageIn(document.getElementById(id), anim);
}

function pageIn(el, anim) {
  el.classList.remove("in-push", "in-pop", "in-fade");
  void el.offsetWidth; // restart the animation
  el.classList.add(`in-${anim}`);
  el.addEventListener("animationend", () => el.classList.remove(`in-${anim}`), { once: true });
}

/** Sub pages that always belong to one tab, however they were opened (from Home, or from a shared GPX). */
const PAGE_TAB = { pVo2: "pActivities", pPerf: "pActivities", pRun: "pActivities", pCheck: "pSettings", pInsightSet: "pSettings", pColorSet: "pSettings", pGoals: "pSettings", pWorkoutSet: "pSettings", pHealthSet: "pSettings" };

/** The tab to light up: the page's own tab, else the page itself, or the tab page it was opened from. */
function tabOf() {
  if (PAGE_TAB[current()]) return PAGE_TAB[current()];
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
    t.addEventListener("click", () => tapTab(t.dataset.tab));
  }
  // one listener for every [data-back] and [data-open] in the pages
  document.addEventListener("click", (e) => {
    const back = e.target.closest("[data-back]");
    if (back) { goBack(); return; }
    const open = e.target.closest("[data-open]");
    if (open) openPage(open.dataset.open, { ...open.dataset });
  });
  window.onBack = goBack;
  redrawOnNewWidth();
}

/**
 * The bar rows size their bars to the screen width once, when drawn; so when the width changes
 * (a foldable opened, the phone turned, a window resized) the page is drawn again. Height changes,
 * like the keyboard opening, are left alone.
 */
function redrawOnNewWidth() {
  let width = window.innerWidth, timer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (Math.abs(window.innerWidth - width) < 2) return;
      width = window.innerWidth;
      renderPage(current());
    }, 200);
  });
}
