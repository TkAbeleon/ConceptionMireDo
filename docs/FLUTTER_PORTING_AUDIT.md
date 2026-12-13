# Audit de portage de MireDo v2 vers Flutter

> Document obligatoire produit **avant** toute implémentation Flutter.
> Branche : `feat/flutter-multiplatform` (créée depuis `origin/main`, commit `5621f4d`).
> Date : 2026-12-13.
> Référence fonctionnelle : `miredo-v2/` (JavaScript, inchangé).

---

## 0. Périmètre réel de l'audit (transparence)

### Lu intégralement

| Fichier | Rôle vérifié |
|---|---|
| `miredo-v2/src/domain/pitch.js` | Table chromatique, parseur de hauteur, codes d'événement, rendu typographique |
| `miredo-v2/src/domain/notation.js` | Parseur Tonic Sol-fa, sous-divisions, reprise de source, reconstruction du modèle |
| `miredo-v2/src/domain/model.js` | Modèle, paroles, reprises, sérialisation `serialize`/`hydrate`, migration 0.1→0.2 |
| `miredo-v2/src/domain/timeline.js` | Chronologie audible, tempo, anacrouses, segments de reprise, répétition par couplet |
| `miredo-v2/src/domain/lyrics-layout.js` | Dispositions de paroles (commune / groupes / partielle / indépendante) |
| `miredo-v2/src/services/json-files.js` | Ouverture/enregistrement JSON, brouillon local |
| `miredo-v2/src/services/player.js` | **Partiel** : lignes 1-120 (état, `currentBeat`, `state`) + constantes ; scheduling lu via tests |
| `miredo-v2/src/ui/render.js` | **Partiel** : `renderScore`, `unitContentEm`, `unitClipWindow`, `visibleUnitTokens` (l. 90-210) |
| `miredo-v2/src/app.js` | **Partiel** : navigation clavier et commit de cellule (l. 560-660) |
| `miredo-v2/partition-446.mrd` | Structure complète analysée par script |
| `02 - Notation Tonic Sol-fa/01, 02, 03, 04, 05 (hauteurs), 05 (rythme), 06 (événements), 07 (reprises)` | Règles musicales |
| `04 - Architecture/…/05 - Compréhension du format de travail.md` | Principes du conteneur JSON |
| `04 - Architecture/…/08 - Analyse de la partition reelle 446.md` | Cas réel 446 |

### Lu partiellement (non exhaustif)

- `ui/ribbon.js`, `reprise-ui.js`, `lyric-navigation.js`, `viewer/viewer.js`, `viewer-ui.js` : exports et comportements couverts par les tests seulement.
- `04 - Architecture/…/06 - Modèle objet JSON MireDo.md` : plan et sections 1-9 survolées ; §10 (annotations) non lue ligne à ligne.
- `04 - Architecture/…/05 - Organisation temporelle du contenu musical.md` : hiérarchie connue par le code, lecture intégrale non faite.

### Non lu

`02 - …/06 - Voix et portées.md`, `08 - Catalogue…`, `09 - Matrice…`, `08 - Degrés et symboles d'accords.md`, `01 - Vision/`, `03 - Suivi de conception/`, `04 - Architecture/…/01, 02, 03, 04`, `07 - Exemple de rendu JSON/`, `miredo-v1/`, `generateur-tableaux-rythmiques/`, `99 - Archives/`. Ces ensembles ne sont pas nécessaires au noyau musical ; ils restent à exploiter pour l'éditeur avancé et ne doivent pas être considérés comme analysés.

---

## 1. Cartographie des modules de `miredo-v2/`

