// APK FORGE v2 - Localhost Web Studio UI

export function renderStudioHtml({ localUrl, lanUrl, outDir, isTermux }) {
  const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>APK FORGE Studio — Web APK Olusturucu</title>
  <style>
    :root {
      --bg:#090d16; --panel:#111827; --panel2:#1b2436; --bd:rgba(148,163,184,.18);
      --txt:#f8fafc; --muted:#94a3b8; --pri:#3b82f6; --priH:#2563eb;
      --ok:#10b981; --warn:#f59e0b; --err:#ef4444; --term:#05080f;
    }
    * { box-sizing:border-box; }
    body { margin:0; font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:radial-gradient(ellipse at top,#172554 0%,var(--bg) 52%); color:var(--txt); min-height:100vh; }
    .wrap { max-width:1120px; margin:0 auto; padding:18px 14px 64px; }
    .topbar { display:flex; flex-wrap:wrap; gap:14px; align-items:center; justify-content:space-between; background:rgba(17,24,39,.88); border:1px solid var(--bd); border-radius:18px; padding:16px 20px; backdrop-filter:blur(10px); }
    .brand h1 { margin:0; font-size:20px; display:flex; align-items:center; gap:10px; }
    .brand small { color:var(--muted); font-size:12px; display:block; margin-top:4px; word-break:break-all; }
    .env-pill { display:inline-flex; align-items:center; gap:6px; padding:5px 12px; border-radius:999px; font-size:12px; font-weight:700; }
    .env-ok { background:rgba(16,185,129,.16); color:#34d399; border:1px solid rgba(16,185,129,.35); }
    .env-warn { background:rgba(245,158,11,.16); color:#fbbf24; border:1px solid rgba(245,158,11,.35); }
    .urls { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
    .url-chip { display:inline-flex; align-items:center; gap:8px; background:var(--panel2); border:1px solid var(--bd); border-radius:999px; padding:6px 12px; font-size:12px; color:#cbd5e1; }
    .url-chip button { border:none; background:rgba(59,130,246,.22); color:#93c5fd; border-radius:999px; padding:3px 9px; font-size:11px; font-weight:600; cursor:pointer; }

    .tabs { display:flex; flex-wrap:wrap; gap:8px; margin:16px 0; }
    .tab { border:1px solid var(--bd); background:var(--panel); color:var(--muted); padding:10px 16px; border-radius:12px; font-size:14px; font-weight:600; cursor:pointer; transition:.15s; }
    .tab:hover { color:var(--txt); background:var(--panel2); }
    .tab.active { background:var(--pri); color:#fff; border-color:var(--pri); }

    .grid-2 { display:grid; grid-template-columns:1.25fr 0.95fr; gap:16px; align-items:start; }
    @media (max-width:900px) { .grid-2 { grid-template-columns:1fr; } }

    .card { background:var(--panel); border:1px solid var(--bd); border-radius:16px; padding:18px; }
    .card h2 { margin:0 0 14px; font-size:16px; display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .section-title { font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:.6px; color:#60a5fa; margin:18px 0 10px; border-top:1px solid var(--bd); padding-top:14px; }
    .section-title:first-child { border-top:none; margin-top:0; padding-top:0; }

    .row { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
    @media (max-width:560px) { .row { grid-template-columns:1fr; } }
    .field { margin-bottom:11px; }
    .field label { display:flex; align-items:center; justify-content:space-between; font-size:12px; color:#cbd5e1; margin-bottom:5px; font-weight:600; }
    .field input, .field select { width:100%; background:#0b1220; border:1px solid var(--bd); color:var(--txt); border-radius:10px; padding:9px 11px; font-size:13px; outline:none; }
    .field input:focus, .field select:focus { border-color:var(--pri); }
    .mini-btn { border:1px solid var(--bd); background:var(--panel2); color:#93c5fd; border-radius:7px; padding:2px 8px; font-size:11px; cursor:pointer; font-weight:600; }
    .mini-btn:hover { background:#27344c; }

    .icon-box { display:flex; align-items:center; gap:12px; background:#0b1220; border:1px dashed var(--bd); border-radius:12px; padding:10px; }
    .icon-preview { width:54px; height:54px; border-radius:12px; background:#1e293b; display:flex; align-items:center; justify-content:center; overflow:hidden; flex-shrink:0; font-size:11px; color:var(--muted); border:1px solid var(--bd); }
    .icon-preview img { width:100%; height:100%; object-fit:cover; }
    .check-row { display:flex; align-items:center; gap:8px; font-size:13px; color:#cbd5e1; margin:8px 0; cursor:pointer; }
    .check-row input { width:auto; accent-color:var(--pri); }

    .btn { border:none; border-radius:11px; padding:10px 16px; font-size:13px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:7px; text-decoration:none; transition:.15s; }
    .btn:disabled { opacity:.5; cursor:not-allowed; }
    .btn-pri { background:var(--pri); color:#fff; }
    .btn-pri:hover:not(:disabled) { background:var(--priH); }
    .btn-ok { background:var(--ok); color:#052e16; }
    .btn-sec { background:var(--panel2); color:#e2e8f0; border:1px solid var(--bd); }
    .btn-sec:hover:not(:disabled) { background:#29354d; }
    .btn-del { background:rgba(239,68,68,.15); color:#fca5a5; border:1px solid rgba(239,68,68,.3); }
    .btn-full { width:100%; padding:12px; font-size:14px; margin-top:8px; }

    .console-card { position:sticky; top:14px; }
    .console { background:var(--term); border:1px solid var(--bd); border-radius:12px; padding:12px; height:430px; overflow-y:auto; font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; line-height:1.45; white-space:pre-wrap; word-break:break-word; color:#cbd5e1; }
    .job-bar { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:10px; font-size:13px; }
    .dot { width:9px; height:9px; border-radius:50%; display:inline-block; margin-right:6px; background:var(--muted); }
    .dot.running { background:var(--warn); box-shadow:0 0 8px var(--warn); animation:pulse 1s infinite; }
    .dot.success { background:var(--ok); }
    .dot.error { background:var(--err); }
    @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.35} }

    .list-grid { display:grid; gap:10px; }
    .item-card { display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between; background:var(--panel2); border:1px solid var(--bd); border-radius:14px; padding:14px 16px; }
    .item-title { font-weight:700; font-size:15px; display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
    .item-meta { font-size:12px; color:var(--muted); margin-top:4px; }
    .badge { font-size:10px; font-weight:700; padding:3px 8px; border-radius:999px; text-transform:uppercase; }
    .b-rel { background:rgba(16,185,129,.16); color:#34d399; border:1px solid rgba(16,185,129,.35); }
    .b-dbg { background:rgba(245,158,11,.16); color:#fbbf24; border:1px solid rgba(245,158,11,.35); }
    .b-ads { background:rgba(59,130,246,.16); color:#93c5fd; border:1px solid rgba(59,130,246,.35); }
    .actions { display:flex; flex-wrap:wrap; gap:8px; }
    .hidden { display:none !important; }
    .banner-alert { background:rgba(245,158,11,.14); border:1px solid rgba(245,158,11,.35); color:#fde68a; border-radius:14px; padding:14px 16px; margin-top:14px; display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between; }
    .check-table { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:8px; margin:12px 0; }
    .chk-item { background:#0b1220; border:1px solid var(--bd); border-radius:10px; padding:10px 12px; font-size:12px; display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .toast { position:fixed; bottom:18px; right:18px; z-index:99; background:#1e293b; border:1px solid var(--bd); color:#fff; padding:10px 16px; border-radius:12px; font-size:13px; box-shadow:0 8px 24px rgba(0,0,0,.45); }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="topbar">
      <div class="brand">
        <h1>APK FORGE Web Studio <span id="envBadge" class="env-pill env-warn">Kontrol ediliyor...</span></h1>
        <small>Cikti klasoru: <code>${esc(outDir)}</code></small>
      </div>
      <div class="urls">
        <span class="url-chip">Yerel: <b>${esc(localUrl)}</b> <button onclick="copyText('${esc(localUrl)}')">Kopyala</button></span>
        <span class="url-chip">Wi-Fi (Telefon): <b>${esc(lanUrl)}</b> <button onclick="copyText('${esc(lanUrl)}')">Kopyala</button></span>
      </div>
    </div>

    <div id="setupAlert" class="banner-alert hidden">
      <div><b>Eksik Android APK kurulumlari var!</b> Ilk kurulumu (JDK, Git, Android SDK, Keystore) tek tikla tamamlayabilirsiniz.</div>
      <button class="btn btn-ok" onclick="startSetup()">Tum Kurulumlari Baslat</button>
    </div>

    <div class="tabs">
      <button class="tab active" data-tab="build" onclick="switchTab('build')">1. Yeni APK Olustur</button>
      <button class="tab" data-tab="projects" onclick="switchTab('projects')">2. Projelerim</button>
      <button class="tab" data-tab="apks" onclick="switchTab('apks')">3. APK'lar &amp; Indir</button>
      <button class="tab" data-tab="setup" onclick="switchTab('setup')">4. Kurulum &amp; Keystore</button>
    </div>

    <div class="grid-2">
      <div>
        <!-- TAB: BUILD -->
        <div id="tab-build" class="card">
          <div class="section-title">Kaynak Proje</div>
          <div class="field">
            <label>GitHub Linki veya Yerel Klasor Yolu</label>
            <input id="f_source" placeholder="https://github.com/kullanici/repo (veya /tree/dal ya da klasor yolu)" />
          </div>
          <label class="check-row"><input id="f_gitPull" type="checkbox" checked /> Mevcut projeyse GitHub'dan guncelle (git pull)</label>

          <div class="section-title">Uygulama Kimligi &amp; Surum</div>
          <div class="row">
            <div class="field">
              <label>Uygulama Adi</label>
              <input id="f_appName" placeholder="Otomatik (repo adi)" oninput="autoPkgId()" />
            </div>
            <div class="field">
              <label>Paket ID (applicationId)</label>
              <input id="f_appId" placeholder="com.apkforge.uygulama" />
            </div>
          </div>
          <div class="row">
            <div class="field">
              <label>Surum Adi (versionName)</label>
              <input id="f_versionName" value="1.0.0" />
            </div>
            <div class="field">
              <label>Surum Kodu (versionCode)</label>
              <input id="f_versionCode" type="number" min="1" value="1" />
            </div>
          </div>
          <div class="row">
            <div class="field">
              <label>Build Turu</label>
              <select id="f_buildType">
                <option value="debug">Debug APK (Hizli test icin)</option>
                <option value="release">Imzali Release APK (Yayinlama &amp; paylasim icin)</option>
              </select>
            </div>
            <div class="field">
              <label>Ekran Yonu (Oyun / Uygulama)</label>
              <select id="f_orientation">
                <option value="unspecified">Otomatik (Dikey + Yatay)</option>
                <option value="portrait">Duz / Dikey (Portrait)</option>
                <option value="landscape">Yan / Yatay (Landscape - Oyunlar)</option>
              </select>
            </div>
          </div>
          <label class="check-row"><input id="f_fullscreen" type="checkbox" /> Tam Ekran / Oyun Modu (Status Bar gizle, tam ekran)</label>

          <div class="section-title">Uygulama Ikonu (+icon)</div>
          <div class="icon-box">
            <div id="iconPreview" class="icon-preview">Ikon</div>
            <div style="flex:1;min-width:160px;">
              <input id="f_iconFile" type="file" accept="image/*" style="font-size:12px;margin-bottom:6px;width:100%;" onchange="uploadIconFile(this)" />
              <div class="row" style="gap:8px;">
                <input id="f_iconPath" placeholder="Veya ikon yolu / https://... URL" oninput="previewIconUrl()" style="background:#111827;border:1px solid var(--bd);color:var(--txt);border-radius:8px;padding:7px 9px;font-size:12px;" />
                <div style="display:flex;align-items:center;gap:6px;">
                  <span style="font-size:11px;color:var(--muted);">Arka plan:</span>
                  <input id="f_iconBg" type="color" value="#FFFFFF" style="width:42px;height:32px;padding:2px;background:#111827;border:1px solid var(--bd);border-radius:8px;" />
                </div>
              </div>
            </div>
          </div>

          <div class="section-title">
            AdMob &amp; Ozel Linkler
            <button type="button" class="mini-btn" style="float:right;" onclick="fillTestAdmob()">Test AdMob ID Doldur</button>
          </div>
          <div class="field">
            <label>AdMob App ID</label>
            <input id="f_admobAppId" placeholder="ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY (istege bagli)" />
          </div>
          <div class="row">
            <div class="field">
              <label>Banner Ad Unit ID</label>
              <input id="f_admobBannerId" placeholder="ca-app-pub-.../..." />
            </div>
            <div class="field">
              <label>Gecis (Interstitial) Ad Unit ID</label>
              <input id="f_admobInterstitialId" placeholder="ca-app-pub-.../..." />
            </div>
          </div>
          <div class="row">
            <div class="field">
              <label>app-ads.txt / Gelistirici URL</label>
              <input id="f_appAdsUrl" placeholder="https://siteniz.com/app-ads.txt" />
            </div>
            <div class="field">
              <label>Gizlilik Politikasi URL</label>
              <input id="f_privacyUrl" placeholder="https://siteniz.com/privacy" />
            </div>
          </div>
          <div class="row">
            <div class="field">
              <label>Uygulama Ici Ozel Link Basligi</label>
              <input id="f_customLinkLabel" placeholder="Bilgi / Destek / Web" />
            </div>
            <div class="field">
              <label>Uygulama Ici Ozel Link URL</label>
              <input id="f_customLinkUrl" placeholder="https://..." />
            </div>
          </div>
          <label class="check-row"><input id="f_showInAppLinks" type="checkbox" checked /> Linkleri uygulama icinde kucuk (i) bilgi butonunda da goster</label>

          <button id="btnBuild" class="btn btn-pri btn-full" onclick="startBuild()">Projeyi Aktar ve APK Uret</button>
        </div>

        <!-- TAB: PROJECTS -->
        <div id="tab-projects" class="card hidden">
          <h2>Kayitli Projeler <button class="btn btn-sec" onclick="loadProjects()">Yenile</button></h2>
          <div id="projectsList" class="list-grid"></div>
        </div>

        <!-- TAB: APKS -->
        <div id="tab-apks" class="card hidden">
          <h2>
            Uretilen APK'lar &amp; app-ads.txt
            <span>
              ${isTermux ? "" : '<button class="btn btn-sec" onclick="openOutFolder()">Klasoru Ac</button> '}
              <button class="btn btn-sec" onclick="loadApks()">Yenile</button>
            </span>
          </h2>
          <div class="field"><input id="apkSearch" type="search" placeholder="APK veya dosya ara..." oninput="renderApks()" /></div>
          <div id="apkStats" style="font-size:12px;color:var(--muted);margin-bottom:10px;"></div>
          <div id="apksList" class="list-grid"></div>
        </div>

        <!-- TAB: SETUP -->
        <div id="tab-setup" class="card hidden">
          <h2>Ortam Kontrolu (Doctor) &amp; Kurulum <button class="btn btn-sec" onclick="loadStatus()">Kontrol Et</button></h2>
          <div id="envTable" class="check-table"></div>
          <button id="btnSetup" class="btn btn-ok btn-full" onclick="startSetup()">Eksik / Tum Android APK Kurulumlarini Baslat</button>

          <div class="section-title">Release Imza Anahtari (Keystore)</div>
          <div id="ksInfo" style="font-size:13px;color:#cbd5e1;margin-bottom:10px;"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-sec" onclick="manageKeystore('ensure')">Keystore Olustur (Yoksa)</button>
            <button class="btn btn-del" onclick="manageKeystore('reset')">Sifirdan Yeni Keystore Olustur</button>
          </div>
        </div>
      </div>

      <!-- RIGHT: LIVE CONSOLE -->
      <div class="card console-card">
        <div class="job-bar">
          <div><span id="jobDot" class="dot"></span><b id="jobTitle">Hazir — Islem bekleniyor</b></div>
          <button class="btn btn-sec" style="padding:5px 10px;font-size:11px;" onclick="document.getElementById('console').textContent=''">Temizle</button>
        </div>
        <div id="console" class="console">APK Forge Web Studio hazir.\nSol panelden kurulum baslatabilir veya GitHub linki ile APK uretebilirsiniz.</div>
        <div id="jobResultBox" class="hidden" style="margin-top:12px;"></div>
      </div>
    </div>
  </div>

  <div id="toast" class="toast hidden"></div>

  <script>
    let allApks = [];
    let appIdEdited = false;
    document.getElementById("f_appId").addEventListener("input", () => { appIdEdited = true; });

    function toast(msg) {
      const t = document.getElementById("toast");
      t.textContent = msg;
      t.classList.remove("hidden");
      clearTimeout(window.__tt);
      window.__tt = setTimeout(() => t.classList.add("hidden"), 2500);
    }

    async function copyText(txt) {
      try { await navigator.clipboard.writeText(txt); toast("Kopyalandi: " + txt); } catch {}
    }

    function escHtml(s) {
      return String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    }

    function switchTab(name) {
      document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
      ["build","projects","apks","setup"].forEach(t => document.getElementById("tab-" + t).classList.toggle("hidden", t !== name));
      if (name === "projects") loadProjects();
      if (name === "apks") loadApks();
      if (name === "setup") loadStatus();
    }

    function autoPkgId() {
      if (appIdEdited) return;
      const n = document.getElementById("f_appName").value || "";
      let slug = n.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!slug || /^[0-9]/.test(slug)) slug = "app" + slug;
      document.getElementById("f_appId").value = "com.apkforge." + slug;
    }

    function fillTestAdmob() {
      document.getElementById("f_admobAppId").value = "ca-app-pub-3940256099942544~3347511713";
      document.getElementById("f_admobBannerId").value = "ca-app-pub-3940256099942544/6300978111";
      document.getElementById("f_admobInterstitialId").value = "ca-app-pub-3940256099942544/1033173712";
      toast("Resmi Google AdMob Test ID'leri dolduruldu");
    }

    function previewIconUrl() {
      const p = document.getElementById("f_iconPath").value.trim();
      const box = document.getElementById("iconPreview");
      if (!p) { box.textContent = "Ikon"; return; }
      const src = /^https?:\\/\\//i.test(p) ? p : "/api/icon-preview?path=" + encodeURIComponent(p);
      box.innerHTML = '<img src="' + escHtml(src) + '" onerror="this.parentNode.textContent=\\'Onizleme yok\\'" />';
    }

    async function uploadIconFile(input) {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const res = await fetch("/api/upload-icon", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filename: file.name, dataUrl: reader.result })
        });
        const d = await res.json();
        if (d.ok) {
          document.getElementById("f_iconPath").value = d.path;
          document.getElementById("iconPreview").innerHTML = '<img src="' + reader.result + '" />';
          toast("Ikon yuklendi");
        } else {
          toast("Ikon hatasi: " + (d.error || "yuklenemedi"));
        }
      };
      reader.readAsDataURL(file);
    }

    function updateJobUi(job) {
      const dot = document.getElementById("jobDot");
      const title = document.getElementById("jobTitle");
      const btnB = document.getElementById("btnBuild");
      const btnS = document.getElementById("btnSetup");
      const resBox = document.getElementById("jobResultBox");

      dot.className = "dot " + (job?.status || "");
      title.textContent = job ? (job.title + " (" + job.status + ")") : "Hazir — Islem bekleniyor";
      const busy = !!(job && job.running);
      btnB.disabled = busy;
      btnS.disabled = busy;

      if (job && job.status === "success" && job.apkName) {
        const enc = encodeURIComponent(job.apkName);
        resBox.classList.remove("hidden");
        resBox.innerHTML = '<a class="btn btn-ok btn-full" href="/download/' + enc + '" download="' + escHtml(job.apkName) + '">Hazir APK Indir: ' + escHtml(job.apkName) + '</a>';
      } else {
        resBox.classList.add("hidden");
      }
    }

    function appendLog(line) {
      const c = document.getElementById("console");
      c.textContent += (c.textContent ? "\\n" : "") + line;
      c.scrollTop = c.scrollHeight;
    }

    async function loadStatus() {
      const r = await fetch("/api/status");
      const d = await r.json();
      const badge = document.getElementById("envBadge");
      const alertBox = document.getElementById("setupAlert");
      if (d.ready) {
        badge.className = "env-pill env-ok";
        badge.textContent = "Ortam Hazir ✔";
        alertBox.classList.add("hidden");
      } else {
        badge.className = "env-pill env-warn";
        badge.textContent = d.missing.length + " Eksik Kurulum";
        alertBox.classList.remove("hidden");
      }

      document.getElementById("envTable").innerHTML = (d.envChecks || []).map(x =>
        '<div class="chk-item"><span><b>' + escHtml(x.name) + '</b><br/><span style="color:var(--muted)">' + escHtml(x.detail || (x.ok ? "Kurulu" : "Eksik")) + '</span></span>' +
        '<span style="font-weight:700;color:' + (x.ok ? "var(--ok)" : "var(--err)") + '">' + (x.ok ? "✔" : "✘") + '</span></div>'
      ).join("");

      const ks = document.getElementById("ksInfo");
      ks.innerHTML = d.keystore?.exists
        ? '✔ Keystore hazir: <code>' + escHtml(d.keystore.path) + '</code><pre style="font-size:11px;color:var(--muted);white-space:pre-wrap;margin:6px 0 0;">' + escHtml(d.keystore.info || "") + '</pre>'
        : '⚠ Keystore henuz olusturulmamis.';

      if (d.job) {
        updateJobUi(d.job);
        if (d.job.logs && d.job.logs.length) {
          const c = document.getElementById("console");
          c.textContent = d.job.logs.join("\\n");
          c.scrollTop = c.scrollHeight;
        }
      }
    }

    async function startSetup() {
      document.getElementById("console").textContent = "";
      const r = await fetch("/api/setup", { method: "POST" });
      const d = await r.json();
      if (!r.ok) { toast(d.error || "Baslatilamadi"); return; }
      toast("Otomatik kurulum baslatildi");
    }

    async function startBuild(overrideBody) {
      const body = overrideBody || {
        source: document.getElementById("f_source").value.trim(),
        gitPull: document.getElementById("f_gitPull").checked,
        appName: document.getElementById("f_appName").value.trim(),
        appId: document.getElementById("f_appId").value.trim(),
        versionName: document.getElementById("f_versionName").value.trim() || "1.0.0",
        versionCode: document.getElementById("f_versionCode").value.trim() || "1",
        buildType: document.getElementById("f_buildType").value,
        orientation: document.getElementById("f_orientation").value,
        fullscreen: document.getElementById("f_fullscreen").checked ? "1" : "0",
        iconPath: document.getElementById("f_iconPath").value.trim(),
        iconBg: document.getElementById("f_iconBg").value,
        admobAppId: document.getElementById("f_admobAppId").value.trim(),
        admobBannerId: document.getElementById("f_admobBannerId").value.trim(),
        admobInterstitialId: document.getElementById("f_admobInterstitialId").value.trim(),
        appAdsUrl: document.getElementById("f_appAdsUrl").value.trim(),
        privacyUrl: document.getElementById("f_privacyUrl").value.trim(),
        customLinkLabel: document.getElementById("f_customLinkLabel").value.trim(),
        customLinkUrl: document.getElementById("f_customLinkUrl").value.trim(),
        showInAppLinks: document.getElementById("f_showInAppLinks").checked ? "1" : "0",
      };
      if (!body.source) { toast("Lutfen GitHub linki veya klasor yolu girin"); return; }
      document.getElementById("console").textContent = "";
      const r = await fetch("/api/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const d = await r.json();
      if (!r.ok) { toast(d.error || "Build baslatilamadi"); return; }
      toast("APK derleme baslatildi");
    }

    async function loadProjects() {
      const r = await fetch("/api/projects");
      const d = await r.json();
      const box = document.getElementById("projectsList");
      const list = d.projects || [];
      if (!list.length) {
        box.innerHTML = '<div style="color:var(--muted);padding:20px;text-align:center;">Henuz proje yok.</div>';
        return;
      }
      box.innerHTML = list.map(p => {
        const cfg = p.config || {};
        return '<div class="item-card"><div><div class="item-title">' + escHtml(p.name) +
          (cfg.buildType ? '<span class="badge ' + (cfg.buildType === "release" ? "b-rel" : "b-dbg") + '">' + escHtml(cfg.buildType) + '</span>' : "") +
          '</div><div class="item-meta">' + escHtml(cfg.appId || "Paket ID ayarlanmamis") + (cfg.versionName ? " • v" + escHtml(cfg.versionName) : "") + '</div></div>' +
          '<div class="actions">' +
          '<button class="btn btn-sec" onclick="loadProjectIntoForm(' + JSON.stringify(p.name) + ')">Forma Yukle</button>' +
          '<button class="btn btn-pri" onclick="rebuildProject(' + JSON.stringify(p.name) + ')">Derle</button>' +
          '<button class="btn btn-del" onclick="deleteProject(' + JSON.stringify(p.name) + ')">Sil</button>' +
          '</div></div>';
      }).join("");
      window.__projectsMap = Object.fromEntries(list.map(p => [p.name, p]));
    }

    function loadProjectIntoForm(name) {
      const p = (window.__projectsMap || {})[name];
      if (!p) return;
      const c = p.config || {};
      document.getElementById("f_source").value = p.dir;
      document.getElementById("f_appName").value = c.appName || name;
      document.getElementById("f_appId").value = c.appId || "";
      appIdEdited = !!c.appId;
      document.getElementById("f_versionName").value = c.versionName || "1.0.0";
      document.getElementById("f_versionCode").value = c.versionCode || "1";
      document.getElementById("f_buildType").value = c.buildType || "debug";
      document.getElementById("f_orientation").value = c.orientation || "unspecified";
      document.getElementById("f_fullscreen").checked = c.fullscreen === "1";
      document.getElementById("f_iconPath").value = c.iconPath || "";
      document.getElementById("f_iconBg").value = c.iconBg || "#FFFFFF";
      document.getElementById("f_admobAppId").value = c.admobAppId || "";
      document.getElementById("f_admobBannerId").value = c.admobBannerId || "";
      document.getElementById("f_admobInterstitialId").value = c.admobInterstitialId || "";
      document.getElementById("f_appAdsUrl").value = c.appAdsUrl || "";
      document.getElementById("f_privacyUrl").value = c.privacyUrl || "";
      document.getElementById("f_customLinkLabel").value = c.customLinkLabel || "";
      document.getElementById("f_customLinkUrl").value = c.customLinkUrl || "";
      document.getElementById("f_showInAppLinks").checked = c.showInAppLinks !== "0";
      previewIconUrl();
      switchTab("build");
      toast(name + " forma yuklendi");
    }

    function rebuildProject(name) {
      const p = (window.__projectsMap || {})[name];
      if (!p) return;
      const c = p.config || {};
      startBuild({
        source: p.dir,
        gitPull: true,
        appName: c.appName || name,
        appId: c.appId || "",
        versionName: c.versionName || "1.0.0",
        versionCode: c.versionCode || "1",
        buildType: c.buildType || "debug",
        orientation: c.orientation || "unspecified",
        fullscreen: c.fullscreen === "1" ? "1" : "0",
        iconPath: c.iconPath || "",
        iconBg: c.iconBg || "#FFFFFF",
        admobAppId: c.admobAppId || "",
        admobBannerId: c.admobBannerId || "",
        admobInterstitialId: c.admobInterstitialId || "",
        appAdsUrl: c.appAdsUrl || "",
        privacyUrl: c.privacyUrl || "",
        customLinkLabel: c.customLinkLabel || "",
        customLinkUrl: c.customLinkUrl || "",
        showInAppLinks: c.showInAppLinks !== "0" ? "1" : "0"
      });
    }

    async function deleteProject(name) {
      if (!confirm(name + " projesi silinsin mi?")) return;
      await fetch("/api/projects/" + encodeURIComponent(name), { method: "DELETE" });
      loadProjects();
    }

    async function loadApks() {
      const r = await fetch("/api/apks");
      const d = await r.json();
      allApks = d.files || [];
      renderApks();
    }

    function renderApks() {
      const q = (document.getElementById("apkSearch").value || "").toLowerCase();
      const f = allApks.filter(x => x.name.toLowerCase().includes(q));
      const apks = f.filter(x => x.isApk);
      const mb = apks.reduce((s, x) => s + x.size, 0) / 1048576;
      document.getElementById("apkStats").textContent = apks.length + " APK (" + mb.toFixed(2) + " MB) • Toplam " + f.length + " dosya";
      const box = document.getElementById("apksList");
      if (!f.length) {
        box.innerHTML = '<div style="color:var(--muted);padding:20px;text-align:center;">Henuz APK yok.</div>';
        return;
      }
      box.innerHTML = f.map(x => {
        const cls = x.kind === "release" ? "b-rel" : (x.kind === "debug" ? "b-dbg" : "b-ads");
        const lbl = x.kind === "release" ? "Imzali Release" : (x.kind === "debug" ? "Debug" : "app-ads.txt");
        const enc = encodeURIComponent(x.name);
        return '<div class="item-card"><div><div class="item-title">' + escHtml(x.name) + '<span class="badge ' + cls + '">' + lbl + '</span></div>' +
          '<div class="item-meta">' + escHtml(x.sizeText) + ' • ' + escHtml(x.dateText) + '</div></div>' +
          '<div class="actions">' +
          '<a class="btn btn-pri" href="/download/' + enc + '" download="' + escHtml(x.name) + '">Indir</a>' +
          (x.isApk ? '<button class="btn btn-sec" onclick="installAdb(' + JSON.stringify(x.name) + ')">Telefona Kur</button>' : "") +
          '<button class="btn btn-del" onclick="deleteApk(' + JSON.stringify(x.name) + ')">Sil</button>' +
          '</div></div>';
      }).join("");
    }

    async function installAdb(name) {
      const r = await fetch("/api/apks/" + encodeURIComponent(name) + "/install-adb", { method: "POST" });
      const d = await r.json();
      toast(d.ok ? "Kurulum komutu gonderildi" : (d.error || "Hata"));
    }

    async function deleteApk(name) {
      if (!confirm(name + " silinsin mi?")) return;
      await fetch("/api/apks/" + encodeURIComponent(name), { method: "DELETE" });
      loadApks();
    }

    async function openOutFolder() {
      await fetch("/api/open-out-dir", { method: "POST" });
    }

    async function manageKeystore(action) {
      if (action === "reset" && !confirm("Mevcut Release Keystore silinip yenisi olusturulacak. Emin misiniz?")) return;
      const r = await fetch("/api/keystore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action })
      });
      const d = await r.json();
      toast(d.ok ? "Keystore guncellendi" : "Keystore olusturulamadi");
      loadStatus();
    }

    function connectEvents() {
      const es = new EventSource("/api/events");
      es.addEventListener("log", (e) => {
        const d = JSON.parse(e.data);
        appendLog(d.line);
      });
      es.addEventListener("state", (e) => {
        const d = JSON.parse(e.data);
        updateJobUi(d.job);
        if (d.job && !d.job.running) {
          loadStatus();
          loadApks();
          loadProjects();
        }
      });
    }

    loadStatus();
    loadApks();
    connectEvents();
  </script>
</body>
</html>`;
}
