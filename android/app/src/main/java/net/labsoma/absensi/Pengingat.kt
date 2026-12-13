package net.labsoma.absensi

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.util.Calendar

/** Pengingat absen harian (dilewati hari Jum'at = libur) */
object Pengingat {
    private const val PREF = "pengingat"

    fun atur(ctx: Context, jam: Int, menit: Int) {
        ctx.getSharedPreferences(PREF, Context.MODE_PRIVATE).edit()
            .putInt("jam", jam).putInt("menit", menit).putBoolean("aktif", true).apply()
        jadwalkan(ctx)
    }

    fun batal(ctx: Context) {
        ctx.getSharedPreferences(PREF, Context.MODE_PRIVATE).edit().putBoolean("aktif", false).apply()
        (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(pi(ctx))
    }

    fun teks(ctx: Context): String {
        val p = ctx.getSharedPreferences(PREF, Context.MODE_PRIVATE)
        if (!p.getBoolean("aktif", false)) return ""
        return String.format("%02d:%02d", p.getInt("jam", 7), p.getInt("menit", 0))
    }

    /** Pasang alarm berikutnya (hari ini bila belum lewat, selain itu besok; lompati Jum'at) */
    fun jadwalkan(ctx: Context) {
        val p = ctx.getSharedPreferences(PREF, Context.MODE_PRIVATE)
        if (!p.getBoolean("aktif", false)) return
        val c = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, p.getInt("jam", 7))
            set(Calendar.MINUTE, p.getInt("menit", 0))
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        if (c.timeInMillis <= System.currentTimeMillis()) c.add(Calendar.DAY_OF_MONTH, 1)
        if (c.get(Calendar.DAY_OF_WEEK) == Calendar.FRIDAY) c.add(Calendar.DAY_OF_MONTH, 1)
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, c.timeInMillis, pi(ctx))
    }

    private fun pi(ctx: Context): PendingIntent = PendingIntent.getBroadcast(
        ctx, 7001, Intent(ctx, PengingatReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
}

class PengingatReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        Notif.tampil(
            ctx, "Waktunya absen ⏰",
            "Jangan lupa presensi hari ini di Absen Digital Labsoma.",
            saluran = Notif.SALURAN_PENGINGAT
        )
        Pengingat.jadwalkan(ctx) // jadwalkan untuk hari berikutnya
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        Pengingat.jadwalkan(ctx)
    }
}
