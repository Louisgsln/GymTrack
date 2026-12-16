# Poses du mannequin Cime

Chaque module expose `IDS`, l’ensemble des indices de `names.json` dont il définit les mouvements, et `make(i, p)`, qui renvoie un objet `Frame`. La phase `p` va de 0 à 1 sur un cycle complet. `wave(p)` produit un aller-retour progressif entre 0 et 1. Le rendu échantillonne la boucle à 24 images/s en excluant la dernière borne pour éviter de répéter la première image.

## Repère

Les tailles et positions sont en centimètres. `X` correspond à l’axe latéral, `Y` à l’avant du modèle au repos et `Z` à la verticale. Le côté `s` vaut −1 ou +1. Les vecteurs sont des tableaux NumPy. Les fonctions `v(x,y,z)`, `unit(a)`, `mix(a,b,t)` et `rad(degrees)` sont définies dans `rig.py`.

```python
from rig import Frame, X, Y, Z, v

f = Frame(hip=(0, 0, 94), up=Z, front=Y, yaw=30, elevation=11, duration=3)
for s in (-1, 1):
    grip = f.shoulder(s) + v(s * 10, 4, -65)
    f.arm(s, grip, axis=Y)
    f.dumbbell(grip, Y)
    f.leg(s, v(s * 14, 0, 8))
```

Le bassin se trouve à `f.hip`. L’axe de la colonne est `f.up`. Le repère orthonormé comprend aussi `f.front` et `f.x`. La caméra se place devant le modèle à 0° et sur le côté +X à 90°. La durée est en secondes.

`gpu.Studio.cameras` calcule un cadre fixe à partir des volumes des segments et du matériel sur tout le cycle. Quand les deux vues tiennent dans le cadre, il ajoute un angle complémentaire adapté au groupe musculaire ciblé. La miniature utilise toujours une seule vue. Après un changement de proportions, contrôler les extrémités du corps à l’image, car le cadrage utilise les volumes de `figure.npz` et le rendu utilise la surface de `athlete.npz`.

Le champ facultatif `f.poster` de la pose initiale indique la phase de la boucle à retenir pour l’affiche et la miniature. En son absence, `batch.py` choisit la pose dont les segments s’écartent le plus de la position et de l’orientation initiales. Si les segments restent immobiles, il utilise le milieu du cycle. Ce choix reste identique avec `--stills-only`.

## Articulations

- `f.shoulder(s)` part du bassin, monte de 53,2 cm et se décale de 21,35 cm sur le côté. `f.socket(s)` situe la hanche à 9,5 cm du centre.
- `f.arm(s, hand, pole=None, *, elbow=None, palm=None, axis=None, shoulder=None, open=False)` place la main au centre de la prise. Le bras mesure 31,7 cm et la distance du coude au centre de la main est de 34,7 cm en position neutre. `palm` indique l’orientation de la paume et `axis` celle de la poignée.
- `f.leg(s, ankle, pole=None, *, knee=None, foot=Y, sole=Z, hip=None)` place la cheville. La cuisse mesure 44 cm et la jambe 42,1 cm. La cheville est à 8 cm du sol en station debout. Les orteils s’étendent de 20 cm suivant `foot`, et `sole` pointe de la semelle vers la cheville.
- Le point absolu `pole` oriente la flexion du coude ou du genou. `elbow` et `knee` permettent de fixer directement l’articulation. Les membres sont accessibles sous forme de trois points dans `f.arms[s]` et `f.legs[s]`.
- `f.head(up, front)` oriente la tête. `f.curve` modifie la courbure du dos en centimètres et `f.waist` ajuste la taille. Pour les étirements à deux, ajouter une seconde pose dans `f.others`.

## Prises et mouvements alternés

Dans `arm_studio.py`, les mains et les haltères partagent le même centre et le même axe. La paume reste perpendiculaire à l’avant-bras. Pour le curl Zottman, la rotation de la prise se fait autour de l’avant-bras quand le coude est stabilisé en haut puis en bas de la répétition. Lors des élévations frontales et du curl marteau alterné, chaque bras effectue son aller-retour sur une moitié du cycle.

Pour vérifier une prise, examiner les deux extrémités de la trajectoire et les phases de rotation. Sur les curls, contrôler en particulier le passage du disque intérieur devant la cuisse. Les commandes de [prévisualisation et de rendu](README.md#modifier-un-exercice) acceptent les mêmes indices.

## Déformation du mannequin

`fit_athlete.py` ajuste la [pose de référence](SOURCE.md) au squelette Cime. Chaque sommet de `athlete.npz` conserve sa position et sa normale dans deux repères locaux. Un poids `t` de 0 à 1 répartit l’influence entre ces repères selon `1 − t` et `t`. Les poids varient progressivement au cou, aux épaules, aux coudes et aux genoux. Un lissage le long du maillage préserve la continuité entre le bras et le torse.

À chaque image, `athlete.py` déduit de `model.Scene.pose` dix transformations pour le torse, la tête, les deux bras, les deux avant-bras, les deux cuisses et les deux jambes. Il ajuste la position de l’épaule en gardant le coude en place. `skin.glsl` interpole les positions et les normales, corrige le volume des articulations et adapte le relief des bras et des cuisses à la flexion. Les mains, le short et les chaussures restent des pièces distinctes.

`stabilize_shoulders` contrôle l’orientation de chaque épaule du premier mannequin entre deux images, y compris au raccord de la boucle. Si la rotation de l’épaule dépasse celle du bras de plus de 40°, la fonction cherche une orientation plus stable pour toute la répétition. `batch.cycle` refuse le rendu si cet écart persiste. Les corrections de volume restent approximatives. Vérifier les plis aux aisselles, les flexions profondes et les raccords aux poignets et au short.

## Couleur des muscles

Le champ `primary` du catalogue sélectionne le masque du muscle ciblé sur le premier mannequin. `skin.glsl` lit ce masque sur les sommets du corps, indépendamment des poids d’articulation. `lighting.glsl` applique la teinte Glacier et calcule les masques locaux du short, notamment pour les fessiers. `finish.glsl` ajoute le fond Nuit et les ombres de contact. La couleur indique une zone anatomique approximative et ne mesure pas l’activité musculaire.

## Matériel

Les éléments de base sont `f.rod(a,b,r,color)`, `f.box(center,size,color,up,front)`, `f.ball(center,r,color)` et `f.disc(center,axis,r,depth,color)`. Les méthodes `f.dumbbell(center,axis)`, `f.kettlebell(center,axis,down)` et `f.barbell(center,axis,length,r,kind)` assemblent des charges. La palette se trouve dans `model.py`. Les couleurs personnalisées utilisent des triplets RVB entre 0 et 1.
