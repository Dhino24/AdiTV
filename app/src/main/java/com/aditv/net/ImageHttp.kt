package com.aditv.net

import com.aditv.core.Redactor
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import okhttp3.HttpUrl
import okhttp3.Interceptor
import okhttp3.Response

/**
 * Images (logos des chaînes, logos du guide TV, affiches) : beaucoup de fournisseurs donnent des logos en HTTP sur un
 * autre hôte que leur serveur. Avant, ils étaient tous refusés (seul l'hôte du fournisseur est consenti en HTTP) :
 * chaînes sans logo.
 *
 * Désormais :
 * - HTTPS, ou HTTP vers un hôte consenti : direct ;
 * - HTTP vers un autre hôte : on essaie d'abord la même adresse en HTTPS (port 80 → 443) ; si l'hôte ne la sert pas,
 *   l'image est chargée en HTTP. Le résultat est retenu par hôte (un seul essai HTTPS par hôte) ;
 * - jamais en HTTP une adresse qui contient des accès (identifiant, mot de passe, jeton, chemin Xtream : [Redactor]).
 *
 * Seulement pour le client des images : l'API du fournisseur, les flux et TMDB gardent [CleartextGate].
 */
class ImageHttpsFirst(
    /** Adresse HTTPS à essayer pour une adresse HTTP (null : pas d'essai, ex. port non standard). Remplaçable en test. */
    private val upgrade: (HttpUrl) -> HttpUrl? = ::defaultUpgrade,
) : Interceptor {
    private val httpsWorks = ConcurrentHashMap<String, Boolean>()

    override fun intercept(chain: Interceptor.Chain): Response {
        val req = chain.request()
        val url = req.url
        if (url.isHttps || url.host.lowercase() in CleartextGate.allowedHosts()) return ImageStats.track(url) { chain.proceed(req) }
        if (ImageGate.carriesAccess(url)) { ImageStats.refused.incrementAndGet(); throw CleartextNotAllowedException(url.host) }
        val target = upgrade(url)
        if (target != null && httpsWorks[url.host] != false) {
            try {
                val r = chain.withConnectTimeout(5, TimeUnit.SECONDS).proceed(req.newBuilder().url(target).build())
                if (r.isSuccessful) { httpsWorks[url.host] = true; ImageStats.ok(url, viaHttpsUpgrade = true); return r }
                r.close()
                if (httpsWorks[url.host] == null) httpsWorks[url.host] = false
            } catch (e: IOException) {
                if (httpsWorks[url.host] == null) httpsWorks[url.host] = false
            }
        }
        return ImageStats.track(url) { chain.proceed(req) }
    }

    companion object {
        fun defaultUpgrade(url: HttpUrl): HttpUrl? =
            if (url.isHttps || url.port != 80) null else url.newBuilder().scheme("https").build()
    }
}

/** Filtre de chaque saut (redirections comprises) du client des images : HTTP permis seulement sans accès dans l'adresse. */
class ImageGate : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val url = chain.request().url
        if (!url.isHttps && url.host.lowercase() !in CleartextGate.allowedHosts() && carriesAccess(url)) throw CleartextNotAllowedException(url.host)
        return chain.proceed(chain.request())
    }

    companion object {
        /** Adresse qui contient des accès (paramètres sensibles, chemin Xtream, « user@ », identifiant ou mot de passe enregistrés). */
        fun carriesAccess(url: HttpUrl): Boolean = url.username.isNotEmpty() || url.password.isNotEmpty() || url.toString().let { Redactor.redact(it) != it }
    }
}

/** Compteurs des images depuis l'ouverture (Réglages → Application → Logos des chaînes). Aucune adresse complète gardée. */
object ImageStats {
    val loaded = AtomicInteger()
    val upgraded = AtomicInteger()
    val plainHttp = AtomicInteger()
    val refused = AtomicInteger()
    val failed = AtomicInteger()
    @Volatile var lastFailure: String? = null

    internal fun ok(url: HttpUrl, viaHttpsUpgrade: Boolean) {
        loaded.incrementAndGet()
        if (viaHttpsUpgrade) upgraded.incrementAndGet()
        else if (!url.isHttps && url.host.lowercase() !in CleartextGate.allowedHosts()) plainHttp.incrementAndGet()
    }

    internal inline fun track(url: HttpUrl, call: () -> Response): Response = try {
        call().also { r ->
            if (r.isSuccessful) ok(url, viaHttpsUpgrade = false)
            else { failed.incrementAndGet(); lastFailure = "${url.host} : HTTP ${r.code}" }
        }
    } catch (e: CleartextNotAllowedException) {
        refused.incrementAndGet(); throw e
    } catch (e: IOException) {
        failed.incrementAndGet(); lastFailure = "${url.host} : ${e.javaClass.simpleName}"; throw e
    }

    fun summary(): String = "${loaded.get()} images chargées (dont ${upgraded.get()} passées en HTTPS, ${plainHttp.get()} en HTTP)" +
        ", ${failed.get()} échecs" + (lastFailure?.let { " (dernier : $it)" } ?: "") + if (refused.get() > 0) ", ${refused.get()} refusées (adresse avec accès)" else ""

    fun reset() { loaded.set(0); upgraded.set(0); plainHttp.set(0); refused.set(0); failed.set(0); lastFailure = null }
}
