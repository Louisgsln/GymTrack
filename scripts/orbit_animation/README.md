# Animations d’exercices Orbit

Orbit utilise 924 vidéos muettes en boucle. Les fichiers de `assets/orbit-training` fournissent les vidéos H.264, leurs affiches et les miniatures de la bibliothèque. La fiche affiche uniquement la démonstration 3D. Le lecteur est créé à la demande. En cas d’erreur, une nouvelle tentative relance la vidéo. Les GIFs et les fichiers de travail restent dans `artifacts`, hors du paquet mobile.

Neuf scènes utilisent Blender. Les 915 autres utilisent le même modèle de base avec une articulation des membres et un rendu OpenGL. Les poses, le matériel et la lumière sont définis localement. Le catalogue conserve les identifiants historiques pour retrouver les consignes en français. La génération n’utilise aucun compte, média ou service payant.

## Poids des fichiers

Les nouveaux rendus utilisent H.264 à 24 images par seconde, avec le réglage lent de x264 et un CRF de 26. Les affiches et miniatures restent au format JPEG. Pour éviter les pertes cumulées, repartir des scènes sources à chaque génération. Vérifier les boucles avec `verify.py` puis lancer `npm run size:mobile`. Le contrôle `python scripts/check-packaged-media.py chemin/vers/application.aab` compare le contenu de chaque vidéo embarquée avec les fichiers originaux de la version courante. Il accepte aussi les fichiers APK, IPA et les dossiers .app.

## Reproduire les médias

Utiliser Node avec les dépendances du projet installées, Python 3.13, FFmpeg avec libx264 et une carte compatible OpenGL 3.3. Exécuter les commandes depuis la racine du dépôt sous PowerShell.

```powershell
uv venv --python 3.13 artifacts/orbite-check/orbit-render/py
$python = 'artifacts/orbite-check/orbit-render/py/Scripts/python.exe'
uv pip install --python $python -r scripts/orbit_animation/requirements.txt
node scripts/orbit_animation/catalog.cjs
& $python scripts/orbit_animation/prepare.py
& $python scripts/orbit_animation/export.py
foreach ($group in 'upper','lower','ground','dynamic','fp_squat','fp_back','fp_glutes','fp_guided','pure_row','pure_chest','pure_dual') {
  & $python scripts/orbit_animation/batch.py $group
  if ($LASTEXITCODE -ne 0) { throw $group }
}
node scripts/orbit_animation/catalog.cjs --publish
node scripts/orbit_animation/catalog.cjs --machines
& $python scripts/orbit_animation/verify.py
& $python scripts/orbit_animation/batch.py package
```

La commande `package` construit `artifacts/Orbit-GIF/Orbit.html` et une archive autonome. Après extraction du ZIP, ouvrir `Orbit.html` dans le même dossier que les GIFs. L’index permet la recherche en français et en anglais.

L’option `--machines` génère `artifacts/Orbit-GIF/Orbit-machines.html`. Ce fichier autonome contient les vidéos et miniatures des exercices associés à une marque. Il fonctionne hors ligne avec un navigateur compatible H.264. La vue « Sélection » regroupe douze références gym80 et Hammer Strength en dix mouvements. La vue « Tous » présente les 45 mouvements associés à une marque.

## Modifier un exercice

Chaque indice de `names.json` correspond à un nom canonique. Conserver l’ordre et ajouter les nouvelles entrées à la fin. Le générateur vérifie les noms du catalogue, puis produit les imports statiques pour Metro. L’application associe les médias par nom canonique uniquement aux exercices intégrés. Les exercices personnels et importés restent séparés.

Les premiers ajouts pour les machines occupent les positions 907 à 918. Les scènes de `pure_row.py` (518, 919), `pure_chest.py` (519, 920, 921) et `pure_dual.py` (922, 923) couvrent cinq variantes supplémentaires et remplacent les rendus du tirage haut et du développé incliné à leviers. Les noms commerciaux pointent vers des mouvements uniques. Ils sont définis dans `src/data/machineModels.ts`. Un changement de référence ne doit pas créer de nouvel identifiant. Les vidéos illustrent le mouvement avec une géométrie adaptée au mannequin Orbit. Les réglages, leviers et fixations des modèles réels peuvent varier. Voir [les modèles associés](../../EXERCISE_CATALOG.md#machines-de-musculation).

Les mouvements sont regroupés par type dans `upper.py`, `lower.py`, `ground.py` et `dynamic.py`. Le fichier `CONTRACT.md` décrit les articulations et les accessoires. La liste `OLD` de `batch.py` identifie les neuf scènes de `studio.py`. Leurs durées sont définies dans `export.py`.

Pour contrôler le squat et le développé couché, puis ne recalculer que le squat, utiliser les commandes suivantes.

```powershell
& $python scripts/orbit_animation/poses.py lower 1 --at 0 0.25 0.5
& $python scripts/orbit_animation/poses.py upper 0 --at 0 0.25 0.5
& $python scripts/orbit_animation/batch.py lower 1
```

Les planches de contrôle se trouvent dans `artifacts/orbite-check/orbit-render`. Après tout changement, contrôler les prises, les appuis, la trajectoire, le cadrage et la transition entre les répétitions. La commande `verify.py` décode les boucles et relève les répétitions de fichiers, les faibles amplitudes et les changements entre début et fin. Une posture tenue peut évoluer très peu. Un retournement de pneu se termine par une reprise au point de départ. Ces contrôles techniques ne constituent pas une validation des gestes par un coach.
