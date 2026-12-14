import React, { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import {
  tSocialSharing,
  type SocialSharingMessageKey,
} from '../../i18n/socialSharing';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  diaryShareScopes,
  type DiarySharePermission,
  type DiaryShareScope,
  type ShareLink,
} from '../../types/social';

export interface DiarySharePermissionFormPayload {
  scope: DiaryShareScope;
  shareCalories: boolean;
  shareMacros: boolean;
  shareFoods: boolean;
  shareWater: boolean;
}

export interface DiaryShareLinkFormPayload {
  permissionId: string;
  label?: string;
  expiresAt?: string | null;
}

export type ShareLinkExpiryPreset = '24h' | '7d' | '30d' | 'none';

const EXPIRY_PRESETS: readonly {
  id: ShareLinkExpiryPreset;
  hours: number | null;
  labelFr: string;
  labelEn: string;
}[] = [
  { id: '24h', hours: 24, labelFr: '24 h', labelEn: '24h' },
  { id: '7d', hours: 24 * 7, labelFr: '7 j', labelEn: '7d' },
  { id: '30d', hours: 24 * 30, labelFr: '30 j', labelEn: '30d' },
  {
    id: 'none',
    hours: null,
    labelFr: 'Sans expiration',
    labelEn: 'No expiration',
  },
] as const;

export interface DiarySharingViewProps {
  locale: 'fr' | 'en';
  permissions: readonly DiarySharePermission[];
  shareLinks: readonly ShareLink[];
  lastCreatedToken?: { linkId: string; rawToken: string } | null;
  portableSnapshotCode?: string | null;
  isLocalMode?: boolean;
  isSubmitting?: boolean;
  now?: () => number;
  onCreatePermission(
    input: DiarySharePermissionFormPayload,
  ): Promise<void> | void;
  onRevokePermission(permissionId: string): Promise<void> | void;
  onCreateLink(input: DiaryShareLinkFormPayload): Promise<void> | void;
  onRevokeLink(linkId: string): Promise<void> | void;
  onShareToken?(input: {
    token: string;
    label?: string | null;
  }): Promise<void> | void;
  onSharePortableSnapshot?(code: string): Promise<void> | void;
}

const SCOPE_KEY_MAP: Record<DiaryShareScope, SocialSharingMessageKey> = {
  PRIVATE: 'socialSharing.diary.scope.PRIVATE',
  FRIENDS: 'socialSharing.diary.scope.FRIENDS',
  PUBLIC: 'socialSharing.diary.scope.PUBLIC',
  ACCESS_LINK: 'socialSharing.diary.scope.ACCESS_LINK',
};

