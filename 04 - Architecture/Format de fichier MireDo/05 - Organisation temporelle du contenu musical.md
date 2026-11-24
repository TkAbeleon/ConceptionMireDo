# Organisation temporelle du contenu musical dans MireDo

<badge>Principe d'organisation du modèle</badge>

Ce document décrit la logique propre à MireDo pour organiser les données temporelles d'une partition dans le fichier natif. Il ne définit pas la grammaire de la notation Tonic Sol-fa et ne remplace pas les règles musicales de [[../../02 - Notation Tonic Sol-fa/05 - Rythme et durée]].

L'objectif est de définir comment le contenu est rangé et relié dans le modèle du fichier : partition, mesures, voix, unités, subdivisions et événements.

## 1. Hiérarchie générale

Le contenu musical temporel suit cette hiérarchie :

~~~text
Partition
└── Mesures communes
    └── Mesure
        └── Voix
            └── Unités natives
                └── Sous-unités (subdivisions)
                    └── Événements
~~~

Cette organisation décrit l'emboîtement des données dans MireDo. Elle ne signifie pas que chaque niveau doit nécessairement être matérialisé par un objet JSON indépendant : les propriétés et la forme exacte de sérialisation restent à définir.

## 2. La partition

La partition constitue le conteneur global du contenu musical.

Elle porte le contexte commun nécessaire à l'interprétation de ses mesures et de ses voix : notamment la signature rythmique, la référence tonale, le tempo et les informations générales de la partition.

Les données communes ne doivent pas être répétées dans chaque voix lorsqu'elles s'appliquent à toute la partition.

## 3. Les mesures : une chronologie commune

Les mesures appartiennent à la partition et sont communes à toutes les voix.

Une mesure est donc déclarée une seule fois dans la chronologie de la partition. Les contenus des différentes voix sont rattachés à cette même mesure.

Conséquences :

- la mesure numéro N est le même intervalle musical pour toutes les voix ;
- une voix ne possède pas sa propre numérotation indépendante des mesures ;
- les limites de mesure sont communes ;
- les contenus des voix peuvent être différents, mais ils se situent dans le même cadre temporel ;
- une mesure ne doit pas être dupliquée une fois par voix.

La structure commune évite qu'une voix soit décalée dans sa numérotation ou qu'une même position de partition désigne accidentellement des mesures différentes.

## 3.1 Indexation des mesures et point d'ancrage

La chronologie de la partition possède un **point d'ancrage d'indice 0**, qui représente l'origine temporelle de la partition, avant le début de la première mesure.

Les mesures effectives sont ensuite indexées de **1 à n**, dans leur ordre chronologique :

- **0** : point d'ancrage initial ; ce n'est pas une mesure ;
- **1** : première mesure ;
- **2** : deuxième mesure ;
- **…**
- **n** : dernière mesure de la partition.

Le point d'ancrage 0 sert de référence à l'origine de la chronologie. Il ne contient pas une mesure et ne compte pas dans le nombre de mesures. Une partition qui contient n mesures possède donc n mesures numérotées de 1 à n, en plus de son ancrage initial.

Cette indexation est commune à toutes les voix : il n'existe pas de mesure 1 propre à la Soprano et une autre mesure 1 propre à la Basse.

## 4. Les voix à l'intérieur d'une mesure

Chaque mesure contient les données temporelles de chacune des voix concernées.

Une voix conserve son identité stable dans la partition. Son nom, sa référence de portée et les événements qu'elle joue sont des informations distinctes.

Dans une mesure donnée, chaque voix possède son propre contenu rythmique. Les événements d'une voix ne sont pas mélangés à ceux d'une autre voix ; leur synchronisation résulte de leur rattachement à la même mesure et de leurs positions temporelles respectives.

Une voix peut contenir des notes, des silences et des prolongations. Une portion silencieuse dans une voix n'implique pas que les autres voix soient silencieuses au même moment.

## 5. Les unités natives dans une voix

À l'intérieur de chaque mesure et de chaque voix, le contenu est organisé en unités natives Tonic Sol-fa.

Une unité native est le niveau temporel principal utilisé par le modèle. Sa durée réelle dépend de la signature rythmique, conformément aux règles musicales documentées séparément.

