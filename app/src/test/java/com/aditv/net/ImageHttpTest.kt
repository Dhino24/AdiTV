package com.aditv.net

import com.aditv.core.Redactor
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

/**
 * Logos des chaînes absents (Stick) : ils sont souvent en HTTP sur un autre serveur que celui du fournisseur, et le
 * client des images les refusait. HTTPS d'abord, HTTP en secours, jamais d'adresse avec accès en HTTP.
 */
class ImageHttpTest {
    private val plain = MockWebServer()   // le serveur de logos HTTP
    private val secure = MockWebServer()  // tient lieu de sa version HTTPS
    private val png = byteArrayOf(0x89.toByte(), 'P'.code.toByte(), 'N'.code.toByte(), 'G'.code.toByte())

    @Before fun setUp() { plain.start(); secure.start(); CleartextGate.setAllowedHosts(emptySet()); ImageStats.reset() }
    @After fun tearDown() { plain.close(); secure.close(); CleartextGate.setAllowedHosts(emptySet()); Redactor.clearSecrets() }

    private fun image() = MockResponse.Builder().code(200).addHeader("Content-Type", "image/png").body(okio.Buffer().write(png)).build()
    /** « HTTPS » simulé : même chemin sur le second serveur. */
    private fun client(): OkHttpClient = OkHttpClient.Builder()
        .addInterceptor(ImageHttpsFirst { u: HttpUrl -> secure.url(u.encodedPath) })
        .addNetworkInterceptor(ImageGate())
        .build()
    private fun get(c: OkHttpClient, url: HttpUrl) = c.newCall(Request.Builder().url(url).build()).execute().use { it.code to it.request.url.port }

    @Test fun httpsVersionIsUsedWhenTheServerHasOne() {
        secure.enqueue(image()); secure.enqueue(image())
        val c = client()
        assertEquals(200 to secure.port, get(c, plain.url("/logos/tf1.png")))
        assertEquals(200 to secure.port, get(c, plain.url("/logos/m6.png")))
        assertEquals(0, plain.requestCount)
        assertEquals(2, ImageStats.upgraded.get())
    }

    @Test fun plainHttpLogoLoadsWhenNoHttpsAndHttpsIsTriedOnlyOnce() {
        secure.enqueue(MockResponse.Builder().code(404).build())
        plain.enqueue(image()); plain.enqueue(image())
        val c = client()
        assertEquals(200 to plain.port, get(c, plain.url("/logos/tf1.png")))
        assertEquals(200 to plain.port, get(c, plain.url("/logos/m6.png")))
        assertEquals("un seul essai HTTPS pour ce serveur", 1, secure.requestCount)
        assertEquals(2, ImageStats.plainHttp.get())
    }

    @Test fun addressWithAccessNeverGoesOutInHttp() {
        Redactor.registerSecret("s3cretpass")
        val c = client()
        for (u in listOf(plain.url("/live/alice/s3cretpass/12.png"), plain.url("/logo.png?password=x"), plain.url("/img/s3cretpass.png"))) {
            try { get(c, u); fail("refus attendu pour $u") } catch (_: CleartextNotAllowedException) {}
        }
        assertEquals(0, plain.requestCount); assertEquals(0, secure.requestCount)
    }

    @Test fun realImageClientNowLoadsHttpLogosFromAnotherServer() {
        plain.enqueue(image())
        // Port non standard : pas d'essai HTTPS, HTTP directement (avant : refusé, chaînes sans logo).
        assertEquals(200, HttpClients().images.newCall(Request.Builder().url(plain.url("/logos/tf1.png")).build()).execute().use { it.code })
    }

    @Test fun guideSourcesStayStrict() {
        try { HttpClients().external.newCall(Request.Builder().url(plain.url("/guide.xml")).build()).execute().close(); fail() }
        catch (_: CleartextNotAllowedException) {}
        assertEquals(0, plain.requestCount)
    }

    @Test fun httpsIsTriedOnStandardPortOnly() {
        assertEquals("https://logos.example.com/a.png", ImageHttpsFirst.defaultUpgrade("http://logos.example.com/a.png".toHttpUrl()).toString())
        assertNull(ImageHttpsFirst.defaultUpgrade("http://logos.example.com:8080/a.png".toHttpUrl()))
        assertNull(ImageHttpsFirst.defaultUpgrade("https://logos.example.com/a.png".toHttpUrl()))
        assertTrue(ImageGate.carriesAccess("http://u:p@logos.example.com/a.png".toHttpUrl()))
        assertTrue(!ImageGate.carriesAccess("http://logos.example.com/chaines/tf1.png".toHttpUrl()))
    }
}
