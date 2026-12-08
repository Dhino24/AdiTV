package com.aditv.net

import com.aditv.BuildConfig
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient

/** Clients HTTP partagés : un pool de connexions, des délais distincts connexion / lecture. */
class HttpClients {
    private val base: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .callTimeout(0, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .addInterceptor { chain ->
            chain.proceed(chain.request().newBuilder().header("User-Agent", "ADITV/${BuildConfig.VERSION_NAME}").build())
        }
        .build()

    /** API fournisseur : identifiants dans l'URL, donc aucune redirection vers un autre hôte. */
    val providerApi: OkHttpClient = base.newBuilder()
        // Listes VOD volumineuses : certains serveurs mettent plusieurs minutes avant d'envoyer le premier octet.
        .readTimeout(240, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .addInterceptor(SameHostRedirects())
        .addNetworkInterceptor(CleartextGate(blockCrossHostRedirects = true))
        .build()

    /**
     * Flux vidéo : délais de lecture plus longs, redirections autorisées (CDN du fournisseur).
     * HTTP en clair seulement si l'origine est un hôte consenti.
     */
    val streams: OkHttpClient = base.newBuilder()
        .readTimeout(20, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false) // les reprises sont gérées par le lecteur, de façon bornée
        .addNetworkInterceptor(CleartextGate(blockCrossHostRedirects = false, trustConsentedOriginRedirects = true))
        .build()

    /** TMDB : HTTPS uniquement (le filtre refuse tout HTTP non consenti). */
    val tmdb: OkHttpClient = base.newBuilder()
        .addNetworkInterceptor(CleartextGate(blockCrossHostRedirects = false))
        .build()

    /** Sources externes du guide TV (XMLTV) : HTTP seulement vers un hôte consenti, comme avant. */
    val external: OkHttpClient = base.newBuilder()
        .addNetworkInterceptor(CleartextGate(blockCrossHostRedirects = false))
        .build()

    /**
     * Images (logos, affiches) : HTTPS d'abord ; HTTP en secours seulement pour une adresse sans accès
     * (logos des chaînes souvent en HTTP chez un autre hôte que le fournisseur). Voir [ImageHttpsFirst].
     */
    val images: OkHttpClient = base.newBuilder()
        .addInterceptor(ImageHttpsFirst())
        .addNetworkInterceptor(ImageGate())
        .build()
}