Pour le modèle MireDo :

- les unités appartiennent au contenu d'une voix dans une mesure ;
- elles se succèdent dans l'ordre de la mesure ;
- chacune représente un intervalle temporel complet ;
- les subdivisions et événements qu'elle contient ne peuvent pas dépasser ses limites ;
- l'ensemble des unités d'une voix doit couvrir le cadre temporel de la mesure, selon les règles de complétude applicables.

L'unité native n'est pas une sous-unité et ne doit pas être confondue avec la noire de référence utilisée pour exprimer le tempo.

## 5.1 Indexation des unités dans une mesure

Dans chaque mesure, les unités natives sont indexées localement de **1 à n**, où **n est le nombre d'unités natives que contient cette mesure** selon sa signature et la disposition retenue.

- **1** : première unité de la mesure ;
- **2** : deuxième unité ;
- **…**
- **n** : dernière unité de la mesure.

Cette numérotation recommence à 1 au début de chaque nouvelle mesure. Elle est locale à la mesure : l'unité 1 de la mesure 2 est distincte de l'unité 1 de la mesure 1.

Le nombre n n'est pas une constante universelle : il dépend de la structure de la mesure considérée. Les unités sont présentes dans le contenu de chaque voix, mais elles correspondent aux mêmes intervalles temporels pour toutes les voix de cette mesure.

## 6. Les sous-unités : subdivisions internes

Une unité peut être organisée en sous-unités, c'est-à-dire en portions temporelles plus petites.

Dans le modèle MireDo, le niveau « sous-unité » sert à organiser la répartition temporelle à l'intérieur d'une unité. Il ne constitue pas une nouvelle unité native et ne modifie pas la durée totale de celle-ci.

Les sous-unités permettent de situer les événements à des positions exactes. Elles peuvent correspondre à une répartition égale ou participer à une répartition dont les durées sont inégales.

La documentation musicale Tonic Sol-fa décrit les signes et conventions qui peuvent conduire à ces répartitions : division explicite, répartition implicite, triolet, sextolet et portions silencieuses. Le modèle MireDo doit représenter le résultat temporel de ces règles sans confondre la structure de données avec les signes de la notation source.

Le modèle temporel utilise des fractions exactes relatives à l'unité native. Tout entier positif N peut servir de dénominateur pour représenter une division en N positions ; aucune liste fermée de dénominateurs n'est imposée. Les règles détaillées figurent dans [[../../02 - Notation Tonic Sol-fa/05 - Rythme et durée]].

## 6.1 Repérage fractionnaire des sous-unités

Les sous-unités ne sont pas repérées par une numérotation globale qui se poursuivrait d'une unité à l'autre. Elles sont situées **à l'intérieur de leur unité native**, au moyen des fractions exactes déjà définies dans le modèle temporel.

Pour une division d'une unité en N positions égales, les positions sont :

`0/N, 1/N, 2/N, …, (N-1)/N`.

- `0/N` est l'ancrage du début de l'unité ;
- `1/N` est le début de la deuxième portion ;
- `2/N` est le début de la troisième portion ;
- etc. ;
- `N/N` est la frontière de fin de l'unité, et non une nouvelle sous-unité.

N est un entier strictement positif et n'est pas limité à une liste prédéfinie. Le même principe permet de représenter les divisions en 2, 3, 4, 5, 6, 7 ou tout autre nombre entier positif de portions.

Pour des durées inégales, les positions sont toujours des fractions exactes rapportées à l'unité. Un dénominateur commun permet de représenter exactement les débuts des segments. Les fractions servent donc à situer les événements dans l'unité ; elles ne constituent pas des numéros de sous-unités indépendants.

Le dénominateur et les fractions sont locaux à l'unité considérée. Une position `1/3` dans une unité signifie un tiers de cette unité, quelle que soit la mesure dans laquelle elle se trouve.

## 7. Les événements

Les événements sont les éléments qui occupent les positions temporelles dans une unité ou ses subdivisions.

Le socle du modèle distingue trois catégories :

- **Note :** événement portant une hauteur et produisant une attaque.
- **Silence :** portion de temps sans hauteur ni attaque.
- **Prolongation :** segment temporel qui prolonge une note précédente sans créer une nouvelle attaque.

