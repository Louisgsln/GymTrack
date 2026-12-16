import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { EmptyArtwork } from '../../components/EmptyArtwork';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import {
  tGroupsNotifs,
  type GroupsNotifsMessageKey,
} from '../../i18n/groupsNotifications';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  groupVisibilities,
  type CommunityGroup,
  type GroupMember,
  type GroupVisibility,
} from '../../types/social';

export interface GroupSummaryItem {
  group: CommunityGroup;
  membership?: GroupMember | null;
  memberCount?: number;
}

export interface CreateGroupFormPayload {
  name: string;
  slug?: string;
  description?: string;
  visibility: GroupVisibility;
  requiresPostModeration: boolean;
}

export interface GroupsViewProps {
  locale: 'fr' | 'en';
  groups: readonly GroupSummaryItem[];
  isSubmitting?: boolean;
  onCreateGroup(input: CreateGroupFormPayload): Promise<void> | void;
  onJoinGroup(groupId: string): Promise<void> | void;
  onLeaveGroup?(groupId: string): Promise<void> | void;
  onSelectGroup(groupId: string): void;
}

type VisibilityFilter = 'ALL' | GroupVisibility;

const SLUG_PATTERN = /^[a-z0-9-]{2,80}$/;

export function GroupsView({
  locale,
  groups,
  isSubmitting = false,
  onCreateGroup,
  onJoinGroup,
  onLeaveGroup,
  onSelectGroup,
}: GroupsViewProps) {
  const theme = useTheme();
  const t = (
    key: GroupsNotifsMessageKey,
    params?: Record<string, string | number>,
  ) => tGroupsNotifs(locale, key, params);

  const [searchQuery, setSearchQuery] = useState('');
  const [visibilityFilter, setVisibilityFilter] =
    useState<VisibilityFilter>('ALL');
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<GroupVisibility>('PUBLIC');
  const [requiresPostModeration, setRequiresPostModeration] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyLocal, setBusyLocal] = useState(false);

  const busy = isSubmitting || busyLocal;

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups.filter(({ group }) => {
      if (group.deletedAt || group.archived) return false;
      if (visibilityFilter !== 'ALL' && group.visibility !== visibilityFilter) {
        return false;
      }
      if (q.length > 0) {
        const haystack =
          `${group.name} ${group.slug} ${group.description ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [groups, searchQuery, visibilityFilter]);

  const handleCreateSubmit = async () => {
    if (busy) return;
    setFormError(null);

    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setFormError(t('groupsNotifs.groups.invalidName'));
      return;
    }

    const trimmedSlug = slug.trim().toLowerCase();
    if (trimmedSlug.length > 0 && !SLUG_PATTERN.test(trimmedSlug)) {
      setFormError(t('groupsNotifs.groups.invalidSlug'));
      return;
    }

    const trimmedDescription = description.trim();
    setBusyLocal(true);
    try {
      await onCreateGroup({
        name: trimmedName,
        ...(trimmedSlug.length > 0 ? { slug: trimmedSlug } : {}),
        ...(trimmedDescription.length > 0
          ? { description: trimmedDescription }
          : {}),
        visibility,
        requiresPostModeration,
      });
      setName('');
      setSlug('');
      setDescription('');
      setVisibility('PUBLIC');
      setRequiresPostModeration(false);
      setShowCreateForm(false);
    } catch {
      setFormError(t('groupsNotifs.groups.createError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleJoin = async (groupId: string) => {
    if (busy) return;
    setActionError(null);
    setBusyLocal(true);
    try {
      await onJoinGroup(groupId);
    } catch {
      setActionError(t('groupsNotifs.groups.actionError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleLeave = async (groupId: string) => {
    if (busy || !onLeaveGroup) return;
    setActionError(null);
    setBusyLocal(true);
    try {
      await onLeaveGroup(groupId);
    } catch {
      setActionError(t('groupsNotifs.groups.actionError'));
    } finally {
      setBusyLocal(false);
    }
  };

  return (
    <View style={styles.container}>
      <Card>
        <Label large>{t('groupsNotifs.groups.title')}</Label>
        <Label muted>{t('groupsNotifs.groups.subtitle')}</Label>

        <Field
          label={t('groupsNotifs.groups.searchLabel')}
          placeholder={t('groupsNotifs.groups.searchPlaceholder')}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />

        <Row>
          {(['ALL', 'PUBLIC', 'PRIVATE'] as const).map((filter) => {
            const selected = visibilityFilter === filter;
            return (
              <Button
                key={filter}
                title={t(`groupsNotifs.groups.filter.${filter}`)}
                secondary={!selected}
                selected={selected}
                onPress={() => setVisibilityFilter(filter)}
              />
            );
          })}
          <Button
            title={
              showCreateForm
                ? t('groupsNotifs.groups.createCancel')
                : t('groupsNotifs.groups.createToggle')
            }
            secondary={showCreateForm}
            disabled={busy}
            onPress={() => {
              setFormError(null);
              setShowCreateForm((prev) => !prev);
            }}
          />
        </Row>

        {actionError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, { color: theme.danger }]}
          >
            {actionError}
          </Text>
        ) : null}
      </Card>

      {showCreateForm && (
        <Card>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {t('groupsNotifs.groups.createTitle')}
          </Text>

          <Field
            label={t('groupsNotifs.groups.nameLabel')}
            placeholder={t('groupsNotifs.groups.namePlaceholder')}
            value={name}
            onChangeText={(value) => {
              setFormError(null);
              setName(value);
            }}
          />

          <Field
            label={t('groupsNotifs.groups.slugLabel')}
            placeholder={t('groupsNotifs.groups.slugPlaceholder')}
            value={slug}
            onChangeText={(value) => {
              setFormError(null);
              setSlug(value);
            }}
          />

          <Field
            label={t('groupsNotifs.groups.descriptionLabel')}
            placeholder={t('groupsNotifs.groups.descriptionPlaceholder')}
            value={description}
            onChangeText={setDescription}
            multiline
          />

          <Label muted>{t('groupsNotifs.groups.visibilityLabel')}</Label>
          <Row>
            {groupVisibilities.map((vis) => {
              const selected = visibility === vis;
              return (
                <Button
                  key={vis}
                  title={t(`groupsNotifs.groups.visibility.${vis}`)}
                  secondary={!selected}
                  selected={selected}
                  onPress={() => setVisibility(vis)}
                />
              );
            })}
          </Row>

          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={t('groupsNotifs.groups.moderationToggle')}
            accessibilityState={{ checked: requiresPostModeration }}
            onPress={() => setRequiresPostModeration((prev) => !prev)}
            style={[
              styles.toggleRow,
              {
                borderColor: requiresPostModeration
                  ? theme.accent
                  : theme.border,
                backgroundColor: theme.raised,
              },
            ]}
          >
            <Text style={[styles.toggleLabel, { color: theme.text }]}>
              {t('groupsNotifs.groups.moderationToggle')}
            </Text>
            <Text
              style={[
                styles.toggleState,
                { color: requiresPostModeration ? theme.accent : theme.muted },
              ]}
            >
              {requiresPostModeration
                ? t('groupsNotifs.notifications.stateOn')
                : t('groupsNotifs.notifications.stateOff')}
            </Text>
          </Pressable>

          {formError && (
            <Text
              accessibilityRole="alert"
              style={[styles.errorText, { color: theme.danger }]}
            >
              {formError}
            </Text>
          )}

          <Button
            title={t('groupsNotifs.groups.createSubmit')}
            disabled={busy}
            onPress={() => {
              void handleCreateSubmit();
            }}
          />
        </Card>
      )}

      {filteredGroups.length === 0 ? (
        <Card>
          <EmptyArtwork kind="search">
            <Label muted>{t('groupsNotifs.groups.empty')}</Label>
          </EmptyArtwork>
        </Card>
      ) : (
        filteredGroups.map(({ group, membership, memberCount }) => {
          const status = membership?.status;
          const isBanned = status === 'BANNED';
          const isActive = status === 'ACTIVE';
          const isPending = status === 'PENDING';
          const joinLabel =
            group.visibility === 'PUBLIC'
              ? t('groupsNotifs.groups.action.join')
              : t('groupsNotifs.groups.action.requestJoin');

          return (
            <Card key={group.id}>
              <View style={styles.cardHeader}>
                <Text style={[styles.groupTitle, { color: theme.text }]}>
                  {group.name}
                </Text>
                <Row>
                  <Text
                    style={[
                      styles.badge,
                      {
                        color: theme.text,
                        backgroundColor: theme.raised,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    {t(`groupsNotifs.groups.visibility.${group.visibility}`)}
                  </Text>
                  {group.requiresPostModeration && (
                    <Text
                      style={[
                        styles.badge,
                        {
                          color: theme.text,
                          backgroundColor: theme.raised,
                          borderColor: theme.accent,
                        },
                      ]}
                    >
                      {t('groupsNotifs.groups.moderationBadge')}
                    </Text>
                  )}
                </Row>
              </View>

              {group.description ? (
                <Label muted>{group.description}</Label>
              ) : null}

              <Row>
                {memberCount !== undefined && (
                  <Text style={[styles.metaText, { color: theme.muted }]}>
                    {t('groupsNotifs.groups.memberCount', {
                      count: memberCount,
                    })}
                  </Text>
                )}
                {status && (
                  <Text
                    style={[
                      styles.metaText,
                      { color: isBanned ? theme.danger : theme.accent },
                    ]}
                  >
                    {t(`groupsNotifs.groups.status.${status}`)}
                    {isActive && membership?.role
                      ? ` · ${t(`groupsNotifs.groups.role.${membership.role}`)}`
                      : ''}
                  </Text>
                )}
              </Row>

              <Row>
                <Pressable
                  testID={`group-open-${group.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('groupsNotifs.groups.action.open')} · ${group.name}`}
                  onPress={() => onSelectGroup(group.id)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    {
                      backgroundColor: isActive ? theme.accent : theme.raised,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: isActive ? theme.accentText : theme.text },
                    ]}
                  >
                    {t('groupsNotifs.groups.action.open')}
                  </Text>
                </Pressable>
                {!isActive && !isPending && !isBanned && (
                  <Pressable
                    testID={`group-join-${group.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${joinLabel} · ${group.name}`}
                    accessibilityState={{ disabled: busy }}
                    disabled={busy}
                    onPress={() => {
                      void handleJoin(group.id);
                    }}
                    style={({ pressed }) => [
                      styles.actionBtn,
                      {
                        backgroundColor: theme.accent,
                        opacity: busy ? 0.45 : pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.actionBtnText,
                        { color: theme.accentText },
                      ]}
                    >
                      {joinLabel}
                    </Text>
                  </Pressable>
                )}
                {isActive && onLeaveGroup && membership?.role !== 'OWNER' && (
                  <Pressable
                    testID={`group-leave-${group.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('groupsNotifs.groups.action.leave')} · ${group.name}`}
                    accessibilityState={{ disabled: busy }}
                    disabled={busy}
                    onPress={() => {
                      void handleLeave(group.id);
                    }}
                    style={({ pressed }) => [
                      styles.actionBtn,
                      {
                        backgroundColor: theme.raised,
                        opacity: busy ? 0.45 : pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.actionBtnText, { color: theme.text }]}>
                      {t('groupsNotifs.groups.action.leave')}
                    </Text>
                  </Pressable>
                )}
              </Row>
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
  sectionTitle: {
    fontSize: typography.heading,
    fontWeight: '700',
  },
  cardHeader: {
    gap: spacing.xs,
  },
  groupTitle: {
    fontSize: typography.heading,
    fontWeight: '700',
  },
  badge: {
    fontSize: typography.caption,
    fontWeight: '600',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    overflow: 'hidden',
  },
  metaText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  toggleLabel: {
    flex: 1,
    fontSize: typography.body,
  },
  toggleState: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  actionBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  actionBtnText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
});
