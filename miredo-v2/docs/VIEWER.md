# MireDo Viewer — composant portable

Visualiseur de partitions en lecture seule avec écoute audio. Il réutilise le modèle, le parseur, le rendu et le lecteur Web Audio de MireDo v2.

## Démonstration
Depuis `miredo-v2`, lancer un serveur statique (par exemple `python3 -m http.server 8000`) et ouvrir `http://localhost:8000/viewer.html`. La page charge l’exemple 446 et permet de choisir un fichier local .mrd/.json. Web Audio démarre après un clic sur Lecture, conformément aux règles des navigateurs.

## API ES module
```js
import { mount } from './src/viewer/index.js';
const viewer = mount(document.querySelector('#partition'), {
  source: '/uploads/partition.mrd',
  options: { showVoiceNames: false, showBrace: true, showPlayback: true }
});
await viewer.ready;
viewer.play();
viewer.pause();
viewer.stop();
viewer.setTempo(96);
viewer.setVolume(0.7);
viewer.setVoiceMuted('soprano', true);
viewer.setVoiceNamesVisible(true);
viewer.setLyricPass(2);
viewer.destroy();
```
`source` accepte une URL, un objet JSON MireDo, une chaîne JSON ou un File/Blob. `load(source)` remplace la partition. `destroy()` arrête la lecture, ferme l'AudioContext, arrête l'animation, déconnecte ResizeObserver et retire les écouteurs.

## Options
- `showVoiceNames` (false) : noms masqués par défaut.
- `showVoiceNamesToggle` (true) : afficher la case d'activation.
- `showBrace` (true) : forcer l'accolade.
- `showPlayback`, `showTempo`, `showVolume`, `showVoiceControls`, `showProgress`, `showLyricPassSelector` (tous true) : visibilité des commandes.
- `couplet` : identifiant du couplet initial, sinon le premier couplet.

## Bundle portable
`npm run build:viewer` génère `dist/miredo-viewer.js` (global `MireDoViewer`), `dist/miredo-viewer.esm.js`, `dist/miredo-viewer.css` et `dist/version.json`. Le bundle JS embarque les modules métier nécessaires. Le CSS est isolé sous `.mrd-viewer`. Copier ces fichiers dans le site hôte ; aucun backend, CDN ou runtime Node n'est nécessaire.

```html
<div id="partition"></div>
<link rel="stylesheet" href="/assets/miredo-viewer.css">
<script src="/assets/miredo-viewer.js"></script>
<script>
const viewer = MireDoViewer.mount(document.querySelector('#partition'), {source:'/uploads/partition.mrd'});
</script>
```
Plusieurs appels à `mount` créent des instances indépendantes. Les URL externes doivent autoriser CORS ; pour WordPress, préférer un fichier servi depuis le même site.

## Lecture seule et compatibilité
Les notes sont des spans non interactifs ; aucune cellule contenteditable, commande de suppression ou sauvegarde n'est présente. Le visualiseur clone les données et ne réécrit jamais le fichier source. Les formats de travail 0.1 et 0.2 sont acceptés ; le schéma natif définitif .mrd n'est pas figé.

La lecture réutilise `createMireDoPlayer` et `buildTimeline`, y compris la position fractionnaire du D.C., les sauts S_x / D.S._x, leur rendu en rangée commune au-dessus des voix et les variantes de paroles. Il n'y a pas de recherche temporelle (seek) car le lecteur partagé ne propose pas encore cette API.

## Validation
`npm test` vérifie les fonctions métier et le rendu. Tester aussi la page dans un navigateur réel pour valider l'aspect, la lecture audio, le D.C. et la destruction d'une instance. Les tests unitaires ne remplacent pas cette validation visuelle/audio.
