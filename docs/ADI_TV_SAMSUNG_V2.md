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
- **Clés TMDB et FootAdi** : Réglages → Affiches (TMDB) ou FootAdi → « Depuis mon téléphone (QR code) ». Collez la clé
  sur le téléphone : elle arrive dans le champ et la TV la teste aussitôt.
- Si la connexion est refusée (mot de passe faux…), « Afficher un nouveau QR code » relance une saisie.
- La saisie à la télécommande reste possible à tout moment.

Sécurité : la page est servie **par la TV elle-même**, sur votre réseau local, sans passer par Internet ni par un service
extérieur.
- Elle n'accepte que le QR code (jeton aléatoire) ou le code à 4 chiffres.
- Elle se ferme après l'envoi, au bout de 10 minutes, après 5 essais faux, ou quand vous quittez l'écran.
- Les valeurs saisies ne sont enregistrées dans aucun journal.
- La page est en HTTP simple sur le Wi-Fi de la maison : à utiliser chez vous, pas sur un Wi-Fi public.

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
- À gauche les rubriques (Abonnement, Profils, Lecture, Démarrage, Thème et confort, Affiches TMDB, FootAdi,
  Multiplex). À droite, la rubrique choisie.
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
  Cette technique est utilisée par d'autres applis Samsung, mais elle n'a **pas encore été essayée sur la QE55Q65R**.
  - Si le QR code n'apparaît pas, la TV affiche « La saisie depuis le téléphone n'a pas pu démarrer sur cette TV ».
  - Si le téléphone n'arrive pas à ouvrir la page, vérifiez qu'il est sur le même Wi-Fi que la TV (pas en 4G/5G).
  - Dans ces deux cas, la saisie à la télécommande fonctionne comme avant. Merci de signaler ce que vous voyez.
- Fire TV et ADI TV Web restent en V1 pour l'instant. Une fois la V2 validée sur la Samsung, les mêmes changements
  pourront y être portés.
