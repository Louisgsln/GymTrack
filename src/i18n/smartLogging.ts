export const smartLoggingFr = {
  // Common smart logging review copy (§76–§81)
  'smartLogging.common.estimateWarning':
    'Les portions et valeurs nutritionnelles détectées sont des estimations. Vérifiez et ajustez chaque aliment avant de valider.',
  'smartLogging.common.estimateBadge': 'Estimation',
  'smartLogging.common.matchedBadge': 'Catalogue',
  'smartLogging.common.unmatchedBadge': 'Non reconnu',
  'smartLogging.common.confidence.HIGH': 'Confiance élevée',
  'smartLogging.common.confidence.MEDIUM': 'Confiance moyenne',
  'smartLogging.common.confidence.LOW': 'Confiance faible',
  'smartLogging.common.providerOffline':
    'Connexion indisponible. Vous pouvez saisir ou ajuster vos aliments hors ligne.',
  'smartLogging.common.providerUnavailable':
    'Le fournisseur est temporairement indisponible. Veuillez réessayer ou saisir manuellement.',
  'smartLogging.common.reviewTitle': 'Vérification obligatoire avant ajout',
  'smartLogging.common.emptyProposal':
    'Aucun aliment détecté pour le moment. Essayez une nouvelle analyse ou saisissez votre repas.',
  'smartLogging.common.quantityForItem': 'Quantité pour {name}',
  'smartLogging.common.unitValue': 'Unité : {unit}',
  'smartLogging.common.estimatedGrams': '≈ {grams} g',
  'smartLogging.common.itemMacros':
    '{kcal} kcal · P {protein} g · G {carbs} g · L {fat} g',
  'smartLogging.common.unmatchedMacros':
    'Macros non estimées — vérifiez ou ajustez',
  'smartLogging.common.totalSummary':
    'Total sélectionné ({count}) : {kcal} kcal · P {protein} g · G {carbs} g · L {fat} g',
  'smartLogging.common.includeItem': 'Inclure {name}',
  'smartLogging.common.excludeItem': 'Exclure {name}',
  'smartLogging.common.includedTag': 'Inclus',
  'smartLogging.common.excludedTag': 'Exclu',
  'smartLogging.common.removeItem': 'Retirer {name}',
  'smartLogging.common.retry': 'Réessayer',
  'smartLogging.common.cancel': 'Annuler',
  'smartLogging.common.confirmAndLog': 'Confirmer et enregistrer',
  'smartLogging.common.confirmedSuccess':
    '{count} aliment(s) enregistré(s) dans le journal.',
  'smartLogging.common.emptySelectionError':
    'Sélectionnez au moins un aliment avant de confirmer.',
  'smartLogging.common.invalidQuantityError':
    'La quantité doit être supérieure à 0.',
  'smartLogging.common.errorGeneric':
    'Une erreur est survenue. Veuillez réessayer.',

  // Meal Scan (§76–§78, §179)
  'smartLogging.mealScan.title': 'Scan photo de repas',
  'smartLogging.mealScan.subtitle':
    'Analysez une photo de repas puis vérifiez chaque aliment avant enregistrement.',
  'smartLogging.mealScan.configRequiredNotice':
    'Aucun fournisseur de vision repas cloud n’est configuré (CONFIG_REQUIRED). Configurez un fournisseur autorisé ou utilisez la saisie manuelle.',
  'smartLogging.mealScan.providerReady': 'Fournisseur vision prêt : {name}',
  'smartLogging.mealScan.keepImageToggle':
    'Conserver la photo temporaire après analyse',
  'smartLogging.mealScan.keepImageOn': 'Conservation photo : activée',
  'smartLogging.mealScan.keepImageOff': 'Conservation photo : désactivée',
  'smartLogging.mealScan.tempImageAutoDeleteNote':
    'Par défaut, la photo temporaire est supprimée automatiquement dès la fin de l’analyse (TTL privé).',
  'smartLogging.mealScan.tempImageKeepActiveNote':
    'Option activée : la photo temporaire sera conservée localement jusqu’à suppression manuelle.',
  'smartLogging.mealScan.scanButton': 'Scanner une photo de repas',
  'smartLogging.mealScan.rescanButton': 'Nouvelle analyse photo',
  'smartLogging.mealScan.tempImagePurgedNotice':
    'Photo temporaire supprimée après analyse.',
  'smartLogging.mealScan.tempImageKeptNotice':
    'Photo conservée localement selon votre choix explicite.',

  // Voice & Natural Language Logging (§79–§81)
  'smartLogging.voiceLog.title': 'Saisie vocale & langage naturel',
  'smartLogging.voiceLog.subtitle':
    'Dictez ou décrivez votre repas, puis vérifiez les aliments avant enregistrement.',
  'smartLogging.voiceLog.configRequiredNotice':
    'Aucun fournisseur de transcription vocale cloud n’est configuré (CONFIG_REQUIRED). La saisie texte en langage naturel reste disponible hors ligne.',
  'smartLogging.voiceLog.providerReady': 'Fournisseur vocal prêt : {name}',
  'smartLogging.voiceLog.recordButton': 'Dicter un repas',
  'smartLogging.voiceLog.transcriptLabel': 'Description du repas',
  'smartLogging.voiceLog.transcriptPlaceholder':
    'Ex. 200g poulet, 150g riz et 1 banane',
  'smartLogging.voiceLog.parseButton': 'Analyser le texte',
  'smartLogging.voiceLog.rawTranscriptTitle': 'Transcription analysée',
  'smartLogging.voiceLog.emptyTranscriptError':
    'Saisissez ou dictez un repas avant de lancer l’analyse.',
} as const;

