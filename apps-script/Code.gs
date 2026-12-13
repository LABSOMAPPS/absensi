/**
 * SISTEM ABSENSI & DATABASE LABSOMA PONDOK PESANTREN SIDOGIRI
 * BERBASIS TANGGAL HIJRIAH (SINGLE SOURCE OF TRUTH: REKAP ABSEN)
 * 
 * Target Spreadsheet ID: 17p_JeULRWsN0IedvXcoAxfuYKrDjrbWCuJFy7mvfT_k
 */

var SPREADSHEET_ID = "17p_JeULRWsN0IedvXcoAxfuYKrDjrbWCuJFy7mvfT_k";
var ZONA_WAKTU = "Asia/Jakarta";
var JEDA_MIN_TAP_DETIK = 60; // Anti scan dobel: tap kedua < 60 detik setelah MASUK diabaikan

function getSS_() {
  try {
    if (SPREADSHEET_ID && SPREADSHEET_ID !== "") {
      return SpreadsheetApp.openById(SPREADSHEET_ID);
    }
  } catch (e) {
    console.warn("openById gagal, menggunakan getActiveSpreadsheet:", e);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

// =========================================================================
// API UNTUK FRONTEND DI GITHUB PAGES
// -------------------------------------------------------------------------
// Tampilan (index.html) di-hosting di GitHub Pages; Apps Script ini hanya
// menjadi API. Browser mengirim POST berisi JSON: { fn: "...", args: [...] }
// dengan Content-Type text/plain (agar tidak memicu CORS preflight).
// Balasan: { ok: true, data: ... } atau { ok: false, error: "..." }
//
// Deploy: Terapkan > Deployment baru > Aplikasi web
//   - Jalankan sebagai : Saya (pemilik spreadsheet)
//   - Yang memiliki akses : Siapa saja (Anyone)
// Keamanan tetap dijaga oleh login & fungsi api() di bawah.
// =========================================================================

/** Hanya fungsi-fungsi ini yang bisa dipanggil dari luar */
var FUNGSI_PUBLIK = {
  cekStatusSetup: function (a) { return cekStatusSetup(); },
  setupAdminPertama: function (a) { return setupAdminPertama(a[0], a[1], a[2]); },
  login: function (a) { return login(a[0], a[1]); },
  cekSesi: function (a) { return cekSesi(a[0]); },
  logout: function (a) { return logout(a[0]); },
  gantiPasswordSendiri: function (a) { return gantiPasswordSendiri(a[0], a[1], a[2]); },
  api: function (a) { return api(a[0], a[1], a[2]); }
};

function doPost(e) {
  var hasil;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var fn = FUNGSI_PUBLIK[body.fn];
    if (!fn) throw new Error("Fungsi tidak dikenal: " + body.fn);
    hasil = { ok: true, data: fn(body.args || []) };
  } catch (err) {
    hasil = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(hasil)).setMimeType(ContentService.MimeType.JSON);
}

/** Cek cepat dari browser: buka URL /exec -> harus tampil status online */
function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({
    ok: true,
    app: "API Absensi Labsoma",
    versi: "3.6 (kartu barcode anggota)",
    status: "online",
    waktu: Utilities.formatDate(new Date(), ZONA_WAKTU, "yyyy-MM-dd HH:mm:ss")
  })).setMimeType(ContentService.MimeType.JSON);
}

// ==========================================
// PEMBERSIH & FORMATTER WAKTU & TANGGAL HIJRIAH
// ==========================================

function bersihkanWaktu_(val) {
  if (val === null || val === undefined) return "-";
  var str = String(val).trim();
  if (str === "" || str === "0:00:00" || str === "00:00:00" || str === "0" || str === "00.00.00") {
    return "-";
  }
  if (str.indexOf("1899") !== -1 || str.indexOf("GMT") !== -1 || str.indexOf("Dec 30") !== -1 || str.indexOf("Waktu Indonesia") !== -1) {
    return "-";
  }
  if (/^\d{2}\.\d{2}\.\d{2}$/.test(str)) {
    return str.replace(/\./g, ":");
  }
  return str;
}

function formatTanggalHijriahLengkap_(str) {
  if (!str) return "";
  var raw = String(str).trim();
  var parts = raw.split("/");
  if (parts.length === 3) {
    var d = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    var y = parts[2];
    var namaBulan = [
      "", "Muharram", "Shafar", "Rabi'ul Awwal", "Robi'uts Tsani",
      "Jumadil Ula", "Jumadil Akhirah", "Rajab", "Sya'ban",
      "Ramadhan", "Syawwal", "Dzulqa'dah", "Dzulhijjah"
    ];
    var bulan = namaBulan[m] || ("Bulan " + m);
    return d + " " + bulan + " " + y + " H";
  }
  return raw;
}

function getNamaBulanHijriah_(m) {
  var namaBulan = [
    "", "Muharram", "Shafar", "Rabi'ul Awwal", "Robi'uts Tsani",
    "Jumadil Ula", "Jumadil Akhirah", "Rajab", "Sya'ban",
    "Ramadhan", "Syawwal", "Dzulqa'dah", "Dzulhijjah"
  ];
  return namaBulan[parseInt(m, 10)] || ("Bulan " + m);
}

function getNamaBulanSingkatHijriah_(m) {
  var namaBulanSingkat = [
    "", "Muharram", "Shafar", "Rab. Awwal", "Robi'uts Tsani",
    "Jum. Ula", "Jum. Akhir", "Rajab", "Sya'ban",
    "Ramadhan", "Syawwal", "Dzulqa'dah", "Dzulhijjah"
  ];
  return namaBulanSingkat[parseInt(m, 10)] || ("Bln " + m);
}

function konversiWaktuKeDetik_(str) {
  if (!str || str === "-") return 0;
  var parts = String(str).replace(/\./g, ":").split(":");
  var total = 0;
  if (parts.length === 3) {
    total = parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseInt(parts[2], 10);
  } else if (parts.length === 2) {
    total = parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60;
  }
  return isNaN(total) ? 0 : total;
}

function formatDetikKeWaktu_(totalDetik) {
  if (!totalDetik || totalDetik <= 0) return "00:00:00";
  var h = Math.floor(totalDetik / 3600);
  var m = Math.floor((totalDetik % 3600) / 60);
  var s = totalDetik % 60;
  var hh = h < 10 ? "0" + h : String(h);
  var mm = m < 10 ? "0" + m : String(m);
  var ss = s < 10 ? "0" + s : String(s);
  return hh + ":" + mm + ":" + ss;
}

/**
 * Menyeragamkan format jam ke "HH:mm:ss".
 * Menerima: "7:30", "07.30", "7:30:5", "7:30:00 PM", objek Date. Hasil "-" jika kosong/tidak valid.
 */
function normalisasiJam_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, ZONA_WAKTU, "HH:mm:ss");
  }
  var str = bersihkanWaktu_(val);
  if (str === "-") return "-";
  var m = String(str).trim().match(/^(\d{1,3})[:.](\d{1,2})(?:[:.](\d{1,2}))?\s*(AM|PM)?$/i);
  if (!m) return "-";
  var h = parseInt(m[1], 10), mi = parseInt(m[2], 10), s = m[3] ? parseInt(m[3], 10) : 0;
  if (m[4]) {
    var pm = m[4].toUpperCase() === "PM";
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
  }
  if (mi > 59 || s > 59) return "-";
  return formatDetikKeWaktu_(h * 3600 + mi * 60 + s);
}

function hitungDurasi_(jamMasuk, jamKeluar) {
  var jm = normalisasiJam_(jamMasuk);
  var jk = normalisasiJam_(jamKeluar);
  if (jm === "-" || jk === "-") return "-";
  var diff = konversiWaktuKeDetik_(jk) - konversiWaktuKeDetik_(jm);
  if (diff < 0) diff += 86400; // sesi melewati tengah malam
  return formatDetikKeWaktu_(diff);
}

/** Validasi tanggal Hijriah "DD/MM/YYYY" -> string ter-padding, atau "" jika tidak valid */
function normalisasiTanggalHijriah_(str) {
  var p = String(str || "").trim().split("/");
  if (p.length !== 3) return "";
  var d = parseInt(p[0], 10), m = parseInt(p[1], 10), y = parseInt(p[2], 10);
  if (!(d >= 1 && d <= 30 && m >= 1 && m <= 12 && y >= 1400 && y <= 1600)) return "";
  return (d < 10 ? "0" + d : d) + "/" + (m < 10 ? "0" + m : m) + "/" + y;
}

function parseTanggalToNumber_(tglStr) {
  var parts = String(tglStr).trim().split("/");
  if (parts.length === 3) {
    var d = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    var y = parseInt(parts[2], 10);
    return y * 10000 + m * 100 + d;
  }
  return 0;
}

function isTanggalInRange_(tgl, tglMulai, tglSelesai) {
  var val = parseTanggalToNumber_(tgl);
  var start = parseTanggalToNumber_(tglMulai);
  var end = parseTanggalToNumber_(tglSelesai);
  if (start > 0 && end > 0) {
    return val >= start && val <= end;
  }
  return true;
}

// =========================================================================
// KALENDER HIJRIAH DINAMIS
// Sumber utama: sheet "KalenderHijriah" (Tahun | Bulan | Tgl 1 Masehi | Jumlah Hari | Keterangan)
// yang bisa diisi/dikoreksi admin sesuai ketetapan Pondok (29 / 30 hari).
// Jika bulan belum terdaftar -> fallback hisab urfi (tabular) + selisih otomatis.
// =========================================================================

var NAMA_HARI = ["Ahad", "Senin", "Selasa", "Rabu", "Kamis", "Jum'at", "Sabtu"];
var _cacheKalender = null; // cache per eksekusi

/** Nomor hari (hari sejak 1970-01-01) untuk tanggal Masehi lokal */
function _dayNumberDariMasehi_(y, m, d) {
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}
function _masehiDariDayNumber_(dn) {
  var dt = new Date(dn * 86400000);
  return Utilities.formatDate(dt, "UTC", "yyyy-MM-dd");
}
function _dayNumberHariIni_() {
  var s = Utilities.formatDate(new Date(), ZONA_WAKTU, "yyyy-MM-dd").split("-");
  return _dayNumberDariMasehi_(+s[0], +s[1], +s[2]);
}
/** Hisab urfi: day number untuk tanggal 1 bulan m tahun y */
function _dnTabular_(y, m) {
  var jd = 1 + Math.ceil(29.5 * (m - 1)) + (y - 1) * 354 + Math.floor((3 + 11 * y) / 30) + 1948439;
  return jd - 2440588;
}

function getSheetKalender_() {
  var ss = getSS_();
  var sheet = ss.getSheetByName("KalenderHijriah");
  if (!sheet) {
    sheet = ss.insertSheet("KalenderHijriah");
    sheet.getRange(1, 1, 1, 5).setValues([["Tahun", "Bulan", "Tgl 1 (Masehi yyyy-MM-dd)", "Jumlah Hari", "Keterangan"]]);
    sheet.getRange(1, 1, 1, 5).setBackground("#0b5e39").setFontColor("#ffffff").setFontWeight("bold");
    sheet.getRange("C:C").setNumberFormat("@");
    // Seed 1448 H dari patokan sistem lama: 01/04/1448 = Sabtu 12-09-2026, 01/05/1448 = Senin 12-10-2026
    var anchor = _dayNumberDariMasehi_(2026, 9, 12); // 1 Robi'uts Tsani 1448
    var panjang = { 1: 30, 2: 29, 3: 30, 4: 30, 5: 30, 6: 29, 7: 30, 8: 29, 9: 30, 10: 29, 11: 30, 12: 29 };
    var starts = {}; starts[4] = anchor;
    for (var b = 3; b >= 1; b--) starts[b] = starts[b + 1] - panjang[b];
    for (var a = 5; a <= 12; a++) starts[a] = starts[a - 1] + panjang[a - 1];
    var rows = [];
    for (var k = 1; k <= 12; k++) {
      rows.push([1448, k, _masehiDariDayNumber_(starts[k]), panjang[k],
        (k === 4 || k === 5) ? "Patokan sistem lama" : "Perkiraan - mohon cek & koreksi sesuai ketetapan Pondok"]);
    }
    sheet.getRange(2, 1, rows.length, 5).setValues(rows);
  }
  return sheet;
}

function _bacaKalender_() {
  if (_cacheKalender) return _cacheKalender;
  var map = {};
  var sheet = getSheetKalender_();
  var last = sheet.getLastRow();
  if (last >= 2) {
    var vals = sheet.getRange(2, 1, last - 1, 4).getDisplayValues();
    for (var i = 0; i < vals.length; i++) {
      var y = parseInt(vals[i][0], 10), m = parseInt(vals[i][1], 10);
      var tg = String(vals[i][2]).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      var len = parseInt(vals[i][3], 10);
      if (y && m && tg) {
        map[y + "-" + m] = {
          startDn: _dayNumberDariMasehi_(+tg[1], +tg[2], +tg[3]),
          jumlahHari: (len === 29 || len === 30) ? len : 30,
          sumber: "sheet"
        };
      }
    }
  }
  _cacheKalender = map;
  return map;
}

/** Info satu bulan Hijriah: { startDn, jumlahHari, sumber } */
function getInfoBulanHijriah_(m, y) {
  m = parseInt(m, 10); y = parseInt(y, 10);
  var map = _bacaKalender_();
  if (map[y + "-" + m]) return map[y + "-" + m];
  // Fallback hisab urfi, disejajarkan dengan entri sheet TERDEKAT agar tidak ada tanggal tumpang-tindih
  var tabReq = _dnTabular_(y, m);
  var offset = 0, jarakMin = Infinity;
  for (var key in map) {
    var kp = key.split("-"), ey = +kp[0], em = +kp[1], e = map[key];
    var tabE = _dnTabular_(ey, em);
    var jarak = Math.abs(tabE - tabReq);
    if (jarak < jarakMin) {
      jarakMin = jarak;
      if (tabE < tabReq) {
        var eny = em === 12 ? ey + 1 : ey, enm = em === 12 ? 1 : em + 1;
        offset = (e.startDn + e.jumlahHari) - _dnTabular_(eny, enm); // sambung dari akhir bulan sheet
      } else {
        offset = e.startDn - tabE;
      }
    }
  }
  var ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return {
    startDn: _dnTabular_(y, m) + offset,
    jumlahHari: _dnTabular_(ny, nm) - _dnTabular_(y, m),
    sumber: "hisab"
  };
}

/** Tanggal Hijriah untuk day number tertentu (default: hari ini WIB) */
function getTanggalHijriah_(dn) {
  if (dn === undefined || dn === null) dn = _dayNumberHariIni_();
  var map = _bacaKalender_();
  for (var key in map) {
    var e = map[key];
    if (dn >= e.startDn && dn < e.startDn + e.jumlahHari) {
      var kp = key.split("-");
      return _paketTanggal_(dn - e.startDn + 1, +kp[1], +kp[0], dn);
    }
  }
  // Fallback: cari bulan via hisab (cek tahun sekitar)
  var yGuess = Math.floor((30 * (dn + 2440588 - 1948440) + 10646) / 10631);
  for (var y = yGuess - 1; y <= yGuess + 1; y++) {
    for (var m = 1; m <= 12; m++) {
      var info = getInfoBulanHijriah_(m, y);
      if (dn >= info.startDn && dn < info.startDn + info.jumlahHari) {
        return _paketTanggal_(dn - info.startDn + 1, m, y, dn);
      }
    }
  }
  return _paketTanggal_(1, 1, yGuess, dn);
}

function _paketTanggal_(d, m, y, dn) {
  var raw = (d < 10 ? "0" + d : d) + "/" + (m < 10 ? "0" + m : m) + "/" + y;
  var dayIdx = ((dn % 7) + 7 + 4) % 7; // 1970-01-01 = Kamis (4)
  return {
    hari: d, bulan: m, tahun: String(y),
    raw: raw,
    teks: d + " " + getNamaBulanHijriah_(m) + " " + y + " H",
    namaHari: NAMA_HARI[dayIdx],
    masehi: _masehiDariDayNumber_(dn)
  };
}

/** Dipanggil dari client untuk header & default filter */
function getInfoHariIni_() {
  var t = getTanggalHijriah_();
  t.teksLengkap = t.namaHari + ", " + t.teks;
  return t;
}

/**
 * Nama hari untuk tanggal Hijriah d/m/y berdasarkan kalender dinamis.
 */
function getHariOfWeekHijriah_(d, m, y) {
  var info = getInfoBulanHijriah_(m, y);
  var dn = info.startDn + (d - 1);
  var dayIdx = ((dn % 7) + 7 + 4) % 7;
  return {
    dayIdx: dayIdx,
    namaHari: NAMA_HARI[dayIdx],
    isJumat: (dayIdx === 5), // Jum'at = Libur Rutin Pekanan Pondok
    isLuarBulan: d > info.jumlahHari, // tgl 30 pada bulan yang hanya 29 hari
    dayNumber: dn
  };
}

// =========================================================================
// MENU KESANGGUPAN (HARI & JAM KERJA 6 HARI SELAIN JUM'AT)
// =========================================================================

/**
 * Memastikan sheet Kesanggupan ada dan terinisialisasi
 */
function getSheetKesanggupan_() {
  var ss = getSS_();
  var sheet = ss.getSheetByName("Kesanggupan");
  if (!sheet) {
    sheet = ss.insertSheet("Kesanggupan");
    sheet.getRange(1, 1, 1, 17).setValues([[
      "ID Person", "Nama Peserta", "Jabatan",
      "Sabtu_Aktif", "Sabtu_Jam",
      "Ahad_Aktif", "Ahad_Jam",
      "Senin_Aktif", "Senin_Jam",
      "Selasa_Aktif", "Selasa_Jam",
      "Rabu_Aktif", "Rabu_Jam",
      "Kamis_Aktif", "Kamis_Jam",
      "Keterangan_Izin", "Is_Pimpinan"
    ]]);
    sheet.getRange(1, 1, 1, 17).setBackground("#0b5e39").setFontColor("#ffffff").setFontWeight("bold");
    inisialisasiKesanggupanDefault_(sheet);
  }
  return sheet;
}

