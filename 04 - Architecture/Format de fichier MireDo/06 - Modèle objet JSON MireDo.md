# Modèle objet JSON MireDo

## 1. Objectif

Ce document définit la structure conceptuelle du fichier natif MireDo en mode orienté objet. Il ne replace pas la notation Tonic Sol-fa elle-même ; il décrit la manière de représenter les données musicales dans un fichier JSON structuré, tout en conservant une séparation claire entre :

- contenu musical calculable ;
- informations supplémentaires ;
- couche de rendu / mise en page.

La conception est conforme aux règles déjà validées dans les documents de notation et d'architecture :

- hiérarchie temporelle : mesure → unité → voix → sous-unité → événement ;
- code d'événement analytique distinct des variantes de lecture ;
- silence = -1 ;
- prolongation = -2 ;
- barline et éléments visuels dans la couche de rendu ;
- paroles, dynamiques, tempo, articulations, ornements, reprises et annotations dans des blocs distincts.

## 2. Principes de conception

### 2.1 Séparation des couches

Le fichier est structuré selon trois couches principales :

1. **Cœur musical**
   - partition
   - mesure
   - voix
   - unité
   - sous-unité
   - événement

2. **Informations fonctionnelles complémentaires**
   - paroles
   - dynamique
   - tempo
   - articulations
   - ornements
   - notes de grâce
   - reprises / sauts / repères
   - textes et annotations libres

3. **Rendu visuel / mise en page**
   - barline
   - double barre
   - crochet
   - système
   - retour à la ligne
   - sauts de page

Ces couches doivent rester séparées. Le rendu visuel ne remplace pas la structure musicale, et les informations de lecture ne doivent pas réécrire le code analytique.

### 2.2 Conception orientée objet

Le JSON doit être lu comme un ensemble d'objets reliés entre eux, et non comme un tableau plat où tout est mélangé.

Le modèle est donc construit sur les objets suivants :

- `Partition`
- `Measure`
- `Voice`
- `Unit`
- `SubUnit`
- `Event`
- `Annotation`
- `Lyrics`
- `Layout`

## 3. Structure objet générale

```json
{
  "document": {
    "format": "mrd",
    "version": "0.1",
    "partition": {
      "id": "p-001",
      "title": "Exemple",
      "measures": [],
      "lyrics": {},
      "annotations": {},
      "layout": {}
    }
  }
}
```

## 4. Objet Partition

La partition est le conteneur principal du document.

```json
{
  "partition": {
    "id": "p-001",
    "title": "Exemple",
    "measures": [],
    "lyrics": {},
    "annotations": {},
    "layout": {}
  }
}
```

### Propriétés

- `id` : identifiant unique de la partition.
- `title` : titre facultatif.
- `measures` : liste des mesures de la partition.
- `lyrics` : bloc des paroles.
- `annotations` : bloc des indications musicales complémentaires.
- `layout` : bloc des options visuelles et de rendu.

## 5. Objet Measure

La mesure est l'unité temporelle commune à toutes les voix.

```json
{
  "measure": {
    "index": 1,
    "signature": {
      "numerator": 4,
      "denominator": 4,
      "display": "4/4"
    },
    "tempo": {
      "referenceNote": "quarter",
      "bpm": 72,
      "position": "0/1"
    },
    "voices": [],
    "sectionInfo": null
  }
}
```

### Propriétés

- `index` : index de la mesure dans la partition.
- `signature` : signature rythmique de la mesure.
- `tempo` : tempo actuel ou changement de tempo local.
- `voices` : voix présentes dans la mesure.
- `sectionInfo` : informations de section éventuelles (fin de section, changement de contexte, etc.).

## 6. Objet Voice

La voix est l'élément de contenu musical qui appartiendra à une mesure donnée.

```json
{
  "voice": {
    "id": "soprano",
    "name": "Soprano",
    "referencePortee": {
      "mode": "numeric",
      "value": 0
    },
    "units": []
  }
}
```

### Propriétés

- `id` : identifiant de la voix.
- `name` : nom lisible de la voix.
- `referencePortee` : référence de portée, selon le contexte d'usage.
- `units` : liste des unités de la voix dans cette mesure.

## 7. Objet Unit

L'unité est l'intervalle temporel principal d'une voix dans une mesure. Elle garde son identité locale à la mesure.

```json
{
  "unit": {
    "index": 1,
    "subunits": []
  }
}
```

### Propriétés

- `index` : index local de l'unité dans la mesure.
- `subunits` : sous-unités de l'unité.

## 8. Objet SubUnit

La sous-unité représente la position réelle dans l'unité. Elle est repérée par une fraction.

```json
{
  "subunit": {
    "position": "0/4",
    "event": {}
  }
}
```

### Propriétés

- `position` : position fractionnaire dans l'unité, par exemple `0/2`, `1/3`, `0/4`, `2/4`.
- `event` : événement qui occupe cette position.

La fraction est locale à l'unité. Elle ne constitue pas un objet indépendant de la mesure.

## 9. Objet Event

L'événement est la donnée musicale calculable. Il est identifié par un code numérique, et ses propriétés doivent rester distinctes de la durée et de la position.

```json
{
  "event": {
    "code": 0,
    "kind": "note",
    "melisma": null,
    "variant": null,
    "scope": null
  }
}
```

