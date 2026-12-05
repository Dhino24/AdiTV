# ADI TV pour TV Samsung (Tizen)

Appli autonome pour téléviseurs Samsung sous Tizen 5.0 et plus (modèles 2019 et suivants, dont la QE55Q65R).
Elle se connecte **directement** à votre abonnement (API Xtream), sans PC ni ADI TV Web, et utilise le **lecteur natif
de la TV** (AVPlay) : direct, 4K HEVC et son Dolby lus nativement.

Contenu (1.1) : look du Cube — menu à icônes, accueil avec visuel plein écran qui suit la sélection, logos des titres, Top 10 films et séries, Nouveautés de la semaine, « Parce que vous avez regardé », fiches TMDB (distribution avec photos, bande-annonce) ; accueil (reprise, chaînes favorites, ajouts récents), films et séries par catégorie, fiches, saisons et
épisodes (épisode suivant automatique), direct avec programme en cours et favoris, recherche, Ma liste, réglages
(santé de l'abonnement, format du direct). Accès, reprises et listes restent sur la TV.

> **ADI TV V2** (2.0.0) : nouvelle interface, toutes les fonctions de la 1.8.1 conservées. Appli séparée qui s'installe
> à côté de celle-ci (« ADI TV V2 »). Nouveautés, installation et retour à la V1 : `docs/ADI_TV_SAMSUNG_V2.md`.

## Installation (une seule fois, environ 20 minutes)

Il faut le PC Windows avec **Tizen Studio**, sur le même réseau que la TV.

### 1. Tizen Studio
1. Ouvrez **Package Manager** (installé avec Tizen Studio).
2. Onglet **Extension SDK** : installez **TV Extensions-5.0** (ou plus récent) et **Samsung Certificate Extension**.

### 2. Mode développeur de la TV
1. Sur la TV : **Accueil → Applications**.
2. Avec la télécommande, tapez **1 2 3 4 5** : une fenêtre « Developer mode » s'ouvre.
3. **Developer mode : On**, **Host PC IP** : l'adresse IP de votre PC (Windows : `ipconfig` → Adresse IPv4).
4. Redémarrez la TV : maintenez le bouton marche/arrêt de la télécommande jusqu'à voir le logo Samsung.
5. Notez l'adresse IP de la TV : **Paramètres → Général → Réseau → État du réseau → Paramètres IP**.

### 3. Connecter la TV à Tizen Studio
**Tools → Device Manager** → icône **+ (Remote Device Manager)** → **+** → nom « Samsung », adresse IP de la TV,
port 26101 → activez l'interrupteur de connexion. La TV apparaît dans la liste.

### 4. Certificat Samsung (pour signer l'appli)
1. **Tools → Certificate Manager → +** → **Samsung** → **TV** → nom du profil : **ADITV** (exactement).
2. Créez un **certificat auteur** (nom, mot de passe à retenir) puis connectez-vous avec votre **compte Samsung**.
3. Créez le **certificat distributeur** : laissez « Privilege : Public » ; le **DUID** de la TV connectée est ajouté
   automatiquement (sinon, ajoutez-le depuis Device Manager → clic droit sur la TV).

### 5. Installer ADI TV
- **Méthode simple** : double-cliquez sur `tizen/installer-windows.bat`, saisissez l'adresse IP de la TV.
- **Ou dans Tizen Studio** : **File → Import → Tizen → Tizen Project** → dossier `tizen/ADITV` ;
  clic droit sur le projet → **Run As → Tizen Web Application**.

ADI TV apparaît dans **Accueil → Applications** de la TV. Au premier lancement : adresse du serveur, identifiant et
mot de passe de votre fournisseur (OK sur un champ ouvre le clavier de la TV).

## Nouveautés 1.8.1

- **Logos de chaînes entiers** : dans les rangées (Sport en direct, chaînes favorites, résultats de recherche), le logo de la chaîne est affiché en entier et centré sur un fond sombre. Avant, il était agrandi et rogné.

## Nouveautés 1.8.0 : navigation fluide « façon Apple TV »

- **Plus rien ne saute** : les rangées d'affiches, l'accueil, Films, Séries, la liste des chaînes, le guide et les réglages **glissent** en douceur au lieu de sauter d'un coup. Le mouvement est confié à la carte graphique de la TV (la page n'est pas redessinée), donc il reste aussi réactif qu'avant.
- **La sélection reste en 2e position** dans une rangée : c'est la rangée qui glisse dessous, la carte précédente reste visible à gauche. En bout de rangée, la sélection s'arrête simplement.
- **Accueil, Films et Séries** : la rangée choisie se cale en haut de la zone des rangées, titre toujours visible. Les rangées qui arrivent après coup (Sport en direct, Nouveautés, Top 10) ne poussent plus la sélection hors de l'écran : en arrivant sur l'écran, la sélection va sur la première rangée.
- **▲ vers le menu du haut** : arrivée sur l'onglet de l'écran affiché (Accueil, Films…), comme sur Apple TV.
- **Touche maintenue puis relâchée** : la sélection s'arrête net, sans « rattrapage » des appuis en retard.
- **Arrivée sur un écran** : court fondu avec léger glissement vers le haut ; le panneau d'infos de l'accueil se met à jour une fois la sélection posée.
- **Si la TV rame** : Réglages → **Animations : instantanées** remet le défilement d'avant (sans glissement). Par défaut : « fluides (façon Apple TV) ».

