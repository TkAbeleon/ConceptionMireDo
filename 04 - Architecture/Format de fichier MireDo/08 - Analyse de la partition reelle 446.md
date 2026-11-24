# 🎵 Analyse de la partition réelle n°446 & Modélisation JSON MireDo

Ce document analyse la partition réelle issue du recueil d'hymnes FFPM (photographiée dans `01 - Vision/Capture d'écran_20261104_140226.png`) et détaille sa transcription vers le **modèle objet JSON natif actuel de MireDo**.

---

## 1. Analyse visuelle et musicale de la partition originale

### En-tête
- **Numéro et Titre** : `446. ATOLOTRO ANAO NY TENAKO, RY RAIKO` (centré, majuscules grasses).
- **Parolier (gauche)** : `J. Andrianaivoravelona Z., 1877 - 1961`.
- **Mètre poétique (centre)** : `13.12.13.12`.
- **Compositeur (droite)** : `H.P. Main, 1839 - 1925`.
- **Tonalité de départ** : `Do dia Ab` (avec altération bémol stylisée).
- **Signature rythmique** : `4/4`.

### Typographie et mise en page des systèmes
- **4 systèmes musicaux** correspondant aux 4 vers poétiques du cantique.
- Chaque système débute par une **accolade `{`** regroupant 4 voix chorales :
  - **Soprano (S)** : portée supérieure (référence numérique `0`).
  - **Alto (A)** : portée aiguë (référence numérique `0`).
  - **Ténor (T)** : portée grave (référence numérique `-1`).
  - **Basse (B)** : portée grave (référence numérique `-1`).
- Séparation visuelle nette entre le bloc des voix de femmes (S/A) et le bloc des voix d'hommes (T/B).
- **Paroles poétiques** : disposées en dessous de chaque système musical, alignées avec la diction syllabique.

---

## 2. Particularités musicales et leur encodage dans le modèle JSON MireDo

### 1. L'anacrouse (mesure incomplète préliminaire)
- Chaque vers commence par une anacrouse d'un temps (4e temps de la mesure).
- **Modélisation JSON** : Mesures identifiées avec `"type": "pickup"`, contenant un seul `unit` (1 temps).

### 2. Les modulations et transitions Sol-fa
- Au système 2, modulation vers **Do dia Eb** puis retour vers **Do dia Ab**.
- En notation Tonic Sol-fa, la modulation s'indique par une **note de transition** : l'ancienne syllabe est notée en petit exposant devant la nouvelle syllabe (ex: `(m)l` signifie que l'ancien `mi` devient le nouveau `la`).
- **Modélisation JSON** :
  ```json
  {
    "type": "note",
    "pitch": "la",
    "octave": 4,
    "transition": { "fromPitch": "mi", "toPitch": "la" }
  }
  ```

### 3. Les mélismes (notes soulignées)
- Au système 4, sur la syllabe *"te-"*, les notes `m : s` (Soprano) et `d : m` (Ténor) sont soulignées d'un trait horizontal continu indiquant qu'elles sont chantées sur la même syllabe.
- **Modélisation JSON** : Attribut `"melisma": true` sur l'événement note.

### 4. Les altérations chromatiques
- Au système 3, présence de `di` (do dièse au Ténor) et `fi,` (fa dièse grave à la Basse).
- **Modélisation JSON** : Saisie directe de l'orthographe Sol-fa (`"pitch": "di"`, `"pitch": "fi"`).

### 5. Les rythmes pointés
- Notation textuelle : `r :-.d` (noire pointée / croche ou croche pointée / double-croche).
- **Modélisation JSON** : Unité temporelle divisée en `subunits` représentant les subdivisions fractionnaires exactes.

---

## 3. Fichiers créés

- [`partition-446.json`](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/07%20-%20Exemple%20de%20rendu%20JSON/partition-446.json) : Fichier JSON complet encodant les 4 systèmes, les 16 mesures, les 4 voix SATB, les paroles, les modulations et les mélismes.
- [`sample.json`](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/07%20-%20Exemple%20de%20rendu%20JSON/sample.json) : Mis à jour avec cette partition pour chargement automatique direct dans le visualiseur.
- [`render.js`](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/07%20-%20Exemple%20de%20rendu%20JSON/render.js) & [`render.css`](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/07%20-%20Exemple%20de%20rendu%20JSON/render.css) : Moteur de rendu adapté pour restituer fidèlement l'accolade, la disposition d'en-tête, les notes de transition et les paroles.

