import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { APP_NAME } from '../../constants/brand';
import { tSocialFeed } from '../../i18n/socialFeed';
import { tSocialSharing } from '../../i18n/socialSharing';
import { tUiPolish } from '../../i18n/uiPolish';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import type { GroupPostModerationDecision } from '../../services/communityGroups';
import type {
  SharedDiaryMealGroup,
  SharedDiaryView,
} from '../../services/diarySharing';
import type {
  LeaderboardScope,
  LeaderboardServiceMetric,
  SafeUserComparisonResult,
} from '../../services/leaderboards';
import type { NotificationPreferencesPatch } from '../../services/notifications';
import type { SocialServices } from '../../services/social';
import { updateUserProfile } from '../../services/onboarding';
import type { FeedScope } from '../../services/socialFeed';
import type { SocialPrivacySettingsPatch } from '../../services/socialGraph';
import { usePreferences } from '../../store/preferences';
import { radius } from '../../theme/radius';
import { inset } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import {
  commentSchema,
  groupCommentSchema,
  groupMemberSchema,
  type Comment,
  type CommentTargetType,
  type GroupComment,
  type GroupMember,
  type LikeReaction,
  type LikeTargetType,
  type ReportTargetType,
  type SocialNotification,
  type SocialVisibility,
} from '../../types/social';
import { workoutSchema } from '../../types/entities';
import { DomainError } from '../../utils/errors';
import { sha256Hex } from '../../utils/sha256';
import { localDay } from '../history/dates';
import { localDiaryDate } from '../nutrition/calculations';
import { isValidDiaryDate, shiftDiaryDate } from '../nutrition/diaryOperations';
import { computeUserStreaks } from '../progress/overview';
import { summarizeSets } from '../training/calculations';
import { buildPerformance } from '../training/performance';
import {
  DiarySharingView,
  type DiaryShareLinkFormPayload,
  type DiarySharePermissionFormPayload,
} from './DiarySharingView';
import { FollowRequestsView } from './FollowRequestsView';
import {
  FriendDiaryViewer,
  type FriendDiaryErrorCode,
} from './FriendDiaryViewer';
import { GroupDetailView } from './GroupDetailView';
import {
  GroupsView,
  type CreateGroupFormPayload,
  type GroupSummaryItem,
} from './GroupsView';
import { LeaderboardsView } from './LeaderboardsView';
import { NotificationsHeader, NotificationsView } from './NotificationsView';
import { ReportModal, type ReportModalSubmission } from './ReportModal';
import { SocialFeedView, type ShareableWorkoutOption } from './SocialFeedView';
import { SocialProfileView } from './SocialProfileView';
import {
  UserComparisonView,
  type ComparisonErrorCode,
} from './UserComparisonView';

export type SocialSubTab =
  | 'FEED'
  | 'GROUPS'
  | 'SHARING'
  | 'LEADERBOARDS'
  | 'NOTIFICATIONS'
  | 'SOCIAL_PROFILE';

export type NotificationRouteTarget =
  | { kind: 'SOCIAL_TAB'; subTab: SocialSubTab; groupId?: string }
  | { kind: 'ROUTE'; pathname: string; params?: Record<string, string> };

export function resolveNotificationTarget(
  notification: SocialNotification,
): NotificationRouteTarget {
  switch (notification.type) {
    case 'WORKOUT_PR_CHEER':
      return {
        kind: 'ROUTE',
        pathname: '/history',
        ...(notification.entityId
          ? { params: { entityId: notification.entityId } }
          : {}),
      };
    case 'STREAK_MILESTONE':
      return {
        kind: 'ROUTE',
        pathname: '/progress',
        ...(notification.entityId
          ? { params: { entityId: notification.entityId } }
          : {}),
      };
    case 'DIARY_SHARED':
      return { kind: 'SOCIAL_TAB', subTab: 'SHARING' };
    case 'GROUP_INVITE':
    case 'GROUP_POST_APPROVED':
    case 'GROUP_POST_COMMENT':
      return {
        kind: 'SOCIAL_TAB',
        subTab: 'GROUPS',
        ...(notification.entityType === 'community_groups' &&
        notification.entityId
          ? { groupId: notification.entityId }
          : {}),
      };
    case 'LEADERBOARD_RANK':
      return { kind: 'SOCIAL_TAB', subTab: 'LEADERBOARDS' };
    case 'FOLLOW_NEW':
    case 'FOLLOW_REQUEST':
    case 'FOLLOW_ACCEPTED':
      return { kind: 'SOCIAL_TAB', subTab: 'SOCIAL_PROFILE' };
    case 'POST_LIKE':
    case 'POST_COMMENT':
    case 'MODERATION_UPDATE':
      return { kind: 'SOCIAL_TAB', subTab: 'FEED' };
    case 'SYSTEM_ANNOUNCEMENT':
      return { kind: 'ROUTE', pathname: '/' };
  }
}

async function navigateToAppRoute(target: {
  pathname: string;
  params?: Record<string, string>;
}): Promise<void> {
  try {
    const expoRouter = await import('expo-router');
    if (typeof expoRouter.router?.navigate === 'function') {
      expoRouter.router.navigate({
        pathname: target.pathname as never,
        ...(target.params ? { params: target.params } : {}),
      } as never);
    }
  } catch {
    // Ignore when rendered outside Expo Router (e.g. isolated component tests).
  }
}

export interface BoundSocialViewProps {
  social: SocialServices;
  onBack?: () => void;
  initialSubTab?: SocialSubTab;
  referenceDate?: string;
  isRemoteSocialConnected?: boolean;
  onOpenNotification?: (
    notification: SocialNotification,
  ) => Promise<void> | void;
  onNavigateRoute?: (target: {
    pathname: string;
    params?: Record<string, string>;
  }) => void;
}

export type ConnectedSocialViewProps = Omit<BoundSocialViewProps, 'social'>;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HANDLE_PATTERN = /^@([a-z0-9._-]{2,32})$/i;
const INVITE_TOKEN_RE = /gt_invite_([A-Za-z0-9_-]+)\.([0-9a-f]{12})/;
const DIARY_SNAPSHOT_TOKEN_RE = /gt_diary_([A-Za-z0-9_-]+)\.([0-9a-f]{12})/;
const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function encodeUtf8Bytes(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

function decodeUtf8Bytes(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder().decode(bytes);
  }
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const c = bytes[i++] ?? 0;
    if (c < 0x80) {
      out += String.fromCharCode(c);
    } else if (c >= 0xc0 && c < 0xe0) {
      const c2 = bytes[i++] ?? 0;
      out += String.fromCharCode(((c & 0x1f) << 6) | (c2 & 0x3f));
    } else {
      const c2 = bytes[i++] ?? 0;
      const c3 = bytes[i++] ?? 0;
      out += String.fromCharCode(
        ((c & 0x0f) << 12) | ((c2 & 0x3f) << 6) | (c3 & 0x3f),
      );
    }
  }
  return out;
}

function encodeBase64Url(text: string): string {
  const bytes = encodeUtf8Bytes(text);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    const triplet = (b0 << 16) | ((b1 ?? 0) << 8) | (b2 ?? 0);
    out += BASE64URL_ALPHABET[(triplet >> 18) & 0x3f] ?? '';
    out += BASE64URL_ALPHABET[(triplet >> 12) & 0x3f] ?? '';
    if (b1 !== undefined) {
      out += BASE64URL_ALPHABET[(triplet >> 6) & 0x3f] ?? '';
    }
    if (b2 !== undefined) {
      out += BASE64URL_ALPHABET[triplet & 0x3f] ?? '';
    }
  }
  return out;
}

function decodeBase64Url(encoded: string): string | null {
  const clean = encoded.replace(/=+$/g, '');
  if (!clean || clean.length % 4 === 1) return null;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64URL_ALPHABET.indexOf(clean[i] ?? '');
    const c1 = BASE64URL_ALPHABET.indexOf(clean[i + 1] ?? '');
    const c2 =
      i + 2 < clean.length
        ? BASE64URL_ALPHABET.indexOf(clean[i + 2] ?? '')
        : -2;
    const c3 =
      i + 3 < clean.length
        ? BASE64URL_ALPHABET.indexOf(clean[i + 3] ?? '')
        : -2;
    if (c0 < 0 || c1 < 0 || c2 === -1 || c3 === -1) return null;
    const triplet =
      (c0 << 18) | (c1 << 12) | ((c2 >= 0 ? c2 : 0) << 6) | (c3 >= 0 ? c3 : 0);
    bytes.push((triplet >> 16) & 0xff);
    if (c2 >= 0) bytes.push((triplet >> 8) & 0xff);
    if (c3 >= 0) bytes.push(triplet & 0xff);
  }
  return decodeUtf8Bytes(Uint8Array.from(bytes));
}

