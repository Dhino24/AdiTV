# ADI TV V2 pour TV Samsung (Tizen)

La V2 reprend **toute** la V1 (1.8.1) : direct, guide, films, séries, FootAdi, Multiplex, profils, thèmes, écran de veille,
bandes-annonces, 4K. Les fonctions sont les mêmes. Ce qui change, c'est l'interface : plus lisible à 3 mètres, une
navigation à la télécommande plus directe, une finition plus soignée. Elle s'inspire du dossier de conception
« ADITV V2 Cinematic » préparé par ChatGPT (prototype et 15 captures). Ses idées ont été intégrées dans l'appli
existante, pas en remplaçant l'appli par le prototype.

## Installer la V2 à côté de la V1

- La V2 est une **appli séparée** : « **ADI TV V2** » dans Accueil → Applications, reconnaissable à la **pastille
  turquoise « V2 »** sur son icône. La V1 (« ADI TV », icône sans pastille) reste installée et fonctionne comme avant.
- Pour savoir où vous êtes : dans la V2, les noms (Accueil, Films, Séries…) sont **toujours écrits sous les icônes du
  menu** ; dans la V1, seul le nom de l'icône sélectionnée apparaît.
- L'installateur de la V2 vérifie son dossier : s'il contient la V1, il s'arrête avec un message au lieu de la
  réinstaller. Son message final est « ADI TV V2 est installé ».
- Installation : même méthode que la V1 (`docs/ADI_TV_SAMSUNG.md`). Dans le paquet `ADITV-Samsung-V2.zip`,
  double-cliquez sur `installer-windows.bat`. Le profil de certificat **ADITV** sert aux deux versions.
- **Au premier lancement**, saisissez de nouveau votre abonnement (serveur, identifiant, mot de passe), de préférence
  **depuis votre téléphone avec le QR code** (voir plus bas). Chaque appli
  Samsung a son propre stockage : vos reprises, Ma liste, vos favoris et vos clés (TMDB, FootAdi) restent dans la V1
  et ne sont pas copiés.
- Chaque appli ouverte utilise une connexion de votre abonnement : ne regardez pas avec les deux en même temps.
- **Revenir à la V1** : ouvrez simplement « ADI TV ». Pour retirer la V2 : Accueil → Applications → ADI TV V2 →
  bouton bas de la télécommande → Supprimer.

## Saisie depuis le téléphone (QR code) — version 2.1.0

Comme sur la Fire TV : plus besoin de taper les accès lettre par lettre à la télécommande.

- **Écran de connexion** : le QR code s'affiche tout seul à droite des champs.
  1. Scannez-le avec l'appareil photo du téléphone. Le téléphone doit être sur le **même Wi-Fi** que la TV.
  2. Tapez ou collez l'adresse du serveur, l'identifiant et le mot de passe, puis « Envoyer à la TV ».
  3. La TV remplit les champs et lance la connexion toute seule.
- **Sans QR code** : sur le téléphone, ouvrez l'adresse affichée sous le QR code (par exemple `http://192.168.1.20:41234/`)
  et tapez le code à 4 chiffres affiché sur la TV.
- **Clés TMDB, OMDb, Trakt et FootAdi** : Réglages → la rubrique concernée → « Depuis mon téléphone (QR code) ».
  Collez la clé sur le téléphone : elle arrive dans le champ et la TV la teste aussitôt.
- Si la connexion est refusée (mot de passe faux…), « Afficher un nouveau QR code » relance une saisie.
- La saisie à la télécommande reste possible à tout moment.

Sécurité : la page est servie **par la TV elle-même**, sur votre réseau local, sans passer par Internet ni par un service
extérieur.
- Elle n'accepte que le QR code (jeton aléatoire) ou le code à 4 chiffres.
- Elle se ferme après l'envoi, au bout de 10 minutes, après 5 essais faux, ou quand vous quittez l'écran.
- Les valeurs saisies ne sont enregistrées dans aucun journal.
- La page est en HTTP simple sur le Wi-Fi de la maison : à utiliser chez vous, pas sur un Wi-Fi public.

