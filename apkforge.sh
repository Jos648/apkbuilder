#!/data/data/com.termux/files/usr/bin/bash
# APK FORGE - GitHub / Statik Web / Android -> APK (Termux native)

JDK="$PREFIX/lib/jvm/java-21-openjdk"
if [ -x "$JDK/bin/java" ]; then
  export JAVA_HOME="$JDK"
  export PATH="$JDK/bin:$PATH"
fi

export ANDROID_HOME="$HOME/android-sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

BASE="$HOME/apkforge"
PROJ="$BASE/projects"
OUT="$BASE/apk"
LOGS="$BASE/logs"
KEYSTORE_DIR="$BASE/keystore"
DEFAULT_KS="$KEYSTORE_DIR/apkforge-release.jks"
DEFAULT_KS_ENV="$KEYSTORE_DIR/keystore.env"
mkdir -p "$PROJ" "$OUT" "$LOGS" "$KEYSTORE_DIR"

R=$'\e[31m'; G=$'\e[32m'; Y=$'\e[33m'; C=$'\e[36m'; M=$'\e[35m'; B=$'\e[1m'; D=$'\e[2m'; N=$'\e[0m'
CURLOG="$LOGS/last.log"

ok(){ echo "${G}✔${N} $*"; }
err(){ echo "${R}✘${N} $*"; }
warn(){ echo "${Y}!${N} $*"; }
info(){ echo "${C}▶${N} $*"; }
pause(){ echo; read -rp "Devam icin Enter..." _; }

banner(){
  clear
  echo "${C}${B}══════════════════════════════════════════════"
  echo "   APK FORGE v2  -  GitHub / Web ➜ APK"
  echo "══════════════════════════════════════════════${N}"
}

fail(){
  echo
  err "Hata olustu. Log: $1"
  if grep -q "What went wrong" "$1" 2>/dev/null; then
    grep -A12 "What went wrong" "$1" | head -30
  else
    tail -20 "$1" 2>/dev/null
  fi
  grep -qi "aapt2" "$1" 2>/dev/null && warn "Ipucu: aapt2 sorunu. Menuden '6) Tum kurulumlari kur / onar' calistirin."
  grep -qiE "timed out|timeout|Could not resolve|UnknownHost" "$1" 2>/dev/null && warn "Ipucu: Ag/internet zaman asimi. Baglantiyi kontrol edip tekrar deneyin."
  grep -qi "SDK location" "$1" 2>/dev/null && warn "Ipucu: Android SDK yolu eksik. Menuden 6) secin."
  grep -qiE "ENOSPC|No space" "$1" 2>/dev/null && warn "Ipucu: Depolama alani dolu."
  grep -qiE "OutOfMemoryError|GC overhead|Java heap" "$1" 2>/dev/null && warn "Ipucu: RAM yetersiz. Arka plan uygulamalarini kapatip tekrar deneyin."
  grep -qiE "Unsupported class file major version|source value|target value" "$1" 2>/dev/null && warn "Ipucu: Java surum uyumsuzlugu (JDK 21 aktif mi kontrol edin)."
}

run(){
  local label="$1"; shift
  info "$label"
  if "$@" >>"$CURLOG" 2>&1; then
    ok "$label"
  else
    err "$label"
    fail "$CURLOG"
    return 1
  fi
}

has_cmd(){ command -v "$1" >/dev/null 2>&1; }

magick_bin(){
  if has_cmd magick; then echo "magick"
  elif has_cmd convert; then echo "convert"
  else echo ""
  fi
}

py_bin(){
  if has_cmd python3; then echo "python3"
  elif has_cmd python; then echo "python"
  else echo ""
  fi
}

# ──────────────────────────────────────────────
# Ortam Kontrolu ve Otomatik Ilk Kurulum
# ──────────────────────────────────────────────
env_missing_list(){
  local missing=()
  local c
  for c in java javac keytool node npm git wget curl unzip zip aapt2 apksigner; do
    has_cmd "$c" || missing+=("pkg:$c")
  done
  [ -n "$(magick_bin)" ] || missing+=("pkg:imagemagick")
  [ -n "$(py_bin)" ] || missing+=("pkg:python")
  [ -x "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" ] || missing+=("sdk:cmdline-tools")
  [ -d "$ANDROID_HOME/platform-tools" ] || missing+=("sdk:platform-tools")
  [ -d "$ANDROID_HOME/platforms/android-34" ] || missing+=("sdk:platforms;android-34")
  [ -d "$ANDROID_HOME/platforms/android-35" ] || missing+=("sdk:platforms;android-35")
  [ -d "$ANDROID_HOME/build-tools/34.0.0" ] || missing+=("sdk:build-tools;34.0.0")
  [ -d "$ANDROID_HOME/build-tools/35.0.0" ] || missing+=("sdk:build-tools;35.0.0")
  [ -d "$HOME/storage" ] || missing+=("termux:storage")
  printf '%s\n' "${missing[@]}"
}

configure_global_gradle(){
  mkdir -p "$HOME/.gradle"
  local gp="$HOME/.gradle/gradle.properties"
  touch "$gp"
  GP="$gp" PREFIX_VAL="$PREFIX" node -e '
    const fs = require("fs");
    const gp = process.env.GP;
    const prefix = process.env.PREFIX_VAL || "/data/data/com.termux/files/usr";
    let lines = fs.existsSync(gp) ? fs.readFileSync(gp, "utf8").split(/\r?\n/) : [];
    const desired = {
      "org.gradle.jvmargs": "-Xmx1536m -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8",
      "org.gradle.daemon": "false",
      "android.useAndroidX": "true",
      "android.enableJetifier": "true",
      "android.aapt2FromMavenOverride": prefix + "/bin/aapt2"
    };
    const seen = new Set();
    lines = lines.filter(l => l.trim() !== "").map(l => {
      const idx = l.indexOf("=");
      if (idx > 0 && !l.trim().startsWith("#")) {
        const k = l.slice(0, idx).trim();
        if (Object.prototype.hasOwnProperty.call(desired, k)) {
          seen.add(k);
          return k + "=" + desired[k];
        }
      }
      return l;
    });
    for (const [k, v] of Object.entries(desired)) {
      if (!seen.has(k)) lines.push(k + "=" + v);
    }
    fs.writeFileSync(gp, lines.join("\n") + "\n", "utf8");
  ' 2>/dev/null || {
    grep -q "android.aapt2FromMavenOverride" "$gp" || echo "android.aapt2FromMavenOverride=$PREFIX/bin/aapt2" >> "$gp"
  }
}

ensure_default_keystore(){
  if [ -f "$DEFAULT_KS" ] && [ -f "$DEFAULT_KS_ENV" ]; then
    return 0
  fi
  has_cmd keytool || return 1
  info "Varsayilan Release Keystore olusturuluyor..."
  local pass="apkforge2026"
  local alias="apkforge"
  mkdir -p "$KEYSTORE_DIR"
  rm -f "$DEFAULT_KS"
  if keytool -genkeypair -v -keystore "$DEFAULT_KS" -alias "$alias" \
      -keyalg RSA -keysize 2048 -validity 10000 \
      -storepass "$pass" -keypass "$pass" \
      -dname "CN=APKForge, OU=Mobile, O=APKForge, L=Istanbul, S=TR, C=TR" >/dev/null 2>&1; then
    cat > "$DEFAULT_KS_ENV" <<EOF
KS_PATH="$DEFAULT_KS"
KS_ALIAS="$alias"
KS_PASS="$pass"
EOF
    chmod 600 "$DEFAULT_KS_ENV" "$DEFAULT_KS"
    ok "Release Keystore hazir: $DEFAULT_KS"
  else
    warn "Keystore olusturulamadi (Debug build yine calisir)."
  fi
}

setup_env(){
  local mode="${1:-interactive}"
  banner
  echo "${B}Android APK Kurulum ve Ortam Hazirlama${N}"
  echo "${D}Gerekli Tum Paketler + Android SDK + Gradle + Imza Araclari kurulacak.${N}"
  echo

  info "Termux paket listesi guncelleniyor ve paketler kuruluyor..."
  if has_cmd pkg; then
    DEBIAN_FRONTEND=noninteractive pkg update -y || { err "pkg update hatasi (internet/repo kontrol edin)"; [ "$mode" = "interactive" ] && pause; return 1; }
    DEBIAN_FRONTEND=noninteractive pkg install -y -o Dpkg::Options::="--force-confold" \
      openjdk-21 git nodejs aapt2 wget curl unzip zip termux-api imagemagick apksigner python which || {
      err "Paket kurulum hatasi"
      [ "$mode" = "interactive" ] && pause
      return 1
    }
    ok "Termux paketleri kuruldu"
  else
    err "pkg komutu bulunamadi (Bu script Termux icinde calismak uzere tasarlandi)."
    [ "$mode" = "interactive" ] && pause
    return 1
  fi

  if [ -x "$JDK/bin/java" ]; then
    export JAVA_HOME="$JDK"
    export PATH="$JDK/bin:$PATH"
  fi

  if [ ! -d "$HOME/storage" ] && has_cmd termux-setup-storage; then
    info "Depolama izni isteniyor (Android izin penceresinde Izin Ver secin)..."
    termux-setup-storage
    sleep 2
  fi

  local sm="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
  if [ ! -x "$sm" ]; then
    info "Android SDK command-line tools indiriliyor..."
    mkdir -p "$ANDROID_HOME/cmdline-tools"
    local tmpzip="$HOME/cmdline-tools-tmp.zip"
    if ! wget -q --show-progress "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip" -O "$tmpzip"; then
      err "Android cmdline-tools indirilemedi"
      rm -f "$tmpzip"
      [ "$mode" = "interactive" ] && pause
      return 1
    fi
    rm -rf "$ANDROID_HOME/cmdline-tools/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
    unzip -q "$tmpzip" -d "$ANDROID_HOME/cmdline-tools" || { err "Zip acilamadi"; rm -f "$tmpzip"; return 1; }
    mv "$ANDROID_HOME/cmdline-tools/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
    rm -f "$tmpzip"
    ok "Android cmdline-tools kuruldu"
  fi

  info "Android SDK lisanslari onaylaniyor..."
  { yes || true; } | "$sm" --sdk_root="$ANDROID_HOME" --licenses >/dev/null 2>&1
  ok "SDK lisanslari onaylandi"

  info "Android SDK platform ve build-tools kuruluyor (34 & 35 + platform-tools)..."
  "$sm" --sdk_root="$ANDROID_HOME" "platform-tools" "platforms;android-34" "platforms;android-35" "build-tools;34.0.0" "build-tools;35.0.0" || {
    err "SDK paketleri indirilemedi"
    [ "$mode" = "interactive" ] && pause
    return 1
  }
  ok "Android SDK paketleri hazir"

  configure_global_gradle
  ok "Global Gradle ayarlari yapilandirildi"

  ensure_default_keystore

  echo
  ok "${B}Tum Android APK kurulumlari basariyla tamamlandi!${N}"
  [ "$mode" = "interactive" ] && pause
}

