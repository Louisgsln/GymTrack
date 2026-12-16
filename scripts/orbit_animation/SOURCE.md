# Maillage de référence du mannequin Cime

Le corps et les yeux proviennent de la collection « Body Male - Realistic » de [Human Base Meshes 1.4.1](https://mirror.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.4.1.zip), créée par Blender Studio et ses contributeurs. [Blender confirme](https://github.com/blender/blender/blob/4c4293010c2e21122b54681cd22556b727efbb11/release/ios/starter_assets/sources/SOURCES.md) que cette archive est sous [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.fr). Cette autorisation couvre la modification et la redistribution, y compris à des fins commerciales.

La [planche photographique de Ricardo Riskalla](https://www.ricardoriskalla.com/volumes/images/Blog/_1200x600_crop_center-center_none/How-to-achieve-proportions-when-training-a-male.jpg) a servi uniquement de repère visuel pour les proportions, en particulier le rapport entre la largeur des épaules et celle de la taille. Aucun scan ni aucune texture ne proviennent de cette photo.

## Reconstruire le corps précompilé

Le rendu courant lit directement `scripts/orbit_animation/athlete.npz`. Pour le régénérer, utiliser l’[environnement du projet](README.md#reproduire-les-médias) depuis la racine du dépôt. Les versions utilisées sont Python 3.13.13, `bpy` 5.1.2, NumPy 2.3.5, SciPy 1.18.1 et `fast-simplification` 0.2.0.

```powershell
$python = 'artifacts/orbite-check/orbit-render/py/Scripts/python.exe'
& $python scripts/orbit_animation/blender_source.py --fetch
& $python scripts/orbit_animation/fit_athlete.py
```

Seul `--fetch` télécharge l’archive dans `artifacts/orbite-check/orbit-render/blender.zip`. Les appels suivants peuvent utiliser ce fichier hors ligne. L’import vérifie systématiquement son empreinte SHA-256 `811f43accbb31a88266d932f8f5563b2d13586fca0ba2693aad1f5fe582b3515`.

`fit_athlete.py` appelle `load_source()` directement sur le ZIP. Cette fonction évalue le corps au niveau de subdivision 2, y joint les yeux et convertit le modèle en centimètres avec l’avant vers +Y. L’option facultative `--save` de `blender_source.py` conserve une copie des sommets et triangles bruts dans `blender.npz` pour contrôle.

Le corps de référence est debout, bras légèrement écartés. `fit_athlete.py` découpe la surface aux raccords avec le short, les chaussures et les mains, puis simplifie le maillage et ajuste les proportions au squelette Cime. Il calcule les [pondérations et masques musculaires](CONTRACT.md#déformation-du-mannequin) et remplace `athlete.npz`. Les poses des exercices restent définies dans leurs modules Python.
