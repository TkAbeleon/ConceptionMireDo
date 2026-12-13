# MireDo v2 — TODO (reprises D.C., S_x, D.S._x)

Mis à jour le 2026-12-13. Une tâche n'est « terminée » que si elle a été réellement vérifiée (test automatisé ou vérification DOM indiquée).

## TERMINÉ

- **Positionnement des reprises selon la notation Tonic Sol-fa** — les points proposés proviennent des frontières rythmiques calculées par le parseur à partir de `.` et `,`. Le début de l'unité (`0/1`) n'est plus présenté comme une sous-unité ; une unité simple est ancrée automatiquement à son début. La fin (`1/1`) est disponible uniquement à la fin de la dernière note de la dernière unité lorsqu'elle atteint exactement cette frontière. Le modèle, la chronologie et le rendu prennent en charge cette position de fin. Tests ajoutés pour `|d:d:d.|`, une unité simple et `|d:d:d:d,.d|`.
- **Silence des voix au 2ᵉ passage du D.C.** — cause trouvée et corrigée dans `src/domain/timeline.js` (table de tempo à `startSeconds` NaN dès deux points de tempo). Vérifié : l'ancien code ne programmait que 20 notes sur 52 ; le nouveau programme toutes les notes. Tests : `tests/reprises.test.js` (faux `AudioContext`, oscillateurs réellement programmés, 4 voix ensemble au 2ᵉ passage, avec et sans tempo).
- **D.C.** — retour au début, position sur sous-unité, durée totale, progression et curseur (`scoreBeatAtPlaybackBeat`), paroles du passage 2 (tests).
- **S_x et D.S._x** — modèle (`addReprise`, `updateReprise`, `removeReprise`, `listReprises`, `linkSegnos`), moteur de sauts à segments, S_1/D.S._1, S_2/D.S._2, plusieurs marqueurs, D.C. combiné, sous-unités, références manquantes, numéros invalides/dupliqués, D.S._x avant S_x, absence de boucle infinie (tests).
- **Compatibilité JSON** — anciens D.C. sans `id` migrés à l'ouverture ; sauvegarde → réouverture sans perte ; fichier 446 inchangé (tests).
- **Rendu** — rangée commune d'indications au-dessus des voix, alignée sur l'unité et la sous-position (en %), invalide signalé, éditeur et visualiseur (tests de rendu ; bundle du visualiseur chargé dans jsdom : 3 marques affichées, sélecteur de passage visible).
- **Interface de création** — clic sur une unité de la voix supérieure → commande « Ajouter une indication » → type, numéro, sous-unité obligatoire ; modifier / déplacer / supprimer ; doublon refusé ; lecture seule sans commande. Vérifié par `scripts/smoke-reprise-ui.mjs` (jsdom, 15 vérifications).
- Tests existants : aucune régression (un test de rendu mis à jour : la marque « D.C. 3/4 » en cellule est remplacée par la marque de la rangée commune).

## À TERMINER

| Fonctionnalité | Fichier / module | Ce qui manque exactement | Priorité |
|---|---|---|---|
| Vérification dans un vrai navigateur | `src/ui/reprise-ui.js`, `styles/main.css` | L'interface a été vérifiée dans jsdom uniquement : positionnement de la fenêtre contextuelle (`pageX/pageY`), débordement sur petit écran et au clavier non testés visuellement. | haute |
| Comparaison avec l'image de référence | `src/ui/render.js`, `styles/main.css` | L'image jointe au cahier des charges n'a pas été transmise à l'outil de travail : le rendu suit la description écrite. À comparer (taille, indice de S_x / D.S._x, trait de repère) puis ajuster. | haute |
| Ancienne carte « Da Capo » du ruban | `index.html`, `src/app.js` | Fonctionne (ids conservés) mais double la nouvelle interface ; à fusionner dans « Indications de reprise » après validation. | basse |

## À FAIRE

| Fonctionnalité | Fichier / module | Ce qui manque exactement | Priorité |
|---|---|---|---|
| Double barre associée à S_x / D.S._x | `src/domain/model.js`, `src/ui/render.js` | Propriété optionnelle (ex. `doubleBar`) pour tracer une double barre verticale traversant les voix à la position d'une indication. Seule la double barre de fin de mesure existante (`endBar: '||'`) est rendue. | moyenne |
| « al Fine » / « al Coda » | `src/domain/timeline.js` | Après un saut la lecture va toujours jusqu'à la fin de la partition ; pas de Fine ni de Coda. | moyenne |
| Paroles au-delà du 2ᵉ passage | `src/domain/model.js`, `src/app.js` | Les passages ≥ 2 utilisent les paroles du passage 2 ; pas de variantes pour un 3ᵉ passage. | basse |
| Test navigateur automatisé en CI | `.github/workflows/miredo-v2-tests.yml`, `package.json` | Le test de fumée jsdom n'est pas exécuté par GitHub Actions (jsdom non déclaré comme dépendance). Ajouter jsdom en devDependency ou un test Playwright. | moyenne |
| Déplacement par glisser-déposer | `src/ui/reprise-ui.js` | Le déplacement se fait par le formulaire (mesure / unité / sous-unité) ; pas de glisser-déposer. | basse |
| Recherche temporelle (seek) | `src/services/player.js` | Pas de déplacement du curseur dans la lecture (limite existante du lecteur). | basse |
| Test audio dans un vrai navigateur | `src/services/player.js` | La programmation audio est testée avec un faux `AudioContext` ; l'écoute réelle (Chrome/Firefox/Safari) n'a pas été faite. | haute |
