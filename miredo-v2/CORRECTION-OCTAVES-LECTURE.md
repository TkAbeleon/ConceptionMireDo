# Correction à faire : octave de lecture par voix (référence de portée)

**Statut : diagnostic uniquement, rien n'a été corrigé.**

## Problème observé
À la lecture, toutes les voix sonnent dans la même octave, celle du soprano (clé de Sol). Changer la référence de portée d'une voix (0, -1, etc.) dans l'interface ne change pas la hauteur entendue.

## Cause (confirmée dans le code)
`miredo-v2/src/domain/timeline.js`, dans `buildTimeline`, ligne ~113 :

```js
midi: 60 + offset + coordinateFromCode(slot.event.code),
```

La hauteur dépend de la référence tonale (`offset`) et de la coordonnée de la note, mais **jamais de `voice.referencePortee.value`**. Cette valeur est bien stockée (`model.js`, valeurs par défaut S=0, A=0, T=-1, B=-1) et modifiable dans l'interface (`app.js`, `#voice-reference`), mais personne ne la lit : `player.js` utilise `note.midi` tel quel.

## Documents qui décident
- `02 - Notation Tonic Sol-fa/05 - Représentation numérique des hauteurs.md`, **§5 « Référence de portée propre à chaque voix »** : 0 = clé de Sol, -1 = clé de Fa, « selon la même logique numérique » pour les autres valeurs ; S/A = 0, T/B = -1.
- `02 - Notation Tonic Sol-fa/06 - Voix et portées.md` : séparation entre nom de voix, référence de portée et hauteur de registre.
- `02 - Notation Tonic Sol-fa/03 - Octaves et représentation.md` : le décalage d'octave écrit (`d_1`, `d1`) est un nombre d'octaves ; la question « comment le contexte associe l'octave de référence à une hauteur absolue » y reste **ouverte**.

**Lacune de la doc :** elle ne dit pas combien de demi-tons vaut un pas de référence de portée.

## Correction proposée (à valider)
Un pas de référence de portée = **une octave (12 demi-tons)**. Cohérent avec les données : en La♭ (partition 446), soprano `d` = La♭4 (MIDI 68), ténor `d` = La♭3 (56), basse `d_1` = La♭2 (44).

1. Dans `buildTimeline`, avant la boucle des mesures d'une voix :
   ```js
   const staffOctave = Number(voice.referencePortee?.value ?? 0) || 0;
   ```
2. Remplacer la ligne ~113 par :
   ```js
   midi: 60 + offset + 12 * staffOctave + coordinateFromCode(slot.event.code),
   ```
3. Tests dans `tests/timeline.test.js` : une voix à `-1` sonne 12 demi-tons sous la même note à `0` ; `0` inchangé (les tests existants à MIDI 60 restent valides) ; une référence modifiée change la hauteur.
4. Mettre à jour le commentaire d'en-tête de `timeline.js` (« choix de lecture provisoire ») et ajouter une entrée au `Journal des décisions` : la règle « 1 pas = 1 octave » est provisoire jusqu'à validation dans le document 05 §5.