/**
 * Mengembalikan kode pimpinan ("KEPALA", "WAKIL I".."WAKIL VI", "TU I", "TU II") atau "" jika anggota.
 * Prioritas: ID Person, lalu jabatan (kata utuh).
 */
function kodePimpinan_(id, jabatan) {
  var idMap = {
    "1440030058": "KEPALA", "1438030168": "WAKIL I", "1438030142": "WAKIL II",
    "1439040590": "WAKIL III", "1443050623": "WAKIL IV", "1442030436": "WAKIL V",
    "1443050649": "WAKIL VI", "1442050365": "TU I", "1445052162": "TU II"
  };
  var idStr = String(id || "").trim();
  if (idMap[idStr]) return idMap[idStr];
  var jab = String(jabatan || "").toUpperCase().replace(/\s+/g, " ").trim();
  var mW = jab.match(/\bWAKIL( KEPALA)? (VI|IV|V|III|II|I)\b/);
  if (mW) return "WAKIL " + mW[2];
  var mT = jab.match(/\b(TU|TATA USAHA) (II|I)\b/);
  if (mT) return "TU " + mT[2];
  if (/^KEPALA( LABSOMA| LAB| LABORATORIUM)?$/.test(jab)) return "KEPALA";
  return "";
}

/**
 * Nilai default kesanggupan awal untuk peserta
 */
function getDefaultKesanggupanFor_(id, jabatan) {
  var idStr = String(id || "").trim();
  var jab = String(jabatan || "").toUpperCase();
  
  var isPim = false;
  var jam = "02:30:00";
  var ket = "Piket 6 Hari Rutin";

  // 9 Pimpinan Labsoma (Termasuk TU I dan TU II)
  // Catatan perbaikan: dulu "WAKIL I" ikut cocok dengan "WAKIL II/III/IV" dan "TU I" dengan "TU II"
  // karena memakai indexOf. Sekarang memakai pencocokan kata utuh (lihat kodePimpinan).
  var kode = kodePimpinan_(idStr, jab);
  var jamPimpinan = {
    "KEPALA": "06:00:00", "WAKIL I": "02:30:00", "WAKIL II": "02:30:00", "WAKIL III": "02:30:00",
    "WAKIL IV": "02:30:00", "WAKIL V": "01:00:00", "WAKIL VI": "01:00:00", "TU I": "06:00:00", "TU II": "06:00:00"
  };
  if (kode) {
    isPim = true; jam = jamPimpinan[kode];
  }

  return {
    idPerson: idStr,
    isPimpinan: isPim,
    keterangan: ket,
    sabtu: { aktif: true, jam: jam },
    ahad: { aktif: true, jam: jam },
    senin: { aktif: true, jam: jam },
    selasa: { aktif: true, jam: jam },
    rabu: { aktif: true, jam: jam },
    kamis: { aktif: true, jam: jam },
    jumat: { aktif: false, jam: "00:00:00" } // Jum'at selalu Libur Pekanan
  };
}

function inisialisasiKesanggupanDefault_(sheet) {
  var pesertaList = getDataPeserta_();
  var rows = [];
  for (var i = 0; i < pesertaList.length; i++) {
    var p = pesertaList[i];
    var def = getDefaultKesanggupanFor_(p.idPerson, p.jabatan);
    rows.push([
      "'" + p.idPerson,
      p.nama,
      p.jabatan,
      def.sabtu.aktif ? "AKTIF" : "IZIN", def.sabtu.jam,
      def.ahad.aktif ? "AKTIF" : "IZIN", def.ahad.jam,
      def.senin.aktif ? "AKTIF" : "IZIN", def.senin.jam,
      def.selasa.aktif ? "AKTIF" : "IZIN", def.selasa.jam,
      def.rabu.aktif ? "AKTIF" : "IZIN", def.rabu.jam,
      def.kamis.aktif ? "AKTIF" : "IZIN", def.kamis.jam,
      def.keterangan,
      def.isPimpinan ? "YA" : "TIDAK"
    ]);
  }
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, 17).setValues(rows);
  }
}

/**
 * Mengambil master data Kesanggupan untuk seluruh peserta
 */
function _jamAtauDefault_(val) {
  var j = normalisasiJam_(val);
  return j === "-" ? "00:00:00" : j;
}

function getKesanggupanList_(pesertaListOpsional) {
  var sheet = getSheetKesanggupan_();
  var lastRow = sheet.getLastRow();
  var pesertaList = pesertaListOpsional || getDataPeserta_();
  
  // Buat map dari sheet Kesanggupan jika ada
  var mapSheet = {};
  if (lastRow >= 2) {
    var data = sheet.getRange(2, 1, lastRow - 1, 17).getDisplayValues();
    for (var r = 0; r < data.length; r++) {
      var row = data[r];
      var id = String(row[0]).trim();
      if (id) {
        mapSheet[id] = {
          rowNum: r + 2,
          idPerson: id,
          nama: row[1],
          jabatan: row[2],
          sabtu: { aktif: String(row[3]).toUpperCase() === "AKTIF", jam: _jamAtauDefault_(row[4]) },
          ahad: { aktif: String(row[5]).toUpperCase() === "AKTIF", jam: _jamAtauDefault_(row[6]) },
          senin: { aktif: String(row[7]).toUpperCase() === "AKTIF", jam: _jamAtauDefault_(row[8]) },
          selasa: { aktif: String(row[9]).toUpperCase() === "AKTIF", jam: _jamAtauDefault_(row[10]) },
          rabu: { aktif: String(row[11]).toUpperCase() === "AKTIF", jam: _jamAtauDefault_(row[12]) },
          kamis: { aktif: String(row[13]).toUpperCase() === "AKTIF", jam: _jamAtauDefault_(row[14]) },
          keterangan: row[15] || "",
          isPimpinan: String(row[16]).toUpperCase() === "YA"
        };
      }
    }
  }

  // Gabungkan dengan peserta aktif
  var list = [];
  for (var i = 0; i < pesertaList.length; i++) {
    var p = pesertaList[i];
    var idPerson = p.idPerson;
    var item = mapSheet[idPerson];
    
    if (!item) {
      var def = getDefaultKesanggupanFor_(idPerson, p.jabatan);
      item = {
        rowNum: null,
        idPerson: idPerson,
        nama: p.nama,
        jabatan: p.jabatan,
        sabtu: def.sabtu,
        ahad: def.ahad,
        senin: def.senin,
        selasa: def.selasa,
        rabu: def.rabu,
        kamis: def.kamis,
        keterangan: def.keterangan,
        isPimpinan: def.isPimpinan
      };
    }

    // Pastikan 9 pimpinan (termasuk TU I & TU II) selalu terdaftar sebagai Pimpinan
    if (kodePimpinan_(idPerson, p.jabatan)) {
      item.isPimpinan = true;
    }
    // Nama & jabatan selalu ikut master DataPeserta (agar tidak basi bila diubah)
    item.nama = p.nama;
    item.jabatan = p.jabatan;

    // Hitung total hari & jam kesanggupan per pekan (6 hari kerja)
    var hariCount = 0;
    var jamPekanDetik = 0;
    var days = ['sabtu', 'ahad', 'senin', 'selasa', 'rabu', 'kamis'];
    for (var d = 0; d < days.length; d++) {
      var dayKey = days[d];
      if (item[dayKey] && item[dayKey].aktif) {
        hariCount++;
        jamPekanDetik += konversiWaktuKeDetik_(item[dayKey].jam);
      }
    }

    item.totalHariPekan = hariCount;
    item.totalJamPekan = formatDetikKeWaktu_(jamPekanDetik);
    item.totalJamPekanDetik = jamPekanDetik;
    item.estimasiJamBulan = formatDetikKeWaktu_(jamPekanDetik * 4); // Estimasi 4 pekan

    list.push(item);
  }

  return list;
}

/**
 * Menyimpan pembaruan kesanggupan peserta
 */
function _validJam_(val, namaHari, aktif) {
  var j = normalisasiJam_(val);
  if (j === "-" && !aktif) return "00:00:00";
  if (j === "-") throw new Error("Format jam " + namaHari + " tidak valid (" + val + "). Gunakan HH:mm:ss, contoh 02:30:00");
  return j;
}

function simpanKesanggupan_(data) {
  var sheet = getSheetKesanggupan_();
  var idPerson = String(data.idPerson || "").trim();
  if (!idPerson) throw new Error("ID Person tidak valid");

  var lastRow = sheet.getLastRow();
  var targetRow = -1;
  
  if (lastRow >= 2) {
    var ids = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (var r = 0; r < ids.length; r++) {
      if (String(ids[r][0]).trim() === idPerson) {
        targetRow = r + 2;
        break;
      }
    }
  }

  if (targetRow === -1) {
    targetRow = Math.max(lastRow, 1) + 1;
  }

  var rowVals = [
    "'" + idPerson,
    data.nama,
    data.jabatan,
    data.sabtuAktif ? "AKTIF" : "IZIN", _validJam_(data.sabtuJam, "Sabtu", data.sabtuAktif),
    data.ahadAktif ? "AKTIF" : "IZIN", _validJam_(data.ahadJam, "Ahad", data.ahadAktif),
    data.seninAktif ? "AKTIF" : "IZIN", _validJam_(data.seninJam, "Senin", data.seninAktif),
    data.selasaAktif ? "AKTIF" : "IZIN", _validJam_(data.selasaJam, "Selasa", data.selasaAktif),
    data.rabuAktif ? "AKTIF" : "IZIN", _validJam_(data.rabuJam, "Rabu", data.rabuAktif),
    data.kamisAktif ? "AKTIF" : "IZIN", _validJam_(data.kamisJam, "Kamis", data.kamisAktif),
    data.keterangan || "",
    data.isPimpinan ? "YA" : "TIDAK"
  ];

  sheet.getRange(targetRow, 1, 1, 17).setValues([rowVals]);
  return { success: true, message: "Kesanggupan berhasil disimpan!" };
}

// =========================================================================
// MESIN AGREGASI UTAMA (SINGLE SOURCE OF TRUTH: REKAP ABSEN)
// HARI AKTIF = Hari kesanggupan yang bukan hari libur (bukan Jum'at / khusus)
// HARI MASUK = Jumlah hari peserta hadir piket di RekapAbsen
// =========================================================================

function getRekapitulasiData_(bulanInput, tahunInput) {
  var ss = getSS_();
  var pesertaList = getDataPeserta_();
  var kesanggupanList = getKesanggupanList_(pesertaList); // tidak membaca DataPeserta dua kali
  
  // Default = bulan & tahun Hijriah berjalan (bukan lagi hardcode Jumadil Ula 1448)
  var hariIni = getTanggalHijriah_();
  var bulan = bulanInput ? parseInt(bulanInput, 10) : hariIni.bulan;
  var tahun = tahunInput ? String(tahunInput).trim() : hariIni.tahun;
  var dnHariIni = _dayNumberHariIni_();
  
  // Peta kesanggupan per ID
  var mapKesanggupan = {};
  for (var k = 0; k < kesanggupanList.length; k++) {
    mapKesanggupan[kesanggupanList[k].idPerson] = kesanggupanList[k];
  }

  // Kalender 30 hari untuk bulan tersebut
  var calendarDays = [];
  for (var d = 1; d <= 30; d++) {
    var hInfo = getHariOfWeekHijriah_(d, bulan, tahun);
    calendarDays.push({
      day: d,
      namaHari: hInfo.namaHari,
      isJumat: hInfo.isJumat,
      dayIdx: hInfo.dayIdx,
      isLuarBulan: hInfo.isLuarBulan,          // tgl 30 di bulan 29 hari
      isHariIni: hInfo.dayNumber === dnHariIni,
      isMendatang: hInfo.dayNumber > dnHariIni,
      masehi: _masehiDariDayNumber_(hInfo.dayNumber)
    });
  }

  // 1. Inisialisasi struktur rekap per ID Peserta
  var mapPeserta = {};
  for (var p = 0; p < pesertaList.length; p++) {
    var pItem = pesertaList[p];
    var id = String(pItem.idPerson).trim();
    var kes = mapKesanggupan[id] || getDefaultKesanggupanFor_(id, pItem.jabatan);
    
    // Hitung Hari Aktif & Jam Wajib untuk bulan ini
    // HARI AKTIF = Hari dalam bulan yang disanggupi (aktif) dan BUKAN Jum'at
    var countHariAktif = 0;
    var totalJamWajibDetik = 0;
    var hariAktifBerjalan = 0;     // hari aktif s/d hari ini (untuk bulan berjalan)
    var jamWajibBerjalanDetik = 0;
    var kesanggupanDisplayJam = "00:00:00";

    for (var c = 0; c < calendarDays.length; c++) {
      var cDay = calendarDays[c];
      if (cDay.isJumat || cDay.isLuarBulan) continue; // Jum'at Libur Pekanan / tanggal tidak ada

      var dayNameKey = cDay.namaHari.toLowerCase(); // sabtu, ahad, senin, selasa, rabu, kamis
      var daySetting = kes[dayNameKey];
      
      if (daySetting && daySetting.aktif) {
        countHariAktif++;
        var jamSec = konversiWaktuKeDetik_(daySetting.jam);
        totalJamWajibDetik += jamSec;
        kesanggupanDisplayJam = daySetting.jam;
        if (!cDay.isMendatang) {
          hariAktifBerjalan++;
          jamWajibBerjalanDetik += jamSec;
        }
      }
    }

    mapPeserta[id] = {
      no: pItem.no,
      rowNum: pItem.rowNum,
      idPerson: id,
      nama: pItem.nama,
      jabatan: pItem.jabatan,
      alamat: pItem.alamat,
      kesanggupan: kes,
      kesanggupanDisplayJam: kesanggupanDisplayJam,
      isPimpinan: kes.isPimpinan,
      
      // Hari Aktif = Hari yang disanggupi & bukan libur
      hariAktif: countHariAktif,
      jamWajibDetik: totalJamWajibDetik,
      jamWajibStr: formatDetikKeWaktu_(totalJamWajibDetik),
      hariAktifBerjalan: hariAktifBerjalan,
      jamWajibBerjalanDetik: jamWajibBerjalanDetik,
      
      // Realita dari RekapAbsen
      dailySec: {},   // detik per hari 1 s/d 30
      sesiHarian: {}, // daftar sesi (jam masuk/keluar) per hari 1 s/d 30
      pekan1Sec: 0,   // tgl 1 s/d 7
      pekan2Sec: 0,   // tgl 8 s/d 14
      pekan3Sec: 0,   // tgl 15 s/d 21
      pekan4Sec: 0,   // tgl 22 s/d 30
      totalRealitaSec: 0,
      hariMasuk: 0    // Total hari hadir piket
    };
    
    for (var dayIdx = 1; dayIdx <= 30; dayIdx++) {
      mapPeserta[id].dailySec[dayIdx] = 0;
      mapPeserta[id].sesiHarian[dayIdx] = [];
    }
  }

  // 2. Baca SELURUH presensi dari sheet RekapAbsen (Single Source of Truth)
  var sheetRekap = ss.getSheetByName("RekapAbsen");
  if (sheetRekap && sheetRekap.getLastRow() >= 5) {
    var logs = bacaLogRekap_(sheetRekap, 5, sheetRekap.getLastRow() - 4, buatPengenalPeserta_(pesertaList));
    for (var i = 0; i < logs.length; i++) {
      var row = logs[i];
      var tglRaw = String(row[0] || "").trim();
      var rId = String(row[1] || "").trim();
      var rMasuk = bersihkanWaktu_(row[4]);
      var rKeluar = bersihkanWaktu_(row[5]);
      var rDurasi = bersihkanWaktu_(row[6]);
      var rStatus = String(row[7] || "").trim().toUpperCase();
      if (rStatus === "BATAL") continue; // baris yang dibatalkan lewat Koreksi tidak dihitung
      
      if ((!rDurasi || rDurasi === "-") && rMasuk !== "-" && rKeluar !== "-") {
        rDurasi = hitungDurasi_(rMasuk, rKeluar);
      }
      
      if (!rDurasi || rDurasi === "-") {
        // Sesi yang baru tap MASUK (belum keluar): tidak menambah jam, tapi ditampilkan di rincian kalender
        var pb = tglRaw.split("/");
        if (pb.length === 3 && rMasuk !== "-" && mapPeserta[rId]) {
          var hb = parseInt(pb[0], 10);
          if (parseInt(pb[1], 10) === bulan && pb[2] === tahun && hb >= 1 && hb <= 30) {
            mapPeserta[rId].sesiHarian[hb].push({ masuk: normalisasiJam_(rMasuk), keluar: "-", durasi: "-", status: rStatus || "MASUK" });
          }
        }
        continue;
      }
      
      var parts = tglRaw.split("/");
      if (parts.length === 3) {
        var pDay = parseInt(parts[0], 10);
        var pMonth = parseInt(parts[1], 10);
        var pYear = parts[2];
        
        if (pMonth === bulan && pYear === tahun && pDay >= 1 && pDay <= 30) {
          var durSec = konversiWaktuKeDetik_(rDurasi);
          if (durSec > 0 && mapPeserta[rId]) {
            mapPeserta[rId].dailySec[pDay] += durSec;
            mapPeserta[rId].sesiHarian[pDay].push({
              masuk: normalisasiJam_(rMasuk),
              keluar: normalisasiJam_(rKeluar),
              durasi: formatDetikKeWaktu_(durSec),
              status: rStatus || "-"
            });
            
            if (pDay >= 1 && pDay <= 7) {
              mapPeserta[rId].pekan1Sec += durSec;
            } else if (pDay >= 8 && pDay <= 14) {
              mapPeserta[rId].pekan2Sec += durSec;
            } else if (pDay >= 15 && pDay <= 21) {
              mapPeserta[rId].pekan3Sec += durSec;
            } else {
              mapPeserta[rId].pekan4Sec += durSec;
            }
            mapPeserta[rId].totalRealitaSec += durSec;
          }
        }
      }
    }
  }

  // 3. Fallback Historis Bulan 4 (Robi'uts Tsani 1448) jika belum lengkap di RekapAbsen
  if (bulan === 4 && tahun === "1448") {
    var sheetKoreksi = ss.getSheetByName("KoreksiAbsen");
    if (sheetKoreksi && sheetKoreksi.getLastRow() >= 5) {
      var kVals = sheetKoreksi.getRange(5, 1, sheetKoreksi.getLastRow() - 4, 36).getDisplayValues();
      for (var kr = 0; kr < kVals.length; kr++) {
        var kId = String(kVals[kr][1]).trim();
        if (mapPeserta[kId]) {
          for (var kd = 1; kd <= 30; kd++) {
            if (mapPeserta[kId].dailySec[kd] === 0) {
              var valKd = bersihkanWaktu_(kVals[kr][kd + 3]);
              if (valKd !== "-") {
                var sKd = konversiWaktuKeDetik_(valKd);
                if (sKd > 0) {
                  mapPeserta[kId].dailySec[kd] = sKd;
                  if (kd >= 1 && kd <= 7) mapPeserta[kId].pekan1Sec += sKd;
                  else if (kd >= 8 && kd <= 14) mapPeserta[kId].pekan2Sec += sKd;
                  else if (kd >= 15 && kd <= 21) mapPeserta[kId].pekan3Sec += sKd;
                  else mapPeserta[kId].pekan4Sec += sKd;
                  mapPeserta[kId].totalRealitaSec += sKd;
                }
              }
            }
          }
        }
      }
    }
  }

  // 4. Hitung Hari Masuk (Jumlah hari peserta hadir piket di RekapAbsen)
  for (var keyId in mapPeserta) {
    var masukCount = 0;
    for (var dIdx = 1; dIdx <= 30; dIdx++) {
      if (mapPeserta[keyId].dailySec[dIdx] > 0) {
        masukCount++;
      }
    }
    mapPeserta[keyId].hariMasuk = masukCount;
  }

  return {
    bulan: bulan,
    tahun: tahun,
    namaBulan: getNamaBulanHijriah_(bulan),
    namaBulanSingkat: getNamaBulanSingkatHijriah_(bulan),
    periodeHijriah: "Bulan " + getNamaBulanHijriah_(bulan) + " " + tahun + " H",
    jumlahHari: getInfoBulanHijriah_(bulan, tahun).jumlahHari,
    sumberKalender: getInfoBulanHijriah_(bulan, tahun).sumber,
    calendarDays: calendarDays,
    pesertaList: pesertaList,
    mapPeserta: mapPeserta
  };
}