ensure_env_at_startup(){
  local missing
  missing=$(env_missing_list)
  if [ -z "$missing" ]; then
    configure_global_gradle
    ensure_default_keystore >/dev/null 2>&1 || true
    return 0
  fi

  banner
  warn "Ilk kurulum / eksik bilesenler tespit edildi:"
  echo "$missing" | sed 's/^/  - /'
  echo
  info "Android APK uretimi icin eksik tum kurulumlar otomatik baslatiliyor..."
  sleep 1
  setup_env "auto" || {
    err "Otomatik kurulum sirasinda sorun olustu. Menuden 6) ile tekrar deneyebilirsiniz."
    pause
  }
}

chk(){ if has_cmd "$1"; then ok "$1"; else err "$1 yok"; fi; }

doctor(){
  banner
  echo "${B}Ortam Kontrolu (Doctor)${N}"
  for c in java javac keytool node npm git wget curl unzip zip aapt2 apksigner; do
    chk "$c"
  done
  [ -n "$(magick_bin)" ] && ok "imagemagick ($(magick_bin))" || err "imagemagick yok"
  [ -n "$(py_bin)" ] && ok "python ($(py_bin))" || err "python yok"
  has_cmd java && echo "${D}  $(java -version 2>&1 | head -1)${N}"
  has_cmd node && echo "${D}  node $(node -v 2>/dev/null)${N}"
  [ -x "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" ] && ok "sdkmanager" || err "sdkmanager yok"
  [ -d "$ANDROID_HOME/platform-tools" ] && ok "platform-tools" || err "platform-tools yok"
  [ -d "$ANDROID_HOME/platforms/android-34" ] && ok "platform android-34" || err "platform android-34 yok"
  [ -d "$ANDROID_HOME/platforms/android-35" ] && ok "platform android-35" || err "platform android-35 yok"
  [ -d "$ANDROID_HOME/build-tools/34.0.0" ] && ok "build-tools 34.0.0" || err "build-tools 34.0.0 yok"
  [ -d "$ANDROID_HOME/build-tools/35.0.0" ] && ok "build-tools 35.0.0" || err "build-tools 35.0.0 yok"
  [ -d "$HOME/storage" ] && ok "Termux depolama izni ($HOME/storage)" || warn "storage izni yok (termux-setup-storage)"
  [ -f "$DEFAULT_KS" ] && ok "Release Keystore ($DEFAULT_KS)" || warn "Release Keystore henuz yok"
  echo
  echo "Bos alan: ${B}$(df -h "$HOME" | awk 'NR==2{print $4}')${N}"
  pause
}

# ──────────────────────────────────────────────
# JSON Config Yardimcilari (.apkforge.json)
# ──────────────────────────────────────────────
cfg_get(){
  local file="$1" key="$2" def="${3:-}"
  [ -f "$file" ] || { printf '%s' "$def"; return; }
  CFG_FILE="$file" CFG_KEY="$key" CFG_DEF="$def" node -e '
    const fs = require("fs");
    try {
      const obj = JSON.parse(fs.readFileSync(process.env.CFG_FILE, "utf8"));
      const v = obj[process.env.CFG_KEY];
      process.stdout.write(v !== undefined && v !== null ? String(v) : (process.env.CFG_DEF || ""));
    } catch {
      process.stdout.write(process.env.CFG_DEF || "");
    }
  '
}

cfg_save_json(){
  local file="$1"
  CFG_FILE="$file" node -e '
    const fs = require("fs");
    const keys = [
      "appName","appId","versionName","versionCode","buildType",
      "orientation","fullscreen",
      "iconPath","iconBg","admobAppId","admobBannerId","admobInterstitialId",
      "privacyUrl","appAdsUrl","customLinkLabel","customLinkUrl","showInAppLinks",
      "cleartext"
    ];
    const out = {};
    for (const k of keys) out[k] = process.env["V_" + k] || "";
    fs.writeFileSync(process.env.CFG_FILE, JSON.stringify(out, null, 2) + "\n", "utf8");
  '
}

# ──────────────────────────────────────────────
# Proje Yapilandirma Sihirbazi
# ──────────────────────────────────────────────
auto_detect_icon(){
  local dir="$1" f
  for f in \
    "$dir/icon.png" "$dir/logo.png" "$dir/app-icon.png" \
    "$dir/public/icon.png" "$dir/public/logo.png" "$dir/public/favicon.png" \
    "$dir/assets/icon.png" "$dir/src/assets/icon.png" "$dir/images/icon.png"; do
    if [ -f "$f" ]; then echo "$f"; return; fi
  done
}

expand_user_path(){
  local p="$1"
  p="${p/#\~/$HOME}"
  echo "$p"
}

prompt_val(){
  local prompt="$1" cur="$2" res
  if [ -n "$cur" ]; then
    read -rp "$prompt [$cur]: " res
    echo "${res:-$cur}"
  else
    read -rp "$prompt: " res
    echo "$res"
  fi
}

