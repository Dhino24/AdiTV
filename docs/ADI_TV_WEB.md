# ADI TV Web : ADI TV dans le navigateur

ADI TV Web est un petit programme qui tourne sur un PC de la maison (allumé en permanence).
Il sert ADI TV dans le navigateur de tous vos appareils : PC, Mac, iPhone, iPad, téléphone Android, tablette.

Pourquoi un programme sur le PC ? Les fournisseurs IPTV n'autorisent pas les navigateurs à les joindre
directement (et leurs flux sont souvent en HTTP simple). Le PC fait le relais, uniquement pour la maison.

## Installation (Windows)

1. Téléchargez **ADITV-Web-Windows.zip** dans les [publications « web-v… »](https://github.com/Dhino24/AdiTV/releases) et décompressez-le (par exemple dans `Documents\ADITV-Web`).
2. Double-cliquez sur **ADITV-Web.exe**.
   - « Windows a protégé votre ordinateur » → **Informations complémentaires** → **Exécuter quand même** (programme non signé).
   - Pare-feu Windows → cochez **Réseaux privés** → **Autoriser l'accès** (indispensable pour les autres appareils).
3. Le navigateur s'ouvre sur `http://localhost:8790` : saisissez les accès de votre fournisseur, puis choisissez
   un **mot de passe ADI TV Web** (demandé une fois sur chaque appareil).
4. **Réglages → « Lancer ADI TV Web au démarrage de Windows »** : il démarrera tout seul, sans fenêtre.

## Sur les autres appareils

Réglages → « Sur vos autres appareils » affiche l'adresse à ouvrir, par exemple `http://192.168.1.20:8790`.
Sur iPhone / iPad / Android : menu Partager → **Ajouter à l'écran d'accueil** pour l'avoir comme une appli.

Conseil : donnez au PC une adresse fixe dans votre box (bail DHCP statique), pour que l'adresse ne change pas.

## Son absent ou film illisible : ffmpeg (recommandé)

Les navigateurs ne lisent pas le son Dolby (AC3/E-AC3) ni certains formats (MKV, AVI) fréquents chez les fournisseurs.
Avec **ffmpeg** installé sur le PC, ADI TV Web convertit le son à la volée (« mode compatible »), sans toucher à l'image.

- Invite de commandes : `winget install ffmpeg`, puis relancez ADI TV Web ;
- ou copiez `ffmpeg.exe` à côté de `ADITV-Web.exe`.

Dans le lecteur : bouton **« Pas de son ? Mode compatible »**. Réglages : « Toujours utiliser le mode compatible ».
En mode compatible, l'avance / le retour se font par les boutons −30 / +30 (la lecture repart au bon endroit).

## Hors de la maison (facultatif) : Tailscale

Pour regarder en déplacement sans rien ouvrir sur Internet : installez **Tailscale** (gratuit) sur le PC et sur le
téléphone, connectez-les au même compte, puis ouvrez `http://<nom-du-PC>:8790` (adresse Tailscale en 100.x.x.x).
Ne redirigez **jamais** le port 8790 de votre box vers Internet.

## Multiplex pour la TV Samsung

La TV Samsung ne lit qu'une vidéo à la fois : ADI TV Web assemble les deux chaînes du Multiplex en une seule image
(ffmpeg requis). Réglages → « Multiplex sur la TV Samsung » : code TV à 6 chiffres et adresse à saisir sur la TV.
Compter un PC récent : deux flux décodés et une image 1080p encodée en direct.

## Nouveau style 1.3 (téléphone d'abord)

- Effet verre (panneaux translucides et floutés), boutons pilule, barre d'onglets flottante en bas (Accueil, Films, Séries, Direct, Rechercher), Ma liste et Réglages en haut à droite.
- Accueil : grandes photos bord à bord qui défilent (glisser du doigt), fiche avec photo plein cadre.
- Sur ordinateur, la barre d'onglets se place en haut.
- **Comme une appli** : sur iPhone, Safari → Partager → « Sur l'écran d'accueil » ; sur Android, Chrome → ⋮ → « Ajouter à l'écran d'accueil ». ADI TV s'ouvre alors en plein écran, avec sa propre icône.

## Bandes-annonces dans YouTube sur la Samsung (1.3.2)

Quand la TV ouvre l'appli YouTube, ADI TV Web lui envoie la bonne vidéo, comme un téléphone qui caste : il lit l'identifiant d'écran YouTube de la TV (port 8080 de la TV), se jumelle avec YouTube puis demande la lecture. Rien à installer. Le résultat s'affiche dans la fenêtre d'ADI TV Web (« Bande-annonce YouTube … envoyée à la TV »).

## Bandes-annonces pour la TV Samsung (1.2)

La TV Samsung ne sait pas lire YouTube dans une appli. ADI TV Web récupère la vidéo de la bande-annonce avec **yt-dlp** et la transmet à la TV (protégé par le code TV).

1. Dans une invite de commandes : `winget install yt-dlp`
2. Relancez ADI TV Web. Sur la TV, Réglages → Multiplex → « Enregistrer et tester » doit indiquer « Bandes-annonces : OK ».
3. Si YouTube change et que les bandes-annonces ne passent plus : mettez yt-dlp à jour (`pip install -U yt-dlp` s'il a été installé avec Python, sinon `winget upgrade yt-dlp`). Si le message parle de Deno : `winget install DenoLand.Deno`.

## Ce qu'il faut savoir

- **Connexions** : chaque appareil qui regarde utilise une connexion de votre abonnement. Si l'abonnement n'en autorise
  qu'une, arrêtez la Fire TV avant de regarder sur le téléphone.
- **4K HEVC (H.265)** : lisible sur Safari (Mac, iPhone, iPad) et sur Edge / Chrome récents avec un PC compatible ;
  sinon, préférez la version HD de la chaîne.
- **Reprise et Ma liste** : partagées par tous les navigateurs de la maison (enregistrées sur le PC).
  Elles sont distinctes de celles des Fire TV.
- Pour la famille et les proches uniquement : chaque foyer utilise son propre abonnement.

## Sécurité

- Accès du fournisseur chiffrés par Windows (DPAPI) dans `%APPDATA%\ADITV-Web` ; jamais envoyés aux navigateurs
  (les adresses des flux restent sur le PC, même pour Safari : listes HLS réécrites).
- Mot de passe ADI TV Web haché (bcrypt) ; 5 essais faux bloquent l'appareil 10 minutes ; session de 30 jours.
- Première configuration et changement d'abonnement : seulement depuis le PC lui-même.
- Interface sans script externe (CSP stricte), aucun contenu du fournisseur interprété comme HTML.

## Arrêter / désinstaller

Fermer la fenêtre (ou Gestionnaire des tâches → ADITV-Web.exe). Désinstaller : décocher le démarrage automatique,
supprimer le dossier d'ADI TV Web et `%APPDATA%\ADITV-Web`.

## Mac / Linux

Mêmes fonctions : `ADITV-Web-Mac-AppleSilicon`, `ADITV-Web-Mac-Intel`, `ADITV-Web-Linux` (rendre exécutable :
`chmod +x`, puis lancer). Sur Mac : clic droit → Ouvrir la première fois.

## Logiciels tiers

mpegts.js et hls.js (licence Apache 2.0), embarqués dans l'interface.
