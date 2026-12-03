ÉDITEUR DE PARTITION MIREDO — VERSION COMPLÈTE
==============================================

RÔLE
----
Version complète et éditée du « générateur de tableaux rythmiques ». L'outil devient
un véritable éditeur de partition Tonic Sol-fa : saisie multi-voix dans une grille
à colonnes fixes, application des règles musicales validées du dépôt ConceptionMireDo,
aperçu au rendu des partitions réelles (style des recueils FFPM) et enregistrement au
format de travail JSON MireDo (extension .mrd, modèle objet du document
« 04 - Architecture/Format de fichier MireDo/06 - Modèle objet JSON MireDo »).

Le générateur initial reste disponible dans l'historique du dépôt ; le présent dossier
peut le remplacer ou cohabiter avec lui.

FICHIERS
--------
- index.html      : structure de la page (panneaux, grille, aperçu, aide).
- style.css       : présentation, grille d'édition, rendu de partition et impression.
- script.js       : interface (état, mesures, voix, paroles, diagnostics, fichiers).
- miredo.js       : moteur sans DOM — graphies, codes ℤ, rythme, modèle, export/import, rendu.
- exemple-446.js  : partition réelle n°446 (recueil FFPM) encodée selon le modèle objet.
- exemples/partition-446.mrd : le même exemple en fichier .mrd (test d'ouverture).
- tests/notation.test.mjs et tests/notation-extra.test.mjs : 162 vérifications du moteur
  (règles documentées, codes ℤ, aller-retour d'enregistrement, formats v1 et 446).
  Exécution depuis ce dossier : node tests/notation.test.mjs && node tests/notation-extra.test.mjs

UTILISATION
-----------
1. Ouvrir index.html dans Firefox, Chrome ou un navigateur récent (aucun serveur requis).
2. L'exemple 446 se charge au premier lancement ; « Nouvelle partition » démarre une page vide.
3. Régler les métadonnées : titre, numéro, auteurs, mètre poétique, référence tonale
   (« Do dia Ab »), tempo, graphie de saisie et rendu des octaves.
4. Ajouter des mesures (signature au choix : 2/4 … 9/8) et organiser les voix (SATB par défaut,
   noms et références de portée libres : 0 = clé de Sol, -1 = clé de Fa).
5. Saisir les unités Sol-fa dans la grille : Tab = unité suivante, Entrée = voix suivante.
6. Options de mesure : anacrouse (mesure commençant au milieu), nombre d'unités présentes
   (mesure incomplète), double barre, fin de système. Cliquer un séparateur de la grille
   bascule deux-points « : » / petite barre « | » (disposition choisie).
7. Saisir les paroles par système et, si besoin, les changements de tonalité (mesure + tonalité).
8. Vérifier le panneau « Contrôles » (erreurs et avertissements), contrôler l'aperçu,
   puis « Enregistrer (.mrd) » ou « Imprimer / PDF ». Un brouillon est conservé dans le
   navigateur et restauré à la réouverture.
9. « Ouvrir un .mrd / .json » accepte : les fichiers de cet éditeur, le format de travail du
   prototype miredo-v1 (source par voix) et la forme objet de la partition 446.

RÈGLES IMPLÉMENTÉES (VALIDÉES DANS LE DÉPÔT)
--------------------------------------------
Hauteur — « 02 - Notation Tonic Sol-fa »
- Degrés d r m f s l t (d = 0) ; interprétation relative à la référence tonale déclarée.
- Altérations : forme ascendante « i » (+1 demi-ton) et formes descendantes a/e/o (-1),
  pour chaque degré : di / da de do, ri / ra re ro, mi / ma me mo, fi / fa fe fo,
  si / sa se so, li / la le lo, ti / ta te to. Toutes les formes valides sont acceptées,
  y compris les rares ; les formes courantes sont citées dans l'aide de la grille.
- Aucune normalisation enharmonique : mi et f peuvent partager une hauteur sans jamais
  être réécrits l'un dans l'autre. La graphie saisie est conservée (champ source par unité
  et champ « graphy » par événement).
- Octaves : suffixes numériques d1, d_1, s_2 (saisie et données recommandées) et graphie
  traditionnelle d', d'', d, (acceptée en saisie ; rendu possible dans les deux styles).
- Codes d'événement sur l'axe ℤ (06 - Échelle numérique) : coordonnée chromatique directe
  pour les valeurs >= 0 ; décalage de -2 pour les hauteurs graves (<= -3) ; -1 = silence ;
  -2 = prolongation. Exemples vérifiés : d 0, di 1, r 2, m 4, f 5, fi 6, s 7, l 9, te 10,
  t 11, d1 12, t_1 -3, s_1 -7, m_1 -10, d_1 -14.
- Référence tonale : lettres latines A-G avec b / # dans l'étiquette ; le compositeur garde
  la liberté de la gamme et du mode ; aucune correction ni déduction automatique.

Rythme — « 05 - Rythme et durée »
- Mesures délimitées par la barre ; unités natives séparées par « : » ; regroupements
  indiqués par « ! » rendu comme petite barre verticale propre à la mesure.
- Dispositions habituelles intégrées : 4/4 petite barre après la 2e unité ; 6/4 et 6/8
  après la 3e ; 9/8 après les 3e et 6e ; aucune en 2/4, 3/4, 5/4, 7/4, 3/8.
  La signature et la disposition restent deux notions distinctes : chaque séparateur
  reste modifiable par clic dans la grille.
- Division binaire explicite : « . » avance d'une moitié, « , » d'un quart, l'espace
  ramène au début de la seconde moitié. Exemples vérifiés : d.d (deux moitiés),
  d.,d (moitié, silence, quart), d,d .d ,d (quatre quarts), d,-.d (quart, prolongation
  d'une moitié, quart), d,.d (notes aux 1re et 4e subdivisions), .d (contretemps),
  s.-,f. Le dénominateur commun de chaque unité est conservé (0/3 n'est pas réduit en 0/1).
- Répartition implicite : sans signe de division, l'unité se partage également entre
  notes et prolongations (dd = 1/2 ; ddd = trois tiers, lecture triolet ; d-d = 2/3 + 1/3 ;
  dd- = 1/3 + 2/3 ; ddddd = cinq cinquièmes). Aucun silence ne peut s'y insérer.
- Silences : portions vides délimitées par une division explicite ; aucun symbole
  autonome de silence n'est ajouté (le rendu laisse l'espace vide).
- Sextolet : forme documentée « ,,.,, » — six positions égales (ex. d,d,d.d,d,d) ;
  la courbe de groupement couvre le groupe complet.
- Prolongation « - » : prolonge la note précédente, y compris à travers « : », la petite
  barre et les barres de mesure ; une prolongation sans note précédente est signalée.
- Anacrouses et mesures incomplètes : une mesure peut commencer au milieu (séparateur
  « : » conservé en tête de système) ou se terminer avant la fin de la mesure ; le
  regroupement de deux segments d'une même mesure est contrôlé (2 + 1 = 3 en 3/4,
  cas des partitions FFPM comme la 445).
- Doubles barres facultatives (fin de phrase, changement de tonalité) ; barre finale à
  la fin de la partition ; la double barre « prolongation de mesure » des recueils FFPM
  est prise en charge par la combinaison mesure incomplète + anacrouse.
- Transition de tonalité : indication entre parenthèses avant la note écrite dans la
  nouvelle tonalité, ex. (m)l — rendue en petit, jamais comptée comme note jouée.

Voix, portées et mise en page — « 06 - Voix et portées »
- Structure SATB par défaut, personnalisable (nombre de voix libre, noms libres,
  référence de portée numérique par voix : 0 = Sol, -1 = Fa).
- Barres de mesure communes traversant toutes les portées ; crochet affiché par défaut,
  masquable ; séparation visuelle du couple A / T.
- Début de système : séparateur « : » conservé pour une anacrouse ; fermeture de chaque
  système par une barre ; la barre de fermeture ne remplace pas le séparateur suivant.
- Retours à la ligne par système (case « fin de système » par mesure).

Fichier — « 04 - Architecture/Format de fichier MireDo »
- Export .mrd : document.format « mrd », version « 0.1 », partition avec métadonnées,
  voix, mesures communes (index 1..n), unités, sous-unités positionnées par fractions
  exactes (« 0/4 », « 1/2 », « 2/3 »… jamais de flottants), événements codés sur ℤ,
  paroles, annotations (tempo, changements de tonalité) et couche layout séparée.
- Séparation des couches respectée : cœur musical / informations fonctionnelles /
  rendu visuel ; les variantes de lecture restent des métadonnées (variant, scope).
- Conservation : source textuelle par voix (compatibilité prototype miredo-v1,
  notation.sourceByVoice), source par unité et graphie d'origine par événement ;
  une ouverture puis un enregistrement sans modification ne réécrit aucune graphie.
- Import : fichiers de cet éditeur, forme objet du document 06 / partition-446
  (voices[].units[].subunits[]), format de travail v1 (notation.sourceByVoice,
  y compris mesures vides) ; les silences null du format v1 sont reconnus.

CONVENTIONS PROPRE À L'ÉDITEUR (PROVISOIRES, CLAIREMENT IDENTIFIÉES)
-------------------------------------------------------------------
- Mélisme : une suite de notes entre crochets [m s] est soulignée dans le rendu.
  Convention reprise du prototype v1 ; elle porte sur les notes et ne change ni la
  hauteur ni la durée.
- Unité entièrement vide = silence d'unité entière (pratique nécessaire à l'édition,
  signalée par une info-bulle ; aucune syntaxe Sol-fa n'est inventée pour autant).
- Graphie de saisie « numérique » ou « traditionnelle » : ce choix résout l'ambiguïté
  de la virgule (octave accolée à la note ou signe de division). La saisie numérique
  (d1, d_1) est celle que la conception MireDo recommande.
- Le panneau « Contrôles » signale les cas non documentés (ex. unité saturée, éléments
  consécutifs sans signe) sans leur inventer de règle.

NON PRIS EN CHARGE DANS CETTE VERSION (À CONCEVOIR DANS LE DÉPÔT)
-----------------------------------------------------------------
- Syntaxe de saisie des divisions non documentées par la notation Sol-fa (le modèle
  interne accepte toute division en N ; l'éditeur n'expose pas encore de saisie dédiée).
- Nuances, articulations, ornements, notes de grâce, reprises D.C. / D.S. / Fine / Coda
  (les blocs annotations correspondants sont réservés dans l'export).
- Accords en lettres latines, accords Sol-fa relatifs et degrés harmoniques.
- Sauts de page manuels, paroles propres à chaque voix et couplets multiples éditables
  (les données importées de ces blocs sont conservées telles quelles).
- Équivalences enharmoniques aux limites d'octave : calcul possible via les codes ℤ,
  représentation détaillée encore à préciser dans la conception.

VÉRIFICATION CONTRE LA PARTITION RÉELLE
---------------------------------------
L'exemple intégré est la partition n°446 « Atolotro anao ny tenako, ry Raiko »
(01 - Vision/PDF/446.pdf) : 20 segments, 4 voix, anacrouses, mesures partagées,
modulations Do dia Eb / Do dia Ab avec notes de transition, mélismes du système 4
et rythmes pointés. Le rendu obtenu reprend la structure des systèmes, les séparateurs,
les badges de tonalité et les paroles de la partition imprimée. Les tests automatisés
comparent les codes ℤ de chaque voix avant et après un aller-retour d'enregistrement.
