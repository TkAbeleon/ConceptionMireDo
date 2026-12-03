GÉNÉRATEUR DE TABLEAUX RYTHMIQUES
=================================

RÔLE
----
Petit outil autonome de composition de tableaux textuels rythmiques.
Il reprend le principe visuel de colonnes fixes et de champs de saisie indépendants.
Ce générateur n'est pas l'éditeur de partition MireDo et ne produit pas un fichier natif .mrd.

FICHIERS
-------
- index.html : structure de la page et choix des signatures
- style.css  : présentation, grille, marqueurs et impression
- script.js  : modèles rythmiques, cellules éditables et génération du tableau

UTILISATION
-----------
1. Ouvrir index.html dans Firefox, Chrome ou un navigateur récent.
2. Régler le nombre de lignes (de 1 à 30).
3. Choisir une signature et une quantité de mesures.
4. Cliquer sur « Ajouter ».
5. Saisir librement du texte dans les cellules vides.
6. Changer la signature d'une mesure depuis sa liste, ou supprimer cette mesure.
7. Utiliser « Imprimer / PDF » pour imprimer ou enregistrer le tableau en PDF.

STRUCTURE VISUELLE
------------------
Trois marqueurs fixes existent et ne sont jamais éditables :

- Grande barre verticale : délimite la mesure et traverse toutes les lignes.
- Deux-points ':' : sépare deux unités rythmiques principales.
- Petite barre verticale : marque un regroupement sur la ligne concernée seulement.

Dans notre discussion, le caractère '!' sert à nommer la petite barre. Dans le rendu,
elle apparaît toujours comme une petite barre verticale '|'. Elle ne doit pas être
confondue avec la grande barre qui s'étend sur toutes les lignes.

Chaque espace situé avant, entre ou après les marqueurs fixes est un champ de texte
indépendant. Le contenu d'une ligne n'est pas partagé avec les autres lignes.

MODÈLES RYTHMIQUES DISPONIBLES
------------------------------
La quantité de cellules éditables correspond au nombre d'unités principales de la
signature. Les séparateurs ':' et les petites barres occupent leurs propres colonnes.

- 2/4 : 2 cellules éditables ; 1 séparateur ':' ; aucune petite barre.
- 3/4 : 3 cellules éditables ; 2 séparateurs ':' ; aucune petite barre.
- 4/4 : 4 cellules éditables ; 2 séparateurs ':' ; 1 petite barre après la 2e unité.
- 5/4 : 5 cellules éditables ; 4 séparateurs ':' ; aucune petite barre.
- 6/4 : 6 cellules éditables ; 4 séparateurs ':' ; 1 petite barre après la 3e unité.
- 7/4 : 7 cellules éditables ; 6 séparateurs ':' ; aucune petite barre.
- 3/8 : même organisation en unités que 3/4.
- 6/8 : même organisation en unités que 6/4.
- 9/8 : 9 cellules éditables ; 6 séparateurs ':' ; 2 petites barres,
  formant trois groupes de trois unités.

Ces modèles suivent les exemples et regroupements explicitement documentés dans
« 02 - Notation Tonic Sol-fa/05 - Rythme et durée.md ».
La signature et la disposition sont deux notions distinctes : la petite barre
n'est affichée que lorsque le regroupement documenté le prévoit.

COMPORTEMENT DES CELLULES
-------------------------
- Les marqueurs fixes ':' et petite barre ne sont pas cliquables et ne sont pas éditables.
- Les cellules vides sont de vrais champs de saisie de texte.
- Chaque ligne possède ses propres valeurs.
- Ajouter ou retirer des lignes conserve les valeurs des lignes restantes.
- Changer la signature d'une mesure réinitialise les cellules de cette mesure.
- Les grandes barres restent alignées verticalement sur toutes les lignes.
