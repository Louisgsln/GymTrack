import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Button, Card, Label, Row } from '../../components/ui';
import { tSocialFeed, type SocialFeedMessageKey } from '../../i18n/socialFeed';
import type { SocialPrivacySettingsPatch } from '../../services/socialGraph';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type {
  DiaryShareScope,
  SocialPrivacySettings,
} from '../../types/social';

export interface SocialProfileSummary {
  userId: string;
  displayName: string;
  username?: string;
  bio?: string;
  isPrivateAccount?: boolean;
  followerCount: number;
  followingCount: number;
  workoutPostCount?: number;
}

export interface SocialProfileViewProps {
  locale: 'fr' | 'en';
  profile: SocialProfileSummary;
  isOwnProfile: boolean;
  isFollowing?: boolean;
  hasPendingRequest?: boolean;
  isBlocked?: boolean;
  privacySettings?: SocialPrivacySettings;
  isSubmitting?: boolean;
  onFollow?(): Promise<void> | void;
  onUnfollow?(): Promise<void> | void;
  onSendFollowRequest?(): Promise<void> | void;
  onBlock?(reason?: string): Promise<void> | void;
  onUnblock?(): Promise<void> | void;
  onReport?(): void;
  onSavePrivacySettings?(
    patch: SocialPrivacySettingsPatch,
  ): Promise<void> | void;
}

const DIARY_SCOPE_KEYS: Record<DiaryShareScope, SocialFeedMessageKey> = {
  PRIVATE: 'socialFeed.privacy.diaryScope.PRIVATE',
  FRIENDS: 'socialFeed.privacy.diaryScope.FRIENDS',
  PUBLIC: 'socialFeed.privacy.diaryScope.PUBLIC',
  ACCESS_LINK: 'socialFeed.privacy.diaryScope.ACCESS_LINK',
};

