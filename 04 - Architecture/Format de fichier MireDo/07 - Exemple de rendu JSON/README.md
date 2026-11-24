# 🎵 Prototype de rendu visuel — Format JSON MireDo

Ce dossier contient un prototype autonome de rendu visuel pour le format MireDo, en stricte conformité avec le modèle objet JSON validé dans [`06 - Modèle objet JSON MireDo.md`](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/06%20-%20Modèle%20objet%20JSON%20MireDo.md).

---

## 1. Objectif du prototype

- Démontrer la faisabilité d'un rendu visuel de partition en notation **Tonic Sol-fa** directement depuis le modèle objet JSON natif de MireDo.
- Respecter l'échelle entière des événements **ℤ** (`-1` = silence, `-2` = prolongation, `0` = référence `d`, entiers chromatiques relatifs).
- Séparer strictement le cœur musical (`document.partition.measures`), les informations supplémentaires (`lyrics`, `annotations`) et le rendu visuel (`layout`).
- Produire un affichage fidèle aux partitions réelles de chant choral (style SATB malgache, accolade `{`, séparateurs de temps `:`, barres de mesure, mélismes soulignés et paroles sous chaque système).

---

## 2. Différence entre le modèle JSON actuel et l'ancien format `.mrd`

| Caractéristique | Ancien format `.mrd` du studio | Modèle Objet JSON MireDo (actuel) |
| :--- | :--- | :--- |
| **Format** | Fichier texte propriétaire semi-structuré | JSON standardisé avec hiérarchie orientée objet |
| **Code analytique** | Absent ou implicite dans les caractères texte | Code d'événement analytique sur l'axe entier ℤ (`code: 0`, `-1`, `-2`, etc.) |
| **Hiérarchie temporelle** | Implicite | `Measure` (index entier) $\rightarrow$ `Voice` $\rightarrow$ `Unit` (index 1..n) $\rightarrow$ `SubUnit` (fraction `position`) $\rightarrow$ `Event` |
| **Paroles (`lyrics`)** | Mélangées ou par directive texte | Objet dédié `lyrics` séparé du contenu musical |
| **Annotations** | Directives éparses | Objet structuré `annotations` (dynamiques, tempo, repères, modulations) |
| **Mise en page (`layout`)** | Rigide | Objet `layout` indépendant (`barline`, `showBracket`, `lineBreaks`) |

---

## 3. Structure du document JSON officiel

```json
{
  "document": {
    "format": "mrd",
    "version": "0.1",
    "partition": {
      "id": "p-446",
      "title": "446. Atolotro anao ny tenako, ry Raiko",
      "measures": [
        {
          "index": 1,
          "signature": { "numerator": 4, "denominator": 4, "display": "4/4" },
          "tempo": { "referenceNote": "quarter", "bpm": 76, "position": "0/1" },
          "voices": [
            {
              "id": "soprano",
              "name": "Soprano",
              "referencePortee": { "mode": "numeric", "value": 0 },
              "units": [
                {
                  "index": 1,
                  "subunits": [
                    { "position": "0/1", "event": { "code": -7, "kind": "note", "label": "s_1" } }
                  ]
                }
              ]
            }
          ]
        }
      ],
      "lyrics": { "mode": "under_notes", "shared": [ ... ] },
      "annotations": { "tempo": [ ... ], "text": [ ... ] },
      "layout": { "showBracket": true, "lineBreaks": [5, 10, 15, 20] }
    }
  }
}
```

---

## 4. Fichiers du prototype

- [**`sample.json`**](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/07%20-%20Exemple%20de%20rendu%20JSON/sample.json) / [**`partition-446.json`**](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/07%20-%20Exemple%20de%20rendu%20JSON/partition-446.json) : Partition réelle n°446 entièrement codée selon le modèle objet JSON officiel.
- [**`index.html`**](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/07%20-%20Exemple%20de%20rendu%20JSON/index.html) & [**`render.html`**](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/07%20-%20Exemple%20de%20rendu%20JSON/render.html) : Visualiseur web avec import de fichiers JSON.
- [**`render.css`**](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/07%20-%20Exemple%20de%20rendu%20JSON/render.css) : Styles typographiques Tonic Sol-fa SATB.
- [**`render.js`**](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/07%20-%20Exemple%20de%20rendu%20JSON/render.js) : Moteur de rendu décodant l'échelle ℤ et générant la partition HTML.
- [**`serve.py`**](file:///home/tsikynyantsa/Projets/ConceptionMireDo/04%20-%20Architecture/Format%20de%20fichier%20MireDo/07%20-%20Exemple%20de%20rendu%20JSON/serve.py) : Serveur local HTTP.

---

## 5. Exécution locale

```bash
cd "/home/tsikynyantsa/Projets/ConceptionMireDo/04 - Architecture/Format de fichier MireDo/07 - Exemple de rendu JSON"
python3 serve.py
```

Puis ouvrir dans le navigateur :
👉 **`http://localhost:8000/`**
