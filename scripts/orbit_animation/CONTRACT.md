# Poses du mannequin Orbit

Chaque module expose `IDS`, l’ensemble des indices de `names.json` dont il définit les mouvements, et `make(i, p)`, qui renvoie un objet `Frame`. La phase `p` va de 0 à 1 sur un cycle complet. `wave(p)` produit un aller-retour progressif entre 0 et 1.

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

Le bassin se trouve à `f.hip`. L’axe de la colonne est `f.up`. Le repère orthonormé comprend aussi `f.front` et `f.x`. La caméra se place devant le modèle à 0° et sur le côté +X à 90°. La durée est en secondes. Le cadrage englobe toutes les positions du cycle et reste fixe.

## Articulations

- `f.shoulder(s)` part du bassin, monte de 53,2 cm et se décale de 21,35 cm sur le côté. `f.socket(s)` situe la hanche à 9,5 cm du centre.
- `f.arm(s, hand, pole=None, *, elbow=None, palm=None, axis=None, shoulder=None, open=False)` place la main au centre de la prise. Le bras mesure 31,7 cm et la distance du coude au centre de la main est de 34,7 cm en position neutre. `palm` indique l’orientation de la paume et `axis` celle de la poignée.
- `f.leg(s, ankle, pole=None, *, knee=None, foot=Y, sole=Z, hip=None)` place la cheville. La cuisse mesure 44 cm et la jambe 42,1 cm. La cheville est à 8 cm du sol en station debout. Les orteils s’étendent de 20 cm suivant `foot`, et `sole` pointe de la semelle vers la cheville.
- Le point absolu `pole` oriente la flexion du coude ou du genou. `elbow` et `knee` permettent de fixer directement l’articulation. Les membres sont accessibles sous forme de trois points dans `f.arms[s]` et `f.legs[s]`.
- `f.head(up, front)` oriente la tête. `f.curve` modifie la courbure du dos en centimètres et `f.waist` ajuste la taille. Pour les étirements à deux, ajouter une seconde pose dans `f.others`.

## Matériel

Les éléments de base sont `f.rod(a,b,r,color)`, `f.box(center,size,color,up,front)`, `f.ball(center,r,color)` et `f.disc(center,axis,r,depth,color)`. Les méthodes `f.dumbbell(center,axis)`, `f.kettlebell(center,axis,down)` et `f.barbell(center,axis,length,r,kind)` assemblent des charges. La palette se trouve dans `model.py`. Les couleurs personnalisées utilisent des triplets RVB entre 0 et 1.