// =========================================================================
// PENGENAL ID PESERTA YANG TAHAN DATA RUSAK
// -------------------------------------------------------------------------
// Masalah nyata di sheet RekapAbsen: kolom ID Person sebagian tersimpan sebagai
// ANGKA dan bahkan sudah terpotong (1,45E+09 -> 1450000000) karena data disalin
// dari tampilan notasi ilmiah. Akibatnya ID tidak cocok dengan Data Peserta dan
// Kalender/Total Bulanan kosong. Solusi:
//  1. ID dibaca dari nilai asli sel (bukan teks tampilan "1,45E+09").
//  2. Bila ID tetap tidak dikenal, peserta dicocokkan lewat NAMA (kolom C).
// =========================================================================

var GELAR_NAMA_ = { UST: 1, USTADZ: 1, USTAD: 1, KH: 1, HJ: 1, SPD: 1, SPDI: 1, SAG: 1, SH: 1, SE: 1, SKOM: 1, SSOS: 1, MPD: 1, MAG: 1, LC: 1, MM: 1, SHI: 1, SSY: 1, ST: 1 };
var AWALAN_NAMA_ = { M: 1, MOH: 1, MOHAMMAD: 1, MUHAMMAD: 1, MUHAMAD: 1, MUH: 1, MOCH: 1, MUCH: 1, MOHAMAD: 1, A: 1, AHMAD: 1, ABD: 1, ABDUL: 1 };

function normNama_(n) {
  var s = String(n || "").toUpperCase().replace(/S\.\s*PD\.?\s*I/g, "SPDI").replace(/S\.\s*PD/g, "SPD").replace(/S\.\s*AG/g, "SAG");
  s = s.replace(/['`’]/g, "").replace(/[^A-Z0-9 ]/g, " ");
  return s.split(/\s+/).filter(function (t) { return t && !GELAR_NAMA_[t]; }).join(" ");
}
/** Bentuk "inti" nama: tanpa awalan umum (M., MOH, MUHAMMAD...) & ejaan disamakan (Y/I di akhir kata, OE/U, huruf dobel) */
function intiNama_(n) {
  return normNama_(n).split(" ").filter(function (t) { return t && !AWALAN_NAMA_[t]; }).map(function (t) {
    return t.replace(/OE/g, "U").replace(/Y$/, "I").replace(/(.)\1+/g, "$1");
  }).join(" ");
}

/** Peta pengenal peserta: set ID + indeks nama (penuh & inti, hanya yang unik) */
function buatPengenalPeserta_(pesertaList) {
  var ids = {}, penuh = {}, inti = {}, ganda = {};
  (pesertaList || getDataPeserta_()).forEach(function (p) {
    ids[p.idPerson] = true;
    var a = normNama_(p.nama), b = intiNama_(p.nama);
    if (a) penuh[a] = p.idPerson;
    if (b) { if (inti[b] && inti[b] !== p.idPerson) ganda[b] = true; inti[b] = p.idPerson; }
  });
  Object.keys(ganda).forEach(function (k) { delete inti[k]; });
  return { ids: ids, penuh: penuh, inti: inti };
}

/** ID dari nilai asli sel: angka -> string utuh tanpa notasi ilmiah */
function idDariSel_(v) {
  if (typeof v === "number" && isFinite(v)) return String(Math.round(v));
  return String(v === null || v === undefined ? "" : v).replace(/^'/, "").trim();
}

/** ID yang benar untuk satu baris log: ID asli bila dikenal, bila tidak dicocokkan lewat nama */
function idTerselesaikan_(idMentah, nama, pengenal) {
  var id = idDariSel_(idMentah);
  if (pengenal.ids[id]) return id;
  var a = normNama_(nama);
  if (a && pengenal.penuh[a]) return pengenal.penuh[a];
  var b = intiNama_(nama);
  if (b && pengenal.inti[b]) return pengenal.inti[b];
  return id;
}

/**
 * Baca baris RekapAbsen (8 kolom) sebagai teks tampilan, tetapi kolom ID (indeks 1)
 * diganti ID yang sudah diselesaikan. Dipakai semua fungsi yang membaca log.
 */
function bacaLogRekap_(sheet, barisAwal, jumlah, pengenal) {
  if (jumlah <= 0) return [];
  var rng = sheet.getRange(barisAwal, 1, jumlah, 8);
  var tampil = rng.getDisplayValues();
  var asliId = sheet.getRange(barisAwal, 2, jumlah, 1).getValues();
  pengenal = pengenal || buatPengenalPeserta_();
  for (var i = 0; i < tampil.length; i++) {
    tampil[i][1] = idTerselesaikan_(asliId[i][0], tampil[i][2], pengenal);
  }
  return tampil;
}

/**
 * (ADMIN) Menulis ulang ID yang rusak di RekapAbsen menjadi ID asli (teks) berdasarkan nama.
 * Aman diulang. Mengembalikan jumlah baris yang diperbaiki & nama yang tidak dikenali.
 */
function perbaikiIdRekapAbsen_() {
  var sheet = getSS_().getSheetByName("RekapAbsen");
  if (!sheet || sheet.getLastRow() < 5) return { success: true, diperbaiki: 0, tidakDikenal: [], message: "Tidak ada data." };
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var n = sheet.getLastRow() - 4;
    var pengenal = buatPengenalPeserta_();
    var asli = sheet.getRange(5, 2, n, 2).getValues();   // kolom B (ID) & C (Nama)
    var keluar = [], diperbaiki = 0, tak = {};
    for (var i = 0; i < n; i++) {
      var idLama = idDariSel_(asli[i][0]);
      var nama = asli[i][1];
      if (!idLama && !nama) { keluar.push([asli[i][0]]); continue; }
      var idBaru = idTerselesaikan_(asli[i][0], nama, pengenal);
      if (!pengenal.ids[idBaru]) { tak[String(nama)] = (tak[String(nama)] || 0) + 1; keluar.push(["'" + idLama]); continue; }
      if (idBaru !== idLama || typeof asli[i][0] === "number") diperbaiki++;
      keluar.push(["'" + idBaru]);
    }
    var kolom = sheet.getRange(5, 2, n, 1);
    kolom.setNumberFormat("@");
    kolom.setValues(keluar);
  } finally {
    lock.releaseLock();
  }
  var daftarTak = Object.keys(tak).map(function (k) { return k + " (" + tak[k] + " baris)"; });
  return {
    success: true, diperbaiki: diperbaiki, tidakDikenal: daftarTak,
    message: diperbaiki + " baris ID diperbaiki." + (daftarTak.length ? " Nama tidak dikenali: " + daftarTak.join(", ") : "")
  };
}

// ==========================================
// 1. DATA PESERTA (CRUD)
// ==========================================

function getDataPeserta_() {
  var ss = getSS_();
  var sheet = ss.getSheetByName("DataPeserta");
  if (!sheet) return [];
  
  var lastRow = sheet.getLastRow();
  if (lastRow < 5) return [];
  
  var data = sheet.getRange(5, 1, lastRow - 4, 6).getDisplayValues();
  var list = [];
  
  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    if (row[1] && String(row[1]).trim() !== "") {
      list.push({
        rowNum: i + 5,
        no: row[0],
        idPerson: String(row[1]).trim(),
        nama: row[2],
        alamat: row[3],
        jabatan: row[4],
        foto: row[5] || ""
      });
    }
  }
  return list;
}

function simpanPeserta_(data) {
  var ss = getSS_();
  var sheet = ss.getSheetByName("DataPeserta");
  if (!sheet) throw new Error("Sheet DataPeserta tidak ditemukan");
  
  var idBaru = String(data.idPerson || "").trim();
  var nama = String(data.nama || "").trim();
  if (!idBaru || !nama) throw new Error("ID Person dan Nama wajib diisi");

  // Cegah ID ganda (ID ganda membuat presensi & rekap tercampur)
  var existing = getDataPeserta_();
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].idPerson === idBaru && String(existing[i].rowNum) !== String(data.rowNum || "")) {
      throw new Error("ID " + idBaru + " sudah dipakai oleh " + existing[i].nama);
    }
  }

  var vals = ["'" + idBaru, nama, data.alamat || "", data.jabatan || "", data.foto || ""];
  if (data.rowNum) {
    var r = parseInt(data.rowNum, 10);
    sheet.getRange(r, 2, 1, 5).setValues([vals]);
    return { success: true, message: "Data peserta berhasil diperbarui!" };
  } else {
    var newRow = Math.max(sheet.getLastRow(), 4) + 1;
    sheet.getRange(newRow, 1, 1, 6).setValues([[newRow - 4].concat(vals)]);
    return { success: true, message: "Peserta baru berhasil ditambahkan!" };
  }
}

function hapusPeserta_(rowNum) {
  var ss = getSS_();
  var sheet = ss.getSheetByName("DataPeserta");
  if (!sheet) throw new Error("Sheet DataPeserta tidak ditemukan");
  
  var r = parseInt(rowNum, 10);
  if (r >= 5 && r <= sheet.getLastRow()) {
    sheet.deleteRow(r);
    var remaining = sheet.getLastRow();
    if (remaining >= 5) {
      var nomor = [];
      for (var i = 5; i <= remaining; i++) nomor.push([i - 4]);
      sheet.getRange(5, 1, nomor.length, 1).setValues(nomor); // satu kali tulis, bukan per baris
    }
    return { success: true, message: "Peserta berhasil dihapus!" };
  }
  throw new Error("Nomor baris tidak valid");
}

// ==========================================
// 2. LOG REKAP ABSEN (CRUD, FILTER, IMPOR)
// ==========================================

function getRekapAbsen_(tglMulai, tglSelesai, limit) {
  var ss = getSS_();
  var sheet = ss.getSheetByName("RekapAbsen");
  if (!sheet) return [];
  
  var lastRow = sheet.getLastRow();
  if (lastRow < 5) return [];
  
  var numRows = lastRow - 4;
  var displayVals = bacaLogRekap_(sheet, 5, numRows);
  var kolBpsti = sheet.getLastColumn() >= KOLOM_ID_BPSTI ? sheet.getRange(5, KOLOM_ID_BPSTI, numRows, 1).getDisplayValues() : [];
  var list = [];
  
  for (var i = displayVals.length - 1; i >= 0; i--) {
    var row = displayVals[i];
    var tglRaw = String(row[0] || "").trim();
    if (!tglRaw) continue;
    
    if (tglMulai && tglSelesai && tglMulai !== "" && tglSelesai !== "") {
      if (!isTanggalInRange_(tglRaw, tglMulai, tglSelesai)) {
        continue;
      }
    }
    
    list.push({
      rowNum: i + 5,
      tanggalRaw: tglRaw,
      tanggalHijriah: formatTanggalHijriahLengkap_(tglRaw),
      idPerson: String(row[1]).trim(),
      nama: row[2],
      jabatan: row[3],
      masuk: bersihkanWaktu_(row[4]),
      keluar: bersihkanWaktu_(row[5]),
      durasi: bersihkanWaktu_(row[6]),
      status: row[7] || "MASUK",
      sumber: (function (v) { v = String(v || "").trim(); return !v ? "" : (/^M:/.test(v) ? "BPSTI_EDIT" : "BPSTI"); })(kolBpsti[i] && kolBpsti[i][0])
    });
    
    if (limit && list.length >= limit) break;
  }
  return list;
}

/**
 * Menulis 1 baris RekapAbsen sekaligus (1 panggilan API, bukan 8).
 * Kolom jam ditulis sebagai teks agar tidak berubah jadi tanggal 1899 / zona waktu.
 */
function tulisBarisLog_(sheet, rowNum, v) {
  var bersih = function (x) { return (x === "-" || x === null || x === undefined) ? "" : x; };
  var range = sheet.getRange(rowNum, 1, 1, 8);
  sheet.getRange(rowNum, 1).setNumberFormat("@");
  sheet.getRange(rowNum, 5, 1, 3).setNumberFormat("@");
  range.setValues([[v[0], "'" + String(v[1]).trim(), v[2] || "", v[3] || "", bersih(v[4]), bersih(v[5]), bersih(v[6]), v[7] || "MASUK"]]);
}

function simpanLogAbsen_(data) {
  var ss = getSS_();
  var sheet = ss.getSheetByName("RekapAbsen");
  if (!sheet) throw new Error("Sheet RekapAbsen tidak ditemukan");
  
  var tgl = data.tanggalRaw ? normalisasiTanggalHijriah_(data.tanggalRaw) : getTanggalHijriah_().raw;
  if (!tgl) throw new Error("Format tanggal Hijriah tidak valid. Gunakan DD/MM/YYYY, contoh 05/06/1448");
  var masuk = normalisasiJam_(data.masuk);
  var keluar = normalisasiJam_(data.keluar);
  var durasi = normalisasiJam_(data.durasi);
  if (durasi === "-" && masuk !== "-" && keluar !== "-") {
    durasi = hitungDurasi_(masuk, keluar);
  }
  var status = data.status || (keluar !== "-" ? "KELUAR" : "MASUK");

  var kirimKoreksi = _propBpsti_().getProperty("BPSTI_KOREKSI") === "1";
  var lama = null, hasilBpsti = null;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var r = data.rowNum ? parseInt(data.rowNum, 10) : Math.max(sheet.getLastRow(), 4) + 1;
    if (data.rowNum) lama = _barisLama_(sheet, r);
    tulisBarisLog_(sheet, r, [tgl, String(data.idPerson).trim(), data.nama, data.jabatan || "", masuk, keluar, durasi, status]);
    if (data.rowNum) {
      var selI = sheet.getRange(r, KOLOM_ID_BPSTI);
      var idb = String(selI.getDisplayValue() || "").trim().replace(/^M:/, "");
      if (kirimKoreksi && status !== "BATAL") {
        // Kirim koreksi ke BPSTI (Laporan > Koreksi Absen > Ubah)
        try {
          hasilBpsti = _ubahDiBpsti_(lama, idb, { tanggal: tgl, idPerson: String(data.idPerson).trim(), masuk: masuk, keluar: keluar });
          if (hasilBpsti.idRecord) selI.setNumberFormat("@").setValue(hasilBpsti.idRecord); // sudah sama dengan BPSTI: tidak perlu dikunci
        } catch (e) { hasilBpsti = { ok: false, pesan: String(e.message || e) }; }
      }
      if ((!hasilBpsti || !hasilBpsti.ok) && idb) {
        // Gagal/tidak dikirim: kunci baris BPSTI agar editan tidak ditimpa sinkron berikutnya
        selI.setNumberFormat("@").setValue("M:" + idb);
      }
    }
  } finally {
    lock.releaseLock();
  }
  var msg = data.rowNum ? "Log presensi berhasil diperbarui!" : "Log presensi berhasil ditambahkan!";
  if (hasilBpsti) msg += " • BPSTI: " + hasilBpsti.pesan;
  else if (kirimKoreksi && !data.rowNum) msg += " • Sesi baru tidak dikirim ke BPSTI (BPSTI tidak menyediakan tambah absen manual).";
  return { success: true, message: msg, bpsti: hasilBpsti };
}