```text
miredo-v2/
├── index.html / styles/main.css      UI de l'éditeur (DOM + CSS grid)
├── viewer.html                       Hôte du visualiseur autonome
├── src/app.js (1125 l.)              Contrôleur : état, sélection, saisie, ruban, lecteur
├── src/domain/
│   ├── pitch.js (115 l.)             Hauteurs : degrés, altérations, octaves, codes, formatage
│   ├── notation.js (613 l.)          Source Tonic Sol-fa ↔ unités/slots/événements
│   ├── model.js (789 l.)             Partition, mesures, voix, paroles, reprises, .mrd
│   ├── timeline.js (514 l.)         Chronologie audible, tempo, reprises, répétitions
│   └── lyrics-layout.js (193 l.)    Groupes de voix et lignes de paroles
├── src/services/
│   ├── player.js (330 l.)            Web Audio : scheduling, timbres, transport
│   └── json-files.js (69 l.)         File System Access API + fallback téléchargement
├── src/ui/
│   ├── render.js (822 l.)            Rendu HTML/CSS de la partition
│   ├── ribbon.js (63 l.)             Onglets du ruban
│   ├── reprise-ui.js (243 l.)        D.C., S_x, D.S._x
│   └── lyric-navigation.js (63 l.)    ←/→/↑/↓ entre cellules de paroles
├── src/viewer/                       Visualiseur embarquable lecture seule (API mount())
├── tests/ (9 fichiers, 136 tests)    node:test
└── partition-446*.mrd                Partitions réelles (0.1 et 0.2)
```

### Graphe de dépendances (importations réelles)

```text
pitch ──> notation ──> model ──> timeline
          │              │
          └── referenceOffset (timeline) ; notation importe timeline
lyrics-layout ──> model (normalisation des couplets)
timeline ──> pitch (références tonales)
services/player ──> timeline
services/json-files ──> model (serialize, hydrate)
ui/render ──> model, notation, timeline, lyrics-layout
ui/reprise-ui ──> model, notation
viewer ──> model, timeline, render
app ──> tous les modules
```

Ordre de portage Dart imposé par ce graphe : `pitch → timeline → notation → lyrics-layout → model → services`.

---

## 2. Fonctionnalités existantes et dépendances

| Fonctionnalité | Implémentation | Entrées | Transformation | Dépendants | Tests |
|---|---|---|---|---|---|
| Interprétation d'une hauteur | `pitch.parsePitch` | graphie (`d`, `di`, `te`, `s_1`, `d'`) | degré + voyelle + octave → `{degree,vowel,label,octave,chromatic}` | notation, model, timeline | notation, timeline |
| Code d'événement | `pitch.eventCode` | graphie + octave | chromatic → code (`<0` → `chromatic-2`) | notation, model | timeline |
| Rendu typographique | `pitch.formatPitch` | label + octave | `d1`→`d¹`, `d_1`→`d₁` | render, viewer | render |
| Parseur d'une voix | `notation.parseVoiceNotation` | `sourceByVoice[voiceId]` | mesures→unités→tokens→slots→events + diagnostics | model, reprise-ui | notation (19) |
| Sous-division d'une unité | `parseUnit` + `subdivide` | texte d'unité | `.`,``,`-`,`[]` → fractions exactes | model, render, timeline | notation, timeline |
| Reconstruction du modèle | `rebuildPartitionFromNotation` | sources + mesures | alignement des voix, diagnostics, séparateurs communs | app | notation |
| Ancres de reprise | `repriseAnchorPositions` | partition + mesure + unité | fins de slots → `"n/d"` | reprise-ui | reprises |
| Transitions de modulation | `automaticTransitions` | annotations + voix | première note de chaque voix → graphie équivalente | render | notation, render |
| Édition | `model.setEvent/setDivision/...` | partition | mutations directes | app | lyrics, reprises |
| Paroles | `setLyric/lyricAt/addCouplet` | sélection + couplet + passage | une entrée par cellule, `secondPassText` | render, timeline | lyrics (13) |
| Disposition de paroles | `lyrics-layout.*` | `layouts`, voix | sections → groupes + propriétaire | render | lyrics-layout (14) |
| Reprises | `addReprise/updateReprise/removeReprise/linkSegnos` | ancre + numéro | annotations `daCapo/segno/dalSegno` | timeline, render | reprises (24) |
| Chronologie | `buildTimeline` | partition + `repeatCount` | notes en beats, segments, tempo, secondes | player, render | timeline (18) |
| Audio | `services/player` | timeline + partition | oscillateurs programmés par fenêtre glissante | app, viewer | viewer |
| Fichiers | `services/json-files` | File/Blob | `serialize`/`hydrate` | app | model |
| Rendu | `renderScore` | partition + sélection + couplet + passage | HTML systèmes/colonnes | app, viewer | render (23) |
| Ruban | `ui/ribbon` | DOM + storage | onglets, persistance | app | ribbon (12) |
| Reprise UI | `reprise-ui` | partition + ancre | erreurs, options de sous-unité | app | reprises |
| Visualiseur | `viewer/viewer.js` | JSON `.mrd` | `parsePartition` + `mount` | page autonome | viewer (9) |

---

## 3. Synthèse structurée des règles Tonic Sol-fa (conventions MireDo)

### 3.1 Degrés

Alphabet `d r m f s l t` (Do Ré Mi Fa Sol La Si). Ce sont des **degrés relatifs à la référence tonale**, jamais des hauteurs absolues. `BASE_OFFSETS = {d:0,r:2,m:4,f:5,s:7,l:9,t:11}`.

### 3.2 Altérations

- Voyelle `i` : +1 demi-ton (`di ri mi fi si li ti`).
- Voyelles descendantes `a`, `e`, `o` : −1 demi-ton, **toutes** les formes valides acceptées, y compris rares.
- Deux graphies peuvent partager la même hauteur (`mi` = `f`, `se` = `fi`) : **aucune normalisation enharmonique**. La graphie écrite est conservée dans `label` et `written`.
- `PITCHES` (table canonique) sert aux transitions calculées et à l'import ancien, jamais à réécrire les notes.

### 3.3 Octaves

- `d` : octave de référence de la voix ; `d1`/`d'` : +1 ; `d2`/`d''` : +2 ; `d_1` : −1 ; `d_2` : −2.
- `chromatic = BASE_OFFSETS[degree] + shift + octave*12`.
- `formatPitch` rend `d¹`, `d₁` (affichage seul).
- `referencePortee` (0/±1/±2) décale **toute la voix** de 12 demi-tons par unité ; le suffixe de note s'ajoute ensuite.