export function DiarySharingView({
  locale,
  permissions,
  shareLinks,
  lastCreatedToken,
  portableSnapshotCode,
  isLocalMode = true,
  isSubmitting = false,
  now = Date.now,
  onCreatePermission,
  onRevokePermission,
  onCreateLink,
  onRevokeLink,
  onShareToken,
  onSharePortableSnapshot,
}: DiarySharingViewProps) {
  const theme = useTheme();
  const t = (
    key: SocialSharingMessageKey,
    params?: Record<string, string | number>,
  ) => tSocialSharing(locale, key, params);

  const [scope, setScope] = useState<DiaryShareScope>('PRIVATE');
  const [shareCalories, setShareCalories] = useState<boolean>(false);
  const [shareMacros, setShareMacros] = useState<boolean>(false);
  const [shareFoods, setShareFoods] = useState<boolean>(false);
  const [shareWater, setShareWater] = useState<boolean>(false);
  const [linkLabel, setLinkLabel] = useState<string>('');
  const [selectedPermissionId, setSelectedPermissionId] = useState<
    string | null
  >(null);
  const [expiryPreset, setExpiryPreset] =
    useState<ShareLinkExpiryPreset>('none');
  const [busyLocal, setBusyLocal] = useState<boolean>(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const busy = isSubmitting || busyLocal;

  const activeNonPrivatePermissions = useMemo(
    () =>
      permissions.filter(
        (permission) => !permission.revokedAt && permission.scope !== 'PRIVATE',
      ),
    [permissions],
  );

  const targetLinkPermission =
    activeNonPrivatePermissions.find((p) => p.id === selectedPermissionId) ??
    activeNonPrivatePermissions[0] ??
    null;

  const describePermission = (permission: DiarySharePermission): string => {
    const scopeText = t(SCOPE_KEY_MAP[permission.scope]);
    const fields = [
      permission.shareCalories ? t('socialSharing.diary.field.calories') : null,
      permission.shareMacros ? t('socialSharing.diary.field.macros') : null,
      permission.shareFoods ? t('socialSharing.diary.field.foods') : null,
      permission.shareWater ? t('socialSharing.diary.field.water') : null,
    ].filter(Boolean);
    return fields.length > 0
      ? `${scopeText} · ${fields.join(', ')}`
      : scopeText;
  };

  const handleSavePermission = async () => {
    if (busy) return;
    setActionError(null);
    setBusyLocal(true);
    try {
      const isPrivate = scope === 'PRIVATE';
      await onCreatePermission({
        scope,
        shareCalories: isPrivate ? false : shareCalories,
        shareMacros: isPrivate ? false : shareMacros,
        shareFoods: isPrivate ? false : shareFoods,
        shareWater: isPrivate ? false : shareWater,
      });
    } catch {
      setActionError(t('socialSharing.diary.saveError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleRevokePermission = async (permissionId: string) => {
    if (busy) return;
    setActionError(null);
    setBusyLocal(true);
    try {
      await onRevokePermission(permissionId);
    } catch {
      setActionError(t('socialSharing.diary.revokeError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleCreateLink = async () => {
    if (busy || !targetLinkPermission) return;
    setActionError(null);
    setShareFeedback(null);
    setBusyLocal(true);
    try {
      const trimmedLabel = linkLabel.trim();
      const presetConfig = EXPIRY_PRESETS.find((p) => p.id === expiryPreset);
      const expiresAt =
        presetConfig && presetConfig.hours !== null
          ? new Date(now() + presetConfig.hours * 3_600_000).toISOString()
          : null;
      await onCreateLink({
        permissionId: targetLinkPermission.id,
        ...(trimmedLabel ? { label: trimmedLabel } : {}),
        expiresAt,
      });
      setLinkLabel('');
      setExpiryPreset('none');
    } catch {
      setActionError(t('socialSharing.links.createError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleRevokeLink = async (linkId: string) => {
    if (busy) return;
    setActionError(null);
    setBusyLocal(true);
    try {
      await onRevokeLink(linkId);
    } catch {
      setActionError(t('socialSharing.links.revokeError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleShareToken = async (token: string, label?: string | null) => {
    setActionError(null);
    setShareFeedback(null);
    try {
      if (onShareToken) {
        await onShareToken({ token, label });
      } else if (typeof Share?.share === 'function') {
        await Share.share({
          title: label ?? t('socialSharing.links.defaultLabel'),
          message: token,
        });
      }
      setShareFeedback(t('socialSharing.links.shareReady'));
    } catch {
      setActionError(t('socialSharing.links.shareError'));
    }
  };

  const handleSharePortableSnapshot = async (code: string) => {
    setActionError(null);
    setShareFeedback(null);
    try {
      if (onSharePortableSnapshot) {
        await onSharePortableSnapshot(code);
      } else if (typeof Share?.share === 'function') {
        await Share.share({
          title: t('socialSharing.links.portableSnapshotTitle'),
          message: code,
        });
      }
      setShareFeedback(t('socialSharing.links.portableReady'));
    } catch {
      setActionError(t('socialSharing.links.shareError'));
    }
  };

  const shareActionTitle = t('socialSharing.links.shareAction');

  const renderToggle = (
    label: string,
    checked: boolean,
    onToggle: () => void,
    disabledToggle: boolean,
  ) => (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled: disabledToggle }}
      disabled={disabledToggle}
      onPress={onToggle}
      style={[
        styles.toggleChip,
        {
          backgroundColor: checked ? theme.accent : theme.raised,
          borderColor: checked ? theme.accent : theme.border,
          opacity: disabledToggle ? 0.5 : 1,
        },
      ]}
    >
      <Text
        style={{
          color: checked ? theme.accentText : theme.text,
          fontSize: typography.caption,
          fontWeight: '600',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View style={styles.container}>
      {isLocalMode ? (
        <View
          testID="diary-sharing-local-mode-banner"
          accessibilityRole="alert"
          style={[
            styles.tokenBanner,
            { backgroundColor: theme.raised, borderColor: theme.accent },
          ]}
        >
          <Text
            style={{
              color: theme.accent,
              fontSize: typography.caption,
              fontWeight: '700',
            }}
          >
            {t('socialSharing.localMode.title')}
          </Text>
          <Text style={{ color: theme.muted, fontSize: typography.caption }}>
            {t('socialSharing.localMode.body')}
          </Text>
        </View>
      ) : null}

      <Card>
        <Label large>{t('socialSharing.diary.title')}</Label>
        <View
          style={[
            styles.badge,
            { backgroundColor: theme.raised, borderColor: theme.border },
          ]}
        >
          <Text
            style={{
              color: theme.accent,
              fontSize: typography.caption,
              fontWeight: '700',
            }}
          >
            {t('socialSharing.diary.defaultPrivateBadge')}
          </Text>
        </View>
        <Label muted>{t('socialSharing.diary.defaultPrivateDesc')}</Label>

        <Label>{t('socialSharing.diary.scopeLabel')}</Label>
        <Row>
          {diaryShareScopes.map((itemScope) => {
            const selected = scope === itemScope;
            const scopeLabel = t(SCOPE_KEY_MAP[itemScope]);
            return (
              <Pressable
                key={itemScope}
                accessibilityRole="button"
                accessibilityLabel={scopeLabel}
                accessibilityState={{ selected }}
                onPress={() => setScope(itemScope)}
                style={[
                  styles.toggleChip,
                  {
                    backgroundColor: selected ? theme.accent : theme.raised,
                    borderColor: selected ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: selected ? theme.accentText : theme.text,
                    fontSize: typography.caption,
                    fontWeight: '600',
                  }}
                >
                  {scopeLabel}
                </Text>
              </Pressable>
            );
          })}
        </Row>

        <Label>{t('socialSharing.diary.fieldsTitle')}</Label>
        <Row>
          {renderToggle(
            t('socialSharing.diary.field.calories'),
            scope !== 'PRIVATE' && shareCalories,
            () => setShareCalories((v) => !v),
            scope === 'PRIVATE',
          )}
          {renderToggle(
            t('socialSharing.diary.field.macros'),
            scope !== 'PRIVATE' && shareMacros,
            () => setShareMacros((v) => !v),
            scope === 'PRIVATE',
          )}
          {renderToggle(
            t('socialSharing.diary.field.foods'),
            scope !== 'PRIVATE' && shareFoods,
            () => setShareFoods((v) => !v),
            scope === 'PRIVATE',
          )}
          {renderToggle(
            t('socialSharing.diary.field.water'),
            scope !== 'PRIVATE' && shareWater,
            () => setShareWater((v) => !v),
            scope === 'PRIVATE',
          )}
        </Row>

        <View
          style={[
            styles.lockedBox,
            { backgroundColor: theme.background, borderColor: theme.border },
          ]}
        >
          <Text
            style={{
              color: theme.text,
              fontSize: typography.caption,
              fontWeight: '700',
            }}
          >
            {t('socialSharing.diary.lockedTitle')}
          </Text>
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={t('socialSharing.diary.locked.notes')}
            accessibilityState={{ checked: false, disabled: true }}
            disabled
            style={styles.lockedRow}
          >
            <Text style={{ color: theme.muted, fontSize: typography.caption }}>
              {t('socialSharing.diary.locked.notes')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={t('socialSharing.diary.locked.medication')}
            accessibilityState={{ checked: false, disabled: true }}
            disabled
            style={styles.lockedRow}
          >
            <Text style={{ color: theme.muted, fontSize: typography.caption }}>
              {t('socialSharing.diary.locked.medication')}
            </Text>
          </Pressable>
          <Text style={{ color: theme.muted, fontSize: typography.caption }}>
            {t('socialSharing.diary.locked.weight')}
          </Text>
        </View>

        <Button
          title={
            busy
              ? t('socialSharing.diary.saving')
              : t('socialSharing.diary.savePermission')
          }
          disabled={busy}
          onPress={() => {
            void handleSavePermission();
          }}
        />
      </Card>

      <Card>
        <Label large>{t('socialSharing.diary.permissionsTitle')}</Label>
        {permissions.length === 0 ? (
          <Label muted>{t('socialSharing.diary.permissionsEmpty')}</Label>
        ) : (
          permissions.map((permission) => {
            const isRevoked = Boolean(permission.revokedAt);
            const activeFlags = [
              permission.shareCalories
                ? t('socialSharing.diary.field.calories')
                : null,
              permission.shareMacros
                ? t('socialSharing.diary.field.macros')
                : null,
              permission.shareFoods
                ? t('socialSharing.diary.field.foods')
                : null,
              permission.shareWater
                ? t('socialSharing.diary.field.water')
                : null,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <View
                key={permission.id}
                style={[
                  styles.itemRow,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.background,
                  },
                ]}
              >
                <View style={styles.itemMeta}>
                  <Text
                    style={{
                      color: theme.text,
                      fontSize: typography.body,
                      fontWeight: '600',
                    }}
                  >
                    {`${t(SCOPE_KEY_MAP[permission.scope])} — ${
                      isRevoked
                        ? t('socialSharing.diary.statusRevoked')
                        : t('socialSharing.diary.statusActive')
                    }`}
                  </Text>
                  {activeFlags ? (
                    <Text
                      style={{
                        color: theme.muted,
                        fontSize: typography.caption,
                      }}
                    >
                      {activeFlags}
                    </Text>
                  ) : null}
                </View>
                {!isRevoked ? (
                  <Button
                    testID={`revoke-permission-${permission.id}`}
                    secondary
                    disabled={busy}
                    title={t('socialSharing.diary.revokePermission')}
                    onPress={() => {
                      void handleRevokePermission(permission.id);
                    }}
                  />
                ) : null}
              </View>
            );
          })
        )}
      </Card>

      <Card>
        <Label large>{t('socialSharing.links.title')}</Label>
        <Label muted>{t('socialSharing.links.subtitle')}</Label>

        {lastCreatedToken ? (
          <View
            style={[
              styles.tokenBanner,
              { backgroundColor: theme.raised, borderColor: theme.accent },
            ]}
          >
            <Text
              style={{
                color: theme.accent,
                fontSize: typography.caption,
                fontWeight: '700',
              }}
            >
              {t('socialSharing.links.tokenBannerTitle')}
            </Text>
            <Text style={{ color: theme.text, fontSize: typography.caption }}>
              {lastCreatedToken.rawToken}
            </Text>
            <Row>
              <Button
                testID="share-last-created-token"
                title={shareActionTitle}
                disabled={busy}
                onPress={() => {
                  void handleShareToken(lastCreatedToken.rawToken);
                }}
              />
            </Row>
            {portableSnapshotCode ? (
              <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
                <Text
                  style={{
                    color: theme.text,
                    fontSize: typography.caption,
                    fontWeight: '700',
                  }}
                >
                  {t('socialSharing.links.portableSnapshotTitle')}
                </Text>
                <Text
                  style={{ color: theme.muted, fontSize: typography.caption }}
                >
                  {t('socialSharing.links.portableSnapshotHint')}
                </Text>
                <Row>
                  <Button
                    testID="share-portable-diary-snapshot"
                    secondary
                    title={t('socialSharing.links.sharePortableAction')}
                    disabled={busy}
                    onPress={() => {
                      void handleSharePortableSnapshot(portableSnapshotCode);
                    }}
                  />
                </Row>
              </View>
            ) : null}
          </View>
        ) : null}

        {shareFeedback ? (
          <Text
            accessibilityRole="alert"
            style={{
              color: theme.accent,
              fontSize: typography.caption,
              fontWeight: '600',
            }}
          >
            {shareFeedback}
          </Text>
        ) : null}

        {actionError ? (
          <Text
            accessibilityRole="alert"
            style={{
              color: theme.danger,
              fontSize: typography.caption,
              fontWeight: '600',
            }}
          >
            {actionError}
          </Text>
        ) : null}

        {targetLinkPermission ? (
          <>
            <Label>
              {locale === 'fr' ? 'Autorisation cible' : 'Target permission'}
            </Label>
            <Row>
              {activeNonPrivatePermissions.map((permission) => {
                const selected = permission.id === targetLinkPermission.id;
                const permLabel = describePermission(permission);
                return (
                  <Pressable
                    key={permission.id}
                    testID={`select-link-permission-${permission.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={permLabel}
                    accessibilityState={{ selected }}
                    disabled={busy}
                    onPress={() => setSelectedPermissionId(permission.id)}
                    style={[
                      styles.toggleChip,
                      {
                        backgroundColor: selected ? theme.accent : theme.raised,
                        borderColor: selected ? theme.accent : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: selected ? theme.accentText : theme.text,
                        fontSize: typography.caption,
                        fontWeight: '600',
                      }}
                    >
                      {permLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </Row>
            <Field
              label={t('socialSharing.links.labelInput')}
              placeholder={t('socialSharing.links.labelPlaceholder')}
              value={linkLabel}
              onChangeText={setLinkLabel}
            />
            <Label>
              {locale === 'fr' ? 'Durée de validité' : 'Expiration'}
            </Label>
            <Row>
              {EXPIRY_PRESETS.map((preset) => {
                const selected = expiryPreset === preset.id;
                const presetLabel =
                  locale === 'fr' ? preset.labelFr : preset.labelEn;
                return (
                  <Pressable
                    key={preset.id}
                    testID={`share-link-expiry-${preset.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={presetLabel}
                    accessibilityState={{ selected }}
                    disabled={busy}
                    onPress={() => setExpiryPreset(preset.id)}
                    style={[
                      styles.toggleChip,
                      {
                        backgroundColor: selected ? theme.accent : theme.raised,
                        borderColor: selected ? theme.accent : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: selected ? theme.accentText : theme.text,
                        fontSize: typography.caption,
                        fontWeight: '600',
                      }}
                    >
                      {presetLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </Row>
            <Button
              title={t('socialSharing.links.create')}
              disabled={busy}
              onPress={() => {
                void handleCreateLink();
              }}
            />
          </>
        ) : (
          <Label muted>{t('socialSharing.links.noActivePermission')}</Label>
        )}

        {shareLinks.length === 0 ? (
          <Label muted>{t('socialSharing.links.empty')}</Label>
        ) : (
          shareLinks.map((link) => {
            const isRevoked = Boolean(link.revokedAt);
            return (
              <View
                key={link.id}
                style={[
                  styles.itemRow,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.background,
                  },
                ]}
              >
                <View style={styles.itemMeta}>
                  <Text
                    style={{
                      color: theme.text,
                      fontSize: typography.body,
                      fontWeight: '600',
                    }}
                  >
                    {`${link.label ?? t('socialSharing.links.defaultLabel')} — ${
                      isRevoked
                        ? t('socialSharing.diary.statusRevoked')
                        : t('socialSharing.diary.statusActive')
                    }`}
                  </Text>
                  <Text
                    style={{ color: theme.muted, fontSize: typography.caption }}
                  >
                    {`${t('socialSharing.links.accessCount', {
                      count: link.accessCount,
                    })} · ${
                      link.expiresAt
                        ? t('socialSharing.links.expiresAt', {
                            date: link.expiresAt,
                          })
                        : t('socialSharing.links.noExpiry')
                    }`}
                  </Text>
                </View>
                {!isRevoked ? (
                  <Row>
                    {lastCreatedToken && lastCreatedToken.linkId === link.id ? (
                      <Button
                        testID={`share-link-${link.id}`}
                        disabled={busy}
                        title={shareActionTitle}
                        onPress={() => {
                          void handleShareToken(
                            lastCreatedToken.rawToken,
                            link.label,
                          );
                        }}
                      />
                    ) : null}
                    <Button
                      testID={`revoke-link-${link.id}`}
                      secondary
                      disabled={busy}
                      title={t('socialSharing.links.revoke')}
                      onPress={() => {
                        void handleRevokeLink(link.id);
                      }}
                    />
                  </Row>
                ) : null}
              </View>
            );
          })
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  toggleChip: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
  },
  lockedBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  lockedRow: {
    paddingVertical: spacing.xs,
  },
  itemRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  itemMeta: {
    gap: spacing.xs,
  },
  tokenBanner: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
});
