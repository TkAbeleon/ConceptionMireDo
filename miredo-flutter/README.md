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
