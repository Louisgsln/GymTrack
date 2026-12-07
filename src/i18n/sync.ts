export const syncFr = {
  // Sync status card (§163–§165)
  'sync.card.title': 'Synchronisation',
  'sync.card.subtitle': 'État réel de la file locale et du cloud',
  'sync.status.LOCAL_ONLY': 'Local uniquement',
  'sync.status.UNCONFIGURED': 'Non configurée',
  'sync.status.OFFLINE': 'Hors ligne',
  'sync.status.SYNCED': 'Synchronisé',
  'sync.status.PENDING': 'En attente',
  'sync.status.CONFLICT': 'Conflit à résoudre',
  'sync.statusHelp.LOCAL_ONLY':
    'Vos données restent uniquement sur cet appareil. Aucune synchronisation cloud n’est active.',
  'sync.statusHelp.UNCONFIGURED':
    'La synchronisation cloud nécessite une configuration Supabase. Vos données restent enregistrées localement.',
  'sync.statusHelp.OFFLINE':
    'Réseau indisponible. Les modifications restent dans la file locale et seront envoyées dès le retour en ligne.',
  'sync.statusHelp.SYNCED':
    'Toutes les modifications locales sont synchronisées.',
  'sync.statusHelp.PENDING':
    'Des modifications locales attendent d’être synchronisées.',
  'sync.statusHelp.CONFLICT':
    'Des modifications concurrentes nécessitent votre choix explicite. Aucune donnée n’est écrasée silencieusement.',
  'sync.counts.pending': 'En attente : {count}',
  'sync.counts.conflicts': 'Conflits : {count}',
  'sync.counts.errors': 'Erreurs permanentes : {count}',
  'sync.counts.synced': 'Synchronisées : {count}',
  'sync.lastSynced': 'Dernière synchro : {timestamp}',
  'sync.lastSyncedNever': 'Jamais synchronisé',
  'sync.actions.syncNow': 'Synchroniser maintenant',
  'sync.actions.syncing': 'Synchronisation…',
  'sync.actions.resolveConflicts': 'Résoudre les conflits ({count})',

  // Conflict resolver (§165)
  'sync.conflicts.title': 'Résolution des conflits',
  'sync.conflicts.subtitle':
    'Comparez votre version locale et la version distante avant de choisir.',
  'sync.conflicts.empty': 'Aucun conflit de synchronisation en attente.',
  'sync.conflicts.entityLabel': '{entityType} · {entityId}',
  'sync.conflicts.revisions': 'Local v{localRev} · Distant v{remoteRev}',
  'sync.conflicts.changedFields': 'Champs modifiés ({count})',
  'sync.conflicts.noFieldDiff':
    'Aucune différence de champ détectée en dehors des métadonnées.',
  'sync.conflicts.remoteUnavailable':
    'Version distante indisponible pour le moment. Vous pouvez conserver la version locale ou réessayer la synchronisation.',
  'sync.conflicts.localValue': 'Local : {value}',
  'sync.conflicts.remoteValue': 'Distant : {value}',
  'sync.conflicts.emptyValue': '(vide)',
  'sync.conflicts.keepLocal': 'Garder local',
  'sync.conflicts.keepRemote': 'Garder distant',
  'sync.conflicts.merge': 'Fusionner',
  'sync.conflicts.mergeHint':
    'Choisissez la valeur à conserver pour chaque champ modifié.',
  'sync.conflicts.useLocal': 'Prendre local ({field})',
  'sync.conflicts.useRemote': 'Prendre distant ({field})',
  'sync.conflicts.mergeApply': 'Appliquer la fusion',
  'sync.conflicts.mergeCancel': 'Annuler la fusion',
  'sync.conflicts.resolving': 'Résolution en cours…',
} as const;

export type SyncMessageKey = keyof typeof syncFr;

export const syncEn: Record<SyncMessageKey, string> = {
  // Sync status card (§163–§165)
  'sync.card.title': 'Sync',
  'sync.card.subtitle': 'Honest local outbox and cloud sync status',
  'sync.status.LOCAL_ONLY': 'Local only',
  'sync.status.UNCONFIGURED': 'Unconfigured',
  'sync.status.OFFLINE': 'Offline',
  'sync.status.SYNCED': 'Synced',
  'sync.status.PENDING': 'Pending',
  'sync.status.CONFLICT': 'Conflict detected',
  'sync.statusHelp.LOCAL_ONLY':
    'Your data stays on this device only. Cloud sync is not enabled.',
  'sync.statusHelp.UNCONFIGURED':
    'Cloud sync requires Supabase configuration. Your data remains safely stored locally.',
  'sync.statusHelp.OFFLINE':
    'Network unavailable. Changes stay queued locally and will sync once online.',
  'sync.statusHelp.SYNCED': 'All local changes are up to date.',
  'sync.statusHelp.PENDING': 'Local changes are waiting to sync.',
  'sync.statusHelp.CONFLICT':
    'Concurrent edits require your explicit choice. No local data is silently overwritten.',
  'sync.counts.pending': 'Pending: {count}',
  'sync.counts.conflicts': 'Conflicts: {count}',
  'sync.counts.errors': 'Permanent errors: {count}',
  'sync.counts.synced': 'Synced: {count}',
  'sync.lastSynced': 'Last sync: {timestamp}',
  'sync.lastSyncedNever': 'Never synced',
  'sync.actions.syncNow': 'Sync Now',
  'sync.actions.syncing': 'Syncing…',
  'sync.actions.resolveConflicts': 'Resolve Conflicts ({count})',

  // Conflict resolver (§165)
  'sync.conflicts.title': 'Conflict Resolution',
  'sync.conflicts.subtitle':
    'Compare your local version and the remote version before choosing.',
  'sync.conflicts.empty': 'No open sync conflicts.',
  'sync.conflicts.entityLabel': '{entityType} · {entityId}',
  'sync.conflicts.revisions': 'Local v{localRev} · Remote v{remoteRev}',
  'sync.conflicts.changedFields': 'Changed fields ({count})',
  'sync.conflicts.noFieldDiff':
    'No field differences detected outside metadata.',
  'sync.conflicts.remoteUnavailable':
    'Remote version is currently unavailable. You can keep local or retry syncing later.',
  'sync.conflicts.localValue': 'Local: {value}',
  'sync.conflicts.remoteValue': 'Remote: {value}',
  'sync.conflicts.emptyValue': '(empty)',
  'sync.conflicts.keepLocal': 'Keep Local',
  'sync.conflicts.keepRemote': 'Keep Remote',
  'sync.conflicts.merge': 'Merge',
  'sync.conflicts.mergeHint':
    'Pick which value to keep for each changed field.',
  'sync.conflicts.useLocal': 'Use local ({field})',
  'sync.conflicts.useRemote': 'Use remote ({field})',
  'sync.conflicts.mergeApply': 'Apply Merge',
  'sync.conflicts.mergeCancel': 'Cancel Merge',
  'sync.conflicts.resolving': 'Resolving…',
};

export function tSync(
  locale: 'fr' | 'en',
  key: SyncMessageKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? syncFr[key] : syncEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
