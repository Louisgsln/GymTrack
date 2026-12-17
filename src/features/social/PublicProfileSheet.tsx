import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { Button, Label, Row } from '../../components/ui';
import { tSocialFeed, type SocialFeedMessageKey } from '../../i18n/socialFeed';
import type { ProfileAccessResult } from '../../services/profileDiscovery';
import type { TrainingInterest } from '../../types/authSync';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { iconTile, inset, selectedSurface } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';

export interface PublicProfileSheetProps {
  visible: boolean;
  locale: 'fr' | 'en';
  detail: ProfileAccessResult | null;
  loading?: boolean;
  isFollowing?: boolean;
  isBlockedByViewer?: boolean;
  busy?: boolean;
  onClose(): void;
  onFollow?(userId: string): Promise<void> | void;
  onUnfollow?(userId: string): Promise<void> | void;
  onBlock?(userId: string): Promise<void> | void;
  onUnblock?(userId: string): Promise<void> | void;
  onReport?(userId: string): void;
}

function initialsFromName(name: string): string {
  const cleaned = name.replace(/^@/, '').trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

const SPORT_KEYS: Record<TrainingInterest, SocialFeedMessageKey> = {
  strength: 'socialFeed.discover.sport.strength',
  running: 'socialFeed.discover.sport.running',
  both: 'socialFeed.discover.sport.both',
};

export function PublicProfileSheet({
  visible,
  locale,
  detail,
  loading = false,
  isFollowing = false,
  isBlockedByViewer = false,
  busy = false,
  onClose,
  onFollow,
  onUnfollow,
  onBlock,
  onUnblock,
  onReport,
}: PublicProfileSheetProps) {
  const c = useTheme();
  const [confirmBlock, setConfirmBlock] = useState(false);

  const t = (
    key: SocialFeedMessageKey,
    params?: Record<string, string | number>,
  ) => tSocialFeed(locale, key, params);

  const sheetTitle =
    detail && (detail.access === 'PUBLIC' || detail.access === 'OWNER')
      ? detail.profile.displayName
      : detail?.access === 'PRIVATE_LOCKED'
        ? detail.displayName || t('socialFeed.profile.privateLockedTitle')
        : t('socialFeed.profile.title');

  const handleClose = () => {
    setConfirmBlock(false);
    onClose();
  };

  return (
    <Sheet visible={visible} title={sheetTitle} onClose={handleClose}>
      {loading || !detail ? (
        <View style={styles.centerBox}>
          <Label muted>{locale === 'fr' ? 'Chargement…' : 'Loading…'}</Label>
        </View>
      ) : detail.access === 'PRIVATE_LOCKED' ? (
        <View
          testID="public-profile-sheet-private-locked"
          style={[styles.lockedBox, inset(c)]}
        >
          <View style={iconTile(c, 52)}>
            <Icon name="lock" size={24} color={c.muted} />
          </View>
          {detail.username ? (
            <Text style={[styles.handle, { color: c.muted }]}>
              {`@${detail.username}`}
            </Text>
          ) : null}
          <Text style={[styles.lockedTitle, { color: c.text }]}>
            {t('socialFeed.profile.privateLockedTitle')}
          </Text>
          <Text style={[styles.lockedBody, { color: c.muted }]}>
            {t('socialFeed.profile.privateLockedBody')}
          </Text>
        </View>
      ) : detail.access === 'BLOCKED' ? (
        <View
          testID="public-profile-sheet-blocked"
          style={[styles.lockedBox, inset(c)]}
        >
          <View style={iconTile(c, 52)}>
            <Icon name="eye-off" size={24} color={c.danger} />
          </View>
          <Text style={[styles.lockedTitle, { color: c.danger }]}>
            {t('socialFeed.profile.blockedBanner')}
          </Text>
          {isBlockedByViewer && onUnblock ? (
            <Button
              testID="public-profile-unblock"
              secondary
              disabled={busy}
              title={t('socialFeed.profile.unblock')}
              onPress={() => {
                void onUnblock(detail.userId);
              }}
            />
          ) : null}
        </View>
      ) : detail.access === 'NOT_FOUND' ? (
        <View
          testID="public-profile-sheet-not-found"
          style={[styles.lockedBox, inset(c)]}
        >
          <View style={iconTile(c, 52)}>
            <Icon name="circle-user-round" size={24} color={c.muted} />
          </View>
          <Text style={[styles.lockedTitle, { color: c.text }]}>
            {t('socialFeed.profile.notFoundTitle')}
          </Text>
          <Text style={[styles.lockedBody, { color: c.muted }]}>
            {t('socialFeed.profile.notFoundBody')}
          </Text>
        </View>
      ) : (
        <View testID="public-profile-sheet-public" style={styles.content}>
          <View style={styles.heroRow}>
            <View
              style={[
                styles.avatarCircle,
                {
                  backgroundColor: c.selected,
                  borderColor: c.accent,
                },
              ]}
            >
              <Text style={[styles.avatarText, { color: c.accent }]}>
                {initialsFromName(detail.profile.displayName)}
              </Text>
            </View>
            <View style={styles.heroCopy}>
              <Text style={[styles.displayName, { color: c.text }]}>
                {detail.profile.displayName}
              </Text>
              {detail.profile.username ? (
                <Text style={[styles.handle, { color: c.muted }]}>
                  {`@${detail.profile.username}`}
                </Text>
              ) : null}
              <View style={styles.badgesRow}>
                <View
                  style={[
                    styles.pill,
                    detail.profile.accountVisibility === 'PUBLIC'
                      ? selectedSurface(c)
                      : inset(c),
                  ]}
                >
                  <Icon
                    name={
                      detail.profile.accountVisibility === 'PUBLIC'
                        ? 'globe'
                        : 'lock'
                    }
                    size={12}
                    color={
                      detail.profile.accountVisibility === 'PUBLIC'
                        ? c.accent
                        : c.muted
                    }
                  />
                  <Text
                    style={[
                      styles.pillText,
                      {
                        color:
                          detail.profile.accountVisibility === 'PUBLIC'
                            ? c.accent
                            : c.muted,
                      },
                    ]}
                  >
                    {detail.profile.accountVisibility === 'PUBLIC'
                      ? t('socialFeed.accountVisibility.publicBadge')
                      : t('socialFeed.accountVisibility.privateBadge')}
                  </Text>
                </View>
                {detail.profile.trainingInterest ? (
                  <View style={[styles.pill, inset(c)]}>
                    <Text style={[styles.pillText, { color: c.text }]}>
                      {t(SPORT_KEYS[detail.profile.trainingInterest])}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {detail.profile.bio ? (
            <Text style={[styles.bio, { color: c.text }]}>
              {detail.profile.bio}
            </Text>
          ) : null}

          <View style={[styles.statsBar, inset(c)]}>
            <View style={styles.statCell}>
              <Text style={[styles.statNumber, { color: c.text }]}>
                {detail.profile.followerCount}
              </Text>
              <Text style={[styles.statCaption, { color: c.muted }]}>
                {locale === 'fr' ? 'Abonnés' : 'Followers'}
              </Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: c.edge }]} />
            <View style={styles.statCell}>
              <Text style={[styles.statNumber, { color: c.text }]}>
                {detail.profile.followingCount}
              </Text>
              <Text style={[styles.statCaption, { color: c.muted }]}>
                {locale === 'fr' ? 'Abonnements' : 'Following'}
              </Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: c.edge }]} />
            <View style={styles.statCell}>
              <Text style={[styles.statNumber, { color: c.text }]}>
                {detail.profile.publicPostCount}
              </Text>
              <Text style={[styles.statCaption, { color: c.muted }]}>
                {locale === 'fr' ? 'Publications' : 'Posts'}
              </Text>
            </View>
          </View>

          {detail.access === 'PUBLIC' ? (
            <View style={styles.actionsBlock}>
              <Row>
                {isFollowing && onUnfollow ? (
                  <Button
                    testID="public-profile-unfollow"
                    secondary
                    disabled={busy}
                    title={t('socialFeed.profile.unfollow')}
                    onPress={() => {
                      void onUnfollow(detail.profile.userId);
                    }}
                  />
                ) : onFollow ? (
                  <Button
                    testID="public-profile-follow"
                    disabled={busy}
                    title={t('socialFeed.profile.follow')}
                    onPress={() => {
                      void onFollow(detail.profile.userId);
                    }}
                  />
                ) : null}

                {onBlock && !confirmBlock ? (
                  <Pressable
                    testID="public-profile-block"
                    accessibilityRole="button"
                    accessibilityLabel={t('socialFeed.profile.block')}
                    disabled={busy}
                    onPress={() => setConfirmBlock(true)}
                    style={({ pressed }) => [
                      styles.secondaryIconBtn,
                      inset(c),
                      { opacity: busy ? 0.45 : pressed ? 0.7 : 1 },
                    ]}
                  >
                    <Text
                      style={[styles.secondaryBtnText, { color: c.danger }]}
                    >
                      {t('socialFeed.directory.blockAction')}
                    </Text>
                  </Pressable>
                ) : null}

                {onReport ? (
                  <Pressable
                    testID="public-profile-report"
                    accessibilityRole="button"
                    accessibilityLabel={t('socialFeed.profile.reportUser')}
                    disabled={busy}
                    onPress={() => onReport(detail.profile.userId)}
                    style={({ pressed }) => [
                      styles.secondaryIconBtn,
                      inset(c),
                      { opacity: busy ? 0.45 : pressed ? 0.7 : 1 },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: c.muted }]}>
                      {t('socialFeed.card.report')}
                    </Text>
                  </Pressable>
                ) : null}
              </Row>

              {confirmBlock && onBlock ? (
                <View
                  style={[
                    styles.confirmBox,
                    { backgroundColor: c.raised, borderColor: c.danger },
                  ]}
                >
                  <Text style={[styles.confirmText, { color: c.text }]}>
                    {t('socialFeed.profile.blockConfirmPrompt')}
                  </Text>
                  <Row>
                    <Button
                      testID="public-profile-block-confirm"
                      disabled={busy}
                      title={t('socialFeed.profile.blockConfirm')}
                      onPress={() => {
                        setConfirmBlock(false);
                        void onBlock(detail.profile.userId);
                      }}
                    />
                    <Button
                      secondary
                      disabled={busy}
                      title={t('socialFeed.profile.blockCancel')}
                      onPress={() => setConfirmBlock(false)}
                    />
                  </Row>
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={styles.postsSection}>
            <Text style={[styles.sectionTitle, { color: c.muted }]}>
              {t('socialFeed.profile.publicPostsTitle')}
            </Text>
            {detail.posts.length === 0 ? (
              <View style={[styles.emptyPosts, inset(c)]}>
                <Label muted>{t('socialFeed.profile.publicPostsEmpty')}</Label>
              </View>
            ) : (
              detail.posts.slice(0, 8).map((item) => (
                <View
                  key={`${item.kind}:${item.id}`}
                  style={[styles.postCard, inset(c)]}
                >
                  <Text style={[styles.postMeta, { color: c.accent }]}>
                    {t(
                      item.kind === 'WORKOUT_POST'
                        ? 'socialFeed.card.workoutBadge'
                        : 'socialFeed.card.postBadge',
                    )}
                  </Text>
                  {item.kind === 'POST' ? (
                    <Text style={[styles.postBody, { color: c.text }]}>
                      {item.post.body}
                    </Text>
                  ) : (
                    <View style={styles.workoutPostInner}>
                      <Text style={[styles.postTitle, { color: c.text }]}>
                        {item.workoutPost.title}
                      </Text>
                      {item.workoutPost.caption ? (
                        <Text style={[styles.postBody, { color: c.muted }]}>
                          {item.workoutPost.caption}
                        </Text>
                      ) : null}
                      <Row>
                        {item.workoutPost.summary.durationMinutes !==
                        undefined ? (
                          <Text style={[styles.metricPill, { color: c.text }]}>
                            {t('socialFeed.card.duration', {
                              minutes: item.workoutPost.summary.durationMinutes,
                            })}
                          </Text>
                        ) : null}
                        {item.workoutPost.summary.totalSets !== undefined ? (
                          <Text style={[styles.metricPill, { color: c.text }]}>
                            {t('socialFeed.card.sets', {
                              count: item.workoutPost.summary.totalSets,
                            })}
                          </Text>
                        ) : null}
                        {item.workoutPost.hideWeights ? (
                          <Text style={[styles.metricPill, { color: c.muted }]}>
                            {t('socialFeed.card.weightsHidden')}
                          </Text>
                        ) : item.workoutPost.summary.totalVolumeKg !==
                          undefined ? (
                          <Text style={[styles.metricPill, { color: c.text }]}>
                            {t('socialFeed.card.volume', {
                              kg: item.workoutPost.summary.totalVolumeKg,
                            })}
                          </Text>
                        ) : null}
                      </Row>
                    </View>
                  )}
                </View>
              ))
            )}
          </View>
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  centerBox: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  lockedBox: {
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  lockedTitle: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  lockedBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  content: {
    gap: spacing.md,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  heroCopy: {
    flex: 1,
    gap: 4,
  },
  displayName: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  handle: {
    fontSize: 13,
    fontWeight: '500',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  bio: {
    fontSize: 14,
    lineHeight: 20,
  },
  statsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statNumber: {
    fontSize: 17,
    fontWeight: '800',
  },
  statCaption: {
    fontSize: 11,
    fontWeight: '600',
  },
  statDivider: {
    width: 1,
    height: 28,
  },
  actionsBlock: {
    gap: spacing.sm,
  },
  secondaryIconBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  confirmBox: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  confirmText: {
    fontSize: 13,
    lineHeight: 18,
  },
  postsSection: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  emptyPosts: {
    padding: spacing.md,
    alignItems: 'center',
  },
  postCard: {
    padding: spacing.md,
    gap: 6,
  },
  postMeta: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  postTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  postBody: {
    fontSize: 14,
    lineHeight: 20,
  },
  workoutPostInner: {
    gap: 6,
  },
  metricPill: {
    fontSize: 12,
    fontWeight: '600',
  },
});
