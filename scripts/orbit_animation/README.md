# Animations d’exercices Cime

Cime propose 924 démonstrations 3D. La fiche de chaque exercice affiche une pose du mouvement et le nom du groupe musculaire principal. Le lecteur démarre à la demande et lit la vidéo en boucle, sans son. L’affiche reste visible jusqu’à la première image de la vidéo.

Toutes les scènes utilisent le même mannequin articulé et le même rendu OpenGL. Sur le fond Nuit, le relief du corps en Givre et la teinte Glacier des muscles ciblés restent lisibles dans les deux thèmes de l’application. Le [contrat des poses](CONTRACT.md) décrit les articulations, les prises et le cadrage.

## Formats et destinations

| Média          | Dimensions en pixels | Usage                                       |
| -------------- | -------------------- | ------------------------------------------- |
| MP4 H.264      | 640 × 360            | Démonstration mobile à 24 images/s          |
| Affiche JPEG   | 480 × 270            | Fiche de l’exercice avant la lecture        |
| Miniature JPEG | 192 × 168            | Vue unique dans la bibliothèque             |
| GIF            | 512 × 288            | Galerie hors ligne à 24 images/s en moyenne |

L’application charge les MP4 et JPEG depuis `assets/orbit-training`. Les neuf mouvements de `arm_studio.py` conservent leurs noms de fichiers à la racine de ce dossier. Le dictionnaire `OLD` de `batch.py` associe leurs indices aux noms utilisés par `src/data/exerciseClips.ts`. Les 915 autres mouvements utilisent les fichiers numérotés de `catalog/` et les imports générés dans `src/data/orbitCatalogClips.ts`.

Les GIF et les fichiers de travail restent dans `artifacts`, hors du paquet mobile. Chaque GIF utilise une palette commune à toute la boucle. Sa durée est répartie en centièmes de seconde pour conserver le rythme du MP4.

## Reproduire les médias

Utiliser Node avec les dépendances du projet installées, `uv`, Python 3.13 et une carte compatible OpenGL 3.3. L’encodage vidéo passe par PyAV et libx264. Exécuter les commandes depuis la racine du dépôt sous PowerShell.

Le dépôt fournit le corps précompilé dans `scripts/orbit_animation/athlete.npz`. Le rendu courant fonctionne sans télécharger le modèle Blender. `prepare.py` produit le fichier complémentaire `figure.npz` pour les mains, le short, les chaussures et les volumes de cadrage. La [reconstruction du corps](SOURCE.md) est facultative.

```powershell
uv venv --python 3.13 artifacts/orbite-check/orbit-render/py
$python = 'artifacts/orbite-check/orbit-render/py/Scripts/python.exe'
uv pip install --python $python -r scripts/orbit_animation/requirements.txt
node scripts/orbit_animation/catalog.cjs
& $python scripts/orbit_animation/prepare.py
foreach ($group in 'arm_studio','upper','lower','ground','dynamic','fp_squat','fp_back','fp_glutes','fp_guided','pure_row','pure_chest','pure_dual') {
  & $python scripts/orbit_animation/batch.py $group
  if ($LASTEXITCODE -ne 0) { throw $group }
}
node scripts/orbit_animation/catalog.cjs --publish
node scripts/orbit_animation/catalog.cjs --machines
& $python scripts/orbit_animation/verify.py --muscles
& $python scripts/orbit_animation/batch.py package
```

La commande `package` crée `artifacts/Cime-GIF/Cime.html` et `artifacts/Cime-GIF/Cime-924-exercices.zip`. Après avoir extrait le ZIP, ouvrir `Cime.html` dans le même dossier que les GIF. La galerie permet une recherche par nom d’exercice en français ou en anglais et par muscle en français. L’archive contient aussi un fichier `index.csv` qui associe chaque GIF aux deux noms du mouvement.

L’option `--machines` de `catalog.cjs` génère `artifacts/Cime-GIF/Cime-machines.html`. Ce fichier autonome contient les vidéos et miniatures des exercices associés à une marque. Il fonctionne hors ligne avec un navigateur compatible H.264. La vue « Sélection » regroupe douze références gym80 et Hammer Strength en dix mouvements. La vue « Tous » présente les 45 mouvements associés à une marque.

## Modifier un exercice

Chaque indice de `names.json` correspond à un nom canonique. Conserver l’ordre et ajouter les nouvelles entrées à la fin. Le générateur vérifie les noms du catalogue, puis produit les imports statiques pour Metro. L’application associe les médias par nom canonique uniquement aux exercices intégrés. Les exercices personnels et importés restent séparés.