function hapusLogAbsen_(rowNum) {
  var ss = getSS_();
  var sheet = ss.getSheetByName("RekapAbsen");
  if (!sheet) throw new Error("Sheet RekapAbsen tidak ditemukan");
  
  var r = parseInt(rowNum, 10);
  if (r >= 5 && r <= sheet.getLastRow()) {
    var kirimKoreksi = _propBpsti_().getProperty("BPSTI_KOREKSI") === "1";
    var lama = kirimKoreksi ? _barisLama_(sheet, r) : null;
    sheet.deleteRow(r);
    var hasilBpsti = null;
    if (kirimKoreksi && lama) {
      try { hasilBpsti = _hapusDiBpsti_(lama); }
      catch (e) { hasilBpsti = { ok: false, pesan: String(e.message || e) }; }
    }
    return { success: true, message: "Log presensi berhasil dihapus!" + (hasilBpsti ? " • BPSTI: " + hasilBpsti.pesan : ""), bpsti: hasilBpsti };
  }
  throw new Error("Nomor baris tidak valid");
}

function simpanImportExcel_(rows, defaultTgl) {
  if (!rows || rows.length === 0) {
    return { success: false, message: "Tidak ada data untuk diimpor" };
  }
  var ss = getSS_();
  var sheet = ss.getSheetByName("RekapAbsen");
  if (!sheet) throw new Error("Sheet RekapAbsen tidak ditemukan");

  var tglDefault = normalisasiTanggalHijriah_(defaultTgl) || getTanggalHijriah_().raw;

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var lastRow = Math.max(sheet.getLastRow(), 4);

    // Kunci duplikat: tanggal|id|jamMasuk -> mencegah impor file yang sama 2x
    var kunciAda = {};
    if (lastRow >= 5) {
      var exist = bacaLogRekap_(sheet, 5, lastRow - 4);
      for (var e = 0; e < exist.length; e++) {
        kunciAda[normalisasiTanggalHijriah_(exist[e][0]) + "|" + String(exist[e][1]).trim() + "|" + normalisasiJam_(exist[e][4])] = true;
      }
    }

    var formattedRows = [];
    var dilewati = 0, duplikat = 0;
    var pengenalImpor = buatPengenalPeserta_();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var tgl = normalisasiTanggalHijriah_(r.tanggal || r.tanggalHijriah) || tglDefault;
      // ID dari Excel bisa rusak (mis. "1,45E+09"); cocokkan lewat nama bila ID tidak dikenal
      var idPerson = idTerselesaikan_(String(r.idPerson || "").replace(/^'/, "").trim(), r.nama, pengenalImpor);
      if (!idPerson) { dilewati++; continue; }
      var masuk = normalisasiJam_(r.masuk);
      var keluar = normalisasiJam_(r.keluar);
      var durasi = normalisasiJam_(r.durasi);
      if (durasi === "-" && masuk !== "-" && keluar !== "-") durasi = hitungDurasi_(masuk, keluar);
      if (masuk === "-" && durasi === "-") { dilewati++; continue; }

      var kunci = tgl + "|" + idPerson + "|" + masuk;
      if (kunciAda[kunci]) { duplikat++; continue; }
      kunciAda[kunci] = true;

      var status = r.status || (keluar !== "-" ? "KELUAR" : "MASUK");
      formattedRows.push([
        tgl, "'" + idPerson, String(r.nama || "").trim(), String(r.jabatan || "").trim(),
        masuk === "-" ? "" : masuk, keluar === "-" ? "" : keluar, durasi === "-" ? "" : durasi, status
      ]);
    }

    if (formattedRows.length > 0) {
      var target = sheet.getRange(lastRow + 1, 1, formattedRows.length, 8);
      sheet.getRange(lastRow + 1, 1, formattedRows.length, 1).setNumberFormat("@");
      sheet.getRange(lastRow + 1, 5, formattedRows.length, 3).setNumberFormat("@");
      target.setValues(formattedRows);
    }
  } finally {
    lock.releaseLock();
  }

  var msg = "Berhasil mengimpor " + formattedRows.length + " data presensi ke RekapAbsen!";
  if (duplikat) msg += " " + duplikat + " baris duplikat dilewati.";
  if (dilewati) msg += " " + dilewati + " baris tidak lengkap dilewati.";
  return { success: true, count: formattedRows.length, message: msg };
}

// TAP KIOSK PRESENSI
function presensiTap_(idInput) {
  var kirim = _propBpsti_().getProperty("BPSTI_KIRIM") === "1";
  var res = presensiTapInti_(idInput, true); // jam aplikasi selalu WIS (Istiwa), sama seperti BPSTI
  if (res && res.success && kirim) {
    try {
      res.bpsti = _kirimTapBpsti_(res.idPerson, res.waktu, res.tanggalRaw);
    } catch (e) {
      res.bpsti = { ok: false, pesan: String(e.message || e) };
      _catatKirimBpsti_({ ok: false, id: res.idPerson, jam: res.waktu, pesan: res.bpsti.pesan });
    }
  }
  return res;
}

function presensiTapInti_(idInput, pakaiIstiwa) {
  var idClean = String(idInput || "").trim();
  if (!idClean) return { success: false, message: "ID Person tidak boleh kosong!" };
  
  var pesertaList = getDataPeserta_();
  var peserta = null;
  for (var i = 0; i < pesertaList.length; i++) {
    if (String(pesertaList[i].idPerson).trim() === idClean) {
      peserta = pesertaList[i];
      break;
    }
  }
  
  if (!peserta) {
    return {
      success: false,
      message: "ID '" + idClean + "' tidak terdaftar di master data! Pastikan ID telah diinput di tab Data Peserta."
    };
  }
  
  var ss = getSS_();
  var sheet = ss.getSheetByName("RekapAbsen");
  if (!sheet) throw new Error("Sheet RekapAbsen tidak ditemukan");

  // Kunci agar 2 tap bersamaan tidak menulis ke baris yang sama / membuat baris ganda
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { success: false, message: "Server sedang sibuk, silakan tap ulang." };
  }
  try {
    // Jam memakai WIS (Istiwa) seperti kiosk BPSTI (pakaiIstiwa=false hanya untuk keperluan khusus)
    var jamStr = pakaiIstiwa ? jamIstiwa_(new Date()) : Utilities.formatDate(new Date(), ZONA_WAKTU, "HH:mm:ss");

    // PERBAIKAN UTAMA: tanggal Hijriah dihitung otomatis (dulu hardcode "23/05/1448")
    var hariIni = getTanggalHijriah_();
    var tglHijriahRaw = hariIni.raw;
    var tglHijriahTeks = hariIni.namaHari + ", " + hariIni.teks;

    var lastRow = sheet.getLastRow();
    var foundRow = null;
    var rowData = null;

    if (lastRow >= 5) {
      // Cukup baca 500 baris terakhir (sesi hari ini pasti di bawah) -> tetap cepat walau data ribuan
      var jumlahBaca = Math.min(lastRow - 4, 500);
      var mulai = lastRow - jumlahBaca + 1;
      var logs = bacaLogRekap_(sheet, mulai, jumlahBaca);
      for (var j = logs.length - 1; j >= 0; j--) {
        var r = logs[j];
        if (normalisasiTanggalHijriah_(r[0]) === tglHijriahRaw && String(r[1]).trim() === idClean) {
          // Hanya sesi yang masih terbuka (status MASUK & belum ada jam keluar)
          if (String(r[7]).trim().toUpperCase() === "MASUK" && normalisasiJam_(r[5]) === "-") {
            foundRow = mulai + j;
            rowData = r;
          }
          break; // baris terakhir milik ID ini hari ini sudah diperiksa
        }
      }
    }

    if (!foundRow) {
      var newRow = Math.max(sheet.getLastRow(), 4) + 1;
      tulisBarisLog_(sheet, newRow, [tglHijriahRaw, idClean, peserta.nama, peserta.jabatan, jamStr, "", "", "MASUK"]);

      return {
        success: true,
        action: "MASUK",
        nama: peserta.nama,
        idPerson: peserta.idPerson,
        jabatan: peserta.jabatan,
        alamat: peserta.alamat,
        foto: peserta.foto,
        waktu: jamStr,
        zonaJam: pakaiIstiwa ? "WIS" : "WIB",
        tanggalRaw: tglHijriahRaw,
        tanggalHijriah: tglHijriahTeks,
        message: "Presensi MASUK berhasil tercatat pada jam " + jamStr
      };
    }

    var jamMasukStr = normalisasiJam_(rowData[4]);
    var selisih = konversiWaktuKeDetik_(jamStr) - konversiWaktuKeDetik_(jamMasukStr);
    if (selisih >= 0 && selisih < JEDA_MIN_TAP_DETIK) {
      return {
        success: false,
        message: peserta.nama + " baru saja tap MASUK pukul " + jamMasukStr + ". Tap KELUAR bisa dilakukan setelah " + JEDA_MIN_TAP_DETIK + " detik."
      };
    }

    var durasiStr = hitungDurasi_(jamMasukStr, jamStr);
    sheet.getRange(foundRow, 6, 1, 3).setNumberFormat("@");
    sheet.getRange(foundRow, 6, 1, 3).setValues([[jamStr, durasiStr, "KELUAR"]]);

    return {
      success: true,
      action: "KELUAR",
      nama: peserta.nama,
      idPerson: peserta.idPerson,
      jabatan: peserta.jabatan,
      alamat: peserta.alamat,
      foto: peserta.foto,
      masuk: jamMasukStr,
      keluar: jamStr,
      waktu: jamStr,
      durasi: durasiStr,
      zonaJam: pakaiIstiwa ? "WIS" : "WIB",
      tanggalRaw: tglHijriahRaw,
      tanggalHijriah: tglHijriahTeks,
      message: "Presensi KELUAR berhasil tercatat. Total durasi: " + durasiStr
    };
  } finally {
    lock.releaseLock();
  }
}

// =========================================================================
// 3. KOREKSI ABSEN (MATRIKS 30 HARI - SINKRON REKAP ABSEN)
// =========================================================================

function getKoreksiAbsen_(bulanInput, tahunInput) {
  var rekap = getRekapitulasiData_(bulanInput, tahunInput);
  var bulanPadded = (rekap.bulan < 10 ? "0" + rekap.bulan : String(rekap.bulan));
  
  var headers = [
    { colIndex: 1, raw: "No", label: "No", fullLabel: "Nomor Urut" },
    { colIndex: 2, raw: "ID Person", label: "ID Person", fullLabel: "ID Person" },
    { colIndex: 3, raw: "Nama Peserta", label: "Nama Peserta", fullLabel: "Nama Peserta" },
    { colIndex: 4, raw: "Jabatan", label: "Jabatan", fullLabel: "Jabatan" }
  ];
  
  for (var d = 1; d <= 30; d++) {
    var dPadded = (d < 10 ? "0" + d : String(d));
    var rawDate = dPadded + "/" + bulanPadded + "/" + rekap.tahun;
    var cDay = rekap.calendarDays[d - 1];
    var labelTgl = d + " " + rekap.namaBulanSingkat + (cDay.isJumat ? " (Jum)" : "");
    var fullLabelTgl = cDay.namaHari + ", " + d + " " + rekap.namaBulan + " " + rekap.tahun + " H";
    
    headers.push({
      colIndex: d + 4,
      raw: rawDate,
      label: labelTgl,
      fullLabel: fullLabelTgl,
      day: d,
      namaHari: cDay.namaHari,
      isJumat: cDay.isJumat,
      isLuarBulan: cDay.isLuarBulan,
      isHariIni: cDay.isHariIni
    });
  }
  
  headers.push({ colIndex: 35, raw: "Total Durasi", label: "Total Realita", fullLabel: "Total Realita Jam Piket" });
  headers.push({ colIndex: 36, raw: "Hari Masuk", label: "Hari Masuk", fullLabel: "Total Hari Hadir Piket" });
  headers.push({ colIndex: 37, raw: "Hari Aktif", label: "Hari Aktif", fullLabel: "Total Hari Kewajiban Piket" });
  
  var rows = [];
  for (var j = 0; j < rekap.pesertaList.length; j++) {
    var pItem = rekap.pesertaList[j];
    var pData = rekap.mapPeserta[pItem.idPerson];
    if (!pData) continue;
    
    var dailyDurations = [];
    for (var day = 1; day <= 30; day++) {
      var sec = pData.dailySec[day] || 0;
      dailyDurations.push(sec > 0 ? formatDetikKeWaktu_(sec) : "-");
    }
    
    var totalFormatted = pData.totalRealitaSec > 0 ? formatDetikKeWaktu_(pData.totalRealitaSec) : "-";
    
    rows.push({
      rowNum: pItem.rowNum,
      no: pItem.no,
      idPerson: pItem.idPerson,
      nama: pItem.nama,
      jabatan: pItem.jabatan,
      dailyDurations: dailyDurations,
      totalDurasi: totalFormatted,
      hariMasuk: pData.hariMasuk,
      hariAktif: pData.hariAktif
    });
  }
  
  return {
    bulan: rekap.bulan,
    tahun: rekap.tahun,
    namaBulan: rekap.namaBulan,
    periodeHijriah: rekap.periodeHijriah,
    jumlahHari: rekap.jumlahHari,
    sumberKalender: rekap.sumberKalender,
    headers: headers,
    rows: rows
  };
}

/**
 * Koreksi durasi 1 sel matriks (1 peserta, 1 tanggal).
 * Perbaikan:
 *  - Dulu hanya baris pertama yang diubah; jika hari itu ada 2+ sesi, total tetap salah.
 *    Sekarang baris pertama jadi "KOREKSI" dengan durasi baru, baris lain ditandai "BATAL" (tetap tersimpan untuk jejak audit).
 *  - Koreksi ke 0 dulu tidak berefek karena durasi dihitung ulang dari jam masuk/keluar. Sekarang semua baris jadi "BATAL".
 *  - Baris baru dulu diberi jam masuk palsu 08:00 tanpa jam keluar, sehingga tap kiosk berikutnya
 *    dianggap KELUAR dari jam 08:00. Sekarang tanpa jam masuk & status "KOREKSI".
 */
function simpanEditKoreksi_(data) {
  var ss = getSS_();
  var idPerson = String(data.idPerson || "").trim();
  var tanggalRaw = normalisasiTanggalHijriah_(data.tanggalRaw);
  var input = String(data.nilai || "").trim();
  var nilai = (input === "" || input === "-" || input === "0") ? "00:00:00" : normalisasiJam_(input);
  if (nilai === "-") throw new Error("Format durasi tidak valid. Gunakan HH:mm:ss, contoh 03:45:00");
  if (!idPerson || !tanggalRaw) throw new Error("Data koreksi tidak lengkap");
  var nol = konversiWaktuKeDetik_(nilai) === 0;

  var sheetRekap = ss.getSheetByName("RekapAbsen");
  if (!sheetRekap) throw new Error("Sheet RekapAbsen tidak ditemukan");

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var lastRow = sheetRekap.getLastRow();
    var barisCocok = [];
    if (lastRow >= 5) {
      var vals = bacaLogRekap_(sheetRekap, 5, lastRow - 4);
      for (var i = 0; i < vals.length; i++) {
        if (normalisasiTanggalHijriah_(vals[i][0]) === tanggalRaw && String(vals[i][1]).trim() === idPerson &&
            String(vals[i][7]).trim().toUpperCase() !== "BATAL") {
          barisCocok.push(i + 5);
        }
      }
    }

    if (barisCocok.length > 0) {
      for (var b = 0; b < barisCocok.length; b++) {
        var rn = barisCocok[b];
        if (b === 0 && !nol) {
          sheetRekap.getRange(rn, 7).setNumberFormat("@");
          sheetRekap.getRange(rn, 7, 1, 2).setValues([[nilai, "KOREKSI"]]);
        } else {
          sheetRekap.getRange(rn, 8).setValue("BATAL");
        }
      }
    } else if (!nol) {
      var pesertaList = getDataPeserta_();
      var pInfo = null;
      for (var p = 0; p < pesertaList.length; p++) {
        if (pesertaList[p].idPerson === idPerson) { pInfo = pesertaList[p]; break; }
      }
      var newR = Math.max(sheetRekap.getLastRow(), 4) + 1;
      tulisBarisLog_(sheetRekap, newR, [tanggalRaw, idPerson, pInfo ? pInfo.nama : "", pInfo ? pInfo.jabatan : "", "", "", nilai, "KOREKSI"]);
    }
  } finally {
    lock.releaseLock();
  }

  return { success: true, message: nol ? "Durasi dikosongkan (log ditandai BATAL)." : "Durasi berhasil disimpan ke Rekap Absen!" };
}

// =========================================================================
// 4. REKAP PEKANAN (PIMPINAN: KEPALA, WAKIL I-VI, TU I & TU II)
// =========================================================================

