package com.aditv.ui.settings

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.aditv.core.CrashReporter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** Rapport de plantage lisible sur la TV (à photographier) quand le téléphone n'atteint pas la TV. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [25])
class CrashPagesTest {
    private val ctx: Context = ApplicationProvider.getApplicationContext()

    private fun failDeep(): Nothing = throw IllegalStateException("liste vide", IllegalArgumentException("index -1"))

    @Test fun javaCrashSummaryComesFirst() {
        CrashReporter.install(ctx); CrashReporter.clear()
        CrashReporter.event("Écran : foot")
        CrashReporter.event("Lecture direct · Media3")
        runCatching { failDeep() }.exceptionOrNull()!!.let { CrashReporter.record(Thread.currentThread(), it) }
        val text = CrashReporter.reports().single().text
        CrashReporter.clear()

        val sum = CrashPages.summary(text)
        assertTrue(sum.first().contains("IllegalStateException"))
        assertTrue("erreur et cause : $sum", sum.any { it.contains("java.lang.IllegalStateException: liste vide") })
        assertTrue(sum.any { it.contains("Caused by: java.lang.IllegalArgumentException: index -1") })
        assertTrue("lignes d'ADI TV en cause : $sum", sum.any { it.trim().startsWith("at com.aditv.ui.settings.CrashPagesTest.failDeep") })
        assertTrue("derniers événements : $sum", sum.any { it.contains("Lecture direct · Media3") })
        assertTrue(sum.any { it.startsWith("ADI TV ") })

        val width = 90; val per = 20
        val pages = CrashPages.pages(text, width, per)
        assertEquals("Résumé", pages.first().first)
        assertEquals("Rapport complet", pages.last().first)
        assertTrue(pages.all { (_, lines) -> lines.size <= per && lines.all { it.length <= width } })
        // Rien n'est perdu dans le rapport complet (lignes recollées).
        val full = pages.filter { it.first == "Rapport complet" }.flatMap { it.second }.joinToString("")
        assertTrue(full.replace(" ", "").contains(text.lines().first().replace(" ", "")))
        assertTrue(full.contains("index -1"))
    }

    @Test fun nativeCloseSummaryShowsSystemSignals() {
        val text = """06/12 21:40:02 — Fermeture inattendue sans erreur Java

ADI TV était à l'écran et s'est fermée sans erreur Java : plantage natif (VLC, décodeur vidéo).

Dernier état connu :
Relevé du 06/12 21:39:55
ADI TV 0.24.0 · Amazon AFTMM · Android 7.1.2 (API 25)
Mémoire Java : 120 / 192 Mo · système libre : 210 Mo
Derniers événements :
  06/12 21:39:40  Écran : live
  06/12 21:39:50  Lecture direct · VLC

Journal système d'ADI TV :
12-06 21:40:01.120 F/libc    ( 4321): Fatal signal 11 (SIGSEGV), code 1, fault addr 0x0 in tid 4400 (vlc-input)
12-06 21:40:01.300 I/ActivityManager(  512): Process com.aditv.app (pid 4321) has died"""
        val sum = CrashPages.summary(text)
        assertTrue(sum.first().contains("Fermeture inattendue"))
        assertTrue(sum.contains("ADI TV 0.24.0 · Amazon AFTMM · Android 7.1.2 (API 25)"))
        assertTrue("signaux système : $sum", sum.any { it.contains("Fatal signal 11 (SIGSEGV)") })
        assertTrue(sum.any { it.contains("has died") })
        assertTrue(sum.any { it.contains("Lecture direct · VLC") })
    }
}
