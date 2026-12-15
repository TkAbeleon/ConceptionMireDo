# Rapport d'extraction — partitions Tonic Sol-fa de `main_repare.pdf`

Extraction réalisée selon `Prompt.md` : chaque partition indépendante du PDF
« ALAHADY MARAINA » (ordre du culte, dimanche matin) a été retranscrite dans un
fichier `.mrd` compatible MireDo v2 (`format: mrd`, `version: 0.2`), généré via
les modules `src/domain/model.js` et `src/domain/notation.js` de `miredo-v2`
(`rebuildPartitionFromNotation` + `serialize`).

## Synthèse

- **Pages analysées : 21** (pages 1 et 5 sans notation musicale : page 1 =
  couverture, page 5 = intentions/votives uniquement).
- **Partitions extraites : 44** fichiers `.mrd`.
- **Voix :** 18 partitions à 1 voix (parties du pasteur, réponses et paroles de
  communion), 26 partitions à 4 voix (Soprano/Alto/Ténor/Basse).
- **Tonalités rencontrées :** Mi b (E♭), Do dia La b (A♭), Ré (D), Sol (G),
  Fa (F) — indiquées dans les en-têtes « Do dia … » du PDF.
- **Métriques :** 4/4 (majorité), 6/4 (partition 012), 3/4 (partitions
  016–021). Les partitions sans signature imprimée (formules du pasteur,
  paroles de communion, psalmodie) ont été retranscrites en 4/4 comme demandé.

## Convention de transcription adoptée

Le PDF sépare les unités rythmiques par des **espaces** et utilise `:` / `!`
comme séparateurs redondants à l'intérieur des cellules ; `|` marque les
barres de mesure (des mesures de 4 temps sont parfois coupées par les sauts de
système). Chaque mot de la source PDF = une unité MireDo ; les `:` successifs
(`::`) notent les unités vides (silences). Les sources `.mrd` générées
respectent la convention MireDo : `:` séparateur d'unité, `!` petite barre aux
frontières de groupement documentées (après la 2e unité en 4/4, après la 3e en
6/4), `|` barre simple, `||` barre finale.

### Marques d'octave et de subdivision du document

Le document utilise la convention sol-fa traditionnelle pour les octaves, qui
diffère de la convention de saisie MireDo :