configure_project_options(){
  local dir="$1" name cfgfile
  name=$(basename "$dir")
  cfgfile="$dir/.apkforge.json"

  local def_id
  def_id=$(echo "${name,,}" | tr -cd 'a-z0-9')
  case "$def_id" in [0-9]*|"") def_id="app$def_id";; esac
  def_id="com.apkforge.$def_id"

  local appName appId versionName versionCode buildType orientation fullscreen
  local iconPath iconBg admobAppId admobBannerId admobInterstitialId
  local privacyUrl appAdsUrl customLinkLabel customLinkUrl showInAppLinks cleartext

  appName=$(cfg_get "$cfgfile" "appName" "$name")
  appId=$(cfg_get "$cfgfile" "appId" "$def_id")
  versionName=$(cfg_get "$cfgfile" "versionName" "1.0.0")
  versionCode=$(cfg_get "$cfgfile" "versionCode" "1")
  buildType=$(cfg_get "$cfgfile" "buildType" "debug")
  orientation=$(cfg_get "$cfgfile" "orientation" "unspecified")
  fullscreen=$(cfg_get "$cfgfile" "fullscreen" "0")
  iconPath=$(cfg_get "$cfgfile" "iconPath" "$(auto_detect_icon "$dir")")
  iconBg=$(cfg_get "$cfgfile" "iconBg" "#FFFFFF")
  admobAppId=$(cfg_get "$cfgfile" "admobAppId" "")
  admobBannerId=$(cfg_get "$cfgfile" "admobBannerId" "")
  admobInterstitialId=$(cfg_get "$cfgfile" "admobInterstitialId" "")
  privacyUrl=$(cfg_get "$cfgfile" "privacyUrl" "")
  appAdsUrl=$(cfg_get "$cfgfile" "appAdsUrl" "")
  customLinkLabel=$(cfg_get "$cfgfile" "customLinkLabel" "")
  customLinkUrl=$(cfg_get "$cfgfile" "customLinkUrl" "")
  showInAppLinks=$(cfg_get "$cfgfile" "showInAppLinks" "1")
  cleartext=$(cfg_get "$cfgfile" "cleartext" "1")

  # Mevcut capacitor.config.* icinden varsayilan appName/appId oku (ilk kezse)
  if [ ! -f "$cfgfile" ] && [ -f "$dir/capacitor.config.json" ]; then
    local cn ci
    cn=$(node -e 'try{console.log(require(process.argv[1]).appName||"")}catch{}' "$dir/capacitor.config.json")
    ci=$(node -e 'try{console.log(require(process.argv[1]).appId||"")}catch{}' "$dir/capacitor.config.json")
    [ -n "$cn" ] && appName="$cn"
    [ -n "$ci" ] && appId="$ci"
  fi

  echo
  echo "${B}${C}── Uygulama & Build Ayarlari ──${N}"
  echo "${D}(Mevcut degeri korumak veya bos gecmek icin Enter'a basin)${N}"

  appName=$(prompt_val "Uygulama Adi" "$appName")

  while true; do
    appId=$(prompt_val "Paket ID (ornek: com.sirket.uygulama)" "$appId")
    if [[ "$appId" =~ ^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$ ]]; then
      break
    else
      err "Gecersiz Paket ID. Kucuk harf ve en az bir nokta olmali (ornek: com.apkforge.oyun)."
    fi
  done

  versionName=$(prompt_val "Surum Adi (versionName)" "$versionName")
  while true; do
    versionCode=$(prompt_val "Surum Kodu (versionCode, tam sayi)" "$versionCode")
    if [[ "$versionCode" =~ ^[0-9]+$ ]] && [ "$versionCode" -ge 1 ]; then
      break
    else
      err "Surum kodu pozitif tam sayi olmali (ornek: 1, 2, 3)."
    fi
  done

  echo
  echo "${B}Build Turu:${N} 1) Debug APK (Hizli)   2) Imzali Release APK (Yayinlama)"
  local bt_def="1"; [ "$buildType" = "release" ] && bt_def="2"
  local bt_choice
  bt_choice=$(prompt_val "Secim (1/2)" "$bt_def")
  if [ "$bt_choice" = "2" ]; then buildType="release"; else buildType="debug"; fi

  echo
  echo "${B}Ekran Yonu:${N} 1) Otomatik (Dikey+Yatay)   2) Duz/Dikey (Portrait)   3) Yan/Yatay (Landscape - Oyun)"
  local or_def="1"
  [ "$orientation" = "portrait" ] && or_def="2"
  [ "$orientation" = "landscape" ] && or_def="3"
  local or_choice
  or_choice=$(prompt_val "Ekran yonu secimi (1/2/3)" "$or_def")
  case "$or_choice" in
    2) orientation="portrait" ;;
    3) orientation="landscape" ;;
    *) orientation="unspecified" ;;
  esac

  local fs_def="h"; [ "$fullscreen" = "1" ] && fs_def="E"
  read -rp "Tam Ekran / Oyun Modu (Status Bar gizle)? [e/H] ($fs_def): " ans
  ans="${ans:-$fs_def}"
  case "$ans" in [eEyY1]*) fullscreen="1";; *) fullscreen="0";; esac

  echo
  echo "${B}${C}── Ikon Ayari (+icon) ──${N}"
  echo "${D}Yerel dosya yolu (ornek: ~/storage/downloads/icon.png) veya https://... resim linki girebilirsiniz.${N}"
  echo "${D}Kaldirmak icin 'none' yazin.${N}"
  iconPath=$(prompt_val "Ikon yolu / URL" "$iconPath")
  [ "$iconPath" = "none" ] && iconPath=""
  if [ -n "$iconPath" ]; then
    iconBg=$(prompt_val "Adaptif ikon arka plan rengi (HEX)" "$iconBg")
    [[ "$iconBg" =~ ^#[0-9A-Fa-f]{6}$ ]] || iconBg="#FFFFFF"
  fi

  echo
  echo "${B}${C}── AdMob & Ozel Linkler (app-ads.txt / Gizlilik / In-App Link) ──${N}"
  echo "${D}Google Test ID icin 'T' yazabilirsiniz. Bos birakmak icin Enter.${N}"

  admobAppId=$(prompt_val "AdMob App ID (ca-app-pub-XXXX~YYYY veya T)" "$admobAppId")
  if [ "${admobAppId^^}" = "T" ]; then
    admobAppId="ca-app-pub-3940256099942544~3347511713"
    ok "Test AdMob App ID secildi: $admobAppId"
  fi

  if [ -n "$admobAppId" ]; then
    admobBannerId=$(prompt_val "AdMob Banner Ad Unit ID (veya T)" "$admobBannerId")
    [ "${admobBannerId^^}" = "T" ] && admobBannerId="ca-app-pub-3940256099942544/6300978111"

    admobInterstitialId=$(prompt_val "AdMob Gecis (Interstitial) Ad Unit ID (veya T)" "$admobInterstitialId")
    [ "${admobInterstitialId^^}" = "T" ] && admobInterstitialId="ca-app-pub-3940256099942544/1033173712"
  else
    admobBannerId=""
    admobInterstitialId=""
  fi

  appAdsUrl=$(prompt_val "app-ads.txt / Gelistirici Site Linki (https://...)" "$appAdsUrl")
  privacyUrl=$(prompt_val "Gizlilik Politikasi Linki (https://...)" "$privacyUrl")
  customLinkUrl=$(prompt_val "Uygulama Ici Ozel Link URL (Web/Telegram/Magaza vb.)" "$customLinkUrl")
  if [ -n "$customLinkUrl" ]; then
    customLinkLabel=$(prompt_val "Ozel Link Buton Yazisi" "${customLinkLabel:-Bilgi / Destek}")
  else
    customLinkLabel=""
  fi

  if [ -n "$privacyUrl" ] || [ -n "$appAdsUrl" ] || [ -n "$customLinkUrl" ]; then
    local sl_def="E"; [ "$showInAppLinks" = "0" ] && sl_def="h"
    read -rp "Bu linkler uygulama icinde kucuk (i) bilgi butonunda da gosterilsin mi? [E/h] ($sl_def): " ans
    ans="${ans:-$sl_def}"
    case "$ans" in [hHnN0]*) showInAppLinks="0";; *) showInAppLinks="1";; esac
  fi

  V_appName="$appName" \
  V_appId="$appId" \
  V_versionName="$versionName" \
  V_versionCode="$versionCode" \
  V_buildType="$buildType" \
  V_orientation="$orientation" \
  V_fullscreen="$fullscreen" \
  V_iconPath="$iconPath" \
  V_iconBg="$iconBg" \
  V_admobAppId="$admobAppId" \
  V_admobBannerId="$admobBannerId" \
  V_admobInterstitialId="$admobInterstitialId" \
  V_privacyUrl="$privacyUrl" \
  V_appAdsUrl="$appAdsUrl" \
  V_customLinkLabel="$customLinkLabel" \
  V_customLinkUrl="$customLinkUrl" \
  V_showInAppLinks="$showInAppLinks" \
  V_cleartext="$cleartext" \
  cfg_save_json "$cfgfile"

  ok "Proje ayarlari kaydedildi."
}