export function deriveLocalHandleUuid(handle: string): string {
  const normalized = handle.trim().replace(/^@/, '').toLowerCase();
  const hex = sha256Hex(`gt_handle_v1:${normalized}`);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export interface SocialInvitePayload {
  userId: string;
  displayName: string;
  username?: string;
}

export function encodeSocialInviteCode(payload: SocialInvitePayload): string {
  const body = encodeBase64Url(
    JSON.stringify({
      v: 1,
      uid: payload.userId,
      n: payload.displayName.trim().slice(0, 60),
      ...(payload.username
        ? {
            h: payload.username
              .trim()
              .replace(/^@/, '')
              .toLowerCase()
              .slice(0, 32),
          }
        : {}),
    }),
  );
  const sig = sha256Hex(`gt_invite_v1:${body}`).slice(0, 12);
  return `gt_invite_${body}.${sig}`;
}

export function decodeSocialInviteCode(
  rawInput: string,
): SocialInvitePayload | null {
  const match = INVITE_TOKEN_RE.exec(rawInput.trim());
  if (!match?.[1] || !match[2]) return null;
  const [, body, sig] = match;
  const expectedSig = sha256Hex(`gt_invite_v1:${body}`).slice(0, 12);
  if (sig !== expectedSig) return null;
  const decoded = decodeBase64Url(body);
  if (!decoded) return null;
  try {
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    if (parsed.v !== 1 || typeof parsed.uid !== 'string') return null;
    if (!UUID_PATTERN.test(parsed.uid)) return null;
    const username =
      typeof parsed.h === 'string' && parsed.h.trim().length > 0
        ? parsed.h.trim().replace(/^@/, '').toLowerCase()
        : undefined;
    const displayName =
      typeof parsed.n === 'string' && parsed.n.trim().length > 0
        ? parsed.n.trim()
        : username
          ? `@${username}`
          : APP_NAME;
    return {
      userId: parsed.uid,
      displayName,
      ...(username ? { username } : {}),
    };
  } catch {
    return null;
  }
}

export interface PortableDiarySnapshotEnvelope {
  ownerName: string;
  expiresAt: string | null;
  snapshot: SharedDiaryView;
}

export function encodePortableDiarySnapshot(input: {
  ownerName: string;
  snapshot: SharedDiaryView;
  expiresAt?: string | null;
}): string {
  if (
    input.snapshot.sharedFields.notes !== false ||
    input.snapshot.sharedFields.medication !== false
  ) {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }
  const safeSnapshot: SharedDiaryView = {
    ownerId: input.snapshot.ownerId,
    diaryDate: input.snapshot.diaryDate,
    scope: input.snapshot.scope,
    permissionId: input.snapshot.permissionId,
    accessLinkId: input.snapshot.accessLinkId,
    sharedFields: {
      calories: Boolean(input.snapshot.sharedFields.calories),
      macros: Boolean(input.snapshot.sharedFields.macros),
      foods: Boolean(input.snapshot.sharedFields.foods),
      water: Boolean(input.snapshot.sharedFields.water),
      notes: false,
      medication: false,
    },
    ...(input.snapshot.totalCalories !== undefined
      ? { totalCalories: input.snapshot.totalCalories }
      : {}),
    ...(input.snapshot.macros !== undefined
      ? { macros: input.snapshot.macros }
      : {}),
    ...(input.snapshot.waterMl !== undefined
      ? { waterMl: input.snapshot.waterMl }
      : {}),
    ...(input.snapshot.entries !== undefined
      ? { entries: input.snapshot.entries }
      : {}),
    ...(input.snapshot.meals !== undefined
      ? { meals: input.snapshot.meals }
      : {}),
  };
  const body = encodeBase64Url(
    JSON.stringify({
      v: 1,
      ownerName: input.ownerName.trim().slice(0, 60) || APP_NAME,
      expiresAt: input.expiresAt ?? null,
      snapshot: safeSnapshot,
    }),
  );
  const sig = sha256Hex(`gt_diary_v1:${body}`).slice(0, 12);
  return `gt_diary_${body}.${sig}`;
}

export function decodePortableDiarySnapshot(
  rawInput: string,
  nowIso: string = new Date().toISOString(),
): PortableDiarySnapshotEnvelope {
  const match = DIARY_SNAPSHOT_TOKEN_RE.exec(rawInput.trim());
  if (!match?.[1] || !match[2]) {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }
  const [, body, sig] = match;
  const expectedSig = sha256Hex(`gt_diary_v1:${body}`).slice(0, 12);
  if (sig !== expectedSig) {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }
  const decoded = decodeBase64Url(body);
  if (!decoded) {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(decoded) as Record<string, unknown>;
  } catch {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }
  if (
    parsed.v !== 1 ||
    !parsed.snapshot ||
    typeof parsed.snapshot !== 'object'
  ) {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }
  const expiresAt =
    typeof parsed.expiresAt === 'string' && parsed.expiresAt.length > 0
      ? parsed.expiresAt
      : null;
  if (expiresAt && expiresAt <= nowIso) {
    throw new DomainError('SHARE_LINK_EXPIRED');
  }
  const snap = parsed.snapshot as SharedDiaryView;
  if (
    !snap.ownerId ||
    !snap.diaryDate ||
    !snap.sharedFields ||
    snap.sharedFields.notes !== false ||
    snap.sharedFields.medication !== false
  ) {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }
  const ownerName =
    typeof parsed.ownerName === 'string' && parsed.ownerName.trim().length > 0
      ? parsed.ownerName.trim()
      : APP_NAME;
  return { ownerName, expiresAt, snapshot: snap };
}

interface StoredKnownUser {
  displayName: string;
  username?: string;
}

function knownUsersSettingKey(ownerId: string): string {
  return `social-known-users:${ownerId}`;
}

function parseKnownUsers(
  raw: string | undefined,
): Record<string, StoredKnownUser> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, StoredKnownUser> = {};
    for (const [id, entry] of Object.entries(parsed)) {
      if (
        UUID_PATTERN.test(id) &&
        entry &&
        typeof entry === 'object' &&
        !Array.isArray(entry)
      ) {
        const record = entry as Record<string, unknown>;
        const displayName =
          typeof record.displayName === 'string'
            ? record.displayName.trim()
            : '';
        const username =
          typeof record.username === 'string' ? record.username.trim() : '';
        if (displayName.length > 0 || username.length > 0) {
          result[id] = {
            displayName: displayName || `@${username}`,
            ...(username ? { username } : {}),
          };
        }
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function ConnectedSocialView(props: ConnectedSocialViewProps) {
  const { social } = useServices();
  return (
    <BoundSocialView
      {...props}
      social={social}
      isRemoteSocialConnected={props.isRemoteSocialConnected ?? false}
    />
  );
}

export function BoundSocialView({
  social,
  onBack,
  initialSubTab = 'FEED',
  referenceDate,
  isRemoteSocialConnected = false,
  onOpenNotification,
  onNavigateRoute,
}: BoundSocialViewProps) {
  const isLocalMode = !isRemoteSocialConnected;
  const t = useTranslation();
  const locale = usePreferences((state) => state.locale);
  const theme = useTheme();
  const queryClient = useQueryClient();

  const todayDate = referenceDate ?? localDiaryDate(new Date());
  const [subTab, setSubTab] = useState<SocialSubTab>(initialSubTab);
  const [feedScope, setFeedScope] = useState<FeedScope>('COMMUNITY');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [leaderboardScope, setLeaderboardScope] =
    useState<LeaderboardScope>('FRIENDS');
  const [leaderboardMetric, setLeaderboardMetric] =
    useState<LeaderboardServiceMetric>('WORKOUT_COUNT');
  const [lastCreatedToken, setLastCreatedToken] = useState<{
    linkId: string;
    rawToken: string;
    portableCode?: string;
  } | null>(null);
  const [shareLookupToken, setShareLookupToken] = useState('');
  const [shareLookupDate, setShareLookupDate] = useState(todayDate);
  const [shareLookupValidationError, setShareLookupValidationError] = useState<
    string | null
  >(null);
  const [shareLookupLoading, setShareLookupLoading] = useState(false);
  const [sharedDiary, setSharedDiary] = useState<SharedDiaryView | null>(null);
  const [sharedDiaryOwnerName, setSharedDiaryOwnerName] = useState<
    string | null
  >(null);
  const [sharedDiaryError, setSharedDiaryError] =
    useState<FriendDiaryErrorCode | null>(null);
  const [inviteCopyFeedback, setInviteCopyFeedback] = useState<string | null>(
    null,
  );

  const [selectedPeerId, setSelectedPeerId] = useState<string>('');
  const [comparisonResult, setComparisonResult] =
    useState<SafeUserComparisonResult | null>(null);
  const [comparisonError, setComparisonError] =
    useState<ComparisonErrorCode | null>(null);
  const [comparisonOptInBusy, setComparisonOptInBusy] = useState(false);
  const [comparisonOptInError, setComparisonOptInError] = useState<
    string | null
  >(null);

  const [memberQuery, setMemberQuery] = useState('');
  const [memberAlias, setMemberAlias] = useState('');
  const [inspectedUserId, setInspectedUserId] = useState<string | null>(null);
  const [pendingBlockUserId, setPendingBlockUserId] = useState<string | null>(
    null,
  );
  const [directoryBusy, setDirectoryBusy] = useState(false);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [directorySuccess, setDirectorySuccess] = useState<string | null>(null);

  const [reportTarget, setReportTarget] = useState<{
    targetType: ReportTargetType;
    targetId: string;
    targetOwnerId?: string | null;
  } | null>(null);

  const socialQuery = useQuery({
    queryKey: [
      'social',
      social.ownerId,
      subTab,
      feedScope,
      selectedGroupId,
      todayDate,
    ],
    queryFn: async () => {
      const needsFeed = subTab === 'FEED';
      const needsLeaderboards = subTab === 'LEADERBOARDS';
      const needsGroups = subTab === 'GROUPS';
      const needsSharing = subTab === 'SHARING';
      const needsNotifications = subTab === 'NOTIFICATIONS';
      const needsProfile = subTab === 'SOCIAL_PROFILE';

      const blockedIds = await social.graph.listAllBlockedRelations();
      const blockedSet = new Set(blockedIds);

      const [
        privacySettings,
        unreadCount,
        userProfiles,
        knownUsersRow,
        following,
        followers,
        incomingRequests,
        outgoingRequests,
        blocks,
        feedItems,
        groups,
        permissions,
        shareLinks,
        notifications,
        notificationPrefs,
      ] = await Promise.all([
        social.graph.getPrivacySettings(),
        social.notifications.getUnreadCount({ blockedIds }),
        social.repo.list('user_profiles'),
        social.db.first<{ value: string }>(
          'SELECT value FROM local_settings WHERE key = ?',
          [knownUsersSettingKey(social.ownerId)],
        ),
        needsProfile || needsSharing || needsLeaderboards
          ? social.graph.listFollowing()
          : Promise.resolve([]),
        needsProfile ? social.graph.listFollowers() : Promise.resolve([]),
        needsProfile
          ? social.graph.listPendingFollowRequests({ direction: 'INCOMING' })
          : Promise.resolve([]),
        needsProfile
          ? social.graph.listPendingFollowRequests({ direction: 'OUTGOING' })
          : Promise.resolve([]),
        needsProfile ? social.graph.listBlocks() : Promise.resolve([]),
        needsFeed || needsLeaderboards
          ? social.feed.listVisible({ scope: feedScope })
          : Promise.resolve([]),
        needsGroups ? social.groups.list() : Promise.resolve([]),
        needsSharing
          ? social.diarySharing.listPermissions()
          : Promise.resolve([]),
        needsSharing ? social.diarySharing.listLinks() : Promise.resolve([]),
        needsNotifications
          ? social.notifications.list({ blockedIds })
          : Promise.resolve([]),
        needsNotifications
          ? social.notifications.getPreferences()
          : Promise.resolve(null),
      ]);

      const storedKnownUsers = parseKnownUsers(knownUsersRow?.value);
      const authorNames: Record<string, string> = {};
      const knownUsersById = new Map<
        string,
        { userId: string; displayName: string; username?: string }
      >();

      for (const [uid, info] of Object.entries(storedKnownUsers)) {
        authorNames[uid] = info.displayName;
        knownUsersById.set(uid, {
          userId: uid,
          displayName: info.displayName,
          ...(info.username ? { username: info.username } : {}),
        });
      }

      let ownerDisplayName = locale === 'fr' ? 'Vous' : 'You';
      let ownerUsername: string | undefined;
      for (const profile of userProfiles) {
        if (profile.deletedAt) continue;
        const resolved =
          profile.displayName?.trim() ||
          (profile.username ? `@${profile.username}` : '');
        if (profile.ownerId === social.ownerId) {
          if (resolved) ownerDisplayName = resolved;
          if (profile.username) ownerUsername = profile.username;
        } else if (resolved) {
          authorNames[profile.ownerId] = resolved;
          knownUsersById.set(profile.ownerId, {
            userId: profile.ownerId,
            displayName: resolved,
            ...(profile.username ? { username: profile.username } : {}),
          });
        }
      }
      authorNames[social.ownerId] = ownerDisplayName;
      const knownUsers = [...knownUsersById.values()];

      // Batch comments in a single SQL query ONLY when the FEED tab is active (P2-18).
      const commentsByTarget: Record<string, Comment[]> = {};
      if (needsFeed && feedItems.length > 0) {
        const targetIds: string[] = [];
        const validKeys = new Set<string>();
        for (const item of feedItems) {
          const targetType: CommentTargetType =
            item.kind === 'WORKOUT_POST' ? 'WORKOUT_POST' : 'POST';
          const targetId =
            item.kind === 'WORKOUT_POST' ? item.workoutPost.id : item.post.id;
          const key = `${targetType}:${targetId}`;
          commentsByTarget[key] = [];
          validKeys.add(key);
          targetIds.push(targetId);
        }
        const uniqueTargetIds = [...new Set(targetIds)];
        for (let i = 0; i < uniqueTargetIds.length; i += 200) {
          const chunk = uniqueTargetIds.slice(i, i + 200);
          const placeholders = chunk.map(() => '?').join(',');
          const rows = await social.db.all<{ payload: string }>(
            `SELECT payload FROM comments
             WHERE owner_id = ? AND target_id IN (${placeholders})
             ORDER BY rowid`,
            [social.ownerId, ...chunk],
          );
          for (const row of rows) {
            const comment = commentSchema.parse(JSON.parse(row.payload));
            if (comment.deletedAt || blockedSet.has(comment.authorId)) continue;
            const key = `${comment.targetType}:${comment.targetId}`;
            if (validKeys.has(key)) {
              commentsByTarget[key]!.push(comment);
            }
          }
        }
        for (const list of Object.values(commentsByTarget)) {
          list.sort(
            (a, b) =>
              a.createdAt.localeCompare(b.createdAt) ||
              a.id.localeCompare(b.id),
          );
        }
      }

      const membersByGroupId = new Map<string, GroupMember[]>();
      if (needsGroups && groups.length > 0) {
        const groupIdSet = new Set(groups.map((g) => g.id));
        const memberRows = await social.db.all<{ payload: string }>(
          'SELECT payload FROM group_members WHERE owner_id = ? ORDER BY rowid',
          [social.ownerId],
        );
        for (const row of memberRows) {
          const parsed = groupMemberSchema.safeParse(JSON.parse(row.payload));
          if (!parsed.success || parsed.data.deletedAt) continue;
          if (!groupIdSet.has(parsed.data.groupId)) continue;
          const bucket = membersByGroupId.get(parsed.data.groupId);
          if (bucket) {
            bucket.push(parsed.data);
          } else {
            membersByGroupId.set(parsed.data.groupId, [parsed.data]);
          }
        }
      }

      const groupSummaries: GroupSummaryItem[] = needsGroups
        ? groups.map((group) => {
            const members = membersByGroupId.get(group.id) ?? [];
            const membership =
              members.find((m) => m.userId === social.ownerId) ?? null;
            return {
              group,
              membership,
              memberCount: members.filter((m) => m.status === 'ACTIVE').length,
            };
          })
        : [];

      let activeGroupDetail: {
        group: (typeof groups)[number];
        membership: GroupSummaryItem['membership'];
        members: GroupMember[];
        approvedPosts: Awaited<ReturnType<typeof social.groups.listPosts>>;
        pendingPosts: Awaited<ReturnType<typeof social.groups.listPosts>>;
        commentsByPostId: Record<string, GroupComment[]>;
      } | null = null;

      if (needsGroups && selectedGroupId) {
        const found = groupSummaries.find(
          (g) => g.group.id === selectedGroupId,
        );
        if (found) {
          const isMod =
            found.membership?.status === 'ACTIVE' &&
            (found.membership.role === 'OWNER' ||
              found.membership.role === 'MODERATOR');
          const members = membersByGroupId.get(selectedGroupId) ?? [];
          const allVisiblePosts = await social.groups.listPosts({
            groupId: selectedGroupId,
            includePendingForModerator: isMod,
            blockedIds,
          });
          const approvedPosts = allVisiblePosts.filter(
            (p) => p.moderationStatus === 'APPROVED',
          );
          const pendingPosts = allVisiblePosts.filter(
            (p) => p.moderationStatus === 'PENDING_REVIEW',
          );
          const commentsByPostId: Record<string, GroupComment[]> = {};
          for (const post of approvedPosts) {
            commentsByPostId[post.id] = [];
          }
          if (approvedPosts.length > 0) {
            const postIds = approvedPosts.map((p) => p.id);
            for (let i = 0; i < postIds.length; i += 200) {
              const chunk = postIds.slice(i, i + 200);
              const placeholders = chunk.map(() => '?').join(',');
              const rows = await social.db.all<{ payload: string }>(
                `SELECT payload FROM group_comments
                 WHERE owner_id = ? AND group_post_id IN (${placeholders})
                 ORDER BY rowid`,
                [social.ownerId, ...chunk],
              );
              for (const row of rows) {
                const comment = groupCommentSchema.parse(
                  JSON.parse(row.payload),
                );
                if (comment.deletedAt || blockedSet.has(comment.authorId)) {
                  continue;
                }
                commentsByPostId[comment.groupPostId]?.push(comment);
              }
            }
            for (const list of Object.values(commentsByPostId)) {
              list.sort(
                (a, b) =>
                  a.createdAt.localeCompare(b.createdAt) ||
                  a.id.localeCompare(b.id),
              );
            }
          }
          activeGroupDetail = {
            group: found.group,
            membership: found.membership ?? null,
            members,
            approvedPosts,
            pendingPosts,
            commentsByPostId,
          };
        }
      }

      // Only load workouts/sets/924 exercises & PRs when FEED or LEADERBOARDS need them (P2-18).
      let shareableWorkouts: ShareableWorkoutOption[] = [];
      let finishedWorkoutsCount = 0;
      let localMetrics = {
        workoutCount: 0,
        totalVolumeKg: 0,
        loggingStreak: 0,
        bestE1rmKg: 0,
        workoutsLast30Days: 0,
        weeklyVolumeKg: 0,
        prCount: 0,
        consistencyStreakDays: 0,
      };

      if (needsFeed) {
        const finishedRows = await social.db.all<{ payload: string }>(
          `SELECT payload FROM workouts
           WHERE owner_id = ? AND status = 'FINISHED'
           ORDER BY rowid`,
          [social.ownerId],
        );
        const finishedWorkouts = finishedRows.map((row) =>
          workoutSchema.parse(JSON.parse(row.payload)),
        );
        finishedWorkoutsCount = finishedWorkouts.length;
        shareableWorkouts = finishedWorkouts
          .slice(-10)
          .reverse()
          .map((w) => ({
            id: w.id,
            title: w.title,
            finishedAt: w.finishedAt ?? w.updatedAt,
          }));
      } else if (needsLeaderboards) {
        const [workouts, exercises, workoutExercises, workoutSets, streaks] =
          await Promise.all([
            social.repo.list('workouts'),
            social.repo.list('exercises'),
            social.repo.list('workout_exercises'),
            social.repo.list('workout_sets'),
            computeUserStreaks(social.repo, social.ownerId, todayDate),
          ]);

        const finishedWorkouts = workouts.filter(
          (w) => w.status === 'FINISHED',
        );
        finishedWorkoutsCount = finishedWorkouts.length;
        const finishedWorkoutIds = new Set(finishedWorkouts.map((w) => w.id));
        const activeWorkoutExercises = workoutExercises.filter(
          (we) => !we.deletedAt,
        );
        const workoutIdByExerciseItemId = new Map(
          activeWorkoutExercises.map((we) => [we.id, we.workoutId]),
        );
        const finishedSets = workoutSets.filter(
          (s) =>
            !s.deletedAt &&
            finishedWorkoutIds.has(
              workoutIdByExerciseItemId.get(s.workoutExerciseId) ?? '',
            ),
        );
        const allTimeSetSummary = summarizeSets(finishedSets);

        const cutoff30 = shiftDiaryDate(todayDate, -29);
        const cutoff7 = shiftDiaryDate(todayDate, -6);
        const workoutsLast30Days = finishedWorkouts.filter((w) => {
          const day = localDay(w.finishedAt ?? w.startedAt);
          return day >= cutoff30 && day <= todayDate;
        }).length;
        const last7WorkoutIds = new Set(
          finishedWorkouts
            .filter((w) => {
              const day = localDay(w.finishedAt ?? w.startedAt);
              return day >= cutoff7 && day <= todayDate;
            })
            .map((w) => w.id),
        );
        const weeklySets = workoutSets.filter(
          (s) =>
            !s.deletedAt &&
            last7WorkoutIds.has(
              workoutIdByExerciseItemId.get(s.workoutExerciseId) ?? '',
            ),
        );
        const weeklyVolumeKg =
          Math.round(summarizeSets(weeklySets).volumeKg * 10) / 10;

        const performance = buildPerformance({
          workouts,
          exercises,
          workoutExercises: activeWorkoutExercises,
          sets: workoutSets,
        });
        const prCount = Object.values(performance.recordsByWorkoutId).reduce(
          (sum, records) => sum + records.length,
          0,
        );

        localMetrics = {
          workoutCount: finishedWorkouts.length,
          totalVolumeKg: Math.round(allTimeSetSummary.volumeKg * 10) / 10,
          loggingStreak: streaks.logging.currentDays,
          bestE1rmKg: Math.round(allTimeSetSummary.estimated1RM * 10) / 10,
          workoutsLast30Days,
          weeklyVolumeKg,
          prCount,
          consistencyStreakDays: Math.max(
            streaks.training.currentDays,
            streaks.logging.currentDays,
          ),
        };
      }

      return {
        privacySettings,
        following,
        followers,
        incomingRequests,
        outgoingRequests,
        blockedIds,
        blocks,
        authorNames,
        ownerDisplayName,
        ownerUsername,
        knownUsers,
        feedItems,
        commentsByTarget,
        groupSummaries,
        activeGroupDetail,
        permissions,
        shareLinks,
        notifications,
        notificationPrefs,
        unreadCount,
        shareableWorkouts,
        finishedWorkoutsCount,
        localMetrics,
      };
    },
  });

  const invalidateSocial = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['social'] });
    await queryClient.invalidateQueries({
      queryKey: ['social-unread-notifications'],
    });
  }, [queryClient]);

  const handleCreatePost = useCallback(
    async (input: { body: string; visibility: SocialVisibility }) => {
      await social.feed.createPost(input);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handlePublishWorkout = useCallback(
    async (input: {
      workoutId: string;
      visibility: SocialVisibility;
      caption?: string;
      hideWeights: boolean;
    }) => {
      await social.feed.publishWorkoutPost(input);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleToggleLike = useCallback(
    async (input: {
      targetType: LikeTargetType;
      targetId: string;
      reaction?: LikeReaction;
    }) => {
      const result = await social.feed.toggleLike(input);
      await invalidateSocial();
      return {
        liked: result.liked,
        likeCount: result.likeCount,
        reaction: result.like?.reaction ?? null,
      };
    },
    [invalidateSocial, social],
  );

  const handleAddComment = useCallback(
    async (input: {
      targetType: CommentTargetType;
      targetId: string;
      body: string;
    }) => {
      await social.feed.addComment(input);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleDeletePost = useCallback(
    async (input: { postId: string; targetType: 'POST' | 'WORKOUT_POST' }) => {
      await social.feed.deletePost(input.postId, input.targetType);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleSubmitReport = useCallback(
    async (input: ReportModalSubmission) => {
      await social.feed.submitReport(input);
      setReportTarget(null);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleSavePrivacy = useCallback(
    async (patch: SocialPrivacySettingsPatch) => {
      await social.graph.savePrivacySettings(patch);
      if (patch.accountVisibility) {
        await updateUserProfile(social.db, social.repo, social.ownerId, {
          accountVisibility: patch.accountVisibility,
        });
      }
      await invalidateSocial();
      await queryClient.invalidateQueries({
        queryKey: ['feed-discover', social.ownerId],
      });
    },
    [invalidateSocial, queryClient, social],
  );

  const handleCreateGroup = useCallback(
    async (input: CreateGroupFormPayload) => {
      const created = await social.groups.create(input);
      setSelectedGroupId(created.group.id);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleJoinGroup = useCallback(
    async (groupId: string) => {
      await social.groups.join({ groupId, userId: social.ownerId });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleLeaveGroup = useCallback(
    async (groupId: string) => {
      await social.groups.leave({ groupId, userId: social.ownerId });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleCreateGroupPost = useCallback(
    async (input: { groupId: string; title?: string; body: string }) => {
      await social.groups.createPost({ ...input, authorId: social.ownerId });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleModerateGroupPost = useCallback(
    async (input: {
      groupPostId: string;
      decision: GroupPostModerationDecision;
    }) => {
      await social.groups.moderatePost({
        groupPostId: input.groupPostId,
        moderatorId: social.ownerId,
        decision: input.decision,
      });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleAddGroupComment = useCallback(
    async (input: { groupPostId: string; body: string }) => {
      await social.groups.addComment({ ...input, authorId: social.ownerId });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleApproveGroupMember = useCallback(
    async (userId: string) => {
      if (!selectedGroupId) return;
      await social.groups.approveMember({
        groupId: selectedGroupId,
        moderatorId: social.ownerId,
        userId,
      });
      await invalidateSocial();
    },
    [invalidateSocial, selectedGroupId, social],
  );

  const handleBanGroupMember = useCallback(
    async (userId: string) => {
      if (!selectedGroupId) return;
      await social.groups.banMember({
        groupId: selectedGroupId,
        moderatorId: social.ownerId,
        userId,
      });
      await invalidateSocial();
    },
    [invalidateSocial, selectedGroupId, social],
  );

  const handleDeleteGroup = useCallback(
    async (groupId: string) => {
      await social.db.transaction(async (tx) => {
        const existing = await social.repo.get('community_groups', groupId, tx);
        await social.repo.save(
          'community_groups',
          {
            ...existing,
            archived: true,
            deletedAt: social.repo.runtime.now(),
          },
          tx,
        );
      });
      setSelectedGroupId(null);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const persistKnownUserAlias = useCallback(
    async (userId: string, alias?: string) => {
      const cleaned = alias?.trim() ?? '';
      if (!cleaned) return;
      const username = cleaned.startsWith('@')
        ? cleaned.slice(1).toLowerCase()
        : undefined;
      const displayName = cleaned.startsWith('@')
        ? cleaned.slice(1) || cleaned
        : cleaned;
      await social.db.transaction(async (tx) => {
        const row = await tx.first<{ value: string }>(
          'SELECT value FROM local_settings WHERE key = ?',
          [knownUsersSettingKey(social.ownerId)],
        );
        const current = parseKnownUsers(row?.value);
        current[userId] = {
          displayName,
          ...(username ? { username } : {}),
        };
        await tx.run(
          'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
          [knownUsersSettingKey(social.ownerId), JSON.stringify(current)],
        );
      });
    },
    [social],
  );

  const resolveDirectoryTarget = useCallback(
    (
      rawQuery: string,
      knownUsers: readonly {
        userId: string;
        displayName: string;
        username?: string;
      }[],
    ): { userId: string; alias?: string } | null => {
      const trimmed = rawQuery.trim();
      if (!trimmed) return null;

      // 1. Friendly invite code or link (`gt_invite_...`)
      const decodedInvite = decodeSocialInviteCode(trimmed);
      if (decodedInvite) {
        const preferredAlias =
          memberAlias.trim() ||
          (decodedInvite.username
            ? `@${decodedInvite.username}`
            : decodedInvite.displayName);
        return {
          userId: decodedInvite.userId,
          alias: preferredAlias,
        };
      }

      // 2. Existing known member match by @handle, display name, or ID
      const normalized = trimmed.replace(/^@/, '').toLowerCase();
      const matched = knownUsers.find(
        (u) =>
          u.userId.toLowerCase() === trimmed.toLowerCase() ||
          u.displayName.toLowerCase() === normalized ||
          u.username?.toLowerCase() === normalized,
      );
      if (matched) {
        return {
          userId: matched.userId,
          alias: memberAlias.trim() || undefined,
        };
      }

      // 3. Direct @pseudo handle resolution in local mode (no raw UUID required)
      const handleMatch = HANDLE_PATTERN.exec(trimmed);
      if (handleMatch?.[1]) {
        const handle = handleMatch[1].toLowerCase();
        return {
          userId: deriveLocalHandleUuid(handle),
          alias: memberAlias.trim() || `@${handle}`,
        };
      }

      // 4. Backwards-compatible raw UUID fallback
      if (UUID_PATTERN.test(trimmed)) {
        return { userId: trimmed, alias: memberAlias.trim() || undefined };
      }
      return null;
    },
    [memberAlias],
  );

  const handleFollowMember = useCallback(
    async (targetId: string, alias?: string) => {
      if (directoryBusy) return;
      setDirectoryError(null);
      setDirectorySuccess(null);
      if (targetId === social.ownerId) {
        setDirectoryError(
          tSocialFeed(locale, 'socialFeed.directory.selfError'),
        );
        return;
      }
      setDirectoryBusy(true);
      try {
        if (alias) {
          await persistKnownUserAlias(targetId, alias);
        }
        await social.graph.follow({ followeeId: targetId });
        setMemberQuery('');
        setMemberAlias('');
        setDirectorySuccess(
          tSocialFeed(locale, 'socialFeed.directory.followSuccess'),
        );
        await invalidateSocial();
      } catch (error) {
        if (
          error instanceof DomainError &&
          error.code === 'SELF_ACTION_NOT_ALLOWED'
        ) {
          setDirectoryError(
            tSocialFeed(locale, 'socialFeed.directory.selfError'),
          );
        } else {
          setDirectoryError(
            tSocialFeed(locale, 'socialFeed.directory.actionError'),
          );
        }
      } finally {
        setDirectoryBusy(false);
      }
    },
    [directoryBusy, invalidateSocial, locale, persistKnownUserAlias, social],
  );

  const handleUnfollowMember = useCallback(
    async (targetId: string) => {
      if (directoryBusy) return;
      setDirectoryError(null);
      setDirectorySuccess(null);
      setDirectoryBusy(true);
      try {
        await social.graph.unfollow({ followeeId: targetId });
        await invalidateSocial();
      } catch {
        setDirectoryError(
          tSocialFeed(locale, 'socialFeed.directory.actionError'),
        );
      } finally {
        setDirectoryBusy(false);
      }
    },
    [directoryBusy, invalidateSocial, locale, social],
  );

  const handleBlockMember = useCallback(
    async (targetId: string, alias?: string) => {
      if (directoryBusy) return;
      setDirectoryError(null);
      setDirectorySuccess(null);
      if (targetId === social.ownerId) {
        setDirectoryError(
          tSocialFeed(locale, 'socialFeed.directory.selfError'),
        );
        return;
      }
      setDirectoryBusy(true);
      try {
        if (alias) {
          await persistKnownUserAlias(targetId, alias);
        }
        await social.graph.block({ blockedId: targetId });
        setPendingBlockUserId(null);
        setMemberQuery('');
        setMemberAlias('');
        setDirectorySuccess(
          tSocialFeed(locale, 'socialFeed.directory.blockSuccess'),
        );
        await invalidateSocial();
      } catch {
        setDirectoryError(
          tSocialFeed(locale, 'socialFeed.directory.actionError'),
        );
      } finally {
        setDirectoryBusy(false);
      }
    },
    [directoryBusy, invalidateSocial, locale, persistKnownUserAlias, social],
  );

  const handleUnblockMember = useCallback(
    async (targetId: string) => {
      if (directoryBusy) return;
      setDirectoryError(null);
      setDirectorySuccess(null);
      setDirectoryBusy(true);
      try {
        await social.graph.unblock({ blockedId: targetId });
        setDirectorySuccess(
          tSocialFeed(locale, 'socialFeed.directory.unblockSuccess'),
        );
        await invalidateSocial();
      } catch {
        setDirectoryError(
          tSocialFeed(locale, 'socialFeed.directory.actionError'),
        );
      } finally {
        setDirectoryBusy(false);
      }
    },
    [directoryBusy, invalidateSocial, locale, social],
  );

  const handleCreatePermission = useCallback(
    async (input: DiarySharePermissionFormPayload) => {
      await social.diarySharing.createPermission({
        scope: input.scope,
        shareCalories: input.shareCalories,
        shareMacros: input.shareMacros,
        shareFoods: input.shareFoods,
        shareWater: input.shareWater,
      });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleRevokePermission = useCallback(
    async (permissionId: string) => {
      await social.diarySharing.revokePermission(permissionId);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleCreateShareLink = useCallback(
    async (input: DiaryShareLinkFormPayload) => {
      const created = await social.diarySharing.createLink(input);
      let portableCode: string | undefined;
      try {
        const projected = await social.diarySharing.viewSharedDiary({
          ownerRepo: social.repo,
          viewerId: social.ownerId,
          diaryDate: todayDate,
          isFriend: true,
          isBlocked: false,
          rawToken: created.rawToken,
        });
        portableCode = encodePortableDiarySnapshot({
          ownerName:
            socialQuery.data?.ownerDisplayName ??
            (locale === 'fr' ? 'Ami' : 'Friend'),
          snapshot: projected,
          expiresAt: created.link.expiresAt,
        });
      } catch {
        portableCode = undefined;
      }
      setLastCreatedToken({
        linkId: created.link.id,
        rawToken: created.rawToken,
        ...(portableCode ? { portableCode } : {}),
      });
      await invalidateSocial();
    },
    [invalidateSocial, locale, social, socialQuery.data, todayDate],
  );

  const handleRevokeShareLink = useCallback(
    async (linkId: string) => {
      await social.diarySharing.revokeLink(linkId);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const resolvedShareTargetDate = isValidDiaryDate(shareLookupDate.trim())
    ? shareLookupDate.trim()
    : todayDate;

  const handleCopySharedMeal = useCallback(
    async (mealGroup: SharedDiaryMealGroup) => {
      await social.diarySharing.copyFriendMeal({
        sharedEntries: mealGroup.entries,
        targetDate: resolvedShareTargetDate,
        targetMealName: mealGroup.meal,
      });
      await queryClient.invalidateQueries({ queryKey: ['nutrition'] });
      await queryClient.invalidateQueries({ queryKey: ['today'] });
      await queryClient.invalidateQueries({ queryKey: ['progress'] });
    },
    [queryClient, resolvedShareTargetDate, social],
  );

  const handleLookupSharedDiary = useCallback(async () => {
    const trimmedToken = shareLookupToken.trim();
    const trimmedDate = shareLookupDate.trim();
    if (!trimmedToken) {
      setShareLookupValidationError(
        tUiPolish(locale, 'uiPolish.social.shareLookup.emptyTokenError'),
      );
      return;
    }
    const isPortableSnapshot = DIARY_SNAPSHOT_TOKEN_RE.test(trimmedToken);
    if (!isPortableSnapshot && !/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
      setShareLookupValidationError(
        tUiPolish(locale, 'uiPolish.social.shareLookup.invalidDateError'),
      );
      return;
    }
    setShareLookupValidationError(null);
    setShareLookupLoading(true);
    try {
      if (isPortableSnapshot) {
        const decoded = decodePortableDiarySnapshot(
          trimmedToken,
          social.repo.runtime.now(),
        );
        const blockedIds = socialQuery.data?.blockedIds ?? [];
        if (blockedIds.includes(decoded.snapshot.ownerId)) {
          throw new DomainError('USER_BLOCKED');
        }
        setSharedDiary(decoded.snapshot);
        setSharedDiaryOwnerName(decoded.ownerName);
        setSharedDiaryError(null);
      } else {
        const viewed = await social.diarySharing.viewSharedDiary({
          ownerRepo: social.repo,
          viewerId: social.ownerId,
          diaryDate: trimmedDate,
          isFriend: true,
          isBlocked: false,
          rawToken: trimmedToken,
        });
        setSharedDiary(viewed);
        setSharedDiaryOwnerName(
          socialQuery.data?.authorNames[viewed.ownerId] ?? null,
        );
        setSharedDiaryError(null);
        await invalidateSocial();
      }
    } catch (error) {
      setSharedDiary(null);
      setSharedDiaryOwnerName(null);
      if (
        error instanceof DomainError &&
        (error.code === 'USER_BLOCKED' ||
          error.code === 'SOCIAL_PRIVACY_DENIED' ||
          error.code === 'DIARY_SHARE_REVOKED' ||
          error.code === 'SHARE_LINK_EXPIRED')
      ) {
        setSharedDiaryError(error.code);
      } else {
        setSharedDiaryError('SOCIAL_PRIVACY_DENIED');
      }
    } finally {
      setShareLookupLoading(false);
    }
  }, [
    invalidateSocial,
    locale,
    shareLookupDate,
    shareLookupToken,
    social,
    socialQuery.data,
  ]);

  const handleLoadComparison = useCallback(
    (peerIdOverride?: string) => {
      const data = socialQuery.data;
      if (!data) return;
      const peerId = peerIdOverride ?? selectedPeerId;
      if (!peerId || peerId === social.ownerId) {
        setComparisonResult(null);
        setComparisonError(null);
        return;
      }
      const resolvedName =
        data.authorNames[peerId] ??
        tSocialFeed(locale, 'socialFeed.author.fallback');

      const peerWorkoutPosts = data.feedItems.filter(
        (item) => item.kind === 'WORKOUT_POST' && item.authorId === peerId,
      );
      const peerVolume = peerWorkoutPosts.reduce(
        (sum, item) =>
          item.kind === 'WORKOUT_POST'
            ? sum + (item.workoutPost.summary.totalVolumeKg ?? 0)
            : sum,
        0,
      );
      const peerPrs = peerWorkoutPosts.reduce(
        (sum, item) =>
          item.kind === 'WORKOUT_POST'
            ? sum + (item.workoutPost.summary.prCount ?? 0)
            : sum,
        0,
      );

      try {
        // Honest privacy enforcement: peer consent is never forged by the viewer locally.
        const result = social.leaderboards.buildUserComparison({
          viewer: {
            userId: social.ownerId,
            displayName: data.ownerDisplayName,
            comparisonOptIn: data.privacySettings.comparisonOptIn,
            workoutsLast30Days: data.localMetrics.workoutsLast30Days,
            weeklyVolumeKg: data.localMetrics.weeklyVolumeKg,
            prCount: data.localMetrics.prCount,
            consistencyStreakDays: data.localMetrics.consistencyStreakDays,
          },
          peer: {
            userId: peerId,
            displayName: resolvedName,
            comparisonOptIn: false,
            workoutsLast30Days: peerWorkoutPosts.length,
            weeklyVolumeKg: Math.round(peerVolume * 10) / 10,
            prCount: peerPrs,
            consistencyStreakDays: peerWorkoutPosts.length > 0 ? 1 : 0,
          },
          blockedIds: data.blockedIds,
        });
        setComparisonResult(result);
        setComparisonError(null);
      } catch (error) {
        setComparisonResult(null);
        if (
          error instanceof DomainError &&
          (error.code === 'USER_BLOCKED' ||
            error.code === 'SOCIAL_PRIVACY_DENIED')
        ) {
          setComparisonError(error.code);
        } else {
          setComparisonError('SOCIAL_PRIVACY_DENIED');
        }
      }
    },
    [locale, selectedPeerId, social, socialQuery.data],
  );

  const handleToggleOwnComparisonOptIn = useCallback(async () => {
    const data = socialQuery.data;
    if (!data || comparisonOptInBusy) return;
    setComparisonOptInError(null);
    setComparisonOptInBusy(true);
    try {
      await handleSavePrivacy({
        comparisonOptIn: !data.privacySettings.comparisonOptIn,
      });
    } catch {
      setComparisonOptInError(
        tSocialSharing(locale, 'socialSharing.comparison.optInError'),
      );
    } finally {
      setComparisonOptInBusy(false);
    }
  }, [comparisonOptInBusy, handleSavePrivacy, locale, socialQuery.data]);

  const handleMarkNotificationRead = useCallback(
    async (notificationId: string) => {
      await social.notifications.markRead(notificationId);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleMarkAllNotificationsRead = useCallback(async () => {
    await social.notifications.markAllRead();
    await invalidateSocial();
  }, [invalidateSocial, social]);

  const handleSaveNotificationPrefs = useCallback(
    async (patch: NotificationPreferencesPatch) => {
      await social.notifications.savePreferences(patch);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const leaderboard = useMemo(() => {
    const data = socialQuery.data;
    const localMetrics = data?.localMetrics;
    return social.leaderboards.buildLeaderboard({
      metric: leaderboardMetric,
      scope: leaderboardScope,
      viewerId: social.ownerId,
      blockedIds: data?.blockedIds ?? [],
      participants: [
        {
          userId: social.ownerId,
          displayName:
            data?.ownerDisplayName ?? (locale === 'fr' ? 'Vous' : 'You'),
          leaderboardOptIn: data?.privacySettings.leaderboardOptIn ?? false,
          isFriend: true,
          workoutCount: localMetrics?.workoutCount ?? 0,
          totalVolumeKg: localMetrics?.totalVolumeKg ?? 0,
          loggingStreak: localMetrics?.loggingStreak ?? 0,
          bestE1rmKg: localMetrics?.bestE1rmKg ?? 0,
        },
      ],
    });
  }, [leaderboardMetric, leaderboardScope, locale, social, socialQuery.data]);

  const ownInviteCode = useMemo(
    () =>
      encodeSocialInviteCode({
        userId: social.ownerId,
        displayName:
          socialQuery.data?.ownerDisplayName ??
          (locale === 'fr' ? 'Vous' : 'You'),
        username: socialQuery.data?.ownerUsername,
      }),
    [locale, social.ownerId, socialQuery.data],
  );

  const handleCopyOwnInviteLink = useCallback(async () => {
    setInviteCopyFeedback(null);
    const inviteUrl = `https://orbit.gymtrack.app/invite/${ownInviteCode}`;
    try {
      if (typeof Share?.share === 'function') {
        await Share.share({
          title: tSocialFeed(locale, 'socialFeed.directory.myInviteTitle'),
          message: inviteUrl,
        });
      }
      setInviteCopyFeedback(
        tSocialFeed(locale, 'socialFeed.directory.inviteCopied'),
      );
    } catch {
      setInviteCopyFeedback(
        tSocialFeed(locale, 'socialFeed.directory.inviteCopyError'),
      );
    }
  }, [locale, ownInviteCode]);

  const fromBell = initialSubTab === 'NOTIFICATIONS';
  const backToInbox = fromBell && subTab !== 'NOTIFICATIONS' && (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('socialSubNotifications')}
      onPress={() => setSubTab('NOTIFICATIONS')}
      style={{
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        alignSelf: 'flex-start',
      }}
    >
      <Icon name="arrow-left" size={20} color={theme.accent} />
      <Text style={{ color: theme.accent, fontWeight: '600' }}>
        {t('socialSubNotifications')}
      </Text>
    </Pressable>
  );
  const data = socialQuery.data;
  if (!data) {
    return (
      <View style={{ gap: 16 }}>
        {fromBell &&
          (backToInbox || (
            <NotificationsHeader locale={locale} onBack={onBack} />
          ))}
        {socialQuery.isPending ? (
          <Label muted>{t('loading')}</Label>
        ) : (
          <Button
            title={t('retry')}
            onPress={() => void socialQuery.refetch()}
          />
        )}
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      {backToInbox}
      {!fromBell && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, alignItems: 'center' }}
        >
          {(
            [
              { key: 'FEED', label: t('socialSubFeed') },
              { key: 'GROUPS', label: t('socialSubGroups') },
              { key: 'SHARING', label: t('socialSubSharing') },
              { key: 'LEADERBOARDS', label: t('socialSubLeaderboards') },
              {
                key: 'NOTIFICATIONS',
                label:
                  data.unreadCount > 0
                    ? `${t('socialSubNotifications')} (${data.unreadCount})`
                    : t('socialSubNotifications'),
              },
              { key: 'SOCIAL_PROFILE', label: t('socialSubProfile') },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.key}
              title={tab.label}
              selected={subTab === tab.key}
              secondary={subTab !== tab.key}
              onPress={() => setSubTab(tab.key)}
            />
          ))}
        </ScrollView>
      )}

      {subTab === 'FEED' && (
        <SocialFeedView
          locale={locale}
          viewerId={social.ownerId}
          scope={feedScope}
          items={data.feedItems}
          authorNames={data.authorNames}
          commentsByTarget={data.commentsByTarget}
          shareableWorkouts={data.shareableWorkouts}
          isLocalMode={isLocalMode}
          onChangeScope={setFeedScope}
          onCreatePost={handleCreatePost}
          onPublishWorkout={handlePublishWorkout}
          onToggleLike={handleToggleLike}
          onAddComment={handleAddComment}
          onDeletePost={handleDeletePost}
          onOpenReport={(target) => setReportTarget(target)}
        />
      )}

      {isLocalMode && (subTab === 'GROUPS' || subTab === 'SOCIAL_PROFILE') ? (
        <View
          testID="social-local-mode-banner"
          accessibilityRole="alert"
          style={[
            styles.localModeBanner,
            { backgroundColor: theme.iconSurface, borderColor: theme.iconEdge },
          ]}
        >
          <Text style={[styles.localModeTitle, { color: theme.accent }]}>
            {tSocialFeed(locale, 'socialFeed.localMode.title')}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 13 }}>
            {tSocialFeed(locale, 'socialFeed.localMode.body')}
          </Text>
        </View>
      ) : null}

      {subTab === 'GROUPS' &&
        (data.activeGroupDetail ? (
          <GroupDetailView
            locale={locale}
            group={data.activeGroupDetail.group}
            currentUserId={social.ownerId}
            membership={data.activeGroupDetail.membership ?? null}
            members={data.activeGroupDetail.members}
            approvedPosts={data.activeGroupDetail.approvedPosts}
            pendingPosts={data.activeGroupDetail.pendingPosts}
            commentsByPostId={data.activeGroupDetail.commentsByPostId}
            authorNames={data.authorNames}
            onBack={() => setSelectedGroupId(null)}
            onJoinGroup={handleJoinGroup}
            onLeaveGroup={handleLeaveGroup}
            onCreatePost={handleCreateGroupPost}
            onModeratePost={handleModerateGroupPost}
            onAddComment={handleAddGroupComment}
            onApproveMember={handleApproveGroupMember}
            onBanMember={handleBanGroupMember}
            onDeleteGroup={handleDeleteGroup}
          />
        ) : (
          <GroupsView
            locale={locale}
            groups={data.groupSummaries}
            onCreateGroup={handleCreateGroup}
            onJoinGroup={handleJoinGroup}
            onLeaveGroup={handleLeaveGroup}
            onSelectGroup={(id) => setSelectedGroupId(id)}
          />
        ))}

      {subTab === 'SHARING' && (
        <View style={{ gap: 12 }}>
          <DiarySharingView
            locale={locale}
            permissions={data.permissions}
            shareLinks={data.shareLinks}
            lastCreatedToken={lastCreatedToken}
            portableSnapshotCode={lastCreatedToken?.portableCode ?? null}
            isLocalMode={isLocalMode}
            onCreatePermission={handleCreatePermission}
            onRevokePermission={handleRevokePermission}
            onCreateLink={handleCreateShareLink}
            onRevokeLink={handleRevokeShareLink}
          />
          <Card>
            <Label large>
              {tUiPolish(locale, 'uiPolish.social.shareLookup.title')}
            </Label>
            <Label muted>
              {tUiPolish(locale, 'uiPolish.social.shareLookup.subtitle')}
            </Label>
            {lastCreatedToken ? (
              <Row>
                <Button
                  title={tUiPolish(
                    locale,
                    'uiPolish.social.shareLookup.useLastToken',
                  )}
                  secondary
                  onPress={() => {
                    setShareLookupToken(lastCreatedToken.rawToken);
                    setShareLookupValidationError(null);
                  }}
                />
                {lastCreatedToken.portableCode ? (
                  <Button
                    testID="use-portable-diary-snapshot"
                    title={tSocialSharing(
                      locale,
                      'socialSharing.links.usePortableCode',
                    )}
                    secondary
                    onPress={() => {
                      setShareLookupToken(lastCreatedToken.portableCode ?? '');
                      setShareLookupValidationError(null);
                    }}
                  />
                ) : null}
              </Row>
            ) : null}
            <Field
              label={tUiPolish(
                locale,
                'uiPolish.social.shareLookup.tokenLabel',
              )}
              placeholder={tUiPolish(
                locale,
                'uiPolish.social.shareLookup.tokenPlaceholder',
              )}
              value={shareLookupToken}
              onChangeText={(next) => {
                setShareLookupToken(next);
                setShareLookupValidationError(null);
              }}
            />
            <Field
              label={tUiPolish(locale, 'uiPolish.social.shareLookup.dateLabel')}
              value={shareLookupDate}
              onChangeText={(next) => {
                setShareLookupDate(next);
                setShareLookupValidationError(null);
              }}
            />
            {shareLookupValidationError ? (
              <Text
                accessibilityRole="alert"
                style={{ color: theme.danger, fontSize: 13 }}
              >
                {shareLookupValidationError}
              </Text>
            ) : null}
            <Button
              title={
                shareLookupLoading
                  ? tUiPolish(locale, 'uiPolish.social.shareLookup.loading')
                  : tUiPolish(locale, 'uiPolish.social.shareLookup.loadButton')
              }
              disabled={shareLookupLoading}
              onPress={() => {
                void handleLookupSharedDiary();
              }}
            />
          </Card>
          {sharedDiary || sharedDiaryError ? (
            <FriendDiaryViewer
              locale={locale}
              friendDisplayName={
                sharedDiaryOwnerName ?? (locale === 'fr' ? 'Ami' : 'Friend')
              }
              sharedDiary={sharedDiary}
              errorCode={sharedDiaryError}
              targetDate={resolvedShareTargetDate}
              onCopyMeal={handleCopySharedMeal}
            />
          ) : null}
        </View>
      )}

      {subTab === 'LEADERBOARDS' && (
        <View style={{ gap: 12 }}>
          <LeaderboardsView
            locale={locale}
            leaderboard={leaderboard}
            viewerOptedIn={data.privacySettings.leaderboardOptIn}
            isLocalMode={isLocalMode}
            onChangeScope={setLeaderboardScope}
            onChangeMetric={setLeaderboardMetric}
            onToggleOptIn={(next) =>
              handleSavePrivacy({ leaderboardOptIn: next })
            }
          />
          <Card>
            <Label large>
              {tUiPolish(locale, 'uiPolish.social.comparison.loaderTitle')}
            </Label>
            <Label muted>
              {tUiPolish(locale, 'uiPolish.social.comparison.loaderSubtitle')}
            </Label>
            {!data.privacySettings.comparisonOptIn ? (
              <Label muted>
                {tSocialSharing(
                  locale,
                  'socialSharing.comparison.viewerOptInOff',
                )}
              </Label>
            ) : null}
            <Row>
              <Button
                testID="comparison-own-opt-in-toggle"
                title={
                  data.privacySettings.comparisonOptIn
                    ? tSocialSharing(
                        locale,
                        'socialSharing.comparison.disableOwnOptIn',
                      )
                    : tSocialSharing(
                        locale,
                        'socialSharing.comparison.enableOwnOptIn',
                      )
                }
                secondary={data.privacySettings.comparisonOptIn}
                selected={data.privacySettings.comparisonOptIn}
                disabled={comparisonOptInBusy}
                onPress={() => {
                  void handleToggleOwnComparisonOptIn();
                }}
              />
            </Row>
            {comparisonOptInError ? (
              <Text
                accessibilityRole="alert"
                style={{ color: theme.danger, fontSize: 13 }}
              >
                {comparisonOptInError}
              </Text>
            ) : null}
            {data.following.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Label muted>
                  {tSocialSharing(
                    locale,
                    'socialSharing.comparison.selectFriendHint',
                  )}
                </Label>
                <Row>
                  {data.following.map((follow) => {
                    const label =
                      data.authorNames[follow.followeeId] ??
                      tSocialFeed(locale, 'socialFeed.author.fallback');
                    const selected = selectedPeerId === follow.followeeId;
                    return (
                      <Button
                        key={follow.id}
                        testID={`comparison-peer-${follow.followeeId}`}
                        title={label}
                        selected={selected}
                        secondary={!selected}
                        onPress={() => {
                          setSelectedPeerId(follow.followeeId);
                          handleLoadComparison(follow.followeeId);
                        }}
                      />
                    );
                  })}
                </Row>
              </View>
            ) : null}
            <Label muted>
              {tSocialSharing(
                locale,
                'socialSharing.comparison.noOptedInFriends',
              )}
            </Label>
          </Card>
          {comparisonResult || comparisonError ? (
            <UserComparisonView
              locale={locale}
              comparison={comparisonResult}
              errorCode={comparisonError}
            />
          ) : null}
        </View>
      )}

      {subTab === 'NOTIFICATIONS' && data.notificationPrefs && (
        <NotificationsView
          locale={locale}
          onBack={fromBell ? onBack : undefined}
          notifications={data.notifications}
          preferences={data.notificationPrefs}
          unreadCount={data.unreadCount}
          onMarkRead={handleMarkNotificationRead}
          onMarkAllRead={handleMarkAllNotificationsRead}
          onSavePreferences={handleSaveNotificationPrefs}
          onOpenNotification={async (notification) => {
            if (onOpenNotification) {
              await onOpenNotification(notification);
              return;
            }
            const target = resolveNotificationTarget(notification);
            if (target.kind === 'SOCIAL_TAB') {
              if (target.groupId) {
                setSelectedGroupId(target.groupId);
              }
              setSubTab(target.subTab);
              return;
            }
            if (onNavigateRoute) {
              onNavigateRoute(target);
              return;
            }
            await navigateToAppRoute(target);
          }}
        />
      )}

      {subTab === 'SOCIAL_PROFILE' && (
        <View style={{ gap: 12 }}>
          {inspectedUserId ? (
            <View style={{ gap: 12 }}>
              <Row>
                <Button
                  testID="back-to-own-social-profile"
                  title={tSocialFeed(
                    locale,
                    'socialFeed.directory.backToOwnProfile',
                  )}
                  secondary
                  onPress={() => setInspectedUserId(null)}
                />
              </Row>
              <SocialProfileView
                locale={locale}
                profile={{
                  userId: inspectedUserId,
                  displayName:
                    data.authorNames[inspectedUserId] ??
                    tSocialFeed(locale, 'socialFeed.author.fallback'),
                  username: data.knownUsers.find(
                    (u) => u.userId === inspectedUserId,
                  )?.username,
                  followingCount: 0,
                  followerCount: data.following.some(
                    (f) => f.followeeId === inspectedUserId,
                  )
                    ? 1
                    : 0,
                }}
                isOwnProfile={false}
                isFollowing={data.following.some(
                  (f) => f.followeeId === inspectedUserId,
                )}
                isBlocked={data.blockedIds.includes(inspectedUserId)}
                isSubmitting={directoryBusy}
                onFollow={() => handleFollowMember(inspectedUserId)}
                onUnfollow={() => handleUnfollowMember(inspectedUserId)}
                onBlock={() => handleBlockMember(inspectedUserId)}
                onUnblock={() => handleUnblockMember(inspectedUserId)}
                onReport={() =>
                  setReportTarget({
                    targetType: 'USER',
                    targetId: inspectedUserId,
                    targetOwnerId: inspectedUserId,
                  })
                }
              />
            </View>
          ) : (
            <SocialProfileView
              locale={locale}
              profile={{
                userId: social.ownerId,
                displayName: data.ownerDisplayName,
                username: data.ownerUsername,
                followingCount: data.following.length,
                followerCount: data.followers.length,
              }}
              isOwnProfile
              privacySettings={data.privacySettings}
              onSavePrivacySettings={handleSavePrivacy}
            />
          )}

          <Card>
            <Label large>
              {tSocialFeed(locale, 'socialFeed.directory.title')}
            </Label>
            <Label muted>
              {tSocialFeed(locale, 'socialFeed.directory.subtitle')}
            </Label>

            <View
              testID="own-invite-code-box"
              style={[
                styles.inviteBox,
                { backgroundColor: theme.raised, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.localModeTitle, { color: theme.text }]}>
                {tSocialFeed(locale, 'socialFeed.directory.myInviteTitle')}
              </Text>
              <Text style={{ color: theme.muted, fontSize: 13 }}>
                {tSocialFeed(locale, 'socialFeed.directory.myInviteHint')}
              </Text>
              <Text
                testID="own-invite-code-value"
                style={{ color: theme.accent, fontSize: 12, fontWeight: '600' }}
              >
                {ownInviteCode}
              </Text>
              <Row>
                <Button
                  testID="copy-own-invite-link"
                  secondary
                  title={tSocialFeed(
                    locale,
                    'socialFeed.directory.copyInviteAction',
                  )}
                  onPress={() => {
                    void handleCopyOwnInviteLink();
                  }}
                />
              </Row>
              {inviteCopyFeedback ? (
                <Text
                  accessibilityRole="alert"
                  style={{
                    color: theme.accent,
                    fontSize: 13,
                    fontWeight: '600',
                  }}
                >
                  {inviteCopyFeedback}
                </Text>
              ) : null}
            </View>

            <Field
              label={tSocialFeed(locale, 'socialFeed.directory.searchLabel')}
              placeholder={tSocialFeed(
                locale,
                'socialFeed.directory.searchPlaceholder',
              )}
              value={memberQuery}
              onChangeText={(next) => {
                setMemberQuery(next);
                setDirectoryError(null);
                setDirectorySuccess(null);
              }}
            />
            <Field
              label={tSocialFeed(locale, 'socialFeed.directory.aliasLabel')}
              placeholder={tSocialFeed(
                locale,
                'socialFeed.directory.aliasPlaceholder',
              )}
              value={memberAlias}
              onChangeText={setMemberAlias}
            />

            {data.knownUsers.length > 0 ? (
              <Row>
                {data.knownUsers
                  .filter((user) => {
                    const q = memberQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      user.displayName.toLowerCase().includes(q) ||
                      (user.username?.toLowerCase().includes(q) ?? false) ||
                      user.userId.toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 6)
                  .map((user) => (
                    <Button
                      key={user.userId}
                      testID={`directory-pick-${user.userId}`}
                      title={
                        user.username
                          ? `${user.displayName} (@${user.username})`
                          : user.displayName
                      }
                      secondary
                      onPress={() => {
                        setMemberQuery(
                          user.username
                            ? `@${user.username}`
                            : user.displayName,
                        );
                        setDirectoryError(null);
                      }}
                    />
                  ))}
              </Row>
            ) : null}

            {directoryError ? (
              <Text
                accessibilityRole="alert"
                style={{ color: theme.danger, fontSize: 13, fontWeight: '600' }}
              >
                {directoryError}
              </Text>
            ) : null}
            {directorySuccess ? (
              <Text
                accessibilityRole="alert"
                style={{ color: theme.accent, fontSize: 13, fontWeight: '600' }}
              >
                {directorySuccess}
              </Text>
            ) : null}

            <Row>
              <Button
                testID="directory-follow-submit"
                title={tSocialFeed(locale, 'socialFeed.directory.followAction')}
                disabled={directoryBusy}
                onPress={() => {
                  const target = resolveDirectoryTarget(
                    memberQuery,
                    data.knownUsers,
                  );
                  if (!target) {
                    setDirectoryError(
                      tSocialFeed(locale, 'socialFeed.directory.invalidTarget'),
                    );
                    return;
                  }
                  void handleFollowMember(target.userId, target.alias);
                }}
              />
              <Button
                testID="directory-block-submit"
                title={tSocialFeed(locale, 'socialFeed.directory.blockAction')}
                secondary
                disabled={directoryBusy}
                onPress={() => {
                  const target = resolveDirectoryTarget(
                    memberQuery,
                    data.knownUsers,
                  );
                  if (!target) {
                    setDirectoryError(
                      tSocialFeed(locale, 'socialFeed.directory.invalidTarget'),
                    );
                    return;
                  }
                  void handleBlockMember(target.userId, target.alias);
                }}
              />
            </Row>

            <Label muted>
              {tSocialFeed(locale, 'socialFeed.directory.followingTitle', {
                count: data.following.length,
              })}
            </Label>
            {data.following.length === 0 ? (
              <Label muted>
                {tSocialFeed(locale, 'socialFeed.directory.followingEmpty')}
              </Label>
            ) : (
              data.following.map((follow) => {
                const name =
                  data.authorNames[follow.followeeId] ??
                  tSocialFeed(locale, 'socialFeed.author.fallback');
                const isConfirmingBlock =
                  pendingBlockUserId === follow.followeeId;
                return (
                  <View
                    key={follow.id}
                    style={[styles.memberRow, inset(theme)]}
                  >
                    <Label>{name}</Label>
                    <Row>
                      <Pressable
                        testID={`inspect-member-${follow.followeeId}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${tSocialFeed(locale, 'socialFeed.directory.inspectAction')} · ${name}`}
                        onPress={() => setInspectedUserId(follow.followeeId)}
                        style={({ pressed }) => [
                          styles.inlineBtn,
                          {
                            backgroundColor: theme.surface,
                            opacity: pressed ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.inlineBtnText, { color: theme.text }]}
                        >
                          {tSocialFeed(
                            locale,
                            'socialFeed.directory.inspectAction',
                          )}
                        </Text>
                      </Pressable>
                      <Pressable
                        testID={`unfollow-member-${follow.followeeId}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${tSocialFeed(locale, 'socialFeed.directory.unfollowAction')} · ${name}`}
                        disabled={directoryBusy}
                        onPress={() => {
                          void handleUnfollowMember(follow.followeeId);
                        }}
                        style={({ pressed }) => [
                          styles.inlineBtn,
                          {
                            backgroundColor: theme.surface,
                            opacity: directoryBusy ? 0.45 : pressed ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.inlineBtnText, { color: theme.text }]}
                        >
                          {tSocialFeed(
                            locale,
                            'socialFeed.directory.unfollowAction',
                          )}
                        </Text>
                      </Pressable>
                      {!isConfirmingBlock ? (
                        <Pressable
                          testID={`block-member-${follow.followeeId}`}
                          accessibilityRole="button"
                          accessibilityLabel={`${tSocialFeed(locale, 'socialFeed.directory.blockAction')} · ${name}`}
                          disabled={directoryBusy}
                          onPress={() =>
                            setPendingBlockUserId(follow.followeeId)
                          }
                          style={({ pressed }) => [
                            styles.inlineBtn,
                            {
                              backgroundColor: theme.surface,
                              opacity: directoryBusy ? 0.45 : pressed ? 0.7 : 1,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.inlineBtnText,
                              { color: theme.danger },
                            ]}
                          >
                            {tSocialFeed(
                              locale,
                              'socialFeed.directory.blockAction',
                            )}
                          </Text>
                        </Pressable>
                      ) : null}
                    </Row>
                    {isConfirmingBlock ? (
                      <Row>
                        <Button
                          testID={`confirm-block-member-${follow.followeeId}`}
                          title={tSocialFeed(
                            locale,
                            'socialFeed.profile.blockConfirm',
                          )}
                          disabled={directoryBusy}
                          onPress={() => {
                            void handleBlockMember(follow.followeeId);
                          }}
                        />
                        <Button
                          title={tSocialFeed(
                            locale,
                            'socialFeed.profile.blockCancel',
                          )}
                          secondary
                          disabled={directoryBusy}
                          onPress={() => setPendingBlockUserId(null)}
                        />
                      </Row>
                    ) : null}
                  </View>
                );
              })
            )}

            {data.blocks.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Label muted>
                  {tSocialFeed(locale, 'socialFeed.directory.blockedTitle', {
                    count: data.blocks.length,
                  })}
                </Label>
                {data.blocks.map((block) => {
                  const name =
                    data.authorNames[block.blockedId] ??
                    tSocialFeed(locale, 'socialFeed.author.fallback');
                  return (
                    <View
                      key={block.id}
                      style={[styles.memberRow, inset(theme)]}
                    >
                      <Label>{name}</Label>
                      <Pressable
                        testID={`unblock-member-${block.blockedId}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${tSocialFeed(locale, 'socialFeed.directory.unblockAction')} · ${name}`}
                        disabled={directoryBusy}
                        onPress={() => {
                          void handleUnblockMember(block.blockedId);
                        }}
                        style={({ pressed }) => [
                          styles.inlineBtn,
                          {
                            backgroundColor: theme.surface,
                            opacity: directoryBusy ? 0.45 : pressed ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.inlineBtnText, { color: theme.text }]}
                        >
                          {tSocialFeed(
                            locale,
                            'socialFeed.directory.unblockAction',
                          )}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </Card>

          <FollowRequestsView
            locale={locale}
            incomingRequests={data.incomingRequests}
            outgoingRequests={data.outgoingRequests}
            userNames={data.authorNames}
            onAccept={async (requestId) => {
              await social.graph.respondToFollowRequest({
                requestId,
                action: 'ACCEPTED',
              });
              await invalidateSocial();
            }}
            onDecline={async (requestId) => {
              await social.graph.respondToFollowRequest({
                requestId,
                action: 'DECLINED',
              });
              await invalidateSocial();
            }}
            onCancel={async (requestId) => {
              await social.graph.respondToFollowRequest({
                requestId,
                action: 'CANCELLED',
              });
              await invalidateSocial();
            }}
          />
        </View>
      )}

      {reportTarget ? (
        <ReportModal
          locale={locale}
          visible
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          targetOwnerId={reportTarget.targetOwnerId}
          onSubmit={handleSubmitReport}
          onClose={() => setReportTarget(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  localModeBanner: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    gap: 4,
  },
  localModeTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  inviteBox: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    gap: 6,
  },
  memberRow: {
    padding: 12,
    gap: 8,
  },
  inlineBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  inlineBtnText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
});
