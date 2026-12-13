package net.labsoma.absensi

import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.File

/**
 * Fungsi Android yang bisa dipanggil dari halaman web lewat window.AndroidBridge.
 * (Dipanggil di thread latar; pekerjaan tampilan dijalankan di thread UI.)
 */
class JembatanWeb(private val aktivitas: MainActivity) {

    private var webCetak: WebView? = null // disimpan agar tidak dibuang sebelum selesai mencetak

    @JavascriptInterface
    fun versi(): String = BuildConfig.VERSION_NAME

    @JavascriptInterface
    fun notifikasi(judul: String, isi: String) {
        Notif.tampil(aktivitas, judul.ifBlank { "Absensi Labsoma" }, isi)
    }

    /** jam/menit < 0 = matikan pengingat */
    @JavascriptInterface
    fun aturPengingat(jam: Int, menit: Int) {
        if (jam < 0 || menit < 0) Pengingat.batal(aktivitas) else Pengingat.atur(aktivitas, jam, menit)
    }

    @JavascriptInterface
    fun pengingatSekarang(): String = Pengingat.teks(aktivitas)

    @JavascriptInterface
    fun muatUlang() = aktivitas.muatUlang()

    /** Simpan file (base64) ke folder Download, lalu beri notifikasi yang bisa diketuk untuk membuka */
    @JavascriptInterface
    fun simpanFile(base64: String, nama: String, mime: String) {
        try {
            val data = Base64.decode(base64, Base64.DEFAULT)
            val namaAman = nama.replace(Regex("[\\\\/:*?\"<>|]"), "_")
            val uri: Uri
            if (Build.VERSION.SDK_INT >= 29) {
                val nilai = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, namaAman)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Absensi Labsoma")
                }
                val resolver = aktivitas.contentResolver
                uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, nilai)
                    ?: throw IllegalStateException("Tidak bisa membuat file")
                resolver.openOutputStream(uri)?.use { it.write(data) }
            } else {
                val folder = File(aktivitas.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "").apply { mkdirs() }
                val berkas = File(folder, namaAman)
                berkas.writeBytes(data)
                uri = FileProvider.getUriForFile(aktivitas, aktivitas.packageName + ".files", berkas)
            }
            val buka = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, mime)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            Notif.tampil(aktivitas, "File tersimpan", "$namaAman • ketuk untuk membuka", buka)
            aktivitas.runOnUiThread {
                Toast.makeText(aktivitas, "Tersimpan di Download: $namaAman", Toast.LENGTH_LONG).show()
            }
        } catch (e: Exception) {
            aktivitas.runOnUiThread {
                Toast.makeText(aktivitas, "Gagal menyimpan file: ${e.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    /** Cetak / simpan PDF lewat layanan cetak Android */
    @JavascriptInterface
    fun cetak(html: String, judul: String) {
        aktivitas.runOnUiThread {
            val w = WebView(aktivitas)
            webCetak = w
            w.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String?) {
                    val pm = aktivitas.getSystemService(android.content.Context.PRINT_SERVICE) as PrintManager
                    val namaTugas = judul.ifBlank { "Absensi Labsoma" }
                    pm.print(namaTugas, view.createPrintDocumentAdapter(namaTugas), PrintAttributes.Builder().build())
                }
            }
            w.loadDataWithBaseURL(BuildConfig.WEB_URL, html, "text/html", "UTF-8", null)
        }
    }
}