function getRekapPimpinan_(bulanInput, tahunInput) {
  var rekap = getRekapitulasiData_(bulanInput, tahunInput);
  var list = [];
  var noUrut = 1;
  
  for (var j = 0; j < rekap.pesertaList.length; j++) {
    var pItem = rekap.pesertaList[j];
    var pData = rekap.mapPeserta[pItem.idPerson];
    if (!pData) continue;
    
    // Tampilkan 9 Pimpinan Labsoma (Kepala, Wakil I-VI, TU I, TU II)
    if (pData.isPimpinan) {
      var p1Str = pData.pekan1Sec > 0 ? formatDetikKeWaktu_(pData.pekan1Sec) : "-";
      var p2Str = pData.pekan2Sec > 0 ? formatDetikKeWaktu_(pData.pekan2Sec) : "-";
      var p3Str = pData.pekan3Sec > 0 ? formatDetikKeWaktu_(pData.pekan3Sec) : "-";
      var p4Str = pData.pekan4Sec > 0 ? formatDetikKeWaktu_(pData.pekan4Sec) : "-";
      var totStr = pData.totalRealitaSec > 0 ? formatDetikKeWaktu_(pData.totalRealitaSec) : "-";
      
      // Rata-rata per Hari = Total Realita / Hari Masuk (saat hadir piket)
      var rataRataStr = "-";
      if (pData.hariMasuk > 0 && pData.totalRealitaSec > 0) {
        var avgSec = Math.floor(pData.totalRealitaSec / pData.hariMasuk);
        rataRataStr = formatDetikKeWaktu_(avgSec);
      }
      
      var targetSec = pData.jamWajibDetik;
      var persen = targetSec > 0 ? ((pData.totalRealitaSec / targetSec) * 100).toFixed(1) : 0;
      var statusCapaian = "-";
      if (pData.totalRealitaSec >= targetSec && targetSec > 0) {
        statusCapaian = "TERCAPAI (" + persen + "%)";
      } else if (pData.totalRealitaSec > 0) {
        statusCapaian = "BELUM TERCAPAI (" + persen + "%)";
      } else {
        statusCapaian = "BELUM HADIR";
      }
      
      list.push({
        rowNum: pItem.rowNum,
        no: noUrut++,
        idPerson: pItem.idPerson,
        nama: pItem.nama,
        jabatan: pItem.jabatan,
        kesanggupan: pData.kesanggupanDisplayJam,
        pekan1: p1Str,
        pekan2: p2Str,
        pekan3: p3Str,
        pekan4: p4Str,
        totalJam: totStr,
        targetJam: pData.jamWajibStr,
        hariAktif: pData.hariAktif,  // Hari yang disanggupi (selain Jum'at & izin)
        hariMasuk: pData.hariMasuk,  // Realita hari piket hadir
        rataRata: rataRataStr,
        status: statusCapaian
      });
    }
  }
  
  return {
    bulan: rekap.bulan,
    tahun: rekap.tahun,
    namaBulan: rekap.namaBulan,
    periodeHijriah: rekap.periodeHijriah,
    rows: list
  };
}

// =========================================================================
// 5. TOTAL BULANAN (SINKRON REKAP ABSEN)
// =========================================================================

function getTotalBulanan_(bulanInput, tahunInput) {
  var rekap = getRekapitulasiData_(bulanInput, tahunInput);
  var list = [];
  var totalJamSemuaDetik = 0;
  var totalHariMasukSemua = 0;
  var totalHariAktifSemua = 0;
  
  for (var j = 0; j < rekap.pesertaList.length; j++) {
    var pItem = rekap.pesertaList[j];
    var pData = rekap.mapPeserta[pItem.idPerson];
    if (!pData) continue;
    
    totalJamSemuaDetik += pData.totalRealitaSec;
    totalHariMasukSemua += pData.hariMasuk;
    totalHariAktifSemua += pData.hariAktif;
    
    var totStr = pData.totalRealitaSec > 0 ? formatDetikKeWaktu_(pData.totalRealitaSec) : "-";
    var targetSec = pData.jamWajibDetik;
    var jamWajibStr = pData.jamWajibStr;
    
    var diffSec = pData.totalRealitaSec - targetSec;
    var selisihStr = "-";
    if (pData.totalRealitaSec > 0) {
      if (diffSec >= 0) {
        selisihStr = "+" + formatDetikKeWaktu_(diffSec);
      } else {
        selisihStr = "-" + formatDetikKeWaktu_(Math.abs(diffSec));
      }
    }
    
    var persen = targetSec > 0 ? ((pData.totalRealitaSec / targetSec) * 100).toFixed(1) + "%" : "0%";
    var status = "-";
    if (pData.totalRealitaSec >= targetSec && targetSec > 0) {
      status = pData.totalRealitaSec > targetSec ? "LEBIH" : "TUNTAS";
    } else if (pData.totalRealitaSec > 0) {
      status = "BELUM TERCAPAI";
    } else {
      status = "BELUM HADIR";
    }
    
    list.push({
      rowNum: pItem.rowNum,
      no: j + 1,
      idPerson: pItem.idPerson,
      nama: pItem.nama,
      jabatan: pItem.jabatan,
      totalJam: totStr,
      hariMasuk: pData.hariMasuk, // Realita kehadiran
      hariAktif: pData.hariAktif, // Hari yang disanggupi
      jamWajib: jamWajibStr,
      hariAktifBerjalan: pData.hariAktifBerjalan,
      jamWajibBerjalan: formatDetikKeWaktu_(pData.jamWajibBerjalanDetik),
      persenBerjalan: pData.jamWajibBerjalanDetik > 0 ? ((pData.totalRealitaSec / pData.jamWajibBerjalanDetik) * 100).toFixed(1) + "%" : "-",
      selisihJam: selisihStr,
      persentase: persen,
      status: status
    });
  }
  
  var avgHarianStr = "-";
  if (totalHariMasukSemua > 0 && totalJamSemuaDetik > 0) {
    avgHarianStr = formatDetikKeWaktu_(Math.floor(totalJamSemuaDetik / totalHariMasukSemua));
  }
  
  var ringkasan = {
    totalJamKeseluruhan: formatDetikKeWaktu_(totalJamSemuaDetik),
    totalHariMasuk: totalHariMasukSemua,
    totalHariAktif: totalHariAktifSemua,
    rataRataJamHarian: avgHarianStr
  };
  
  return {
    bulan: rekap.bulan,
    tahun: rekap.tahun,
    namaBulan: rekap.namaBulan,
    periodeHijriah: rekap.periodeHijriah,
    ringkasan: ringkasan,
    rows: list
  };
}

// =========================================================================
// 6. REKAP KALENDER BULANAN (TAMPILAN KALENDER HIJRIAH PER ANGGOTA / PIMPINAN)
// Data mentah per peserta per tanggal dikirim sekali; filter kategori & peserta
// dilakukan di browser agar pergantian pilihan terasa instan.
// =========================================================================

function getRekapKalender_(bulanInput, tahunInput) {
  var rekap = getRekapitulasiData_(bulanInput, tahunInput);
  var days = ['sabtu', 'ahad', 'senin', 'selasa', 'rabu', 'kamis'];
  var peserta = [];

  for (var j = 0; j < rekap.pesertaList.length; j++) {
    var pItem = rekap.pesertaList[j];
    var pData = rekap.mapPeserta[pItem.idPerson];
    if (!pData) continue;

    var harian = [];
    var sesi = [];
    for (var d = 1; d <= 30; d++) {
      harian.push(pData.dailySec[d] || 0);
      // urutkan sesi menurut jam masuk
      sesi.push((pData.sesiHarian[d] || []).slice().sort(function (a, b) { return String(a.masuk).localeCompare(String(b.masuk)); }));
    }

    // Hari mana saja peserta ini sanggup (untuk menandai "Izin" di kalender)
    var sanggup = {};
    for (var k = 0; k < days.length; k++) {
      var set = pData.kesanggupan[days[k]];
      sanggup[days[k]] = set ? { aktif: !!set.aktif, detik: konversiWaktuKeDetik_(set.jam) } : { aktif: false, detik: 0 };
    }

    peserta.push({
      idPerson: pItem.idPerson,
      nama: pItem.nama,
      jabatan: pItem.jabatan,
      isPimpinan: !!pData.isPimpinan,
      harianDetik: harian,
      sesiHarian: sesi,
      totalDetik: pData.totalRealitaSec,
      hariMasuk: pData.hariMasuk,
      hariAktif: pData.hariAktif,
      jamWajibDetik: pData.jamWajibDetik,
      hariAktifBerjalan: pData.hariAktifBerjalan,
      jamWajibBerjalanDetik: pData.jamWajibBerjalanDetik,
      sanggup: sanggup
    });
  }

  return {
    bulan: rekap.bulan,
    tahun: rekap.tahun,
    namaBulan: rekap.namaBulan,
    periodeHijriah: rekap.periodeHijriah,
    jumlahHari: rekap.jumlahHari,
    sumberKalender: rekap.sumberKalender,
    calendarDays: rekap.calendarDays,
    peserta: peserta
  };
}

// =========================================================================
// 7. KEAMANAN: LOGIN, SESI & HAK AKSES
// -------------------------------------------------------------------------
// Browser hanya bisa memanggil fungsi di FUNGSI_PUBLIK (lewat doPost).
// Setiap permintaan data lewat api() yang memeriksa sesi & peran.
//
// Peran:
//   ADMIN    : semua menu + kelola pengguna
//   PIMPINAN : hanya Rekap Pekanan & Kalender Bulanan, hanya data dirinya
//   GURU     : hanya Kalender Bulanan, hanya data dirinya
// =========================================================================

var SESI_DETIK = 6 * 60 * 60;   // sesi 6 jam (maks. CacheService), diperpanjang tiap aktivitas
var MAKS_GAGAL_LOGIN = 5;       // setelah 5x salah password, akun dikunci sementara
var KUNCI_DETIK = 5 * 60;       // lama kunci: 5 menit
var KOLOM_PENGGUNA = ["Username", "Password Hash", "Salt", "Role", "ID Person", "Nama", "Status", "Dibuat", "Login Terakhir"];

/** Hak akses per peran: nama metode api -> boleh/tidak */
var HAK_AKSES = {
  ADMIN: "*",
  PIMPINAN: { getInfoHariIni: true, getRekapPimpinan: true, getRekapKalender: true },
  GURU: { getInfoHariIni: true, getRekapKalender: true }
};

/** Metode yang boleh dipanggil lewat api() & fungsi internalnya */
var DAFTAR_API = {
  getInfoHariIni: function () { return getInfoHariIni_(); },
  getDataPeserta: function () { return getDataPeserta_(); },
  simpanPeserta: function (d) { return simpanPeserta_(d); },
  unggahFotoPeserta: function (d) { return unggahFotoPeserta_(d); },
  cekKirimanBpsti: function () { return cekKirimanBpsti_(); },
  hapusPeserta: function (r) { return hapusPeserta_(r); },
  getRekapAbsen: function (a, b, sesi, limit) { return getRekapAbsen_(a, b, limit); },
  simpanLogAbsen: function (d) { return simpanLogAbsen_(d); },
  hapusLogAbsen: function (r) { return hapusLogAbsen_(r); },
  simpanImportExcel: function (rows, tgl) { return simpanImportExcel_(rows, tgl); },
  presensiTap: function (id) { return presensiTap_(id); },
  getKoreksiAbsen: function (b, t) { return getKoreksiAbsen_(b, t); },
  simpanEditKoreksi: function (d) { return simpanEditKoreksi_(d); },
  perbaikiIdRekap: function () { return perbaikiIdRekapAbsen_(); },
  // Sinkron Presensi BPSTI (ADMIN saja)
  getStatusBpsti: function () { return getStatusBpsti_(); },
  simpanAkunBpsti: function (d) { return simpanAkunBpsti_(d); },
  sinkronBpsti: function (a, b, sesi, opsi) { return sinkronBpsti_(a, b, opsi); },
  aturJadwalBpsti: function (j) { return aturJadwalBpsti_(j); },
  aturKirimTapBpsti: function (a) { return aturKirimTapBpsti_(a); },
  aturKoreksiBpsti: function (a) { return aturKoreksiBpsti_(a); },
  getRekapPimpinan: function (b, t, sesi) {
    var res = getRekapPimpinan_(b, t);
    if (sesi.role !== "ADMIN") res.rows = res.rows.filter(function (r) { return r.idPerson === sesi.idPerson; });
    return res;
  },
  getTotalBulanan: function (b, t) { return getTotalBulanan_(b, t); },
  getKesanggupanList: function () { return getKesanggupanList_(); },
  simpanKesanggupan: function (d) { return simpanKesanggupan_(d); },
  getRekapKalender: function (b, t, sesi) {
    var res = getRekapKalender_(b, t);
    if (sesi.role !== "ADMIN") res.peserta = res.peserta.filter(function (p) { return p.idPerson === sesi.idPerson; });
    return res;
  },
  // Manajemen pengguna (ADMIN saja)
  getDaftarPengguna: function () { return getDaftarPengguna_(); },
  getPesertaUntukAkun: function () { return getPesertaUntukAkun_(); },
  simpanPengguna: function (d, x, sesi) { return simpanPengguna_(d, sesi); },
  hapusPengguna: function (u, x, sesi) { return hapusPengguna_(u, sesi); },
  buatAkunMassal: function (d) { return buatAkunMassal_(d); }
};

/**
 * Satu-satunya pintu masuk data dari browser.
 * @param {string} token  token sesi dari login()
 * @param {string} metode nama metode di DAFTAR_API
 * @param {Array}  args   argumen
 */
function api(token, metode, args) {
  var sesi = ambilSesi_(token);
  if (!sesi) throw new Error("SESI_HABIS: Sesi Anda berakhir, silakan login kembali.");
  var fn = DAFTAR_API[metode];
  if (!fn) throw new Error("Metode tidak dikenal: " + metode);
  var hak = HAK_AKSES[sesi.role];
  if (hak !== "*" && !(hak && hak[metode])) {
    throw new Error("AKSES_DITOLAK: Akun " + sesi.role + " tidak memiliki akses ke fitur ini.");
  }
  args = args || [];
  // Urutan argumen ke fungsi: (arg1, arg2, sesi, arg3)
  return fn(args[0], args[1], sesi, args[2]);
}

// ---------- Publik: status, login, logout ----------

/** Apakah belum ada satu pun akun (perlu membuat Admin pertama)? */
function cekStatusSetup() {
  return { perluSetup: bacaPengguna_().length === 0 };
}

/** Membuat akun ADMIN pertama. Hanya bisa saat sheet Pengguna masih kosong. */
function setupAdminPertama(username, password, nama) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (bacaPengguna_().length > 0) throw new Error("Akun Admin sudah ada. Silakan login.");
    validasiUsername_(username);
    validasiPassword_(password);
    var salt = Utilities.getUuid();
    var sheet = getSheetPengguna_();
    sheet.appendRow([String(username).trim().toLowerCase(), hashPassword_(password, salt), salt, "ADMIN", "", nama || "Administrator", "AKTIF", sekarangStr_(), ""]);
    hapusCachePengguna_();
  } finally {
    lock.releaseLock();
  }
  return login(username, password);
}

function login(username, password) {
  var uname = String(username || "").trim().toLowerCase();
  if (!uname || !password) throw new Error("Username dan password wajib diisi.");

  var cache = CacheService.getScriptCache();
  var kunciKey = "gagal_" + uname;
  var gagal = parseInt(cache.get(kunciKey) || "0", 10);
  if (gagal >= MAKS_GAGAL_LOGIN) {
    throw new Error("Terlalu banyak percobaan gagal. Akun dikunci sementara, coba lagi dalam 5 menit.");
  }

  var user = cariPengguna_(uname);
  var cocok = user && hashPassword_(password, user.salt) === user.hash;
  if (!cocok) {
    cache.put(kunciKey, String(gagal + 1), KUNCI_DETIK);
    Utilities.sleep(400); // perlambat tebak-tebakan password
    throw new Error("Username atau password salah." + (gagal + 1 >= 3 ? " Sisa percobaan: " + Math.max(0, MAKS_GAGAL_LOGIN - gagal - 1) : ""));
  }
  if (user.status !== "AKTIF") throw new Error("Akun ini dinonaktifkan. Hubungi Admin.");

  // Akun Pimpinan/Guru wajib terhubung ke Data Peserta yang masih ada
  var peserta = null;
  if (user.role !== "ADMIN") {
    peserta = cariPesertaById_(user.idPerson);
    if (!peserta) throw new Error("Data peserta untuk akun ini (ID " + user.idPerson + ") tidak ditemukan. Hubungi Admin.");
  }

  cache.remove(kunciKey);
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, "");
  var sesi = {
    username: user.username,
    role: user.role,
    idPerson: user.idPerson,
    nama: peserta ? peserta.nama : user.nama,
    jabatan: peserta ? peserta.jabatan : "Administrator",
    alamat: peserta ? (peserta.alamat || "") : "",
    foto: peserta ? (peserta.foto || "") : ""
  };
  cache.put("sesi_" + token, JSON.stringify(sesi), SESI_DETIK);
  getSheetPengguna_().getRange(user.rowNum, 9).setValue(sekarangStr_());
  return { token: token, user: sesi };
}

/** Dipanggil saat aplikasi dibuka ulang: masih login atau tidak? */
function cekSesi(token) {
  var sesi = ambilSesi_(token);
  return sesi ? { valid: true, user: sesi } : { valid: false };
}

function logout(token) {
  if (token) CacheService.getScriptCache().remove("sesi_" + token);
  return { success: true };
}

/** Semua peran boleh mengganti password sendiri */
function gantiPasswordSendiri(token, passwordLama, passwordBaru) {
  var sesi = ambilSesi_(token);
  if (!sesi) throw new Error("SESI_HABIS: Sesi berakhir, silakan login kembali.");
  var user = cariPengguna_(sesi.username);
  if (!user || hashPassword_(passwordLama, user.salt) !== user.hash) throw new Error("Password lama salah.");
  validasiPassword_(passwordBaru);
  var salt = Utilities.getUuid();
  getSheetPengguna_().getRange(user.rowNum, 2, 1, 2).setValues([[hashPassword_(passwordBaru, salt), salt]]);
  hapusCachePengguna_();
  return { success: true, message: "Password berhasil diganti." };
}

