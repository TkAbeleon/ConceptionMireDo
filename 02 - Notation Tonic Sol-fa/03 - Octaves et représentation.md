# Octaves et représentation

## État

<badge color="success">Validé</badge> Utilisation de suffixes numériques pour exprimer le déplacement d'octave dans la notation de MireDo. L'absence de suffixe désigne la note dans l'octave de référence propre à la voix.

La référence numérique de portée fixe cette octave de base pour la lecture :
- `0` (clé de Sol) : octave de base ;
- `-1` (clé de Fa) : une octave plus bas ;
- `+1` : une octave plus haut ;
- chaque unité de référence déplace le registre d'une octave, soit 12 demi-tons.

Pour la conversion audio, avec la référence tonale `C`, la valeur chromatique 0 est ancrée sur MIDI 60. Le registre de la voix et le suffixe d'octave s'ajoutent à cette hauteur de base.

<badge color="warning">À préciser</badge> Limites numériques autorisées et convention exacte de rendu typographique.

## Convention numérique

Une note sans suffixe est écrite dans l'octave de référence. Les suffixes indiquent le déplacement par rapport à cette octave :

| Écriture numérique | Interprétation |
|---|---|
| `d` | `d` dans l'octave de référence |
| `d1` | `d` une octave plus haut |
| `r1` | `r` une octave plus haut |
| `m2` | `m` deux octaves plus haut |
| `d_1` | `d` une octave plus bas |
| `s_2` | `s` deux octaves plus bas |
| `di_1` | `di` une octave plus bas |
| `di1` | `di` une octave plus haut |

Le nombre exprime un déplacement en octaves ; le suffixe positif indique le sens aigu et le nombre précédé d'un soulignement indique le sens grave.

**Précision :** l'octave de référence est désignée implicitement par l'absence de suffixe. Elle est déterminée par la référence numérique de portée de la voix. La hauteur absolue dépend ensuite de la référence tonale de la partition et du registre de cette voix ; pour la lecture, la référence tonale `C` et la référence de portée `0` ancrent la valeur chromatique 0 sur MIDI 60.

## Rendu typographique souhaité

Le stockage et la saisie numériques doivent pouvoir être rendus sous une forme typographique avec exposant ou indice :

| Forme numérique | Rendu |
|---|---|
| `d1` | d¹ |
| `d_1` | d₁ |
| `di_1` | di₁ |
| `di1` | di¹ |

Le rendu est une représentation visuelle ; il ne doit pas modifier la valeur stockée ni la graphie de base.

## Relation avec la notation traditionnelle

La notation Tonic Sol-fa peut également utiliser des apostrophes pour les octaves supérieures et des virgules pour les octaves inférieures. MireDo privilégie une notation numérique explicite dans la saisie et les données, plus facile à taper et à parser.

Une couche de rendu pourra proposer une présentation inspirée de la notation traditionnelle.

## Préservation de l'identité

Une note comme `ti_1` peut produire une hauteur équivalente à un `d` situé dans une autre octave selon le contexte tonal. MireDo ne doit pas remplacer automatiquement `ti_1` par `d` : l'orthographe Sol-fa doit être conservée.

## Questions ouvertes

- Quel est le domaine numérique autorisé pour le déplacement d'octave ?
- Le suffixe `0` doit-il être accepté ou omis ?
- Comment gérer les espaces ou séparateurs entre note et suffixe ?
- Le rendu traditionnel apostrophe/virgule sera-t-il un thème alternatif ou une sortie dédiée ?
- Comment le contexte musical associe-t-il l'octave de référence à une hauteur absolue ?