## Nouveautés 1.7.0 : fiche film et série « cinéma »

- **Fond plein écran** : l'affiche verticale disparaît quand une image de fond existe (elle reste en repli à droite s'il n'y en a pas). Titre, infos, résumé et boutons dans une colonne à gauche, sur un dégradé qui garde le texte lisible même sur une image claire.
- **Infos plus claires** : « 2026 · Thriller, Aventure · 1 h 46 min · ★ 7,2 TMDB » sur une seule ligne. La note du fournisseur (source inconnue) n'est plus affichée.
- **Résumé de 4 lignes au plus** : s'il est plus long, **En savoir plus** (▲ depuis Lecture) ouvre le texte complet ; ▲ ▼ pour le faire défiler, OK ou Retour pour fermer.
- **Boutons** : Lecture (clair, toujours sélectionné en arrivant), Ma liste (devient « ✓ Dans Ma liste »), Bande-annonce. Sélection = anneau turquoise fin, sans halo.
- **Réalisation** affichée (fournisseur, sinon TMDB) ; la ligne « Avec : » est remplacée par la **Distribution** : grands portraits ronds, nom puis rôle, silhouette neutre sans photo, portraits chargés au fur et à mesure.
- **Retour au bon endroit** : après la lecture ou la fenêtre du résumé, la sélection revient sur le bouton ou le portrait d'où vous êtes parti.

## Nouveautés 1.6.4

- **Bande-annonce lancée directement dans YouTube** : YouTube ignore la vidéo demandée à l'ouverture. Avec ADI TV Web 1.3.2 lancé sur le PC (Réglages → Multiplex rempli), le PC envoie la vidéo à l'appli YouTube de la TV, comme un téléphone qui « caste ». La TV et le PC doivent être sur le même réseau (adresse 192.168…).

## Nouveautés 1.6.3

- **Bande-annonce comme sur le Cube** : elle s'ouvre dans l'appli **YouTube** de la TV. Retour dans YouTube ramène à ADI TV. Si l'appli YouTube ne s'ouvre pas, ADI TV passe par le PC (ADI TV Web + yt-dlp) si il est réglé.

## Nouveautés 1.6.2

- **Bandes-annonces plus fiables** : si une bande-annonce ne passe pas, la TV affiche la vraie raison donnée par le PC (YouTube qui bloque, yt-dlp à mettre à jour, vidéo retirée…). À utiliser avec ADI TV Web 1.3.1.

## Nouveautés 1.6 : thème « Verre »

- Réglages → Thème, veille et confort → **Thème : Verre**. Les autres thèmes restent disponibles.
- Photos plein cadre (voile plus léger), panneaux et menu en **verre dépoli**, boutons et filtres en **pilules** qui s'illuminent au focus, coins arrondis, halo autour de l'affiche choisie.
- La **barre du menu** est une pilule de verre qui s'efface quand on descend dans les rangées et revient en remontant.
- Le flou est calculé une fois par image (la TV ne sait pas flouter en direct) ; si un site d'images refuse, la TV floute elle-même, seulement dans les panneaux.
- 1.6.1 : version allégée (navigation lente signalée en 1.6.0) : plus de fond « fixe » redessiné à chaque mouvement, plus de flou calculé par la TV, plus de grands halos ; le verre dépoli ne reste que sur la barre du menu, les panneaux sont en verre teinté.