Une prolongation reste rattachée à la note qu'elle prolonge. La durée totale de la note comprend ses segments de prolongation, tandis que la conservation des segments permet de préserver l'écriture source.

Le code numérique d'un événement, sa position temporelle et sa durée sont des informations différentes. L'échelle entière des codes est décrite dans [[../../02 - Notation Tonic Sol-fa/06 - Échelle numérique des événements]] ; les positions et durées sont décrites dans [[../../02 - Notation Tonic Sol-fa/05 - Rythme et durée]].

## 7.1 Séparation entre code analytique et métadonnées de lecture

Le code d'événement constitue la valeur analytique de référence du système. Il encode l'identité fonctionnelle de l'événement au niveau musical ou logique de calcul. Cette valeur ne doit pas être modifiée par une variante de lecture, de rendu ou d'interprétation locale.

Les informations complémentaires ne doivent pas réécrire le sens du code. Elles servent uniquement à qualifier le mode de lecture ou l'application d'une règle de rendu. Dans le format MireDo, cette distinction est explicitement représentée par des champs distincts :

- `code` : valeur analytique stable de l'événement ;
- `variant` ou `interpretation` : variante de lecture, de rendu ou d'interprétation associée à cet événement ;
- `scope` : portée de validité de cette variante.

Le champ `scope` détermine si la variante s'applique à un événement précis, à une voix entière, à une mesure ou à la partition. Les valeurs attendues sont techniques et explicites : `event`, `voice`, `measure`, `partition`.

Exemple de représentation technique :

```json
{
  "1": {
    "1": {
      "voix_1": {
        "0/4": {
          "code": 1,
          "variant": "ro",
          "scope": "event"
        }
      }
    }
  }
}
```

Dans cet exemple :
- `code = 1` conserve la valeur analytique de référence ;
- `variant = "ro"` indique une interprétation ou une lecture locale particulière ;
- `scope = "event"` confirme que la variante ne s'applique qu'à cet événement précis.

Cette séparation est obligatoire. Le code reste le support du calcul, de l'analyse, de la comparaison et de la logique de structure ; les informations de variante restent des métadonnées de représentation, sans modifier ni contaminer le code de référence.

## 8. Exemple conceptuel d'organisation

Exemple abstrait d'une mesure contenant deux voix. Dans la première unité de la Soprano, les événements commencent aux positions fractionnaires indiquées :

~~~text
Partition
└── Mesure commune
    ├── Unité 1
    │   ├── Voix Soprano
    │   │   ├── Position 0/3 → Note
    │   │   ├── Position 1/3 → Silence
    │   │   └── Position 2/3 → Note
    │   └── Voix Basse
    │       ├── Position 0/2 → Note
    │       └── Position 1/2 → Prolongation de cette note
    └── Unité 2
        └── Événements des voix dans cette unité
~~~

Les fractions indiquent des positions relatives au début de l'unité native ; elles ne sont pas des numéros de sous-unités. Ainsi, `1/3` désigne le début de la deuxième portion d'une division en trois, et `1/2` le début de la deuxième portion d'une division en deux. La prolongation reste liée à la note précédente et ne crée pas une nouvelle attaque.

Cet exemple illustre uniquement les relations entre les niveaux et le repérage fractionnaire. Il ne fixe ni le nombre d'unités d'une mesure donnée, ni les propriétés JSON à utiliser.

## 8.1 Représentation logique du modèle JSON

Le modèle de données ne doit pas être lu comme une suite de notes flottantes, mais comme une organisation temporelle structurée. La chronologie est commune à la mesure ; l'unité est locale à cette mesure ; la voix est portée par l'unité ; les sous-unités sont des positions à l'intérieur de l'unité.

La structure canonique est donc la suivante :

~~~text
Mesure
└── Unité
    └── Voix
        └── Sous-unité (position fractionnaire)
            └── Événement
~~~

Cette organisation est préférable à une structure où les voix seraient placées au niveau externe de la mesure, car elle garde la bonne hiérarchie temporelle. La voix n'est pas un plan de synchronisation séparé ; elle est un contenu de l'unité, au même titre que la succession des positions temporelles qui la constituent.