## Notes et Trakt — version 2.2.0

### Notes IMDb, Rotten Tomatoes et Metacritic (OMDb)

- Sur la fiche d'un film ou d'une série, une ligne de notes s'ajoute sous l'année et la durée :
  « IMDb 7,8   Rotten Tomatoes 91 %   Metacritic 74 ». Le panneau **Détails** donne aussi le nombre de votes IMDb.
- Sans clé OMDb, rien ne change : la fiche garde la note TMDB.
- **Clé gratuite** :
  1. Sur omdbapi.com, ouvrez « API Key », choisissez **FREE** et donnez votre e-mail.
  2. Cliquez sur le **lien d'activation** reçu par e-mail.
  3. Dans ADI TV : Réglages → **Notes (OMDb)** → « Depuis mon téléphone (QR code) », et collez la clé.
- La formule gratuite permet 1 000 demandes par jour. C'est largement assez : chaque note est gardée 14 jours sur la
  TV. Seul l'identifiant IMDb du titre (ou son titre et son année) est envoyé à OMDb.

### Trakt : Ma liste partout, « vu », suggestions

Trakt (trakt.tv) garde votre liste de films et séries à voir et ce que vous avez regardé, sur tous vos appareils.
Une fois un profil relié à Trakt :
- **Ma liste suit votre liste de suivi Trakt, dans les deux sens.**
  - « + Ma liste » sur la TV ajoute le titre sur Trakt.
  - Un titre ajouté sur Trakt (site, téléphone) arrive dans Ma liste s'il est dans votre abonnement.
  - Un titre retiré d'un côté est retiré de l'autre.
- **Film ou épisode regardé jusqu'au bout = marqué « vu » sur Trakt.** Si la TV est hors ligne, l'information est
  gardée et envoyée plus tard.
- **Accueil** : nouvelle rangée « **Recommandé pour vous sur Trakt** », avec seulement des titres de votre abonnement.
- **Chaque profil relie son propre compte Trakt.**

Mise en place (une seule fois, environ 5 minutes, depuis un ordinateur ou le téléphone) :
1. Créez un compte gratuit sur trakt.tv.
2. Créez l'application ADI TV sur le **portail développeurs de Trakt** :
   1. Allez sur **developer.trakt.tv/apps** (« My Apps ») et connectez-vous avec votre compte Trakt.
   2. Trakt demande d'abord de **relier un compte GitHub** (une seule fois, obligatoire depuis fin 2026). Un compte
      GitHub gratuit suffit. Sans cette étape, aucun bouton de création n'apparaît.
   3. Créez l'application : nom « ADI TV ». Si une Redirect URI est demandée : `urn:ietf:wg:oauth:2.0:oob`.
   4. L'application reste en mode « Development » : c'est suffisant pour un usage personnel.
3. Dans ADI TV : Réglages → **Trakt** → « Depuis mon téléphone (QR code) ». Collez le **Client ID** de l'application,
   puis « Envoyer à la TV ». **Aucun Client Secret n'est demandé** : Trakt ne veut plus qu'il soit stocké sur un
   appareil.
4. « **Connecter ce profil à Trakt** ».
5. La TV affiche un code de 8 caractères et un QR code vers auth.trakt.tv/activate. Sur le téléphone, connectez-vous
   à Trakt, tapez le code et acceptez. La TV le détecte toute seule en quelques secondes.

**Plusieurs comptes Trakt (un par profil)** : une application « Development » n'accepte que son propriétaire et les
personnes qu'il invite (16 au plus). Pour relier le compte Trakt d'un proche, invitez son compte dans l'application
sur developer.trakt.tv/apps avant l'étape 4. Sinon la TV affiche « Trakt refuse la connexion ».

