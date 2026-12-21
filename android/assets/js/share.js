// Share an image of Home (today), Steps, Sleep, Heart rate or a workout through Android's share sheet. The
// image is drawn on the phone (share-cards.js, share-sleep.js, share-run.js) and handed to the app
// (MainActivity.sharePng); nothing leaves the phone unless you pick an app to share it with. In a
// browser the image is downloaded instead.
"use strict";

/** Which pages have a share button (share.css hides it elsewhere) and what they draw. */
const SHARE_CARDS = { pHome: shareHome, pSteps: shareSteps, pHeart: shareHeart, pSleep: shareSleep, pRun: shareRun };

/** The share button for a page's title bar. */
function shareBtn() {
  return `<button class="round soft share" data-share aria-label="Share as an image">${icon("share")}</button>`;
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-share]");
  if (btn) shareCard(btn.closest("main.page"));
});

/** Draws the page's share image: a canvas, or null when there is nothing to draw. */
function shareCanvasFor(page) {
  const make = page && SHARE_CARDS[page.id];
  if (!make) return null;
  try { return make(page); } catch (e) { console.error("share image: " + e.message); return null; }
}

function shareCard(page) {
  const cv = shareCanvasFor(page);
  if (!cv) { toast("Nothing to share here yet"); return; }
  const name = shareFileName(page);
  if (inApp && window.Android.sharePng) window.Android.sharePng(cv.toDataURL("image/png").split(",")[1], name);
  else if (inApp) toast("Update the app to share images");
  else downloadPng(cv, name);
}

/** In a browser: save the image as a file. */
function downloadPng(cv, name) {
  cv.toBlob((blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name + ".png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("Image saved (in the app this opens the share sheet)");
  }, "image/png");
}

/** "Better Health - Steps 2026-12-21". */
function shareFileName(page) {
  const h = page.querySelector("h1");
  const title = h && h.textContent !== "Better Health" ? " - " + h.textContent : " - Today";
  return ("Better Health" + title + " " + todayStr()).replace(/[^A-Za-z0-9 ._-]/g, "").trim();
}