### 8.1.1 Cas sans sous-unité

Quand une unité entière est occupée par un seul événement, on n'ajoute pas de sous-unité. L’unité contient alors directement l’événement de cette voix.

```json
{
  "1": {
    "1": {
      "voix_1": {
        "code": 0
      }
    }
  }
}
```

Ici :
- `1` = mesure 1
- `1` = première unité de cette mesure
- `voix_1` = contenu rythmique de la voix dans cette unité
- `code` = événement de toute la durée de l'unité

Le même principe s'applique au silence ou à la prolongation :

```json
{
  "1": {
    "1": {
      "voix_1": {
        "code": -1
      }
    }
  }
}
```

### 8.1.2 Cas avec sous-unités

Quand l'unité est divisée, sa logique est la suivante : l’unité contient la voix, et la voix contient les positions à l'intérieur de l'unité.

```json
{
  "1": {
    "1": {
      "voix_1": {
        "0/2": { "code": 0 },
        "1/2": { "code": 2 }
      }
    }
  }
}
```

Cela correspond à une division en deux parties de l'unité :
- `0/2` : début de l'unité
- `1/2` : milieu / seconde moitié

La subdivision n'est pas limitée à 2. Un même schéma peut être utilisé pour n'importe quel dénominateur entier positif :

```json
{
  "1": {
    "1": {
      "voix_1": {
        "0/3": { "code": 2 },
        "1/3": { "code": 0 },
        "2/3": { "code": 4 }
      }
    }
  }
}
```

Ceci représente une division en trois parties égales d'une unité. Le même principe s'applique à 4, 5, 6, etc. Les fractions décrivent la position réelle dans l'unité et non un index abstrait séparé de la durée.

### 8.1.3 Cas avec plusieurs voix dans la même unité

Les voix restent rattachées à la même unité et à la même mesure commune :

```json
{
  "1": {
    "1": {
      "voix_1": {
        "0/4": { "code": 0 },
        "1/4": { "code": -1 },
        "2/4": { "code": 2 }
      },
      "voix_2": {
        "0/4": { "code": 2 },
        "1/4": { "code": 0 },
        "2/4": { "code": -1 }
      }
    }
  }
}
```

Dans cet exemple :
- la mesure est commune à toutes les voix ;
- l'unité est commune à toutes les voix dans cette mesure ;
- chaque voix a son propre contenu rythmique ;
- les sous-unités gardent leur position interne à cette unité ;
- le code de l'événement représente la note, le silence ou la prolongation selon la documentation.

## 8.2 Décisions validées de conception

Les décisions suivantes sont désormais validées et servent de base pour la conception technique du fichier MireDo :

1. La mesure est commune à toutes les voix.
2. L'unité est locale à la mesure.
3. La voix est contenue dans l'unité, et non placée au niveau externe de la mesure.
4. La sous-unité est une position de l'unité, repérée par une fraction relative à cette unité.
5. Une unité peut être divisée par n, avec n entier strictement positif.
6. Le code d'événement reste l'information analytique de référence.
7. La variante de lecture ou de rendu est conservée séparément du code.
8. Le silence et la prolongation sont des types d'événement distincts et ne sont pas confondus avec les hauteurs.
9. Les barres de mesure et les délimiteurs de structure sont des éléments de notation et de rendu, pas des événements musicaux.
10. Les informations musicales et les informations visuelles sont séparées dans des couches distinctes.

Ces règles orientent directement la structure du fichier et la séparation entre contenu musical et couche de rendu.

## 8.3 Schéma technique concret d'une mesure