export function SocialProfileView({
  locale,
  profile,
  isOwnProfile,
  isFollowing = false,
  hasPendingRequest = false,
  isBlocked = false,
  privacySettings,
  isSubmitting = false,
  onFollow,
  onUnfollow,
  onSendFollowRequest,
  onBlock,
  onUnblock,
  onReport,
  onSavePrivacySettings,
}: SocialProfileViewProps) {
  const theme = useTheme();
  const t = (
    key: SocialFeedMessageKey,
    params?: Record<string, string | number>,
  ) => tSocialFeed(locale, key, params);

  const [confirmingBlock, setConfirmingBlock] = useState(false);
  const [busyLocal, setBusyLocal] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const busy = isSubmitting || busyLocal;

  const runAction = async (fn: () => Promise<void> | void) => {
    if (busy) return;
    setErrorMessage(null);
    setBusyLocal(true);
    try {
      await fn();
    } catch {
      setErrorMessage(t('socialFeed.profile.actionError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const renderPrivacyToggle = (
    labelKey: SocialFeedMessageKey,
    value: boolean,
    field:
      | 'autoPublishWorkouts'
      | 'shareBodyWeight'
      | 'leaderboardOptIn'
      | 'comparisonOptIn',
  ) => {
    const label = t(labelKey);
    return (
      <Pressable
        key={field}
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityState={{ checked: value, disabled: busy }}
        disabled={busy || !onSavePrivacySettings}
        onPress={() => {
          if (!onSavePrivacySettings) return;
          void runAction(() => onSavePrivacySettings({ [field]: !value }));
        }}
        style={[
          styles.toggleRow,
          { backgroundColor: theme.raised, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.toggleLabel, { color: theme.text }]}>{label}</Text>
        <Text
          style={[
            styles.toggleValue,
            { color: value ? theme.accent : theme.muted },
          ]}
        >
          {value
            ? t('socialFeed.privacy.toggleOn')
            : t('socialFeed.privacy.toggleOff')}
        </Text>
      </Pressable>
    );
  };

  const isLockedPrivateProfile =
    !isOwnProfile && !isBlocked && profile.isPrivateAccount === true;

  return (
    <View style={styles.container}>
      <Card>
        <View style={styles.header}>
          <Label large>{profile.displayName}</Label>
          {profile.username ? (
            <Label muted>{`@${profile.username}`}</Label>
          ) : null}
          {profile.isPrivateAccount ? (
            <Text style={[styles.badge, { color: theme.muted }]}>
              {t('socialFeed.profile.privateBadge')}
            </Text>
          ) : null}
        </View>

        {isLockedPrivateProfile ? (
          <View
            testID="social-profile-private-locked"
            style={[
              styles.noticeBox,
              { backgroundColor: theme.raised, borderColor: theme.border },
            ]}
          >
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <Icon name="lock" size={18} color={theme.muted} />
              <Text style={[styles.noticeText, { color: theme.text }]}>
                {t('socialFeed.profile.privateLockedTitle')}
              </Text>
            </View>
            <Label muted>{t('socialFeed.profile.privateLockedBody')}</Label>
          </View>
        ) : (
          <>
            {profile.bio ? <Label>{profile.bio}</Label> : null}

            <Row>
              <Text style={[styles.statText, { color: theme.text }]}>
                {t('socialFeed.profile.followers', {
                  count: profile.followerCount,
                })}
              </Text>
              <Text style={[styles.statText, { color: theme.text }]}>
                {t('socialFeed.profile.following', {
                  count: profile.followingCount,
                })}
              </Text>
              {profile.workoutPostCount !== undefined ? (
                <Text style={[styles.statText, { color: theme.muted }]}>
                  {t('socialFeed.profile.workoutPosts', {
                    count: profile.workoutPostCount,
                  })}
                </Text>
              ) : null}
            </Row>
          </>
        )}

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

        {!isOwnProfile ? (
          <View style={styles.actionsSection}>
            {isBlocked ? (
              <View
                accessibilityRole="alert"
                style={[
                  styles.noticeBox,
                  { backgroundColor: theme.raised, borderColor: theme.danger },
                ]}
              >
                <Text style={[styles.noticeText, { color: theme.danger }]}>
                  {t('socialFeed.profile.blockedBanner')}
                </Text>
                {onUnblock ? (
                  <Button
                    title={t('socialFeed.profile.unblock')}
                    secondary
                    disabled={busy}
                    onPress={() => {
                      void runAction(onUnblock);
                    }}
                  />
                ) : null}
              </View>
            ) : (
              <>
                <Row>
                  {isFollowing && onUnfollow ? (
                    <Button
                      title={t('socialFeed.profile.unfollow')}
                      secondary
                      disabled={busy}
                      onPress={() => {
                        void runAction(onUnfollow);
                      }}
                    />
                  ) : hasPendingRequest ? (
                    <Button
                      title={t('socialFeed.profile.requestPending')}
                      secondary
                      disabled
                      onPress={() => undefined}
                    />
                  ) : profile.isPrivateAccount && onSendFollowRequest ? (
                    <Button
                      title={t('socialFeed.profile.requestFollow')}
                      disabled={busy}
                      onPress={() => {
                        void runAction(onSendFollowRequest);
                      }}
                    />
                  ) : onFollow ? (
                    <Button
                      title={t('socialFeed.profile.follow')}
                      disabled={busy}
                      onPress={() => {
                        void runAction(onFollow);
                      }}
                    />
                  ) : null}

                  {onBlock && !confirmingBlock ? (
                    <Button
                      title={t('socialFeed.profile.block')}
                      secondary
                      disabled={busy}
                      onPress={() => setConfirmingBlock(true)}
                    />
                  ) : null}

                  {onReport ? (
                    <Button
                      title={t('socialFeed.profile.reportUser')}
                      secondary
                      disabled={busy}
                      onPress={onReport}
                    />
                  ) : null}
                </Row>

                {confirmingBlock && onBlock ? (
                  <View
                    style={[
                      styles.noticeBox,
                      {
                        backgroundColor: theme.raised,
                        borderColor: theme.danger,
                      },
                    ]}
                  >
                    <Text style={[styles.noticeText, { color: theme.text }]}>
                      {t('socialFeed.profile.blockConfirmPrompt')}
                    </Text>
                    <Row>
                      <Button
                        title={t('socialFeed.profile.blockConfirm')}
                        disabled={busy}
                        onPress={() => {
                          void runAction(async () => {
                            await onBlock();
                            setConfirmingBlock(false);
                          });
                        }}
                      />
                      <Button
                        title={t('socialFeed.profile.blockCancel')}
                        secondary
                        disabled={busy}
                        onPress={() => setConfirmingBlock(false)}
                      />
                    </Row>
                  </View>
                ) : null}
              </>
            )}
          </View>
        ) : null}
      </Card>

      {isOwnProfile && privacySettings ? (
        <Card>
          <Label large>{t('socialFeed.privacy.title')}</Label>
          <Label muted>{t('socialFeed.privacy.subtitle')}</Label>
          <Text style={[styles.statText, { color: theme.text }]}>
            {t('socialFeed.privacy.diaryVisibility', {
              scope: t(
                DIARY_SCOPE_KEYS[privacySettings.nutritionDiaryVisibility],
              ),
            })}
          </Text>
          <View style={styles.toggleList}>
            <Pressable
              key="accountVisibility"
              testID="social-privacy-account-visibility"
              accessibilityRole="switch"
              accessibilityLabel={t('socialFeed.accountVisibility.toggleLabel')}
              accessibilityState={{
                checked: privacySettings.accountVisibility === 'PUBLIC',
                disabled: busy,
              }}
              disabled={busy || !onSavePrivacySettings}
              onPress={() => {
                if (!onSavePrivacySettings) return;
                void runAction(() =>
                  onSavePrivacySettings({
                    accountVisibility:
                      privacySettings.accountVisibility === 'PUBLIC'
                        ? 'PRIVATE'
                        : 'PUBLIC',
                  }),
                );
              }}
              style={[
                styles.toggleRow,
                { backgroundColor: theme.raised, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.toggleLabel, { color: theme.text }]}>
                {t('socialFeed.accountVisibility.toggleLabel')}
              </Text>
              <Text
                style={[
                  styles.toggleValue,
                  {
                    color:
                      privacySettings.accountVisibility === 'PUBLIC'
                        ? theme.accent
                        : theme.muted,
                  },
                ]}
              >
                {privacySettings.accountVisibility === 'PUBLIC'
                  ? t('socialFeed.accountVisibility.publicBadge')
                  : t('socialFeed.accountVisibility.privateBadge')}
              </Text>
            </Pressable>
            {renderPrivacyToggle(
              'socialFeed.privacy.autoPublishWorkouts',
              privacySettings.autoPublishWorkouts,
              'autoPublishWorkouts',
            )}
            {renderPrivacyToggle(
              'socialFeed.privacy.shareBodyWeight',
              privacySettings.shareBodyWeight,
              'shareBodyWeight',
            )}
            {renderPrivacyToggle(
              'socialFeed.privacy.leaderboardOptIn',
              privacySettings.leaderboardOptIn,
              'leaderboardOptIn',
            )}
            {renderPrivacyToggle(
              'socialFeed.privacy.comparisonOptIn',
              privacySettings.comparisonOptIn,
              'comparisonOptIn',
            )}
          </View>
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: spacing.md,
  },
  header: {
    gap: spacing.xs,
  },
  badge: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  statText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  actionsSection: {
    gap: spacing.sm,
  },
  noticeBox: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.sm,
  },
  noticeText: {
    fontSize: typography.caption,
    fontWeight: '600',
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
  toggleList: {
    gap: spacing.sm,
  },
  toggleRow: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  toggleLabel: {
    fontSize: typography.body,
    fontWeight: '500',
  },
  toggleValue: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
});
