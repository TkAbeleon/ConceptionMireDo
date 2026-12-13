# MireDo Flutter

Portage de **MireDo v2** (JavaScript, `../miredo-v2/`) vers **Flutter et Dart**.
La version JavaScript reste la référence fonctionnelle : elle est intacte et
doit le rester. Ce dossier ne la remplace pas ; il en porte les règles.

## Contenu

| Élément | Description |
|---|---|
| `lib/core/fractions/` | Fractions exactes (dénominateur commun conservé) |
| `lib/domain/pitch/` | Hauteurs Tonic Sol-fa, altérations, octaves, codes d'événement, références tonales |
| `lib/domain/notation/` | Parseur Sol-fa : mesures, unités, subdivisions, prolongations, mélismes, reconstruction |
| `lib/domain/model/` | Partition, mesures, voix, paroles, couplets, reprises (D.C., S_x, D.S._x) |
| `lib/domain/timeline/` | Chronologie audible : hauteurs MIDI, durées, tempo, anacrouse, reprises, répétition par couplets |
| `lib/domain/lyrics/` | Dispositions de paroles (communes, groupes, partielles, indépendantes) |
| `lib/data/mrd/` | Codec `.mrd` (JSON) : versions 0.2 et 0.1, migration, round-trip |
| `lib/services/audio/` | Moteur audio : synthèse PCM/WAV depuis la chronologie + lecteur multiplateforme |
| `lib/presentation/` | Interface Flutter : éditeur, rendu `CustomPainter`, visualiseur lecture seule |
| `test/` | 58 tests moteurs + tests de round-trip sur les partitions réelles |

## Commandes de développement

```bash
cd miredo_flutter
flutter pub get          # dépendances
flutter analyze          # analyse statique
flutter test             # tests (moteur + round-trip .mrd)
flutter run -d linux     # exécution (ou -d <device>)
```

## Commandes de compilation

```bash
flutter build linux --release    # bundle Linux (empaqueté en AppImage par la CI)
flutter build apk --release      # APK Android release
flutter build web --release      # site statique web (build/web/)
```

Les trois builds automatisés sont dans `.github/workflows/` :

- `flutter-linux-appimage.yml` → artefact `miredo-linux-appimage` (`MireDo-linux-x86_64.AppImage`) ;
- `flutter-android-apk.yml` → artefact `miredo-android-apk` (`MireDo-android-release.apk`) ;
- `flutter-web.yml` → artefact `miredo-web-release` (`MireDo-web.zip`).

Déclenchement : `workflow_dispatch`, push sur `feat/**` (fichiers `miredo_flutter/**`
ou workflow modifié), PR vers `main` (mêmes filtres). Aucun workflow ne pousse
ni ne modifie `main`.

## Format `.mrd`

Le `.mrd` est du JSON (extension `.mrd`), format de travail 0.2 avec
compatibilité 0.1 (migration identique à `miredo-v2`). Le portage conserve :
identifiants, métadonnées, voix, mesures communes, unités, sous-unités,
événements avec leur graphie (`mi` n'est jamais réécrit en `f`), fractions
exactes (`0/3` n'est jamais normalisé), paroles et couplets (y compris
`secondPassText`), annotations et reprises, mise en page, et
`partition.notation.sourceByVoice`.

Les partitions réelles utilisées comme fixtures : `partition-446.mrd`,
`partition-446-erreur.mrd`, `partition-446-v01.mrd` (0.1), `partition-1.mrd`,
`nouvelle-partition.mrd`.

## Audio

Le lecteur JavaScript utilise l'API Web Audio. Le portage utilise une
architecture à deux couches :

1. **Synthèse** (`lib/services/audio/wav_generator.dart`) : la chronologie
   (`buildTimeline`) est convertie en PCM 16 bits (timbres par rang de voix :
   triangle, sine, square filtré, sawtooth ; enveloppe courte attaque/release,
   mêmes valeurs que le lecteur JS).
2. **Lecture** (`lib/services/audio/audio_service.dart`) : `audioplayers`
   (multiplateforme : Android, iOS, macOS, Windows, Linux, Web). Transport :
   lire, pause, reprise, arrêt, volume, voix muettes, vitesse ; N couplets =
   N lectures complètes de la partition (`coupletPass`).

Aucune dépendance musicale n'est déléguée au plugin : le plugin ne fait que
lire le PCM produit par le moteur.

## Signature Android

Sans configuration, `flutter build apk --release` produit un APK **signé avec
la clé de debug Flutter** : il est installable sur un appareil (autoriser les
sources inconnues) mais ne doit pas être publié sur le Play Store. Pour une
signature personnalisée, fournir des secrets GitHub (`ANDROID_KEYSTORE`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) et
étendre le workflow — aucune clé privée ne doit être committée.

## Web

`flutter build web --release` produit un site statique autonome (pas de
backend). Le workflow accepte un paramètre `base_href` (utile pour GitHub
Pages, ex. `/ConceptionMireDo/`) ; par défaut `/` (hébergement classique).
Le chargement des fichiers `.mrd` se fait entièrement dans le navigateur
(via le sélecteur de fichiers), y compris les partitions embarquées
(`assets/partitions/`).

## Plateformes réellement vérifiées

- **Dart/Flutter moteur** : `flutter test` (58 tests) et `flutter analyze` sur Linux x86_64.
- **Web** : `flutter build web --release` (vérifié localement).
- **Linux AppImage / Android APK** : compilés par les workflows GitHub Actions
  (Ubuntu 22.04 / ubuntu-latest) ; exécution locale non possible dans
  l'environnement de développement (pas de GTK/SDK Android installés).
- iOS, macOS, Windows : non compilés ici ; `flutter create` a généré les
  dossiers de plateforme dans une étape séparée si besoin, aucune vérification
  n'a été faite — ne pas prétendre à un support vérifié.

## Limites connues

- L'édition ne couvre pas encore toutes les opérations de `miredo-v2`
  (ruban complet, informations supplémentaires, navigation au clavier en mode
  notes : voir `docs/FLUTTER_PORTING_PROGRESS.md`).
- Le rendu `CustomPainter` reproduit les invariants (colonnes partagées,
  séparateurs, barres, accolade, paroles, anacrouse) mais la mise en page
  fine (kerning, mélsimes multi-lignes) reste à ajuster face au rendu HTML.
