# Proposition de structure JSON fondée sur les règles documentées

<badge>Phase de conception</badge>

Ce document ne décrit pas un schéma final. Il représente la structure de travail la plus fiable possible à cette phase, en s’appuyant exclusivement sur les règles déjà validées dans le dossier [[../../02 - Notation Tonic Sol-fa/00 - Index de la notation|Notation Tonic Sol-fa]].

## 1. Source de vérité utilisée

La structure ci-dessous est tirée des documents suivants :

- [[../../02 - Notation Tonic Sol-fa/01 - Hauteur et degrés]]
- [[../../02 - Notation Tonic Sol-fa/02 - Altérations chromatiques]]
- [[../../02 - Notation Tonic Sol-fa/03 - Octaves et représentation]]
- [[../../02 - Notation Tonic Sol-fa/04 - Référence tonale et mode]]
- [[../../02 - Notation Tonic Sol-fa/05 - Représentation numérique des hauteurs]]
- [[../../02 - Notation Tonic Sol-fa/05 - Rythme et durée]]
- [[../../02 - Notation Tonic Sol-fa/06 - Voix et portées]]
- [[../../04 - Architecture/Format de fichier MireDo/02 - Exigences du format]]
- [[../../04 - Architecture/Format de fichier MireDo/03 - Modèle logique initial]]

La règle générale est simple :

- les documents de dossier 02 définissent la vraie convention musicale ;
- les documents d’architecture ne décrivent pas une couche de vérité musicale, mais une organisation technique de cette vérité ;
- le JSON n’est pas la source de vérité de la notation, il est seulement un conteneur de cette source.

## 2. Règles non négociables déjà documentées

### 2.1 Les degrés et leurs altérations

Les notes Sol-fa sont des degrés musicaux et non des nombres absolus :

- `d r m f s l t`
- les altérations ascendantes utilisent `i` ;
- les altérations descendantes sont régies par la convention Tonic Sol-fa et doivent conserver la graphie originale.

La documentation confirme également que deux graphies différentes peuvent correspondre à une même hauteur sans qu’il soit autorisé de les normaliser automatiquement.

### 2.2 L’axe chromatique entier

Les hauteurs sont représentées sur un axe chromatique entier :

- ℤ = { …, -3, -2, -1, 0, 1, 2, 3, … }
- `0` est la valeur de référence ;
- +1 = demi-ton vers l’aigu ;
- -1 = demi-ton vers le grave.

Cette règle ne concerne pas la graphie écrite, mais sa conversion en équivalent numérique.

### 2.3 Les octaves

Les suffixes numériques indiquent des déplacements d’octave :

- `d` = octave de référence ;
- `d1` = une octave vers l’aigu ;
- `d_1` = une octave vers le grave ;
- la graphie écrite doit être conservée ;
- le rendu typographique est un choix de présentation, pas une modification de la donnée.

### 2.4 La référence tonale

La tonalité de référence est déclarée par la partition et utilisée pour interpréter les degrés Sol-fa. Elle ne détermine pas automatiquement le mode ni la gamme.

Exemples documentés :

- `reference_tone: "C"`
- `reference_tone: "Ab"`

### 2.5 La logique temporelle

La documentation confirme qu’il faut distinguer :

- l’unité native Tonic Sol-fa délimitée par `:` ;
- la division par `!` pour les moitiés de mesure quand la structure le prévoit ;
- la division binaire par `.` et `,` ;
- les prolongations `-` ;
- les silences, qui existent via les espaces/vides de subdivision et pas uniquement via un symbole dédié ;
- la séparation de la signature et de la disposition d’écriture.

### 2.6 Les voix et les références de portée

Chaque voix possède :

- un identifiant ;
- un nom libre ;
- une référence de portée numérique ;
- le nom de la voix n’est pas identique à la référence de portée.

Convention de référence de portée documentée :

- `0` = clé de Sol ;
- `-1` = clé de Fa ;
- autres entiers = positions supplémentaires selon la même logique.

### 2.7 La couche de rendu doit rester séparée

