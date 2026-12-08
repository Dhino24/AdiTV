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

    /** Rapport réel du 08/12 (Stick, Dakar) : écran figé ; la pile du fil de l'écran doit être sur la page Résumé. */
    @Test fun frozenScreenSummaryShowsWhereItWasBlocked() {
        val id = "7abccf67e5da154c82d6d433a1865c865bcbe90d30a077e7021eb5829ddf3e36"
        val body = """ADI TV était à l'écran et s'est fermée sans erreur Java : blocage de l'interface (Fire OS ferme une appli figée).

Interface bloquée avant la fermeture :
08/12 16:21:15 — interface bloquée depuis plus de 5 s
  at java.util.regex.Matcher.findNextImpl(Native Method)
  at java.util.regex.Matcher.find(Matcher.java:437)
  at java.util.regex.Matcher.replaceAll(Matcher.java:699)
  at nd3.f(r8-map-id-$id:10)
  at c00.a(r8-map-id-$id:22)
  at u52.d(r8-map-id-$id:786)
  at s52.s(r8-map-id-$id:13)
  at yo.g(r8-map-id-$id:8)
  at gq0.run(r8-map-id-$id:104)
  at lb.M(r8-map-id-$id:24)
  at kb.run(r8-map-id-$id:3)
  at android.os.Handler.handleCallback(Handler.java:751)
  at android.os.Handler.dispatchMessage(Handler.java:95)
  at android.os.Looper.loop(Looper.java:154)
  at android.app.ActivityThread.main(ActivityThread.java:6202)
  at java.lang.reflect.Method.invoke(Native Method)
  at com.android.internal.os.ZygoteInit.main(ZygoteInit.java:801)

Dernier état connu :
Relevé du 08/12 16:21:17
ADI TV 0.24.1-rapide · Amazon AFTMM · Android 7.1.2 (API 25)
Mémoire Java : 29 / 192 Mo · système libre : 483 Mo
Derniers événements :
  08/12 16:21:02  Écran : home
  08/12 16:21:15  Interface bloquée plus de 5 s
"""
        val text = "08/12 16:21:24 — Fermeture inattendue sans erreur Java\n\n" + CrashReporter.compactFrames(body)
        assertTrue("identifiant R8 raccourci : $text", !text.contains("r8-map-id") && text.contains("at c00.a(:22)"))
        val sum = CrashPages.summary(text)
        assertTrue("version compilée : $sum", sum.contains(CrashReporter.BUILD_LINE + "7abccf67e5da"))
        val at = sum.indexOf("Écran bloqué dans :")
        assertTrue("pile bloquée sur le résumé : $sum", at > 0)
        assertTrue(sum[at + 1].contains("Matcher.findNextImpl"))
        assertTrue(sum.any { it.trim() == "at u52.d(:786)" })
        assertTrue("sans la boucle de messages d'Android : $sum", sum.none { it.contains("Looper.loop") || it.contains("ZygoteInit") })
        // Tout le résumé tient sur une page de la Stick (≈ 24 lignes).
        assertTrue("résumé trop long : ${sum.size} lignes", sum.size <= 34)
        assertEquals("Résumé", CrashPages.pages(text, 120, 40).first().first)
    }
}