### Propriétés

- `code` : code analytique de l'événement.
- `kind` : type de l'événement : `note`, `silence`, `prolongation`.
- `melisma` : information de continuation d'une syllabe sur plusieurs notes.
- `variant` : lecture ou rendu particulier, si applicable.
- `scope` : portée de la variante : `event`, `voice`, `measure`, `partition`.

### Valeurs de référence du code

- hauteurs selon l'axe chronatique ℤ ;
- `-1` = silence ;
- `-2` = prolongation ;
- les autres valeurs représentent des hauteurs selon la convention de la notation.

Le code reste la valeur analytique de référence. Les informations additionnelles ne doivent pas modifier sa signification.

## 10. Objet Annotation

Les informations supplémentaires sont regroupées dans le bloc `annotations` par catégorie fonctionnelle.

```json
{
  "annotations": {
    "dynamics": [],
    "tempo": [],
    "articulations": [],
    "ornaments": [],
    "grace_notes": [],
    "repeats": [],
    "text": []
  }
}
```

Chaque annotation possède les propriétés suivantes :

- `id` : identifiant technique.
- `type` : type fonctionnel.
- `voice` : voix concernée, si nécessaire.
- `position` : emplacement temporel de l'annotation.
- `scope` : `event`, `voice`, `measure`, `partition`.
- `value` : contenu de l'annotation.
- `presentation` : objet de rendu visuel, si pertinent.
- `interpretation` : valeur de lecture, si applicable.

### 10.1 Exemple de dynamique

```json
{
  "type": "dynamic",
  "voice": "soprano",
  "position": "0/4",
  "scope": "voice",
  "value": { "symbol": "p" },
  "presentation": { "placement": "below" },
  "interpretation": { "level": "soft" }
}
```

### 10.2 Exemple de tempo

```json
{
  "type": "tempo",
  "position": "0/1",
  "scope": "partition",
  "value": { "note": "quarter", "bpm": 72 },
  "presentation": { "text": "♩ = 72" },
  "interpretation": { "bpm": 72 }
}
```

### 10.3 Exemple d'articulation

```json
{
  "type": "articulation",
  "voice": "soprano",
  "position": "1/4",
  "scope": "event",
  "value": { "symbol": "staccato" }
}
```

### 10.4 Exemple de reprise

```json
{
  "type": "jump",
  "position": "2/4",
  "scope": "measure",
  "value": {
    "kind": "dalsegno",
    "target": "S_1"
  }
}
```

## 11. Objet Lyrics

Les paroles constituent une couche de contenu textuel distincte de la musique calculable.

```json
{
  "lyrics": {
    "mode": "under_notes",
    "couplets": [
      {
        "id": 1,
        "voice": "soprano",
        "entries": [
          { "position": "0/4", "text": "Je" },
          { "position": "1/4", "text": "vais" }
        ]
      }
    ],
    "shared": null
  }
}
```

### Propriétés

- `mode` : mode de présentation des paroles.
- `couplets` : liste des couplets ou des textes associés.
- `shared` : texte partagé entre plusieurs voix, si applicable.

### Mélisme

Le mélisme est porté directement sur les notes concernées, et non dans le bloc des paroles. La syllabe reste dans `lyrics`, mais la propriété de continuation est associée à l'événement de la note.

Exemple :

```json
{
  "event": {
    "code": 2,
    "kind": "note",
    "melisma": {
      "syllable": "Je",
      "start": true,
      "continue": true
    }
  }
}
```

## 12. Objet Layout

La couche `layout` contient uniquement les éléments de rendu et de mise en page. Elle ne remplace pas la structure musicale.

```json
{
  "layout": {
    "barline": {
      "style": "single",
      "start": "|",
      "end": "|",
      "doubleEndOfSection": false
    },
    "showBracket": true,
    "showDoubleBarline": false,
    "lineBreaks": [],
    "pageBreaks": []
  }
}
```

### Propriétés

- `barline` : information de barline pour la présentation visuelle.
- `showBracket` : affichage du crochet.
- `showDoubleBarline` : affichage de la double barre de section.
- `lineBreaks`, `pageBreaks` : sauts de ligne et de page, uniquement dans la couche visuelle.

## 13. Règle de modélisation à respecter

Le format MireDo doit préserver la séparation suivante :

- **Cœur musical** : notes, hauteurs, silences, prolongations, unités, voix, mesures.
- **Annotations fonctionnelles** : dynamique, tempo, articulations, ornements, reprises, textes, notes de grâce.
- **Rendu visuel** : barlines, système, crochet, sauts de ligne, sauts de page.

Aucune catégorie fonctionnelle ne doit écrire le code musical de référence. Les informations visuelles et de lecture doivent rester des métadonnées, jamais des remplacements du code analytique.

## 14. Résumé final

Le modèle objet JSON MireDo doit être pensé ainsi :

- `Partition` contient les `Measure` ;
- `Measure` contient les `Voice` ;
- `Voice` contient les `Unit` ;
- `Unit` contient les `SubUnit` ;
- `SubUnit` contient l'`Event` ;
- `Event` porte le `code` analytique ;
- `Lyrics`, `Annotations`, `Layout` sont des objets annexes distincts.

Cette structure est la traduction technique des décisions déjà validées dans la documentation de notation et dans l'architecture MireDo.
