// Suggestions on Home: up to two of today's (insight-rules.js), warnings first, then good news, then
// tips; one line each, tap for the explanation and a link to its page. × puts one away until something
// new happens (its key changes).
// Off in Settings › Suggestions. All worked out on the phone, from your own data.
"use strict";

const INSIGHTS_MAX = 2, INSIGHTS_MAX_WARN = 1; // one warning at most, so good news gets a place too
const INSIGHT_TINTS = { heart: "heart", sleep: "sleep", steps: "steps", food: "food", act: "red" };

function insightsOn() { return Store.settings.insights !== false; }

/** Put-away suggestions: key -> when, kept 60 days. */
function dismissedInsights() {
  let d = {};
  try { d = JSON.parse(Bridge.loadText("insights-dismissed") || "{}"); } catch (e) { /* none yet */ }
  const old = Date.now() - 60 * DAY_MS;
  for (const k of Object.keys(d)) if (d[k] < old) delete d[k];
  return d;
}

/** Today's suggestions, a rule that fails to run is skipped. */
function todaysInsights() {
  const ctx = { today: todayStr(), all: nights() }, gone = dismissedInsights(), out = [];
  for (const rule of INSIGHT_RULES) {
    try {
      const x = rule(ctx);
      if (x && !gone[x.key]) out.push(x);
    } catch (e) { console.log(`insight ${rule.name}: ${e}`); }
  }
  const warn = out.filter((x) => x.tone === "warn").slice(0, INSIGHTS_MAX_WARN);
  return warn.concat(out.filter((x) => x.tone === "good"), out.filter((x) => x.tone === "info")).slice(0, INSIGHTS_MAX);
}

/** The card on Home; nothing when there is nothing to say (or suggestions are off). */
function insightsCard() {
  if (!insightsOn() || Store.perms === "unsupported" || !isConnected(Store.perms)) return "";
  const list = todaysInsights();
  if (!list.length) return "";
  const row = (x) => `<div class="insight tint tint-${INSIGHT_TINTS[x.area]} ${x.tone}">
    <div class="ins-line"><button class="ins-open" data-toggle><span class="ico">${icon(x.icon)}</span><b>${esc(x.title)}</b></button>
      <button class="ins-x" data-dismiss="${esc(x.key)}" aria-label="Put away">×</button></div>
    <div class="ins-more"><div><div class="ins-pad"><small>${x.text}</small><button class="linkbtn" data-open="${x.open}"${x.id ? ` data-id="${esc(x.id)}"` : ""}>Show</button></div></div></div></div>`;
  return `<div class="card insights" id="insights">${list.map(row).join("")}</div>`;
}

/** × on a suggestion: put away, and the card drawn again (gone when empty). */
function bindInsights(el) {
  const card = $("#insights", el);
  if (!card) return;
  card.addEventListener("click", (e) => {
    const t = e.target.closest("[data-toggle]");
    if (t) { t.closest(".insight").classList.toggle("open"); return; }
    const x = e.target.closest("[data-dismiss]");
    if (!x) return;
    e.stopPropagation();
    const d = dismissedInsights();
    d[x.dataset.dismiss] = Date.now();
    Bridge.saveText("insights-dismissed", JSON.stringify(d));
    card.outerHTML = insightsCard() || "";
    bindInsights(el);
  });
}

/** Settings › Suggestions: on or off, and bring back the ones put away. */
function insightsSettingCard() {
  const n = Object.keys(dismissedInsights()).length;
  return `<div class="card">
    ${switchRow("insightsOn", "Daily suggestions on Home", "Notes on your resting heart rate, sleep, training, steps and food, compared with your own normal. Worked out on the phone.", insightsOn())}
    ${n ? `<button class="linkbtn" id="insightsReset" style="margin-top:10px">Show the ${n} put away again</button>` : ""}</div>`;
}

function renderInsightSet(el) {
  el.innerHTML = pageBar("Suggestions") + insightsSettingCard();
  bindInsightsSetting(el);
}
registerPage("pInsightSet", renderInsightSet);

function bindInsightsSetting(el) {
  $("#insightsOn", el).addEventListener("change", (e) => { Store.settings.insights = e.target.checked; saveSettings(); });
  const r = $("#insightsReset", el);
  if (r) r.addEventListener("click", () => { Bridge.saveText("insights-dismissed", "{}"); toast("They show again on Home"); r.remove(); });
}
