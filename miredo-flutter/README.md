# MireDo Flutter — Générateur de tableaux rythmiques

Port Flutter du générateur JavaScript situé dans
`../generateur-tableaux-rythmiques/` (référence fonctionnelle :
`index.html`, `style.css`, `script.js`).

## Fonctionnement

Reproduit fidèlement la version JS :

- 9 signatures prises en charge : 2/4, 3/4, 4/4, 5/4, 6/4, 7/4, 3/8, 6/8, 9/8.
- Modèles de marqueurs fixes (`:` séparateur d'unité, `|` petite barre de
  groupe — `!` n'est qu'une convention de discussion).
- Grandes barres traversant toutes les lignes ; petites barres propres à
  chaque ligne.
- Cellules éditables uniquement (76 × 52 px, bordure pointillée), séparateurs
  non modifiables.
- Nombre de lignes de 1 à 30 ; jusqu'à 30 mesures par ajout.
- Changement de signature par mesure (réinitialise ses cellules),
  suppression de mesure, « Tout effacer ».
- Impression / PDF via le package `printing`.

## Structure

```
lib/
  main.dart                          Application et thème
  models/
    rhythmic_templates.dart          Modèles TEMPLATES du JS
    measure.dart                     Modèle Measure (lignes × cellules)
    score_layout.dart                Colonnes de la grille (barres, marqueurs, éditables)
  state/
    rhythmic_generator_controller.dart  État et règles (port de script.js)
  widgets/
    rhythmic_generator_page.dart     Page principale (en-tête, sections)
    control_panel.dart               Lignes + ajout de mesures
    measure_list.dart                Chips « Mesure N »
    rhythmic_table.dart              Rendu de la grille
    editable_cell.dart               Champ éditable + bordure pointillée
  print/
    rhythmic_table_pdf.dart          Génération du PDF
```

## Commandes

```bash
flutter pub get
flutter analyze
flutter test
flutter run -d chrome      # web
flutter run -d linux       # linux
flutter run                 # android (appareil/émulateur)
```

## Lecteur de partitions (.mrd)

L'application ouvre les partitions MireDo `.mrd` en lecture seule et les
rejoue en temps réel :

```
.mrd → hydrate/notation (lib/mrd) → buildTimeline (lib/mrd/timeline.dart)
    → événements note on/off → SoundFontPlayer (soundfont_kit)
    → bus de mixage par voix → sortie audio (flutter_soloud)
```

- `lib/mrd/` : port Dart du domaine MireDo v2 (`model.js`, `notation.js`,
  `pitch.js`, `timeline.js`, `lyrics-layout.js`).
- `lib/score/` : rendu de la partition (port de `render.js` + CSS), grille en
  `em`, systèmes de 4 mesures max, anacrouse, reprises D.C./S_x/D.S._x,
  couplets et surlignage des notes jouées.
- `lib/audio/miredo_player.dart` : moteur de lecture — un
  `SoundFontPlayer` par voix sur un bus SoLoud dédié (volume/coupe par voix),
  ordonnanceur à fenêtre glissante de 180 ms sur l'horloge moteur
  (`getEngineTime`), tempo 30–208 BPM, pause/reprise/seek sans notes bloquées.

### SoundFont

`assets/soundfonts/miredo.sf2` — **TimGM6mb.sf2** (6,0 Mo), banque General MIDI
complète dérivée de Timidity++ / MuseScore 1, licence **GPLv2** (Timothy
M. Gerber). Le preset par défaut est le programme 52 « Choir Aahs »
(`kDefaultPresetProgram` dans `lib/audio/miredo_player.dart`).