# ──────────────────────────────────────────────
# Ikon Olusturucu (ImageMagick ile tum mipmap'ler)
# ──────────────────────────────────────────────
apply_icon(){
  local gdir="$1" src="$2" bg="${3:-#FFFFFF}"
  [ -z "$src" ] && return 0

  local mb
  mb=$(magick_bin)
  if [ -z "$mb" ]; then
    warn "ImageMagick bulunamadi, ikon atlandi."
    return 0
  fi

  local tmp_icon="$LOGS/.icon_src_tmp"
  rm -f "$tmp_icon"
  if [[ "$src" =~ ^https?:// ]]; then
    info "Ikon indiriliyor: $src"
    if ! curl -fsSL "$src" -o "$tmp_icon"; then
      warn "Ikon URL indirilemedi: $src"
      return 0
    fi
  else
    src=$(expand_user_path "$src")
    if [ ! -f "$src" ]; then
      warn "Ikon dosyasi bulunamadi: $src"
      return 0
    fi
    cp "$src" "$tmp_icon"
  fi

  local resdir="$gdir/app/src/main/res"
  if [ ! -d "$resdir" ]; then
    warn "Android res klasoru bulunamadi: $resdir"
    rm -f "$tmp_icon"
    return 0
  fi

  info "Uygulama ikonu tum Android cozunurluklerine isleniyor..."

  # Adaptif ikon arka plan rengi
  mkdir -p "$resdir/values"
  cat > "$resdir/values/ic_launcher_background.xml" <<EOF
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">$bg</color>
</resources>
EOF

  # Adaptif XML dosyalari yoksa olustur
  mkdir -p "$resdir/mipmap-anydpi-v26"
  cat > "$resdir/mipmap-anydpi-v26/ic_launcher.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
EOF
  cp "$resdir/mipmap-anydpi-v26/ic_launcher.xml" "$resdir/mipmap-anydpi-v26/ic_launcher_round.xml"

  local spec dpi sz fsz inner
  for spec in "mdpi:48:108" "hdpi:72:162" "xhdpi:96:216" "xxhdpi:144:324" "xxxhdpi:192:432"; do
    IFS=: read -r dpi sz fsz <<< "$spec"
    mkdir -p "$resdir/mipmap-$dpi"
    inner=$(( fsz * 66 / 100 ))

    # Kare/klasik launcher ikonu
    "$mb" "$tmp_icon" -auto-orient -resize "${sz}x${sz}^" -gravity center -extent "${sz}x${sz}" \
      PNG32:"$resdir/mipmap-$dpi/ic_launcher.png" >>"$CURLOG" 2>&1

    # Yuvarlak (round) launcher ikonu (dairesel alfa maske)
    "$mb" "$tmp_icon" -auto-orient -resize "${sz}x${sz}^" -gravity center -extent "${sz}x${sz}" \
      \( -size "${sz}x${sz}" xc:none -fill white -draw "circle $((sz/2)),$((sz/2)) $((sz/2)),1" \) \
      -alpha set -compose DstIn -composite \
      PNG32:"$resdir/mipmap-$dpi/ic_launcher_round.png" >>"$CURLOG" 2>&1

    # Adaptif on plan (66% guvenli alan icinde seffaf tuval)
    "$mb" "$tmp_icon" -auto-orient -resize "${inner}x${inner}" -background none -gravity center -extent "${fsz}x${fsz}" \
      PNG32:"$resdir/mipmap-$dpi/ic_launcher_foreground.png" >>"$CURLOG" 2>&1
  done

  rm -f "$tmp_icon"
  ok "Ozel uygulama ikonu uygulandi."
}

# ──────────────────────────────────────────────
# Web / Capacitor Ekstralar (AdMob JS + Ozel Linkler + app-ads.txt)
# ──────────────────────────────────────────────
generate_app_ads_txt(){
  local admob_app_id="$1" webdir="$2" name="$3"
  [ -n "$admob_app_id" ] || return 0
  # ca-app-pub-1234567890123456~... -> pub-1234567890123456
  local pub_id
  pub_id=$(echo "$admob_app_id" | sed -n 's/^ca-app-\(pub-[0-9]\+\).*/\1/p')
  [ -n "$pub_id" ] || return 0

  local line="google.com, $pub_id, DIRECT, f08c47fec0942fa0"
  if [ -n "$webdir" ] && [ -d "$webdir" ]; then
    printf '%s\n' "$line" > "$webdir/app-ads.txt"
  fi
  printf '%s\n' "$line" > "$OUT/$name-app-ads.txt"
  if [ -d "$HOME/storage/downloads" ]; then
    printf '%s\n' "$line" > "$HOME/storage/downloads/$name-app-ads.txt" 2>/dev/null || true
  fi
  ok "app-ads.txt olusturuldu: $OUT/$name-app-ads.txt"
}

inject_web_extras(){
  local dir="$1" webdir="$2" cfgfile="$3"
  local appName versionName admobBannerId admobInterstitialId privacyUrl appAdsUrl customLinkLabel customLinkUrl showInAppLinks
  appName=$(cfg_get "$cfgfile" "appName" "$(basename "$dir")")
  versionName=$(cfg_get "$cfgfile" "versionName" "1.0.0")
  admobBannerId=$(cfg_get "$cfgfile" "admobBannerId" "")
  admobInterstitialId=$(cfg_get "$cfgfile" "admobInterstitialId" "")
  privacyUrl=$(cfg_get "$cfgfile" "privacyUrl" "")
  appAdsUrl=$(cfg_get "$cfgfile" "appAdsUrl" "")
  customLinkLabel=$(cfg_get "$cfgfile" "customLinkLabel" "")
  customLinkUrl=$(cfg_get "$cfgfile" "customLinkUrl" "")
  showInAppLinks=$(cfg_get "$cfgfile" "showInAppLinks" "1")

  local index_html="$webdir/index.html"
  [ -f "$index_html" ] || return 0

  local scripts_to_inject=()

  # 1) AdMob JS koprusu (eger Banner/Interstitial ID verildiyse ve proje kendi AdMob koduna sahip degilse)
  if [ -n "$admobBannerId" ] || [ -n "$admobInterstitialId" ]; then
    if ! grep -rq "@capacitor-community/admob" "$dir/src" "$webdir" 2>/dev/null; then
      BANNER_ID="$admobBannerId" INTER_ID="$admobInterstitialId" node -e '
        const fs = require("fs");
        const bannerId = process.env.BANNER_ID || "";
        const interId = process.env.INTER_ID || "";
        const isTestBanner = bannerId.includes("3940256099942544");
        const isTestInter = interId.includes("3940256099942544");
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
      const bannerId = ${JSON.stringify(bannerId)};
      const interId = ${JSON.stringify(interId)};
      if (bannerId) {
        await AdMob.showBanner({
          adId: bannerId,
          adSize: "ADAPTIVE_BANNER",
          position: "BOTTOM_CENTER",
          margin: 0,
          isTesting: ${isTestBanner}
        });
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
        fs.writeFileSync(process.argv[1], js, "utf8");
      ' "$webdir/apkforge-admob.js"
      scripts_to_inject+=("apkforge-admob.js")
      ok "Web katmanina AdMob koprusu eklendi"
    else
      info "Projede mevcut AdMob kodu algilandi, otomatik JS koprusu atlandi."
    fi
  fi

  # 2) Uygulama ici Ozel Linkler / Gizlilik / app-ads.txt Bilgi Modal'i
  if [ "$showInAppLinks" = "1" ] && { [ -n "$privacyUrl" ] || [ -n "$appAdsUrl" ] || [ -n "$customLinkUrl" ]; }; then
    APP_NAME="$appName" APP_VER="$versionName" PRIV_URL="$privacyUrl" ADS_URL="$appAdsUrl" \
    CUST_LABEL="$customLinkLabel" CUST_URL="$customLinkUrl" node -e '
      const fs = require("fs");
      const data = {
        appName: process.env.APP_NAME || "App",
        version: process.env.APP_VER || "1.0.0",
        links: []
      };
      if (process.env.CUST_URL) data.links.push({ label: process.env.CUST_LABEL || "Ozel Link", url: process.env.CUST_URL });
      if (process.env.PRIV_URL) data.links.push({ label: "Gizlilik Politikasi", url: process.env.PRIV_URL });
      if (process.env.ADS_URL) data.links.push({ label: "app-ads.txt / Gelistirici", url: process.env.ADS_URL });

      const js = `/* APKForge In-App Links Widget */
(function(){
  if (window.__apkforgeLinksInit) return;
  window.__apkforgeLinksInit = true;
  const CFG = ${JSON.stringify(data)};
  function mount(){
    if (!document.body || !CFG.links.length) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("aria-label", "Uygulama Bilgisi ve Linkler");
    btn.textContent = "i";
    Object.assign(btn.style, {
      position: "fixed", right: "12px", top: "12px", zIndex: "2147483646",
      width: "32px", height: "32px", borderRadius: "9999px",
      border: "1px solid rgba(255,255,255,0.28)",
      background: "rgba(17,24,39,0.78)", color: "#fff",
      fontFamily: "system-ui,sans-serif", fontWeight: "700", fontSize: "14px",
      cursor: "pointer", backdropFilter: "blur(6px)", boxShadow: "0 2px 8px rgba(0,0,0,0.28)"
    });
    const overlay = document.createElement("div");
    Object.assign(overlay.style, {
      position: "fixed", inset: "0", zIndex: "2147483647",
      background: "rgba(0,0,0,0.55)", display: "none",
      alignItems: "center", justifyContent: "center", padding: "16px"
    });
    const card = document.createElement("div");
    Object.assign(card.style, {
      width: "100%", maxWidth: "340px", borderRadius: "16px",
      background: "#111827", color: "#F9FAFB", padding: "18px",
      fontFamily: "system-ui,sans-serif", boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
      border: "1px solid rgba(255,255,255,0.12)"
    });
    const title = document.createElement("div");
    title.style.fontWeight = "700";
    title.style.fontSize = "16px";
    title.textContent = CFG.appName + " v" + CFG.version;
    card.appendChild(title);
    const list = document.createElement("div");
    list.style.marginTop = "12px";
    list.style.display = "flex";
    list.style.flexDirection = "column";
    list.style.gap = "8px";
    CFG.links.forEach(function(item){
      const a = document.createElement("a");
      a.href = item.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = item.label + "  ↗";
      Object.assign(a.style, {
        display: "block", padding: "10px 12px", borderRadius: "10px",
        background: "#1F2937", color: "#60A5FA", textDecoration: "none",
        fontSize: "14px", fontWeight: "600", border: "1px solid rgba(255,255,255,0.08)"
      });
      list.appendChild(a);
    });
    card.appendChild(list);
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "Kapat";
    Object.assign(closeBtn.style, {
      marginTop: "14px", width: "100%", padding: "10px", borderRadius: "10px",
      border: "none", background: "#374151", color: "#fff",
      fontWeight: "600", cursor: "pointer"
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
      fs.writeFileSync(process.argv[1], js, "utf8");
    ' "$webdir/apkforge-links.js"
    scripts_to_inject+=("apkforge-links.js")
    ok "Uygulama ici link widget'i eklendi"
  fi

  if [ "${#scripts_to_inject[@]}" -gt 0 ]; then
    SCRIPTS="${scripts_to_inject[*]}" node -e '
      const fs = require("fs");
      const file = process.argv[1];
      const scripts = (process.env.SCRIPTS || "").split(/\s+/).filter(Boolean);
      let html = fs.readFileSync(file, "utf8");
      for (const s of scripts) {
        const tag = `<script defer src="./${s}"></script>`;
        if (!html.includes(s)) {
          if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, "  " + tag + "\n</body>");
          else html += "\n" + tag + "\n";
        }
      }
      fs.writeFileSync(file, html, "utf8");
    ' "$index_html"
  fi
}

# ──────────────────────────────────────────────
# Android Manifest, strings.xml, build.gradle & Imzalama
# ──────────────────────────────────────────────
apply_android_metadata_and_signing(){
  local gdir="$1" cfgfile="$2" is_cap="$3"
  local appName appId versionName versionCode buildType orientation fullscreen admobAppId admobBannerId privacyUrl appAdsUrl customLinkLabel customLinkUrl cleartext

  appName=$(cfg_get "$cfgfile" "appName" "APKForgeApp")
  appId=$(cfg_get "$cfgfile" "appId" "com.apkforge.app")
  versionName=$(cfg_get "$cfgfile" "versionName" "1.0.0")
  versionCode=$(cfg_get "$cfgfile" "versionCode" "1")
  buildType=$(cfg_get "$cfgfile" "buildType" "debug")
  orientation=$(cfg_get "$cfgfile" "orientation" "unspecified")
  fullscreen=$(cfg_get "$cfgfile" "fullscreen" "0")
  admobAppId=$(cfg_get "$cfgfile" "admobAppId" "")
  admobBannerId=$(cfg_get "$cfgfile" "admobBannerId" "")
  privacyUrl=$(cfg_get "$cfgfile" "privacyUrl" "")
  appAdsUrl=$(cfg_get "$cfgfile" "appAdsUrl" "")
  customLinkLabel=$(cfg_get "$cfgfile" "customLinkLabel" "")
  customLinkUrl=$(cfg_get "$cfgfile" "customLinkUrl" "")
  cleartext=$(cfg_get "$cfgfile" "cleartext" "1")

  local ks_path="" ks_alias="" ks_pass=""
  if [ "$buildType" = "release" ]; then
    ensure_default_keystore
    if [ -f "$DEFAULT_KS_ENV" ]; then
      # shellcheck disable=SC1090
      . "$DEFAULT_KS_ENV"
      ks_path="$KS_PATH"; ks_alias="$KS_ALIAS"; ks_pass="$KS_PASS"
    fi
  fi

  GDIR="$gdir" IS_CAP="$is_cap" \
  V_APP_NAME="$appName" V_APP_ID="$appId" V_VER_NAME="$versionName" V_VER_CODE="$versionCode" \
  V_BUILD_TYPE="$buildType" V_ORIENTATION="$orientation" V_FULLSCREEN="$fullscreen" V_ADMOB_APP_ID="$admobAppId" V_ADMOB_BANNER_ID="$admobBannerId" \
  V_PRIV_URL="$privacyUrl" V_ADS_URL="$appAdsUrl" V_CUST_LABEL="$customLinkLabel" V_CUST_URL="$customLinkUrl" \
  V_CLEARTEXT="$cleartext" V_KS_PATH="$ks_path" V_KS_ALIAS="$ks_alias" V_KS_PASS="$ks_pass" \
  node -e '
    const fs = require("fs");
    const path = require("path");
    const gdir = process.env.GDIR;
    const isCap = process.env.IS_CAP === "1";

    function escXml(s) {
      return String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/\x27/g, "\\\x27");
    }

    // 1) strings.xml & apkforge_links.xml
    const valDir = path.join(gdir, "app/src/main/res/values");
    fs.mkdirSync(valDir, { recursive: true });
    const stringsPath = path.join(valDir, "strings.xml");
    if (fs.existsSync(stringsPath)) {
      let sxml = fs.readFileSync(stringsPath, "utf8");
      const nameVal = escXml(process.env.V_APP_NAME);
      for (const key of ["app_name", "title_activity_main"]) {
        const re = new RegExp(`(<string\\s+name="${key}"[^>]*>)[\\s\\S]*?(<\\/string>)`);
        if (re.test(sxml)) sxml = sxml.replace(re, `$1${nameVal}$2`);
      }
      fs.writeFileSync(stringsPath, sxml, "utf8");
    }

    const linksXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="apkforge_privacy_policy_url" translatable="false">${escXml(process.env.V_PRIV_URL)}</string>
    <string name="apkforge_app_ads_url" translatable="false">${escXml(process.env.V_ADS_URL)}</string>
    <string name="apkforge_custom_link_label" translatable="false">${escXml(process.env.V_CUST_LABEL)}</string>
    <string name="apkforge_custom_link_url" translatable="false">${escXml(process.env.V_CUST_URL)}</string>
    <string name="apkforge_admob_app_id" translatable="false">${escXml(process.env.V_ADMOB_APP_ID)}</string>
    <string name="apkforge_admob_banner_id" translatable="false">${escXml(process.env.V_ADMOB_BANNER_ID)}</string>
</resources>\n`;
    fs.writeFileSync(path.join(valDir, "apkforge_links.xml"), linksXml, "utf8");

    // 2) AndroidManifest.xml
    const manifestPath = path.join(gdir, "app/src/main/AndroidManifest.xml");
    if (fs.existsSync(manifestPath)) {
      let mf = fs.readFileSync(manifestPath, "utf8");

      function ensurePermission(perm) {
        if (!mf.includes(perm)) {
          mf = mf.replace(/(<manifest[^>]*>)/, `$1\n    <uses-permission android:name="${perm}" />`);
        }
      }
      ensurePermission("android.permission.INTERNET");
      ensurePermission("android.permission.ACCESS_NETWORK_STATE");
      if (process.env.V_ADMOB_APP_ID) {
        ensurePermission("com.google.android.gms.permission.AD_ID");
      }

      if (process.env.V_CLEARTEXT === "1" && !mf.includes("android:usesCleartextTraffic")) {
        mf = mf.replace(/<application\b/, `<application android:usesCleartextTraffic="true"`);
      }

      function upsertMeta(name, value) {
        if (!value) return;
        const safeVal = String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
        const re = new RegExp(`<meta-data[^>]*android:name="${name.replace(/\./g, "\\.")}"[^>]*\\/?>`, "g");
        const tag = `<meta-data android:name="${name}" android:value="${safeVal}" />`;
        if (re.test(mf)) {
          mf = mf.replace(re, tag);
        } else {
          mf = mf.replace(/<\/application>/, `        ${tag}\n    </application>`);
        }
      }

      upsertMeta("com.google.android.gms.ads.APPLICATION_ID", process.env.V_ADMOB_APP_ID);
      upsertMeta("apkforge.privacy_policy_url", process.env.V_PRIV_URL);
      upsertMeta("apkforge.app_ads_url", process.env.V_ADS_URL);
      upsertMeta("apkforge.custom_link_url", process.env.V_CUST_URL);
      upsertMeta("apkforge.custom_link_label", process.env.V_CUST_LABEL);

      const orientMap = { landscape: "sensorLandscape", portrait: "portrait", unspecified: "unspecified" };
      const orientVal = orientMap[process.env.V_ORIENTATION] || "unspecified";
      mf = mf.replace(/<activity\b[\s\S]*?<\/activity>/g, (block) => {
        if (!block.includes("android.intent.action.MAIN") && !block.includes("MainActivity")) return block;
        return block.replace(/<activity\b([^>]*)>/, (openTag, attrs) => {
          if (/android:screenOrientation\s*=/.test(attrs)) {
            return `<activity${attrs.replace(/android:screenOrientation\s*=\s*"[^"]*"/, `android:screenOrientation="${orientVal}"`)}>`;
          }
          return `<activity android:screenOrientation="${orientVal}"${attrs}>`;
        });
      });

      fs.writeFileSync(manifestPath, mf, "utf8");
    }

    const stylesPath = path.join(valDir, "styles.xml");
    if (fs.existsSync(stylesPath)) {
      let st = fs.readFileSync(stylesPath, "utf8");
      st = st.replace(/\n?\s*<!-- APKFORGE_FS_START -->[\s\S]*?<!-- APKFORGE_FS_END -->/g, "");
      if (process.env.V_FULLSCREEN === "1") {
        const fsItems = `\n        <!-- APKFORGE_FS_START -->\n        <item name="android:windowFullscreen">true</item>\n        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>\n        <!-- APKFORGE_FS_END -->`;
        if (/<style\s+name="AppTheme\.NoActionBar"[^>]*>/.test(st)) {
          st = st.replace(/(<style\s+name="AppTheme\.NoActionBar"[^>]*>)/, `$1${fsItems}`);
        } else if (/<style\s+name="AppTheme"[^>]*>/.test(st)) {
          st = st.replace(/(<style\s+name="AppTheme"[^>]*>)/, `$1${fsItems}`);
        }
      }
      fs.writeFileSync(stylesPath, st, "utf8");
    }

    // 3) app/build.gradle veya build.gradle.kts
    const gradleGroovy = path.join(gdir, "app/build.gradle");
    const gradleKts = path.join(gdir, "app/build.gradle.kts");

    if (fs.existsSync(gradleGroovy)) {
      let bg = fs.readFileSync(gradleGroovy, "utf8");
      if (process.env.V_APP_ID) {
        bg = bg.replace(/applicationId\s+["\x27][^"\x27]+["\x27]/, `applicationId "${process.env.V_APP_ID}"`);
      }
      if (process.env.V_VER_CODE) {
        bg = bg.replace(/versionCode\s+\d+/, `versionCode ${process.env.V_VER_CODE}`);
      }
      if (process.env.V_VER_NAME) {
        bg = bg.replace(/versionName\s+["\x27][^"\x27]+["\x27]/, `versionName "${process.env.V_VER_NAME}"`);
      }

      // Capacitor disi saf Android projesinde AdMob SDK ekle
      if (!isCap && process.env.V_ADMOB_APP_ID && !bg.includes("play-services-ads")) {
        bg = bg.replace(/dependencies\s*\{/, `dependencies {\n    implementation "com.google.android.gms:play-services-ads:23.6.0"`);
      }

      // Eski apkforge signingConfigs blogunu temizle
      bg = bg.replace(/\n\/\/ APKFORGE_SIGNING_START[\s\S]*?\/\/ APKFORGE_SIGNING_END\n?/g, "\n");
      // Release keystore konfigurasyonu
      if (process.env.V_BUILD_TYPE === "release" && process.env.V_KS_PATH) {
        const signingBlock = `
// APKFORGE_SIGNING_START
android {
    signingConfigs {
        apkforgeRelease {
            storeFile file(${JSON.stringify(process.env.V_KS_PATH)})
            storePassword ${JSON.stringify(process.env.V_KS_PASS)}
            keyAlias ${JSON.stringify(process.env.V_KS_ALIAS)}
            keyPassword ${JSON.stringify(process.env.V_KS_PASS)}
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.apkforgeRelease
        }
    }
}
// APKFORGE_SIGNING_END
`;
        bg += signingBlock;
      }
      fs.writeFileSync(gradleGroovy, bg, "utf8");
    } else if (fs.existsSync(gradleKts)) {
      let bg = fs.readFileSync(gradleKts, "utf8");
      if (process.env.V_APP_ID) {
        bg = bg.replace(/applicationId\s*=\s*"[^"]+"/, `applicationId = "${process.env.V_APP_ID}"`);
      }
      if (process.env.V_VER_CODE) {
        bg = bg.replace(/versionCode\s*=\s*\d+/, `versionCode = ${process.env.V_VER_CODE}`);
      }
      if (process.env.V_VER_NAME) {
        bg = bg.replace(/versionName\s*=\s*"[^"]+"/, `versionName = "${process.env.V_VER_NAME}"`);
      }
      if (!isCap && process.env.V_ADMOB_APP_ID && !bg.includes("play-services-ads")) {
        bg = bg.replace(/dependencies\s*\{/, `dependencies {\n    implementation("com.google.android.gms:play-services-ads:23.6.0")`);
      }
      bg = bg.replace(/\n\/\/ APKFORGE_SIGNING_START[\s\S]*?\/\/ APKFORGE_SIGNING_END\n?/g, "\n");
      if (process.env.V_BUILD_TYPE === "release" && process.env.V_KS_PATH) {
        const signingBlock = `
// APKFORGE_SIGNING_START
android {
    signingConfigs {
        create("apkforgeRelease") {
            storeFile = file(${JSON.stringify(process.env.V_KS_PATH)})
            storePassword = ${JSON.stringify(process.env.V_KS_PASS)}
            keyAlias = ${JSON.stringify(process.env.V_KS_ALIAS)}
            keyPassword = ${JSON.stringify(process.env.V_KS_PASS)}
        }
    }
    buildTypes {
        getByName("release") {
            signingConfig = signingConfigs.getByName("apkforgeRelease")
        }
    }
}
// APKFORGE_SIGNING_END
`;
        bg += signingBlock;
      }
      fs.writeFileSync(gradleKts, bg, "utf8");
    }
  '
  ok "AndroidManifest, surum ve imza ayarlari islendi."
}

# ──────────────────────────────────────────────
# Statik HTML / Web Projesi Hazirlama & Derleme
# ──────────────────────────────────────────────
detect_web_dir(){
  local dir="$1" d
  for d in dist build www out public "dist/spa" "build/web" ".output/public" docs; do
    if [ -f "$dir/$d/index.html" ]; then
      echo "$d"
      return 0
    fi
  done
  return 1
}

prepare_static_html_project(){
  local dir="$1" name="$2"
  info "Statik HTML/CSS/JS projesi Capacitor paketine donusturuluyor..."
  mkdir -p "$dir/www"

  local src_root="$dir"
  if [ ! -f "$dir/index.html" ]; then
    local sub
    for sub in public docs src dist build; do
      if [ -f "$dir/$sub/index.html" ]; then src_root="$dir/$sub"; break; fi
    done
  fi

  if [ "$src_root" = "$dir" ]; then
    local item base
    for item in "$dir"/* "$dir"/.[!.]*; do
      [ -e "$item" ] || continue
      base=$(basename "$item")
      case "$base" in
        .git|www|android|node_modules|.apkforge.json|package.json|package-lock.json|capacitor.config.*) continue ;;
      esac
      cp -r "$item" "$dir/www/"
    done
  else
    cp -r "$src_root"/. "$dir/www/"
  fi

  if [ ! -f "$dir/package.json" ]; then
    local pkg_name
    pkg_name=$(echo "${name,,}" | tr -cd 'a-z0-9-')
    [ -n "$pkg_name" ] || pkg_name="apkforge-app"
    printf '{"name":"%s","version":"1.0.0","private":true}\n' "$pkg_name" > "$dir/package.json"
  fi
  ok "Statik dosyalar www/ klasorune hazirlandi."
}

install_apk(){
  read -rp "APK telefona simdi kurulsun mu? [E/h]: " a
  case "$a" in [hHnN]*) return;; esac
  termux-open "$1"
}

build_project(){
  local dir="$1" name gdir is_cap=0 rc apk cfgfile
  name=$(basename "$dir")
  CURLOG="$LOGS/$name.log"
  : >"$CURLOG"
  cd "$dir" || return 1

  configure_project_options "$dir"
  cfgfile="$dir/.apkforge.json"

  local appName appId buildType iconPath iconBg admobAppId admobBannerId admobInterstitialId
  appName=$(cfg_get "$cfgfile" "appName" "$name")
  appId=$(cfg_get "$cfgfile" "appId" "com.apkforge.app")
  buildType=$(cfg_get "$cfgfile" "buildType" "debug")
  iconPath=$(cfg_get "$cfgfile" "iconPath" "")
  iconBg=$(cfg_get "$cfgfile" "iconBg" "#FFFFFF")
  admobAppId=$(cfg_get "$cfgfile" "admobAppId" "")
  admobBannerId=$(cfg_get "$cfgfile" "admobBannerId" "")
  admobInterstitialId=$(cfg_get "$cfgfile" "admobInterstitialId" "")

  has_cmd termux-wake-lock && termux-wake-lock

  # Proje turu tespiti: Gradle native mi, package.json web mi, statik HTML mi?
  if [ -f "gradlew" ] && [ ! -f "package.json" ]; then
    gdir="$dir"
  else
    if [ ! -f "package.json" ]; then
      if [ -f "index.html" ] || [ -f "public/index.html" ] || [ -f "docs/index.html" ] || [ -f "src/index.html" ]; then
        prepare_static_html_project "$dir" "$name"
      else
        err "Desteklenmeyen proje (package.json, index.html veya gradlew bulunamadi)."
        has_cmd termux-wake-unlock && termux-wake-unlock
        return 1
      fi
    fi

    is_cap=1
    run "npm install" npm install --legacy-peer-deps || return 1
    run "Capacitor 7 kurulumu" npm install --legacy-peer-deps @capacitor/core@7 @capacitor/android@7 || return 1
    run "Capacitor CLI" npm install --legacy-peer-deps -D @capacitor/cli@7 || return 1

    if [ -n "$admobAppId" ] || [ -n "$admobBannerId" ] || [ -n "$admobInterstitialId" ]; then
      if ! grep -q '"@capacitor-community/admob"' package.json 2>/dev/null; then
        run "AdMob Capacitor eklentisi kurulumu" npm install --legacy-peer-deps @capacitor-community/admob@7 || return 1
      fi
    fi

    if [ -f capacitor.config.ts ]; then
      run "TypeScript 5.9.3" npm install --legacy-peer-deps -D typescript@5.9.3 || return 1
    fi

    if grep -q '"build"' package.json; then
      run "Web build (npm run build)" npm run build || return 1
    fi

    local wd=""
    if [ -f capacitor.config.json ]; then
      wd=$(node -e 'try{console.log(require(process.argv[1]).webDir||"")}catch{}' "$dir/capacitor.config.json")
    fi
    if [ -z "$wd" ] || [ ! -d "$dir/$wd" ]; then
      wd=$(detect_web_dir "$dir") || true
    fi
    if [ -z "$wd" ]; then
      if [ -f "$dir/index.html" ]; then
        prepare_static_html_project "$dir" "$name"
        wd="www"
      else
        err "Web cikti klasoru (index.html) bulunamadi."
        return 1
      fi
    fi

    # capacitor.config.json olustur veya appId/appName guncelle
    if [ ! -f capacitor.config.ts ] && [ ! -f capacitor.config.js ]; then
      APP_ID="$appId" APP_NAME="$appName" WEB_DIR="$wd" node -e '
        const fs = require("fs");
        const p = "capacitor.config.json";
        let cfg = {};
        try { if (fs.existsSync(p)) cfg = JSON.parse(fs.readFileSync(p, "utf8")); } catch {}
        cfg.appId = process.env.APP_ID;
        cfg.appName = process.env.APP_NAME;
        cfg.webDir = process.env.WEB_DIR;
        fs.writeFileSync(p, JSON.stringify(cfg, null, 2) + "\n", "utf8");
      '
      ok "capacitor.config.json guncellendi (webDir=$wd)"
    fi

    # Web katmanina AdMob koprusu, app-ads.txt ve ozel linkleri ekle
    generate_app_ads_txt "$admobAppId" "$dir/$wd" "$name"
    inject_web_extras "$dir" "$dir/$wd" "$cfgfile"

    if [ -d android ]; then
      run "Capacitor sync" npx cap sync android || return 1
    else
      run "Android projesi olusturuluyor" npx cap add android || return 1
    fi
    gdir="$dir/android"
  fi

  [ -f "$gdir/gradlew" ] || { err "gradlew bulunamadi: $gdir"; return 1; }

  # Native projeler icin de app-ads.txt olustur
  [ "$is_cap" = "0" ] && generate_app_ads_txt "$admobAppId" "" "$name"

  # Ikon, AndroidManifest, AdMob, Linkler ve Release Keystore uygula
  apply_icon "$gdir" "$iconPath" "$iconBg"
  apply_android_metadata_and_signing "$gdir" "$cfgfile" "$is_cap"

  echo "sdk.dir=$ANDROID_HOME" > "$gdir/local.properties"
  grep -q "aapt2FromMavenOverride" "$gdir/gradle.properties" 2>/dev/null || \
    printf '\nandroid.aapt2FromMavenOverride=%s/bin/aapt2\n' "$PREFIX" >> "$gdir/gradle.properties"
  grep -q "org.gradle.jvmargs" "$gdir/gradle.properties" 2>/dev/null || \
    printf 'org.gradle.jvmargs=-Xmx1536m -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8\n' >> "$gdir/gradle.properties"

  local wp="$gdir/gradle/wrapper/gradle-wrapper.properties"
  if [ -f "$wp" ]; then
    sed -i 's/-all\.zip/-bin.zip/; s/^networkTimeout=.*/networkTimeout=600000/' "$wp" 2>/dev/null
    grep -q '^networkTimeout' "$wp" 2>/dev/null || echo "networkTimeout=600000" >> "$wp"
  fi
  chmod +x "$gdir/gradlew"

  local gradle_task="assembleDebug"
  local apk_glob="*outputs/apk/debug/*.apk"
  local out_suffix="debug"
  if [ "$buildType" = "release" ]; then
    gradle_task="assembleRelease"
    apk_glob="*outputs/apk/release/*.apk"
    out_suffix="release"
  fi

  info "Gradle build basladi ($gradle_task - ilk seferde 10-20 dk surebilir)"
  ( cd "$gdir" && ./gradlew --no-daemon "$gradle_task" 2>&1 | tee -a "$CURLOG" | grep --line-buffered -E '^> Task|BUILD|FAILED|ERROR'; exit "${PIPESTATUS[0]}" )
  rc=$?
  has_cmd termux-wake-unlock && termux-wake-unlock
  if [ $rc -ne 0 ]; then
    fail "$CURLOG"
    return 1
  fi

  apk=$(find "$gdir" -path "$apk_glob" ! -name "*-unsigned.apk" | head -1)
  if [ -z "$apk" ] && [ "$buildType" = "release" ]; then
    # Eger unsigned urettiyse apksigner ile imzala
    local unsig
    unsig=$(find "$gdir" -path "*outputs/apk/release/*-unsigned.apk" | head -1)
    if [ -n "$unsig" ] && [ -f "$DEFAULT_KS_ENV" ] && has_cmd apksigner; then
      # shellcheck disable=SC1090
      . "$DEFAULT_KS_ENV"
      info "Release APK apksigner ile imzalaniyor..."
      local signed_tmp="$gdir/app/build/outputs/apk/release/app-release-signed.apk"
      if apksigner sign --ks "$KS_PATH" --ks-key-alias "$KS_ALIAS" --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" --out "$signed_tmp" "$unsig" >>"$CURLOG" 2>&1; then
        apk="$signed_tmp"
        ok "apksigner ile imzalandi"
      fi
    fi
  fi

  if [ -z "$apk" ]; then
    err "APK cikti dosyasi bulunamadi"
    return 1
  fi

  local out_apk="$OUT/$name-$out_suffix.apk"
  cp "$apk" "$out_apk"
  if [ -d "$HOME/storage/downloads" ]; then
    cp "$apk" "$HOME/storage/downloads/$name-$out_suffix.apk" && ok "Indirilenler (Downloads) klasorune kopyalandi"
  fi

  echo
  ok "${B}APK HAZIR:${N} $out_apk (${D}$(du -h "$out_apk" | cut -f1)${N})"
  if [ -n "$admobAppId" ]; then
    info "AdMob App ID: $admobAppId"
    [ -f "$OUT/$name-app-ads.txt" ] && info "app-ads.txt: $OUT/$name-app-ads.txt (Sitenizin kok dizinine yukleyin)"
  fi
  install_apk "$out_apk"
}

# ──────────────────────────────────────────────
# Menuler
# ──────────────────────────────────────────────
import_project(){
  banner
  echo "${B}Proje Aktar & APK Yap${N}"
  echo "${D}Desteklenenler:${N}"
  echo "${D} - GitHub linki: https://github.com/kullanici/repo (veya /tree/dal)${N}"
  echo "${D} - Yerel klasor: ~/storage/downloads/projem${N}"
  echo
  read -rp "GitHub linki veya klasor yolu (0=geri): " raw
  [ -z "$raw" ] || [ "$raw" = "0" ] && return

  local expanded
  expanded=$(expand_user_path "$raw")
  if [ -d "$expanded" ]; then
    local name dir
    name=$(basename "${expanded%/}")
    dir="$PROJ/$name"
    if [ "$expanded" != "$dir" ]; then
      rm -rf "$dir"
      cp -r "$expanded" "$dir"
    fi
    ok "Yerel proje aktarildi: $dir"
    build_project "$dir"
    pause
    return
  fi

  local url="$raw" branch=""
  url="${url%/}"
  # https://github.com/user/repo/tree/branch destegi
  if [[ "$url" =~ ^(https://github\.com/[^/]+/[^/]+)/tree/([^/]+)$ ]]; then
    url="${BASH_REMATCH[1]}"
    branch="${BASH_REMATCH[2]}"
  fi
  url="${url%.git}"

  # kullanici/repo kisa yazim destegi
  if [[ "$url" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]]; then
    url="https://github.com/$url"
  fi

  if ! [[ "$url" =~ ^https://github\.com/[^/]+/[^/]+$ ]]; then
    err "Gecersiz GitHub linki veya klasor yolu."
    pause
    return
  fi

  local name="${url##*/}" dir
  dir="$PROJ/$name"
  if [ -d "$dir/.git" ]; then
    info "Proje zaten var, guncelleniyor..."
    git -C "$dir" pull --ff-only >/dev/null 2>&1 || warn "Pull yapilamadi, mevcut dosyalarla devam ediliyor"
  else
    info "Repo indiriliyor..."
    local clone_args=(git clone --depth 1)
    [ -n "$branch" ] && clone_args+=(-b "$branch")
    if ! "${clone_args[@]}" "$url" "$dir" 2>&1 | tail -5; then
      err "Indirilemedi (baglanti veya private repo sorunu olabilir)"
      pause
      return
    fi
    [ -d "$dir" ] || { err "Klasor olusturulamadi"; pause; return; }
  fi

  ok "Proje hazir: $dir"
  build_project "$dir"
  pause
}

projects_menu(){
  banner
  echo "${B}Projelerim${N}"
  local i=0 list=() d n act
  for d in "$PROJ"/*/; do
    if [ -d "$d" ]; then
      list+=("${d%/}")
      i=$((i+1))
      echo " $i) $(basename "$d")"
    fi
  done
  if [ $i -eq 0 ]; then
    echo "Henuz proje yok."
    pause
    return
  fi
  read -rp "Proje numarasi (0=geri): " n
  [[ "$n" =~ ^[0-9]+$ ]] && [ "$n" -ge 1 ] && [ "$n" -le "$i" ] || return
  d="${list[$((n-1))]}"

  echo
  echo " 1) Guncelle ve yeniden derle (APK yap)"
  echo " 2) Log dosyasini goruntule"
  echo " 3) Projeyi sil"
  echo " 0) Geri"
  read -rp "> " act
  case "$act" in
    1)
      [ -d "$d/.git" ] && git -C "$d" pull --ff-only >/dev/null 2>&1 && ok "Repo guncellendi"
      build_project "$d"
      pause
      ;;
    2)
      local lf="$LOGS/$(basename "$d").log"
      if [ -f "$lf" ]; then tail -40 "$lf"; else echo "Log yok."; fi
      pause
      ;;
    3)
      read -rp "Silinsin mi ($(basename "$d"))? [e/H]: " cfm
      case "$cfm" in [eEyY]*) rm -rf "$d" && ok "Silindi";; esac
      pause
      ;;
  esac
}

WEB_PID=""
cleanup_web_panel(){
  [ -n "$WEB_PID" ] && kill "$WEB_PID" >/dev/null 2>&1 || true
}
trap cleanup_web_panel EXIT

open_web_panel(){
  local mode="${1:-interactive}"
  if ! has_cmd node; then
    err "Web paneli icin Node.js gerekli. Menuden 6) ile kurun."
    [ "$mode" = "interactive" ] && pause
    return 1
  fi
  local portfile="$LOGS/.web_port"
  if [ -n "$WEB_PID" ] && kill -0 "$WEB_PID" >/dev/null 2>&1 && [ -f "$portfile" ]; then
    local p
    p=$(cat "$portfile")
    ok "APK Web Paneli acik: http://localhost:$p"
    has_cmd termux-open-url && termux-open-url "http://127.0.0.1:$p" || { has_cmd termux-open && termux-open "http://127.0.0.1:$p"; }
    [ "$mode" = "interactive" ] && pause
    return 0
  fi

  rm -f "$portfile"
  OUT_DIR="$OUT" PORT_FILE="$portfile" node -e '
    const fs = require("fs");
    const path = require("path");
    const os = require("os");
    const http = require("http");
    const OUT = process.env.OUT_DIR;
    const PORT_FILE = process.env.PORT_FILE;
    let activePort = 8090;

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
      return fs.readdirSync(OUT)
        .filter(f => f.endsWith(".apk") || f.endsWith("-app-ads.txt"))
        .map(f => {
          const st = fs.statSync(path.join(OUT, f));
          const isApk = f.endsWith(".apk");
          const kind = isApk ? (/-release\.apk$/i.test(f) ? "release" : "debug") : "app-ads";
          return {
            name: f, isApk, kind, size: st.size,
            sizeText: isApk ? (st.size / 1048576).toFixed(2) + " MB" : st.size + " B",
            mtime: st.mtimeMs, dateText: st.mtime.toLocaleString("tr-TR")
          };
        }).sort((a, b) => b.mtime - a.mtime);
    }
    function renderHtml(port) {
      const lanUrl = "http://" + getLanIp() + ":" + port;
      const localUrl = "http://localhost:" + port;
      const outEsc = OUT.replace(/&/g, "&amp;").replace(/</g, "&lt;");
      return `<!doctype html><html lang="tr"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>APK FORGE - APK Indirme Merkezi</title><style>
:root{--bg:#0b1120;--card:#111827;--card2:#1e293b;--txt:#f8fafc;--muted:#94a3b8;--pri:#3b82f6;--ok:#10b981;--warn:#f59e0b;--err:#ef4444;--bd:rgba(148,163,184,.18)}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:radial-gradient(circle at top,#172554 0,var(--bg) 52%);color:var(--txt);min-height:100vh}
.wrap{max-width:920px;margin:0 auto;padding:20px 14px 48px}.head{display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between;background:rgba(17,24,39,.85);border:1px solid var(--bd);border-radius:18px;padding:18px}
.head h1{margin:0;font-size:20px}.head p{margin:6px 0 0;color:var(--muted);font-size:13px;word-break:break-all}.urls{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.pill{display:inline-flex;align-items:center;gap:8px;background:var(--card2);border:1px solid var(--bd);border-radius:999px;padding:6px 12px;font-size:12px;color:#cbd5e1}
.toolbar{display:flex;gap:10px;margin:16px 0}.search{flex:1;background:var(--card);border:1px solid var(--bd);color:var(--txt);border-radius:12px;padding:11px 14px;font-size:14px}
.btn{border:none;border-radius:11px;padding:10px 16px;font-size:14px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;text-decoration:none}
.btn-pri{background:var(--pri);color:#fff}.btn-sec{background:var(--card2);color:#e2e8f0;border:1px solid var(--bd)}
.btn-del{background:rgba(239,68,68,.14);color:#fca5a5;border:1px solid rgba(239,68,68,.28)}.stats{color:var(--muted);font-size:13px;margin-bottom:12px}
.grid{display:grid;gap:12px}.card{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:16px}
.fname{font-weight:700;font-size:16px;word-break:break-all}.badge{font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;margin-left:8px}
.b-release{background:rgba(16,185,129,.16);color:#34d399}.b-debug{background:rgba(245,158,11,.16);color:#fbbf24}.b-ads{background:rgba(59,130,246,.16);color:#93c5fd}
.meta{margin-top:6px;color:var(--muted);font-size:13px}.actions{display:flex;gap:8px}.empty{text-align:center;padding:42px 16px;background:var(--card);border:1px dashed var(--bd);border-radius:16px;color:var(--muted)}
</style></head><body><div class="wrap"><div class="head"><div><h1>APK FORGE — Uygulama &amp; APK Paneli</h1><p>Klasor: <code>${outEsc}</code></p>
<div class="urls"><span class="pill">Yerel: <b>${localUrl}</b></span><span class="pill">Ayni Wi-Fi: <b>${lanUrl}</b></span></div></div>
<button class="btn btn-sec" onclick="loadList()">Yenile</button></div>
<div class="toolbar"><input id="q" class="search" type="search" placeholder="APK veya dosya ara..." oninput="render()"/></div>
<div id="stats" class="stats"></div><div id="list" class="grid"></div></div>
<script>
let items=[];
async function loadList(){const r=await fetch("/api/apks");const d=await r.json();items=d.files||[];render();}
async function delFile(n){if(!confirm(n+" silinsin mi?"))return;await fetch("/api/apks/"+encodeURIComponent(n),{method:"DELETE"});await loadList();}
function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function render(){
  const q=(document.getElementById("q").value||"").toLowerCase();
  const f=items.filter(x=>x.name.toLowerCase().includes(q));
  const apks=f.filter(x=>x.isApk);
  const mb=apks.reduce((s,x)=>s+x.size,0)/1048576;
  document.getElementById("stats").textContent=apks.length+" APK ("+mb.toFixed(2)+" MB) • Toplam "+f.length+" dosya";
  const box=document.getElementById("list");
  if(!f.length){box.innerHTML="<div class=empty>Henuz APK yok.</div>";return;}
  box.innerHTML=f.map(x=>{
    const cls=x.kind==="release"?"b-release":(x.kind==="debug"?"b-debug":"b-ads");
    const lbl=x.kind==="release"?"Imzali Release":(x.kind==="debug"?"Debug":"app-ads.txt");
    const enc=encodeURIComponent(x.name);
    return "<div class=card><div><div><span class=fname>"+esc(x.name)+"</span><span class=\\"badge "+cls+"\\">"+lbl+"</span></div><div class=meta>"+esc(x.sizeText)+" • "+esc(x.dateText)+"</div></div><div class=actions><a class=\\"btn btn-pri\\" href=\\"/download/"+enc+"\\" download=\\""+esc(x.name)+"\\">Indir</a><button class=\\"btn btn-del\\" onclick=\\"delFile("+JSON.stringify(x.name)+")\\">Sil</button></div></div>";
  }).join("");
}
loadList();
</script></body></html>`;
    }
    const server = http.createServer((req, res) => {
      const u = new URL(req.url || "/", "http://localhost");
      const p = decodeURIComponent(u.pathname);
      if (req.method === "GET" && p === "/") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(renderHtml(activePort));
      }
      if (req.method === "GET" && p === "/api/apks") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify({ outDir: OUT, files: listOutFiles() }));
      }
      if (req.method === "GET" && p.startsWith("/download/")) {
        const fn = path.basename(p.slice("/download/".length));
        const full = path.resolve(OUT, fn);
        if (!full.startsWith(path.resolve(OUT) + path.sep) || !fs.existsSync(full)) {
          res.writeHead(404); return res.end("Bulunamadi");
        }
        const st = fs.statSync(full);
        const ct = fn.endsWith(".apk") ? "application/vnd.android.package-archive" : "text/plain; charset=utf-8";
        res.writeHead(200, { "Content-Type": ct, "Content-Length": st.size, "Content-Disposition": `attachment; filename="${fn.replace(/"/g,"")}"` });
        return fs.createReadStream(full).pipe(res);
      }
      if (req.method === "DELETE" && p.startsWith("/api/apks/")) {
        const fn = path.basename(p.slice("/api/apks/".length));
        const full = path.resolve(OUT, fn);
        if (!full.startsWith(path.resolve(OUT) + path.sep) || !fs.existsSync(full)) {
          res.writeHead(404); return res.end("{}");
        }
        fs.unlinkSync(full);
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end("{\"ok\":true}");
      }
      res.writeHead(404); res.end("Bulunamadi");
    });
    const tryListen = (port) => {
      server.once("error", (e) => {
        if (e.code === "EADDRINUSE" && port < 8110) tryListen(port + 1);
        else process.exit(1);
      });
      server.listen(port, "0.0.0.0", () => {
        activePort = port;
        fs.writeFileSync(PORT_FILE, String(port), "utf8");
      });
    };
    tryListen(8090);
  ' >/dev/null 2>&1 &
  WEB_PID=$!

  local tries=0
  while [ ! -f "$portfile" ] && [ $tries -lt 25 ]; do
    sleep 0.2
    tries=$((tries+1))
  done
  if [ ! -f "$portfile" ]; then
    err "Localhost paneli baslatilamadi."
    [ "$mode" = "interactive" ] && pause
    return 1
  fi
  local p lan_ip
  p=$(cat "$portfile")
  lan_ip=$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1); exit}}')
  ok "APK Web Paneli acik: http://localhost:$p"
  [ -n "$lan_ip" ] && info "Ayni Wi-Fi'dan erisim: http://$lan_ip:$p"
  info "Klasor: $OUT"
  has_cmd termux-open-url && termux-open-url "http://127.0.0.1:$p" || { has_cmd termux-open && termux-open "http://127.0.0.1:$p"; }
  if [ "$mode" = "interactive" ]; then
    pause
  fi
}

apks_menu(){
  banner
  echo "${B}APK'larim & Localhost Paneli${N}"
  echo " ${C}w)${N} Localhost Web Panelini Ac (tarayicida listele & indir)"
  local i=0 list=() f n act raw
  for f in "$OUT"/*.apk; do
    if [ -f "$f" ]; then
      list+=("$f")
      i=$((i+1))
      echo " $i) $(basename "$f")  (${D}$(du -h "$f" | cut -f1)${N})"
    fi
  done
  if [ $i -eq 0 ]; then
    echo
    echo "Henuz APK yok."
    read -rp "Secim (w=Web Paneli, Enter=geri): " raw
    case "$raw" in [wW]*) open_web_panel "interactive";; esac
    return
  fi
  echo
  read -rp "APK numarasi veya 'w' (0=geri): " raw
  case "$raw" in [wW]*) open_web_panel "interactive"; return;; esac
  n="$raw"
  [[ "$n" =~ ^[0-9]+$ ]] && [ "$n" -ge 1 ] && [ "$n" -le "$i" ] || return
  f="${list[$((n-1))]}"

  echo
  echo " 1) Telefona kur / Ac"
  echo " 2) Localhost Web Panelinde ac"
  echo " 3) Imzayi dogrula (apksigner)"
  echo " 4) APK'yi sil"
  echo " 0) Geri"
  read -rp "> " act
  case "$act" in
    1) termux-open "$f" ;;
    2) open_web_panel "interactive" ;;
    3)
      if has_cmd apksigner; then
        apksigner verify --print-certs "$f" 2>&1 | head -20
      else
        err "apksigner kurulu degil"
      fi
      pause
      ;;
    4)
      rm -f "$f" && ok "Silindi"
      pause
      ;;
  esac
}

keystore_menu(){
  banner
  echo "${B}Release Imza Anahtari (Keystore) Yonetimi${N}"
  if [ -f "$DEFAULT_KS" ]; then
    ok "Keystore mevcut: $DEFAULT_KS"
    if [ -f "$DEFAULT_KS_ENV" ] && has_cmd keytool; then
      # shellcheck disable=SC1090
      . "$DEFAULT_KS_ENV"
      keytool -list -v -keystore "$KS_PATH" -storepass "$KS_PASS" 2>/dev/null | grep -E "Alias name|Creation date|Valid from|SHA256" | head -8
    fi
  else
    warn "Henuz Keystore olusturulmamis."
  fi
  echo
  echo " 1) Eksikse olustur"
  echo " 2) Sifirdan yeni Keystore olustur (dikkat: eski anahtar silinir!)"
  echo " 0) Geri"
  read -rp "> " act
  case "$act" in
    1) ensure_default_keystore; pause ;;
    2)
      read -rp "Eski Keystore uzerine yazilacak. Emin misiniz? [e/H]: " cfm
      case "$cfm" in
        [eEyY]*)
          rm -f "$DEFAULT_KS" "$DEFAULT_KS_ENV"
          ensure_default_keystore
          ;;
      esac
      pause
      ;;
  esac
}

# ──────────────────────────────────────────────
# CLI Argumanlari & Web Studio / Ana Dongu
# ──────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# apkforge.mjs-deki dirnaq xetasini duzeldir ve yarimciq paketleri tamamlayir
prepare_web_studio(){
  sed -i "s/'Dpkg::Options::=\"--force-confold\"',/\"Dpkg::Options::=--force-confold\",/" "$SCRIPT_DIR/apkforge.mjs"
  if has_cmd dpkg; then
    dpkg --force-confold --configure -a || warn "dpkg yarimciq paketleri tamamlaya bilmedi."
  fi
  # Web Studio Git/Node/npm/aapt2/ImageMagick-i 'which' ile axtarir
  if ! has_cmd which && has_cmd pkg; then
    pkg install -y which || warn "which paketi qurulmadi."
  fi
}

case "${1:-}" in
  --setup)
    setup_env "auto"
    exit $?
    ;;
  --doctor)
    doctor
    exit 0
    ;;
  --web)
    if [ -f "$SCRIPT_DIR/apkforge.mjs" ] && [ -f "$SCRIPT_DIR/apkforge-ui.mjs" ] && has_cmd node; then
      prepare_web_studio
      exec node "$SCRIPT_DIR/apkforge.mjs"
    fi
    open_web_panel "daemon"
    echo "Kapatmak icin Ctrl+C basin..."
    wait "$WEB_PID"
    exit 0
    ;;
  --cli)
    shift
    ;;
  --help|-h)
    echo "Kullanim: bash apkforge.sh [--setup | --doctor | --web | --cli | --help]"
    exit 0
    ;;
esac

# Eger tam Web Studio dosyalari yanindaysa Termux'ta da dogrudan localhost Web Studio ac
if [ -f "$SCRIPT_DIR/apkforge.mjs" ] && [ -f "$SCRIPT_DIR/apkforge-ui.mjs" ] && [ "${1:-}" != "--cli" ]; then
  if ! has_cmd node && has_cmd pkg; then
    info "Web Studio icin Node.js kuruluyor..."
    pkg update -y && DEBIAN_FRONTEND=noninteractive pkg install -y -o Dpkg::Options::="--force-confold" nodejs termux-api
  fi
  if [ ! -d "$HOME/storage" ] && has_cmd termux-setup-storage; then
    termux-setup-storage
  fi
  if has_cmd node; then
    prepare_web_studio
    exec node "$SCRIPT_DIR/apkforge.mjs"
  fi
fi

# Ilk acilista eksik tum kurulumlari otomatik kur
ensure_env_at_startup

while true; do
  banner
  echo " ${B}1)${N} Proje aktar (GitHub / Klasor) + APK yap"
  echo " ${B}2)${N} Projelerim (yeniden derle / log / sil)"
  echo " ${B}3)${N} APK'larim (localhost / kur / imza kontrol / sil)"
  echo " ${B}4)${N} Keystore (Imza anahtari) yonetimi"
  echo " ${B}5)${N} Ortam kontrolu (Doctor)"
  echo " ${B}6)${N} Tum kurulumlari kur / onar"
  echo " ${B}7)${N} APK Web Paneli (localhost ac & indir)"
  echo " ${B}0)${N} Cikis"
  echo
  read -rp "> " c
  case "$c" in
    1) import_project ;;
    2) projects_menu ;;
    3) apks_menu ;;
    4) keystore_menu ;;
    5) doctor ;;
    6) setup_env "interactive" ;;
    7) open_web_panel "interactive" ;;
    0) exit 0 ;;
  esac
done
