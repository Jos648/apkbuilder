#!/usr/bin/env node
// APK FORGE v2 (Windows + Android Termux) - Full Localhost Web Studio & CLI

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import readline from "node:readline";
import { renderStudioHtml } from "./apkforge-ui.mjs";

const IS_WIN = process.platform === "win32";
const PREFIX = process.env.PREFIX || "/data/data/com.termux/files/usr";
const IS_TERMUX = !IS_WIN && fs.existsSync("/data/data/com.termux/files/usr");

const HOME = os.homedir();
const BASE = path.join(HOME, "apkforge");
const PROJ = path.join(BASE, "projects");
const OUT = path.join(BASE, "apk");
const LOGS = path.join(BASE, "logs");
const UPLOADED_ICONS = path.join(LOGS, ".uploaded_icons");
const TOOLS = path.join(BASE, "tools");
const KEYSTORE_DIR = path.join(BASE, "keystore");
const DEFAULT_KS = path.join(KEYSTORE_DIR, "apkforge-release.jks");
const DEFAULT_KS_JSON = path.join(KEYSTORE_DIR, "keystore.json");
const PORTABLE_JDK = IS_WIN ? path.join(TOOLS, "jdk-21") : path.join(PREFIX, "lib", "jvm", "java-21-openjdk");
const PORTABLE_GIT = path.join(TOOLS, "git");
const DEFAULT_SDK =
  IS_WIN && fs.existsSync(path.join(process.env.LOCALAPPDATA || "", "Android", "Sdk"))
    ? path.join(process.env.LOCALAPPDATA, "Android", "Sdk")
    : path.join(HOME, IS_WIN ? path.join("apkforge", "android-sdk") : "android-sdk");

for (const d of [BASE, PROJ, OUT, LOGS, UPLOADED_ICONS, TOOLS, KEYSTORE_DIR]) {
  fs.mkdirSync(d, { recursive: true });
}

const C = {
  R: "\x1b[31m",
  G: "\x1b[32m",
  Y: "\x1b[33m",
  C: "\x1b[36m",
  B: "\x1b[1m",
  D: "\x1b[2m",
  N: "\x1b[0m",
};

// ──────────────────────────────────────────────
// Canli Job & SSE Yayin Sistemi
// ──────────────────────────────────────────────
const sseClients = new Set();
let currentJob = {
  running: false,
  id: 0,
  type: "",
  title: "Hazir",
  status: "idle",
  logs: [],
  startedAt: null,
  finishedAt: null,
  apkName: null,
};

