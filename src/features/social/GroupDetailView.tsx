import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import {
  tGroupsNotifs,
  type GroupsNotifsMessageKey,
} from '../../i18n/groupsNotifications';
import type { GroupPostModerationDecision } from '../../services/communityGroups';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type {
  CommunityGroup,
  GroupComment,
  GroupMember,
  GroupPost,
} from '../../types/social';

export interface GroupDetailViewProps {
  locale: 'fr' | 'en';
  group: CommunityGroup;
  currentUserId: string;
  membership: GroupMember | null;
  members?: readonly GroupMember[];
  approvedPosts: readonly GroupPost[];
  pendingPosts?: readonly GroupPost[];
  commentsByPostId?: Readonly<Record<string, readonly GroupComment[]>>;
  authorNames?: Readonly<Record<string, string>>;
  isSubmitting?: boolean;
  onBack?(): void;
  onJoinGroup?(groupId: string): Promise<void> | void;
  onLeaveGroup?(groupId: string): Promise<void> | void;
  onCreatePost(input: {
    groupId: string;
    title?: string;
    body: string;
  }): Promise<void> | void;
  onModeratePost?(input: {
    groupPostId: string;
    decision: GroupPostModerationDecision;
  }): Promise<void> | void;
  onAddComment?(input: {
    groupPostId: string;
    body: string;
  }): Promise<void> | void;
  onApproveMember?(userId: string): Promise<void> | void;
  onBanMember?(userId: string): Promise<void> | void;
}

function formatTimestamp(iso: string): string {
  return iso.slice(0, 16).replace('T', ' ');
}