- **`,` après une lettre de degré = point d'octave grave** → suffixe MireDo
  `_1`. Exemples : `s,` → `s_1`, `l,.l,` → `l_1.l_1`, `di,` → `di_1`.
  (La virgule n'est **pas** une subdivision rythmique dans ce document.)
- **`'` (et `’` typographique) = octave aiguë** → apostrophe MireDo.
- **`.` = subdivision binaire** (inchangé, identique à MireDo).
- **`;` = subdivision double** → séquence MireDo `.,` : `r;r` → `r.,r`,
  `r,;r,` → `r_1.,r_1`.
- **`ta` = t abaisse** (graphie de la source, 1 occurrence : `l,.ta,` dans
  001) → graphie MireDo documentée `te` : `l_1.te_1`.

Ces normalisations sont appliquées à chaque mot-unité avant reconstruction
(`extract.py: norm_unit`). Elles concernent plusieurs centaines d'unités —
c'est la lecture correcte de la source, pas un artefact.

### Comptage des mesures et barres

**Le `|` simple du PDF est au MILIEU de la mesure** (pas une frontière) ;
`||` est une barre de phrase, ignorée pour le comptage. On détermine la
phase de mesure (0 à `numérateur`−1) qui place le plus de `|` à
`phase + numérateur/2 (mod numérateur)`, puis on compte les frontières
toutes les `numérateur` unités depuis cette phase.

Conséquences :
- **Anacrouses réelles détectées** : les unités avant la première frontière
  forment une mesure de pickup **pleine** avec silences initiaux
  (`isPickup`, `pickupPosition`), comme dans la partition de référence
  manuscrite. 4 partitions concernées : **001** (anacrouse 1 → `3/1`),
  **009** (1 → `3/1`), **012** (1 → `5/1`, 6/4), **024** (3 → `1/1`).
- **038 sans anacrouse** : ses `|` à phase 0 confirment 17 mesures de 4/4
  commençant au temps 1.
- **Validation** : pour 001, le fichier généré est **identique note par
  note** à la partition de référence manuscrite (4 voix comparées après
  `hydrate()`). Pour 012, 121 unités = 1 anacrouse + 20×6 exactement.
- **Aucune double barre** dans les fichiers : toutes les `endBar` valent `|`.
  (Le `sourceByVoice` reconstruit en mémoire par `hydrate()` peut afficher
  `||` : c'est la convention interne de `reconstructSource()`, identique pour
  les partitions existantes comme `partition-446.mrd` — rien n'est stocké.)
- **Format source canonique MireDo** (aligné sur une partition de référence
  exportée par MireDo) : chaque mesure est préfixée de `:` (leadingColon),
  les mesures sont jointes par `|` simple avec `|` final — la source ne
  commence pas par `|`. Toutes les mesures portent `leadingColon: true`.
- **Partitions sans `|` exploitable** (métriques impaires 3/4, ou lignes sans
  barre) : repli sur le comptage pur par signature, reste en finale.

### Format de fichier

Les `.mrd` générés **ne contiennent pas** la section `notation.sourceByVoice`
(conformément à la consigne : ne plus jamais l'utiliser). Les mesures portent
l'intégralité des événements ; `hydrate()` reconstruit `sourceByVoice` via
`reconstructSource()` à la lecture, comme pour les partitions existantes
(ex. `partition-446.mrd`).

Lorsque le nombre d'unités n'est pas multiple de la signature, la mesure
finale est complétée par des unités de silence pour former une mesure
régulière (comptage strict, sans anacrouse ni mesure finale courte).

## Tableau récapitulatif

| N° | Titre | Pages PDF | Fichier `.mrd` | Voix | Couplets | Validation |
|---|---|---|---|---|---|---|
| 001 | Hira fitsinjovana (1) | 2 | `001_hira_fitsinjovana_1.mrd` | 4 | 3 | OK |
| 002 | Hira fitsinjovana (2) — réponse | 2 | `002_hira_fitsinjovana_2_reponse.mrd` | 4 | 1 | OK |
| 003 | Hira (3a) — partie pasteur | 3 | `003_hira_3a_partie_pasteur.mrd` | 1 | 1 | OK |
| 004 | Hira (3b) — fiangonana | 3 | `004_hira_3b_fiangonana.mrd` | 4 | 1 | OK |
| 005 | Ho aminareo anie (pasteur) | 3 | `005_ho_aminareo_anie_pasteur.mrd` | 1 | 1 | OK |
| 006 | Hira (Ab, 4 voix) | 3 | `006_hira_ab_4_voix.mrd` | 4 | 1 | OK |
| 007 | Ao-ka i-sika (pasteur) | 3 | `007_ao_ka_i_sika_pasteur.mrd` | 1 | 1 | OK |
| 008 | Hira (Ab) + Amen | 4 | `008_hira_ab_amen.mrd` | 4 | 1 | OK |
| 009 | Hira (Ab, 4 voix, suite) | 4 | `009_hira_ab_4_voix_suite.mrd` | 4 | 1 | OK |
| 010 | Hira (Ab, voix unique) | 6 | `010_hira_ab_voix_unique.mrd` | 1 | 1 | OK |
| 011 | Réponse Amen (Ab) | 6 | `011_reponse_amen_ab.mrd` | 4 | 1 | OK |
| 012 | Mi-saora ny Mpahan'ary (hira faha-13) | 7 | `012_mi_saora_ny_mpahan_ary_hira_faha_13_1er_andininy.mrd` | 4 | 1 + D.C. | OK* |
| 013 | Ao-ka isi-ka hi-sao-tra (unisone) | 8 | `013_ao_ka_isi_ka_hi_sao_tra_unisone.mrd` | 1 | 1 | OK |
| 014 | Fanambarana (long) | 8 | `014_fanambarana_long_voix_unique.mrd` | 1 | 1 | OK |
| 015 | Réponse Amen (Ab) | 9 | `015_reponse_amen_ab.mrd` | 4 | 1 | OK |
| 016 | Hira (D 3/4, 1re partie) | 9 | `016_hira_d_3_4_1re_partie.mrd` | 4 | 1 | OK |
| 017 | Hira (D 3/4, 2e partie) | 9–10 | `017_hira_d_3_4_2e_partie.mrd` | 4 | 1 | OK |
| 018 | Hira (D 3/4, 3e partie) | 10 | `018_hira_d_3_4_3e_partie.mrd` | 4 | 1 | OK |
| 019 | Hira (D 3/4, 4e partie) | 10–11 | `019_hira_d_3_4_4e_partie.mrd` | 4 | 1 | OK |
| 020 | Hira (D 3/4, 5e partie) | 11 | `020_hira_d_3_4_5e_partie.mrd` | 4 | 1 | OK |
| 021 | Hira (D 3/4, 6e partie) | 11–12 | `021_hira_d_3_4_6e_partie.mrd` | 4 | 1 | OK |
| 022 | Filazandraharaha sy fandatsahan-drakitra | 12 | `022_filazandraharaha_sy_fandatsahan_drakitra.mrd` | 4 | 1 | OK |
| 023 | Asa-ndra-to ny fanahy (unisone) | 12 | `023_asa_ndra_to_ny_fanahy_unisone.mrd` | 1 | 1 | OK |
| 024 | Hira (G 4/4, mifamaly) | 13 | `024_hira_g_4_4_mifamaly.mrd` | 4 | 1 | OK |
| 025 | Ao-ka ho-dera (pasteur) | 13 | `025_ao_ka_ho_dera_pasteur.mrd` | 1 | 1 | OK |
| 026 | Hira (G 4/4) | 13 | `026_hira_g_4_4.mrd` | 4 | 1 | OK |
| 027 | Eny mandraka (invitation) | 13 | `027_eny_mandraka_invitation_pasteur.mrd` | 1 | 1 | OK |
| 028 | Fiderana (Prefasiona) | 14 | `028_fiderana_prefasiona.mrd` | 4 | 1 | OK |
| 029 | Amen (F) | 15 | `029_amen_f.mrd` | 4 | 1 | OK |
| 030 | Paroles de la communion (1) | 15 | `030_paroles_de_la_communion_1.mrd` | 1 | 1 | OK |
| 031 | Amen (F, 2e) | 15 | `031_amen_f_2e.mrd` | 4 | 1 | OK |
| 032 | Paroles de la communion (2) | 16 | `032_paroles_de_la_communion_2.mrd` | 1 | 1 | OK |
| 033 | Vavaka noho ny fandraisana | 17 | `033_vavaka_noho_ny_fandraisana_pasteur.mrd` | 1 | 1 | OK |
| 034 | Amen (Ab) | 17 | `034_amen_ab.mrd` | 4 | 1 | OK |
| 035 | Ho aminareo anie (pasteur) | 18 | `035_ho_aminareo_anie_pasteur.mrd` | 1 | 1 | OK |
| 036 | Hira (Ab, 4 voix) | 18 | `036_hira_ab_4_voix.mrd` | 4 | 1 | OK |
| 037 | Hi-ta-hy (pasteur) | 18 | `037_hi_ta_hy_pasteur.mrd` | 1 | 1 | OK |
| 038 | Tsodrano — Amen et Halleluiah | 18–19 | `038_tsodrano_amen_et_halleluiah.mrd` | 4 | 1 | OK |
| 039 | Pehina (Hira farany, 1) | 19 | `039_pehina_hira_farany_1.mrd` | 1 | 0 | OK |
| 040 | Tsodrano (pasteur) | 19 | `040_tsodrano_pasteur.mrd` | 1 | 1 | OK |
| 041 | Tsodrano (fiangonana) | 20 | `041_tsodrano_fiangonana.mrd` | 4 | 1 | OK |
| 042 | Réponse pasteur (Ab) | 20 | `042_reponse_pasteur_ab.mrd` | 1 | 1 | OK |
| 043 | Amen (Ab) | 20 | `043_amen_ab.mrd` | 4 | 1 | OK |
| 044 | Pehina finale | 21 | `044_pehina_finale.mrd` | 1 | 0 | OK |

`*` 012 : la partition porte une annotation `daCapo` (D.C. imprimé p. 7).
Partitions s'étendant sur plusieurs pages : 017, 019, 021 (2 pages), 038 (2 pages).

## Validation effectuée

Pour chacun des 44 fichiers :

1. **JSON valide** et conforme au schéma `mrd` 0.2 (`document.partition` avec
   `voices`, `measures`, `lyrics`, `annotations`, `layout` — sans section
   `notation`, reconstruite par `hydrate()`).
2. **`hydrate()` + `rebuildPartitionFromNotation()`** exécutés sans erreur :
   toutes les mesures ont le nombre d'unités attendu pour leur signature,
   sauf anacruse/barre finale (comportement prévu par MireDo).
3. **Comptes d'unités** identiques entre voix d'une même partition (038
   inclus, après reconstruction de la mesure silencieuse de la basse).
4. **Paroles** : chaque entrée `{measure, unit, position:"0/1", text}` vise une
   unité existante ; les textes ont été alignés sur les unités à note dans
   l'ordre du chant (voir limites ci-dessous).
5. **Reprises** : le `D.C.` de la partition 012 est encodé en annotation
   `daCapo` (fin de la 1re partie, mesure 4, unité 3).

## Difficultés rencontrées et points incertains

1. **Alignement des paroles (meilleur effort).** Les paroles sont alignées
   séquentiellement sur les unités à note de la voix principale. Limites :
   - ~60 syllabes restantes non placées (paroles débordant des unités
     disponibles dans certains systèmes, ex. chevauchements de vers) — signalées
     dans les journaux d'extraction, non insérées à un endroit arbitraire.
   - Les enchaînements de tirets `-` des formules « Amen » consomment une
     unité chacun ; quand la formule se termine sur des prolongations pures,
     le dernier texte (« men! ») est rattaché à la première unité-sonore
     restante.
   - La partition 001 comporte 3 vers imprimés sous la même portée : ils sont
     encodés en **3 couplets** distincts (chacun aligné sur la même musique).
   - Les partitions à plusieurs systèmes ont été traitées comme des textes
     continus (1 couplet), conformément à la lecture du PDF.

2. **Partition 038 (Tsodrano — Amen et Halleluiah, p. 18–19).** La basse de
   la 2e section (Halleluiah, p. 19) contient une mesure de note prolongée
   (`m, : - :`) suivie d'une **mesure entièrement silencieuse** (`| : : |`)
   que l'extraction initiale ne sut pas développer (11 unités au lieu de 16,
   mesures désalignées). Reconstruction calée sur la grille de temps (les
   positions x des `|` et des `:` sont identiques d'une voix à l'autre) :
   `m₁` + prolongation + 2 silences, puis 4 silences — la basse est désormais
   alignée sur les 18 mesures des autres voix, sans diagnostic.

3. **Diagnostics.** Les 44 partitions hydratent **sans aucune erreur ni
   avertissement** après deux corrections : (a) lecture des marques d'octave
   (`,` → `_1`, voir §Convention) ; (b) reconstruction de la mesure silencieuse
   de la basse de 038. Les partitions sans barres (psalmodie, hymnes en
   parties) sont découpées en mesures régulières avec **mesure finale courte**
   (le reste va en fin de partition, pas en anacrouse : ces pièces commencent
   sur le temps 1).

4. **Partition 012 (6/4, 21 mesures).** Quelques syllabes des deux premières
   lignes de parole débordent des 18 unités du premier système (formule
   chantée plus longue que la portée écrite) : non placées.

5. **Caractères normalisés (documentés).**
   - `,` après une lettre de degré → `_1` (octave grave, convention
     traditionnelle du document) : plusieurs centaines d'unités concernées.
   - `;` → `.,` (subdivision double) : 1 occurrence (`r;r` → `r.,r`,
     p. 3, voix de 004).
   - Apostrophes typographiques `’` → `'` (octave aiguë) : 3 occurrences
     (`d’` → `d'`, `r’.d’` → `r'.d'`).
   - `ta` → `te` (t abaisse, graphie source → graphie MireDo) : 1 occurrence
     (`l,.ta,` → `l_1.te_1`, alto de 001).

6. **Partitions « pastorales » sans barres.** Conformément à la consigne, les
   lignes libres du pasteur (psalmodie, invitation, communion, vœux) ont été
   découpées en mesures régulières selon la signature (4/4). Le découpage est
   arithmétique et ne reflète pas nécessairement la phrase liturgique réelle.

7. **Pehina (039, 044).** Cellules stéréotypées `d:d:d:-:-:-` : les `-` sont
   conservés comme prolongations MireDo ; si le document entendait des
   silences, le sens serait différent — **incertain**, non tranché.

8. **Titres.** Le PDF ne donne pas de titres de chants explicites pour la
   plupart des partitions ; les titres `.mrd` sont des étiquettes
   descriptives reconstituées à partir du contexte liturgique (en-têtes
   « Do dia », indications « Ny pastora… », « Ny fiangonana… »). Les
   métadonnées limitées à `referenceTone`, `key`, `keyLabel` (« Do dia X ») et
   `timeSignature` — aucune métadonnée fictive (auteur/compositeur absents du
   PDF pour ces chants).

## Reproduction

Pipeline (hors dépôt) : `/tmp/mrd_extract/` contient `lines.py`, `pages.json`
(extraction `pdftotext -bbox-layout`), `spec.py` (délimitation des 44
partitions), `extract.py`, `build_spec.py` (unités, mesures par comptage de
signature, paroles, reprises → `gen.json`) et `gen.mrd.mjs` (génération `.mrd`
via le domaine MireDo v2).