function broadcastSse(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function emitLog(line, fileStream = null) {
  const clean = String(line || "").replace(/\r+$/, "");
  if (!clean) return;
  console.log(clean);
  if (fileStream) {
    try { fileStream.write(clean + "\n"); } catch {}
  }
  if (currentJob.running) {
    currentJob.logs.push(clean);
    if (currentJob.logs.length > 2500) currentJob.logs.shift();
    broadcastSse("log", { line: clean });
  }
}

const ok = (m, f) => emitLog(`${IS_WIN || IS_TERMUX ? "✔" : "OK"} ${m}`, f);
const err = (m, f) => emitLog(`✘ ${m}`, f);
const warn = (m, f) => emitLog(`! ${m}`, f);
const info = (m, f) => emitLog(`▶ ${m}`, f);

function startJob(type, title, fn) {
  if (currentJob.running) return null;
  currentJob = {
    running: true,
    id: Date.now(),
    type,
    title,
    status: "running",
    logs: [],
    startedAt: Date.now(),
    finishedAt: null,
    apkName: null,
  };
  broadcastSse("state", { job: currentJob });

  Promise.resolve()
    .then(fn)
    .then((result) => {
      currentJob.running = false;
      currentJob.finishedAt = Date.now();
      if (result && result.ok) {
        currentJob.status = "success";
        currentJob.apkName = result.apkName || null;
      } else {
        currentJob.status = "error";
      }
      broadcastSse("state", { job: currentJob });
    })
    .catch((e) => {
      emitLog(`✘ Beklenmeyen hata: ${e?.message || e}`);
      currentJob.running = false;
      currentJob.status = "error";
      currentJob.finishedAt = Date.now();
      broadcastSse("state", { job: currentJob });
    });

  return currentJob.id;
}

// ──────────────────────────────────────────────
// Ortam & Komut Yardimcilari (Windows + Termux)
// ──────────────────────────────────────────────
function getToolEnv() {
  const env = { ...process.env };
  const pathParts = (env.PATH || env.Path || "").split(path.delimiter).filter(Boolean);

  if (fs.existsSync(path.join(PORTABLE_JDK, "bin", IS_WIN ? "java.exe" : "java"))) {
    env.JAVA_HOME = PORTABLE_JDK;
    pathParts.unshift(path.join(PORTABLE_JDK, "bin"));
  }
  if (IS_WIN && fs.existsSync(path.join(PORTABLE_GIT, "cmd", "git.exe"))) {
    pathParts.unshift(path.join(PORTABLE_GIT, "cmd"));
  }

  const sdk = env.ANDROID_HOME && fs.existsSync(env.ANDROID_HOME) ? env.ANDROID_HOME : DEFAULT_SDK;
  env.ANDROID_HOME = sdk;
  env.ANDROID_SDK_ROOT = sdk;
  if (fs.existsSync(path.join(sdk, "platform-tools"))) {
    pathParts.unshift(path.join(sdk, "platform-tools"));
  }
  for (const bt of ["35.0.0", "34.0.0"]) {
    const p = path.join(sdk, "build-tools", bt);
    if (fs.existsSync(p)) {
      pathParts.unshift(p);
      break;
    }
  }

  env.PATH = pathParts.join(path.delimiter);
  if (IS_WIN) env.Path = env.PATH;
  return env;
}

function sdkDir() {
  return getToolEnv().ANDROID_HOME;
}

function findExe(cmd, extraPaths = []) {
  for (const p of extraPaths) {
    if (p && fs.existsSync(p)) return p;
  }
  const env = getToolEnv();
  if (IS_WIN) {
    const res = spawnSync("where.exe", [cmd], { env, encoding: "utf8" });
    if (res.status === 0 && res.stdout) {
      const first = res.stdout.split(/\r?\n/).find((l) => l.trim());
      if (first) return first.trim();
    }
  } else {
    const res = spawnSync("which", [cmd], { env, encoding: "utf8" });
    if (res.status === 0 && res.stdout) {
      const first = res.stdout.split(/\r?\n/).find((l) => l.trim());
      if (first) return first.trim();
    }
  }
  return null;
}

function sdkManagerBin() {
  const name = IS_WIN ? "sdkmanager.bat" : "sdkmanager";
  const p = path.join(sdkDir(), "cmdline-tools", "latest", "bin", name);
  return fs.existsSync(p) ? p : null;
}

function quoteWinCmd(cmd, args = []) {
  const q = (s) => (/[\s"&|<>^();]/.test(String(s)) ? `"${String(s).replace(/"/g, '\\"')}"` : String(s));
  return [q(cmd), ...args.map(q)].join(" ");
}

function spawnCross(cmd, args, opts = {}) {
  const env = opts.env || getToolEnv();
  if (IS_WIN && /\.(bat|cmd)$/i.test(cmd)) {
    const cmdLine = quoteWinCmd(cmd, args);
    return spawn("cmd.exe", ["/d", "/s", "/c", `"${cmdLine}"`], {
      ...opts,
      env,
      windowsVerbatimArguments: true,
    });
  }
  return spawn(cmd, args, { ...opts, env });
}

function spawnSyncCross(cmd, args, opts = {}) {
  const env = opts.env || getToolEnv();
  if (IS_WIN && /\.(bat|cmd)$/i.test(cmd)) {
    const cmdLine = quoteWinCmd(cmd, args);
    return spawnSync("cmd.exe", ["/d", "/s", "/c", `"${cmdLine}"`], {
      ...opts,
      env,
      windowsVerbatimArguments: true,
    });
  }
  return spawnSync(cmd, args, { ...opts, env });
}

function execStreamed(label, cmd, args, cwd, logFile, streamAllLines = false) {
  info(label);
  return new Promise((resolve) => {
    const outStream = logFile ? fs.createWriteStream(logFile, { flags: "a" }) : null;
    const child = spawnCross(cmd, args, {
      cwd: cwd || process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
    });

    const handleChunk = (chunk) => {
      const txt = chunk.toString("utf8");
      if (outStream) outStream.write(txt);
      for (const line of txt.split(/\r?\n/)) {
        const t = line.trim();
        if (!t) continue;
        if (streamAllLines || /^> Task|BUILD|FAILED|ERROR|WARNING|added |up to date|✔|✘/i.test(t)) {
          emitLog(t);
        }
      }
    };

    child.stdout.on("data", handleChunk);
    child.stderr.on("data", handleChunk);
    child.on("close", (code) => {
      if (outStream) outStream.end();
      if (code === 0) {
        ok(label);
        resolve(true);
      } else {
        err(label);
        if (logFile) showFailureHint(logFile);
        resolve(false);
      }
    });
  });
}

function showFailureHint(logFile) {
  if (!fs.existsSync(logFile)) return;
  err(`Hata detaylari (Log: ${logFile}):`);
  const txt = fs.readFileSync(logFile, "utf8");
  const lines = txt.split(/\r?\n/);
  const idx = lines.findIndex((l) => l.includes("What went wrong"));
  const snippet = idx >= 0 ? lines.slice(idx, idx + 20) : lines.slice(-20);
  for (const l of snippet) if (l.trim()) emitLog(l);

  if (/timed out|timeout|UnknownHost|Could not resolve/i.test(txt)) {
    warn("Ipucu: Ag/internet zaman asimi. Baglantiyi kontrol edip tekrar deneyin.");
  }
  if (/SDK location/i.test(txt)) {
    warn("Ipucu: Android SDK yolu eksik. Kurulum sekmesinden kurulumu calistirin.");
  }
  if (/OutOfMemoryError|Java heap/i.test(txt)) {
    warn("Ipucu: Java bellek yetersiz. Arka plan uygulamalarini kapatip tekrar deneyin.");
  }
}

async function downloadFile(url, destPath, label) {
  info(`${label} indiriliyor...`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
  const total = Number(res.headers.get("content-length") || 0);
  const reader = res.body.getReader();
  const fileStream = fs.createWriteStream(destPath);
  let downloaded = 0;
  let lastPct = -1;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    fileStream.write(value);
    downloaded += value.length;
    if (total > 0) {
      const pct = Math.floor((downloaded * 100) / total);
      if (pct >= lastPct + 20 || pct === 100) {
        lastPct = pct;
        emitLog(`  %${pct} (${(downloaded / 1048576).toFixed(1)} MB)`);
      }
    }
  }
  await new Promise((r) => fileStream.end(r));
  ok(`${label} indirildi`);
}

function extractZip(zipPath, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  if (IS_WIN) {
    const psScript = `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`;
    const r = spawnSync("powershell.exe", ["-NoProfile", "-Command", psScript], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`Zip acilamadi: ${r.stderr || r.stdout}`);
  } else {
    const r = spawnSync("unzip", ["-q", "-o", zipPath, "-d", destDir], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`Zip acilamadi: ${r.stderr || r.stdout}`);
  }
}

function configureGlobalGradle() {
  const gradleHome = path.join(HOME, ".gradle");
  fs.mkdirSync(gradleHome, { recursive: true });
  const gp = path.join(gradleHome, "gradle.properties");
  const lines = fs.existsSync(gp) ? fs.readFileSync(gp, "utf8").split(/\r?\n/) : [];
  const desired = {
    "org.gradle.jvmargs": IS_TERMUX
      ? "-Xmx1536m -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8"
      : "-Xmx2048m -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8",
    "org.gradle.daemon": "false",
    "android.useAndroidX": "true",
    "android.enableJetifier": "true",
  };
  if (IS_TERMUX) {
    desired["android.aapt2FromMavenOverride"] = `${PREFIX}/bin/aapt2`;
  }
  const seen = new Set();
  const next = lines
    .filter((l) => l.trim() !== "")
    .map((l) => {
      const idx = l.indexOf("=");
      if (idx > 0 && !l.trim().startsWith("#")) {
        const k = l.slice(0, idx).trim();
        if (Object.prototype.hasOwnProperty.call(desired, k)) {
          seen.add(k);
          return `${k}=${desired[k]}`;
        }
      }
      return l;
    });
  for (const [k, v] of Object.entries(desired)) {
    if (!seen.has(k)) next.push(`${k}=${v}`);
  }
  fs.writeFileSync(gp, next.join("\n") + "\n", "utf8");
}

function ensureDefaultKeystore() {
  if (fs.existsSync(DEFAULT_KS) && fs.existsSync(DEFAULT_KS_JSON)) return true;
  const ktName = IS_WIN ? "keytool.exe" : "keytool";
  const keytool = findExe(ktName, [path.join(PORTABLE_JDK, "bin", ktName)]);
  if (!keytool) return false;
  info("Varsayilan Release Keystore olusturuluyor...");
  const pass = "apkforge2026";
  const alias = "apkforge";
  if (fs.existsSync(DEFAULT_KS)) fs.unlinkSync(DEFAULT_KS);
  const r = spawnSync(
    keytool,
    [
      "-genkeypair",
      "-v",
      "-keystore",
      DEFAULT_KS,
      "-alias",
      alias,
      "-keyalg",
      "RSA",
      "-keysize",
      "2048",
      "-validity",
      "10000",
      "-storepass",
      pass,
      "-keypass",
      pass,
      "-dname",
      "CN=APKForge, OU=Mobile, O=APKForge, L=Istanbul, S=TR, C=TR",
    ],
    { env: getToolEnv(), encoding: "utf8" }
  );
  if (r.status === 0) {
    fs.writeFileSync(DEFAULT_KS_JSON, JSON.stringify({ path: DEFAULT_KS, alias, pass }, null, 2), "utf8");
    ok(`Release Keystore hazir: ${DEFAULT_KS}`);
    return true;
  }
  warn("Keystore olusturulamadi (Debug build yine calisir).");
  return false;
}

function getKeystoreInfo() {
  if (!fs.existsSync(DEFAULT_KS) || !fs.existsSync(DEFAULT_KS_JSON)) {
    return { exists: false, path: DEFAULT_KS, info: "" };
  }
  const ktName = IS_WIN ? "keytool.exe" : "keytool";
  const kt = findExe(ktName, [path.join(PORTABLE_JDK, "bin", ktName)]);
  let infoTxt = "";
  if (kt) {
    try {
      const ks = JSON.parse(fs.readFileSync(DEFAULT_KS_JSON, "utf8"));
      const r = spawnSync(kt, ["-list", "-v", "-keystore", ks.path, "-storepass", ks.pass], {
        env: getToolEnv(),
        encoding: "utf8",
      });
      infoTxt = (r.stdout || "")
        .split(/\r?\n/)
        .filter((l) => /Alias name|Creation date|Valid from|SHA256/.test(l))
        .slice(0, 6)
        .join("\n");
    } catch {}
  }
  return { exists: true, path: DEFAULT_KS, info: infoTxt };
}

function getEnvChecks() {
  const sdk = sdkDir();
  const j = IS_WIN ? "java.exe" : "java";
  const jc = IS_WIN ? "javac.exe" : "javac";
  const kt = IS_WIN ? "keytool.exe" : "keytool";
  const g = IS_WIN ? "git.exe" : "git";
  const nd = IS_WIN ? "node.exe" : "node";
  const np = IS_WIN ? "npm.cmd" : "npm";

  const list = [
    { name: "JDK 21 (java)", found: findExe(j, [path.join(PORTABLE_JDK, "bin", j)]) },
    { name: "JDK 21 (javac)", found: findExe(jc, [path.join(PORTABLE_JDK, "bin", jc)]) },
    { name: "Keytool", found: findExe(kt, [path.join(PORTABLE_JDK, "bin", kt)]) },
    { name: "Git", found: findExe(g, [path.join(PORTABLE_GIT, "cmd", g)]) },
    { name: "Node.js", found: findExe(nd) },
    { name: "npm", found: findExe(np) },
    { name: "Android sdkmanager", found: sdkManagerBin() },
    { name: "platform-tools", found: fs.existsSync(path.join(sdk, "platform-tools")) ? path.join(sdk, "platform-tools") : null },
    { name: "platform android-34", found: fs.existsSync(path.join(sdk, "platforms", "android-34")) ? "Kurulu" : null },
    { name: "platform android-35", found: fs.existsSync(path.join(sdk, "platforms", "android-35")) ? "Kurulu" : null },
    { name: "build-tools 34.0.0", found: fs.existsSync(path.join(sdk, "build-tools", "34.0.0")) ? "Kurulu" : null },
    { name: "build-tools 35.0.0", found: fs.existsSync(path.join(sdk, "build-tools", "35.0.0")) ? "Kurulu" : null },
    { name: "Release Keystore", found: fs.existsSync(DEFAULT_KS) ? DEFAULT_KS : null },
  ];
  if (IS_TERMUX) {
    list.push({ name: "aapt2 (Termux)", found: findExe("aapt2") });
    list.push({ name: "ImageMagick", found: findExe("magick") || findExe("convert") });
  }
  return list.map((x) => ({ name: x.name, ok: !!x.found, detail: x.found || "" }));
}

async function setupEnv() {
  info("Android APK kurulum ve ortam hazirlama basladi...");

  if (IS_TERMUX) {
    info("Termux paketleri kuruluyor...");
    const pkgRes = spawnSync(
      "pkg",
      [
        "install",
        "-y",
        "-o",
        'Dpkg::Options::="--force-confold"',
        "openjdk-21",
        "git",
        "nodejs",
        "aapt2",
        "wget",
        "curl",
        "unzip",
        "zip",
        "termux-api",
        "imagemagick",
        "apksigner",
        "python",
      ],
      { env: { ...getToolEnv(), DEBIAN_FRONTEND: "noninteractive" }, encoding: "utf8" }
    );
    if (pkgRes.status !== 0) {
      err(`Termux paket kurulumu hatasi: ${pkgRes.stderr || pkgRes.stdout}`);
      return { ok: false };
    }
    ok("Termux paketleri kuruldu");
  } else if (IS_WIN) {
    // 1) Portable JDK 21
    if (!findExe("java.exe", [path.join(PORTABLE_JDK, "bin", "java.exe")]) ||
        !findExe("javac.exe", [path.join(PORTABLE_JDK, "bin", "javac.exe")])) {
      const tmpZip = path.join(TOOLS, "jdk21.zip");
      const tmpExtract = path.join(TOOLS, "jdk21-tmp");
      try {
        await downloadFile(
          "https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jdk/hotspot/normal/eclipse",
          tmpZip,
          "Eclipse Temurin JDK 21 (Windows x64)"
        );
        info("JDK 21 aciliyor...");
        fs.rmSync(tmpExtract, { recursive: true, force: true });
        fs.rmSync(PORTABLE_JDK, { recursive: true, force: true });
        extractZip(tmpZip, tmpExtract);
        const inner = fs.readdirSync(tmpExtract).find((d) => fs.existsSync(path.join(tmpExtract, d, "bin", "java.exe")));
        if (!inner) throw new Error("JDK klasoru bulunamadi");
        fs.renameSync(path.join(tmpExtract, inner), PORTABLE_JDK);
        fs.rmSync(tmpExtract, { recursive: true, force: true });
        fs.rmSync(tmpZip, { force: true });
        ok("JDK 21 kuruldu");
      } catch (e) {
        err(`JDK 21 kurulum hatasi: ${e.message}`);
        return { ok: false };
      }
    } else {
      ok("JDK 21 mevcut");
    }

    // 2) Portable Git
    if (!findExe("git.exe", [path.join(PORTABLE_GIT, "cmd", "git.exe")])) {
      const tmpZip = path.join(TOOLS, "mingit.zip");
      try {
        info("Son MinGit surumu kontrol ediliyor...");
        const relRes = await fetch("https://api.github.com/repos/git-for-windows/git/releases/latest", {
          headers: { "User-Agent": "APKForge" },
        });
        if (!relRes.ok) throw new Error(`GitHub API HTTP ${relRes.status}`);
        const rel = await relRes.json();
        const asset = (rel.assets || []).find((a) => /^MinGit-.*-64-bit\.zip$/.test(a.name) && !a.name.includes("busybox"));
        if (!asset) throw new Error("MinGit 64-bit arsivi bulunamadi");
        await downloadFile(asset.browser_download_url, tmpZip, asset.name);
        info("MinGit aciliyor...");
        fs.rmSync(PORTABLE_GIT, { recursive: true, force: true });
        extractZip(tmpZip, PORTABLE_GIT);
        fs.rmSync(tmpZip, { force: true });
        ok("Git kuruldu");
      } catch (e) {
        err(`Git kurulum hatasi: ${e.message}`);
        return { ok: false };
      }
    } else {
      ok("Git mevcut");
    }
  }

  // 3) Android SDK cmdline-tools
  const sdk = sdkDir();
  if (!sdkManagerBin()) {
    const tmpZip = path.join(TOOLS, "cmdline-tools.zip");
    const cmdRoot = path.join(sdk, "cmdline-tools");
    const tmpExt = path.join(cmdRoot, "_tmp");
    const urls = IS_WIN
      ? [
          "https://dl.google.com/android/repository/commandlinetools-win-15859902_latest.zip",
          "https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip",
        ]
      : ["https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"];
    try {
      let okDl = false;
      for (const u of urls) {
        try {
          await downloadFile(u, tmpZip, "Android SDK Command-Line Tools");
          okDl = true;
          break;
        } catch {
          warn("Alternatif adres deneniyor...");
        }
      }
      if (!okDl) throw new Error("Command-line tools indirilemedi");
      fs.rmSync(tmpExt, { recursive: true, force: true });
      fs.rmSync(path.join(cmdRoot, "latest"), { recursive: true, force: true });
      extractZip(tmpZip, tmpExt);
      const inner = path.join(tmpExt, "cmdline-tools");
      fs.renameSync(fs.existsSync(inner) ? inner : tmpExt, path.join(cmdRoot, "latest"));
      fs.rmSync(tmpExt, { recursive: true, force: true });
      fs.rmSync(tmpZip, { force: true });
      ok("Android cmdline-tools kuruldu");
    } catch (e) {
      err(`Android cmdline-tools hatasi: ${e.message}`);
      return { ok: false };
    }
  } else {
    ok("Android cmdline-tools mevcut");
  }

  // 4) SDK Lisanslari ve Paketler
  const sm = sdkManagerBin();
  info("Android SDK lisanslari onaylaniyor...");
  spawnSyncCross(sm, [`--sdk_root=${sdk}`, "--licenses"], {
    input: "y\n".repeat(40),
    encoding: "utf8",
  });
  ok("SDK lisanslari onaylandi");

  const okSdk = await execStreamed(
    "Android SDK paketleri kuruluyor (platform-tools, 34, 35)",
    sm,
    [`--sdk_root=${sdk}`, "platform-tools", "platforms;android-34", "platforms;android-35", "build-tools;34.0.0", "build-tools;35.0.0"],
    BASE,
    null,
    true
  );
  if (!okSdk) return { ok: false };

  configureGlobalGradle();
  ok("Global Gradle ayarlari yapilandirildi");
  ensureDefaultKeystore();
  ok("Tum Android APK kurulumlari basariyla tamamlandi!");
  return { ok: true };
}

// ──────────────────────────────────────────────
// Ikon, AdMob, Linkler, Metadata & Signing
// ──────────────────────────────────────────────
function autoDetectIcon(dir) {
  const candidates = [
    "icon.png",
    "logo.png",
    "app-icon.png",
    "public/icon.png",
    "public/logo.png",
    "public/favicon.png",
    "assets/icon.png",
    "src/assets/icon.png",
    "images/icon.png",
  ];
  for (const c of candidates) {
    const p = path.join(dir, c);
    if (fs.existsSync(p)) return p;
  }
  return "";
}

async function applyIcon(gdir, src, bg = "#FFFFFF") {
  if (!src) return;
  const tmpIcon = path.join(LOGS, ".icon_src_tmp.img");
  try {
    if (/^https?:\/\//i.test(src)) {
      await downloadFile(src, tmpIcon, "Ikon");
    } else {
      const resolved = path.resolve(src.replace(/^~(?=$|[\\/])/, HOME));
      if (!fs.existsSync(resolved)) {
        warn(`Ikon dosyasi bulunamadi: ${resolved}`);
        return;
      }
      fs.copyFileSync(resolved, tmpIcon);
    }
  } catch (e) {
    warn(`Ikon alinamadi: ${e.message}`);
    return;
  }

  const resDir = path.join(gdir, "app", "src", "main", "res");
  if (!fs.existsSync(resDir)) {
    warn(`Android res klasoru bulunamadi: ${resDir}`);
    return;
  }

  info("Uygulama ikonu tum Android cozunurluklerine isleniyor...");
  fs.mkdirSync(path.join(resDir, "values"), { recursive: true });
  fs.writeFileSync(
    path.join(resDir, "values", "ic_launcher_background.xml"),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${bg}</color>\n</resources>\n`,
    "utf8"
  );

  const anydpi = path.join(resDir, "mipmap-anydpi-v26");
  fs.mkdirSync(anydpi, { recursive: true });
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n`;
  fs.writeFileSync(path.join(anydpi, "ic_launcher.xml"), adaptiveXml, "utf8");
  fs.writeFileSync(path.join(anydpi, "ic_launcher_round.xml"), adaptiveXml, "utf8");

  if (IS_WIN) {
    const psScript = `
Add-Type -AssemblyName System.Drawing
$srcImg = [System.Drawing.Image]::FromFile('${tmpIcon.replace(/'/g, "''")}')
$specs = @(
  @{ dpi="mdpi";    sz=48;  fsz=108 },
  @{ dpi="hdpi";    sz=72;  fsz=162 },
  @{ dpi="xhdpi";   sz=96;  fsz=216 },
  @{ dpi="xxhdpi";  sz=144; fsz=324 },
  @{ dpi="xxxhdpi"; sz=192; fsz=432 }
)
function Draw-Cover($g, $img, [int]$w, [int]$h) {
  $scale = [Math]::Max($w / $img.Width, $h / $img.Height)
  $nw = $img.Width * $scale; $nh = $img.Height * $scale
  $x = ($w - $nw) / 2.0; $y = ($h - $nh) / 2.0
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.DrawImage($img, [float]$x, [float]$y, [float]$nw, [float]$nh)
}
foreach ($s in $specs) {
  $dir = Join-Path '${resDir.replace(/'/g, "''")}' ("mipmap-" + $s.dpi)
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $sz = $s.sz; $fsz = $s.fsz

  $bmp = New-Object System.Drawing.Bitmap($sz, $sz, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  Draw-Cover $g $srcImg $sz $sz
  $bmp.Save((Join-Path $dir "ic_launcher.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()

  $rbmp = New-Object System.Drawing.Bitmap($sz, $sz, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $rg = [System.Drawing.Graphics]::FromImage($rbmp)
  $rg.Clear([System.Drawing.Color]::Transparent)
  $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
  $gp.AddEllipse(0, 0, $sz, $sz)
  $rg.SetClip($gp)
  Draw-Cover $rg $srcImg $sz $sz
  $rbmp.Save((Join-Path $dir "ic_launcher_round.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $gp.Dispose(); $rg.Dispose(); $rbmp.Dispose()

  $fbmp = New-Object System.Drawing.Bitmap($fsz, $fsz, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $fg = [System.Drawing.Graphics]::FromImage($fbmp)
  $fg.Clear([System.Drawing.Color]::Transparent)
  $fg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $fg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $inner = [int][Math]::Floor($fsz * 0.66)
  $scale = [Math]::Min($inner / $srcImg.Width, $inner / $srcImg.Height)
  $dw = $srcImg.Width * $scale; $dh = $srcImg.Height * $scale
  $dx = ($fsz - $dw) / 2.0; $dy = ($fsz - $dh) / 2.0
  $fg.DrawImage($srcImg, [float]$dx, [float]$dy, [float]$dw, [float]$dh)
  $fbmp.Save((Join-Path $dir "ic_launcher_foreground.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $fg.Dispose(); $fbmp.Dispose()
}
$srcImg.Dispose()
`;
    const r = spawnSync("powershell.exe", ["-NoProfile", "-Command", psScript], { encoding: "utf8" });
    fs.rmSync(tmpIcon, { force: true });
    if (r.status === 0) ok("Ozel uygulama ikonu uygulandi.");
    else warn(`Ikon islenemedi: ${r.stderr || r.stdout}`);
  } else {
    const mb = findExe("magick") || findExe("convert");
    if (!mb) {
      warn("ImageMagick bulunamadi, ikon atlandi.");
      fs.rmSync(tmpIcon, { force: true });
      return;
    }
    const specs = [
      ["mdpi", 48, 108],
      ["hdpi", 72, 162],
      ["xhdpi", 96, 216],
      ["xxhdpi", 144, 324],
      ["xxxhdpi", 192, 432],
    ];
    for (const [dpi, sz, fsz] of specs) {
      const d = path.join(resDir, `mipmap-${dpi}`);
      fs.mkdirSync(d, { recursive: true });
      const inner = Math.floor((fsz * 66) / 100);
      spawnSync(mb, [tmpIcon, "-auto-orient", "-resize", `${sz}x${sz}^`, "-gravity", "center", "-extent", `${sz}x${sz}`, `PNG32:${path.join(d, "ic_launcher.png")}`]);
      spawnSync(mb, [
        tmpIcon, "-auto-orient", "-resize", `${sz}x${sz}^`, "-gravity", "center", "-extent", `${sz}x${sz}`,
        "(", "-size", `${sz}x${sz}`, "xc:none", "-fill", "white", "-draw", `circle ${Math.floor(sz / 2)},${Math.floor(sz / 2)} ${Math.floor(sz / 2)},1`, ")",
        "-alpha", "set", "-compose", "DstIn", "-composite", `PNG32:${path.join(d, "ic_launcher_round.png")}`,
      ]);
      spawnSync(mb, [tmpIcon, "-auto-orient", "-resize", `${inner}x${inner}`, "-background", "none", "-gravity", "center", "-extent", `${fsz}x${fsz}`, `PNG32:${path.join(d, "ic_launcher_foreground.png")}`]);
    }
    fs.rmSync(tmpIcon, { force: true });
    ok("Ozel uygulama ikonu uygulandi.");
  }
}

function generateAppAdsTxt(admobAppId, webDir, name) {
  if (!admobAppId) return;
  const m = admobAppId.match(/^ca-app-(pub-\d+)/);
  if (!m) return;
  const line = `google.com, ${m[1]}, DIRECT, f08c47fec0942fa0\n`;
  if (webDir && fs.existsSync(webDir)) fs.writeFileSync(path.join(webDir, "app-ads.txt"), line, "utf8");
  const outTxt = path.join(OUT, `${name}-app-ads.txt`);
  fs.writeFileSync(outTxt, line, "utf8");
  const dlDir = IS_TERMUX ? path.join(HOME, "storage", "downloads") : path.join(HOME, "Downloads");
  if (fs.existsSync(dlDir)) {
    try { fs.writeFileSync(path.join(dlDir, `${name}-app-ads.txt`), line, "utf8"); } catch {}
  }
  ok(`app-ads.txt olusturuldu: ${outTxt}`);
}

function injectWebExtras(dir, webDir, cfg) {
  const indexHtml = path.join(webDir, "index.html");
  if (!fs.existsSync(indexHtml)) return;
  const scripts = [];

  if (cfg.admobBannerId || cfg.admobInterstitialId) {
    const srcHasAdmob =
      (fs.existsSync(path.join(dir, "src")) && JSON.stringify(fs.readdirSync(path.join(dir, "src"), { recursive: true })).includes("admob")) ||
      fs.readFileSync(indexHtml, "utf8").includes("@capacitor-community/admob");
    if (!srcHasAdmob) {
      const isTestBanner = cfg.admobBannerId.includes("3940256099942544");
      const isTestInter = cfg.admobInterstitialId.includes("3940256099942544");
      const js = `/* APKForge AdMob Auto-Bridge */
(function(){
  if (window.__apkforgeAdmobInit) return;
  window.__apkforgeAdmobInit = true;
  async function initAdMob(){
    try {
      const cap = window.Capacitor;
      const AdMob = cap && cap.Plugins && cap.Plugins.AdMob;
      if (!AdMob) return;
      await AdMob.initialize({ initializeForTesting: ${isTestBanner || isTestInter} });
      const bannerId = ${JSON.stringify(cfg.admobBannerId || "")};
      const interId = ${JSON.stringify(cfg.admobInterstitialId || "")};
      if (bannerId) {
        await AdMob.showBanner({ adId: bannerId, adSize: "ADAPTIVE_BANNER", position: "BOTTOM_CENTER", margin: 0, isTesting: ${isTestBanner} });
      }
      window.APKForgeAdMob = {
        showInterstitial: async function() {
          if (!interId) return;
          await AdMob.prepareInterstitial({ adId: interId, isTesting: ${isTestInter} });
          await AdMob.showInterstitial();
        }
      };
    } catch (e) { console.warn("APKForge AdMob:", e); }
  }
  document.addEventListener("deviceready", initAdMob, false);
  window.addEventListener("load", function(){ setTimeout(initAdMob, 800); });
})();
`;
      fs.writeFileSync(path.join(webDir, "apkforge-admob.js"), js, "utf8");
      scripts.push("apkforge-admob.js");
      ok("Web katmanina AdMob koprusu eklendi");
    }
  }

  if (cfg.showInAppLinks === "1" && (cfg.privacyUrl || cfg.appAdsUrl || cfg.customLinkUrl)) {
    const data = { appName: cfg.appName, version: cfg.versionName, links: [] };
    if (cfg.customLinkUrl) data.links.push({ label: cfg.customLinkLabel || "Ozel Link", url: cfg.customLinkUrl });
    if (cfg.privacyUrl) data.links.push({ label: "Gizlilik Politikasi", url: cfg.privacyUrl });
    if (cfg.appAdsUrl) data.links.push({ label: "app-ads.txt / Gelistirici", url: cfg.appAdsUrl });

    const js = `/* APKForge In-App Links Widget */
(function(){
  if (window.__apkforgeLinksInit) return;
  window.__apkforgeLinksInit = true;
  const CFG = ${JSON.stringify(data)};
  function mount(){
    if (!document.body || !CFG.links.length) return;
    const btn = document.createElement("button");
    btn.type = "button"; btn.textContent = "i";
    btn.setAttribute("aria-label", "Uygulama Bilgisi ve Linkler");
    Object.assign(btn.style, {
      position:"fixed", right:"12px", top:"12px", zIndex:"2147483646",
      width:"32px", height:"32px", borderRadius:"9999px",
      border:"1px solid rgba(255,255,255,0.28)", background:"rgba(17,24,39,0.78)",
      color:"#fff", fontFamily:"system-ui,sans-serif", fontWeight:"700", fontSize:"14px",
      cursor:"pointer", backdropFilter:"blur(6px)", boxShadow:"0 2px 8px rgba(0,0,0,0.28)"
    });
    const overlay = document.createElement("div");
    Object.assign(overlay.style, {
      position:"fixed", inset:"0", zIndex:"2147483647", background:"rgba(0,0,0,0.55)",
      display:"none", alignItems:"center", justifyContent:"center", padding:"16px"
    });
    const card = document.createElement("div");
    Object.assign(card.style, {
      width:"100%", maxWidth:"340px", borderRadius:"16px", background:"#111827", color:"#F9FAFB",
      padding:"18px", fontFamily:"system-ui,sans-serif", boxShadow:"0 12px 32px rgba(0,0,0,0.45)",
      border:"1px solid rgba(255,255,255,0.12)"
    });
    const title = document.createElement("div");
    title.style.fontWeight = "700"; title.style.fontSize = "16px";
    title.textContent = CFG.appName + " v" + CFG.version;
    card.appendChild(title);
    const list = document.createElement("div");
    Object.assign(list.style, { marginTop:"12px", display:"flex", flexDirection:"column", gap:"8px" });
    CFG.links.forEach(function(item){
      const a = document.createElement("a");
      a.href = item.url; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.textContent = item.label + "  ↗";
      Object.assign(a.style, {
        display:"block", padding:"10px 12px", borderRadius:"10px", background:"#1F2937",
        color:"#60A5FA", textDecoration:"none", fontSize:"14px", fontWeight:"600",
        border:"1px solid rgba(255,255,255,0.08)"
      });
      list.appendChild(a);
    });
    card.appendChild(list);
    const closeBtn = document.createElement("button");
    closeBtn.type = "button"; closeBtn.textContent = "Kapat";
    Object.assign(closeBtn.style, {
      marginTop:"14px", width:"100%", padding:"10px", borderRadius:"10px",
      border:"none", background:"#374151", color:"#fff", fontWeight:"600", cursor:"pointer"
    });
    closeBtn.onclick = function(){ overlay.style.display = "none"; };
    overlay.onclick = function(e){ if (e.target === overlay) overlay.style.display = "none"; };
    btn.onclick = function(){ overlay.style.display = "flex"; };
    card.appendChild(closeBtn);
    overlay.appendChild(card);
    document.body.appendChild(btn);
    document.body.appendChild(overlay);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
`;
    fs.writeFileSync(path.join(webDir, "apkforge-links.js"), js, "utf8");
    scripts.push("apkforge-links.js");
    ok("Uygulama ici link widget'i eklendi");
  }

  if (cfg.fullscreen === "1" || cfg.orientation === "landscape") {
    let html = fs.readFileSync(indexHtml, "utf8");
    if (/name=["']viewport["']/i.test(html) && !/viewport-fit=cover/i.test(html)) {
      html = html.replace(/(<meta[^>]*name=["']viewport["'][^>]*content=["'][^"']*)(["'])/i, "$1, viewport-fit=cover$2");
      fs.writeFileSync(indexHtml, html, "utf8");
    }
  }

  if (scripts.length) {
    let html = fs.readFileSync(indexHtml, "utf8");
    for (const s of scripts) {
      const tag = `<script defer src="./${s}"></script>`;
      if (!html.includes(s)) {
        html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `  ${tag}\n</body>`) : html + `\n${tag}\n`;
      }
    }
    fs.writeFileSync(indexHtml, html, "utf8");
  }
}

function applyAndroidMetadataAndSigning(gdir, cfg, isCap) {
  const escXml = (s) =>
    String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "\\'");

  const valDir = path.join(gdir, "app", "src", "main", "res", "values");
  fs.mkdirSync(valDir, { recursive: true });
  const stringsPath = path.join(valDir, "strings.xml");
  if (fs.existsSync(stringsPath)) {
    let sxml = fs.readFileSync(stringsPath, "utf8");
    const nv = escXml(cfg.appName);
    for (const key of ["app_name", "title_activity_main"]) {
      const re = new RegExp(`(<string\\s+name="${key}"[^>]*>)[\\s\\S]*?(<\\/string>)`);
      if (re.test(sxml)) sxml = sxml.replace(re, `$1${nv}$2`);
    }
    fs.writeFileSync(stringsPath, sxml, "utf8");
  }

  fs.writeFileSync(
    path.join(valDir, "apkforge_links.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="apkforge_privacy_policy_url" translatable="false">${escXml(cfg.privacyUrl)}</string>
    <string name="apkforge_app_ads_url" translatable="false">${escXml(cfg.appAdsUrl)}</string>
    <string name="apkforge_custom_link_label" translatable="false">${escXml(cfg.customLinkLabel)}</string>
    <string name="apkforge_custom_link_url" translatable="false">${escXml(cfg.customLinkUrl)}</string>
    <string name="apkforge_admob_app_id" translatable="false">${escXml(cfg.admobAppId)}</string>
    <string name="apkforge_admob_banner_id" translatable="false">${escXml(cfg.admobBannerId)}</string>
</resources>\n`,
    "utf8"
  );

  const mfPath = path.join(gdir, "app", "src", "main", "AndroidManifest.xml");
  if (fs.existsSync(mfPath)) {
    let mf = fs.readFileSync(mfPath, "utf8");
    const ensurePerm = (p) => {
      if (!mf.includes(p)) mf = mf.replace(/(<manifest[^>]*>)/, `$1\n    <uses-permission android:name="${p}" />`);
    };
    ensurePerm("android.permission.INTERNET");
    ensurePerm("android.permission.ACCESS_NETWORK_STATE");
    if (cfg.admobAppId) ensurePerm("com.google.android.gms.permission.AD_ID");
    if (cfg.cleartext === "1" && !mf.includes("android:usesCleartextTraffic")) {
      mf = mf.replace(/<application\b/, `<application android:usesCleartextTraffic="true"`);
    }
    const upsertMeta = (name, val) => {
      if (!val) return;
      const safe = String(val).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
      const re = new RegExp(`<meta-data[^>]*android:name="${name.replace(/\./g, "\\.")}"[^>]*\\/?>`, "g");
      const tag = `<meta-data android:name="${name}" android:value="${safe}" />`;
      mf = re.test(mf) ? mf.replace(re, tag) : mf.replace(/<\/application>/, `        ${tag}\n    </application>`);
    };
    upsertMeta("com.google.android.gms.ads.APPLICATION_ID", cfg.admobAppId);
    upsertMeta("apkforge.privacy_policy_url", cfg.privacyUrl);
    upsertMeta("apkforge.app_ads_url", cfg.appAdsUrl);
    upsertMeta("apkforge.custom_link_url", cfg.customLinkUrl);
    upsertMeta("apkforge.custom_link_label", cfg.customLinkLabel);

    const orientMap = { landscape: "sensorLandscape", portrait: "portrait", unspecified: "unspecified" };
    const orientVal = orientMap[cfg.orientation] || "unspecified";
    mf = mf.replace(/<activity\b[\s\S]*?<\/activity>/g, (block) => {
      if (!block.includes("android.intent.action.MAIN") && !block.includes("MainActivity")) return block;
      return block.replace(/<activity\b([^>]*)>/, (openTag, attrs) => {
        if (/android:screenOrientation\s*=/.test(attrs)) {
          return `<activity${attrs.replace(/android:screenOrientation\s*=\s*"[^"]*"/, `android:screenOrientation="${orientVal}"`)}>`;
        }
        return `<activity android:screenOrientation="${orientVal}"${attrs}>`;
      });
    });

    fs.writeFileSync(mfPath, mf, "utf8");
  }

  const stylesPath = path.join(valDir, "styles.xml");
  if (fs.existsSync(stylesPath)) {
    let st = fs.readFileSync(stylesPath, "utf8");
    st = st.replace(/\n?\s*<!-- APKFORGE_FS_START -->[\s\S]*?<!-- APKFORGE_FS_END -->/g, "");
    if (cfg.fullscreen === "1") {
      const fsItems = `\n        <!-- APKFORGE_FS_START -->\n        <item name="android:windowFullscreen">true</item>\n        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>\n        <!-- APKFORGE_FS_END -->`;
      if (/<style\s+name="AppTheme\.NoActionBar"[^>]*>/.test(st)) {
        st = st.replace(/(<style\s+name="AppTheme\.NoActionBar"[^>]*>)/, `$1${fsItems}`);
      } else if (/<style\s+name="AppTheme"[^>]*>/.test(st)) {
        st = st.replace(/(<style\s+name="AppTheme"[^>]*>)/, `$1${fsItems}`);
      }
    }
    fs.writeFileSync(stylesPath, st, "utf8");
  }

  let ks = null;
  if (cfg.buildType === "release") {
    ensureDefaultKeystore();
    if (fs.existsSync(DEFAULT_KS_JSON)) ks = JSON.parse(fs.readFileSync(DEFAULT_KS_JSON, "utf8"));
  }

  const gGroovy = path.join(gdir, "app", "build.gradle");
  const gKts = path.join(gdir, "app", "build.gradle.kts");
  if (fs.existsSync(gGroovy)) {
    let bg = fs.readFileSync(gGroovy, "utf8");
    bg = bg.replace(/applicationId\s+["'][^"']+["']/, `applicationId "${cfg.appId}"`);
    bg = bg.replace(/versionCode\s+\d+/, `versionCode ${cfg.versionCode}`);
    bg = bg.replace(/versionName\s+["'][^"']+["']/, `versionName "${cfg.versionName}"`);
    if (!isCap && cfg.admobAppId && !bg.includes("play-services-ads")) {
      bg = bg.replace(/dependencies\s*\{/, `dependencies {\n    implementation "com.google.android.gms:play-services-ads:23.6.0"`);
    }
    bg = bg.replace(/\n\/\/ APKFORGE_SIGNING_START[\s\S]*?\/\/ APKFORGE_SIGNING_END\n?/g, "\n");
    if (ks) {
      bg += `\n// APKFORGE_SIGNING_START\nandroid {\n    signingConfigs {\n        apkforgeRelease {\n            storeFile file(${JSON.stringify(ks.path.replace(/\\/g, "/"))})\n            storePassword ${JSON.stringify(ks.pass)}\n            keyAlias ${JSON.stringify(ks.alias)}\n            keyPassword ${JSON.stringify(ks.pass)}\n        }\n    }\n    buildTypes {\n        release {\n            signingConfig signingConfigs.apkforgeRelease\n        }\n    }\n}\n// APKFORGE_SIGNING_END\n`;
    }
    fs.writeFileSync(gGroovy, bg, "utf8");
  } else if (fs.existsSync(gKts)) {
    let bg = fs.readFileSync(gKts, "utf8");
    bg = bg.replace(/applicationId\s*=\s*"[^"]+"/, `applicationId = "${cfg.appId}"`);
    bg = bg.replace(/versionCode\s*=\s*\d+/, `versionCode = ${cfg.versionCode}`);
    bg = bg.replace(/versionName\s*=\s*"[^"]+"/, `versionName = "${cfg.versionName}"`);
    if (!isCap && cfg.admobAppId && !bg.includes("play-services-ads")) {
      bg = bg.replace(/dependencies\s*\{/, `dependencies {\n    implementation("com.google.android.gms:play-services-ads:23.6.0")`);
    }
    bg = bg.replace(/\n\/\/ APKFORGE_SIGNING_START[\s\S]*?\/\/ APKFORGE_SIGNING_END\n?/g, "\n");
    if (ks) {
      bg += `\n// APKFORGE_SIGNING_START\nandroid {\n    signingConfigs {\n        create("apkforgeRelease") {\n            storeFile = file(${JSON.stringify(ks.path.replace(/\\/g, "/"))})\n            storePassword = ${JSON.stringify(ks.pass)}\n            keyAlias = ${JSON.stringify(ks.alias)}\n            keyPassword = ${JSON.stringify(ks.pass)}\n        }\n    }\n    buildTypes {\n        getByName("release") {\n            signingConfig = signingConfigs.getByName("apkforgeRelease")\n        }\n    }\n}\n// APKFORGE_SIGNING_END\n`;
    }
    fs.writeFileSync(gKts, bg, "utf8");
  }
  ok("AndroidManifest, surum ve imza ayarlari islendi.");
}

// ──────────────────────────────────────────────
// Proje Import & Derleme
// ──────────────────────────────────────────────
function detectWebDir(dir) {
  for (const d of ["dist", "build", "www", "out", "public", path.join("dist", "spa"), path.join("build", "web"), path.join(".output", "public"), "docs"]) {
    if (fs.existsSync(path.join(dir, d, "index.html"))) return d;
  }
  return null;
}

function copyDirFiltered(src, dest, skipNames) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (skipNames.has(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirFiltered(s, d, skipNames);
    else fs.copyFileSync(s, d);
  }
}

function prepareStaticHtmlProject(dir, name) {
  info("Statik HTML/CSS/JS projesi Capacitor paketine donusturuluyor...");
  const www = path.join(dir, "www");
  fs.mkdirSync(www, { recursive: true });
  let srcRoot = dir;
  if (!fs.existsSync(path.join(dir, "index.html"))) {
    for (const sub of ["public", "docs", "src", "dist", "build"]) {
      if (fs.existsSync(path.join(dir, sub, "index.html"))) {
        srcRoot = path.join(dir, sub);
        break;
      }
    }
  }
  const skip = new Set([".git", "www", "android", "node_modules", ".apkforge.json", "package.json", "package-lock.json", "capacitor.config.json", "capacitor.config.ts", "capacitor.config.js"]);
  copyDirFiltered(srcRoot, www, srcRoot === dir ? skip : new Set());

  if (!fs.existsSync(path.join(dir, "package.json"))) {
    const pkgName = name.toLowerCase().replace(/[^a-z0-9-]/g, "") || "apkforge-app";
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: pkgName, version: "1.0.0", private: true }, null, 2) + "\n", "utf8");
  }
  ok("Statik dosyalar www/ klasorune hazirlandi.");
}

function findApkFile(rootDir, isRelease) {
  const results = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".apk")) results.push(p);
    }
  };
  if (fs.existsSync(rootDir)) walk(rootDir);
  const targetSeg = isRelease ? `${path.sep}release${path.sep}` : `${path.sep}debug${path.sep}`;
  return results.find((p) => p.includes(targetSeg) && !p.endsWith("-unsigned.apk")) || results.find((p) => p.includes(targetSeg)) || results[0];
}