export function GroupDetailView({
  locale,
  group,
  currentUserId,
  membership,
  members = [],
  approvedPosts,
  pendingPosts = [],
  commentsByPostId = {},
  authorNames = {},
  isSubmitting = false,
  onBack,
  onJoinGroup,
  onLeaveGroup,
  onCreatePost,
  onModeratePost,
  onAddComment,
  onApproveMember,
  onBanMember,
}: GroupDetailViewProps) {
  const theme = useTheme();
  const t = (
    key: GroupsNotifsMessageKey,
    params?: Record<string, string | number>,
  ) => tGroupsNotifs(locale, key, params);

  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postError, setPostError] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>(
    {},
  );
  const [commentErrors, setCommentErrors] = useState<Record<string, string>>(
    {},
  );
  const [busyLocal, setBusyLocal] = useState(false);

  const busy = isSubmitting || busyLocal;
  const isActiveMember = membership?.status === 'ACTIVE';
  const isPendingMember = membership?.status === 'PENDING';
  const isBanned = membership?.status === 'BANNED';
  const isModerator =
    isActiveMember &&
    (membership?.role === 'OWNER' || membership?.role === 'MODERATOR');

  const pendingMembers = useMemo(
    () => members.filter((m) => !m.deletedAt && m.status === 'PENDING'),
    [members],
  );
  const activeMembers = useMemo(
    () => members.filter((m) => !m.deletedAt && m.status === 'ACTIVE'),
    [members],
  );

  const resolveAuthor = (userId: string): string =>
    authorNames[userId] ?? userId.slice(0, 8);

  const handleSubmitPost = async () => {
    if (busy || !isActiveMember) return;
    setPostError(null);
    const trimmedBody = postBody.trim();
    if (trimmedBody.length === 0) {
      setPostError(t('groupsNotifs.detail.postBodyRequired'));
      return;
    }
    const trimmedTitle = postTitle.trim();
    setBusyLocal(true);
    try {
      await onCreatePost({
        groupId: group.id,
        ...(trimmedTitle.length > 0 ? { title: trimmedTitle } : {}),
        body: trimmedBody,
      });
      setPostTitle('');
      setPostBody('');
    } finally {
      setBusyLocal(false);
    }
  };

  const handleModerate = async (
    groupPostId: string,
    decision: GroupPostModerationDecision,
  ) => {
    if (busy || !isModerator || !onModeratePost) return;
    setBusyLocal(true);
    try {
      await onModeratePost({ groupPostId, decision });
    } finally {
      setBusyLocal(false);
    }
  };

  const handleAddComment = async (groupPostId: string) => {
    if (busy || !isActiveMember || !onAddComment) return;
    const draft = (commentDrafts[groupPostId] ?? '').trim();
    if (draft.length === 0) {
      setCommentErrors((prev) => ({
        ...prev,
        [groupPostId]: t('groupsNotifs.detail.commentRequired'),
      }));
      return;
    }
    setCommentErrors((prev) => {
      const next = { ...prev };
      delete next[groupPostId];
      return next;
    });
    setBusyLocal(true);
    try {
      await onAddComment({ groupPostId, body: draft });
      setCommentDrafts((prev) => ({ ...prev, [groupPostId]: '' }));
    } finally {
      setBusyLocal(false);
    }
  };

  const joinLabel =
    group.visibility === 'PUBLIC'
      ? t('groupsNotifs.groups.action.join')
      : t('groupsNotifs.groups.action.requestJoin');

  return (
    <View style={styles.container}>
      <Card>
        {onBack && (
          <Row>
            <Button
              title={t('groupsNotifs.detail.back')}
              secondary
              onPress={onBack}
            />
          </Row>
        )}

        <Label large>{group.name}</Label>
        {group.description ? <Label muted>{group.description}</Label> : null}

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
          {membership && (
            <Text
              style={[
                styles.badge,
                {
                  color: isBanned ? theme.danger : theme.accent,
                  backgroundColor: theme.raised,
                  borderColor: isBanned ? theme.danger : theme.accent,
                },
              ]}
            >
              {t(`groupsNotifs.groups.status.${membership.status}`)}
              {isActiveMember
                ? ` · ${t(`groupsNotifs.groups.role.${membership.role}`)}`
                : ''}
            </Text>
          )}
        </Row>

        <Row>
          {!isActiveMember && !isPendingMember && !isBanned && onJoinGroup && (
            <Button
              title={joinLabel}
              disabled={busy}
              onPress={() => {
                void onJoinGroup(group.id);
              }}
            />
          )}
          {isActiveMember && onLeaveGroup && membership?.role !== 'OWNER' && (
            <Button
              title={t('groupsNotifs.groups.action.leave')}
              secondary
              disabled={busy}
              onPress={() => {
                void onLeaveGroup(group.id);
              }}
            />
          )}
        </Row>
      </Card>

      {/* Post composer (active members only) */}
      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          {t('groupsNotifs.detail.composerTitle')}
        </Text>

        {isBanned ? (
          <Text style={[styles.errorText, { color: theme.danger }]}>
            {t('groupsNotifs.detail.bannedNotice')}
          </Text>
        ) : isPendingMember ? (
          <Label muted>
            {t('groupsNotifs.detail.pendingMembershipNotice')}
          </Label>
        ) : !isActiveMember ? (
          <Label muted>{t('groupsNotifs.detail.joinRequired')}</Label>
        ) : (
          <>
            {group.requiresPostModeration && (
              <Label muted>{t('groupsNotifs.detail.moderationNotice')}</Label>
            )}
            <Field
              label={t('groupsNotifs.detail.postTitleLabel')}
              placeholder={t('groupsNotifs.detail.postTitlePlaceholder')}
              value={postTitle}
              onChangeText={setPostTitle}
            />
            <Field
              label={t('groupsNotifs.detail.postBodyLabel')}
              placeholder={t('groupsNotifs.detail.postBodyPlaceholder')}
              value={postBody}
              onChangeText={(value) => {
                setPostError(null);
                setPostBody(value);
              }}
              multiline
            />
            {postError && (
              <Text
                accessibilityRole="alert"
                style={[styles.errorText, { color: theme.danger }]}
              >
                {postError}
              </Text>
            )}
            <Button
              title={t('groupsNotifs.detail.postSubmit')}
              disabled={busy}
              onPress={() => {
                void handleSubmitPost();
              }}
            />
          </>
        )}
      </Card>

      {/* Moderator approval queue (OWNER / MODERATOR only) */}
      {isModerator && (
        <Card>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {t('groupsNotifs.detail.queueTitle', {
              count: pendingPosts.length,
            })}
          </Text>

          {pendingPosts.length === 0 ? (
            <Label muted>{t('groupsNotifs.detail.queueEmpty')}</Label>
          ) : (
            pendingPosts.map((post) => {
              const postLabel = post.title ?? post.id.slice(0, 8);
              return (
                <View
                  key={post.id}
                  style={[
                    styles.itemBox,
                    {
                      backgroundColor: theme.raised,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  {post.title ? (
                    <Text style={[styles.postTitle, { color: theme.text }]}>
                      {post.title}
                    </Text>
                  ) : null}
                  <Text style={[styles.metaText, { color: theme.muted }]}>
                    {t('groupsNotifs.detail.authorBy', {
                      author: resolveAuthor(post.authorId),
                    })}{' '}
                    · {formatTimestamp(post.createdAt)}
                  </Text>
                  <Label>{post.body}</Label>

                  {onModeratePost && (
                    <Row>
                      <Button
                        title={`${t('groupsNotifs.detail.action.approve')} · ${postLabel}`}
                        disabled={busy}
                        onPress={() => {
                          void handleModerate(post.id, 'APPROVED');
                        }}
                      />
                      <Button
                        title={`${t('groupsNotifs.detail.action.reject')} · ${postLabel}`}
                        secondary
                        disabled={busy}
                        onPress={() => {
                          void handleModerate(post.id, 'REJECTED');
                        }}
                      />
                      <Button
                        title={`${t('groupsNotifs.detail.action.remove')} · ${postLabel}`}
                        secondary
                        disabled={busy}
                        onPress={() => {
                          void handleModerate(post.id, 'REMOVED');
                        }}
                      />
                    </Row>
                  )}
                </View>
              );
            })
          )}

          {pendingMembers.length > 0 && onApproveMember && (
            <View style={styles.subSection}>
              <Text style={[styles.subTitle, { color: theme.text }]}>
                {t('groupsNotifs.detail.pendingMembersTitle', {
                  count: pendingMembers.length,
                })}
              </Text>
              {pendingMembers.map((member) => {
                const memberName = resolveAuthor(member.userId);
                return (
                  <Row key={member.id}>
                    <Label>{memberName}</Label>
                    <Button
                      title={`${t('groupsNotifs.detail.action.approveMember')} · ${memberName}`}
                      disabled={busy}
                      onPress={() => {
                        void onApproveMember(member.userId);
                      }}
                    />
                  </Row>
                );
              })}
            </View>
          )}
        </Card>
      )}

      {/* Approved posts feed & comments */}
      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          {t('groupsNotifs.detail.postsTitle')}
        </Text>

        {approvedPosts.length === 0 ? (
          <Label muted>{t('groupsNotifs.detail.postsEmpty')}</Label>
        ) : (
          approvedPosts.map((post) => {
            const comments = commentsByPostId[post.id] ?? [];
            const postLabel = post.title ?? post.id.slice(0, 8);
            const draft = commentDrafts[post.id] ?? '';
            const commentError = commentErrors[post.id];

            return (
              <View
                key={post.id}
                style={[
                  styles.itemBox,
                  {
                    backgroundColor: theme.raised,
                    borderColor: theme.border,
                  },
                ]}
              >
                {post.title ? (
                  <Text style={[styles.postTitle, { color: theme.text }]}>
                    {post.title}
                  </Text>
                ) : null}
                <Text style={[styles.metaText, { color: theme.muted }]}>
                  {t('groupsNotifs.detail.authorBy', {
                    author: resolveAuthor(post.authorId),
                  })}{' '}
                  · {formatTimestamp(post.createdAt)}
                </Text>
                <Label>{post.body}</Label>

                {isModerator && onModeratePost && (
                  <Row>
                    <Button
                      title={`${t('groupsNotifs.detail.action.remove')} · ${postLabel}`}
                      secondary
                      disabled={busy}
                      onPress={() => {
                        void handleModerate(post.id, 'REMOVED');
                      }}
                    />
                  </Row>
                )}

                <View
                  style={[styles.commentsBox, { borderTopColor: theme.border }]}
                >
                  <Text style={[styles.metaText, { color: theme.muted }]}>
                    {t('groupsNotifs.detail.commentsTitle', {
                      count: comments.length,
                    })}
                  </Text>

                  {comments.length === 0 ? (
                    <Label muted>
                      {t('groupsNotifs.detail.commentsEmpty')}
                    </Label>
                  ) : (
                    comments.map((comment) => (
                      <View key={comment.id} style={styles.commentRow}>
                        <Text style={[styles.metaText, { color: theme.muted }]}>
                          {resolveAuthor(comment.authorId)} ·{' '}
                          {formatTimestamp(comment.createdAt)}
                        </Text>
                        <Label>{comment.body}</Label>
                      </View>
                    ))
                  )}

                  {isActiveMember && onAddComment && (
                    <View style={styles.commentForm}>
                      <Field
                        label={t('groupsNotifs.detail.commentLabel', {
                          post: postLabel,
                        })}
                        placeholder={t(
                          'groupsNotifs.detail.commentPlaceholder',
                        )}
                        value={draft}
                        onChangeText={(value) => {
                          setCommentDrafts((prev) => ({
                            ...prev,
                            [post.id]: value,
                          }));
                        }}
                      />
                      {commentError && (
                        <Text
                          accessibilityRole="alert"
                          style={[styles.errorText, { color: theme.danger }]}
                        >
                          {commentError}
                        </Text>
                      )}
                      <Button
                        title={`${t('groupsNotifs.detail.commentSubmit')} · ${postLabel}`}
                        secondary
                        disabled={busy}
                        onPress={() => {
                          void handleAddComment(post.id);
                        }}
                      />
                    </View>
                  )}
                </View>
              </View>
            );
          })
        )}
      </Card>

      {/* Active members list (optional moderation actions) */}
      {activeMembers.length > 0 && (
        <Card>
          <Text style={[styles.subTitle, { color: theme.text }]}>
            {t('groupsNotifs.detail.membersTitle', {
              count: activeMembers.length,
            })}
          </Text>
          {activeMembers.map((member) => {
            const memberName = resolveAuthor(member.userId);
            const canBan =
              isModerator &&
              onBanMember &&
              member.userId !== currentUserId &&
              member.role !== 'OWNER' &&
              (member.role !== 'MODERATOR' || membership?.role === 'OWNER');

            return (
              <Row key={member.id}>
                <Label>
                  {memberName} · {t(`groupsNotifs.groups.role.${member.role}`)}
                </Label>
                {canBan && (
                  <Button
                    title={`${t('groupsNotifs.detail.action.banMember')} · ${memberName}`}
                    secondary
                    disabled={busy}
                    onPress={() => {
                      void onBanMember(member.userId);
                    }}
                  />
                )}
              </Row>
            );
          })}
        </Card>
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
  subTitle: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  subSection: {
    gap: spacing.sm,
    marginTop: spacing.sm,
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
  itemBox: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  postTitle: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  metaText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  commentsBox: {
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    marginTop: spacing.xs,
    gap: spacing.sm,
  },
  commentRow: {
    gap: spacing.xs,
  },
  commentForm: {
    gap: spacing.xs,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
