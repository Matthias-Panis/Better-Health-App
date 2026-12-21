// Tab pages stay drawn: tapping a tab shows the page as it was drawn last time, without drawing it again,
// when nothing changed since. Drawing a whole page is what made opening one stutter. A page is drawn again
// when the data or settings changed (PageKeep.rev, raised on every save), the day changed, the screen width
// changed, or anything on the page changed since (a range picked, a day tapped, scrolling the chart): a
// MutationObserver sees that. Pages drawn ahead for range swipes (.swpeek) do not count as a change, nor
// does the page finishing its own drawing in the first moment after it (tiles filled in once a chart settles),
// unless you touched it.
"use strict";

const PageKeep = { rev: 0 };
const PAGE_SETTLE_MS = 700; // changes this soon after drawing, without a touch, are the page finishing itself

/** Data or settings changed: every kept page is drawn again when shown. */
function bumpPageRev() { PageKeep.rev++; }

/** Called after a tab page was drawn as it is when you open it (no day or range passed in): it may be kept. */
function keepPage(el) {
  if (!el._keepObs) {
    el._keepObs = new MutationObserver((list) => pageChanged(el, list));
    el._keepObs.observe(el, { subtree: true, childList: true, characterData: true });
    const touched = () => { el._touched = true; };
    el.addEventListener("touchstart", touched, { capture: true, passive: true });
    el.addEventListener("click", touched, true);
  }
  el._keepObs.takeRecords(); // the drawing itself is not a change
  el._touched = false;
  el._kept = { rev: PageKeep.rev, day: todayStr(), w: window.innerWidth, at: performance.now() };
}

/** Mutations on a kept page: it is drawn again next time, unless they are not a change of yours (see above). */
function pageChanged(el, list) {
  const k = el._kept;
  if (!k || !list.some((m) => !peekMutation(m))) return;
  if (el._touched || performance.now() - k.at > PAGE_SETTLE_MS) el._kept = null;
}

/** The page can be shown as it is. */
function pageKept(el) {
  const k = el._kept;
  if (k && el._keepObs) pageChanged(el, el._keepObs.takeRecords());
  return !!(el._kept && k.rev === PageKeep.rev && k.day === todayStr() && k.w === window.innerWidth);
}

/** A change inside, or the adding or removing of, a page drawn ahead for a range swipe. */
function peekMutation(m) {
  const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
  if (t && t.closest(".swpeek")) return true;
  if (m.type !== "childList") return false;
  const nodes = [...m.addedNodes, ...m.removedNodes];
  return nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.classList.contains("swpeek"));
}

/** Only opened plainly (a tab, back): a page opened on a given day or range is always drawn. */
function plainOpen(opts) { return !opts || Object.keys(opts).every((k) => k === "entered" || k === "open"); }
