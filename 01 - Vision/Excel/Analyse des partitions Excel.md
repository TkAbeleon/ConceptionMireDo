# Analyse des partitions Sol-fa écrites avec Excel

## Objet

Cette note rassemble les observations tirées des classeurs Excel présents dans ce dossier. Elle sert de référence visuelle et documentaire pour comprendre les usages réels de l’écriture Sol-fa et leur mise en page. Les constats ci-dessous ne définissent pas à eux seuls la grammaire du format MireDo.

## Corpus parcouru

Le dossier contient 13 fichiers `.xlsx`, correspondant à 11 classeurs distincts :

- `Fanilo_sy_Mpitarika.xlsx` et `Fanilo_sy_Mpitarika (1).xlsx` sont identiques.
- `indro haniraka ny irako aho.xlsx` et `indro haniraka ny irako aho (1).xlsx` sont identiques.

Chaque classeur observé contient une feuille principale. Les partitions y sont composées dans une grille de cellules, avec du texte, des cellules fusionnées et une mise en forme qui sert à placer les éléments visuellement. Ce corpus ne révèle pas un modèle de notes structuré comparable à un objet musical : le sens dépend aussi des rangées, des colonnes, des espacements et du contexte.

## Éléments récurrents de l’écriture

Les exemples montrent notamment :

- Les degrés `d r m f s l t`, souvent en minuscules.
- Des degrés altérés écrits avec `i`, par exemple `di`, `fi`, `ri` ou `si`. On rencontre aussi des formes comme `te` et `ta`. Ces exemples ne suffisent pas à établir une table exhaustive des altérations.
- Des apostrophes après certaines syllabes pour des notes plus aiguës (`d'`, `r'`) et des virgules pour des notes plus graves (`s,`, `t,`). C’est la graphie visible dans ces partitions Excel ; elle ne doit pas être confondue avec la syntaxe d’entrée MireDo actuelle (`d1`, `d_1`).
- `:` comme séparateur récurrent dans les motifs rythmiques et `|` comme barre de séparation. Les deux signes ont des rôles visuels distincts dans les exemples.
- Des points dans des motifs comme `d.r`, `.s,` ou `d.,d`, parfois attachés à une syllabe et parfois séparés par une frontière de cellule.
- Des tirets longs (`─`, `―`) associés à la prolongation ou à la continuité du son dans plusieurs partitions.
- Des indications de reprise ou de navigation telles que `D.S`, `$₁`, `$₂` et `$₃`. Leur interprétation précise doit être vérifiée partition par partition avant d’en faire une règle de format.

Les cellules peuvent regrouper plusieurs signes (par exemple plusieurs syllabes et séparateurs). Une extraction qui concatène les textes des cellules perd donc une partie de la segmentation visible et peut rendre les points ou tirets ambigus.

## Organisation des voix et des paroles

Plusieurs partitions présentent des blocs de quatre rangées musicales, puis une ou plusieurs rangées de paroles. C’est visible notamment dans `LEHIBE.xlsx`, `Antsoy_antsoy_Jesosy.xlsx`, `Ho ao an-danitra paradisa.xlsx`, `Mitory.xlsx` et `Fanilo_sy_Mpitarika.xlsx`.

Cette organisation indique une logique de présentation en voix superposées, suivies de paroles associées au passage. Elle ne garantit pas que chaque syllabe soit alignée horizontalement avec une note précise :

- les paroles peuvent être réparties sur plusieurs rangées ;
- différentes phrases peuvent occuper des zones ou colonnes distinctes ;
- les cellules fusionnées et les espacements modifient l’alignement ;
- certaines paroles sont associées à un groupe musical sans correspondance note-à-syllabe explicite.

Il faut donc traiter la position des paroles dans Excel comme une information de mise en page et de regroupement. Quand l’alignement exact n’est pas visible, on peut déduire le lien depuis le bloc musical et le contexte de la partition, mais il faut conserver cette déduction comme incertaine plutôt que d’inventer un alignement précis. Cela rejoint la conception MireDo où les paroles ne sont pas nécessairement attachées une à une à chaque note.

## Exemples utiles

| Classeur | Observation |
| --- | --- |
| `LEHIBE.xlsx` | Blocs de quatre rangées musicales suivis de rangées de paroles ; plusieurs occurrences de `:` et `|`, et des notes avec apostrophe ou virgule d’octave. |
| `Antsoy_antsoy_Jesosy.xlsx` | Répétition de blocs musicaux et de paroles ; des phrases distinctes peuvent être placées côte à côte, sans alignement syllabique uniforme. |
| `Ho ao an-danitra paradisa.xlsx` | Exemple clair de blocs de quatre rangées, paroles sur les rangées suivantes, et emploi de tirets de prolongation. |
| `Mitory.xlsx` | Motifs comportant des points en tête ou entre syllabes ; les paroles forment des rangées séparées. |
| `Ilao.xlsx` | Montre que les paroles peuvent être éloignées des rangées de notes et que le contexte de page reste nécessaire. |
| `noely.xlsx` | Présence d’indications telles que `$₁`, `$₂`, `$₃` et `D.$₁`, en plus des rangées musicales. Leur rôle exact reste à confirmer. |
| `408.xlsx` | La mise en page comporte notamment le symbole `⩀` ; ne pas lui attribuer un sens général sans autre source. |
| `Solfa44.xlsx` | La feuille est principalement une grille de cellules et de séparateurs visuels ; elle n’apporte pas ici d’exemple textuel exploitable pour établir une règle de notation supplémentaire. |

## Rapport avec MireDo

Ces classeurs sont des sources utiles pour comprendre les conventions d’écriture, le regroupement des voix, les paroles et l’apparence d’une partition. Ils ne doivent pas imposer automatiquement la structure interne de MireDo : certaines conventions d’Excel relèvent de la composition visuelle, et les limites de cellules ne sont pas nécessairement des limites musicales.

Pour les règles de format MireDo, il faut distinguer :

1. **Ce qui est directement observé** dans les classeurs (graphies et placement visible).
2. **Ce qui est déduit** du contexte (association d’une phrase à un passage, rôle probable d’un signe).
3. **Ce qui est déjà défini par MireDo** dans ses documents de conception et sa syntaxe d’entrée.

En cas d’écart, conserver la graphie Excel comme référence historique/visuelle, et se reporter aux documents de conception MireDo pour la syntaxe et le modèle de données.

## Détail technique à ne pas prendre pour une convention musicale

Les deux copies de `Fanilo_sy_Mpitarika.xlsx` contiennent une formule affichant `#VALUE!` en `J8`. C’est une anomalie de feuille de calcul, pas un symbole ou une règle Sol-fa.