Les éléments visuels et de mise en page ne peuvent pas remplacer la musique :

- crochet visible ou masqué ;
- clés ou références de portée ;
- paroles affichées en dessous ou dans l’espace de mise en page ;
- sauts de système ou de page.

## 3. Ce qui est exclu comme structure finale

À cette phase, il faut éviter les éléments suivants :

- `m1`, `measure_1`, `id_mesure`, etc. comme convention obligatoire de structure ;
- toute clé qui prétendrait fixer un schéma de mesure avant validation documentaire ;
- toute normalisation automatique de la graphie Sol-fa ;
- toute logique qui remplacerait les notes écrites par des valeurs calculées sans conservation de l’orthographe originale.

La documentation n’impose pas encore un schéma JSON final. Elle impose seulement une série de principes musicaux et de responsabilités de conception.

## 4. Proposition de structure JSON de travail

La source documentaire déjà validée impose de conserver :

- la graphie Sol-fa originale ;
- le contexte musical global ;
- les voix avec leur référence de portée ;
- le fait que le calcul numérique est une couche dérivée et non la source de vérité.

À partir de cette exigence, le JSON le plus fiable à cette étape est un conteneur minimal qui garde la notation écrite par voix, sans introduire de faux niveaux de mesure ou de structure temporelle non validée.

```json
{
  "format": "miredo",
  "format_version": "0.1.0-draft",
  "metadata": {
    "title": "Titre de la pièce",
    "composer": "Nom du compositeur",
    "description": "Description courte"
  },
  "musical_context": {
    "notation_system": "tonic-sol-fa",
    "reference_tone": "D",
    "time_signature": "4/4",
    "disposition": "default",
    "tempo_initial": {
      "unit": "quarter_note",
      "beats_per_minute": 80
    }
  },
  "voices": [
    {
      "id": "soprano",
      "name": "Soprano",
      "staff_reference": 0,
      "notation": "d:r!m:f"
    },
    {
      "id": "bass",
      "name": "Basse",
      "staff_reference": -1,
      "notation": "d_1:-!d_1:-"
    }
  ],
  "annotations": [],
  "lyrics": {
    "common": [],
    "by_voice": {}
  },
  "layout": {
    "brace_visible": true,
    "lyrics_position": "below"
  }
}
```

## 5. Pourquoi cette structure est compatible avec la documentation

Cette structure reste fidèle à la documentation de [02 - Notation Tonic Sol-fa] :

- la graphie Sol-fa est conservée telle quelle dans `notation` ;
- la référence tonale est déclarée dans `musical_context.reference_tone` ;
- les voix ont bien un `id`, un `name` et une `staff_reference` indépendante ;
- le tempo initial est explicitement séparé du texte noté ;
- le rendu visuel est séparé du contenu musical dans `layout` ;
- aucun niveau de mesure inventé n’est imposé ;
- le calcul numérique est laissé hors du bloc source, conformément au principe de conservation de l’orthographe originale.

## 6. Ce qui reste encore à décider

Les points ci-dessous restent à valider techniquement, mais ils ne doivent pas être confondus avec des règles musicales déjà établies :

- la forme exacte du stockage des sous-unités, positions et subdivisions en modèle structuré ;
- la stratégie entre source textuelle Sol-fa et modèle d'événements structurés ;
- la structure finale de `.mrd` lors de la stabilisation du format ;
- la gestion des silences, des prolongations et des variations de signature dans un modèle explicite.

## 7. Conclusion

Le bon point de départ n’est ni un schéma JSON libre ni une synthèse arbitraire. Le bon point de départ est la logique déjà validée dans la notation Tonic Sol-fa :

- graphie Sol-fa conservée ;
- axe chromatique ℤ ;
- référence tonale déclarée ;
- voix avec référence de portée ;
- unités, sous-unités, prolongations, silences ;
- rendu et mise en page séparés des données musicales.

Le fichier JSON n’est donc pas la source du musical ; il n’est que le conteneur technique de la source musicale déjà décrite dans les documents de notation.
