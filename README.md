# Sistem Absensi & Database Labsoma — Pondok Pesantren Sidogiri

Tampilan (frontend) di-hosting di **GitHub Pages**, data & logika (backend) tetap di **Google Apps Script + Google Sheets**.

```
GitHub Pages (index.html)  ──fetch POST──►  Apps Script Web App (Code.gs)  ──►  Google Sheets
```

## Isi repository

| File | Keterangan |
|---|---|
| `index.html` | Seluruh tampilan aplikasi (diunggah ke GitHub) |
| `apps-script/Code.gs` | Salinan kode backend — **ditempel di editor Apps Script**, bukan dijalankan dari GitHub |

## Langkah pemasangan

### 1. Backend (Apps Script)
1. Buka proyek Apps Script spreadsheet Labsoma.
2. Ganti seluruh isi `Code.gs` dengan `apps-script/Code.gs`.
3. File `Index.html` di Apps Script **boleh dihapus** (tidak dipakai lagi).
4. **Terapkan → Kelola deployment → ✏️ Edit → Versi: Versi baru → Terapkan**
   - Jalankan sebagai: **Saya**
   - Yang memiliki akses: **Siapa saja** (Anyone) — *bukan* "Siapa saja yang memiliki Akun Google"
5. Salin **URL aplikasi web** (berakhiran `/exec`).
6. Uji: buka URL itu di browser → harus muncul `{"ok":true,"app":"API Absensi Labsoma","status":"online",...}`.

> Jika mengedit deployment yang sudah ada, URL-nya tetap sama. Jika membuat *Deployment baru*, URL-nya berubah dan harus diperbarui di `index.html`.

### 2. Frontend (GitHub Pages)
1. Buka `index.html`, cari baris:
   ```js
   const API_URL = 'https://script.google.com/macros/s/GANTI_DENGAN_ID_DEPLOYMENT_ANDA/exec';
   ```
   ganti dengan URL dari langkah 1.5.
2. Unggah `index.html` ke repository GitHub (nama file harus **huruf kecil** `index.html`).
3. Repository → **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**.
4. Tunggu ±1 menit, aplikasi bisa dibuka di `https://<username>.github.io/<nama-repo>/`.

### 3. Pertama kali dibuka
Muncul layar **Buat Akun Admin Pertama**. Setelah itu buat akun Pimpinan/Guru di menu **Pengguna** (bisa otomatis dengan **Buat Akun Otomatis**).

## Keamanan
- Isi `index.html` boleh publik — **tidak ada data atau password di dalamnya**.
- Semua data hanya bisa diambil setelah login; hak akses (Admin / Pimpinan / Guru) diperiksa di server (`api()` di `Code.gs`).
- Password disimpan sebagai hash + salt + *pepper* rahasia (Script Properties).
- Disarankan repository **Private** jika memakai GitHub Pro/Team; jika Public, aman selama `Code.gs` asli tidak memuat rahasia (pepper otomatis tersimpan di Script Properties, bukan di kode).

## Pemecahan masalah

| Gejala | Penyebab & solusi |
|---|---|
| "API_URL belum diisi" | Isi `API_URL` di `index.html` |
| "Tidak bisa terhubung ke server" | Internet putus, atau URL salah (harus berakhiran `/exec`, bukan `/dev`) |
| "Balasan server tidak valid" | Akses deployment bukan **Siapa saja**, atau lupa membuat **Versi baru** setelah mengganti Code.gs |
| Perubahan Code.gs tidak berefek | Wajib **Kelola deployment → Edit → Versi baru** setiap kali Code.gs diubah |
| Perubahan index.html tidak muncul | Tunggu GitHub Pages ±1 menit, lalu muat ulang dengan Ctrl+F5 |

## Jam WIS (Istiwa) & Kirim Tap Kiosk ke BPSTI (v3.3)
Jam di header dan jam tap kiosk memakai WIS (Istiwa), rumus sama dengan kiosk BPSTI. Tanggal tetap berganti pukul 00:00 WIB.

Sinkron BPSTI → **Kirim Tap Kiosk ke BPSTI** (sakelar). Saat aktif, setiap tap di Kiosk Presensi
juga dikirim ke Presensi > Absen Digital BPSTI (`page.php?proses-absensi`), dan jam kiosk memakai
**WIS (Istiwa)** dengan rumus yang sama seperti kiosk BPSTI. Hasil kiriman terakhir tampil di modal.

## Foto Peserta & Cek Kiriman BPSTI (v3.4)
- Data Peserta → Edit/Tambah → **Pilih / Ambil Foto**. Foto dikompres di browser lalu disimpan di Google Drive
  (folder "Foto Peserta Labsoma", dibagikan "siapa saja yang punya link") dan tampil besar di Kiosk saat tap.
- Sinkron BPSTI → **Cek Kiriman Hari Ini di BPSTI**: membandingkan tap kiosk hari ini dengan Laporan Rincian Absen BPSTI (hanya membaca).
- Perlu izin baru Google Drive saat deploy pertama.

## Edit & Hapus ikut ke BPSTI (v3.5)
Sinkron BPSTI → sakelar **Kirim Edit & Hapus ke BPSTI**. Edit/hapus sesi di aplikasi (pop-up Kehadiran Hari Ini
atau Log Rekap Absen) dikirim ke Laporan > Koreksi Absen BPSTI (`process-update-absen.php` / `d-hapus-absen`),
lalu laporan BPSTI dibaca ulang untuk memastikan perubahan tersimpan. Sesi baru manual tidak bisa dikirim.

## Absen Digital, logo baru & Kartu Barcode (v3.6 / v4.1)
- Menu "Kiosk Presensi" berganti nama **Absen Digital**; logo baru (pemindai sidik jari + centang).
- **Kartu barcode** (Code 128 dari ID Person): Data Peserta → ikon barcode; akun anggota → menu akun → *Kartu Absen (Barcode)*. Bisa diunduh (PNG) dan dicetak.
