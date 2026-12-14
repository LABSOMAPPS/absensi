package net.labsoma.absensi

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import java.io.File

/**
 * Aplikasi Android "Absensi Labsoma".
 * Membuka aplikasi web (GitHub Pages) di dalam WebView dan menambahkan fitur khas Android:
 * tombol Kembali yang kembali ke halaman/menu sebelumnya, notifikasi, pengingat absen,
 * unggah/ambil foto, simpan file (Excel/barcode) ke folder Download, dan cetak.
 */
class MainActivity : AppCompatActivity() {

    lateinit var web: WebView
        private set

    private val urlUtama: String = BuildConfig.WEB_URL
    private var panggilanFile: ValueCallback<Array<Uri>>? = null
    private var uriFotoKamera: Uri? = null
    private var waktuKembaliTerakhir = 0L
    @Volatile private var halamanSiap = false

    private val pemilihFile =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { hasil ->
            val cb = panggilanFile ?: return@registerForActivityResult
            panggilanFile = null
            var uris: Array<Uri>? = null
            if (hasil.resultCode == RESULT_OK) {
                val data = hasil.data
                val clip = data?.clipData
                val satu = data?.data
                uris = when {
                    clip != null -> Array(clip.itemCount) { clip.getItemAt(it).uri }
                    satu != null -> arrayOf(satu)
                    uriFotoKamera != null -> arrayOf(uriFotoKamera!!) // hasil kamera
                    else -> null
                }
            }
            cb.onReceiveValue(uris)
        }

    private val mintaIzinNotif =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    override fun onCreate(savedInstanceState: Bundle?) {
        val splash = installSplashScreen()
        super.onCreate(savedInstanceState)
        splash.setKeepOnScreenCondition { !halamanSiap }
        Handler(Looper.getMainLooper()).postDelayed({ halamanSiap = true }, 6000) // batas maksimal splash

        Notif.buatSaluran(this)

        web = WebView(this)
        setContentView(web)

        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            loadWithOverviewMode = true
            useWideViewPort = true
            builtInZoomControls = false
            displayZoomControls = false
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = false
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            userAgentString = "$userAgentString AbsensiLabsomaAndroid/${BuildConfig.VERSION_NAME}"
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)

        // Jembatan JavaScript <-> Android (window.AndroidBridge di halaman web)
        web.addJavascriptInterface(JembatanWeb(this), "AndroidBridge")

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                val scheme = uri.scheme ?: ""
                if (scheme == "http" || scheme == "https") {
                    // Halaman aplikasi sendiri tetap di dalam aplikasi; tautan lain dibuka di browser
                    if (uri.host == Uri.parse(urlUtama).host) return false
                }
                if (scheme == "file") return false
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (e: ActivityNotFoundException) {
                    true
                }
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
            }

            override fun onPageFinished(view: WebView, url: String?) {
                super.onPageFinished(view, url)
                halamanSiap = true
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) {
                    view.loadUrl("file:///android_asset/offline.html")
                }
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            // <input type="file"> : pilih dari galeri / file, atau ambil foto dengan kamera
            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: WebChromeClient.FileChooserParams
            ): Boolean {
                panggilanFile?.onReceiveValue(null)
                panggilanFile = filePathCallback
                uriFotoKamera = null

                val pilih = fileChooserParams.createIntent()
                val tambahan = ArrayList<Intent>()
                val terimaGambar = fileChooserParams.acceptTypes.any { it.isBlank() || it.startsWith("image") }
                if (terimaGambar) {
                    try {
                        val folder = File(cacheDir, "foto").apply { mkdirs() }
                        val berkas = File.createTempFile("foto_", ".jpg", folder)
                        val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.files", berkas)
                        uriFotoKamera = uri
                        val kamera = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                            putExtra(MediaStore.EXTRA_OUTPUT, uri)
                            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        if (kamera.resolveActivity(packageManager) != null) tambahan.add(kamera)
                    } catch (_: Exception) { }
                }
                val chooser = Intent.createChooser(pilih, "Pilih foto").apply {
                    if (tambahan.isNotEmpty()) putExtra(Intent.EXTRA_INITIAL_INTENTS, tambahan.toTypedArray())
                }
                return try {
                    pemilihFile.launch(chooser)
                    true
                } catch (e: ActivityNotFoundException) {
                    panggilanFile = null
                    false
                }
            }
        }

        // Tombol Kembali: tutup pop-up / menu / kembali ke menu sebelumnya dulu, baru keluar
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript(
                    "(function(){try{return (typeof tanganiKembali==='function') && tanganiKembali();}catch(e){return false;}})()"
                ) { hasil ->
                    if (hasil == "true") return@evaluateJavascript
                    if (web.canGoBack()) {
                        web.goBack()
                        return@evaluateJavascript
                    }
                    val sekarang = System.currentTimeMillis()
                    if (sekarang - waktuKembaliTerakhir < 2000) {
                        finish()
                    } else {
                        waktuKembaliTerakhir = sekarang
                        Toast.makeText(this@MainActivity, R.string.tekan_lagi_keluar, Toast.LENGTH_SHORT).show()
                    }
                }
            }
        })

        // Izin notifikasi (Android 13+)
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            mintaIzinNotif.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl(urlUtama)
    }

    /** Dipanggil dari halaman offline (tombol "Coba lagi") */
    fun muatUlang() {
        runOnUiThread { web.loadUrl(urlUtama) }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
    }

    override fun onPause() {
        web.onPause()
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }
}
