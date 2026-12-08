export const privacyFr = {
  // Privacy Center (§180–§181)
  'privacy.center.title': 'Centre de confidentialité & RGPD',
  'privacy.center.subtitle':
    'Gérez vos consentements, consultez les règles de conservation et contrôlez la suppression de votre compte.',
  'privacy.consents.title': 'Gestion des consentements',
  'privacy.consents.subtitle':
    'Accordez ou révoquez chaque consentement à tout moment. Chaque choix est horodaté et versionné.',
  'privacy.consents.granted': 'Accordé',
  'privacy.consents.notGranted': 'Non accordé',
  'privacy.consents.version': 'Version {version}',
  'privacy.consents.type.TERMS': 'Conditions d’utilisation',
  'privacy.consents.type.PRIVACY': 'Politique de confidentialité',
  'privacy.consents.type.ANALYTICS': 'Analytique produit (sans PII)',
  'privacy.consents.type.ERROR_TELEMETRY': 'Télémétrie d’erreurs (nettoyée)',
  'privacy.consents.type.AI_PROCESSING': 'Traitement IA (opt-in)',
  'privacy.consents.type.HEALTH_SYNC': 'Synchronisation santé externe',
  'privacy.consents.type.MARKETING': 'Communications marketing',
  'privacy.consents.error':
    'Impossible de mettre à jour ce consentement. Réessayez.',

  // Data Retention Policy (§180)
  'privacy.retention.title': 'Politique de conservation des données',
  'privacy.retention.version': 'Politique {version}',
  'privacy.retention.rule.TEMP_AI_IMAGES':
    'Images IA temporaires : purge automatique après 24 h (sauf conservation explicite).',
  'privacy.retention.rule.SYNC_QUEUE':
    'File de synchronisation : compactage local automatique après confirmation serveur.',
  'privacy.retention.rule.PRIVATE_NOTES':
    'Notes privées locales : jamais partagées automatiquement (social, IA, export par défaut).',
  'privacy.retention.rule.OPTIONAL_MEDICATION':
    'Suivi traitement / GLP-1 : strictement isolé et exclu par défaut des partages et exports.',
  'privacy.retention.rule.PROGRESS_PHOTOS':
    'Photos de progression : privées par défaut avec métadonnées EXIF supprimées.',
  'privacy.retention.rule.CONSENT_AUDIT':
    'Journal des consentements : conservé jusqu’à la suppression du compte.',

  // Account Deletion (§181)
  'privacy.deletion.title': 'Suppression du compte',
  'privacy.deletion.warning':
    'Cette action efface définitivement toutes vos données locales (séances, journal, mesures, médias, préférences et file de synchro).',
  'privacy.deletion.startButton': 'Démarrer la suppression du compte',
  'privacy.deletion.cancelButton': 'Annuler la suppression',
  'privacy.deletion.stepTitle': 'Confirmation obligatoire en 2 étapes',
  'privacy.deletion.checkboxLabel':
    'Je comprends que toutes mes données locales seront définitivement supprimées',
  'privacy.deletion.phraseLabel': 'Tapez DELETE pour confirmer',
  'privacy.deletion.phrasePlaceholder': 'DELETE',
  'privacy.deletion.confirmButton': 'Supprimer définitivement le compte',
  'privacy.deletion.submitting': 'Suppression en cours…',
  'privacy.deletion.errorRequired':
    'Cochez la confirmation et saisissez exactement DELETE pour continuer.',
  'privacy.deletion.errorGeneric':
    'La suppression a échoué. Aucune donnée partielle n’a été perdue ; réessayez.',
  'privacy.deletion.successLocal':
    'Données locales supprimées ({count} lignes effacées).',
  'privacy.deletion.cloudDeleted': 'Purge cloud : effectuée.',
  'privacy.deletion.cloudPending':
    'Purge cloud : en attente de configuration cloud (mode local uniquement).',

  // Data Export (§182)
  'privacy.export.title': 'Export de vos données',
  'privacy.export.subtitle':
    'Exportez vos données en JSON structuré ou CSV protégé contre l’injection de formules.',
  'privacy.export.optInNotice':
    'Par défaut, les données de santé sensibles (traitements/effets secondaires) et les notes privées sont strictement exclues.',
  'privacy.export.includeSensitiveHealth':
    'Inclure les journaux de santé sensibles (traitement / effets secondaires)',
  'privacy.export.includePrivateNotes':
    'Inclure les notes alimentaires privées',
  'privacy.export.jsonButton': 'Exporter en JSON',
  'privacy.export.diaryCsvButton': 'Exporter le journal (CSV)',
  'privacy.export.workoutsCsvButton': 'Exporter les séances (CSV)',
  'privacy.export.working': 'Export en cours…',
  'privacy.export.ready': 'Export prêt ({format}, {chars} caractères).',
  'privacy.export.shared':
    'Fichier {filename} prêt et partagé ({format}, {chars} caractères).',
  'privacy.export.savedLocal':
    'Fichier {filename} enregistré localement ({format}, partage OS indisponible).',
  'privacy.export.error': 'L’export a échoué. Réessayez.',

  // Printable Report (§183)
  'privacy.report.title': 'Rapport imprimable (HTML)',
  'privacy.report.subtitle':
    'Synthèse imprimable des séances, du volume, des moyennes nutritionnelles, du poids, de l’eau et des séries. Exclut toujours les notes privées et les données médicales.',
  'privacy.report.startDate': 'Date de début (AAAA-MM-JJ)',
  'privacy.report.endDate': 'Date de fin (AAAA-MM-JJ)',
  'privacy.report.generateButton': 'Générer le rapport imprimable',
  'privacy.report.generating': 'Génération…',
  'privacy.report.previewTitle': 'Aperçu du rapport prêt à imprimer',
  'privacy.report.shareButton': 'Partager le rapport (HTML)',
  'privacy.report.shared': 'Rapport HTML partagé ({filename}).',
  'privacy.report.errorDate':
    'Dates invalides. Utilisez le format AAAA-MM-JJ avec une date de début antérieure ou égale à la fin.',
  'privacy.report.errorGeneric':
    'Impossible de générer le rapport imprimable. Réessayez.',

  // Data Import (§238)
  'privacy.import.title': 'Import de données',
  'privacy.import.subtitle':
    'Prévisualisez et validez vos fichiers CSV ou JSON avant toute écriture transactionnelle.',
  'privacy.import.formatLabel': 'Format d’import',
  'privacy.import.format.NUTRITION_CSV': 'Journal CSV',
  'privacy.import.format.WORKOUT_CSV': 'Séances CSV',
  'privacy.import.format.GYMTRACK_JSON': 'Sauvegarde JSON',
  'privacy.import.payloadLabel': 'Contenu CSV ou JSON à importer',
  'privacy.import.payloadPlaceholder': 'Collez votre fichier CSV ou JSON ici…',
  'privacy.import.previewButton': 'Prévisualiser l’import',
  'privacy.import.confirmButton': 'Confirmer et importer',
  'privacy.import.previewSummary':
    'Aperçu : {valid} ligne(s) valide(s), {errors} erreur(s).',
  'privacy.import.rowError': 'Ligne {row} : {message}',
  'privacy.import.commitSuccess':
    'Import atomique terminé : {count} élément(s) enregistré(s).',
  'privacy.import.errorInvalid':
    'Format ou en-têtes invalides. Aucune donnée n’a été écrite.',
  'privacy.import.errorNoValidRows':
    'Aucune ligne valide à importer dans cet aperçu.',
} as const;