Votre mot de passe Trakt n'est jamais saisi sur la TV. « Déconnecter ce profil » retire l'accès ; Ma liste reste sur
la TV. Les comptes Trakt gratuits ont des limites (taille des listes). Si vous les atteignez, ADI TV affiche
« limite du compte gratuit atteinte ».

#### Nouvelle connexion Trakt — version 2.3.1

Trakt a changé sa façon de connecter les applis (obligatoire au **1er février 2027**). ADI TV 2.3.1 suit déjà les
nouvelles règles :
- la connexion passe par auth.trakt.tv, les données restent sur api.trakt.tv ;
- plus de Client Secret (l'ancien, s'il était enregistré, est effacé au prochain enregistrement du Client ID) ;
- l'accès dure 7 jours et la TV le renouvelle toute seule la veille de la fin ;
- la liste de suivi Trakt est lue en entier, page par page (Trakt n'en renvoie plus que 10 titres par défaut).

**Si vous utilisiez déjà Trakt en 2.2.0** : les anciennes connexions ne peuvent pas être renouvelées avec le nouveau
système. Quand l'accès arrive à sa fin, ADI TV affiche « Connexion Trakt expirée : reconnectez ce profil ». Il suffit
de refaire les étapes 4 et 5. Si votre application avait été créée sur l'ancienne page de Trakt, vérifiez qu'elle
apparaît bien sur developer.trakt.tv/apps ; sinon recréez-la là et enregistrez son nouveau Client ID.

## Multiplex : choisir ses chaînes — version 2.3.0

Les radios de la 2.2.0 sont retirées : le menu du haut revient à 8 icônes.

**Lancer le Multiplex** : sur une chaîne en direct, OK → Options → *Multiplex : 2 chaînes à l'écran*. Un grand écran de
choix s'ouvre par-dessus l'image :
- **à gauche, les catégories**, comme dans En direct :
  - *Rechercher une chaîne* : OK ouvre le clavier de la TV, puis tapez quelques lettres (« rmc », « bein 2 »…) ;
  - **⚽ Matchs en direct** (si FootAdi est configuré) : les chaînes des matchs en cours ou qui commencent dans
    l'heure, avec le score ;
  - Favoris, Canal+ Sport, les familles (Sport France, Info France…), puis toutes les catégories du fournisseur ;
- **à droite, toutes les chaînes** de la catégorie, sans limite. La liste défile quand vous descendez ; CH+ / CH−
  avance de 8 chaînes d'un coup ;
- la chaîne déjà à l'écran est marquée *Autre écran* et ne peut pas être choisie deux fois.

**Pendant le Multiplex** :

| Touche | Effet |
|---|---|
| ◀ ▶ | passe le son (et le grand écran) sur l'autre chaîne |
| ▲ ▼ ou CH+ / CH− | zappe sur l'écran qui a le son, dans sa catégorie |
| OK | menu : *Changer « chaîne 1 »*, *Changer « chaîne 2 »*, *Mettre le son sur…*, *Plein écran*, réalisateur FootAdi, méthode d'affichage, *Quitter* |
| Retour | quitte le Multiplex ; la chaîne qui avait le son continue |

En plein écran (choisi dans le menu, ou par le réalisateur sur un but), OK revient aux deux écrans.

**Défilement** : le panneau d'options du lecteur (langues, sous-titres, minuterie, chaîne…) défile maintenant quand il
est plus haut que l'écran. Avant, les dernières lignes, dont *Multiplex*, pouvaient rester cachées en bas.

## Règle d'affichage

- **Blanc = l'endroit où vous êtes.** L'élément sélectionné est entouré d'un anneau blanc (affiches, boutons). Dans les
  listes, le menu et les puces, il devient une pastille blanche.
- **Turquoise = un état** : l'écran affiché dans le menu, la catégorie choisie, « Dans Ma liste ».
- Marges de 80 px à gauche et à droite : rien n'est coupé par les bords de la TV.

## Écran par écran

**Menu du haut** : les noms (Accueil, Films, Séries, En direct…) sont toujours affichés sous les icônes. L'écran
affiché est en turquoise, la sélection en blanc. **▼ depuis le menu ramène exactement là où vous étiez.**

**Accueil, Films, Séries** : le bloc titre en haut (logo ou titre, année, genre, durée, note, résumé sur 2 lignes)
suit l'affiche sélectionnée et a maintenant **3 boutons** :
- *Regarder* ou *Reprendre* (« Reprendre S1 É3 » pour une série) ;
- *Ma liste* (devient « Dans Ma liste ») ;
- *Bande-annonce*, ou *Fiche* s'il n'y en a pas.

Sur une chaîne favorite ou de sport, ces boutons deviennent : *Regarder*, *Favori*, *Guide TV*.

Navigation dans le bloc titre :
- On atteint les boutons avec **▲ depuis la première rangée**. ◀ ▶ passent d'un bouton à l'autre, ▼ revient sur
  l'affiche de départ.
- Plus bas dans les rangées, les boutons s'effacent et les rangées remontent d'un cran pour montrer plus d'affiches.

**Fiche film / série** :
- Bouton *Regarder*.
- Panneau **Détails** (genre, durée, sortie, note, pays, image 4K / Full HD, son 5.1 quand le fournisseur
  l'indique).
- Sur les séries, un bouton **Épisodes** qui va directement à l'épisode à reprendre.
- Épisodes en panneaux plus lisibles.

**En direct** : trois panneaux (Catégories · Chaînes · Aperçu).
- Sous chaque chaîne, le **programme en cours**.
- L'aperçu montre le logo, l'horaire, la progression et « Ensuite », avec les boutons *Regarder*,
  *Ajouter aux favoris* et *Guide TV*.
- ◀ depuis l'aperçu revient toujours sur la chaîne d'où vous venez.
- **Sénégal (2.3.4)** : RTS (RTS 1, RTS 2…) en premier, puis TFM, SEN TV, Walf TV (Walfadjri), 7TV, puis les
  autres chaînes par ordre alphabétique. Même ordre que sur le Fire TV (0.24.4).

**Guide TV** : textes plus grands, horaires détachés de la première ligne, programme en cours bien visible. Les
durées réelles des programmes sont conservées : un film de 2 h reste plus long qu'un journal de 20 min.

**Lecteur** :
- Les commandes s'affichent en clair : ◀ 10 s · OK Pause · ▶ 10 s · ◀◀ ▶▶ 30 s · ▼ Audio et sous-titres.
  En direct : ▲ ▼ chaîne · OK infos · chaîne précédente.
- La commande s'allume quand vous appuyez.
- Les touches restent celles de la V1 : ◀ ▶ avancent ou reculent toujours de 10 s, sans passer par des boutons.

**Rechercher** :
- **Recherches récentes** (8 au plus, par profil). OK sur l'une la relance et place la sélection sur le premier
  résultat.
- Résultats groupés Films · Séries · Chaînes avec leur nombre.

**Ma liste** :
- Trois groupes, **Films**, **Séries** et **Chaînes**, avec leur nombre et un message quand un groupe est vide.
- Bouton **Retirer des éléments** : OK sur une affiche la retire. *Terminer* ou Retour quitte ce mode.

**Réglages** : deux colonnes.
- À gauche les rubriques (Abonnement, Profils, Lecture, Démarrage, Thème et confort, Affiches TMDB, Notes OMDb,
  Trakt, FootAdi, Multiplex). À droite, la rubrique choisie.
- ▼ change de rubrique sans appuyer sur OK, ▶ entre dans la rubrique, ◀ ou Retour reviennent à la liste.
- Les choix (Thème, Animations, Écran de veille…) sont présentés un par ligne.

**Animations** (Réglages → Thème et confort) :
- **Équilibrées** (par défaut, recommandé sur une TV 2019).
- **Turbo** : aucune animation, si la TV rame.
- **Ultra cinéma** : l'image de fond avance très lentement, et les fondus sont plus longs. Cette option est à essayer
  sur votre TV. Si vous voyez la moindre saccade, revenez à « Équilibrées ».

## Ce que la V2 n'a pas repris du prototype ChatGPT

Ces choix sont faits pour garder la fluidité et la lisibilité :
- les titres en texte à la place des logos ;
- les initiales à la place des photos d'acteurs ;
- les cases de même largeur dans le guide ;
- les flèches qui passent d'un bouton à l'autre dans le lecteur au lieu d'avancer de 10 s ;
- les onglets de Ma liste (trois groupes visibles d'un coup demandent moins d'appuis) ;
- la police Arial ;
- un FootAdi réduit.

## Limites

- Testée dans un navigateur Chromium (1920×1080, processeur ralenti ×6 pour la fluidité), **pas encore sur la
  QE55Q65R** au moment de la livraison. Merci de signaler toute saccade ou tout écran qui ne réagit pas comme décrit.
- **Saisie par QR code** : elle repose sur un petit service intégré à l'appli, qui ouvre la page sur le réseau local.
  Cette technique est utilisée par d'autres applis Samsung. **Elle fonctionne sur la QE55Q65R depuis la 2.3.3**
  (confirmé par Adama le 6 décembre 2026).
  - Si le QR code n'apparaît pas, la TV affiche « La saisie depuis le téléphone n'a pas pu démarrer sur cette TV ».
  - Si le téléphone n'arrive pas à ouvrir la page, vérifiez qu'il est sur le même Wi-Fi que la TV (pas en 4G/5G).
  - Dans ces deux cas, la saisie à la télécommande fonctionne comme avant. Merci de signaler ce que vous voyez.
  - **2.3.2** : retour d'Adama sur la QE55Q65R : « n'a pas pu démarrer » sur TMDB, FootAdi, etc. Le service répond
    maintenant par deux chemins : la messagerie Tizen et un petit port de contrôle sur la TV elle-même (127.0.0.1:47123,
    protégé par une clé aléatoire, comme le fait TizenBrew). Si un lancement est refusé, l'appli réessaie une fois.
    En cas d'échec, une ligne « **Détail technique** » dit où ça bloque. Exemples : lancement refusé par la TV (avec
    le message exact), service démarré mais réponse perdue, ou aucune trace de démarrage. **Envoyez une photo de
    cette ligne** : elle permet de corriger la vraie cause.
  - **2.3.3** : grâce à cette ligne, cause trouvée sur la QE55Q65R : « lancement du service refusé (InvalidValuesError :
    Invalid AppControlData value, associated with key: ip) ». L'appli envoyait au service l'adresse IP de la TV, et
    cette adresse était vide. La TV refuse toute valeur vide et ne lançait donc pas le service. L'adresse n'est plus
    envoyée quand elle est inconnue : le service la trouve lui-même. L'appli essaie aussi de la lire par les réglages
    réseau de la TV. **Confirmé sur la QE55Q65R : « Ça marche ».**
- **Multiplex 2.3.0** : choix, recherche, zapping et menu testés dans le navigateur avec 126 chaînes simulées ; la
  méthode « image composée par le PC » testée avec ADI TV Web. Pas encore essayé sur la QE55Q65R.
- **Notes OMDb et Trakt (2.2.0, connexion Trakt 2.3.1)** : testés avec des copies simulées des services OMDb et
  Trakt, écrites d'après la documentation officielle de Trakt (l'environnement de développement ne peut pas joindre
  les vrais services). **Pas encore essayé avec les vrais services ni sur la QE55Q65R**. Merci de signaler une note
  absente ou un souci de connexion Trakt.
- Fire TV et ADI TV Web restent en V1 pour l'instant. Une fois la V2 validée sur la Samsung, les mêmes changements
  pourront y être portés.