## Nouveautés 1.5

- **4K** : les films et chaînes « 4K / UHD » sont ouverts en mode 4K du lecteur Samsung.
- **Réserve de lecture** (Réglages → Thème, veille et confort) : « renforcée » garde plus d'avance (moins de coupures, démarrage un peu plus lent).
- **Tuiles de la barre d'accueil Samsung** : en survolant ADI TV dans la barre du bas, « Reprendre » et « Vos chaînes » apparaissent ; OK lance directement.
- **Bandes-annonces** : lues dans ADI TV grâce au PC. Il faut ADI TV Web lancé, Réglages → Multiplex rempli (adresse + code TV), et **yt-dlp** installé sur le PC : `winget install yt-dlp` (puis relancer ADI TV Web). Si une bande-annonce ne marche plus un jour, la TV affiche la raison donnée par le PC ; en général il suffit de mettre yt-dlp à jour (`pip install -U yt-dlp` ou `winget upgrade yt-dlp`).
- **Classements** : la forme (5 derniers matchs) s'affiche avec des pastilles ✓ / = / ✕, le plus récent souligné.
- Corrections : ligne sélectionnée illisible en thème OLED noir ; affiches collées au bord gauche.
- 1.5.1 : le point gris au centre de l'image (reste du cercle de chargement) est retiré de la page au lieu d'être seulement masqué.
- Si l'installation échoue après cette version, c'est le petit service des tuiles : prévenez-moi, il se retire facilement.

## Multiplex avec image (1.4.1)

La TV ne lit qu'une vidéo à la fois. Trois méthodes, essayées dans l'ordre (▲ pour changer pendant le Multiplex) :
1. **Image composée par le PC** (recommandé, fonctionne sur toutes les Samsung) : ADI TV Web 1.1 sur le PC assemble les deux chaînes
   (grand écran à gauche, petit à droite, scores dans le coin) ; le son suit l'écran principal. Il faut ffmpeg sur le PC.
   Réglage : ADI TV Web → Réglages → « Multiplex sur la TV Samsung » donne le **code TV** ; sur la TV : Réglages → Multiplex →
   adresse du PC (ex. `http://192.168.1.20:8790`) et code → « Enregistrer et tester ».
2. **2e lecteur de la TV** (selon les modèles).
3. **Score seul** à côté de l'image principale.

## Nouveautés 1.4 (étape 4)

- **Profils** : « Qui regarde ? » au lancement dès qu'il y a 2 profils, avatar en haut à droite (OK pour changer). Reprises, Ma liste, favoris et dernière chaîne séparés. Réglages → Profils : renommer, supprimer.
- **Thème Nuit OLED** (noir pur) ou automatique de 20 h à 7 h : Réglages → Thème, veille et confort.
- **Écran de veille** (3, 5 ou 10 min sans télécommande, hors lecture) : affiches en fondu, heure, date, météo de votre ville, prochain match de vos équipes. Une touche le ferme.
- **« Toujours là ? »** : après 2, 3 ou 4 h sans télécommande pendant une lecture, pause et question ; sans réponse, arrêt 2 min plus tard (connexion libérée).
- **Passer le générique** : pendant un épisode, ▼ → « Le générique commence ici », puis à la fin « se termine ici ». Ensuite, sur tous les épisodes de la série, « Passer le générique · OK ».
- **Minuterie de veille** dans les options du lecteur (▼ en film, OK en direct).
- **Santé de l'abonnement** : alerte une fois par jour à 7 jours de la fin, à l'expiration ou si le fournisseur suspend l'abonnement.
- Correctifs : indicateur de chargement qui restait à l'écran pendant la lecture ; ◀ ▶ ne sautent plus vers le menu du haut.

## Nouveautés 1.3 (étape 3)