export type PrivacyMessageKey = keyof typeof privacyFr;

export const privacyEn: Record<PrivacyMessageKey, string> = {
  // Privacy Center (§180–§181)
  'privacy.center.title': 'Privacy Center & GDPR',
  'privacy.center.subtitle':
    'Manage your consents, review retention rules, and control account deletion.',
  'privacy.consents.title': 'Consent Management',
  'privacy.consents.subtitle':
    'Grant or revoke each consent at any time. Every decision is versioned and timestamped.',
  'privacy.consents.granted': 'Granted',
  'privacy.consents.notGranted': 'Not granted',
  'privacy.consents.version': 'Version {version}',
  'privacy.consents.type.TERMS': 'Terms of Service',
  'privacy.consents.type.PRIVACY': 'Privacy Policy',
  'privacy.consents.type.ANALYTICS': 'Product Analytics (PII-free)',
  'privacy.consents.type.ERROR_TELEMETRY': 'Error Telemetry (scrubbed)',
  'privacy.consents.type.AI_PROCESSING': 'AI Processing (opt-in)',
  'privacy.consents.type.HEALTH_SYNC': 'External Health Sync',
  'privacy.consents.type.MARKETING': 'Marketing Communications',
  'privacy.consents.error': 'Unable to update consent. Please try again.',

  // Data Retention Policy (§180)
  'privacy.retention.title': 'Data Retention Policy',
  'privacy.retention.version': 'Policy {version}',
  'privacy.retention.rule.TEMP_AI_IMAGES':
    'Temporary AI images: auto-purged after 24h unless explicitly kept.',
  'privacy.retention.rule.SYNC_QUEUE':
    'Sync queue: automatically compacted locally after server acknowledgment.',
  'privacy.retention.rule.PRIVATE_NOTES':
    'Local private notes: never auto-shared to social feeds, AI prompts, or default exports.',
  'privacy.retention.rule.OPTIONAL_MEDICATION':
    'Optional medication / GLP-1 logs: strictly isolated and excluded by default from sharing and exports.',
  'privacy.retention.rule.PROGRESS_PHOTOS':
    'Progress photos: locked private with EXIF metadata stripped before storage.',
  'privacy.retention.rule.CONSENT_AUDIT':
    'Consent audit log: retained until account deletion.',

  // Account Deletion (§181)
  'privacy.deletion.title': 'Account Deletion',
  'privacy.deletion.warning':
    'This permanently erases all local data (workouts, food diary, measurements, media, preferences, and sync queue).',
  'privacy.deletion.startButton': 'Start Account Deletion',
  'privacy.deletion.cancelButton': 'Cancel Deletion',
  'privacy.deletion.stepTitle': 'Mandatory 2-Step Confirmation',
  'privacy.deletion.checkboxLabel':
    'I understand all my local data will be permanently deleted',
  'privacy.deletion.phraseLabel': 'Type DELETE to confirm',
  'privacy.deletion.phrasePlaceholder': 'DELETE',
  'privacy.deletion.confirmButton': 'Permanently Delete Account',
  'privacy.deletion.submitting': 'Deleting account…',
  'privacy.deletion.errorRequired':
    'Check the confirmation box and type DELETE exactly to proceed.',
  'privacy.deletion.errorGeneric':
    'Account deletion failed. No partial data was lost; please try again.',
  'privacy.deletion.successLocal': 'Local data deleted ({count} rows cleared).',
  'privacy.deletion.cloudDeleted': 'Cloud purge: completed.',
  'privacy.deletion.cloudPending':
    'Cloud purge: pending cloud configuration (local-only mode).',

  // Data Export (§182)
  'privacy.export.title': 'Export Your Data',
  'privacy.export.subtitle':
    'Export your records as versioned JSON or formula-safe RFC 4180 CSV.',
  'privacy.export.optInNotice':
    'By default, sensitive health logs (medication/side effects) and private food notes are strictly excluded.',
  'privacy.export.includeSensitiveHealth':
    'Include sensitive health logs (medication / side effects)',
  'privacy.export.includePrivateNotes': 'Include private food notes',
  'privacy.export.jsonButton': 'Export JSON',
  'privacy.export.diaryCsvButton': 'Export Diary CSV',
  'privacy.export.workoutsCsvButton': 'Export Workouts CSV',
  'privacy.export.working': 'Exporting…',
  'privacy.export.ready': 'Export ready ({format}, {chars} characters).',
  'privacy.export.shared':
    'File {filename} exported and shared ({format}, {chars} characters).',
  'privacy.export.savedLocal':
    'File {filename} saved locally ({format}, OS share sheet unavailable).',
  'privacy.export.error': 'Export failed. Please try again.',

  // Printable Report (§183)
  'privacy.report.title': 'Printable Report (HTML)',
  'privacy.report.subtitle':
    'Self-contained printable summary of workouts, volume, nutrition averages, weight trend, water, and streaks. Always excludes private notes and sensitive health logs.',
  'privacy.report.startDate': 'Start date (YYYY-MM-DD)',
  'privacy.report.endDate': 'End date (YYYY-MM-DD)',
  'privacy.report.generateButton': 'Generate Printable Report',
  'privacy.report.generating': 'Generating…',
  'privacy.report.previewTitle': 'Printable Report Preview Ready',
  'privacy.report.shareButton': 'Share Report (HTML)',
  'privacy.report.shared': 'HTML report shared ({filename}).',
  'privacy.report.errorDate':
    'Invalid date range. Use YYYY-MM-DD with start date on or before end date.',
  'privacy.report.errorGeneric':
    'Unable to generate printable report. Please try again.',

  // Data Import (§238)
  'privacy.import.title': 'Data Import',
  'privacy.import.subtitle':
    'Preview and validate CSV or JSON payloads before any transactional write.',
  'privacy.import.formatLabel': 'Import format',
  'privacy.import.format.NUTRITION_CSV': 'Diary CSV',
  'privacy.import.format.WORKOUT_CSV': 'Workouts CSV',
  'privacy.import.format.GYMTRACK_JSON': 'JSON Backup',
  'privacy.import.payloadLabel': 'CSV or JSON payload to import',
  'privacy.import.payloadPlaceholder': 'Paste your CSV or JSON content here…',
  'privacy.import.previewButton': 'Preview Import',
  'privacy.import.confirmButton': 'Confirm Import',
  'privacy.import.previewSummary':
    'Preview: {valid} valid row(s), {errors} error(s).',
  'privacy.import.rowError': 'Row {row}: {message}',
  'privacy.import.commitSuccess':
    'Atomic import complete: {count} item(s) saved.',
  'privacy.import.errorInvalid':
    'Invalid structure or headers. Nothing was written to the database.',
  'privacy.import.errorNoValidRows': 'No valid rows to import in this preview.',
};

export function tPrivacy(
  locale: 'fr' | 'en',
  key: PrivacyMessageKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? privacyFr[key] : privacyEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
