export const progressPhotosFr = {
  // Header & privacy lock (§105)
  'progressPhotos.title': 'Photos de progression',
  'progressPhotos.subtitle':
    'Suivi visuel privé, conservé uniquement sur votre appareil.',
  'progressPhotos.privacyBadge': 'Privé',
  'progressPhotos.privacyNote':
    'Verrouillage privé actif : ces photos ne sont jamais partagées publiquement.',

  // Pose filters & labels
  'progressPhotos.filterLabel': 'Filtrer par pose',
  'progressPhotos.filter.ALL': 'Toutes',
  'progressPhotos.pose.FRONT': 'Face',
  'progressPhotos.pose.SIDE': 'Profil',
  'progressPhotos.pose.BACK': 'Dos',
  'progressPhotos.pose.CUSTOM': 'Libre',

  // Add photo form
  'progressPhotos.add.toggle': 'Ajouter une photo',
  'progressPhotos.add.close': 'Fermer le formulaire',
  'progressPhotos.add.poseLabel': 'Pose',
  'progressPhotos.add.customPoseLabel': 'Nom de la pose',
  'progressPhotos.add.customPosePlaceholder': 'Ex. Double biceps',
  'progressPhotos.add.dateLabel': 'Date (AAAA-MM-JJ)',
  'progressPhotos.add.weightLabel': 'Poids ({unit}, facultatif)',
  'progressPhotos.add.weightPlaceholder': 'Ex. 75.5',
  'progressPhotos.add.noteLabel': 'Note (facultatif)',
  'progressPhotos.add.notePlaceholder': 'Éclairage, heure, ressenti…',
  'progressPhotos.add.pickAndSave': 'Galerie',
  'progressPhotos.add.takePhoto': 'Prendre une photo',
  'progressPhotos.add.quickDate.today': 'Aujourd’hui',
  'progressPhotos.add.quickDate.yesterday': 'Hier',
  'progressPhotos.add.quickDate.weekAgo': '-7 j',
  'progressPhotos.add.saving': 'Enregistrement…',
  'progressPhotos.add.invalidDate': 'Format de date invalide (AAAA-MM-JJ).',
  'progressPhotos.add.invalidWeight': 'Saisissez un poids valide.',
  'progressPhotos.add.error': 'Impossible d’enregistrer la photo.',

  // Gallery & comparison selection
  'progressPhotos.empty': 'Aucune photo de progression pour ce filtre.',
  'progressPhotos.count': '{count} photo(s)',
  'progressPhotos.missingLocalFile':
    'Fichier local indisponible sur cet appareil.',
  'progressPhotos.selectForCompare': 'Sélectionner pour comparer',
  'progressPhotos.selectedForCompare': 'Sélectionnée ({slot})',
  'progressPhotos.selectionHint':
    'Sélectionnez 2 photos pour lancer la comparaison.',
  'progressPhotos.openCompare': 'Comparer les 2 photos',
  'progressPhotos.clearSelection': 'Réinitialiser la sélection',

  // Two-step delete confirmation
  'progressPhotos.delete.request': 'Supprimer',
  'progressPhotos.delete.confirmPrompt':
    'Confirmer la suppression définitive de cette photo ?',
  'progressPhotos.delete.confirm': 'Confirmer la suppression',
  'progressPhotos.delete.cancel': 'Annuler',

  // Comparison view (§106)
  'progressPhotos.compare.title': 'Comparaison de photos',
  'progressPhotos.compare.mode.SIDE_BY_SIDE': 'Côte à côte',
  'progressPhotos.compare.mode.SLIDER': 'Curseur',
  'progressPhotos.compare.before': 'Avant',
  'progressPhotos.compare.after': 'Après',
  'progressPhotos.compare.daysElapsed': '{days} jours d’écart',
  'progressPhotos.compare.sameDay': 'Même jour',
  'progressPhotos.compare.weightDelta': 'Variation de poids : {delta}',
  'progressPhotos.compare.weightUnavailable':
    'Poids non renseigné sur les deux photos',
  'progressPhotos.compare.sliderPosition': 'Position du curseur : {percent}%',
  'progressPhotos.compare.sliderDecrease': 'Réduire le curseur (-10%)',
  'progressPhotos.compare.sliderIncrease': 'Augmenter le curseur (+10%)',
  'progressPhotos.compare.sliderPreset': 'Curseur {percent}%',
  'progressPhotos.compare.close': 'Retour à la galerie',
} as const;