Le schéma ci-dessous est une représentation technique concrète, conforme à l'organisation validée. Il ne fixe pas le nom final de chaque propriété de l'implémentation, mais il définit la logique de contenu que le fichier doit conserver.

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
      "reference_note": "quarter",
      "bpm": 72,
      "position": "0/1"
    },
    "reference_tonality": {
      "base": "d",
      "mode": null
    },
    "voices": {
      "soprano": {
        "name": "Soprano",
        "reference_portee": {
          "mode": "numeric",
          "value": 0
        },
        "units": {
          "1": {
            "subunits": {
              "0/4": {
                "code": 0,
                "variant": null,
                "scope": null
              },
              "1/4": {
                "code": -1,
                "variant": null,
                "scope": null
              },
              "2/4": {
                "code": 2,
                "variant": "ro",
                "scope": "event"
              },
              "3/4": {
                "code": 0,
                "variant": null,
                "scope": null
              }
            }
          }
        }
      },
      "alto": {
        "name": "Alto",
        "reference_portee": {
          "mode": "numeric",
          "value": -1
        },
        "units": {
          "1": {
            "subunits": {
              "0/4": { "code": -2 },
              "1/4": { "code": 0 },
              "2/4": { "code": 0 },
              "3/4": { "code": -1 }
            }
          }
        }
      }
    }
  },
  "layout": {
    "barline": {
      "style": "single",
      "start": "|",
      "end": "|",
      "double_end_of_section": false,
      "show_bracket": true
    }
  },
  "annotations": [
    {
      "type": "dynamic",
      "voice": "soprano",
      "position": "0/4",
      "value": "p",
      "scope": "voice"
    },
    {
      "type": "articulation",
      "voice": "alto",
      "position": "2/4",
      "value": "legato",
      "scope": "event"
    }
  ],
  "lyrics": {
    "mode": "under_notes",
    "couplets": [
      {
        "id": 1,
        "voice": "soprano",
        "entries": [
          { "position": "0/4", "text": "Je" },
          { "position": "1/4", "text": "vais" },
          { "position": "2/4", "text": "au" },
          { "position": "3/4", "text": "chant" }
        ]
      }
    ]
  }
}
```

Dans ce schéma :

- `measure` conserve la logique de la mesure, de la signature, du tempo et des voix.
- `voices` contient le cœur de la structure musicale : unités, sous-unités, positions et codes.
- `layout` conserve les éléments de représentation visuelle, notamment les barres et les options de rendu.
- `annotations` et `lyrics` représentent les informations supplémentaires distinctes du code analytique.
- `variant` et `scope` restent des métadonnées de lecture, sans modifier la valeur du code.

Cette séparation est la règle de conception à préserver dans le futur format `.mrd`.

## 8.4 Gestion des paroles dans le modèle MireDo

Les paroles sont une information supplémentaire attachée à la structure musicale, mais elles ne sont pas des événements musicaux de calcul. Elles ne portent ni hauteur, ni code d'événement, ni durée propre. Leur rôle est d'associer un texte à une position musicale, à une unité ou à une voix donnée.

Le schéma technique doit donc distinguer :

- le noyau musical : mesure, voix, unité, sous-unité, code d'événement ;
- la couche des paroles : texte, couplets, portée, alignement.

La documentation Tonic Sol-fa impose les règles suivantes :

1. Les paroles peuvent être communes à plusieurs voix ou propres à une voix.
2. Une œuvre peut contenir plusieurs couplets associés à la même musique.
3. Les couplets sont identifiés séparément.
4. Les paroles ne doivent pas dupliquer la structure musicale.
5. Les paroles restent organisées au niveau des unités musicales.
6. Les mélismes peuvent être portés directement sur les notes concernées sans modifier la nature de la note.
7. Une reprise musicale peut avoir des paroles différentes selon l'occurrence.
8. Les textes affichés sous les notes et les textes affichés sous la partition constituent deux présentations indépendantes.

Les paroles doivent donc être traitées comme un bloc fonctionnel autonome du format MireDo, et non comme un sous-élément de l'événement lui-même.

### 8.4.1 Mélisme : propriété des notes, pas du texte

Le mélisme est explicitement décrit comme une indication portée directement sur les notes concernées. La documentation précise que cette indication est propre à la voix concernée et qu'elle ne modifie ni la hauteur ni la durée des notes.

Cette règle impose une conséquence technique directe : le mélisme ne doit pas être encodé dans le bloc des paroles comme un attribut du texte. Il doit être porté par les notes ou par leurs positions musicales concernées.

Le bon modèle est donc :

- `lyrics` contient le texte et la syllabisation ;
- `event` / `note` contient une propriété `melisma` lorsqu'une syllabe se prolonge sur plusieurs notes ;
- la note conserve son `code` analytique inchangé ;
- le mélisme ne change ni la hauteur ni la durée de la note.

Exemple technique conforme :

```json
{
  "measure": {
    "index": 1,
    "voices": {
      "soprano": {
        "units": {
          "1": {
            "subunits": {
              "0/4": {
                "code": 0,
                "melisma": {
                  "syllable": "Je",
                  "start": true,
                  "continue": false
                }
              },
              "1/4": {
                "code": 2,
                "melisma": {
                  "syllable": "Je",
                  "start": false,
                  "continue": true
                }
              },
              "2/4": {
                "code": 4,
                "melisma": {
                  "syllable": "Je",
                  "start": false,
                  "continue": true
                }
              }
            }
          }
        }
      }
    }
  },
  "lyrics": {
    "couplets": [
      {
        "id": 1,
        "voice": "soprano",
        "entries": [
          { "position": "0/4", "text": "Je" }
        ]
      }
    ]
  }
}
```

Dans cet exemple :

- la syllabe est définie dans le bloc `lyrics` ;
- le fait qu'elle continue sur plusieurs notes est porté par la propriété `melisma` sur chaque note concernée ;
- le code musical reste constant ;
- la durée et la hauteur des notes restent inchangées.

Cette représentation est conforme à la documentation et évite de confondre :

- l'objet textuel de la syllabe ;
- la structure rythmique et chromatique de la note ;
- le marqueur de prolongation d'une même syllabe sur plusieurs notes.

### 8.4.2 Représentation technique des paroles

La représentation la plus fidèle à la documentation reste la suivante :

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
          { "position": "1/4", "text": "vais" },
          { "position": "2/4", "text": "au" },
          { "position": "3/4", "text": "chant" }
        ]
      },
      {
        "id": 2,
        "voice": "soprano",
        "entries": [
          { "position": "0/4", "text": "I" },
          { "position": "1/4", "text": "go" },
          { "position": "2/4", "text": "to" },
          { "position": "3/4", "text": "sing" }
        ]
      }
    ],
    "shared": null
  }
}
```

