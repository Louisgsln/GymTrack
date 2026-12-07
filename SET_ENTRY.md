# Séries et effort — lot 18

Les parcours locaux des sections §20, §21 et §23 sont livrés. La séance affiche le numéro de série, la performance précédente, les mesures applicables au type d’exercice, l’effort choisi et la validation. Les champs de poids sont directement des entrées numériques, avec clavier décimal et sélection du contenu au focus ; répétitions et RIR utilisent un clavier entier.

## Saisie et brouillons

`SetTargetFields` reste commun aux séances et aux routines. Chaque saisie valide est enregistrée immédiatement par les services existants avec son outbox. Les entrées numériques restent disponibles pendant les écritures pour permettre une saisie continue ; les actions de validation, de type et de choix rapide attendent la fin des écritures.

Le composant conserve le texte en cours de saisie, notamment la virgule ou le point final d’une valeur décimale. Une entrée invalide reste visible, bloque la validation de la série et n’est pas envoyée au stockage. Après perte de focus et confirmation de la valeur durable, le champ suit à nouveau la source SQLite ; une correction ultérieure n’est pas masquée par un ancien brouillon.

Changer kg/lb ou RPE/RIR/OFF ne remonte plus toute la carte de série. Les brouillons invalides restent en mémoire, séparés par unité pour le poids. Seuls les champs actuellement visibles participent au blocage de validation. Revenir à un champ invalide le retrouve et rétablit son blocage ; une conversion affiche la dernière charge canonique, sans réinterpréter le texte invalide de l’autre unité. Les brouillons valides des champs masqués sont retirés pour laisser la source canonique piloter le retour.

Ces brouillons sont temporaires : fermer l’écran ou arrêter l’app conserve la dernière valeur valide SQLite, pas un texte invalide. La fermeture/réouverture de la base, les conversions et les saisies rapides sont testées séparément des gestes et claviers réels sur téléphone.

## Types de séries

NORMAL, WARMUP, DROP_SET et FAILURE sont sélectionnables. AMRAP, BACKOFF, MYO_REP et CUSTOM utilisent la même architecture extensible et sont également disponibles. Le type courant est indiqué visuellement et par l’état accessible sélectionné.

Les types sont conservés lors de la validation, du redémarrage et de la conversion en routine. Le moteur de calcul conserve ses règles : WARMUP est exclu du volume de travail ; les autres types ne déclenchent pas une formule de charge ou un protocole d’entraînement inventé. Leur type décrit la série enregistrée. Voir [TRAINING_CALCULATIONS.md](TRAINING_CALCULATIONS.md).

## RPE, RIR et profil

RPE accepte exactement 6 à 10 par pas de 0,5. RIR accepte les entiers 0 à 10. La saisie vide efface seulement la valeur correspondante. Le bouton Choisir l’effort ouvre les valeurs rapides du mode actif et une action d’effacement. Les sélections sont sauvegardées comme les saisies numériques.

Le profil conserve RPE/RIR/OFF. OFF masque l’entrée d’effort sans supprimer les valeurs historiques ; RPE et RIR restent deux champs indépendants, sans conversion automatique. Une sauvegarde de profil en échec n’applique pas la préférence en mémoire. Les autres réglages attendent la résolution et Réessayer reprend le snapshot demandé.

La performance précédente affiche RPE ou RIR selon le mode actif, ou masque l’effort en mode OFF. Une valeur absente reste indiquée indisponible. Les exercices poids du corps affichent leurs répétitions sans charge fictive de zéro kilogramme.

## Persistance et validation

Aucune migration ni dépendance supplémentaire : mêmes schémas de séries/cibles, préférences, SQLite v8 et huit migrations PostgreSQL. La validation de complétion conserve les contrôles propres aux sept types de suivi, et les conversions en routine retirent l’état de complétion.

Les tests couvrent les échelles et erreurs de saisie, les huit types jusqu’à la réouverture SQLite et la copie en routine, la sélection rapide, les brouillons par unité/mode, les saisies rapprochées et la reprise de sauvegarde du profil. Voir [TESTING.md](TESTING.md). Le rendu tactile, la vitesse perçue et l’ouverture réelle des claviers/lecteurs d’écran restent à valider sur appareil ; aucun nouveau transport cloud n’est activé.
