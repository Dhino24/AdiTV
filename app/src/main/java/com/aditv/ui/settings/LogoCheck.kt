package com.aditv.ui.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import com.aditv.data.Session
import com.aditv.di.AppContainer
import com.aditv.net.CleartextNotAllowedException
import com.aditv.net.ImageStats
import com.aditv.ui.LocalContainer
import com.aditv.ui.common.AditvButton
import com.aditv.ui.theme.Aditv
import java.io.IOException
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Request

/**
 * « Vérifier les logos » : combien de chaînes ont un logo (fournisseur, guide TV), et un essai de chargement réel
 * sur quelques serveurs de logos. Seuls les noms de serveurs apparaissent (jamais d'adresse complète ni d'accès).
 */
internal object LogoCheck {
    private fun n(v: Int) = "%,d".format(java.util.Locale.FRANCE, v)

    suspend fun run(c: AppContainer, accountId: String): List<String> = withContext(Dispatchers.IO) {
        val channels = c.db.catalog().allChannels(accountId)
        val guide = runCatching { c.db.live().epgChannelsWithIcon(accountId) }.getOrDefault(emptyList())
        val guideIds = guide.map { it.channelId }.toSet()
        val provider = channels.mapNotNull { it.imageUrl?.toHttpUrlOrNull() }
        val fromGuide = channels.count { it.imageUrl == null && it.epgChannelId != null && it.epgChannelId in guideIds }
        val none = channels.size - provider.size - fromGuide
        val out = mutableListOf<String>()
        out += "Chaînes : ${n(channels.size)} · logo du fournisseur : ${n(provider.size)}" +
            (if (provider.isNotEmpty()) " (HTTP ${n(provider.count { !it.isHttps })}, HTTPS ${n(provider.count { it.isHttps })})" else "") +
            " · logo du guide TV : ${n(fromGuide)} · sans logo : ${n(none)}"
        if (channels.isNotEmpty() && provider.size * 5 < channels.size) {
            out += "Le fournisseur ne donne presque aucun logo : ils viennent alors du guide TV (Réglages → Guide TV, une fois le guide téléchargé)."
        }
        // Un essai par serveur de logos (4 au plus) : fournisseur d'abord, puis guide TV.
        val samples = (provider + guide.mapNotNull { it.iconUrl?.toHttpUrlOrNull() }).distinctBy { it.host }.take(4)
        val client = c.http.images.newBuilder().callTimeout(20, TimeUnit.SECONDS).build()
        samples.forEach { u -> out += "${u.host} (${u.scheme.uppercase()}) : ${probe(client, u)}" }
        out += "Depuis l'ouverture : ${ImageStats.summary()}"
        out
    }

    private fun probe(client: okhttp3.OkHttpClient, url: HttpUrl): String = try {
        client.newCall(Request.Builder().url(url).build()).execute().use { r ->
            val type = r.header("Content-Type").orEmpty()
            when {
                !r.isSuccessful -> "refusé par le serveur (HTTP ${r.code})"
                type.isNotEmpty() && !type.startsWith("image", ignoreCase = true) && !type.contains("octet-stream") ->
                    "réponse qui n'est pas une image ($type) : réseau ou serveur qui bloque"
                !url.isHttps && r.request.url.isHttps -> "OK, chargé en HTTPS"
                else -> "OK"
            }
        }
    } catch (e: Exception) { describe(e) }

    fun describe(e: Throwable): String = when (e) {
        is CleartextNotAllowedException -> "refusé : l'adresse contient des accès"
        is UnknownHostException -> "serveur introuvable (DNS) : bloqué ou inexistant depuis ce réseau"
        is SocketTimeoutException -> "délai dépassé (serveur lent ou bloqué)"
        is ConnectException -> "connexion refusée"
        is SSLException -> "erreur HTTPS (certificat)"
        is IOException -> "échec réseau (${e.javaClass.simpleName})"
        else -> "échec (${e.javaClass.simpleName})"
    }
}

/** Réglages → Application → Logos des chaînes. */
@Composable
internal fun LogoSection(session: Session.Active) {
    val c = LocalContainer.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var lines by remember { mutableStateOf<List<String>>(emptyList()) }
    Text(
        "Logos absents ? La vérification compte les logos et essaie d'en charger quelques-uns ; photographiez le résultat.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary,
    )
    AditvButton(if (busy) "Vérification…" else "Vérifier les logos", {
        if (!busy) scope.launch {
            busy = true
            lines = runCatching { LogoCheck.run(c, session.account.id) }.getOrElse { listOf("Vérification impossible : ${LogoCheck.describe(it)}") }
            busy = false
        }
    })
    if (lines.isNotEmpty()) Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        lines.forEach { Text(it, style = MaterialTheme.typography.bodySmall, color = Aditv.Text) }
    }
}
