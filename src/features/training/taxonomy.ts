export type TaxonomyEntry = { id: string; fr: string; en: string };
export const muscles: readonly TaxonomyEntry[] = [
  { id: 'chest', fr: 'Pectoraux', en: 'Chest' },
  { id: 'upper_chest', fr: 'Haut des pectoraux', en: 'Upper chest' },
  { id: 'back', fr: 'Dos', en: 'Back' },
  { id: 'lats', fr: 'Grands dorsaux', en: 'Lats' },
  { id: 'traps', fr: 'Trapèzes', en: 'Traps' },
  { id: 'rear_delts', fr: 'Deltoïdes postérieurs', en: 'Rear delts' },
  { id: 'front_delts', fr: 'Deltoïdes antérieurs', en: 'Front delts' },
  { id: 'side_delts', fr: 'Deltoïdes latéraux', en: 'Side delts' },
  { id: 'biceps', fr: 'Biceps', en: 'Biceps' },
  { id: 'triceps', fr: 'Triceps', en: 'Triceps' },
  { id: 'forearms', fr: 'Avant-bras', en: 'Forearms' },
  { id: 'abs', fr: 'Abdominaux', en: 'Abs' },
  { id: 'obliques', fr: 'Obliques', en: 'Obliques' },
  { id: 'glutes', fr: 'Fessiers', en: 'Glutes' },
  { id: 'quadriceps', fr: 'Quadriceps', en: 'Quadriceps' },
  { id: 'hamstrings', fr: 'Ischio-jambiers', en: 'Hamstrings' },
  { id: 'calves', fr: 'Mollets', en: 'Calves' },
  { id: 'adductors', fr: 'Adducteurs', en: 'Adductors' },
  { id: 'abductors', fr: 'Abducteurs', en: 'Abductors' },
  { id: 'neck', fr: 'Cou', en: 'Neck' },
  { id: 'lower_back', fr: 'Lombaires', en: 'Lower back' },
];
export const equipment: readonly TaxonomyEntry[] = [
  { id: 'barbell', fr: 'Barre', en: 'Barbell' },
  { id: 'dumbbell', fr: 'Haltère', en: 'Dumbbell' },
  { id: 'cable', fr: 'Poulie', en: 'Cable' },
  { id: 'machine', fr: 'Machine', en: 'Machine' },
  { id: 'smith_machine', fr: 'Machine Smith', en: 'Smith Machine' },
  { id: 'bodyweight', fr: 'Poids du corps', en: 'Bodyweight' },
  { id: 'assisted', fr: 'Assistance', en: 'Assisted' },
  { id: 'kettlebell', fr: 'Kettlebell', en: 'Kettlebell' },
  { id: 'resistance_band', fr: 'Bande élastique', en: 'Resistance Band' },
  { id: 'ez_bar', fr: 'Barre EZ', en: 'EZ Bar' },
  { id: 'trap_bar', fr: 'Trap bar', en: 'Trap Bar' },
  { id: 'plate', fr: 'Disque', en: 'Plate' },
  { id: 'foam_roller', fr: 'Rouleau de massage', en: 'Foam roller' },
  { id: 'medicine_ball', fr: 'Médecine-ball', en: 'Medicine ball' },
  { id: 'exercise_ball', fr: 'Ballon de gym', en: 'Exercise ball' },
  { id: 'sled', fr: 'Traîneau', en: 'Sled' },
  { id: 'suspension', fr: 'Sangles de suspension', en: 'Suspension straps' },
  { id: 'other', fr: 'Autre', en: 'Other' },
];
export const normalizeTaxonomy = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
export function taxonomyEntry(
  entries: readonly TaxonomyEntry[],
  value: string,
) {
  const normalized = normalizeTaxonomy(value);
  return entries.find((entry) =>
    [entry.id, entry.fr, entry.en].some(
      (label) => normalizeTaxonomy(label) === normalized,
    ),
  );
}
export function taxonomyValue(
  entries: readonly TaxonomyEntry[],
  value: string,
) {
  return taxonomyEntry(entries, value)?.id ?? value.trim();
}
/** Only canonical identifiers are translated; unknown legacy values retain their spelling. */
export function taxonomyLabel(
  entries: readonly TaxonomyEntry[],
  value: string,
  locale: 'fr' | 'en',
) {
  return entries.find((entry) => entry.id === value)?.[locale] ?? value;
}
export function matchesTaxonomy(
  entries: readonly TaxonomyEntry[],
  value: string,
  query: string,
) {
  const entry = taxonomyEntry(entries, value);
  return [value, ...(entry ? [entry.id, entry.fr, entry.en] : [])].some(
    (label) => normalizeTaxonomy(label).includes(normalizeTaxonomy(query)),
  );
}