// ---------- Internal: sesi & hash ----------

function ambilSesi_(token) {
  if (!token || typeof token !== "string" || token.length < 30) return null;
  var cache = CacheService.getScriptCache();
  var raw = cache.get("sesi_" + token);
  if (!raw) return null;
  var sesi = JSON.parse(raw);
  // Pastikan akun masih ada, aktif & perannya belum diubah Admin
  var user = cariPengguna_(sesi.username);
  if (!user || user.status !== "AKTIF" || user.role !== sesi.role || user.idPerson !== sesi.idPerson) {
    cache.remove("sesi_" + token);
    return null;
  }
  cache.put("sesi_" + token, raw, SESI_DETIK); // perpanjang sesi (sliding)
  return sesi;
}

function pepper_() {
  var props = PropertiesService.getScriptProperties();
  var p = props.getProperty("AUTH_PEPPER");
  if (!p) {
    p = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty("AUTH_PEPPER", p);
  }
  return p;
}

/** SHA-256 berulang + salt per akun + pepper rahasia di Script Properties */
function hashPassword_(password, salt) {
  var data = pepper_() + "|" + salt + "|" + String(password);
  var dataBytes = Utilities.newBlob(data).getBytes();
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, data, Utilities.Charset.UTF_8);
  for (var i = 0; i < 100; i++) {
    bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes.concat(dataBytes));
  }
  return Utilities.base64Encode(bytes);
}

function validasiUsername_(u) {
  var s = String(u || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(s)) throw new Error("Username 3-30 karakter: huruf kecil, angka, titik, minus, atau garis bawah (tanpa spasi).");
  return s;
}
function validasiPassword_(p) {
  if (!p || String(p).length < 6) throw new Error("Password minimal 6 karakter.");
}
function sekarangStr_() {
  return Utilities.formatDate(new Date(), ZONA_WAKTU, "yyyy-MM-dd HH:mm:ss");
}

// ---------- Internal: sheet Pengguna ----------

function getSheetPengguna_() {
  var ss = getSS_();
  var sheet = ss.getSheetByName("Pengguna");
  if (!sheet) {
    sheet = ss.insertSheet("Pengguna");
    sheet.getRange(1, 1, 1, KOLOM_PENGGUNA.length).setValues([KOLOM_PENGGUNA])
      .setBackground("#0b5e39").setFontColor("#ffffff").setFontWeight("bold");
    sheet.getRange("A:I").setNumberFormat("@");
    sheet.setFrozenRows(1);
    try { sheet.hideColumns(2, 2); } catch (e) {} // sembunyikan kolom hash & salt
  }
  return sheet;
}

function bacaPengguna_() {
  var cache = CacheService.getScriptCache();
  var c = cache.get("daftar_pengguna");
  if (c) return JSON.parse(c);
  var sheet = getSheetPengguna_();
  var last = sheet.getLastRow();
  var list = [];
  if (last >= 2) {
    var vals = sheet.getRange(2, 1, last - 1, 9).getDisplayValues();
    for (var i = 0; i < vals.length; i++) {
      var v = vals[i];
      if (!String(v[0]).trim()) continue;
      list.push({
        rowNum: i + 2,
        username: String(v[0]).trim().toLowerCase(),
        hash: v[1], salt: v[2],
        role: String(v[3]).trim().toUpperCase(),
        idPerson: String(v[4]).replace(/^'/, "").trim(),
        nama: v[5],
        status: String(v[6]).trim().toUpperCase() || "AKTIF",
        dibuat: v[7], loginTerakhir: v[8]
      });
    }
  }
  try { cache.put("daftar_pengguna", JSON.stringify(list), 600); } catch (e) {}
  return list;
}

function hapusCachePengguna_() {
  CacheService.getScriptCache().remove("daftar_pengguna");
}

function cariPengguna_(username) {
  var u = String(username || "").trim().toLowerCase();
  var list = bacaPengguna_();
  for (var i = 0; i < list.length; i++) if (list[i].username === u) return list[i];
  return null;
}

function cariPesertaById_(id) {
  var list = getDataPeserta_();
  for (var i = 0; i < list.length; i++) if (list[i].idPerson === String(id || "").trim()) return list[i];
  return null;
}

/** Peran yang sesuai Data Peserta: pimpinan (9 pimpinan / Kesanggupan "YA") -> PIMPINAN, selainnya GURU */
function peranSesuaiPeserta_(peserta, mapKes) {
  var kes = mapKes ? mapKes[peserta.idPerson] : null;
  var pim = kes ? kes.isPimpinan : !!kodePimpinan_(peserta.idPerson, peserta.jabatan);
  return pim ? "PIMPINAN" : "GURU";
}

function _mapKesanggupan_() {
  var list = getKesanggupanList_();
  var map = {};
  for (var i = 0; i < list.length; i++) map[list[i].idPerson] = list[i];
  return map;
}

// ---------- Internal: kelola pengguna (ADMIN) ----------

function getDaftarPengguna_() {
  var list = bacaPengguna_();
  var peserta = getDataPeserta_();
  var mapP = {};
  for (var i = 0; i < peserta.length; i++) mapP[peserta[i].idPerson] = peserta[i];
  return list.map(function (u) {
    var p = mapP[u.idPerson];
    return {
      username: u.username, role: u.role, idPerson: u.idPerson,
      nama: p ? p.nama : u.nama, jabatan: p ? p.jabatan : (u.role === "ADMIN" ? "Administrator" : "-"),
      status: u.status, dibuat: u.dibuat, loginTerakhir: u.loginTerakhir,
      pesertaHilang: u.role !== "ADMIN" && !p
    };
  });
}

/** Daftar peserta + peran yang sesuai + apakah sudah punya akun (untuk form) */
function getPesertaUntukAkun_() {
  var peserta = getDataPeserta_();
  var mapKes = _mapKesanggupan_();
  var users = bacaPengguna_();
  var punya = {};
  users.forEach(function (u) { if (u.idPerson) punya[u.idPerson] = u.username; });
  return peserta.map(function (p) {
    return { idPerson: p.idPerson, nama: p.nama, jabatan: p.jabatan, peran: peranSesuaiPeserta_(p, mapKes), akun: punya[p.idPerson] || "" };
  });
}

/**
 * Tambah / ubah pengguna.
 * data: { mode: "baru"|"ubah", username, password (opsional saat ubah), role, idPerson, status }
 */
function simpanPengguna_(data, sesi) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getSheetPengguna_();
    var uname = validasiUsername_(data.username);
    var role = String(data.role || "").toUpperCase();
    if (!HAK_AKSES[role]) throw new Error("Peran tidak valid.");
    var status = String(data.status || "AKTIF").toUpperCase() === "NONAKTIF" ? "NONAKTIF" : "AKTIF";
    var idPerson = String(data.idPerson || "").trim();
    var nama = "Administrator";

    // Akun Pimpinan/Guru WAJIB sesuai Data Peserta
    if (role !== "ADMIN") {
      var p = cariPesertaById_(idPerson);
      if (!p) throw new Error("ID Person " + idPerson + " tidak ada di Data Peserta.");
      var seharusnya = peranSesuaiPeserta_(p, _mapKesanggupan_());
      if (seharusnya !== role) {
        throw new Error(p.nama + " (" + (p.jabatan || "-") + ") di Data Peserta adalah " + seharusnya + ", jadi peran akunnya harus " + seharusnya + ".");
      }
      nama = p.nama;
    } else if (idPerson) {
      var pa = cariPesertaById_(idPerson);
      nama = pa ? pa.nama : nama;
    } else {
      nama = data.nama || "Administrator";
    }

    var users = bacaPengguna_();
    var lama = null;
    for (var i = 0; i < users.length; i++) {
      var u = users[i];
      if (data.mode === "ubah" && u.username === String(data.usernameLama || uname).toLowerCase()) lama = u;
    }
    for (var j = 0; j < users.length; j++) {
      var x = users[j];
      if (lama && x.username === lama.username) continue;
      if (x.username === uname) throw new Error("Username '" + uname + "' sudah dipakai.");
      if (idPerson && x.idPerson === idPerson) throw new Error("Peserta ini sudah punya akun: " + x.username);
    }

    if (data.mode === "ubah") {
      if (!lama) throw new Error("Pengguna tidak ditemukan.");
      if (lama.username === sesi.username && (role !== "ADMIN" || status !== "AKTIF")) {
        throw new Error("Anda tidak bisa menurunkan peran / menonaktifkan akun Anda sendiri.");
      }
      if (lama.role === "ADMIN" && (role !== "ADMIN" || status !== "AKTIF") && hitungAdminAktif_(users) <= 1) {
        throw new Error("Harus tersisa minimal 1 Admin aktif.");
      }
      var hash = lama.hash, salt = lama.salt;
      if (data.password) {
        validasiPassword_(data.password);
        salt = Utilities.getUuid();
        hash = hashPassword_(data.password, salt);
      }
      sheet.getRange(lama.rowNum, 1, 1, 7).setValues([[uname, hash, salt, role, idPerson, nama, status]]);
    } else {
      validasiPassword_(data.password);
      var salt2 = Utilities.getUuid();
      sheet.appendRow([uname, hashPassword_(data.password, salt2), salt2, role, idPerson, nama, status, sekarangStr_(), ""]);
    }
    hapusCachePengguna_();
  } finally {
    lock.releaseLock();
  }
  return { success: true, message: data.mode === "ubah" ? "Pengguna berhasil diperbarui." : "Pengguna baru berhasil dibuat." };
}

function hitungAdminAktif_(users) {
  return users.filter(function (u) { return u.role === "ADMIN" && u.status === "AKTIF"; }).length;
}

function hapusPengguna_(username, sesi) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var u = cariPengguna_(username);
    if (!u) throw new Error("Pengguna tidak ditemukan.");
    if (u.username === sesi.username) throw new Error("Anda tidak bisa menghapus akun Anda sendiri.");
    if (u.role === "ADMIN" && hitungAdminAktif_(bacaPengguna_()) <= 1) throw new Error("Harus tersisa minimal 1 Admin aktif.");
    getSheetPengguna_().deleteRow(u.rowNum);
    hapusCachePengguna_();
  } finally {
    lock.releaseLock();
  }
  return { success: true, message: "Pengguna " + username + " dihapus." };
}

/**
 * Buat akun otomatis untuk peserta yang belum punya akun.
 * Username = ID Person, password acak 6 digit (ditampilkan SEKALI ke Admin untuk dibagikan).
 * data: { kategori: "SEMUA" | "PIMPINAN" | "GURU" }
 */
function buatAkunMassal_(data) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var hasil = [];
  try {
    var kat = String((data && data.kategori) || "SEMUA").toUpperCase();
    var kandidat = getPesertaUntukAkun_().filter(function (p) {
      return !p.akun && (kat === "SEMUA" || p.peran === kat);
    });
    var users = bacaPengguna_();
    var dipakai = {};
    users.forEach(function (u) { dipakai[u.username] = true; });
    var rows = [];
    kandidat.forEach(function (p) {
      var uname = String(p.idPerson).toLowerCase().replace(/[^a-z0-9._-]/g, "");
      if (!uname || dipakai[uname]) return;
      var pass = String(Math.floor(100000 + Math.random() * 900000));
      var salt = Utilities.getUuid();
      rows.push([uname, hashPassword_(pass, salt), salt, p.peran, p.idPerson, p.nama, "AKTIF", sekarangStr_(), ""]);
      hasil.push({ username: uname, password: pass, nama: p.nama, jabatan: p.jabatan, role: p.peran });
      dipakai[uname] = true;
    });
    if (rows.length) {
      var sheet = getSheetPengguna_();
      sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 9).setNumberFormat("@").setValues(rows);
    }
    hapusCachePengguna_();
  } finally {
    lock.releaseLock();
  }
  return { success: true, akun: hasil, message: hasil.length + " akun baru dibuat." };
}

// ==========================================
// SINKRON OTOMATIS DARI PRESENSI BPSTI (presensi.bpsti.net)
// Kredensial disimpan di Script Properties (BPSTI_USER / BPSTI_PASS), tidak pernah di kode.
// ==========================================

var BPSTI_BASE = "https://presensi.bpsti.net/";
var BPSTI_UA = "Mozilla/5.0 (Labsoma Apps Script Sync)";

function _propBpsti_() { return PropertiesService.getScriptProperties(); }