### 3.4 Référence tonale

`REFERENCES = C Db D Eb E F Gb G Ab A Bb B` ; les dièses sont normalisés en bémols. La référence donne le décalage chromatique (indice), **pas le mode** : une partition en `C` peut être en La mineur. Aucune déduction de gamme.

### 3.5 Axe et codes d'événement

| Code | Signification |
|---:|---|
| -1 | silence |
| -2 | prolongation |
| ≥ 0 | coordonnée chromatique directe |
| ≤ -3 | hauteur grave, `coordonnée = code + 2` (ex. -3 = `t_1`, -7 = `s_1`, -14 = `d_1`) |

`-1`/`-2` ne sont jamais des notes graves. La conversion `coordinateFromCode` est appliquée **à la lecture**.

### 3.6 Rythme

- `|` barre de mesure, `||` double barre, `:` séparateur d'unités natives, `!` regroupement (petite barre).
- `.` divise l'unité en 2 ; `,` subdivise une moitié déjà créée (donc 1/4). La virgule ne divise pas l'unité entière en 4.
- Sans `.` ni `,` : répartition implicite égale entre **notes et prolongations** ; aucun silence implicite (il faut une division explicite laissant une portion vide).
- `-` prolonge la note précédente, y compris à travers `:`, `!` et les barres ; un silence casse la chaîne ; une prolongation orpheline est diagnostiquée et ignorée à la lecture.
- `[ ]` mélisme ; `(X)` devant une note = transition, **erreur si écrite dans la note** (doit venir d'un changement de tonalité).
- Durée d'une unité = `4 / dénominateur` noires (4/4 → 1 noire ; 6/8 → 0,5). Tempo en noires/minute (défaut 80).
- Triolet : 3 positions égales ; sextolet : 6. Détection `tuplet` dans `subdivide`.
- Dénominateur commun **conservé** par unité (0/3 reste 0/3) ; positions `n/d` avec `0 ≤ n < d`.

### 3.7 Voix et paroles

- Mesures **communes** ; chaque unité contient `voices[voiceId]` (division + événements). Séparateurs partagés.
- Paroles : une entrée par cellule (mesure+unité), `position:"0/1"`, couplet + voix propriétaire ; `secondPassText` pour le second passage d'un D.C. (variante vide = texte silencieux).
- Dispositions : `common` (sous la dernière voix ou entre les groupes), `groups` (haute/basse), `partial` (voix indépendantes listées), `independent` (une ligne par voix). `layouts = [{from, mode, position?, independent?}]`.

### 3.8 Reprises

- Annotations globales, jamais par voix : `daCapo`, `segno` (+`number`), `dalSegno` (+`number`, `segnoId` recalculé).
- Ancrage : `measureId`, `unitIndex`, `position` (fraction exacte, n ≤ d ; fin d'unité = `1/1`).
- `D.S._x` vise le `S_x` de même numéro ; saut pris **une seule fois** ; parcours terminé garanti.
- Marqueurs rendus dans une rangée commune au-dessus de la voix la plus haute, jamais dans les cellules soprano.

### 3.9 Répétition par couplets

`buildTimeline(partition, {repeatCount})` rejoue **toute** la chronologie (notes, reprises, tempo) `repeatCount` fois, avec `coupletPass = repetition+1`. Aucune duplication des notes dans le fichier.

---

## 4. Grammaire des symboles et des subdivisions

```text
source    := measure*
measure   := (':' anacrouse-initial)? unit (sep unit)* ('|' | '||')
sep       := ':' | '!'
unit      := element*
element   := note | hold | dot | comma | '[' | ']' | '(' pitch ')'
note      := degree (vowel)? octaveSuffix?
degree    := 'd'|'r'|'m'|'f'|'s'|'l'|'t'
vowel     := 'i'|'a'|'e'|'o'
octaveSuffix := '_'+ digits | digits | '\''+
hold      := '-' | '–'
```

| Symbole | Rôle | Effet temporel |
|---|---|---|
| `\|` | barre de mesure | aucune durée propre |
| `\|\|` | double barre | aucune durée propre ; rendu différent |
| `:` | frontière d'unité native | l'unité dure `4/denominator` noires |
| `!` | regroupement | frontière d'unité + rendu « petite barre » |
| `.` | division binaire | crée 2 moitiés |
| `,` | subdivision d'une moitié | crée 2 quarts dans la moitié courante |
| `-` | prolongation | compte comme un élément ; ajoute sa durée à la note précédente |
| `[ ]` | mélisme | marque `melisma` sur les notes intérieures |
| `(X)` | transition | diagnostiquée comme erreur si écrite dans la note |

Cas de division et durées (unité = 1) :

| Écriture | Durées |
|---|---|
| `dd` | 1/2, 1/2 |
| `ddd` | 1/3, 1/3, 1/3 (dénominateur 3 conservé) |
| `d.d` | 1/2, 1/2 |
| `d.,d` | 1/2, silence 1/4, 1/4 |
| `.d` | silence 1/2, 1/2 |
| `d,d .d ,d` | 4 × 1/4 |
| `d,-.d` | 3/4 (note+prolongation), 1/4 |
| `[dri]m` | mélisme sur `dri`, puis `m` |
| `,,.,,` | sextolet (6 × 1/6) |

---

## 5. Format `.mrd` : description détaillée

Le `.mrd` est du **JSON** avec l'extension `.mrd`. Deux versions coexistent.

### 5.1 Enveloppe

```json
{ "document": { "format": "mrd", "version": "0.2", "partition": { ... } } }
```

- `format` doit valoir `"mrd"`, sinon `hydrate` rejette.
- `version` : `"0.2"` (courant) ou `"0.1"` (ancêtres, migration prise en charge).

### 5.2 Partition — version de travail 0.2 (`serialize`)

| Propriété | Type | Rôle |
|---|---|---|
| `id` | string | identifiant de partition |
| `title` | string | titre |
| `metadata` | object | `referenceTone`, `timeSignature`, `tempo`, `composer`, `lyricist`, `poeticMeter`, `key`, `keyLabel`… |
| `voices` | array | `{id, name, referencePortee:{mode:'numeric',value}}` |
| `notation.sourceByVoice` | object | **source Tonic Sol-fa par voix** (vérité éditoriale) |
| `measures` | array | voir ci-dessous |
| `lyrics` | object | `{mode, couplets:[{id,voice,entries:[{measure,unit,position,text,secondPassText?}]}], shared, layouts}` |
| `annotations` | array | modulation, tempo, information, reprises |
| `layout` | object | `barline{style,start,end,showBracket,showModulation,showPhraseBars}`, `notationDisposition`, `lineBreaks`, `pageBreaks` |

Mesure 0.2 :

```json
{
  "id": "…", "index": 1, "isPickup": false, "pickupPosition": null,
  "signature": {"numerator":4,"denominator":4,"display":"4/4"},
  "leadingColon": false, "syntheticLeadingColon": false,
  "syntheticLeadingColonByVoice": {},
  "endBar": "|",
  "units": [{
    "index": 0, "separatorBefore": "start", "phraseBarBefore": false,
    "voices": {
      "soprano": { "division": 1, "events": { "0/1": { "code": 0, "kind": "note", "label": "d", "octave": 0, "melisma": null } } }
    }
  }]
}
```

Événements : `{code, kind:'note'|'silence'|'prolongation', label?, octave?, written?, melisma?}`. Un `null` sérialisé devient `{code:-1, kind:'silence'}`.

Annotations de reprise : `{id, type, measureId, unitIndex, position, scope:'position', number?, segnoId?}`.
Modulation : `{type:'modulation', measureId, unitIndex, position:'0/1', scope:'measure'|'unit', value:{referenceTone}}`.
Tempo : `{type:'tempo', measureId, unitIndex, position, scope, value:{note?,bpm}, interpretation:{bpm}}`.

### 5.3 Partition réelle `partition-446.mrd` (0.2, agencement ancien)

- `format="mrd"`, `version="0.2"`, `id="p-446"`, `title="446. Atolotro anao ny tenako, ry Raiko"`.
- `metadata` : `{lyricist, composer, poeticMeter:"13.12.13.12", key:"Ab", keyLabel:"Do dia", referenceTone:"Ab"}`.
- **Pas de `voices` ni de `notation` au niveau de la partition** : les voix sont **imbriquées dans chaque mesure** (`measure.voices[]` avec `units[]`), et les unités contiennent des `subunits` (ancien modèle). `hydrate` convertit via `legacyMeasureToUnits` ; `reconstructSource` régénère `sourceByVoice`.
- 16 mesures, 4 voix par mesure (Soprano/Alto/Ténor/Basse), `isPickup:false`.
- `annotations` est un **objet par famille** : `dynamics`, `tempo`, `articulations`, `ornaments`, `grace_notes`, `repeats`, `text` ; `tempo` contient `tempo-1` (quarter = 76) ; `text` contient deux `keyChange` avec `measureId`/`unitIndex`.
- `lyrics.mode="under_notes"`, 1 couplet (voix `soprano`), entrées `{measure, unit, position:"0/1", text}`.
- `layout` : `barline` avec `doubleEndOfSection`, `showBracket`, `lineBreaks:[4,8,12,16]`.

### 5.4 Version 0.1 (autres fichiers réels)

`partition-446.mrd.json` et `446_…Raiko.mrd` : `version:"0.1"`, mesures avec `sectionInfo` (barline, keyChange), voix imbriquées, sous-unités. `446_…mrd` contient en plus `notation` et `editor`. La migration 0.1→0.2 est gérée par `hydrate` (`normalizeAnnotations`, `importKeyChanges`, indexation des mesures décalée de 1 pour 0.1).

### 5.5 Chargement → modèle interne

1. `json-files.openJson` lit le texte, `JSON.parse`, `hydrate`.
2. `hydrate` valide `format`/`version`, normalise les mesures (0.2 unités ou 0.1 sous-unités), les annotations (familles → tableau), les keyChanges en modulations, les paroles (fusion des sous-positions), les layouts.
3. `sourceByVoice` absent → `reconstructSource` depuis les événements.
4. `rebuildPartitionFromNotation` recalcule unités/slots/tokens et diagnostics après chaque édition.
5. `serialize` reproduit le JSON 0.2.

---

## 6. Correspondances JSON `.mrd` ↔ futur modèle Dart

| JSON | Dart (prévu) | Notes |
|---|---|---|
| `document.format/version` | `MrdDocument(format, version)` | validation stricte |
| `partition.id/title/metadata` | `Partition(id, title, Metadata)` | champs inconnus conservés dans `extra` |
| `voices[]` | `List<Voice>` (`id,name,referencePortee`) | ordre = ordre visuel |
| `notation.sourceByVoice` | `Map<String,String> sourceByVoice` | **ne jamais régénérer silencieusement** |
| `measures[].units[].voices[voiceId]` | `Measure.units[].voiceData[voiceId]` | `VoiceData(division, Map<String,Event>)` |
| `events["n/d"]` | `Map<String,Event>` | clés exactes `"n/d"` (dénominateur conservé), tri par valeur |
| `code` | `int code` | code brut conservé, `coordinate` dérivée |
| `label/written/octave/melisma` | `String? label, written, int octave, Melisma?` | graphie conservée |
| `lyrics.couplets[].entries[]` | `List<Couplet>`, `LyricEntry(measure,unit,position,text,secondPassText?)` | fusion 0.1 à l'ouverture |
| `annotations[]` | sealed classes : `Modulation`, `TempoAnnotation`, `InformationAnnotation`, `DaCapo`, `Segno`, `DalSegno` | champs inconnus conservés |
| `layout` | `ScoreLayout` + `extra` | champs non modélisés réémis |
| `isPickup/pickupPosition` | `bool isPickup`, `String pickupPosition` | fraction exacte |

Règle : **aucune propriété inconnue n'est supprimée**. Le sérialiseur Dart réémet `extra` pour tout champ non reconnu, afin de garantir le round-trip.

---

## 7. Comportements particuliers à préserver

1. **Graphie sacrée** : `mi` reste `mi` même si hauteur = `f`. Aucune normalisation.
2. **Code ≠ coordonnée** : `-1` silence, `-2` prolongation, `≤-3` → `+2`.
3. **Dénominateur conservé** : `0/3` n'est pas réécrit `0/1`.
4. **Séparateurs communs** : une différence `:`/`!` entre voix est un diagnostic, jamais réécrite ; `:`/`!` saisi depuis une voix est propagé à toutes.
5. **Répartition implicite** : notes + prolongations se partagent l'unité ; pas de silence ajouté.
6. **Prolongation** traverse `:`, `!` et barres ; silence coupe ; orpheline ignorée.
7. **Anacrouse** : la première mesure garde le suffixe des unités théoriques, aligné à droite ; la dernière est limitée à `pickupAt` ; rendu et lecture découpent.
8. **Modulations** : appliquées dès le début de l'unité ; transitions calculées uniquement pour le rendu, jamais stockées dans la note.
9. **Reprises** : D.C. unique par partition, remplace l'ancien ; `S_x` unique par numéro ; `D.S._x` après `S_x` ; sauts uniques ; `repriseIssues`.
10. **Répétition par couplets** : toute la musique rejouée N fois, `coupletPass` transmis ; paroles du couplet courant, sans duplication des notes.
11. **Second passage** : `secondPassText` présent même vide = texte silencieux ; absent = texte initial.
12. **Paroles par cellule** : une entrée par (mesure, unité), `position:"0/1"` ; anciennes sous-positions fusionnées dans l'ordre chronologique.
13. **Disposition des paroles** déduite si aucune section (1 voix avec texte → common ; toutes → independent ; sinon partial).
14. **Rendu** : voix alignées sur les mêmes unités, colonnes partagées, accolade, barres traversant toutes les portées, retours à la ligne, largeur d'unité = max(notes, paroles, minimum).
15. **Navigation** : Tab/→ unité suivante même voix ; ←/Maj+Tab précédente ; ↑/↓ voix voisine ; en mode paroles, navigation entre lignes de paroles.
16. **Player** : tempo 30-208, volume, voix muettes, pause/reprise, surlignage ; chronologie calculée une fois, notes programmées à l'avance.

---

## 8. Tests JavaScript existants et résultats

Commande : `npm test` (Node v24.23.0, `node --check` + `node --test`).

**Résultat : 136 tests, 136 réussis, 0 échec.**

| Fichier | Tests | Couverture |
|---|---:|---|
| `notation.test.js` | 19 | degrés, altérations, octaves, séparateurs, silence, mélisme, divisions, triolet/sextolet, transitions |
| `timeline.test.js` | 18 | hauteurs, durées, tempo, silence, prolongation, modulation, anacrouse, D.C., S/D.S., répétition par couplet |
| `reprises.test.js` | 24 | ancres, numéros, doublons, liaison segno, parcours, second passage |
| `lyrics.test.js` | 13 | cellules, couplets, second passage, dispositions |
| `lyrics-layout.test.js` | 14 | groupes, partial, sections, inférence |
| `render.test.js` | 23 | systèmes, lecture seule, paroles, transitions, accolade |
| `ribbon.test.js` | 12 | onglets, clavier, persistance |
| `lyric-navigation.test.js` | 4 | ←/→/↑/↓ paroles |
| `viewer.test.js` | 9 | montage, options, couplets, cycle de vie |

Ces tests constituent la **référence de comportement** pour les tests Dart. Les cas réels (`partition-446`, `partition-446-erreur`, 0.1) y sont déjà intégrés.

---

## 9. Difficultés techniques du portage

1. **Fractions exactes** : Dart n'a pas de rationnel natif. `Fraction` immuable (pgcd, somme, comparaison) et dénominateur commun conservé par unité ; éviter `double`.
2. **JSON dynamique** : désérialisation défensive (`Map<String,dynamic>`) et conservation des champs inconnus (`extra`) pour le round-trip.
3. **Migration 0.1** : deux schémas de mesure (unités vs `voices[].units[].subunits`), annotations par famille, `sectionInfo.keyChange`. Reproduire `legacyMeasureToUnits`, `normalizeAnnotations`, `importKeyChanges`.
4. **Source vs modèle** : `sourceByVoice` est la vérité éditoriale ; le modèle structuré est dérivé. Toute édition modifie la source puis reconstruit (`replaceUnitSource`).
5. **Audio multiplateforme** : Web Audio n'existe pas en Flutter. Interface `AudioEngine` + adaptateurs ; génération PCM (WAV) à partir de la chronologie portable, scheduler pour pause/reprise.
6. **Rendu** : le HTML/CSS n'est pas transposable ; `CustomPainter` avec les mêmes règles (largeur d'unité, clip d'anacrouse, transitions, marques).
7. **Clavier** : interception Tab/flèches au niveau du score (`Focus`/`KeyEvent`).
8. **Web** : ouverture de fichiers via interop JS ; chemins relatifs pour assets ; pas de backend.
9. **Volume** : ~5 000 lignes JS métier + UI ; risque de divergence si l'on simplifie le modèle. L'audit fixe les invariants.
10. **Docs non lues** (§0) : annotations avancées (matrice des propriétés) non encore spécifiées pour le portage ; phase 5.

---

## 10. Stratégie de validation de la compatibilité

1. **Tests Dart miroirs** : chaque test JS obtient un équivalent (mêmes entrées/sorties), en commençant par `pitch`, `notation`, `timeline`, `model`.
2. **Round-trip `.mrd`** : ouvrir `partition-446.mrd` → hydrater → sérialiser → réouvrir ; comparer ids, voix, mesures, unités, events, labels, fractions, paroles, annotations, layout. Champs inconnus réémis.
3. **Comparaison avec la référence** : un script Node exporte des résultats JS pour des fixtures ; les tests Dart les comparent.
4. **Fichiers réels** : `partition-446.mrd`, `partition-446.mrd.json` (0.1), `partition-446-erreur.mrd` (diagnostics), `446_…Raiko.mrd`.
5. **Chronologie** : notes (début, durée, MIDI), segments de reprise, tempo, `coupletPass`.
6. **Rendu** : géométrie (largeur d'unité, nombre de systèmes, colonnes) comparée aux invariants JS.
7. **CI** : workflows GitHub Actions (Linux AppImage, Android APK, Web) exécutant `flutter analyze` + `flutter test` avant compilation.
8. **Non-régression JS** : `miredo-v2` reste intact ; `npm test` doit rester à 136/136.

---

## 11. Décisions d'architecture retenues

- `miredo-flutter/` : application autonome, moteur dans `lib/domain` sans import Flutter.
- `Fraction` exact (numérateur/dénominateur entiers, normalisation, `rescale` conservant le dénominateur).
- `Pitch`, `PitchParser`, `NotationParser`, `Partition`, `MrdCodec` (0.1 + 0.2), `TimelineBuilder`, `LyricsLayout`, `Reprises`.
- Rendu `CustomPainter` indépendant de l'édition ; état via `ChangeNotifier`/`ValueNotifier`.
- Audio : `AudioEngine` abstrait ; `PcmAudioEngine` (WAV depuis la chronologie) + lecteur multiplateforme.
- Web : chargement de fichiers via interop JS ; asset `partition-446.mrd` en démo.

---

## 12. Checklist de démarrage (après audit)

- [x] Lire et comprendre le modèle JS (domaine complet).
- [x] Lire les règles Tonic Sol-fa essentielles.
- [x] Analyser `partition-446.mrd`.
- [x] Exécuter les tests JS (136/136).
- [ ] Porter `pitch` + tests.
- [ ] Porter `notation` + tests.
- [ ] Porter `timeline` + tests.
- [ ] Porter `model` + `.mrd` + migration + round-trip.
- [ ] Rendu, éditeur, player, viewer.
- [ ] Workflows CI.
