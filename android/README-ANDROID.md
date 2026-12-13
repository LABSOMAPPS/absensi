# Aplikasi Android "Absensi Labsoma"

Aplikasi Android yang membuka Absensi Labsoma (GitHub Pages) dengan fitur khas Android:
- Ikon & nama aplikasi **Absensi Labsoma**, layar pembuka (splash) berlogo.
- Tombol **Kembali** menutup pop-up / menu / kembali ke menu sebelumnya; di menu awal perlu
  ditekan 2× untuk keluar.
- **Notifikasi**: hasil presensi & pemberitahuan saat aplikasi di latar belakang, file tersimpan,
  dan **Pengingat Absen** harian (menu akun → Pengingat Absen; Jum'at dilewati).
- Unggah/ambil **foto** (kamera/galeri), **simpan Excel & barcode** ke folder Download, **cetak / PDF**.
- Halaman "Tidak ada koneksi" dengan tombol Coba lagi.

## 1. Atur alamat web
Buka `app/build.gradle.kts`, ganti baris:
```
val alamatWeb = "https://USERNAME.github.io/NAMA-REPO/"
```
dengan alamat GitHub Pages aplikasi Anda (saat ini: https://labsomapps.github.io/absensi/).

## 2. Buat APK tanpa Android Studio (GitHub Actions)
1. Unggah folder `android/` dan `.github/workflows/android-apk.yml` ke repo GitHub yang sama.
2. (Sangat disarankan) Isi **Settings → Secrets and variables → Actions → New repository secret**:
   `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD` (nilainya ada di file
   kunci yang dikirim terpisah). Dengan kunci tetap, versi baru bisa dipasang menimpa versi lama.
3. Buka tab **Actions → Build APK Absensi Labsoma → Run workflow**.
4. Setelah selesai (±5 menit), buka hasil run → bagian **Artifacts** → unduh `AbsensiLabsoma-APK`
   (berisi file .apk). Salin ke HP lalu pasang (izinkan "pasang dari sumber tidak dikenal").

## 3. Atau dengan Android Studio
Open folder `android/` → tunggu sinkron Gradle → **Build → Build APK(s)**.