export type SmartLoggingMessageKey = keyof typeof smartLoggingFr;

export const smartLoggingEn: Record<SmartLoggingMessageKey, string> = {
  // Common smart logging review copy (§76–§81)
  'smartLogging.common.estimateWarning':
    'Detected portions and nutrition values are estimates. Review and adjust every item before logging.',
  'smartLogging.common.estimateBadge': 'Estimate',
  'smartLogging.common.matchedBadge': 'Catalog',
  'smartLogging.common.unmatchedBadge': 'Unmatched',
  'smartLogging.common.confidence.HIGH': 'High confidence',
  'smartLogging.common.confidence.MEDIUM': 'Medium confidence',
  'smartLogging.common.confidence.LOW': 'Low confidence',
  'smartLogging.common.providerOffline':
    'Offline. You can still type or adjust your meal items locally.',
  'smartLogging.common.providerUnavailable':
    'The provider is temporarily unavailable. Please retry or enter items manually.',
  'smartLogging.common.reviewTitle': 'Mandatory Review Before Logging',
  'smartLogging.common.emptyProposal':
    'No food items detected yet. Try scanning again or describe your meal.',
  'smartLogging.common.quantityForItem': 'Quantity for {name}',
  'smartLogging.common.unitValue': 'Unit: {unit}',
  'smartLogging.common.estimatedGrams': '≈ {grams} g',
  'smartLogging.common.itemMacros':
    '{kcal} kcal · P {protein} g · C {carbs} g · F {fat} g',
  'smartLogging.common.unmatchedMacros':
    'Nutrition not estimated — review or adjust',
  'smartLogging.common.totalSummary':
    'Selected total ({count}): {kcal} kcal · P {protein} g · C {carbs} g · F {fat} g',
  'smartLogging.common.includeItem': 'Include {name}',
  'smartLogging.common.excludeItem': 'Exclude {name}',
  'smartLogging.common.includedTag': 'Included',
  'smartLogging.common.excludedTag': 'Excluded',
  'smartLogging.common.removeItem': 'Remove {name}',
  'smartLogging.common.retry': 'Retry',
  'smartLogging.common.cancel': 'Cancel',
  'smartLogging.common.confirmAndLog': 'Confirm & Log',
  'smartLogging.common.confirmedSuccess':
    '{count} item(s) logged to your food diary.',
  'smartLogging.common.emptySelectionError':
    'Select at least one food item before confirming.',
  'smartLogging.common.invalidQuantityError':
    'Quantity must be greater than 0.',
  'smartLogging.common.errorGeneric': 'Something went wrong. Please try again.',

  // Meal Scan (§76–§78, §179)
  'smartLogging.mealScan.title': 'Meal Photo Scan',
  'smartLogging.mealScan.subtitle':
    'Analyze a meal photo and review every detected item before logging.',
  'smartLogging.mealScan.configRequiredNotice':
    'No cloud meal vision provider is configured (CONFIG_REQUIRED). Connect an authorized provider or log manually.',
  'smartLogging.mealScan.providerReady': 'Vision provider ready: {name}',
  'smartLogging.mealScan.keepImageToggle':
    'Keep temporary photo after analysis',
  'smartLogging.mealScan.keepImageOn': 'Keep photo: ON',
  'smartLogging.mealScan.keepImageOff': 'Keep photo: OFF',
  'smartLogging.mealScan.tempImageAutoDeleteNote':
    'By default, the temporary meal photo is auto-deleted immediately after processing (private TTL).',
  'smartLogging.mealScan.tempImageKeepActiveNote':
    'Opt-in enabled: the temporary photo will be kept locally until you delete it.',
  'smartLogging.mealScan.scanButton': 'Scan Meal Photo',
  'smartLogging.mealScan.rescanButton': 'Scan Another Photo',
  'smartLogging.mealScan.tempImagePurgedNotice':
    'Temporary photo auto-deleted after processing.',
  'smartLogging.mealScan.tempImageKeptNotice':
    'Photo kept locally per your explicit opt-in.',

  // Voice & Natural Language Logging (§79–§81)
  'smartLogging.voiceLog.title': 'Voice & Natural Language Log',
  'smartLogging.voiceLog.subtitle':
    'Speak or type your meal, then review every item before logging.',
  'smartLogging.voiceLog.configRequiredNotice':
    'No cloud speech-to-text provider is configured (CONFIG_REQUIRED). Offline natural-language text parsing remains available.',
  'smartLogging.voiceLog.providerReady': 'Speech provider ready: {name}',
  'smartLogging.voiceLog.recordButton': 'Dictate Meal',
  'smartLogging.voiceLog.transcriptLabel': 'Meal description',
  'smartLogging.voiceLog.transcriptPlaceholder':
    'e.g. 2 eggs and 80g oats with 200ml milk',
  'smartLogging.voiceLog.parseButton': 'Parse Meal Text',
  'smartLogging.voiceLog.rawTranscriptTitle': 'Parsed transcript',
  'smartLogging.voiceLog.emptyTranscriptError':
    'Enter or dictate a meal description before parsing.',
};

export function tSmartLogging(
  locale: 'fr' | 'en',
  key: SmartLoggingMessageKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? smartLoggingFr[key] : smartLoggingEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