/** Ambil cookie (nama=nilai) dari header Set-Cookie respon UrlFetchApp */
function _cookieDari_(resp, cookieLama) {
  var peta = {};
  String(cookieLama || "").split(/;\s*/).forEach(function (c) {
    var i = c.indexOf("="); if (i > 0) peta[c.slice(0, i)] = c.slice(i + 1);
  });
  var h = resp.getAllHeaders();
  var sc = h["Set-Cookie"] || h["set-cookie"] || [];
  if (!Array.isArray(sc)) sc = [sc];
  sc.forEach(function (s) {
    var kv = String(s).split(";")[0], i = kv.indexOf("=");
    if (i > 0) peta[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
  });
  return Object.keys(peta).map(function (k) { return k + "=" + peta[k]; }).join("; ");
}

/** Login ke presensi.bpsti.net, kembalikan string Cookie sesi */
function _loginBpsti_() {
  var p = _propBpsti_();
  var user = p.getProperty("BPSTI_USER"), pass = p.getProperty("BPSTI_PASS");
  if (!user || !pass) throw new Error("Akun Presensi BPSTI belum diatur. Buka Log Rekap Absen → Sinkron BPSTI → Pengaturan Akun.");

  // 1) buka halaman login untuk mendapatkan PHPSESSID
  var r1 = UrlFetchApp.fetch(BPSTI_BASE + "page.php?masuk&log=only", {
    muteHttpExceptions: true, followRedirects: false, headers: { "User-Agent": BPSTI_UA }
  });
  var cookie = _cookieDari_(r1, "");

  // 2) kirim form login
  var r2 = UrlFetchApp.fetch(BPSTI_BASE + "page.php?process-masuk", {
    method: "post", muteHttpExceptions: true, followRedirects: false,
    payload: { user: user, pass: pass, login: "" },
    headers: { "Cookie": cookie, "User-Agent": BPSTI_UA, "Referer": BPSTI_BASE + "page.php?masuk&log=only" }
  });
  cookie = _cookieDari_(r2, cookie);
  if (!cookie) throw new Error("Server BPSTI tidak memberikan cookie sesi.");
  return cookie;
}

/** Ambil & urai tabel Laporan Rincian Absen untuk rentang tanggal Hijriah */
function _ambilLaporanBpsti_(cookie, tgl1, tgl2) {
  var url = BPSTI_BASE + "page.php?t-laporan-rincian-absen=&tanggal1=" + encodeURIComponent(tgl1) + "&tanggal2=" + encodeURIComponent(tgl2);
  var r = UrlFetchApp.fetch(url, {
    muteHttpExceptions: true, followRedirects: false,
    headers: { "Cookie": cookie, "User-Agent": BPSTI_UA }
  });
  var kode = r.getResponseCode(), html = r.getContentText();
  if (kode >= 300 && kode < 400) throw new Error("Login BPSTI gagal (dialihkan ke halaman login). Periksa username/password di Pengaturan Akun.");
  if (kode !== 200) throw new Error("Server BPSTI membalas kode " + kode + ".");
  if (html.indexOf('id="example1"') < 0) {
    if (/name=["']pass["']/.test(html)) throw new Error("Login BPSTI gagal. Periksa username/password di Pengaturan Akun.");
    throw new Error("Format halaman laporan BPSTI tidak dikenali (tabel tidak ditemukan).");
  }
  return _uraiTabelBpsti_(html);
}

function _teksSel_(s) {
  return String(s).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

function _uraiTabelBpsti_(html) {
  var i = html.indexOf('id="example1"');
  var b = html.indexOf("<tbody", i), e = html.indexOf("</tbody>", b);
  if (b < 0 || e < 0) return [];
  var body = html.slice(b, e), hasil = [];
  var reTr = /<tr[^>]*>([\s\S]*?)<\/tr>/gi, m;
  while ((m = reTr.exec(body))) {
    var sel = [], reTd = /<td[^>]*>([\s\S]*?)<\/td>/gi, t;
    while ((t = reTd.exec(m[1]))) sel.push(t[1]);
    if (sel.length < 6) continue;
    var idRec = (m[1].match(/data-id=["'](\d+)["']/) || [])[1] || "";
    hasil.push({
      idRecord: idRec,
      idPerson: _teksSel_(sel[1]),
      nama: _teksSel_(sel[2]),
      tanggal: _teksSel_(sel[3]),
      masuk: _teksSel_(sel[4]),
      keluar: _teksSel_(sel[5])
    });
  }
  return hasil;
}

/** Rentang bawaan: 7 hari terakhir (Hijriah) s/d hari ini */
function _rentangBawaanBpsti_() {
  var dn = _dayNumberHariIni_();
  return { dari: getTanggalHijriah_(dn - 6).raw, sampai: getTanggalHijriah_(dn).raw };
}

var KOLOM_ID_BPSTI = 9; // kolom I di RekapAbsen: nomor data BPSTI ("M:..." = diubah manual, tidak ditimpa sinkron)

function _hapusBarisBeruntun_(sheet, rows) {
  rows = rows.slice().sort(function (a, b) { return b - a; });
  var i = 0;
  while (i < rows.length) {
    var akhir = rows[i], awal = akhir;
    while (i + 1 < rows.length && rows[i + 1] === awal - 1) { i++; awal--; }
    sheet.deleteRows(awal, akhir - awal + 1);
    i++;
  }
}

/**
 * Sinkron CERMIN: sheet RekapAbsen mengikuti Laporan Rincian Absen BPSTI pada rentang tanggal.
 * - Data baru di BPSTI  -> ditambahkan
 * - Data diubah di BPSTI (tanggal/jam masuk/jam keluar) -> diperbarui
 * - Data dihapus di BPSTI -> dihapus dari sheet
 * Tidak disentuh: baris manual/kiosk (tanpa ID BPSTI), baris KOREKSI/BATAL, baris yang diedit manual ("M:").
 * Baris lama tanpa ID BPSTI dicocokkan otomatis (tanggal|ID|jam masuk) lalu diberi ID BPSTI.
 * opsi.bersih = true: baris tanpa ID BPSTI di rentang yang tidak cocok dengan BPSTI ikut dihapus (kecuali KOREKSI/BATAL).
 */
function sinkronBpsti_(tgl1, tgl2, opsi) {
  opsi = opsi || {};
  var bawaan = _rentangBawaanBpsti_();
  tgl1 = normalisasiTanggalHijriah_(tgl1) || bawaan.dari;
  tgl2 = normalisasiTanggalHijriah_(tgl2) || bawaan.sampai;
  if (parseTanggalToNumber_(tgl1) > parseTanggalToNumber_(tgl2)) { var x = tgl1; tgl1 = tgl2; tgl2 = x; }
  var n1 = parseTanggalToNumber_(tgl1), n2 = parseTanggalToNumber_(tgl2);
  var dalamRentang = function (t) { var n = parseTanggalToNumber_(t); return n >= n1 && n <= n2; };

  var cookie = _loginBpsti_();
  var data = _ambilLaporanBpsti_(cookie, tgl1, tgl2);
  try { UrlFetchApp.fetch(BPSTI_BASE + "page.php?keluar", { muteHttpExceptions: true, followRedirects: false, headers: { "Cookie": cookie } }); } catch (e) {}

  var sheet = getSS_().getSheetByName("RekapAbsen");
  if (!sheet) throw new Error("Sheet RekapAbsen tidak ditemukan");
  var peserta = getDataPeserta_();
  var pengenal = buatPengenalPeserta_(peserta);
  var petaPeserta = {};
  peserta.forEach(function (p) { petaPeserta[p.idPerson] = p; });

  var st = { ditambah: 0, diperbarui: 0, dihapus: 0, ditautkan: 0, sama: 0, dikunci: 0 };
  var takDikenal = {}, peringatan = "";
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (!String(sheet.getRange(4, KOLOM_ID_BPSTI).getDisplayValue()).trim()) sheet.getRange(4, KOLOM_ID_BPSTI).setValue("ID BPSTI");

    var lastRow = Math.max(sheet.getLastRow(), 4);
    var n = lastRow - 4;
    var log = n > 0 ? bacaLogRekap_(sheet, 5, n, pengenal) : [];
    var kolI = n > 0 ? sheet.getRange(5, KOLOM_ID_BPSTI, n, 1).getDisplayValues() : [];
    var kolIBerubah = false;

    // Indeks baris sheet
    var perIdBpsti = {}, kunciLama = {}, kunciDekat = {}, dikunciId = {}, sudahDiklaim = {};
    for (var k = 0; k < n; k++) {
      var idb = String(kolI[k][0] || "").trim();
      var status = String(log[k][7] || "").toUpperCase();
      var terkunci = status === "KOREKSI" || status === "BATAL";
      if (idb) {
        if (/^M:/.test(idb)) { dikunciId[idb.slice(2)] = true; continue; }
        if (terkunci) { dikunciId[idb] = true; continue; }
        perIdBpsti[idb] = k;
      } else if (!terkunci) {
        var kl = normalisasiTanggalHijriah_(log[k][0]) + "|" + String(log[k][1]).trim() + "|" + normalisasiJam_(log[k][4]);
        (kunciLama[kl] = kunciLama[kl] || []).push(k);
        var kd = normalisasiTanggalHijriah_(log[k][0]) + "|" + String(log[k][1]).trim();
        (kunciDekat[kd] = kunciDekat[kd] || []).push(k);
      }
    }

    var dilihat = {}, baru = [], updates = [];
    for (var i = 0; i < data.length; i++) {
      var d = data[i];
      var tgl = normalisasiTanggalHijriah_(d.tanggal);
      var id = idTerselesaikan_(d.idPerson, d.nama, pengenal);
      var rid = String(d.idRecord || "").trim();
      if (!tgl || !rid) continue;
      if (!petaPeserta[id]) { takDikenal[d.nama + " (" + d.idPerson + ")"] = true; continue; }
      dilihat[rid] = true;
      if (dikunciId[rid]) { st.dikunci++; continue; }
      var masuk = normalisasiJam_(d.masuk), keluar = normalisasiJam_(d.keluar);
      if (masuk === "-") continue;
      var durasi = keluar !== "-" ? hitungDurasi_(masuk, keluar) : "-";
      var p = petaPeserta[id];
      var barisBaru = [tgl, "'" + id, p.nama || d.nama, p.jabatan || "", masuk, keluar === "-" ? "" : keluar, durasi === "-" ? "" : durasi, keluar !== "-" ? "KELUAR" : "MASUK"];

      var idx = perIdBpsti.hasOwnProperty(rid) ? perIdBpsti[rid] : -1;
      if (idx < 0) {
        var kandidat = (kunciLama[tgl + "|" + id + "|" + masuk] || []).filter(function (x) { return !sudahDiklaim[x]; });
        if (kandidat.length) idx = kandidat[0];
        else {
          // Toleransi +-3 menit (mis. tap dari kiosk aplikasi yang dikirim ke BPSTI)
          var dtk = konversiWaktuKeDetik_(masuk), terbaik = -1, beda = 181;
          (kunciDekat[tgl + "|" + id] || []).forEach(function (x) {
            if (sudahDiklaim[x]) return;
            var b = Math.abs(konversiWaktuKeDetik_(normalisasiJam_(log[x][4])) - dtk);
            if (b < beda) { beda = b; terbaik = x; }
          });
          idx = terbaik;
        }
        if (idx >= 0) {
          sudahDiklaim[idx] = true;
          kolI[idx][0] = rid; kolIBerubah = true; st.ditautkan++;
          perIdBpsti[rid] = idx;
        }
      }
      if (idx < 0) { baru.push(barisBaru.concat([rid])); continue; }

      var lama = log[idx];
      var berubah = normalisasiTanggalHijriah_(lama[0]) !== tgl || String(lama[1]).trim() !== id ||
        normalisasiJam_(lama[4]) !== masuk || normalisasiJam_(lama[5]) !== keluar;
      if (berubah) { updates.push({ row: idx + 5, v: barisBaru }); st.diperbarui++; }
      else st.sama++;
    }

    // Baris yang harus dihapus (hanya di rentang tanggal)
    var hapus = [];
    for (var idb2 in perIdBpsti) {
      var ix = perIdBpsti[idb2];
      if (!dilihat[idb2] && dalamRentang(normalisasiTanggalHijriah_(log[ix][0]))) hapus.push(ix + 5);
    }
    if (opsi.bersih) {
      for (var kl2 in kunciLama) kunciLama[kl2].forEach(function (ix2) {
        if (!sudahDiklaim[ix2] && dalamRentang(normalisasiTanggalHijriah_(log[ix2][0]))) hapus.push(ix2 + 5);
      });
    }
    // Pengaman: bila BPSTI tidak mengembalikan data sama sekali, jangan menghapus apa pun
    if (data.length === 0 && hapus.length) {
      peringatan = " BPSTI tidak mengembalikan data untuk rentang ini, penghapusan " + hapus.length + " baris DIBATALKAN demi keamanan.";
      hapus = [];
    }

    // Tulis: kolom I, pembaruan, baris baru, lalu hapus (dari bawah)
    if (kolIBerubah) {
      var rI = sheet.getRange(5, KOLOM_ID_BPSTI, n, 1);
      rI.setNumberFormat("@");
      rI.setValues(kolI);
    }
    updates.forEach(function (u) {
      sheet.getRange(u.row, 1).setNumberFormat("@");
      sheet.getRange(u.row, 2).setNumberFormat("@");
      sheet.getRange(u.row, 5, 1, 3).setNumberFormat("@");
      sheet.getRange(u.row, 1, 1, 8).setValues([u.v]);
    });
    if (baru.length) {
      baru.sort(function (a, b) {
        return (parseTanggalToNumber_(a[0]) - parseTanggalToNumber_(b[0])) || (a[4] < b[4] ? -1 : a[4] > b[4] ? 1 : 0);
      });
      var r0 = lastRow + 1;
      sheet.getRange(r0, 1, baru.length, 2).setNumberFormat("@");
      sheet.getRange(r0, 5, baru.length, 3).setNumberFormat("@");
      sheet.getRange(r0, KOLOM_ID_BPSTI, baru.length, 1).setNumberFormat("@");
      sheet.getRange(r0, 1, baru.length, 9).setValues(baru);
      st.ditambah = baru.length;
    }
    if (hapus.length) { _hapusBarisBeruntun_(sheet, hapus); st.dihapus = hapus.length; }
  } finally {
    lock.releaseLock();
  }

  var tak = Object.keys(takDikenal);
  var msg = "Sinkron BPSTI " + tgl1 + " s/d " + tgl2 + ": " + st.ditambah + " ditambah, " + st.diperbarui + " diperbarui, " +
    st.dihapus + " dihapus, " + st.sama + " sudah sama" + (st.ditautkan ? ", " + st.ditautkan + " baris lama ditautkan" : "") +
    (st.dikunci ? ", " + st.dikunci + " dilewati (koreksi/edit manual)" : "") + " — dari " + data.length + " baris BPSTI.";
  if (tak.length) msg += " " + tak.length + " orang tidak ada di Data Peserta (dilewati).";
  msg += peringatan;
  var hasil = {
    success: true, dari: tgl1, sampai: tgl2, dibaca: data.length,
    ditambah: st.ditambah, diperbarui: st.diperbarui, dihapus: st.dihapus, ditautkan: st.ditautkan,
    sudahAda: st.sama, dikunci: st.dikunci, tidakDikenal: tak, peringatan: peringatan, message: msg
  };
  _propBpsti_().setProperty("BPSTI_TERAKHIR", JSON.stringify({ waktu: sekarangStr_(), message: msg, ok: true }));
  return hasil;
}

/** Handler pemicu terjadwal (nama tanpa "_" agar bisa dipakai trigger) */
function sinkronBpstiTerjadwal() {
  try { sinkronBpsti_(); }
  catch (err) {
    _propBpsti_().setProperty("BPSTI_TERAKHIR", JSON.stringify({ waktu: sekarangStr_(), message: "GAGAL: " + (err.message || err), ok: false }));
  }
}

function _triggerBpsti_() {
  return ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === "sinkronBpstiTerjadwal"; });
}

/** Status untuk UI admin (password tidak pernah dikirim) */
function getStatusBpsti_() {
  var p = _propBpsti_();
  var user = p.getProperty("BPSTI_USER") || "";
  var terakhir = null;
  try { terakhir = JSON.parse(p.getProperty("BPSTI_TERAKHIR") || "null"); } catch (e) {}
  return {
    terpasang: !!(user && p.getProperty("BPSTI_PASS")),
    username: user,
    jadwalJam: Number(p.getProperty("BPSTI_JADWAL_JAM") || 0) * (_triggerBpsti_().length ? 1 : 0),
    terakhir: terakhir,
    kirimTap: p.getProperty("BPSTI_KIRIM") === "1",
    kirimKoreksi: p.getProperty("BPSTI_KOREKSI") === "1",
    kirimTerakhir: (function () { try { return JSON.parse(p.getProperty("BPSTI_KIRIM_TERAKHIR") || "null"); } catch (e) { return null; } })(),
    jamWis: jamIstiwa_(new Date()),
    rentangBawaan: _rentangBawaanBpsti_()
  };
}

/** Simpan akun BPSTI. Password kosong = pertahankan password lama. */
function simpanAkunBpsti_(data) {
  data = data || {};
  var user = String(data.username || "").trim();
  if (!user) throw new Error("Username BPSTI wajib diisi.");
  var p = _propBpsti_();
  p.setProperty("BPSTI_USER", user);
  if (data.password) p.setProperty("BPSTI_PASS", String(data.password));
  if (!p.getProperty("BPSTI_PASS")) throw new Error("Password BPSTI wajib diisi.");
  if (data.uji) {
    _ambilLaporanBpsti_(_loginBpsti_(), getTanggalHijriah_().raw, getTanggalHijriah_().raw);
    return { success: true, message: "Akun tersimpan & login ke Presensi BPSTI berhasil." };
  }
  return { success: true, message: "Akun Presensi BPSTI tersimpan." };
}

/** Atur sinkron otomatis: jam = 0 (mati), 1, 2, 4, 6, 8, 12 */
function aturJadwalBpsti_(jam) {
  jam = parseInt(jam, 10) || 0;
  _triggerBpsti_().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  var p = _propBpsti_();
  if (jam > 0) {
    if ([1, 2, 4, 6, 8, 12].indexOf(jam) < 0) throw new Error("Interval tidak valid.");
    if (!p.getProperty("BPSTI_USER")) throw new Error("Atur akun BPSTI terlebih dahulu.");
    ScriptApp.newTrigger("sinkronBpstiTerjadwal").timeBased().everyHours(jam).create();
    p.setProperty("BPSTI_JADWAL_JAM", String(jam));
    return { success: true, message: "Sinkron otomatis aktif setiap " + jam + " jam (mengambil 7 hari terakhir)." };
  }
  p.deleteProperty("BPSTI_JADWAL_JAM");
  return { success: true, message: "Sinkron otomatis dimatikan." };
}


// ==========================================
// KIRIM TAP KIOSK -> PRESENSI BPSTI (Presensi > Absen Digital)
// ==========================================

/** Jam Istiwa (WIS) persis seperti rumus kiosk BPSTI (bujur Sidogiri 112.832895) */
function jamIstiwa_(tgl) {
  var BUJUR = 112.832895;
  var M = [
    [0,-3,-3,-4,-4,-5,-5,-6,-6,-6,-7,-7,-8,-8,-8,-9,-9,-9,-10,-10,-10,-11,-11,-11,-12,-12,-12,-12,-12,-13,-13,-13],
    [0,-13,-13,-13,-14,-14,-14,-14,-14,-14,-14,-14,-14,-14,-14,-14,-14,-14,-14,-14,-14,-13,-13,-13,-13,-13,-13,-13,-12,-12],
    [0,-12,-12,-12,-12,-11,-11,-11,-11,-10,-10,-10,-10,-9,-9,-9,-9,-8,-8,-8,-7,-7,-7,-6,-6,-6,-6,-5,-5,-5,-5,-4],
    [0,-4,-3,-3,-3,-2,-2,-2,-2,-1,-1,-1,-1,0,0,0,0,0,0,0,0,1,1,1,1,1,2,2,2,2,2],
    [0,2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,2,2,2],
    [0,2,2,2,2,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,-1,-1,-1,-1,-1,-2,-2,-2,-2,-3,-3],
    [0,-3,-3,-3,-3,-4,-4,-4,-4,-4,-4,-5,-5,-5,-5,-5,-5,-5,-5,-5,-6,-6,-6,-6,-6,-6,-6,-6,-6,-6,-6,-6],
    [0,-6,-6,-6,-5,-5,-5,-5,-5,-5,-5,-5,-5,-4,-4,-4,-4,-4,-3,-3,-3,-3,-2,-2,-2,-2,-1,-1,-1,-1,0,0],
    [0,0,0,0,0,1,1,1,2,2,2,3,3,3,4,4,4,5,5,5,6,6,7,7,7,8,8,8,9,9,9],
    [0,10,10,10,11,11,11,11,12,12,12,13,13,13,13,13,14,14,14,14,15,15,15,15,15,15,15,15,16,16,16,16],
    [0,16,16,16,16,16,16,16,16,16,16,15,15,15,15,15,15,15,14,14,14,14,13,13,13,13,12,12,12,11,11],
    [0,11,10,10,10,9,9,8,8,7,7,6,6,6,5,5,4,4,3,3,2,2,1,1,0,0,0,0,-1,-1,-2,-2]
  ];
  var D = [
    [0,-16,-44,-12,-40,-8,-35,-1,-27,-53,-18,-43,-7,-30,-53,-15,-37,-58,-18,-37,-56,-14,-31,-41,-3,-18,-32,-45,-57,-9,-19,-29],
    [0,-38,-46,-54,-1,-6,-11,-16,-19,-22,-24,-25,-25,-25,-24,-24,-19,-16,-12,-7,-1,-55,-48,-40,-32,-24,-14,-4,-53,-53],
    [0,-42,-31,-18,-6,-53,-39,-25,-11,-56,-41,-26,-10,-54,-38,-21,-4,-48,-30,-12,-55,-37,-15,-57,-39,-19,-1,-43,-24,-6,-4,-29],
    [0,-10,-52,-34,-16,-59,-41,-23,-6,-49,-22,-16,0,-44,-28,13,2,17,31,44,58,11,23,36,47,58,8,18,28,37,46],
    [0,54,2,9,15,22,28,32,36,40,44,46,48,50,51,51,51,50,48,46,44,41,37,33,28,23,17,11,4,57,49,41],
    [0,33,24,15,5,55,45,34,23,12,1,49,37,24,12,0,-13,-26,-39,-52,-5,-18,-31,-44,-57,-10,-23,-36,-48,-1,-13],
    [0,-25,-36,-48,-59,-10,-21,-30,-40,-49,-58,-7,-15,-23,-30,-37,-43,-49,-55,-59,-4,-7,-11,-13,-16,-17,-18,-18,-18,-17,-15,-13],
    [0,-10,-7,-3,-58,-53,-47,-41,-34,-26,-18,-10,0,-50,-40,-29,-17,-6,-53,-40,-27,-13,-58,-44,-28,-12,-56,-40,-23,-5,-47,-29],
    [0,-11,-8,27,47,6,26,46,7,27,48,8,29,50,11,32,53,15,36,57,18,29,1,21,42,3,23,44,4,24,44],
    [0,3,23,42,1,19,37,55,12,29,45,1,15,31,45,59,13,25,37,49,0,10,20,29,37,45,52,58,2,8,12,16],
    [0,18,20,21,21,20,19,16,13,8,4,58,51,44,35,26,16,5,53,40,27,13,58,42,25,8,50,31,11,51,30],
    [0,9,46,12,1,34,11,46,21,53,27,59,32,4,25,6,37,8,39,9,39,9,39,9,39,9,-20,-50,-20,-49,-19,-47]
  ];
  var bln = parseInt(Utilities.formatDate(tgl, ZONA_WAKTU, "M"), 10) - 1;
  var hr = parseInt(Utilities.formatDate(tgl, ZONA_WAKTU, "d"), 10);
  var taf = (M[bln][hr] || 0) + (D[bln][hr] || 0) / 60;
  var sel = (105 - BUJUR) / 15;
  var t = sel - taf / 60 - Math.trunc((105 - BUJUR) / 15);
  var t1 = Math.trunc(t), t2 = t * 60, t3 = Math.trunc(t2), t5 = Math.trunc((t2 - t3) * 60);
  var wib = Utilities.formatDate(tgl, ZONA_WAKTU, "HH:mm:ss").split(":").map(Number);
  var dtk = (wib[0] - t1) * 3600 + (wib[1] - t3) * 60 + (wib[2] - t5);
  dtk = ((dtk % 86400) + 86400) % 86400;
  var pad = function (n) { return (n < 10 ? "0" : "") + n; };
  return pad(Math.floor(dtk / 3600)) + ":" + pad(Math.floor(dtk % 3600 / 60)) + ":" + pad(dtk % 60);
}

function _catatKirimBpsti_(o) {
  o.waktu = sekarangStr_();
  _propBpsti_().setProperty("BPSTI_KIRIM_TERAKHIR", JSON.stringify(o));
}

function _halamanLoginBpsti_(resp) {
  var loc = String((resp.getAllHeaders()["Location"] || resp.getAllHeaders()["location"] || ""));
  if (/masuk/i.test(loc) && !/sukses|succes|success/i.test(loc)) return true;
  return /name=["']pass["']/.test(resp.getContentText() || "");
}

/** Kirim satu tap ke form Absen Digital BPSTI (page.php?proses-absensi) */
function _kirimTapBpsti_(idPerson, jamWis, tglRaw) {
  var cache = CacheService.getScriptCache();
  var p = _propBpsti_();
  var bagian = String(tglRaw || getTanggalHijriah_().raw).split("/");
  var hijriDate = bagian[2] + "-" + ("0" + bagian[1]).slice(-2) + "-" + ("0" + bagian[0]).slice(-2);

  var cookie = cache.get("BPSTI_COOKIE");
  for (var coba = 0; coba < 2; coba++) {
    if (!cookie) { cookie = _loginBpsti_(); cache.put("BPSTI_COOKIE", cookie, 1200); }
    var instansi = p.getProperty("BPSTI_INSTANSI");
    if (!instansi) {
      var hal = UrlFetchApp.fetch(BPSTI_BASE + "page.php?absensi", { muteHttpExceptions: true, followRedirects: false, headers: { "Cookie": cookie, "User-Agent": BPSTI_UA } });
      if (_halamanLoginBpsti_(hal)) { cookie = null; cache.remove("BPSTI_COOKIE"); continue; }
      var m = (hal.getContentText() || "").match(/name=["']idinstansi["'][^>]*value=["'](\d+)["']/) || (hal.getContentText() || "").match(/value=["'](\d+)["'][^>]*name=["']idinstansi["']/);
      instansi = m ? m[1] : "120";
      p.setProperty("BPSTI_INSTANSI", instansi);
    }
    var r = UrlFetchApp.fetch(BPSTI_BASE + "page.php?proses-absensi", {
      method: "post", muteHttpExceptions: true, followRedirects: false,
      payload: { idpengurus: String(idPerson), jammasuk: jamWis, idinstansi: instansi, HijriDate: hijriDate },
      headers: { "Cookie": cookie, "User-Agent": BPSTI_UA, "Referer": BPSTI_BASE + "page.php?absensi" }
    });
    if (_halamanLoginBpsti_(r)) { cookie = null; cache.remove("BPSTI_COOKIE"); continue; }
    var kode = r.getResponseCode();
    var h = r.getAllHeaders();
    var loc = String(h["Location"] || h["location"] || "");
    var teks = _teksSel_(String(r.getContentText() || "").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")).slice(0, 300);
    var ok = kode >= 200 && kode < 400 && !/gagal|error|tidak terdaftar|salah/i.test(loc + " " + teks);
    var hasil = { ok: ok, kode: kode, pesan: ok ? "Terkirim ke Presensi BPSTI (" + jamWis + " WIS)" : "BPSTI menolak: " + (teks || loc || ("kode " + kode)) };
    _catatKirimBpsti_({ ok: ok, id: idPerson, jam: jamWis, tanggal: hijriDate, kode: kode, lokasi: loc, cuplikan: teks });
    return hasil;
  }
  throw new Error("Login BPSTI gagal saat mengirim tap.");
}

function aturKirimTapBpsti_(aktif) {
  var p = _propBpsti_();
  if (aktif) {
    if (!p.getProperty("BPSTI_USER") || !p.getProperty("BPSTI_PASS")) throw new Error("Atur akun BPSTI terlebih dahulu.");
    p.setProperty("BPSTI_KIRIM", "1");
    return { success: true, message: "Tap kiosk kini juga dikirim ke Absen Digital BPSTI." };
  }
  p.deleteProperty("BPSTI_KIRIM");
  return { success: true, message: "Pengiriman tap ke BPSTI dimatikan." };
}


// ==========================================
// FOTO PESERTA (disimpan di Google Drive, link di kolom F DataPeserta)
// ==========================================
function _folderFoto_() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty("FOTO_FOLDER_ID");
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var folder = DriveApp.createFolder("Foto Peserta Labsoma");
  try { folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  p.setProperty("FOTO_FOLDER_ID", folder.getId());
  return folder;
}

/** data: {idPerson, dataUrl: "data:image/jpeg;base64,..."} -> {url} */
function unggahFotoPeserta_(data) {
  data = data || {};
  var id = String(data.idPerson || "").trim().replace(/[^\w-]/g, "");
  if (!id) throw new Error("ID Person wajib diisi sebelum mengunggah foto.");
  var m = String(data.dataUrl || "").match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!m) throw new Error("Format foto tidak valid.");
  var bytes = Utilities.base64Decode(m[2]);
  if (bytes.length > 3 * 1024 * 1024) throw new Error("Ukuran foto terlalu besar (maks 3 MB).");
  var folder = _folderFoto_();
  // buang foto lama milik ID ini
  var lama = folder.searchFiles("title contains '" + id + "_'");
  while (lama.hasNext()) { try { lama.next().setTrashed(true); } catch (e) {} }
  var ext = m[1] === "image/png" ? "png" : (m[1] === "image/webp" ? "webp" : "jpg");
  var file = folder.createFile(Utilities.newBlob(bytes, m[1], id + "_" + Date.now() + "." + ext));
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
  catch (e) { throw new Error("Foto tersimpan, tetapi tidak bisa dibagikan publik (kebijakan akun Google). " + e.message); }
  return { success: true, url: "https://drive.google.com/thumbnail?id=" + file.getId() + "&sz=w1000", fileId: file.getId() };
}

// ==========================================
// CEK KIRIMAN KE BPSTI: bandingkan tap kiosk hari ini dengan Laporan Rincian Absen BPSTI (hanya membaca)
// ==========================================
function cekKirimanBpsti_() {
  var tgl = getTanggalHijriah_().raw;
  var cookie = _loginBpsti_();
  var data = _ambilLaporanBpsti_(cookie, tgl, tgl);
  try { UrlFetchApp.fetch(BPSTI_BASE + "page.php?keluar", { muteHttpExceptions: true, followRedirects: false, headers: { "Cookie": cookie } }); } catch (e) {}

  var sheet = getSS_().getSheetByName("RekapAbsen");
  var pengenal = buatPengenalPeserta_(getDataPeserta_());
  var last = sheet.getLastRow(), baris = [];
  if (last >= 5) {
    var n = Math.min(last - 4, 600), mulai = last - n + 1;
    var log = bacaLogRekap_(sheet, mulai, n, pengenal);
    var kolI = sheet.getRange(mulai, KOLOM_ID_BPSTI, n, 1).getDisplayValues();
    for (var i = 0; i < log.length; i++) {
      if (normalisasiTanggalHijriah_(log[i][0]) !== tgl) continue;
      if (String(log[i][7]).toUpperCase() === "BATAL") continue;
      baris.push({ id: String(log[i][1]).trim(), nama: log[i][2], masuk: normalisasiJam_(log[i][4]), keluar: normalisasiJam_(log[i][5]), idBpsti: String(kolI[i][0] || "") });
    }
  }
  var bp = data.map(function (d) { return { id: idTerselesaikan_(d.idPerson, d.nama, pengenal), masuk: normalisasiJam_(d.masuk), keluar: normalisasiJam_(d.keluar), dipakai: false }; });
  var hasil = baris.map(function (b) {
    var terbaik = null, beda = 181;
    bp.forEach(function (x) {
      if (x.dipakai || x.id !== b.id) return;
      var df = Math.abs(konversiWaktuKeDetik_(x.masuk) - konversiWaktuKeDetik_(b.masuk));
      if (df < beda) { beda = df; terbaik = x; }
    });
    if (terbaik) terbaik.dipakai = true;
    return { id: b.id, nama: b.nama, masuk: b.masuk, keluar: b.keluar === "-" ? "" : b.keluar,
      adaDiBpsti: !!terbaik, masukBpsti: terbaik ? terbaik.masuk : "", keluarBpsti: terbaik && terbaik.keluar !== "-" ? terbaik.keluar : "" };
  });
  var cocok = hasil.filter(function (h) { return h.adaDiBpsti; }).length;
  return { success: true, tanggal: tgl, jumlahAplikasi: hasil.length, jumlahBpsti: data.length, cocok: cocok, baris: hasil,
    message: "Hari ini " + tgl + ": " + cocok + " dari " + hasil.length + " tap aplikasi sudah ada di BPSTI (BPSTI mencatat " + data.length + " baris)." };
}


// ==========================================
// KOREKSI KE BPSTI: edit & hapus di aplikasi ikut dikirim ke Laporan > Koreksi Absen BPSTI
// ==========================================
function aturKoreksiBpsti_(aktif) {
  var p = _propBpsti_();
  if (aktif) {
    if (!p.getProperty("BPSTI_USER") || !p.getProperty("BPSTI_PASS")) throw new Error("Atur akun BPSTI terlebih dahulu.");
    p.setProperty("BPSTI_KOREKSI", "1");
    return { success: true, message: "Edit & hapus sesi kini ikut dikirim ke Koreksi Absen BPSTI." };
  }
  p.deleteProperty("BPSTI_KOREKSI");
  return { success: true, message: "Pengiriman edit & hapus ke BPSTI dimatikan." };
}

function _barisLama_(sheet, r) {
  var pengenal = buatPengenalPeserta_(getDataPeserta_());
  var v = bacaLogRekap_(sheet, r, 1, pengenal)[0];
  var idb = String(sheet.getRange(r, KOLOM_ID_BPSTI).getDisplayValue() || "").trim().replace(/^M:/, "");
  return { tanggal: normalisasiTanggalHijriah_(v[0]), idPerson: String(v[1]).trim(), nama: v[2], masuk: normalisasiJam_(v[4]), keluar: normalisasiJam_(v[5]), idBpsti: idb, pengenal: pengenal };
}

/** GET/POST ke BPSTI dengan sesi tersimpan; login ulang sekali bila sesi habis (permintaan belum diproses) */
function _bpstiMinta_(path, opsi) {
  var cache = CacheService.getScriptCache();
  var cookie = cache.get("BPSTI_COOKIE");
  for (var coba = 0; coba < 2; coba++) {
    if (!cookie) { cookie = _loginBpsti_(); cache.put("BPSTI_COOKIE", cookie, 1200); }
    var o = { muteHttpExceptions: true, followRedirects: false, headers: { "Cookie": cookie, "User-Agent": BPSTI_UA, "Referer": BPSTI_BASE + "page.php?t-laporan-rincian-absen" } };
    if (opsi && opsi.payload) { o.method = "post"; o.payload = opsi.payload; }
    var r = UrlFetchApp.fetch(BPSTI_BASE + path, o);
    if (_halamanLoginBpsti_(r)) { cookie = null; cache.remove("BPSTI_COOKIE"); continue; }
    return r;
  }
  throw new Error("Login BPSTI gagal.");
}

function _laporanBpstiHari_(tgl) {
  var r = _bpstiMinta_("page.php?t-laporan-rincian-absen=&tanggal1=" + encodeURIComponent(tgl) + "&tanggal2=" + encodeURIComponent(tgl));
  var html = r.getContentText();
  if (html.indexOf('id="example1"') < 0) throw new Error("Laporan BPSTI tidak bisa dibaca.");
  return _uraiTabelBpsti_(html);
}

/** Cari nomor data BPSTI untuk satu sesi: pakai ID BPSTI bila ada, jika tidak cocokkan ID orang + jam masuk (±3 menit) */
function _temukanDiBpsti_(lama, daftar) {
  if (lama.idBpsti) {
    for (var i = 0; i < daftar.length; i++) if (daftar[i].idRecord === lama.idBpsti) return daftar[i];
  }
  var dtk = konversiWaktuKeDetik_(lama.masuk), terbaik = null, beda = 181;
  daftar.forEach(function (d) {
    if (idTerselesaikan_(d.idPerson, d.nama, lama.pengenal) !== lama.idPerson) return;
    var b = Math.abs(konversiWaktuKeDetik_(normalisasiJam_(d.masuk)) - dtk);
    if (b < beda) { beda = b; terbaik = d; }
  });
  return terbaik;
}

function _ubahDiBpsti_(lama, idbSekarang, baru) {
  if (!lama || !lama.tanggal) throw new Error("Data lama tidak terbaca.");
  if (idbSekarang && !lama.idBpsti) lama.idBpsti = idbSekarang;
  var daftar = _laporanBpstiHari_(lama.tanggal);
  var rec = _temukanDiBpsti_(lama, daftar);
  if (!rec) return { ok: false, pesan: "sesi ini tidak ditemukan di BPSTI (tidak dikirim)." };
  if (baru.tanggal !== lama.tanggal) return { ok: false, idRecord: "", pesan: "tanggal berubah — BPSTI tidak mendukung pindah tanggal (tidak dikirim)." };
  var t = lama.tanggal.split("/");
  var keluar = baru.keluar === "-" ? "" : baru.keluar;
  var r = _bpstiMinta_("system/operator/process-update-absen.php?type=update", { payload: {
    idperson: rec.idPerson, id: rec.idRecord, tanggalawal: lama.tanggal, tanggalakhir: lama.tanggal,
    nama: rec.nama, tanggal: t[0] + "-" + t[1] + "-" + t[2], masuk: baru.masuk, keluar: keluar
  } });
  // Verifikasi: baca ulang laporan dan pastikan jam sudah berubah
  var cek = _laporanBpstiHari_(lama.tanggal).filter(function (d) { return d.idRecord === rec.idRecord; })[0];
  var ok = cek && normalisasiJam_(cek.masuk) === baru.masuk && (normalisasiJam_(cek.keluar) === baru.keluar || (!keluar && normalisasiJam_(cek.keluar) === "-"));
  _catatKirimBpsti_({ ok: !!ok, jenis: "UBAH", id: lama.idPerson, jam: baru.masuk + "-" + keluar, kode: r.getResponseCode(), idRecord: rec.idRecord });
  return ok ? { ok: true, idRecord: rec.idRecord, pesan: "koreksi terkirim & terverifikasi." }
            : { ok: false, pesan: "BPSTI tidak menyimpan perubahan (kode " + r.getResponseCode() + ")." };
}

function _hapusDiBpsti_(lama) {
  if (!lama.tanggal) throw new Error("Data lama tidak terbaca.");
  var daftar = _laporanBpstiHari_(lama.tanggal);
  var rec = _temukanDiBpsti_(lama, daftar);
  if (!rec) return { ok: true, pesan: "tidak ada di BPSTI (tidak perlu dihapus)." };
  var r = _bpstiMinta_("page.php?d-hapus-absen&id=" + encodeURIComponent(rec.idRecord) + "&ref=t-laporan-rincian-absen&tanggal1=" +
    encodeURIComponent(lama.tanggal) + "&tanggal2=" + encodeURIComponent(lama.tanggal));
  var masihAda = _laporanBpstiHari_(lama.tanggal).some(function (d) { return d.idRecord === rec.idRecord; });
  _catatKirimBpsti_({ ok: !masihAda, jenis: "HAPUS", id: lama.idPerson, jam: lama.masuk, kode: r.getResponseCode(), idRecord: rec.idRecord });
  return masihAda ? { ok: false, pesan: "BPSTI tidak menghapus data (kode " + r.getResponseCode() + ")." }
                  : { ok: true, pesan: "ikut terhapus di BPSTI." };
}
