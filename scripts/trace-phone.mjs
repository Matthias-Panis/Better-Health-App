// Records a performance timeline of the app on the phone, over adb, while you use it, and sums up what the
// slow frames spent their time on. The app must be open with Settings › Debug › Show frame rate on (only
// then can the PC inspect it).
//   node scripts/trace-phone.mjs [seconds]     default 10 seconds
// The whole timeline is saved in android/build/traces/ (not in git): open it in Chrome's DevTools,
// Performance tab, "Load profile", to look at it frame by frame. It holds what the page did, not your data.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const APP = "com.betterhealth.app", PORT = 9229, FRAME_MS = 1000 / 120;
const seconds = Number(process.argv[2]) || 10;

const CATEGORIES = [
  "devtools.timeline", "disabled-by-default-devtools.timeline", "disabled-by-default-devtools.timeline.frame",
  "toplevel", "v8.execute", "blink.user_timing", "input", "latencyInfo", "cc", "viz", "benchmark",
];

/** adb from the Android SDK (as build-apk.mjs finds it). */
function findAdb() {
  const exe = process.platform === "win32" ? "adb.exe" : "adb";
  const roots = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(homedir(), "tools", "android-sdk"), join(homedir(), "Android", "Sdk")];
  const adb = roots.filter(Boolean).map((r) => join(r, "platform-tools", exe)).find(existsSync);
  if (!adb) throw new Error("adb not found: set ANDROID_HOME");
  return adb;
}

function adb(...args) { return execFileSync(findAdb(), args, { encoding: "utf8" }).trim(); }

/** Forwards a PC port to the app's WebView, which only listens while Show frame rate is on. */
function connectToApp() {
  const pid = adb("shell", "pidof", APP);
  if (!pid) throw new Error("Better Health is not running on the phone: open it first.");
  const sockets = adb("shell", "cat", "/proc/net/unix");
  const name = `webview_devtools_remote_${pid.split(/\s+/)[0]}`;
  if (!sockets.includes(name)) throw new Error("The app cannot be inspected: turn on Settings › Debug › Show frame rate in the app.");
  adb("forward", `tcp:${PORT}`, `localabstract:${name}`);
}

/** The DevTools connection of the app's page. */
async function pageSocket() {
  const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const page = pages.find((p) => p.type === "page") || pages[0];
  if (!page) throw new Error("No page to inspect in the app.");
  return page.webSocketDebuggerUrl;
}

/** Records `seconds` of timeline: the trace events. */
async function record(url) {
  const ws = new WebSocket(url), events = [];
  let id = 0, done;
  const finished = new Promise((r) => { done = r; });
  const send = (method, params = {}) => ws.send(JSON.stringify({ id: ++id, method, params }));
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.method === "Tracing.dataCollected") events.push(...msg.params.value);
    if (msg.method === "Tracing.tracingComplete") done();
  };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error("Could not connect to the app's page")); });
  send("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: CATEGORIES } });
  console.log(`Recording ${seconds} s: use the app now (scroll, open pages)…`);
  await new Promise((r) => setTimeout(r, seconds * 1000));
  send("Tracing.end");
  await finished;
  ws.close();
  return events;
}

function save(events) {
  const dir = join("android", "build", "traces");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `trace-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify({ traceEvents: events }));
  return file;
}

/** The renderer's main thread: where the page's script, style, layout and paint run. */
function mainThread(events) {
  const t = events.find((e) => e.name === "thread_name" && e.args && e.args.name === "CrRendererMain");
  return t ? { pid: t.pid, tid: t.tid } : null;
}

/** Complete events (with a duration) on one thread, sorted by start. */
function threadEvents(events, th) {
  return events.filter((e) => e.ph === "X" && e.pid === th.pid && e.tid === th.tid && e.dur >= 0).sort((a, b) => a.ts - b.ts);
}

/** A readable name: the JS function, the event type, or the event's own name. */
function label(e) {
  const d = (e.args && e.args.data) || {};
  if (e.name === "FunctionCall" && d.functionName) return `JS ${d.functionName} (${String(d.url || "").split("/").pop()}:${d.lineNumber ?? ""})`;
  if (e.name === "EventDispatch" && d.type) return `event ${d.type}`;
  if (e.name === "TimerFire") return "setTimeout callback";
  if (e.name === "FireAnimationFrame") return "requestAnimationFrame callback";
  return e.name;
}

/** Tasks on the main thread longer than one 120 Hz frame, with what they spent their time on. */
function slowTasks(list) {
  const long = list.filter((e) => (e.name === "RunTask" || e.name === "ThreadControllerImpl::RunTask") && e.dur / 1000 > FRAME_MS);
  const tasks = long.filter((t) => !long.some((o) => o !== t && o.ts <= t.ts && o.ts + o.dur >= t.ts + t.dur && o.dur > t.dur)); // the outer one only
  return tasks.map((t) => {
    const inside = list.filter((e) => e !== t && e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur && e.name !== "RunTask");
    const by = {};
    for (const e of inside) by[label(e)] = (by[label(e)] || 0) + e.dur / 1000;
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v.toFixed(1)}`);
    return { ms: t.dur / 1000, at: t.ts, top };
  }).sort((a, b) => b.ms - a.ms);
}

/** Total time per kind of work on the main thread. */
function totals(list) {
  const kinds = ["FunctionCall", "EvaluateScript", "UpdateLayoutTree", "Layout", "PrePaint", "Paint", "Layerize", "HitTest", "ParseHTML", "MajorGC", "MinorGC", "V8.GC_SCAVENGER", "Commit"];
  const out = {};
  for (const e of list) if (kinds.includes(e.name)) out[e.name] = (out[e.name] || 0) + e.dur / 1000;
  return Object.entries(out).sort((a, b) => b[1] - a[1]);
}

/** Script time by function, the 12 biggest. */
function topFunctions(list) {
  const by = {};
  for (const e of list) if (e.name === "FunctionCall") by[label(e)] = (by[label(e)] || 0) + e.dur / 1000;
  return Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 12);
}

function report(events, file) {
  const th = mainThread(events);
  console.log(`\nTimeline saved: ${file} (${events.length} events)`);
  if (!th) { console.log("No main thread found in the timeline."); return; }
  const list = threadEvents(events, th), slow = slowTasks(list);
  const dropped = events.filter((e) => /Dropped/i.test(e.name)).length;
  console.log(`\nMain thread tasks over ${FRAME_MS.toFixed(1)} ms: ${slow.length}${dropped ? ` · dropped-frame events: ${dropped}` : ""}`);
  const t0 = list.length ? list[0].ts : 0;
  for (const s of slow.slice(0, 15)) console.log(`  ${s.ms.toFixed(1).padStart(6)} ms at ${((s.at - t0) / 1e6).toFixed(2)} s: ${s.top.join(" · ")}`);
  console.log("\nMain thread time by kind (ms):");
  for (const [k, v] of totals(list)) console.log(`  ${k.padEnd(18)} ${v.toFixed(1)}`);
  console.log("\nScript time by function (ms):");
  for (const [k, v] of topFunctions(list)) console.log(`  ${v.toFixed(1).padStart(7)}  ${k}`);
}

async function main() {
  connectToApp();
  const events = await record(await pageSocket());
  report(events, save(events));
  adb("forward", "--remove", `tcp:${PORT}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
