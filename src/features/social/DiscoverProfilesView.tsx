import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Label } from '../../components/ui';
import { tSocialFeed, type SocialFeedMessageKey } from '../../i18n/socialFeed';
import type { DiscoverableProfile } from '../../services/profileDiscovery';
import type { AccountVisibility, TrainingInterest } from '../../types/authSync';
import { radius } from '../../theme/radius';
import { softShadow } from '../../theme/shadows';
import { spacing } from '../../theme/spacing';
import { iconTile, inset, panel, selectedSurface } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';

export interface DiscoverProfilesViewProps {
  locale: 'fr' | 'en';
  query: string;
  profiles: readonly DiscoverableProfile[];
  followingIds: ReadonlySet<string>;
  ownVisibility: AccountVisibility;
  loading?: boolean;
  busyUserId?: string | null;
  onChangeQuery(next: string): void;
  onSelectProfile(profile: DiscoverableProfile): void;
  onToggleFollow(profile: DiscoverableProfile, isFollowing: boolean): void;
  onOpenVisibilitySettings(): void;
}

const SPORT_KEYS: Record<TrainingInterest, SocialFeedMessageKey> = {
  strength: 'socialFeed.discover.sport.strength',
  running: 'socialFeed.discover.sport.running',
  both: 'socialFeed.discover.sport.both',
};

