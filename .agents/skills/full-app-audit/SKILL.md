---
name: full-app-audit
description: Audit menyeluruh untuk aplikasi hybrid Capacitor/Android, sambungan server/API, pengalaman pengguna di telefon, dan konfigurasi GitHub Actions APK build.
---

# Full Hybrid App Pre-Release Audit

Lakukan semakan menyeluruh berasaskan bukti fail sebenar di dalam repository ini. Jangan ubah kod secara automatik semasa fasa laporan; nyatakan nama fail dan nombor baris yang tepat bagi setiap isu.

## Fasa 1: Keselamatan, Server & Data Pelanggan
- Kesan sebarang API key rahsia, token, kata laluan signing, atau URL sensitif yang tertanam secara keras (*hardcoded*) dalam kod sumber atau `.github/workflows/*`.
- Semak pengendalian pemboleh ubah persekitaran (`.env`, `VITE_*` atau pemboleh ubah frontend) supaya hanya kunci awam didedahkan.
- Periksa sambungan server (termasuk keadaan server *cold start* / lambat membalas, *timeout*, CORS, dan mesej ralat jika sambungan terputus).
- Semak keselamatan akses data supaya pengguna hanya boleh melihat dan mengurus rekod tempahan atau invois milik mereka sendiri.

## Fasa 2: UI/UX & Aliran Pengguna di Telefon
- Jejak aliran utama dari mula hingga akhir: log masuk/akses pengguna, proses membuat tempahan, semakan sejarah pesanan, dan paparan/muat turun invois.
- Kesan ralat responsif pada skrin kecil (butang terlalu rapat, teks terpotong, papan kekunci telefon menutup ruang input borang).
- Pastikan semua keadaan mempunyai paparan yang jelas: *loading state* (semasa menunggu server), *empty state* (jika tiada rekod), dan *error state* (jika rangkaian terganggu).

## Fasa 3: Konfigurasi Android & GitHub Actions Build APK
- Semak `package.json`, konfigurasi Capacitor (`capacitor.config.*`), `variables.gradle` / `build.gradle`, dan `AndroidManifest.xml` (versi SDK, versi Java, `allowBackup`, `usesCleartextTraffic`, kebenaran tidak perlu, dan tetapan `file_paths.xml`).
- Semak fail workflow di `.github/workflows/*.yml`: pastikan pemasangan dependency, arahan `build` web, `cap sync android`, tetapan Java/Gradle, *signing keystore* (menggunakan GitHub Secrets), serta langkah muat naik artifak `.apk` tersusun tanpa ralat.
- Sahkan tetapan ikon aplikasi, *splash screen*, `versionCode`, dan `versionName` sedia untuk pengeluaran (*release*).

## Format Laporan
Susun semua penemuan mengikut tahap: **Critical**, **High**, **Medium**, dan **Low**. Bagi setiap isu, sertakan:
1. **Fail & Baris**
2. **Penerangan Isu & Kesan Kepada Pengguna**
3. **Langkah Pembaikan Tepat**
4. 
