// Sleep: why the score is what it is. A tile per part with its points and one short fact; tap a
// tile for the sentence behind it. The part that cost the most points is marked and explained first.
"use strict";

/** avg7: the average score of the 7 nights up to this one, shown beside the title. */
function whyCard(sc, avg7) {
  const worst = weakestPart(sc), open = (worst || sc.parts[0]).key;
  const tiles = sc.parts.map((p) => whyTile(p, worst && worst.key === p.key, p.key === open)).join("");
  const notes = sc.parts.map((p) => `<p data-note="${p.key}" ${p.key === open ? "" : "hidden"}>${whyNote(p, worst && worst.key === p.key)}</p>`).join("");
  return `<div class="card"><div class="head"><h2>Why ${sc.score}?</h2><span class="small mute">7-night average <b class="num" style="color:var(--ink)">${avg7}</b></span></div>
    <div class="whygrid">${tiles}</div><div class="whynote">${notes}</div></div>`;
}

function whyTile(p, worst, open) {
  const pct = p.points / p.max, low = pct < 0.6;
  return `<button class="whyt ${low ? "low" : ""} ${open ? "on" : ""}${tintOf(p.label)}" data-part="${p.key}" aria-label="${esc(p.label)}: ${Math.round(p.points)} of ${p.max}">
    <div class="k">${esc(p.label)}${worst ? `<span class="tagw">most lost</span>` : ""}</div>
    <div class="n num">${Math.round(p.points)}<span class="u">/ ${p.max}</span></div>
    <div class="mb"><i style="width:${clampPct(pct)}"></i></div>
    <div class="s">${esc(whyFact(p))}</div></button>`;
}

/** The one number behind a part, short enough for a tile. */
function whyFact(p) {
  const d = p.detail;
  if (p.key === "duration") return `${fmtHmShort(d.asleepMin)} of ${fmtHmShort(d.targetMin)}`;
  if (p.key === "deep") return `${fmtHmShort(d.deepMin)} · ${Math.round(d.share * 100)}%`;
  if (p.key === "rem") return `${fmtHmShort(d.remMin)} · ${Math.round(d.share * 100)}%`;
  if (p.key === "cycles") return `${d.cycles} ${d.cycles === 1 ? "cycle" : "cycles"}`;
  if (p.key === "restfulness") return d.awakenings ? `awake ${fmtHmShort(d.awakeMin)} · ${d.awakenings}×` : "no wake-ups";
  const off = Math.max(Math.abs(d.bedOffMin), Math.abs(d.wakeOffMin));
  return off < 30 ? "on your usual times" : `${fmtHmShort(off)} off usual`;
}

/** The sentence under the tiles for the part tapped. */
function whyNote(p, worst) {
  return `<b>${esc(p.label)}.</b> ${esc(whyText(p))}${worst ? " This cost the most points." : ""}`;
}

/** One plain sentence on what a part is based on. */
function whyText(p) {
  const d = p.detail;
  if (p.key === "duration") return `${fmtHm(d.asleepMin)} asleep, your target is ${fmtHm(d.targetMin)}.`;
  if (p.key === "deep") {
    const sh = Math.round(d.share * 100);
    return `${sh}% of your sleep was deep${sh >= 18 ? ", enough for physical recovery" : "; 18% or more scores full marks"}.`;
  }
  if (p.key === "rem") {
    const sh = Math.round(d.share * 100);
    return `${sh}% of your sleep was REM${sh >= 22 ? ", enough for mental recovery" : "; 22% or more scores full marks"}.`;
  }
  if (p.key === "cycles") return `Counted by your REM periods${d.cycles >= 4 ? ", a full night" : "; 4 or more scores full marks"}.`;
  if (p.key === "restfulness") return `Awake ${d.awakenings === 1 ? "once" : d.awakenings + " times"} after falling asleep${d.awakeMin <= 30 ? ", normal for a night" : "; up to 30 m is normal"}.`;
  const off = (m) => `${fmtHm(Math.abs(m))} ${m > 0 ? "later" : "earlier"}`;
  const bed = Math.abs(d.bedOffMin) < 30 ? "Bedtime around your usual time" : `Bedtime ${off(d.bedOffMin)} than usual`;
  const wake = Math.abs(d.wakeOffMin) < 30 ? "woke up around your usual time" : `woke up ${off(d.wakeOffMin)}`;
  return `${bed}, ${wake} (your last ${d.nights} nights).`;
}

/** Tapping a tile shows its sentence; one listener on the page, as the night body is redrawn. */
function bindWhy(el) {
  if (el.dataset.why) return; // the page is drawn again often; listen once
  el.dataset.why = "1";
  el.addEventListener("click", (e) => {
    const t = e.target.closest("[data-part]");
    if (!t) return;
    const card = t.closest(".card");
    for (const b of card.querySelectorAll("[data-part]")) b.classList.toggle("on", b === t);
    for (const p of card.querySelectorAll("[data-note]")) p.hidden = p.dataset.note !== t.dataset.part;
  });
}