function initialsFromName(name: string): string {
  const cleaned = name.replace(/^@/, '').trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function DiscoverProfilesView({
  locale,
  query,
  profiles,
  followingIds,
  ownVisibility,
  loading = false,
  busyUserId = null,
  onChangeQuery,
  onSelectProfile,
  onToggleFollow,
  onOpenVisibilitySettings,
}: DiscoverProfilesViewProps) {
  const c = useTheme();
  const t = (
    key: SocialFeedMessageKey,
    params?: Record<string, string | number>,
  ) => tSocialFeed(locale, key, params);

  // Defense-in-depth UI filter: NEVER render non-public profiles in discovery.
  const publicProfiles = profiles.filter(
    (profile) => profile.accountVisibility === 'PUBLIC',
  );

  return (
    <View testID="discover-profiles-view" style={styles.container}>
      <View
        style={[
          styles.searchBar,
          softShadow(c),
          {
            backgroundColor: c.surface,
            borderColor: c.edge,
          },
        ]}
      >
        <Icon name="search" size={18} color={c.muted} />
        <TextInput
          testID="discover-search-input"
          accessibilityLabel={t('socialFeed.discover.searchPlaceholder')}
          placeholder={t('socialFeed.discover.searchPlaceholder')}
          placeholderTextColor={c.muted}
          value={query}
          onChangeText={onChangeQuery}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={[styles.searchInput, { color: c.text }]}
        />
        {query.trim().length > 0 ? (
          <Pressable
            testID="discover-search-clear"
            accessibilityRole="button"
            accessibilityLabel={locale === 'fr' ? 'Effacer' : 'Clear'}
            onPress={() => onChangeQuery('')}
            style={({ pressed }) => [
              styles.clearBtn,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Icon name="x" size={16} color={c.muted} />
          </Pressable>
        ) : null}
      </View>

      <View
        style={[
          styles.privacyStrip,
          {
            backgroundColor: c.iconSurface,
            borderColor: c.iconEdge,
          },
        ]}
      >
        <Icon name="globe" size={16} color={c.accent} />
        <Text style={[styles.privacyText, { color: c.muted }]}>
          {t('socialFeed.discover.privacyBanner')}
        </Text>
      </View>

      {ownVisibility !== 'PUBLIC' ? (
        <View
          testID="discover-own-private-card"
          style={[panel(c), styles.ownPrivateCard]}
        >
          <View style={styles.ownPrivateTop}>
            <View style={iconTile(c, 38)}>
              <Icon name="lock" size={18} color={c.accent} />
            </View>
            <View style={styles.ownPrivateCopy}>
              <Text style={[styles.ownPrivateTitle, { color: c.text }]}>
                {t('socialFeed.discover.ownPrivateBannerTitle')}
              </Text>
              <Text style={[styles.ownPrivateBody, { color: c.muted }]}>
                {t('socialFeed.discover.ownPrivateBannerBody')}
              </Text>
            </View>
          </View>
          <Pressable
            testID="discover-manage-visibility"
            accessibilityRole="button"
            accessibilityLabel={t('socialFeed.discover.ownPrivateBannerAction')}
            onPress={onOpenVisibilitySettings}
            style={({ pressed }) => [
              styles.manageBtn,
              selectedSurface(c),
              { opacity: pressed ? 0.75 : 1 },
            ]}
          >
            <Text style={[styles.manageBtnText, { color: c.accent }]}>
              {t('socialFeed.discover.ownPrivateBannerAction')}
            </Text>
            <Icon name="chevron-right" size={15} color={c.accent} />
          </Pressable>
        </View>
      ) : null}

      {loading ? (
        <View style={[panel(c), styles.emptyCard]}>
          <Label muted>{locale === 'fr' ? 'Chargement…' : 'Loading…'}</Label>
        </View>
      ) : publicProfiles.length === 0 ? (
        <View
          testID="discover-empty-state"
          style={[panel(c), styles.emptyCard]}
        >
          <View style={iconTile(c, 48)}>
            <Icon name="users" size={22} color={c.accent} />
          </View>
          <Text style={[styles.emptyTitle, { color: c.text }]}>
            {query.trim().length > 0
              ? t('socialFeed.discover.emptySearch', { query: query.trim() })
              : t('socialFeed.discover.empty')}
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {publicProfiles.map((profile) => {
            const isFollowing = followingIds.has(profile.userId);
            const isBusy = busyUserId === profile.userId;
            return (
              <Pressable
                key={profile.userId}
                testID={`discover-profile-card-${profile.userId}`}
                accessibilityRole="button"
                accessibilityLabel={`${profile.displayName} · ${t('socialFeed.discover.viewProfile')}`}
                onPress={() => onSelectProfile(profile)}
                style={({ pressed }) => [
                  panel(c),
                  styles.profileCard,
                  { opacity: pressed ? 0.88 : 1 },
                ]}
              >
                <View style={styles.cardTopRow}>
                  <View
                    style={[
                      styles.avatar,
                      {
                        backgroundColor: c.selected,
                        borderColor: c.accent,
                      },
                    ]}
                  >
                    <Text style={[styles.avatarInitials, { color: c.accent }]}>
                      {initialsFromName(profile.displayName)}
                    </Text>
                  </View>

                  <View style={styles.cardIdentity}>
                    <View style={styles.nameLine}>
                      <Text
                        numberOfLines={1}
                        style={[styles.profileName, { color: c.text }]}
                      >
                        {profile.displayName}
                      </Text>
                      <View style={[styles.publicPill, selectedSurface(c)]}>
                        <Icon name="globe" size={11} color={c.accent} />
                        <Text
                          style={[styles.publicPillText, { color: c.accent }]}
                        >
                          {t('socialFeed.accountVisibility.publicBadge')}
                        </Text>
                      </View>
                    </View>
                    {profile.username ? (
                      <Text
                        numberOfLines={1}
                        style={[styles.usernameText, { color: c.muted }]}
                      >
                        {`@${profile.username}`}
                      </Text>
                    ) : null}
                  </View>

                  <Pressable
                    testID={`discover-follow-${profile.userId}`}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isFollowing
                        ? `${t('socialFeed.profile.unfollow')} · ${profile.displayName}`
                        : `${t('socialFeed.profile.follow')} · ${profile.displayName}`
                    }
                    disabled={isBusy}
                    onPress={(event) => {
                      event.stopPropagation?.();
                      onToggleFollow(profile, isFollowing);
                    }}
                    style={({ pressed }) => [
                      styles.followPill,
                      isFollowing
                        ? inset(c)
                        : {
                            backgroundColor: c.accent,
                            borderColor: c.accent,
                            borderWidth: 1,
                          },
                      { opacity: isBusy ? 0.45 : pressed ? 0.78 : 1 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.followPillText,
                        { color: isFollowing ? c.text : c.accentText },
                      ]}
                    >
                      {isFollowing
                        ? t('socialFeed.discover.followingBadge')
                        : t('socialFeed.profile.follow')}
                    </Text>
                  </Pressable>
                </View>

                {profile.bio ? (
                  <Text
                    numberOfLines={2}
                    style={[styles.bioText, { color: c.text }]}
                  >
                    {profile.bio}
                  </Text>
                ) : null}

                <View style={styles.metaFooter}>
                  {profile.trainingInterest ? (
                    <View style={[styles.metaChip, inset(c)]}>
                      <Text style={[styles.metaChipText, { color: c.text }]}>
                        {t(SPORT_KEYS[profile.trainingInterest])}
                      </Text>
                    </View>
                  ) : null}
                  <Text style={[styles.metaCount, { color: c.muted }]}>
                    {t('socialFeed.discover.followersShort', {
                      count: profile.followerCount,
                    })}
                  </Text>
                  <Text style={[styles.metaDot, { color: c.muted }]}>·</Text>
                  <Text style={[styles.metaCount, { color: c.muted }]}>
                    {t('socialFeed.discover.postsCount', {
                      count: profile.publicPostCount,
                    })}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  searchBar: {
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 11,
  },
  clearBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  privacyText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  ownPrivateCard: {
    padding: 16,
    gap: 13,
  },
  ownPrivateTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ownPrivateCopy: {
    flex: 1,
    gap: 2,
  },
  ownPrivateTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  ownPrivateBody: {
    fontSize: 12,
    lineHeight: 17,
  },
  manageBtn: {
    minHeight: 42,
    borderRadius: radius.pill,
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  manageBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyCard: {
    padding: spacing.xl,
    alignItems: 'center',
    gap: 12,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 20,
  },
  list: {
    gap: 12,
  },
  profileCard: {
    padding: 16,
    gap: 11,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 16,
    fontWeight: '800',
  },
  cardIdentity: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  profileName: {
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  publicPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  publicPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  usernameText: {
    fontSize: 13,
    fontWeight: '500',
  },
  followPill: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  bioText: {
    fontSize: 13,
    lineHeight: 19,
  },
  metaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaChip: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  metaChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  metaCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  metaDot: {
    fontSize: 12,
  },
});