- **FootAdi** (icône ballon dans le menu) : matchs d'hier à J+5 et « Mes équipes », compétitions et équipes suivies comme sur Fire TV ; pour chaque match : où le regarder dans l'abonnement (guide des chaînes de sport, sinon diffuseur habituel), « Me rappeler le match », buts, **compositions sur le terrain**, **classements** (football-data.org).
- **Alertes de but** de vos équipes et **rappels de coup d'envoi** (bandeau, même pendant un film ; OK pour regarder la chaîne). Relevé des scores adapté au quota gratuit (100 requêtes/jour).
- **Soir de match** en tête de l'accueil quand une de vos équipes joue (en direct ou dans les 3 h).
- **Multiplex** (direct → OK → Options → Multiplex) : 2 chaînes à l'écran, ◀ ▶ pour passer le son et l'écran principal, OK plein écran, ▼ réalisateur (bascule automatique sur le match où il y a but). La 2e image utilise le lecteur web de la TV ; si le téléviseur refuse deux vidéos à la fois, le 2e écran affiche le score du match et le réalisateur bascule l'image principale à chaque but.
- Réglages → FootAdi : clés API-Football et football-data.org, équipes suivies.

## Nouveautés 1.2 (étape 2)

- **Ouverture animée** (même logo, même son et même rythme que sur Fire TV) ; Réglages → Démarrage : image et son, image seule ou désactivée. Une touche la passe.
- **Direct par familles** : Guide TV, Favoris, Canal+ Sport, Sport France, Cinéma, Divertissement, Info, Jeunesse, Documentaires, Sénégal, Afrique, Autres pays, puis les catégories du fournisseur. Numéros de chaîne, versions HD/FHD/4K regroupées.
- **Guide TV en grille** (maintenant → +3 h 30), repère rouge « maintenant », OK pour regarder.
- **Bandeau de zapping** : numéro, logo, programme en cours avec barre de progression, programme suivant.
- **Options pendant la lecture** (direct : OK quand le bandeau est affiché ; films : ▼) : langue audio, sous-titres, favori, autre version de la chaîne, format TS/HLS.
- **Secours automatique** : flux coupé ou bloqué plus de 15 s → autre version de la même chaîne, annoncée à l'écran.
- **Démarrer sur la dernière chaîne** (Réglages → Démarrage).
- **Sport en direct** sur l'accueil.
- Bande-annonce lue dans ADI TV (Retour pour revenir à la fiche).
- Impossible sur Samsung : décalage du son (le lecteur de la TV ne le permet pas ; réglage de synchronisation dans le menu Son de la TV), Multiplex.

## Clé TMDB (affiches, logos, Top 10)

Réglages → « Affiches et informations (TMDB) » : OK sur le champ, tapez votre clé API TMDB (v3, 32 caractères) avec le clavier
de la TV, puis « Enregistrer et tester ». Sans clé, l'appli fonctionne avec les images du fournisseur.

## Télécommande

| Touche | Menus | Lecteur film / série | Lecteur direct |
|---|---|---|---|
| ← → ↑ ↓ | se déplacer | ← → −/+ 10 s | ↑ ↓ chaîne précédente / suivante |
| OK | ouvrir / valider | pause / lecture | infos de la chaîne |
| ⏪ ⏩ | — | −/+ 30 s | ⏪ dernière chaîne regardée |
| CH + / CH − | — | — | chaîne précédente / suivante |
| Retour | écran précédent (2× sur l'accueil : quitter) | fermer (reprise enregistrée) | fermer |

## Bon à savoir

- **Mode développeur** : une appli installée ainsi reste sur la TV. Si Samsung la désactive après une mise à jour du
  téléviseur, relancez simplement `installer-windows.bat`.
- Le certificat distributeur est lié à **votre** TV (DUID) : pour une autre Samsung, ajoutez son DUID au certificat.
- **Format du direct** (Réglages) : MPEG-TS par défaut ; si une chaîne ne démarre pas, ADI TV essaie seul le format
  HLS, ou choisissez HLS par défaut.
- Chaque TV qui regarde utilise une connexion de votre abonnement.

## Mise à jour

Pour une nouvelle version : récupérez le dossier `tizen/` à jour, puis relancez `installer-windows.bat`
(reprises, listes et accès sont conservés).