Cette structure conserve la logique suivante :

- les paroles sont rattachées à une position musicale ;
- chaque couplet reçoit son propre identifiant ;
- la musique reste indépendante des paroles ;
- la présentation sous les notes et la présentation sous la partition restent distinctes.

Lorsque les paroles sont communes à plusieurs voix, la structure peut être la suivante :

```json
{
  "lyrics": {
    "mode": "under_notes",
    "shared": {
      "voice_scope": ["soprano", "alto"],
      "entries": [
        { "position": "0/4", "text": "Nous" },
        { "position": "1/4", "text": "chantons" }
      ]
    }
  }
}
```

Cette logique garde une stricte séparation entre :

- les données musicales calculables ;
- les données de texte et d'édition ;
- les modes de présentation.

## 8.5 Catégories fonctionnelles des informations musicales supplémentaires

La documentation Tonic Sol-fa distingue explicitement plusieurs familles d'informations supplémentaires, sans les confondre entre elles ni avec le noyau musical. La logique de MireDo doit conserver cette séparation fonctionnelle.

Les catégories suivantes sont validées et doivent être traitées comme des blocs distincts dans le format :

1. **Nuances et dynamique**
   - p, mp, mf, f, ff, etc.
   - crescendo, diminuendo, hairpin, soufflet, lignes progressives.
   - Elles modifient l'intensité ou la progression de l'intensité, sans modifier la hauteur ni le rythme.

2. **Tempo et indications de mouvement**
   - marque métronomique, texte verbal de tempo, changement ponctuel, ligne progressive, a tempo, ritenuto, rubato, accelerando, ritardando.
   - La référence conventionnelle du tempo est la noire par minute ; le texte affiché et la valeur interprétée doivent rester distincts.

3. **Articulations et accents**
   - staccato, accent, tenuto, marcato, legato.
   - Elles modifient la façon d'exécuter la note, sans modifier son code analytique.

4. **Ornements**
   - trilles, mordants, gruppetti, lignes d'ornement.
   - Ils sont des éléments d'exécution et de décoration, distincts du code nominal de la note.

