import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupDetailView } from '../src/features/social/GroupDetailView';
import { GroupsView } from '../src/features/social/GroupsView';
import {
  formatNotificationTimestamp,
  NotificationsView,
} from '../src/features/social/NotificationsView';
import {
  BoundSocialView,
  resolveNotificationTarget,
} from '../src/features/social/ConnectedSocialView';
import { QueryClientProvider } from '@tanstack/react-query';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { setup } from './helpers/database';
import {
  groupsNotifsEn,
  groupsNotifsFr,
  tGroupsNotifs,
} from '../src/i18n/groupsNotifications';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  createDefaultNotificationPreferences,
  SOCIAL_NOTIFICATION_TYPES,
  type CommunityGroup,
  type GroupComment,
  type GroupMember,
  type GroupPost,
  type SocialNotification,
} from '../src/types/social';

vi.mock('react-native', () => ({
  Share: { share: vi.fn() },
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (value: unknown) => value },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEWS');
  },
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((node) => String(node.type) === type);

const findPressable = (label: string) =>
  nodes('Pressable').find((node) => node.props.accessibilityLabel === label);

const findInput = (label: string) =>
  nodes('TextInput').find((node) => node.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((node) => renderedText(node))
    .join('\n');

async function tap(label: string) {
  const btn = findPressable(label);
  expect(btn, `Missing pressable "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeInto(label: string, value: string) {
  const input = findInput(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_ID = '22222222-2222-4222-8222-222222222222';
const PENDING_USER_ID = '33333333-3333-4333-8333-333333333333';

const PUBLIC_GROUP: CommunityGroup = {
  id: '44444444-4444-4444-8444-444444444441',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T08:00:00.000Z',
  updatedAt: '2026-09-05T08:00:00.000Z',
  name: 'Powerlifting Lab',
  slug: 'powerlifting-lab',
  description: 'Form checks and strength blocks.',
  visibility: 'PUBLIC',
  requiresPostModeration: true,
  createdBy: OWNER_ID,
  archived: false,
  deletedAt: null,
};

const PRIVATE_GROUP: CommunityGroup = {
  id: '44444444-4444-4444-8444-444444444442',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T09:00:00.000Z',
  updatedAt: '2026-09-05T09:00:00.000Z',
  name: 'Marathon Prep',
  slug: 'marathon-prep',
  description: 'Structured endurance coaching.',
  visibility: 'PRIVATE',
  requiresPostModeration: false,
  createdBy: OWNER_ID,
  archived: false,
  deletedAt: null,
};

const OWNER_MEMBERSHIP: GroupMember = {
  id: '55555555-5555-4555-8555-555555555551',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T08:00:00.000Z',
  updatedAt: '2026-09-05T08:00:00.000Z',
  groupId: PUBLIC_GROUP.id,
  userId: OWNER_ID,
  role: 'OWNER',
  status: 'ACTIVE',
  joinedAt: '2026-09-05T08:00:00.000Z',
  deletedAt: null,
};

const REGULAR_MEMBERSHIP: GroupMember = {
  id: '55555555-5555-4555-8555-555555555552',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T08:10:00.000Z',
  updatedAt: '2026-09-05T08:10:00.000Z',
  groupId: PUBLIC_GROUP.id,
  userId: MEMBER_ID,
  role: 'MEMBER',
  status: 'ACTIVE',
  joinedAt: '2026-09-05T08:10:00.000Z',
  deletedAt: null,
};

const PENDING_MEMBERSHIP: GroupMember = {
  id: '55555555-5555-4555-8555-555555555553',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T08:20:00.000Z',
  updatedAt: '2026-09-05T08:20:00.000Z',
  groupId: PUBLIC_GROUP.id,
  userId: PENDING_USER_ID,
  role: 'MEMBER',
  status: 'PENDING',
  joinedAt: '2026-09-05T08:20:00.000Z',
  deletedAt: null,
};

const APPROVED_POST: GroupPost = {
  id: '66666666-6666-4666-8666-666666666661',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T10:00:00.000Z',
  updatedAt: '2026-09-05T10:00:00.000Z',
  groupId: PUBLIC_GROUP.id,
  authorId: MEMBER_ID,
  title: 'Squat Form Check',
  body: 'Hit 140 kg x 5 today with clean depth.',
  moderationStatus: 'APPROVED',
  moderatedBy: OWNER_ID,
  moderatedAt: '2026-09-05T10:05:00.000Z',
  deletedAt: null,
};

const PENDING_POST: GroupPost = {
  id: '66666666-6666-4666-8666-666666666662',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T11:00:00.000Z',
  updatedAt: '2026-09-05T11:00:00.000Z',
  groupId: PUBLIC_GROUP.id,
  authorId: MEMBER_ID,
  title: 'Pending Mobility Routine',
  body: 'Awaiting moderator review.',
  moderationStatus: 'PENDING_REVIEW',
  moderatedBy: null,
  moderatedAt: null,
  deletedAt: null,
};

const SAMPLE_COMMENT: GroupComment = {
  id: '77777777-7777-4777-8777-777777777771',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T10:30:00.000Z',
  updatedAt: '2026-09-05T10:30:00.000Z',
  groupId: PUBLIC_GROUP.id,
  groupPostId: APPROVED_POST.id,
  authorId: OWNER_ID,
  body: 'Solid bracing on every rep!',
  deletedAt: null,
};

const SAMPLE_NOTIFICATIONS: SocialNotification[] = [
  {
    id: '88888888-8888-4888-8888-888888888881',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: '2026-09-05T12:00:00.000Z',
    updatedAt: '2026-09-05T12:00:00.000Z',
    recipientId: OWNER_ID,
    actorId: MEMBER_ID,
    type: 'GROUP_POST_APPROVED',
    title: 'Post approved',
    body: 'Your Squat Form Check post is live.',
    readAt: null,
    deletedAt: null,
  },
  {
    id: '88888888-8888-4888-8888-888888888882',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: '2026-09-05T11:00:00.000Z',
    updatedAt: '2026-09-05T11:00:00.000Z',
    recipientId: OWNER_ID,
    actorId: null,
    type: 'STREAK_MILESTONE',
    title: '7-day streak',
    body: 'Consistency milestone reached.',
    readAt: '2026-09-05T11:15:00.000Z',
    deletedAt: null,
  },
];

describe('groupsNotifications i18n parity & messages.ts integration', () => {
  it('has 100% FR/EN parity, strict groupsNotifs.* prefix, all 14 notification types, and exact integration into messages.ts', () => {
    const frKeys = Object.keys(
      groupsNotifsFr,
    ).sort() as (keyof typeof groupsNotifsFr)[];
    const enKeys = Object.keys(groupsNotifsEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(70);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;
    for (const key of frKeys) {
      expect(key.startsWith('groupsNotifs.')).toBe(true);
      expect(groupsNotifsFr[key].trim().length).toBeGreaterThan(0);
      expect(groupsNotifsEn[key].trim().length).toBeGreaterThan(0);
      expect(baseFrMap[key]).toBe(groupsNotifsFr[key]);
      expect(baseEnMap[key]).toBe(groupsNotifsEn[key]);
    }

    for (const type of SOCIAL_NOTIFICATION_TYPES) {
      const key = `groupsNotifs.notifications.type.${type}` as const;
      expect(tGroupsNotifs('en', key).length).toBeGreaterThan(0);
      expect(tGroupsNotifs('fr', key).length).toBeGreaterThan(0);
    }
  });
});

describe('GroupsView', () => {
  it('filters groups, validates and submits group creation with moderation toggle, and triggers join/open callbacks', async () => {
    const onCreateGroup = vi.fn();
    const onJoinGroup = vi.fn();
    const onSelectGroup = vi.fn();

    await mount(
      <GroupsView
        locale="en"
        groups={[
          {
            group: PUBLIC_GROUP,
            membership: OWNER_MEMBERSHIP,
            memberCount: 12,
          },
          { group: PRIVATE_GROUP, membership: null, memberCount: 5 },
        ]}
        onCreateGroup={onCreateGroup}
        onJoinGroup={onJoinGroup}
        onSelectGroup={onSelectGroup}
      />,
    );

    expect(allText()).toContain('Powerlifting Lab');
    expect(allText()).toContain('Marathon Prep');

    // Filter to PRIVATE only
    await tap(tGroupsNotifs('en', 'groupsNotifs.groups.filter.PRIVATE'));
    expect(allText()).not.toContain('Powerlifting Lab');
    expect(allText()).toContain('Marathon Prep');

    // Clean visible button labels without concatenated group names
    expect(allText()).not.toContain('Open · Marathon Prep');
    expect(allText()).not.toContain('Request to join · Marathon Prep');

    // Request to join private group
    await tap('Request to join · Marathon Prep');
    expect(onJoinGroup).toHaveBeenCalledWith(PRIVATE_GROUP.id);

    // Open group
    await tap('Open · Marathon Prep');
    expect(onSelectGroup).toHaveBeenCalledWith(PRIVATE_GROUP.id);

    // Open create form, verify empty name validation, then create moderated private group
    await tap(tGroupsNotifs('en', 'groupsNotifs.groups.createToggle'));
    await tap(tGroupsNotifs('en', 'groupsNotifs.groups.createSubmit'));
    expect(onCreateGroup).not.toHaveBeenCalled();
    expect(allText()).toContain(
      tGroupsNotifs('en', 'groupsNotifs.groups.invalidName'),
    );

    await typeInto(
      tGroupsNotifs('en', 'groupsNotifs.groups.nameLabel'),
      'Kettlebell Club',
    );
    await typeInto(
      tGroupsNotifs('en', 'groupsNotifs.groups.descriptionLabel'),
      'Swings and Turkish get-ups',
    );
    await tap(tGroupsNotifs('en', 'groupsNotifs.groups.moderationToggle'));
    await tap(tGroupsNotifs('en', 'groupsNotifs.groups.createSubmit'));

    expect(onCreateGroup).toHaveBeenCalledWith({
      name: 'Kettlebell Club',
      description: 'Swings and Turkish get-ups',
      visibility: 'PUBLIC',
      requiresPostModeration: true,
    });
  });

  it('catches async failures cleanly and shows visible error alerts', async () => {
    const onJoinGroup = vi.fn().mockRejectedValueOnce(new Error('JOIN_FAILED'));
    const onCreateGroup = vi
      .fn()
      .mockRejectedValueOnce(new Error('CREATE_FAILED'));

    await mount(
      <GroupsView
        locale="en"
        groups={[{ group: PRIVATE_GROUP, membership: null, memberCount: 5 }]}
        onCreateGroup={onCreateGroup}
        onJoinGroup={onJoinGroup}
        onSelectGroup={vi.fn()}
      />,
    );

    await tap('Request to join · Marathon Prep');
    expect(allText()).toContain(
      tGroupsNotifs('en', 'groupsNotifs.groups.actionError'),
    );

    await tap(tGroupsNotifs('en', 'groupsNotifs.groups.createToggle'));
    await typeInto(
      tGroupsNotifs('en', 'groupsNotifs.groups.nameLabel'),
      'Fail Group',
    );
    await tap(tGroupsNotifs('en', 'groupsNotifs.groups.createSubmit'));
    expect(allText()).toContain(
      tGroupsNotifs('en', 'groupsNotifs.groups.createError'),
    );
  });
});

describe('GroupDetailView', () => {
  it('shows moderator approval queue with Approve/Reject/Remove and pending member approval for OWNER/MODERATOR', async () => {
    const onModeratePost = vi.fn();
    const onApproveMember = vi.fn();
    const onCreatePost = vi.fn();
    const onAddComment = vi.fn();

    await mount(
      <GroupDetailView
        locale="en"
        group={PUBLIC_GROUP}
        currentUserId={OWNER_ID}
        membership={OWNER_MEMBERSHIP}
        members={[OWNER_MEMBERSHIP, REGULAR_MEMBERSHIP, PENDING_MEMBERSHIP]}
        approvedPosts={[APPROVED_POST]}
        pendingPosts={[PENDING_POST]}
        commentsByPostId={{ [APPROVED_POST.id]: [SAMPLE_COMMENT] }}
        authorNames={{
          [OWNER_ID]: 'Coach Sam',
          [MEMBER_ID]: 'Alex',
          [PENDING_USER_ID]: 'Jordan',
        }}
        onCreatePost={onCreatePost}
        onModeratePost={onModeratePost}
        onAddComment={onAddComment}
        onApproveMember={onApproveMember}
      />,
    );

    expect(allText()).toContain('Moderation queue (1)');
    expect(allText()).toContain('Pending Mobility Routine');
    expect(allText()).toContain('Squat Form Check');
    expect(allText()).toContain('Solid bracing on every rep!');

    await tap('Approve · Pending Mobility Routine');
    expect(onModeratePost).toHaveBeenCalledWith({
      groupPostId: PENDING_POST.id,
      decision: 'APPROVED',
    });

    await tap('Reject · Pending Mobility Routine');
    expect(onModeratePost).toHaveBeenCalledWith({
      groupPostId: PENDING_POST.id,
      decision: 'REJECTED',
    });

    await tap('Remove · Squat Form Check');
    expect(onModeratePost).toHaveBeenCalledWith({
      groupPostId: APPROVED_POST.id,
      decision: 'REMOVED',
    });

    await tap('Approve member · Jordan');
    expect(onApproveMember).toHaveBeenCalledWith(PENDING_USER_ID);
  });

  it('requires two-step confirmation before deleting group or banning member and catches async errors', async () => {
    const onBanMember = vi
      .fn()
      .mockRejectedValueOnce(new Error('BAN_FAILED'))
      .mockResolvedValueOnce(undefined);
    const onDeleteGroup = vi.fn();

    await mount(
      <GroupDetailView
        locale="en"
        group={PUBLIC_GROUP}
        currentUserId={OWNER_ID}
        membership={OWNER_MEMBERSHIP}
        members={[OWNER_MEMBERSHIP, REGULAR_MEMBERSHIP]}
        approvedPosts={[]}
        authorNames={{ [OWNER_ID]: 'Coach Sam', [MEMBER_ID]: 'Alex' }}
        onCreatePost={vi.fn()}
        onBanMember={onBanMember}
        onDeleteGroup={onDeleteGroup}
      />,
    );

    // Visible labels are clean (no concatenated member name)
    expect(allText()).not.toContain('Ban · Alex');

    // Step 1: Ban member -> does not execute until confirmed
    await tap('Ban · Alex');
    expect(onBanMember).not.toHaveBeenCalled();
    expect(allText()).toContain('Ban Alex from this group?');

    // Cancel aborts ban
    const cancelBanBtn = nodes('Pressable').find(
      (n) => n.props.testID === `group-ban-cancel-${MEMBER_ID}`,
    );
    expect(cancelBanBtn).toBeDefined();
    await act(async () => {
      await cancelBanBtn!.props.onPress();
    });
    expect(onBanMember).not.toHaveBeenCalled();

    // Confirm ban -> first rejection shows alert, retry succeeds
    await tap('Ban · Alex');
    const confirmBanBtn = nodes('Pressable').find(
      (n) => n.props.testID === `group-ban-confirm-${MEMBER_ID}`,
    );
    await act(async () => {
      await confirmBanBtn!.props.onPress();
    });
    expect(onBanMember).toHaveBeenCalledTimes(1);
    expect(allText()).toContain(
      tGroupsNotifs('en', 'groupsNotifs.detail.actionError'),
    );

    await act(async () => {
      await confirmBanBtn!.props.onPress();
    });
    expect(onBanMember).toHaveBeenCalledTimes(2);
    expect(onBanMember).toHaveBeenLastCalledWith(MEMBER_ID);

    // Two-step group deletion confirmation
    await tap(tGroupsNotifs('en', 'groupsNotifs.detail.action.deleteGroup'));
    expect(onDeleteGroup).not.toHaveBeenCalled();
    await tap(tGroupsNotifs('en', 'groupsNotifs.detail.deleteGroupConfirm'));
    expect(onDeleteGroup).toHaveBeenCalledWith(PUBLIC_GROUP.id);
  });

  it('hides moderation queue from regular members while allowing posts and comments', async () => {
    const onCreatePost = vi.fn();
    const onAddComment = vi.fn();

    await mount(
      <GroupDetailView
        locale="fr"
        group={PUBLIC_GROUP}
        currentUserId={MEMBER_ID}
        membership={REGULAR_MEMBERSHIP}
        approvedPosts={[APPROVED_POST]}
        pendingPosts={[PENDING_POST]}
        commentsByPostId={{ [APPROVED_POST.id]: [SAMPLE_COMMENT] }}
        onCreatePost={onCreatePost}
        onModeratePost={vi.fn()}
        onAddComment={onAddComment}
      />,
    );

    // Moderation queue and pending posts MUST NOT render for regular members
    expect(allText()).not.toContain('File de modération');
    expect(allText()).not.toContain('Pending Mobility Routine');
    expect(allText()).toContain('Squat Form Check');

    // Submit a new group post
    await typeInto(
      tGroupsNotifs('fr', 'groupsNotifs.detail.postBodyLabel'),
      'Nouvelle séance jambes terminée.',
    );
    await tap(tGroupsNotifs('fr', 'groupsNotifs.detail.postSubmit'));
    expect(onCreatePost).toHaveBeenCalledWith({
      groupId: PUBLIC_GROUP.id,
      body: 'Nouvelle séance jambes terminée.',
    });

    // Add a comment on the approved post
    await typeInto(
      tGroupsNotifs('fr', 'groupsNotifs.detail.commentLabel', {
        post: 'Squat Form Check',
      }),
      'Bravo pour la profondeur !',
    );
    await tap('Commenter · Squat Form Check');
    expect(onAddComment).toHaveBeenCalledWith({
      groupPostId: APPROVED_POST.id,
      body: 'Bravo pour la profondeur !',
    });
  });
});

describe('NotificationsView', () => {
  it('renders unread count, Mark all read, Mute all, quiet hours, and all 14 granular notification preference toggles', async () => {
    const onMarkRead = vi.fn();
    const onMarkAllRead = vi.fn();
    const onSavePreferences = vi.fn();
    const prefs = createDefaultNotificationPreferences();

    await mount(
      <NotificationsView
        locale="en"
        notifications={SAMPLE_NOTIFICATIONS}
        preferences={prefs}
        onMarkRead={onMarkRead}
        onMarkAllRead={onMarkAllRead}
        onSavePreferences={onSavePreferences}
      />,
    );

    expect(allText()).toContain('Notification Center');
    expect(allText()).toContain('1 unread');
    expect(allText()).toContain('Post approved');
    expect(allText()).toContain('7-day streak');

    // Filter to Unread only
    await tap(tGroupsNotifs('en', 'groupsNotifs.notifications.filter.UNREAD'));
    expect(allText()).toContain('Post approved');
    expect(allText()).not.toContain('7-day streak');

    // Unread notification row is directly clickable (no giant "Mark read · Post approved" button text)
    expect(allText()).not.toContain('Mark read · Post approved');
    expect(allText()).toContain(
      tGroupsNotifs('en', 'groupsNotifs.notifications.tapToRead'),
    );
    const notifRow = nodes('Pressable').find(
      (n) =>
        n.props.testID === `notification-item-${SAMPLE_NOTIFICATIONS[0]!.id}`,
    );
    expect(notifRow).toBeDefined();
    await act(async () => {
      await notifRow!.props.onPress();
    });
    expect(onMarkRead).toHaveBeenCalledWith(SAMPLE_NOTIFICATIONS[0]!.id);

    await tap(tGroupsNotifs('en', 'groupsNotifs.notifications.markAllRead'));
    expect(onMarkAllRead).toHaveBeenCalledTimes(1);

    // Mute all toggle
    await tap(tGroupsNotifs('en', 'groupsNotifs.notifications.muteAll'));
    expect(onSavePreferences).toHaveBeenCalledWith({ muteAll: true });

    // Verify all 14 granular notification type switches exist and toggle cleanly
    expect(SOCIAL_NOTIFICATION_TYPES).toHaveLength(14);
    for (const type of SOCIAL_NOTIFICATION_TYPES) {
      const label = tGroupsNotifs(
        'en',
        `groupsNotifs.notifications.type.${type}`,
      );
      const toggle = findPressable(label);
      expect(toggle, `Missing toggle for ${type}`).toBeDefined();
      expect(toggle!.props.accessibilityRole).toBe('switch');
      expect(toggle!.props.accessibilityState.checked).toBe(true);
    }

    await tap(tGroupsNotifs('en', 'groupsNotifs.notifications.type.POST_LIKE'));
    expect(onSavePreferences).toHaveBeenCalledWith({
      enabledTypes: { POST_LIKE: false },
    });

    // Quiet hours validation & save
    await typeInto(
      tGroupsNotifs('en', 'groupsNotifs.notifications.quietStartLabel'),
      '22:00',
    );
    await typeInto(
      tGroupsNotifs('en', 'groupsNotifs.notifications.quietEndLabel'),
      '07:00',
    );
    await tap(tGroupsNotifs('en', 'groupsNotifs.notifications.quietSave'));
    expect(onSavePreferences).toHaveBeenCalledWith({
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    });
  });

  it('catches async failures in NotificationsView and shows error banner', async () => {
    const onMarkRead = vi.fn().mockRejectedValueOnce(new Error('READ_ERR'));
    const prefs = createDefaultNotificationPreferences();

    await mount(
      <NotificationsView
        locale="en"
        notifications={SAMPLE_NOTIFICATIONS}
        preferences={prefs}
        onMarkRead={onMarkRead}
        onMarkAllRead={vi.fn()}
        onSavePreferences={vi.fn()}
      />,
    );

    const notifRow = nodes('Pressable').find(
      (n) =>
        n.props.testID === `notification-item-${SAMPLE_NOTIFICATIONS[0]!.id}`,
    );
    await act(async () => {
      await notifRow!.props.onPress();
    });
    expect(allText()).toContain(
      tGroupsNotifs('en', 'groupsNotifs.notifications.actionError'),
    );
  });

  it('renders EmptyArtwork on empty GroupsView/NotificationsView and provides >= 44pt quiet-hours presets', async () => {
    await mount(
      <GroupsView
        locale="fr"
        groups={[]}
        onCreateGroup={vi.fn()}
        onJoinGroup={vi.fn()}
        onSelectGroup={vi.fn()}
      />,
    );
    expect(allText()).toContain(
      tGroupsNotifs('fr', 'groupsNotifs.groups.empty'),
    );
    expect(
      root!.root.findAll((n) => typeof n.props.xml === 'string').length,
    ).toBeGreaterThan(0);

    const onSavePreferences = vi.fn();
    await mount(
      <NotificationsView
        locale="fr"
        notifications={[]}
        preferences={createDefaultNotificationPreferences()}
        onMarkRead={vi.fn()}
        onMarkAllRead={vi.fn()}
        onSavePreferences={onSavePreferences}
      />,
    );
    expect(allText()).toContain(
      tGroupsNotifs('fr', 'groupsNotifs.notifications.empty'),
    );
    expect(
      root!.root.findAll((n) => typeof n.props.xml === 'string').length,
    ).toBeGreaterThan(0);

    const quietPreset = nodes('Pressable').find(
      (n) => n.props.testID === 'notifications-quiet-22-07',
    );
    expect(quietPreset).toBeDefined();
    expect(quietPreset!.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    await act(async () => {
      await quietPreset!.props.onPress();
    });
    await tap(tGroupsNotifs('fr', 'groupsNotifs.notifications.quietSave'));
    expect(onSavePreferences).toHaveBeenCalledWith({
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    });
  });

  it('formats timestamps in readable local time, routes notification taps to targets, and filters blockedIds in BoundSocialView (P1-18)', async () => {
    const localDate = new Date(2026, 8, 5, 18, 45, 0);
    const formattedFr = formatNotificationTimestamp(
      localDate.toISOString(),
      'fr',
    );
    expect(formattedFr).toContain('18');
    expect(formattedFr).toContain('45');
    expect(formattedFr).not.toContain('T');

    const prNotification: SocialNotification = {
      ...SAMPLE_NOTIFICATIONS[1]!,
      type: 'WORKOUT_PR_CHEER',
      title: 'Nouveau record personnel',
      body: 'Vous avez établi 1 record personnel lors de votre séance.',
      entityType: 'workouts',
      entityId: '99999999-9999-4999-8999-999999999999',
      readAt: '2026-09-05T11:15:00.000Z',
    };
    expect(resolveNotificationTarget(prNotification)).toEqual({
      kind: 'ROUTE',
      pathname: '/history',
      params: { entityId: '99999999-9999-4999-8999-999999999999' },
    });

    const onMarkRead = vi.fn();
    const onOpenNotification = vi.fn();
    await mount(
      <NotificationsView
        locale="fr"
        notifications={[SAMPLE_NOTIFICATIONS[0]!, prNotification]}
        preferences={createDefaultNotificationPreferences()}
        onMarkRead={onMarkRead}
        onMarkAllRead={vi.fn()}
        onSavePreferences={vi.fn()}
        onOpenNotification={onOpenNotification}
      />,
    );

    // Tapping an already-read notification still routes when onOpenNotification is supplied
    const readRow = nodes('Pressable').find(
      (n) => n.props.testID === `notification-item-${prNotification.id}`,
    );
    expect(readRow?.props.disabled).toBe(false);
    await act(async () => {
      await readRow!.props.onPress();
    });
    expect(onMarkRead).not.toHaveBeenCalled();
    expect(onOpenNotification).toHaveBeenCalledWith(prNotification);

    // BoundSocialView excludes blocked actor notifications and unread count
    const sys = await setup();
    const client = createLocalQueryClient();
    const blockedId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const friendId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    try {
      await sys.social.notifications.deliver({
        actorId: blockedId,
        type: 'POST_COMMENT',
        title: 'Blocked actor notif',
        body: 'Should be hidden after blocking',
      });
      await sys.social.notifications.deliver({
        actorId: friendId,
        type: 'WORKOUT_PR_CHEER',
        title: 'Friend PR cheer',
        body: 'Great lift!',
      });
      await sys.social.graph.block({ blockedId });

      const navigated: { pathname: string; params?: Record<string, string> }[] =
        [];
      await mount(
        <QueryClientProvider client={client}>
          <BoundSocialView
            social={sys.social}
            initialSubTab="NOTIFICATIONS"
            referenceDate="2026-09-05"
            onNavigateRoute={(target) => void navigated.push(target)}
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 20; i += 1) {
        if (allText().includes('Friend PR cheer')) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      expect(allText()).toContain('Friend PR cheer');
      expect(allText()).not.toContain('Blocked actor notif');
    } finally {
      client.clear();
      sys.close();
    }
  });
});
