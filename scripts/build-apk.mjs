// Builds and signs the APK with the Android SDK command-line tools, without Gradle.
// Works on Windows, macOS and Linux. Needs Node 22.13+, a JDK (javac, keytool on PATH) and an
// Android SDK with build-tools and a platform of API 34 or newer.
//
//   node scripts/build-apk.mjs            build android/build/better-health-<version>.apk
//   node scripts/build-apk.mjs --install  build, then install on the connected phone (adb)
//
// SDK: ANDROID_HOME / ANDROID_SDK_ROOT, else ~/tools/android-sdk, ~/Android/Sdk or the default
// Android Studio location. Signing: android/keystore.jks, made on first build; its password is
// KEYSTORE_PASS or the text in android/keystore.pass (made with the keystore). Both stay out of
// git. Keep them: Android only installs an update signed with the same key.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const android = join(root, "android");
const build = join(android, "build");
const win = process.platform === "win32";
const exe = (name) => (win ? name + ".exe" : name);

function findSdk() {
  const candidates = [
    process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
    join(homedir(), "tools", "android-sdk"), join(homedir(), "Android", "Sdk"),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Android", "Sdk"),
    join(homedir(), "Library", "Android", "sdk"),
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(join(c, "build-tools")) && existsSync(join(c, "platforms"))) return c;
  throw new Error("No Android SDK found. Set ANDROID_HOME.");
}

const newest = (dir, filter = () => true) => {
  const vs = readdirSync(dir).filter(filter).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!vs.length) throw new Error(`Nothing in ${dir}`);
  return join(dir, vs[vs.length - 1]);
};

const sdk = findSdk();
const tools = newest(join(sdk, "build-tools"));
const platform = newest(join(sdk, "platforms"), (v) => Number(v.replace(/\D/g, "")) >= 34);
const androidJar = join(platform, "android.jar");
const adb = [join(sdk, "platform-tools", exe("adb")), join(homedir(), "Android", "Sdk", "platform-tools", exe("adb"))].find(existsSync);

function run(cmd, args, opts = {}) {
  execFileSync(cmd, args, { stdio: "inherit", ...opts });
}

function walk(dir, ext, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

const manifest = readFileSync(join(android, "AndroidManifest.xml"), "utf8");
const version = /android:versionName="([^"]+)"/.exec(manifest)[1];
const out = join(build, `better-health-${version}.apk`);

console.log(`SDK ${sdk}\nbuild-tools ${tools}\nplatform ${platform}`);
rmSync(build, { recursive: true, force: true });
mkdirSync(join(build, "classes"), { recursive: true });
mkdirSync(join(build, "gen"), { recursive: true });
mkdirSync(join(build, "dex"), { recursive: true });

// 1. The page: core logic with types stripped, and the page scripts joined into one file. The APK
// gets a flat assets folder (aapt2 on Windows stores subfolders with backslashes, which Android
// cannot find), so the scripts listed in index.html are bundled in that order into app.js.
run(process.execPath, [join(root, "scripts", "build-engine.mjs"), join(android, "assets", "engine.js")]);
const assets = join(build, "assets");
mkdirSync(assets, { recursive: true });
const html = readFileSync(join(android, "assets", "index.html"), "utf8");
const scripts = [...html.matchAll(/<script src="(js\/[^"]+)"><\/script>\n?/g)];
writeFileSync(join(assets, "app.js"), buildStamp() + scripts.map((m) => `// ---- ${m[1]}\n` + readFileSync(join(android, "assets", m[1]), "utf8")).join("\n"));
let first = true;
writeFileSync(join(assets, "index.html"), html.replace(/<script src="js\/[^"]+"><\/script>\n?/g, () => (first ? ((first = false), '<script src="app.js"></script>\n') : "")));
for (const f of readdirSync(join(android, "assets"))) {
  if (f !== "index.html" && statSync(join(android, "assets", f)).isFile()) writeFileSync(join(assets, f), readFileSync(join(android, "assets", f)));
}

/**
 * When and from which code this build was made, for the app to show (Home shows it on builds
 * installed with --install): the time, the commit, and whether there were uncommitted changes.
 */
function buildStamp() {
  const git = (...args) => { try { return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim(); } catch (e) { return ""; } };
  const stamp = { time: Date.now(), commit: git("rev-parse", "--short", "HEAD"), changed: git("status", "--porcelain").length > 0,
    adb: process.argv.includes("--install") };
  return `// ---- build stamp\nconst BUILD = ${JSON.stringify(stamp)};\n`;
}

// 2. Resources and manifest.
run(join(tools, exe("aapt2")), ["compile", "--dir", join(android, "res"), "-o", join(build, "res.zip")]);
run(join(tools, exe("aapt2")), ["link", "-o", join(build, "base.apk"), "-I", androidJar,
  "--manifest", join(android, "AndroidManifest.xml"), "-A", assets,
  join(build, "res.zip"), "--java", join(build, "gen")]);

// 3. Java -> class files -> dex.
const sources = [...walk(join(android, "src"), ".java"), ...walk(join(build, "gen"), ".java")];
run("javac", ["-nowarn", "-Xlint:-options", "-source", "8", "-target", "8", "-encoding", "UTF-8",
  "-bootclasspath", androidJar, "-classpath", join(tools, "core-lambda-stubs.jar"), "-d", join(build, "classes"), ...sources]);
run("java", ["-cp", join(tools, "lib", "d8.jar"), "com.android.tools.r8.D8", "--release", "--min-api", "26",
  "--lib", androidJar, "--output", join(build, "dex"), ...walk(join(build, "classes"), ".class")]);

// 4. Add classes.dex to the APK (aapt's "add" stores it under the name given, so run it in the dex folder).
run(join(tools, exe("aapt")), ["add", join(build, "base.apk"), "classes.dex"], { cwd: join(build, "dex") });
run(join(tools, exe("zipalign")), ["-f", "-p", "4", join(build, "base.apk"), join(build, "aligned.apk")]);

// 5. Sign.
const keystore = process.env.KEYSTORE || join(android, "keystore.jks");
const passFile = join(android, "keystore.pass");
let pass = process.env.KEYSTORE_PASS || (existsSync(passFile) ? readFileSync(passFile, "utf8").trim() : null);
if (!existsSync(keystore)) {
  if (!pass) { pass = randomBytes(18).toString("base64url"); writeFileSync(passFile, pass + "\n"); }
  run("keytool", ["-genkeypair", "-keystore", keystore, "-alias", "app", "-keyalg", "RSA", "-keysize", "2048",
    "-validity", "10000", "-storepass", pass, "-keypass", pass, "-dname", "CN=Better Health"]);
  console.log(`Made ${keystore} (password in ${passFile}). Back both up: updates need the same key.`);
}
if (!pass) throw new Error("Set KEYSTORE_PASS or put the password in android/keystore.pass");
run("java", ["-jar", join(tools, "lib", "apksigner.jar"), "sign", "--ks", keystore, "--ks-pass", `pass:${pass}`,
  "--key-pass", `pass:${pass}`, "--out", out, join(build, "aligned.apk")]);
run("java", ["-jar", join(tools, "lib", "apksigner.jar"), "verify", out]);
console.log(`Built ${out}`);

if (process.argv.includes("--install")) {
  if (!adb) throw new Error("adb not found");
  run(adb, ["install", "-r", "--user", "0", out]);
}
