import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import { tSocialFeed, type SocialFeedMessageKey } from '../../i18n/socialFeed';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { FollowRequest } from '../../types/social';

export interface FollowRequestsViewProps {
  locale: 'fr' | 'en';
  incomingRequests: readonly FollowRequest[];
  outgoingRequests?: readonly FollowRequest[];
  userNames?: Record<string, string>;
  isSubmitting?: boolean;
  onAccept(requestId: string): Promise<void> | void;
  onDecline(requestId: string): Promise<void> | void;
  onCancel?(requestId: string): Promise<void> | void;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveDisplayName(
  userId: string,
  fallback: string,
  userNames?: Record<string, string>,
): string {
  const known = userNames?.[userId]?.trim();
  if (known) return known;
  return UUID_PATTERN.test(userId) ? fallback : userId;
}

export function FollowRequestsView({
  locale,
  incomingRequests,
  outgoingRequests = [],
  userNames,
  isSubmitting = false,
  onAccept,
  onDecline,
  onCancel,
}: FollowRequestsViewProps) {
  const theme = useTheme();
  const t = (
    key: SocialFeedMessageKey,
    params?: Record<string, string | number>,
  ) => tSocialFeed(locale, key, params);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const runAction = async (
    requestId: string,
    action: () => Promise<void> | void,
  ) => {
    if (isSubmitting || busyId !== null) return;
    setErrorMessage(null);
    setBusyId(requestId);
    try {
      await action();
    } catch {
      setErrorMessage(t('socialFeed.requests.actionError'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.container}>
      <Card>
        <Label large>{t('socialFeed.requests.title')}</Label>
        {errorMessage ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.errorBanner,
              { borderColor: theme.danger, backgroundColor: theme.raised },
            ]}
          >
            <Text style={[styles.errorText, { color: theme.danger }]}>
              {errorMessage}
            </Text>
          </View>
        ) : null}

        <Label muted>{t('socialFeed.requests.incomingTitle')}</Label>
        {incomingRequests.length === 0 ? (
          <Label muted>{t('socialFeed.requests.empty')}</Label>
        ) : (
          <View style={styles.list}>
            {incomingRequests.map((req) => {
              const name = resolveDisplayName(
                req.requesterId,
                t('socialFeed.author.fallback'),
                userNames,
              );
              const disabled = isSubmitting || busyId !== null;
              return (
                <View
                  key={req.id}
                  style={[
                    styles.itemRow,
                    {
                      backgroundColor: theme.raised,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.itemMeta}>
                    <Text style={[styles.userName, { color: theme.text }]}>
                      {name}
                    </Text>
                    <Text style={[styles.timestamp, { color: theme.muted }]}>
                      {req.createdAt.slice(0, 10)}
                    </Text>
                  </View>
                  <Row>
                    <Button
                      title={t('socialFeed.requests.accept')}
                      disabled={disabled}
                      onPress={() => {
                        void runAction(req.id, () => onAccept(req.id));
                      }}
                    />
                    <Button
                      title={t('socialFeed.requests.decline')}
                      secondary
                      disabled={disabled}
                      onPress={() => {
                        void runAction(req.id, () => onDecline(req.id));
                      }}
                    />
                  </Row>
                </View>
              );
            })}
          </View>
        )}

        {outgoingRequests.length > 0 ? (
          <View style={styles.outgoingSection}>
            <Label muted>{t('socialFeed.requests.outgoingTitle')}</Label>
            <View style={styles.list}>
              {outgoingRequests.map((req) => {
                const name = resolveDisplayName(
                  req.targetId,
                  t('socialFeed.author.fallback'),
                  userNames,
                );
                const disabled = isSubmitting || busyId !== null;
                return (
                  <View
                    key={req.id}
                    style={[
                      styles.itemRow,
                      {
                        backgroundColor: theme.raised,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <View style={styles.itemMeta}>
                      <Text style={[styles.userName, { color: theme.text }]}>
                        {name}
                      </Text>
                      <Text style={[styles.timestamp, { color: theme.muted }]}>
                        {req.createdAt.slice(0, 10)}
                      </Text>
                    </View>
                    {onCancel ? (
                      <Button
                        title={t('socialFeed.requests.cancel')}
                        secondary
                        disabled={disabled}
                        onPress={() => {
                          void runAction(req.id, () => onCancel(req.id));
                        }}
                      />
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: spacing.md,
  },
  list: {
    gap: spacing.sm,
  },
  outgoingSection: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  itemRow: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.sm,
  },
  itemMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  userName: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  timestamp: {
    fontSize: typography.caption,
  },
  errorBanner: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