Les premiers ajouts pour les machines occupent les positions 907 à 918. Les scènes de `pure_row.py` (518, 919), `pure_chest.py` (519, 920, 921) et `pure_dual.py` (922, 923) couvrent cinq variantes supplémentaires et remplacent les rendus du tirage haut et du développé incliné à leviers. Les noms commerciaux pointent vers des mouvements uniques. Ils sont définis dans `src/data/machineModels.ts`. Un changement de référence ne doit pas créer de nouvel identifiant. Les vidéos illustrent le mouvement avec une géométrie adaptée au mannequin Cime. Les réglages, leviers et fixations des modèles réels peuvent varier. Voir [les modèles associés](../../EXERCISE_CATALOG.md#machines-de-musculation).

Les mouvements sont regroupés par type dans `upper.py`, `lower.py`, `ground.py` et `dynamic.py`. Le module `arm_studio.py` définit les neuf mouvements debout avec haltères des indices 55, 62, 171, 357, 411, 809, 810, 830 et 905. Son dictionnaire `MOVES` fixe la durée en secondes et la position de l’affiche dans la phase de montée.

Pour contrôler le squat et le curl Zottman, puis recalculer uniquement le squat, utiliser les commandes suivantes.

```powershell
& $python scripts/orbit_animation/poses.py lower 1 --at 0 0.25 0.5
& $python scripts/orbit_animation/poses.py arm_studio 905 --at 0 0.33 0.41 0.49 0.75
& $python scripts/orbit_animation/batch.py lower 1
```

L’option `--stills-only` permet de refaire les affiches et les miniatures en conservant les vidéos et les GIF existants. Par exemple, après un changement de la pose choisie pour le curl Zottman, lancer `& $python scripts/orbit_animation/batch.py arm_studio 905 --stills-only`.

Après une modification de `sculpt.py` ou de `prepare.py`, relancer `prepare.py`. Pour changer les proportions, les pondérations ou les masques du corps, modifier `fit_athlete.py` et [reconstruire `athlete.npz`](SOURCE.md). Les changements dans `athlete.py` ou `skin.glsl` s’appliquent directement au prochain rendu. Dans tous les cas, recalculer les animations concernées sans `--missing`.

Pour reprendre une génération interrompue, ajouter `--missing`. Cette option ignore les exercices dont le MP4 et le GIF existent déjà. Pour contrôler un rendu avant de remplacer les médias mobiles, définir la variable d’environnement `CIME_MEDIA_DIR` sur un dossier de travail. Elle redirige les sorties mobiles de `batch.py` et leur lecture par `verify.py`. La variable `CIME_GIF_DIR` redirige les GIF et leur galerie dans un dossier de travail. Sa valeur par défaut est `artifacts/Cime-GIF`. Les commandes de `catalog.cjs` lisent toujours les fichiers de `assets/orbit-training`.

## Contrôler les résultats

Les planches de contrôle se trouvent dans `artifacts/orbite-check/orbit-render`. Vérifier les prises, les appuis, la trajectoire, le cadrage et la transition entre les répétitions. La commande `verify.py` décode les boucles, compare les durées des GIF et des vidéos et relève les fichiers identiques, les faibles amplitudes et les écarts entre début et fin. Une posture tenue peut évoluer très peu. Un retournement de pneu se termine par une reprise au point de départ. Ces contrôles techniques ne constituent pas une validation des gestes par un coach.

Avec `--muscles`, le vérificateur mesure aussi la surface visible de la zone ciblée au début et à chaque quart du mouvement. Le fichier `check-muscles.json` contient les quatre valeurs par exercice en pixels sur une vue de 256 × 144. Une zone totalement masquée sur les quatre poses provoque une erreur. Inspecter les petites surfaces indiquées dans le rapport avant de publier.

Les anciens scripts Blender `studio.py` et `export.py` produisent des rendus de comparaison dans `artifacts/Cime-Blender`. Seul `batch.py` produit les médias de l’application.

Lancer `npm run size:mobile` pour contrôler les deux exports mobiles. La commande `python scripts/check-packaged-media.py chemin/vers/application.aab` compare le contenu de chaque vidéo embarquée avec les fichiers originaux de la version courante. Elle accepte aussi les fichiers APK, IPA et les dossiers `.app`.