export type ProgressPhotoMessageKey = keyof typeof progressPhotosFr;

export const progressPhotosEn: Record<ProgressPhotoMessageKey, string> = {
  // Header & privacy lock (§105)
  'progressPhotos.title': 'Progress Photos',
  'progressPhotos.subtitle':
    'Private visual tracking, stored strictly for you on this device.',
  'progressPhotos.privacyBadge': 'Private',
  'progressPhotos.privacyNote':
    'Privacy lock active: these photos are never shared publicly.',

  // Pose filters & labels
  'progressPhotos.filterLabel': 'Filter by pose',
  'progressPhotos.filter.ALL': 'All',
  'progressPhotos.pose.FRONT': 'Front',
  'progressPhotos.pose.SIDE': 'Side',
  'progressPhotos.pose.BACK': 'Back',
  'progressPhotos.pose.CUSTOM': 'Custom',

  // Add photo form
  'progressPhotos.add.toggle': 'Add photo',
  'progressPhotos.add.close': 'Close form',
  'progressPhotos.add.poseLabel': 'Pose',
  'progressPhotos.add.customPoseLabel': 'Custom pose name',
  'progressPhotos.add.customPosePlaceholder': 'e.g. Double biceps',
  'progressPhotos.add.dateLabel': 'Date (YYYY-MM-DD)',
  'progressPhotos.add.weightLabel': 'Weight ({unit}, optional)',
  'progressPhotos.add.weightPlaceholder': 'e.g. 75.5',
  'progressPhotos.add.noteLabel': 'Note (optional)',
  'progressPhotos.add.notePlaceholder': 'Lighting, time, notes…',
  'progressPhotos.add.pickAndSave': 'Gallery',
  'progressPhotos.add.takePhoto': 'Take photo',
  'progressPhotos.add.quickDate.today': 'Today',
  'progressPhotos.add.quickDate.yesterday': 'Yesterday',
  'progressPhotos.add.quickDate.weekAgo': '-7d',
  'progressPhotos.add.saving': 'Saving…',
  'progressPhotos.add.invalidDate': 'Invalid date format (YYYY-MM-DD).',
  'progressPhotos.add.invalidWeight': 'Enter a valid weight.',
  'progressPhotos.add.error': 'Unable to save photo.',

  // Gallery & comparison selection
  'progressPhotos.empty': 'No progress photos for this filter.',
  'progressPhotos.count': '{count} photo(s)',
  'progressPhotos.missingLocalFile': 'Local file unavailable on this device.',
  'progressPhotos.selectForCompare': 'Select to compare',
  'progressPhotos.selectedForCompare': 'Selected ({slot})',
  'progressPhotos.selectionHint': 'Select 2 photos to launch comparison.',
  'progressPhotos.openCompare': 'Compare 2 photos',
  'progressPhotos.clearSelection': 'Clear selection',

  // Two-step delete confirmation
  'progressPhotos.delete.request': 'Delete',
  'progressPhotos.delete.confirmPrompt':
    'Confirm permanent deletion of this photo?',
  'progressPhotos.delete.confirm': 'Confirm delete',
  'progressPhotos.delete.cancel': 'Cancel',

  // Comparison view (§106)
  'progressPhotos.compare.title': 'Photo Comparison',
  'progressPhotos.compare.mode.SIDE_BY_SIDE': 'Side by side',
  'progressPhotos.compare.mode.SLIDER': 'Slider',
  'progressPhotos.compare.before': 'Before',
  'progressPhotos.compare.after': 'After',
  'progressPhotos.compare.daysElapsed': '{days} days elapsed',
  'progressPhotos.compare.sameDay': 'Same day',
  'progressPhotos.compare.weightDelta': 'Weight change: {delta}',
  'progressPhotos.compare.weightUnavailable':
    'Weight unavailable on both photos',
  'progressPhotos.compare.sliderPosition': 'Slider split: {percent}%',
  'progressPhotos.compare.sliderDecrease': 'Decrease slider (-10%)',
  'progressPhotos.compare.sliderIncrease': 'Increase slider (+10%)',
  'progressPhotos.compare.sliderPreset': 'Slider {percent}%',
  'progressPhotos.compare.close': 'Back to gallery',
};

export function tProgressPhotos(
  locale: 'fr' | 'en',
  key: ProgressPhotoMessageKey,
  params?: Record<string, string | number>,
): string {
  const template =
    locale === 'fr' ? progressPhotosFr[key] : progressPhotosEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
