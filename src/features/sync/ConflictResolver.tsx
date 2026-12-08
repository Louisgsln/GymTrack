import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import { tSync } from '../../i18n/sync';
import { usePreferences } from '../../store/preferences';
import {
  diffConflictPayloads,
  type ResolveSyncConflictInput,
} from '../../sync/conflicts';
import type { SyncConflictRecord } from '../../types/authSync';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export interface ConflictResolverProps {
  conflicts: readonly SyncConflictRecord[];
  onResolve: (input: ResolveSyncConflictInput) => void | Promise<void>;
  resolvingOperationId?: string | null;
  errorMessage?: string | null;
  locale?: 'fr' | 'en';
}

function formatDiffValue(value: unknown, locale: 'fr' | 'en'): string {
  if (value === null || value === undefined || value === '') {
    return tSync(locale, 'sync.conflicts.emptyValue');
  }
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

function shortId(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id;
}

export function ConflictResolver({
  conflicts,
  onResolve,
  resolvingOperationId = null,
  errorMessage = null,
  locale: localeProp,
}: ConflictResolverProps) {
  const storeLocale = usePreferences((s) => s.locale);
  const locale = localeProp ?? storeLocale;
  const c = useTheme();

  const [mergingId, setMergingId] = useState<string | null>(null);
  const [fieldChoices, setFieldChoices] = useState<
    Record<string, 'local' | 'remote'>
  >({});

  const openMerge = (conflict: SyncConflictRecord) => {
    const diffs = diffConflictPayloads(
      conflict.localPayload,
      conflict.remotePayload,
    );
    const initial: Record<string, 'local' | 'remote'> = {};
    for (const diff of diffs) {
      initial[diff.field] = 'local';
    }
    setFieldChoices(initial);
    setMergingId(conflict.operationId);
  };

  const applyMerge = (conflict: SyncConflictRecord) => {
    if (!conflict.remotePayload) return;
    const merged: Record<string, unknown> = {
      ...conflict.localPayload,
      id: conflict.entityId,
      ownerId: conflict.ownerId,
      revision: conflict.remoteRevision + 1,
    };
    const diffs = diffConflictPayloads(
      conflict.localPayload,
      conflict.remotePayload,
    );
    for (const diff of diffs) {
      const choice = fieldChoices[diff.field] ?? 'local';
      if (choice === 'remote') {
        if (diff.remoteValue === undefined) {
          delete merged[diff.field];
        } else {
          merged[diff.field] = diff.remoteValue;
        }
      }
    }
    setMergingId(null);
    void onResolve({
      operationId: conflict.operationId,
      resolution: 'MERGED',
      mergedPayload: merged,
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Label large>{tSync(locale, 'sync.conflicts.title')}</Label>
        <Label muted>{tSync(locale, 'sync.conflicts.subtitle')}</Label>
      </View>

      {errorMessage ? (
        <Text style={[styles.errorText, { color: c.danger }]}>
          {errorMessage}
        </Text>
      ) : null}

      {conflicts.length === 0 ? (
        <Card>
          <Label muted>{tSync(locale, 'sync.conflicts.empty')}</Label>
        </Card>
      ) : (
        conflicts.map((conflict) => {
          const diffs = diffConflictPayloads(
            conflict.localPayload,
            conflict.remotePayload,
          );
          const isResolving = resolvingOperationId === conflict.operationId;
          const isMerging = mergingId === conflict.operationId;
          const hasRemote = conflict.remotePayload !== null;

          return (
            <Card key={conflict.operationId}>
              <View style={styles.conflictHeader}>
                <Label large>
                  {tSync(locale, 'sync.conflicts.entityLabel', {
                    entityType: conflict.entityType,
                    entityId: shortId(conflict.entityId),
                  })}
                </Label>
                <Label muted>
                  {tSync(locale, 'sync.conflicts.revisions', {
                    localRev: conflict.localRevision,
                    remoteRev: conflict.remoteRevision,
                  })}
                </Label>
              </View>

              {!hasRemote ? (
                <Label muted>
                  {tSync(locale, 'sync.conflicts.remoteUnavailable')}
                </Label>
              ) : diffs.length === 0 ? (
                <Label muted>
                  {tSync(locale, 'sync.conflicts.noFieldDiff')}
                </Label>
              ) : (
                <View style={styles.diffList}>
                  <Text style={[styles.diffSectionTitle, { color: c.muted }]}>
                    {tSync(locale, 'sync.conflicts.changedFields', {
                      count: diffs.length,
                    })}
                  </Text>
                  {diffs.map((diff) => {
                    const selected = fieldChoices[diff.field] ?? 'local';
                    return (
                      <View
                        key={diff.field}
                        style={[
                          styles.diffRow,
                          {
                            borderColor: c.border,
                            backgroundColor: c.background,
                          },
                        ]}
                      >
                        <Text style={[styles.fieldName, { color: c.text }]}>
                          {diff.field}
                        </Text>
                        <Text style={[styles.diffValue, { color: c.text }]}>
                          {tSync(locale, 'sync.conflicts.localValue', {
                            value: formatDiffValue(diff.localValue, locale),
                          })}
                        </Text>
                        <Text style={[styles.diffValue, { color: c.muted }]}>
                          {tSync(locale, 'sync.conflicts.remoteValue', {
                            value: formatDiffValue(diff.remoteValue, locale),
                          })}
                        </Text>
                        {isMerging ? (
                          <Row>
                            <Button
                              secondary={selected !== 'local'}
                              selected={selected === 'local'}
                              title={tSync(locale, 'sync.conflicts.useLocal', {
                                field: diff.field,
                              })}
                              onPress={() =>
                                setFieldChoices((prev) => ({
                                  ...prev,
                                  [diff.field]: 'local',
                                }))
                              }
                            />
                            <Button
                              secondary={selected !== 'remote'}
                              selected={selected === 'remote'}
                              title={tSync(locale, 'sync.conflicts.useRemote', {
                                field: diff.field,
                              })}
                              onPress={() =>
                                setFieldChoices((prev) => ({
                                  ...prev,
                                  [diff.field]: 'remote',
                                }))
                              }
                            />
                          </Row>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )}

              {isMerging ? (
                <View style={styles.mergeActions}>
                  <Label muted>
                    {tSync(locale, 'sync.conflicts.mergeHint')}
                  </Label>
                  <Row>
                    <Button
                      disabled={isResolving || !hasRemote}
                      title={
                        isResolving
                          ? tSync(locale, 'sync.conflicts.resolving')
                          : tSync(locale, 'sync.conflicts.mergeApply')
                      }
                      onPress={() => applyMerge(conflict)}
                    />
                    <Button
                      secondary
                      disabled={isResolving}
                      title={tSync(locale, 'sync.conflicts.mergeCancel')}
                      onPress={() => setMergingId(null)}
                    />
                  </Row>
                </View>
              ) : (
                <Row>
                  <Button
                    disabled={isResolving}
                    title={
                      isResolving
                        ? tSync(locale, 'sync.conflicts.resolving')
                        : tSync(locale, 'sync.conflicts.keepLocal')
                    }
                    onPress={() =>
                      void onResolve({
                        operationId: conflict.operationId,
                        resolution: 'KEEP_LOCAL',
                      })
                    }
                  />
                  <Button
                    secondary
                    disabled={isResolving || !hasRemote}
                    title={tSync(locale, 'sync.conflicts.keepRemote')}
                    onPress={() =>
                      void onResolve({
                        operationId: conflict.operationId,
                        resolution: 'KEEP_REMOTE',
                      })
                    }
                  />
                  <Button
                    secondary
                    disabled={isResolving || !hasRemote}
                    title={tSync(locale, 'sync.conflicts.merge')}
                    onPress={() => openMerge(conflict)}
                  />
                </Row>
              )}
            </Card>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  header: {
    gap: spacing.xs,
  },
  conflictHeader: {
    gap: spacing.xs,
  },
  diffList: {
    gap: spacing.sm,
  },
  diffSectionTitle: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  diffRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  fieldName: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  diffValue: {
    fontSize: typography.caption,
  },
  mergeActions: {
    gap: spacing.sm,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
