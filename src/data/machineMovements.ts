// Append only. Per-account installation receipts bind UUIDs by catalog position.
// Brand and product names are search metadata, never separate exercises.
export const machineMovements = [
  {
    name: 'Pendulum Squat',
    aliases: ['Squat pendulaire', 'Pendulum', 'Squat pendule'],
    primaryMuscle: 'quadriceps',
    secondaryMuscles: ['glutes', 'adductors'],
    instructions:
      'Dos contre le dossier, fléchissez les jambes en suivant l’arc du balancier. Gardez les talons en appui et poussez pour remonter. / Keep your back on the pad and follow the swing arm down. Press through your feet to return.',
  },
  {
    name: 'Belt Squat',
    aliases: ['Squat à la ceinture', 'Squat ceinture', 'Squat avec ceinture'],
    primaryMuscle: 'quadriceps',
    secondaryMuscles: ['glutes', 'adductors'],
    instructions:
      'Placez la ceinture sur les hanches et tenez les poignées. Descendez entre les deux appuis puis remontez en poussant dans les pieds. / Fit the belt around your hips and hold the handles. Squat between the platforms and press back up.',
  },
  {
    name: 'V-Squat Machine',
    aliases: ['V-squat à la machine', 'V Squat', 'Squat en V', 'Vsquat'],
    primaryMuscle: 'quadriceps',
    secondaryMuscles: ['glutes', 'adductors'],
    instructions:
      'Placez les épaules sous les coussins et gardez le dos contre le support. Pliez les jambes en suivant le bras de levier puis remontez. / Set your shoulders under the pads and your back against the support. Bend your legs with the lever arm and press back up.',
  },
  {
    name: 'Leverage Low Row',
    aliases: ['Tirage bas à leviers', 'Low row', 'Rowing bas à la machine'],
    primaryMuscle: 'lats',
    secondaryMuscles: ['back', 'biceps', 'rear_delts'],
    instructions:
      'Poitrine contre le coussin, tirez les poignées basses vers la taille en ramenant les coudes en arrière. Accompagnez le retour. / Keep your chest against the pad. Pull the low handles toward your waist, leading with your elbows, then return slowly.',
  },
  {
    name: 'Leverage Front Lat Pulldown',
    aliases: [
      'Tirage vertical à leviers en supination',
      'Front lat pulldown',
      'Tirage vertical machine',
      'Lat pull down à leviers',
    ],
    primaryMuscle: 'lats',
    secondaryMuscles: ['back', 'biceps'],
    instructions:
      'Cuisses calées, saisissez les poignées hautes, paumes vers vous. Abaissez les coudes vers les flancs puis laissez remonter les bras en contrôle. / Secure your thighs and take the overhead handles with palms facing you. Pull your elbows down towards your sides, then slowly extend your arms.',
  },
  {
    name: 'Machine Pullover',
    aliases: [
      'Pull-over à la machine',
      'Pull over machine',
      'Pullover machine à coudes',
    ],
    primaryMuscle: 'lats',
    secondaryMuscles: ['chest', 'triceps'],
    instructions:
      'Dos calé, posez les coudes sur les coussins. Ramenez les bras en arc vers le ventre puis revenez lentement sans décoller le dos. / Keep your back supported and your elbows on the pads. Sweep your arms down towards your abdomen and control the return.',
  },
  {
    name: 'Machine Hip Thrust',
    aliases: [
      'Hip thrust à la machine',
      'Glute drive',
      'Hipthrust machine',
      'Poussée de hanches guidée',
    ],
    primaryMuscle: 'glutes',
    secondaryMuscles: ['hamstrings'],
    instructions:
      'Pieds sur le plateau, placez l’appui sur le bassin. Montez les hanches jusqu’à aligner les cuisses et le buste puis redescendez en contrôle. / Place your feet on the platform and the pad over your hips. Raise your hips until your thighs and torso line up, then lower slowly.',
  },
  {
    name: 'Standing Hip Abduction Machine',
    aliases: [
      'Abduction de hanches debout à la machine',
      'Abducteurs debout',
      'Standing abductor',
      'Standing abduction',
    ],
    primaryMuscle: 'abductors',
    secondaryMuscles: ['glutes'],
    instructions:
      'Tenez les poignées, jambes légèrement fléchies. Écartez les deux appuis en poussant les genoux vers l’extérieur puis rapprochez-les lentement. / Hold the handles with knees slightly bent. Push both supports out by opening your knees, then bring them together slowly.',
  },
  {
    name: 'Standing Glute Kickback Machine',
    aliases: [
      'Kickback fessier à la machine',
      'Extension de hanche à la machine',
      'Glute kick',
      'Kick back machine',
      'Rear kick',
    ],
    primaryMuscle: 'glutes',
    secondaryMuscles: ['hamstrings'],
    instructions:
      'Buste en appui, placez un pied sur le levier. Poussez-le vers l’arrière sans tourner le bassin, revenez en contrôle puis changez de côté. / Brace against the pad with one foot on the lever. Press back without rotating your hips, return slowly and switch sides.',
  },
  {
    name: 'Seated Horizontal Leg Press',
    aliases: [
      'Presse à cuisses horizontale assise',
      'Presse horizontale',
      'Presse assise',
      'Seated leg press',
      'Horizontal leg press',
    ],
    primaryMuscle: 'quadriceps',
    secondaryMuscles: ['glutes', 'hamstrings'],
    instructions:
      'Dos et bassin calés, placez les pieds à plat sur le plateau. Repoussez le siège avec les jambes puis revenez lentement sans décoller le bassin. / Keep your back and pelvis supported, feet flat on the platform. Push the seat back with your legs and return slowly without lifting your hips.',
  },
  {
    name: 'Seated Rotary Torso Machine',
    aliases: [
      'Rotation du buste à la machine',
      'Rotary torso',
      'Rotations assises à la machine',
      'Rotateur de buste',
    ],
    primaryMuscle: 'obliques',
    secondaryMuscles: ['abs'],
    instructions:
      'Assis, bassin calé et épaules contre les appuis, tournez le buste en gardant les hanches fixes. Revenez en contrôle et répétez de l’autre côté. / Sit with your pelvis supported and shoulders against the pads. Rotate your torso while keeping your hips still. Return slowly and repeat on the other side.',
  },
  {
    name: 'Seated Lower Back Extension Machine',
    aliases: [
      'Extension lombaire assise à la machine',
      'Lombaires machine',
      'Lower back machine',
      'Extension du dos guidée',
    ],
    primaryMuscle: 'lower_back',
    secondaryMuscles: ['glutes'],
    instructions:
      'Assis, pieds calés et haut du dos contre le coussin, redressez le buste jusqu’à la verticale. Revenez lentement vers l’avant. / Keep your feet braced and upper back against the pad. Straighten your torso to an upright position, then slowly return forward.',
  },
  {
    name: 'Standing Linear Row Machine',
    aliases: [
      'Rowing linéaire debout',
      'Tirage linéaire avec appui poitrine',
      'Linear row',
    ],
    primaryMuscle: 'back',
    secondaryMuscles: ['lats', 'biceps', 'rear_delts'],
    instructions:
      'Pieds sur la plateforme, inclinez le buste contre le coussin. Tirez les poignées vers les côtes en gardant la poitrine en appui, puis revenez lentement. / Stand on the platform and lean into the chest pad. Draw the handles towards your ribs, keeping your chest supported, then lower slowly.',
  },
  {
    name: 'Reclined Machine Chest Fly',
    aliases: [
      'Écarté incliné à la machine',
      'Butterfly incliné',
      'Écarté semi-allongé à leviers',
      'Incline machine fly',
    ],
    primaryMuscle: 'chest',
    secondaryMuscles: ['front_delts'],
    instructions:
      'Dos contre le banc incliné, gardez les coudes légèrement fléchis. Rapprochez les poignées au-dessus de la poitrine en arc de cercle puis contrôlez l’ouverture. / Rest your back against the inclined pad with your elbows slightly bent. Bring the handles together in an arc over your chest, then slowly open your arms.',
  },
  {
    name: 'Leverage Wide Chest Press',
    aliases: [
      'Développé à la machine prise large',
      'Presse à pectoraux prise large',
      'Wide chest press',
    ],
    primaryMuscle: 'chest',
    secondaryMuscles: ['front_delts', 'triceps'],
    instructions:
      'Dos calé, saisissez les poignées écartées à hauteur de poitrine. Poussez vers l’avant et légèrement vers le bas en rapprochant les mains, puis contrôlez le retour. / Keep your back against the pad and take a wide grip at chest height. Press forward and slightly down, bringing your hands closer together, then control the return.',
  },
  {
    name: 'Standing Lateral Raise Machine',
    aliases: [
      'Élévations latérales debout à la machine',
      'Élévation latérale debout à leviers',
      'Standing machine lateral raise',
    ],
    primaryMuscle: 'side_delts',
    secondaryMuscles: ['traps'],
    instructions:
      'Debout sur le plateau, placez les bras dans les sangles. Élevez les coudes sur les côtés jusqu’à hauteur des épaules, puis redescendez sans balancer le buste. / Stand on the platform with your arms in the loops. Lift your elbows out to shoulder height, then lower without swinging your torso.',
  },
  {
    name: '3D Hip Abduction Machine',
    aliases: [
      'Abduction de hanches 3D',
      'Abducteurs 3D',
      'Abduction 3D',
      '3D abductor',
    ],
    primaryMuscle: 'abductors',
    secondaryMuscles: ['glutes'],
    instructions:
      'Dos en appui et pieds sur les repose-pieds, saisissez les poignées. Écartez les genoux en suivant la trajectoire des coussins, puis revenez lentement sans soulever le bassin. / Keep your back supported, feet on the footrests and hands on the handles. Open your knees along the path of the pads, then return slowly with your hips on the seat.',
  },
] as const;
