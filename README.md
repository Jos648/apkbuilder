# APK FORGE v2 — Localhost Web Studio (Windows + Android Termux)

GitHub repolarını (React/Vite/Vue/Next/Capacitor, saf HTML/CSS/JS statik projeler ve Android Gradle projeleri) veya yerel klasörleri **tamamen `localhost` web arayüzü üzerinden** yönetip **APK**'ya dönüştüren araç.

## Çalıştırma

### Windows (PowerShell veya Çift Tık)
```powershell
.\apkforge.bat
```
veya:
```powershell
node apkforge.mjs
```

### Android (Termux)
Klasördeki `apkforge.sh`, `apkforge.mjs` ve `apkforge-ui.mjs` dosyalarını Termux'a kopyalayın:
```bash
chmod +x apkforge.sh
bash apkforge.sh
```
> Başlattığınızda tarayıcınızda **`http://localhost:8090`** açılır ve tüm işlemler buradan yapılır.

## Web Studio Özellikleri (`http://localhost:8090`)

1. **Yeni APK Oluştur:**
   - GitHub linki (`/tree/dal`, `kullanici/repo` dahil) veya yerel klasör yolu
   - Uygulama Adı, Paket ID (`com.sirket.uygulama`), `versionName`, `versionCode`, **Debug / İmzalı Release APK** seçimi
   - **Ekran Yönü & Oyun Modu:** Otomatik (Dikey + Yatay), Düz/Dikey (`portrait`), **Yan/Yatay (`sensorLandscape` — oyunlar için)** ve **Tam Ekran / Status Bar gizleme** seçeneği
   - **İkon Yükleme (`+icon`):** Tarayıcıdan doğrudan görsel yükleme (önizlemeli), URL/yol ve adaptif arka plan renk seçici
   - **AdMob & Özel Linkler:** Tek tıkla Google Test ID doldurma, App ID / Banner / Interstitial ID, otomatik `app-ads.txt` üretimi, Gizlilik Politikası ve uygulama içi `(i)` özel link widget'ı
   - **Canlı Konsol:** `npm install`, Capacitor sync, ikon işleme ve Gradle build çıktıları anlık olarak sağdaki konsolda akar
2. **Projelerim:** Kayıtlı projeleri görüntüleme, ayarlarını forma yükleme, `git pull` + yeniden derleme ve silme
3. **APK'lar & İndir:** Tüm `.apk` ve `*-app-ads.txt` dosyalarını arama, tarayıcıdan indirme, aynı Wi-Fi'daki telefondan LAN adresiyle indirme, `adb` / `termux-open` ile telefona kurma ve silme
4. **Kurulum & Keystore:** Eksik Android SDK / JDK / Git / Keystore kontrolü ve tarayıcıdan tek tıkla canlı kurulum/onarım

## Komut Satırı Seçenekleri

- `--setup` — Web arayüzü açmadan doğrudan kurulum yapar.
- `--doctor` — Kurulu araçları konsolda listeler.
- `--cli` *(Termux `apkforge.sh`)* — Web Studio yerine terminal menüsü ile açar.