function resolveProjectSource(raw, gitPull = true) {
  const expanded = raw.replace(/^~(?=$|[\\/])/, HOME);
  if (fs.existsSync(expanded) && fs.statSync(expanded).isDirectory()) {
    const name = path.basename(path.resolve(expanded));
    const dir = path.join(PROJ, name);
    if (path.resolve(expanded) !== path.resolve(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
      copyDirFiltered(expanded, dir, new Set(["node_modules", "android"]));
      ok(`Yerel proje aktarildi: ${dir}`);
    } else if (gitPull && fs.existsSync(path.join(dir, ".git"))) {
      const gitExe = findExe(IS_WIN ? "git.exe" : "git", [path.join(PORTABLE_GIT, "cmd", "git.exe")]);
      if (gitExe) {
        info("Git repo guncelleniyor...");
        spawnSync(gitExe, ["-C", dir, "pull", "--ff-only"], { env: getToolEnv(), encoding: "utf8" });
      }
    }
    return dir;
  }

  let url = raw.replace(/\/+$/, "");
  let branch = "";
  const treeMatch = url.match(/^(https:\/\/github\.com\/[^/]+\/[^/]+)\/tree\/([^/]+)$/);
  if (treeMatch) {
    url = treeMatch[1];
    branch = treeMatch[2];
  }
  url = url.replace(/\.git$/, "");
  if (/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(url)) url = `https://github.com/${url}`;
  if (!/^https:\/\/github\.com\/[^/]+\/[^/]+$/.test(url)) {
    throw new Error("Gecersiz GitHub linki veya klasor yolu.");
  }

  const name = url.split("/").pop();
  const dir = path.join(PROJ, name);
  const gitExe = findExe(IS_WIN ? "git.exe" : "git", [path.join(PORTABLE_GIT, "cmd", "git.exe")]);
  if (!gitExe) throw new Error("Git kurulu degil. Once kurulumu baslatin.");

  if (fs.existsSync(path.join(dir, ".git"))) {
    if (gitPull) {
      info("Proje zaten var, guncelleniyor...");
      spawnSync(gitExe, ["-C", dir, "pull", "--ff-only"], { env: getToolEnv(), encoding: "utf8" });
    }
  } else {
    info(`Repo indiriliyor: ${url}`);
    const args = ["clone", "--depth", "1"];
    if (branch) args.push("-b", branch);
    args.push(url, dir);
    const r = spawnSync(gitExe, args, { env: getToolEnv(), encoding: "utf8" });
    if (r.status !== 0 || !fs.existsSync(dir)) {
      throw new Error(`Repo indirilemedi: ${r.stderr || r.stdout}`);
    }
  }
  ok(`Proje hazir: ${dir}`);
  return dir;
}

async function runBuildFromWeb(payload) {
  const dir = resolveProjectSource(payload.source, payload.gitPull !== false);
  const name = path.basename(dir);
  const logFile = path.join(LOGS, `${name}.log`);
  fs.writeFileSync(logFile, "", "utf8");

  let defId = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!defId || /^[0-9]/.test(defId)) defId = "app" + defId;
  defId = `com.apkforge.${defId}`;

  const cfg = {
    appName: payload.appName || name,
    appId: payload.appId || defId,
    versionName: payload.versionName || "1.0.0",
    versionCode: String(payload.versionCode || "1"),
    buildType: payload.buildType === "release" ? "release" : "debug",
    orientation: ["portrait", "landscape", "unspecified"].includes(payload.orientation) ? payload.orientation : "unspecified",
    fullscreen: payload.fullscreen === "1" ? "1" : "0",
    iconPath: payload.iconPath !== undefined ? payload.iconPath : autoDetectIcon(dir),
    iconBg: /^#[0-9A-Fa-f]{6}$/.test(payload.iconBg || "") ? payload.iconBg : "#FFFFFF",
    admobAppId: payload.admobAppId || "",
    admobBannerId: payload.admobBannerId || "",
    admobInterstitialId: payload.admobInterstitialId || "",
    privacyUrl: payload.privacyUrl || "",
    appAdsUrl: payload.appAdsUrl || "",
    customLinkLabel: payload.customLinkLabel || "",
    customLinkUrl: payload.customLinkUrl || "",
    showInAppLinks: payload.showInAppLinks === "0" ? "0" : "1",
    cleartext: "1",
  };
  fs.writeFileSync(path.join(dir, ".apkforge.json"), JSON.stringify(cfg, null, 2) + "\n", "utf8");

  const npmCmd = IS_WIN ? "npm.cmd" : "npm";
  const npxCmd = IS_WIN ? "npx.cmd" : "npx";
  let gdir = dir;
  let isCap = false;

  const hasGradlew = fs.existsSync(path.join(dir, IS_WIN ? "gradlew.bat" : "gradlew"));
  const hasPkg = fs.existsSync(path.join(dir, "package.json"));

  if (hasGradlew && !hasPkg) {
    gdir = dir;
  } else {
    if (!hasPkg) {
      const hasHtml = ["index.html", "public/index.html", "docs/index.html", "src/index.html"].some((f) => fs.existsSync(path.join(dir, f)));
      if (!hasHtml) {
        err("Desteklenmeyen proje (package.json, index.html veya gradlew bulunamadi).");
        return { ok: false };
      }
      prepareStaticHtmlProject(dir, name);
    }

    isCap = true;
    if (!(await execStreamed("npm install", npmCmd, ["install", "--legacy-peer-deps"], dir, logFile))) return { ok: false };
    if (!(await execStreamed("Capacitor 7 kurulumu", npmCmd, ["install", "--legacy-peer-deps", "@capacitor/core@7", "@capacitor/android@7"], dir, logFile))) return { ok: false };
    if (!(await execStreamed("Capacitor CLI", npmCmd, ["install", "--legacy-peer-deps", "-D", "@capacitor/cli@7"], dir, logFile))) return { ok: false };

    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    if ((cfg.admobAppId || cfg.admobBannerId || cfg.admobInterstitialId) && !(pkg.dependencies && pkg.dependencies["@capacitor-community/admob"])) {
      if (!(await execStreamed("AdMob Capacitor eklentisi kurulumu", npmCmd, ["install", "--legacy-peer-deps", "@capacitor-community/admob@7"], dir, logFile))) return { ok: false };
    }

    if (fs.existsSync(path.join(dir, "capacitor.config.ts"))) {
      if (!(await execStreamed("TypeScript 5.9.3", npmCmd, ["install", "--legacy-peer-deps", "-D", "typescript@5.9.3"], dir, logFile))) return { ok: false };
    }

    if (pkg.scripts && pkg.scripts.build) {
      if (!(await execStreamed("Web build (npm run build)", npmCmd, ["run", "build"], dir, logFile))) return { ok: false };
    }

    let wd = null;
    if (fs.existsSync(path.join(dir, "capacitor.config.json"))) {
      try { wd = JSON.parse(fs.readFileSync(path.join(dir, "capacitor.config.json"), "utf8")).webDir; } catch {}
    }
    if (!wd || !fs.existsSync(path.join(dir, wd))) wd = detectWebDir(dir);
    if (!wd) {
      if (fs.existsSync(path.join(dir, "index.html"))) {
        prepareStaticHtmlProject(dir, name);
        wd = "www";
      } else {
        err("Web cikti klasoru (index.html) bulunamadi.");
        return { ok: false };
      }
    }

    if (!fs.existsSync(path.join(dir, "capacitor.config.ts")) && !fs.existsSync(path.join(dir, "capacitor.config.js"))) {
      const capJsonPath = path.join(dir, "capacitor.config.json");
      let capCfg = {};
      if (fs.existsSync(capJsonPath)) {
        try { capCfg = JSON.parse(fs.readFileSync(capJsonPath, "utf8")); } catch {}
      }
      capCfg.appId = cfg.appId;
      capCfg.appName = cfg.appName;
      capCfg.webDir = wd.replace(/\\/g, "/");
      fs.writeFileSync(capJsonPath, JSON.stringify(capCfg, null, 2) + "\n", "utf8");
      ok(`capacitor.config.json guncellendi (webDir=${capCfg.webDir})`);
    }

    const absWebDir = path.join(dir, wd);
    generateAppAdsTxt(cfg.admobAppId, absWebDir, name);
    injectWebExtras(dir, absWebDir, cfg);

    if (fs.existsSync(path.join(dir, "android"))) {
      if (!(await execStreamed("Capacitor sync", npxCmd, ["cap", "sync", "android"], dir, logFile))) return { ok: false };
    } else {
      if (!(await execStreamed("Android projesi olusturuluyor", npxCmd, ["cap", "add", "android"], dir, logFile))) return { ok: false };
    }
    gdir = path.join(dir, "android");
  }

  const gradlewExe = path.join(gdir, IS_WIN ? "gradlew.bat" : "gradlew");
  if (!fs.existsSync(gradlewExe)) {
    err(`gradlew bulunamadi: ${gradlewExe}`);
    return { ok: false };
  }
  if (!IS_WIN) fs.chmodSync(gradlewExe, 0o755);

  if (!isCap) generateAppAdsTxt(cfg.admobAppId, null, name);
  await applyIcon(gdir, cfg.iconPath, cfg.iconBg);
  applyAndroidMetadataAndSigning(gdir, cfg, isCap);

  fs.writeFileSync(path.join(gdir, "local.properties"), `sdk.dir=${sdkDir().replace(/\\/g, "/")}\n`, "utf8");
  const gp = path.join(gdir, "gradle.properties");
  const gpTxt = fs.existsSync(gp) ? fs.readFileSync(gp, "utf8") : "";
  if (!gpTxt.includes("org.gradle.jvmargs")) {
    fs.appendFileSync(gp, `\norg.gradle.jvmargs=${IS_TERMUX ? "-Xmx1536m" : "-Xmx2048m"} -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8\n`, "utf8");
  }
  if (IS_TERMUX && !gpTxt.includes("aapt2FromMavenOverride")) {
    fs.appendFileSync(gp, `android.aapt2FromMavenOverride=${PREFIX}/bin/aapt2\n`, "utf8");
  }

  const task = cfg.buildType === "release" ? "assembleRelease" : "assembleDebug";
  const okGradle = await execStreamed(`Gradle build (${task})`, gradlewExe, ["--no-daemon", task], gdir, logFile, false);
  if (!okGradle) return { ok: false };

  const apk = findApkFile(path.join(gdir, "app", "build", "outputs", "apk"), cfg.buildType === "release");
  if (!apk || !fs.existsSync(apk)) {
    err("APK cikti dosyasi bulunamadi");
    return { ok: false };
  }

  const suffix = cfg.buildType === "release" ? "release" : "debug";
  const outName = `${name}-${suffix}.apk`;
  const outApk = path.join(OUT, outName);
  fs.copyFileSync(apk, outApk);

  const dlDir = IS_TERMUX ? path.join(HOME, "storage", "downloads") : path.join(HOME, "Downloads");
  if (fs.existsSync(dlDir)) {
    try {
      fs.copyFileSync(apk, path.join(dlDir, outName));
      ok(`Indirilenler klasorune kopyalandi: ${path.join(dlDir, outName)}`);
    } catch {}
  }

  const sizeMb = (fs.statSync(outApk).size / 1048576).toFixed(2);
  ok(`APK HAZIR: ${outName} (${sizeMb} MB)`);
  return { ok: true, apkName: outName };
}

