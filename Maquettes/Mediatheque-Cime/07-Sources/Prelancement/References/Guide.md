# Cime · Jambes et course le même jour ?

Passe de la magnésie aux gouttes d’eau sur une coupe franche. Pour le premier essai, les deux plans tiennent dans une seule génération.

## Essai de 4 secondes

1. Dans [Runway](https://app.runwayml.com/), ouvre **Tools → Video → Seedance 2.5 → Reference**.
2. Importe [01-force.jpg](01-force.jpg) puis [02-course.jpg](02-course.jpg). Vérifie que le premier repère correspond à l’athlète et le deuxième à la chaussure. Les deux photos d’origine sont en 4:5, sans habillage.
3. Copie [Ouverture.txt](Ouverture.txt) et associe les mentions « @Image 1 » et « @Image 2 » aux images dans cet ordre. Choisis **9:16 · 4 s · MP4 · audio désactivé**.
4. Dans le menu de la flèche à côté de Generate, choisis **Draft** pour le premier essai. Vérifie le coût affiché avant de lancer.

## Avant de passer en 1080p

- La main reste sur la barre et celle-ci suit les épaules. Le visage garde ses traits.
- La coupe est nette. La chaussure conserve sa forme et les gouttes retombent.
- Les mouvements commencent dès la première image de chaque plan. Le tiers inférieur reste assez sombre pour les titres.

Si le résultat convient, sélectionne **Enhance → 1080p** dans les 14 jours. Si les deux scènes se mélangent, génère les plans séparément. Associe [Force-seule.txt](Force-seule.txt) à la photo 01 et [Course-seule.txt](Course-seule.txt) à la photo 02. À chaque fois, importe uniquement la photo concernée comme première référence.

## Montage du Reel de 16 secondes

Les temps du prompt guident Seedance. Ajuste la coupe au montage pour retrouver le rythme de la bande-son originale.

| Temps | Image et texte ajoutés au montage |
| --- | --- |
| 0 à 1,5 s | Athlète sous la barre · « Mercredi, séance jambes. » |
| 1,5 à 3,5 s | Appui dans la flaque · « Mercredi aussi, sortie longue. » |
| 3,5 à 11,5 s | Conserver la démo « Ma semaine » avec le déplacement au dimanche. |
| 11,5 à 16 s | Conserver le lac, le logo et l’invitation à écrire « CIME » en DM. |

Garde le logo et les titres du montage original sur des calques séparés. Titres en Manrope Bold, texte en DM Sans, blanc givre #E8FBFF et cyan #70E8FF sur bleu nuit #061A2A.

## Budget indicatif sur Runway

Avec ces deux images fixes, un Draft de 4 s coûte 80 crédits. Son passage en 1080p ajoute 272 crédits, soit 352 au total si le premier essai convient. Chaque nouveau Draft de 4 s ajoute 80 crédits. Deux plans de 4 s générés séparément en 1080p direct coûtent 544 crédits à eux deux.

[Guide et coûts de Seedance 2.5 dans Runway](https://help.runwayml.com/hc/en-us/articles/53542207042323-Creating-with-Seedance-2-5)