5. **Notes de grâce**
   - appoggiature, acciaccaturas, notes de grâce before/after.
   - Elles sont des événements musicaux particuliers, mais distincts des notes principales.

6. **Reprises, sauts et repères**
   - D.C., D.S., Fine, Coda, To Coda, Segno, repères de parcours.
   - Ce sont des objets structurels de lecture, et non des notes ou des hauteurs.

7. **Texte libre et annotations**
   - textes d'expression, remarques, indications non structurales.
   - Elles ne doivent pas être confondues avec les objets de lecture ou les valeurs analytiques.

8. **Mise en page et rendu visuel**
   - barline, double barre, crochet, système, rupture de ligne, affichage par défaut ou non.
   - Ces informations appartiennent à la couche de rendu et ne constituent ni des notes ni des événements de lecture.

La règle de conception est la suivante :

- le noyau musical contient les mesures, les voix, les unités, les sous-unités et les événements ;
- les catégories ci-dessus sont conservées dans des blocs distincts ;
- le rendu visuel est séparé dans une couche `layout` ;
- les objets d'information supplémentaire ne doivent pas fusionner leur rôle fonctionnel avec le code analytique.

L'organisation technique la plus fidèle est donc la suivante :

```json
{
  "measure": {
    "index": 1,
    "voices": {
      "soprano": {
        "units": {
          "1": {
            "subunits": {
              "0/4": { "code": 0 }
            }
          }
        }
      }
    }
  },
  "annotations": {
    "dynamics": [],
    "tempo": [],
    "articulations": [],
    "ornaments": [],
    "grace_notes": [],
    "repeats": [],
    "text": []
  },
  "layout": {
    "barline": {
      "style": "single",
      "start": "|",
      "end": "|"
    }
  }
}
```

Chaque catégorie conserve les propriétés requises par la documentation :

- identité fonctionnelle ;
- association à une unité, une voix, une plage ou une mesure ;
- portée de validité ;
- contenu de la valeur ou du symbole ;
- présentation graphique ;
- interprétation de lecture, si applicable.

Cette séparation est obligatoire pour conserver le sens musical sans mélanger le calcul, la lecture et la présentation.

## 9. Ce qui relève de cette organisation et ce qui n'en relève pas

Cette hiérarchie décrit l'organisation interne des données temporelles du fichier. Elle ne doit pas être confondue avec :

- la syntaxe écrite Tonic Sol-fa (barre de mesure, séparateurs, signes de division et de prolongation) ;
- les règles musicales qui déterminent la durée d'une note, d'un silence ou d'une prolongation ;
- la mise en page graphique des portées et des systèmes ;
- le choix de saisie compacte ou explicite dans l'éditeur ;
- les noms définitifs des propriétés JSON.

La signature rythmique et la disposition de notation restent distinctes. De même, le regroupement visuel ou notationnel des unités ne crée pas une durée supplémentaire et ne doit pas dupliquer les événements.

## 10. Principes à préserver dans le futur fichier .mrd

1. Une chronologie de mesures commune à toute la partition.
2. Une seule occurrence de chaque mesure dans cette chronologie.
3. Les contenus des voix rangés dans la mesure commune correspondante.
4. Les unités natives rangées dans chaque contenu de voix, au niveau de la mesure.
5. Les voix contenues par l'unité, et non placées à l'extérieur du cadre temporel de l'unité.
6. Les sous-unités rattachées à leur unité native.
7. Une unité pouvant être divisée par n, avec n entier strictement positif, selon la structure réelle de la durée.
8. Les événements rattachés à leur position dans l'unité.
9. Les notes, silences et prolongations distingués sans les confondre.
10. Les positions et durées représentées exactement, sans nombres flottants.
11. Le code analytique est distinct des métadonnées de lecture, de rendu ou d'interprétation.
12. Les variantes de lecture sont associées à une portée explicite (`event`, `voice`, `measure`, `partition`).
13. Les informations musicales séparées des préférences de mise en page.
14. Aucune propriété ou clé JSON définitive n'est imposée par ce document.

Ce document fixe donc une logique d'organisation du modèle MireDo. Il prépare la définition du schéma du fichier sans anticiper les noms de champs ni trancher les questions de sérialisation encore ouvertes.