// ──────────────────────────────────────────────
// Web Studio HTTP Sunucusu
// ──────────────────────────────────────────────
function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) return net.address;
    }
  }
  return "127.0.0.1";
}

function listOutFiles() {
  if (!fs.existsSync(OUT)) return [];
  return fs
    .readdirSync(OUT)
    .filter((f) => f.endsWith(".apk") || f.endsWith("-app-ads.txt"))
    .map((f) => {
      const st = fs.statSync(path.join(OUT, f));
      const isApk = f.endsWith(".apk");
      const kind = isApk ? (/-release\.apk$/i.test(f) ? "release" : "debug") : "app-ads";
      return {
        name: f,
        isApk,
        kind,
        size: st.size,
        sizeText: isApk ? `${(st.size / 1048576).toFixed(2)} MB` : `${st.size} B`,
        mtime: st.mtimeMs,
        dateText: st.mtime.toLocaleString("tr-TR"),
      };
    })
    .sort((a, b) => b.mtime - a.mtime);
}

function listProjects() {
  if (!fs.existsSync(PROJ)) return [];
  return fs
    .readdirSync(PROJ, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const dir = path.join(PROJ, d.name);
      const cfgPath = path.join(dir, ".apkforge.json");
      let config = {};
      if (fs.existsSync(cfgPath)) {
        try { config = JSON.parse(fs.readFileSync(cfgPath, "utf8")); } catch {}
      }
      return { name: d.name, dir, config };
    });
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > maxBytes) {
        reject(new Error("Istek boyutu cok buyuk"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Gecersiz JSON"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function startWebStudio(preferredPort = 8090) {
  return new Promise((resolve, reject) => {
    let activePort = preferredPort;

    const server = http.createServer(async (req, res) => {
      const reqUrl = new URL(req.url || "/", "http://localhost");
      const pathname = decodeURIComponent(reqUrl.pathname);

      try {
        if (req.method === "GET" && pathname === "/") {
          const localUrl = `http://localhost:${activePort}`;
          const lanUrl = `http://${getLanIp()}:${activePort}`;
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          return res.end(renderStudioHtml({ localUrl, lanUrl, outDir: OUT, isTermux: IS_TERMUX }));
        }

        if (req.method === "GET" && pathname === "/api/events") {
          res.writeHead(200, {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
          });
          res.write(`event: state\ndata: ${JSON.stringify({ job: currentJob })}\n\n`);
          sseClients.add(res);
          req.on("close", () => sseClients.delete(res));
          return;
        }

        if (req.method === "GET" && pathname === "/api/status") {
          const envChecks = getEnvChecks();
          const missing = envChecks.filter((x) => !x.ok).map((x) => x.name);
          return sendJson(res, 200, {
            isWin: IS_WIN,
            isTermux: IS_TERMUX,
            outDir: OUT,
            projDir: PROJ,
            localUrl: `http://localhost:${activePort}`,
            lanUrl: `http://${getLanIp()}:${activePort}`,
            envChecks,
            missing,
            ready: missing.length === 0,
            keystore: getKeystoreInfo(),
            job: currentJob,
          });
        }

        if (req.method === "POST" && pathname === "/api/setup") {
          const id = startJob("setup", "Android APK Kurulumu", () => setupEnv());
          if (!id) return sendJson(res, 409, { ok: false, error: "Su anda baska bir islem calisiyor" });
          return sendJson(res, 202, { ok: true, id });
        }

        if (req.method === "POST" && pathname === "/api/keystore") {
          const body = await readJsonBody(req);
          if (body.action === "reset") {
            fs.rmSync(DEFAULT_KS, { force: true });
            fs.rmSync(DEFAULT_KS_JSON, { force: true });
          }
          const created = ensureDefaultKeystore();
          return sendJson(res, 200, { ok: created, keystore: getKeystoreInfo() });
        }

        if (req.method === "POST" && pathname === "/api/upload-icon") {
          const body = await readJsonBody(req);
          const m = String(body.dataUrl || "").match(/^data:image\/(png|jpeg|jpg|webp|gif|bmp);base64,(.+)$/i);
          if (!m) return sendJson(res, 400, { ok: false, error: "Gecerli resim dosyasi degil" });
          const ext = m[1].toLowerCase() === "jpeg" ? "jpg" : m[1].toLowerCase();
          const safeBase = path.basename(String(body.filename || "icon")).replace(/[^a-zA-Z0-9._-]/g, "_");
          const outFile = path.join(UPLOADED_ICONS, `${Date.now()}-${safeBase}.${ext}`);
          fs.writeFileSync(outFile, Buffer.from(m[2], "base64"));
          return sendJson(res, 200, { ok: true, path: outFile });
        }

        if (req.method === "GET" && pathname === "/api/icon-preview") {
          const p = reqUrl.searchParams.get("path") || "";
          const resolved = path.resolve(p.replace(/^~(?=$|[\\/])/, HOME));
          const allowed =
            resolved.startsWith(path.resolve(BASE) + path.sep) &&
            /\.(png|jpe?g|webp|gif|bmp)$/i.test(resolved) &&
            fs.existsSync(resolved);
          if (!allowed) {
            res.writeHead(404);
            return res.end();
          }
          const ext = path.extname(resolved).toLowerCase();
          const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
          res.writeHead(200, { "Content-Type": mime });
          return fs.createReadStream(resolved).pipe(res);
        }

        if (req.method === "GET" && pathname === "/api/projects") {
          return sendJson(res, 200, { projects: listProjects() });
        }

        if (req.method === "DELETE" && pathname.startsWith("/api/projects/")) {
          const pname = path.basename(pathname.slice("/api/projects/".length));
          const full = path.resolve(PROJ, pname);
          if (!full.startsWith(path.resolve(PROJ) + path.sep) || !fs.existsSync(full)) {
            return sendJson(res, 404, { ok: false });
          }
          fs.rmSync(full, { recursive: true, force: true });
          return sendJson(res, 200, { ok: true });
        }

        if (req.method === "POST" && pathname === "/api/build") {
          const body = await readJsonBody(req);
          if (!body.source || !String(body.source).trim()) {
            return sendJson(res, 400, { ok: false, error: "Kaynak link veya klasor gerekli" });
          }
          if (body.appId && !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(body.appId)) {
            return sendJson(res, 400, { ok: false, error: "Gecersiz Paket ID (ornek: com.apkforge.app)" });
          }
          const title = `APK Derleme: ${body.appName || path.basename(String(body.source).replace(/\/+$/, ""))}`;
          const id = startJob("build", title, () => runBuildFromWeb(body));
          if (!id) return sendJson(res, 409, { ok: false, error: "Su anda baska bir islem calisiyor" });
          return sendJson(res, 202, { ok: true, id });
        }

        if (req.method === "GET" && pathname === "/api/apks") {
          return sendJson(res, 200, { outDir: OUT, files: listOutFiles() });
        }

        if (req.method === "GET" && pathname.startsWith("/download/")) {
          const fname = path.basename(pathname.slice("/download/".length));
          const full = path.resolve(OUT, fname);
          if (!full.startsWith(path.resolve(OUT) + path.sep) || !fs.existsSync(full)) {
            res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            return res.end("Dosya bulunamadi");
          }
          const st = fs.statSync(full);
          const ctype = fname.endsWith(".apk") ? "application/vnd.android.package-archive" : "text/plain; charset=utf-8";
          res.writeHead(200, {
            "Content-Type": ctype,
            "Content-Length": st.size,
            "Content-Disposition": `attachment; filename="${fname.replace(/"/g, "")}"`,
          });
          return fs.createReadStream(full).pipe(res);
        }

        if (req.method === "POST" && pathname.endsWith("/install-adb") && pathname.startsWith("/api/apks/")) {
          const fname = path.basename(pathname.slice("/api/apks/".length, -"/install-adb".length));
          const full = path.resolve(OUT, fname);
          if (!full.startsWith(path.resolve(OUT) + path.sep) || !fs.existsSync(full)) {
            return sendJson(res, 404, { ok: false, error: "APK bulunamadi" });
          }
          if (IS_TERMUX) {
            spawn("termux-open", [full], { detached: true, stdio: "ignore" }).unref();
            return sendJson(res, 200, { ok: true });
          }
          const adb = path.join(sdkDir(), "platform-tools", IS_WIN ? "adb.exe" : "adb");
          if (!fs.existsSync(adb)) return sendJson(res, 400, { ok: false, error: "adb bulunamadi" });
          const r = spawnSync(adb, ["install", "-r", full], { env: getToolEnv(), encoding: "utf8" });
          return sendJson(res, r.status === 0 ? 200 : 500, { ok: r.status === 0, error: r.stderr || r.stdout });
        }

        if (req.method === "DELETE" && pathname.startsWith("/api/apks/")) {
          const fname = path.basename(pathname.slice("/api/apks/".length));
          const full = path.resolve(OUT, fname);
          if (!full.startsWith(path.resolve(OUT) + path.sep) || !fs.existsSync(full)) {
            return sendJson(res, 404, { ok: false });
          }
          fs.unlinkSync(full);
          return sendJson(res, 200, { ok: true });
        }

        if (req.method === "POST" && pathname === "/api/open-out-dir") {
          if (IS_WIN) spawn("explorer.exe", [OUT], { detached: true, stdio: "ignore" }).unref();
          return sendJson(res, 200, { ok: true });
        }

        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Bulunamadi");
      } catch (e) {
        sendJson(res, 500, { ok: false, error: e.message });
      }
    });

    const tryListen = (p) => {
      server.once("error", (e) => {
        if (e.code === "EADDRINUSE" && p < preferredPort + 20) tryListen(p + 1);
        else reject(e);
      });
      server.listen(p, "0.0.0.0", () => {
        activePort = p;
        resolve({ server, port: p });
      });
    };
    tryListen(preferredPort);
  });
}

function openBrowser(url) {
  if (process.env.APKFORGE_NO_BROWSER === "1") return;
  if (IS_WIN) {
    spawn("cmd.exe", ["/d", "/s", "/c", `start "" "${url}"`], {
      windowsVerbatimArguments: true,
      detached: true,
      stdio: "ignore",
    }).unref();
  } else if (IS_TERMUX) {
    const opener = findExe("termux-open-url") || findExe("termux-open");
    if (opener) spawn(opener, [url], { detached: true, stdio: "ignore" }).unref();
  }
}

async function main() {
  const arg = process.argv[2];
  if (arg === "--setup") {
    const res = await setupEnv();
    process.exit(res.ok ? 0 : 1);
  }
  if (arg === "--doctor") {
    for (const c of getEnvChecks()) {
      console.log(`${c.ok ? "✔" : "✘"} ${c.name} ${c.detail ? `(${c.detail})` : ""}`);
    }
    process.exit(0);
  }
  if (arg === "--help" || arg === "-h") {
    console.log("Kullanim: node apkforge.mjs [--setup | --doctor | --help]");
    console.log("Varsayilan olarak localhost Web Studio arayuzunu baslatir.");
    process.exit(0);
  }

  // Sunucuyu hemen baslat; tum kurulum, derleme ve APK indirme tarayicidan yapilir
  const { port } = await startWebStudio(8090);
  const localUrl = `http://localhost:${port}`;
  const lanUrl = `http://${getLanIp()}:${port}`;

  console.log(`${C.C}${C.B}══════════════════════════════════════════════`);
  console.log("   APK FORGE v2 — Localhost Web Studio");
  console.log(`══════════════════════════════════════════════${C.N}`);
  console.log(`${C.G}✔${C.N} Web Arayuzu : ${C.B}${localUrl}${C.N}`);
  console.log(`${C.C}▶${C.N} Wi-Fi (Tel) : ${lanUrl}`);
  console.log(`${C.C}▶${C.N} APK Klasoru : ${OUT}`);
  console.log(`${C.D}Kapatmak icin Ctrl+C basin...${C.N}`);

  openBrowser(localUrl);

  // Acilista eksik kurulum varsa otomatik olarak arka planda baslat ki kullanici UI'da canli izlesin!
  const missing = getEnvChecks().filter((x) => !x.ok);
  if (missing.length > 0 && process.env.APKFORGE_NO_AUTO_SETUP !== "1") {
    startJob("setup", "Otomatik Ilk Kurulum", () => setupEnv());
  }
}

main().catch((e) => {
  console.error(e?.stack || String(e));
  process.exit(1);
});
