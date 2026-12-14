import { renderedText } from './helpers/renderedText';
import React from 'react';
import { randomUUID } from 'node:crypto';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BoundSocialView,
  decodeSocialInviteCode,
  encodeSocialInviteCode,
} from '../src/features/social/ConnectedSocialView';
import { FollowRequestsView } from '../src/features/social/FollowRequestsView';
import {
  REPORT_MODAL_REASONS,
  ReportModal,
} from '../src/features/social/ReportModal';
import { SocialFeedView } from '../src/features/social/SocialFeedView';
import { SocialProfileView } from '../src/features/social/SocialProfileView';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { setup } from './helpers/database';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  socialFeedEn,
  socialFeedFr,
  tSocialFeed,
} from '../src/i18n/socialFeed';
import type { FeedItem } from '../src/services/socialFeed';
import {
  DEFAULT_SOCIAL_PRIVACY_SETTINGS,
  type FollowRequest,
} from '../src/types/social';
import { DomainError } from '../src/utils/errors';

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEWS');
  },
}));

vi.mock('react-native', () => ({
  Modal: 'Modal',
  PanResponder: {
    create: (handlers: Record<string, unknown>) => ({ panHandlers: handlers }),
  },
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Share: { share: vi.fn() },
  StyleSheet: { create: (value: unknown) => value },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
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
const FRIEND_ID = '22222222-2222-4222-8222-222222222222';
const POST_ID = '33333333-3333-4333-8333-333333333333';
const WORKOUT_POST_ID = '44444444-4444-4444-8444-444444444444';
const WORKOUT_ID = '55555555-5555-4555-8555-555555555555';
const REQUEST_ID = '66666666-6666-4666-8666-666666666666';

const SAMPLE_POST_ITEM: FeedItem = {
  kind: 'POST',
  id: POST_ID,
  authorId: FRIEND_ID,
  visibility: 'PUBLIC',
  createdAt: '2026-09-05T12:00:00.000Z',
  updatedAt: '2026-09-05T12:00:00.000Z',
  post: {
    id: POST_ID,
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: '2026-09-05T12:00:00.000Z',
    updatedAt: '2026-09-05T12:00:00.000Z',
    authorId: FRIEND_ID,
    visibility: 'PUBLIC',
    body: 'Finished week 4 of hypertrophy block!',
    deletedAt: null,
  },
  likeCount: 2,
  likedByViewer: false,
  viewerReaction: null,
  commentCount: 0,
};

const SAMPLE_WORKOUT_ITEM: FeedItem = {
  kind: 'WORKOUT_POST',
  id: WORKOUT_POST_ID,
  authorId: OWNER_ID,
  visibility: 'FRIENDS',
  createdAt: '2026-09-05T11:00:00.000Z',
  updatedAt: '2026-09-05T11:00:00.000Z',
  workoutPost: {
    id: WORKOUT_POST_ID,
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: '2026-09-05T11:00:00.000Z',
    updatedAt: '2026-09-05T11:00:00.000Z',
    postId: null,
    workoutId: WORKOUT_ID,
    authorId: OWNER_ID,
    visibility: 'FRIENDS',
    title: 'Upper Body Push',
    summary: {
      durationMinutes: 50,
      totalSets: 14,
      exerciseCount: 4,
      prCount: 1,
    },
    caption: 'Strong overhead press',
    hideWeights: true,
    deletedAt: null,
  },
  likeCount: 5,
  likedByViewer: true,
  viewerReaction: 'LIKE',
  commentCount: 1,
};

describe('socialFeed i18n parity & messages.ts integration', () => {
  it('maintains 100% FR/EN parity, socialFeed.* prefix, and exact integration into messages.ts', () => {
    const frKeys = Object.keys(
      socialFeedFr,
    ).sort() as (keyof typeof socialFeedFr)[];
    const enKeys = Object.keys(socialFeedEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(50);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;
    for (const key of frKeys) {
      expect(key.startsWith('socialFeed.')).toBe(true);
      expect(socialFeedFr[key].length).toBeGreaterThan(0);
      expect(socialFeedEn[key].length).toBeGreaterThan(0);
      expect(baseFrMap[key]).toBe(socialFeedFr[key]);
      expect(baseEnMap[key]).toBe(socialFeedEn[key]);
    }

    expect(tSocialFeed('en', 'socialFeed.like.action', { count: 4 })).toBe(
      'Like (4)',
    );
    expect(tSocialFeed('fr', 'socialFeed.like.action', { count: 4 })).toBe(
      'J’aime (4)',
    );
  });
});

describe('SocialFeedView UI', () => {
  it('applies optimistic like immediately and cleanly rolls back with error banner when write fails (§223)', async () => {
    let rejectLike!: (err: Error) => void;
    const onToggleLike = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectLike = reject;
        }),
    );

    await mount(
      <SocialFeedView
        locale="en"
        viewerId={OWNER_ID}
        scope="COMMUNITY"
        items={[SAMPLE_POST_ITEM]}
        authorNames={{ [FRIEND_ID]: 'Coach Alex' }}
        onChangeScope={vi.fn()}
        onToggleLike={onToggleLike}
      />,
    );

    expect(allText()).toContain('Coach Alex');
    expect(allText()).toContain('2 reaction(s)');
    // Redundant Like button is removed in favor of the 4-reaction bar
    expect(findPressable('Like (2)')).toBeUndefined();

    // Trigger optimistic like via the 4-reaction bar — UI count must immediately jump to 3 before promise settles
    const likeChip = findPressable('React with Like');
    expect(likeChip).toBeDefined();
    await act(async () => {
      void likeChip!.props.onPress();
    });
    expect(allText()).toContain('Liked (3)');

    // Now reject the write -> count must roll back to 2 and display error banner
    await act(async () => {
      rejectLike(new Error('DB_WRITE_FAILED'));
    });

    expect(allText()).toContain('2 reaction(s)');
    expect(allText()).toContain(
      tSocialFeed('en', 'socialFeed.like.rollbackError'),
    );
  });

  it('never leaks raw UUID fragments for unknown authors', async () => {
    await mount(
      <SocialFeedView
        locale="fr"
        viewerId={OWNER_ID}
        scope="COMMUNITY"
        items={[SAMPLE_POST_ITEM]}
        onChangeScope={vi.fn()}
        onToggleLike={vi.fn()}
      />,
    );

    expect(allText()).toContain('Membre Orbit');
    expect(allText()).not.toContain(FRIEND_ID.slice(0, 8));
  });

  it('collapses forms by default, supports hideWeights workout share, and requires confirmation before deleting own post', async () => {
    const onPublishWorkout = vi.fn();
    const onOpenReport = vi.fn();
    const onDeletePost = vi.fn();

    await mount(
      <SocialFeedView
        locale="en"
        viewerId={OWNER_ID}
        scope="FOLLOWING"
        items={[SAMPLE_WORKOUT_ITEM, SAMPLE_POST_ITEM]}
        authorNames={{ [OWNER_ID]: 'Me', [FRIEND_ID]: 'Coach Alex' }}
        shareableWorkouts={[
          {
            id: WORKOUT_ID,
            title: 'Lower Strength',
            finishedAt: '2026-09-05T10:45:00.000Z',
            durationMinutes: 55,
            totalVolumeKg: 7200,
          },
        ]}
        onChangeScope={vi.fn()}
        onToggleLike={vi.fn()}
        onPublishWorkout={onPublishWorkout}
        onDeletePost={onDeletePost}
        onOpenReport={onOpenReport}
      />,
    );

    // Feed card with hideWeights: true renders "Weights hidden" and omits volume
    expect(allText()).toContain('Weights hidden');
    expect(allText()).toContain('50 min');

    // Share Workout form is collapsed by default so the feed stays visible
    expect(findPressable('Hide weights and total volume')).toBeUndefined();

    // Expand workout share form, toggle hideWeights ON, enter caption, and publish
    await tap('Share a Workout');
    await tap('Hide weights and total volume');
    await typeInto('Caption (optional)', 'Great lower session');
    await tap('Share Workout');

    expect(onPublishWorkout).toHaveBeenCalledWith({
      workoutId: WORKOUT_ID,
      visibility: 'FRIENDS',
      caption: 'Great lower session',
      hideWeights: true,
    });
    // Form collapses again after successful share
    expect(findPressable('Hide weights and total volume')).toBeUndefined();

    // Two-step confirmation before deleting own post
    await tap('Delete');
    expect(onDeletePost).not.toHaveBeenCalled();
    expect(allText()).toContain(
      tSocialFeed('en', 'socialFeed.card.deleteConfirmPrompt'),
    );
    await tap('Cancel');
    expect(onDeletePost).not.toHaveBeenCalled();

    await tap('Delete');
    await tap('Confirm Delete');
    expect(onDeletePost).toHaveBeenCalledWith({
      postId: WORKOUT_POST_ID,
      targetType: 'WORKOUT_POST',
    });

    // Tapping Report on friend's post triggers onOpenReport
    await tap('Report');
    expect(onOpenReport).toHaveBeenCalledWith({
      targetType: 'POST',
      targetId: POST_ID,
      targetOwnerId: FRIEND_ID,
    });
  });
});

describe('SocialProfileView, FollowRequestsView & ReportModal UI', () => {
  it('renders privacy-first settings on own profile and block confirmation on another user profile', async () => {
    const onSavePrivacySettings = vi.fn();
    await mount(
      <SocialProfileView
        locale="en"
        isOwnProfile={true}
        profile={{
          userId: OWNER_ID,
          displayName: 'Sam Lifter',
          username: 'sam_lifts',
          followerCount: 12,
          followingCount: 8,
        }}
        privacySettings={DEFAULT_SOCIAL_PRIVACY_SETTINGS}
        onSavePrivacySettings={onSavePrivacySettings}
      />,
    );

    expect(allText()).toContain('Sam Lifter');
    expect(allText()).toContain('Nutrition diary: Private');

    await tap('Join leaderboards');
    expect(onSavePrivacySettings).toHaveBeenCalledWith({
      leaderboardOptIn: true,
    });

    // Mount another user profile -> two-step block confirmation
    const onBlock = vi.fn();
    const onFollow = vi.fn();
    await mount(
      <SocialProfileView
        locale="en"
        isOwnProfile={false}
        profile={{
          userId: FRIEND_ID,
          displayName: 'Coach Alex',
          followerCount: 30,
          followingCount: 15,
        }}
        isFollowing={false}
        isBlocked={false}
        onFollow={onFollow}
        onBlock={onBlock}
      />,
    );

    await tap('Follow');
    expect(onFollow).toHaveBeenCalledTimes(1);

    await tap('Block User');
    expect(allText()).toContain(
      tSocialFeed('en', 'socialFeed.profile.blockConfirmPrompt'),
    );
    await tap('Confirm Block');
    expect(onBlock).toHaveBeenCalledTimes(1);
  });

  it('handles accept and decline actions in FollowRequestsView', async () => {
    const onAccept = vi.fn();
    const onDecline = vi.fn();
    const incoming: FollowRequest[] = [
      {
        id: REQUEST_ID,
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: '2026-09-05T09:00:00.000Z',
        updatedAt: '2026-09-05T09:00:00.000Z',
        requesterId: FRIEND_ID,
        targetId: OWNER_ID,
        status: 'PENDING',
        respondedAt: null,
        deletedAt: null,
      },
    ];

    await mount(
      <FollowRequestsView
        locale="en"
        incomingRequests={incoming}
        userNames={{ [FRIEND_ID]: 'Coach Alex' }}
        onAccept={onAccept}
        onDecline={onDecline}
      />,
    );

    expect(allText()).toContain('Coach Alex');
    await tap('Accept');
    expect(onAccept).toHaveBeenCalledWith(REQUEST_ID);

    await tap('Decline');
    expect(onDecline).toHaveBeenCalledWith(REQUEST_ID);
  });

  it('renders all abuse reasons in ReportModal, submits selected reason, and shows duplicate report error', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new DomainError('DUPLICATE_REPORT'))
      .mockResolvedValueOnce(undefined);
    const onClose = vi.fn();

    await mount(
      <ReportModal
        locale="en"
        visible={true}
        targetType="POST"
        targetId={POST_ID}
        targetOwnerId={FRIEND_ID}
        onSubmit={onSubmit}
        onClose={onClose}
      />,
    );

    expect(REPORT_MODAL_REASONS.length).toBeGreaterThanOrEqual(6);
    // ReportModal renders inside a Sheet Modal (never off-screen at the bottom of the feed)
    expect(nodes('Modal').length).toBe(1);
    expect(allText()).toContain('Spam or unwanted content');
    expect(allText()).toContain('Harassment or bullying');
    expect(allText()).toContain('Hate speech');
    expect(allText()).toContain('Dangerous misinformation');
    expect(allText()).toContain('Self-harm or severe danger');
    expect(allText()).toContain('Inappropriate content');

    await tap('Harassment or bullying');
    await typeInto('Additional details (optional)', 'Repeated abuse');
    await tap('Submit Report');

    expect(onSubmit).toHaveBeenNthCalledWith(1, {
      targetType: 'POST',
      targetId: POST_ID,
      targetOwnerId: FRIEND_ID,
      reason: 'HARASSMENT',
      details: 'Repeated abuse',
    });
    expect(allText()).toContain(
      tSocialFeed('en', 'socialFeed.report.duplicateError'),
    );

    // Retry succeeds and shows confirmation
    await tap('Submit Report');
    expect(allText()).toContain(
      tSocialFeed('en', 'socialFeed.report.submitted'),
    );
  });

  it('allows searching/adding members by ID and handle to follow and block without exposing raw UUIDs in BoundSocialView', async () => {
    const s = await setup(':memory:', randomUUID());
    try {
      usePreferences.setState({ locale: 'en' });
      const client = createLocalQueryClient();
      const targetUserId = randomUUID();

      await mount(
        <QueryClientProvider client={client}>
          <BoundSocialView
            social={s.social}
            initialSubTab="SOCIAL_PROFILE"
            referenceDate="2026-09-05"
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 30; i += 1) {
        if (allText().includes(tSocialFeed('en', 'socialFeed.directory.title')))
          break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      await typeInto(
        tSocialFeed('en', 'socialFeed.directory.searchLabel'),
        targetUserId,
      );
      await typeInto(
        tSocialFeed('en', 'socialFeed.directory.aliasLabel'),
        'Coach Chloe',
      );
      const followSubmit = nodes('Pressable').find(
        (n) => n.props.testID === 'directory-follow-submit',
      );
      expect(followSubmit).toBeDefined();
      await act(async () => {
        await followSubmit!.props.onPress();
      });

      for (let i = 0; i < 30; i += 1) {
        if (allText().includes('Coach Chloe')) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      expect(allText()).toContain('Coach Chloe');
      expect(allText()).not.toContain(targetUserId.slice(0, 8));

      // Block member via two-step inline confirmation
      const blockBtn = nodes('Pressable').find(
        (n) => n.props.testID === `block-member-${targetUserId}`,
      );
      expect(blockBtn).toBeDefined();
      await act(async () => {
        await blockBtn!.props.onPress();
      });
      const confirmBlockBtn = nodes('Pressable').find(
        (n) => n.props.testID === `confirm-block-member-${targetUserId}`,
      );
      expect(confirmBlockBtn).toBeDefined();
      await act(async () => {
        await confirmBlockBtn!.props.onPress();
      });

      for (let i = 0; i < 30; i += 1) {
        if (allText().includes('Blocked accounts (1)')) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }
      expect(allText()).toContain('Blocked accounts (1)');
      expect(allText()).toContain('Coach Chloe');
    } finally {
      s.close();
    }
  });

  it('renders EmptyArtwork when SocialFeedView has no items', async () => {
    await mount(
      <SocialFeedView
        locale="fr"
        viewerId="viewer-1"
        scope="FOLLOWING"
        items={[]}
        onChangeScope={vi.fn()}
        onToggleLike={vi.fn()}
      />,
    );
    expect(allText()).toContain(
      tSocialFeed('fr', 'socialFeed.empty.FOLLOWING'),
    );
    expect(allText()).toContain(
      'Mode local — la synchronisation multi-utilisateurs requiert un serveur Supabase connecté',
    );
    expect(
      root!.root.findAll((n) => typeof n.props.xml === 'string').length,
    ).toBeGreaterThan(0);
  });

  it('encodes/decodes friendly gt_invite codes and lets users follow by @handle or invite link without raw UUIDs (P0-07)', async () => {
    const sarahId = randomUUID();
    const inviteCode = encodeSocialInviteCode({
      userId: sarahId,
      displayName: 'Sarah',
      username: 'sarah_fit',
    });
    expect(inviteCode.startsWith('gt_invite_')).toBe(true);
    expect(decodeSocialInviteCode(inviteCode)).toEqual({
      userId: sarahId,
      displayName: 'Sarah',
      username: 'sarah_fit',
    });
    expect(
      decodeSocialInviteCode(`https://orbit.gymtrack.app/invite/${inviteCode}`),
    ).toEqual({
      userId: sarahId,
      displayName: 'Sarah',
      username: 'sarah_fit',
    });
    // Tampered signature must be rejected
    expect(decodeSocialInviteCode(`${inviteCode.slice(0, -1)}0`)).toBeNull();

    const s = await setup(':memory:', randomUUID());
    try {
      usePreferences.setState({ locale: 'fr' });
      const client = createLocalQueryClient();

      await mount(
        <QueryClientProvider client={client}>
          <BoundSocialView
            social={s.social}
            initialSubTab="SOCIAL_PROFILE"
            referenceDate="2026-09-05"
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 30; i += 1) {
        if (allText().includes(tSocialFeed('fr', 'socialFeed.directory.title')))
          break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      // Honest local-mode banner + own invite code box
      expect(allText()).toContain(
        'Mode local — la synchronisation multi-utilisateurs requiert un serveur Supabase connecté',
      );
      expect(allText()).toContain('gt_invite_');

      // Follow Sarah using her invite link (zero raw UUID)
      await typeInto(
        tSocialFeed('fr', 'socialFeed.directory.searchLabel'),
        `https://orbit.gymtrack.app/invite/${inviteCode}`,
      );
      const followSubmit = nodes('Pressable').find(
        (n) => n.props.testID === 'directory-follow-submit',
      );
      await act(async () => {
        await followSubmit!.props.onPress();
      });

      for (let i = 0; i < 30; i += 1) {
        if (allText().includes('sarah_fit')) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }
      expect(allText()).toContain('sarah_fit');

      // Follow another partner using a plain @handle (zero raw UUID)
      await typeInto(
        tSocialFeed('fr', 'socialFeed.directory.searchLabel'),
        '@mehdi_runner',
      );
      await act(async () => {
        await followSubmit!.props.onPress();
      });

      for (let i = 0; i < 30; i += 1) {
        if (allText().includes('mehdi_runner')) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }
      expect(allText()).toContain('mehdi_runner');
    } finally {
      s.close();
    }
  });

  it('skips loading workouts/exercises/sets/comments when opening NOTIFICATIONS and batches comment queries on FEED (P2-18)', async () => {
    const s = await setup(':memory:', randomUUID());
    try {
      usePreferences.setState({ locale: 'en' });
      const client = createLocalQueryClient();

      // Seed 2 posts with comments
      const post1 = await s.social.feed.createPost({
        body: 'First feed post',
        visibility: 'PUBLIC',
      });
      const post2 = await s.social.feed.createPost({
        body: 'Second feed post',
        visibility: 'PUBLIC',
      });
      await s.social.feed.addComment({
        targetType: 'POST',
        targetId: post1.id,
        body: 'Nice work 1!',
      });
      await s.social.feed.addComment({
        targetType: 'POST',
        targetId: post2.id,
        body: 'Nice work 2!',
      });

      const listSpy = vi.spyOn(s.social.repo, 'list');
      const listCommentsSpy = vi.spyOn(s.social.feed, 'listComments');

      // 1. Open directly on NOTIFICATIONS bell -> MUST NOT read workouts/exercises/workout_sets/comments
      await mount(
        <QueryClientProvider client={client}>
          <BoundSocialView
            social={s.social}
            initialSubTab="NOTIFICATIONS"
            referenceDate="2026-09-05"
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 30; i += 1) {
        if (allText().includes('Notifications')) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      const notifTables = listSpy.mock.calls.map(([table]) => table);
      expect(notifTables).not.toContain('workouts');
      expect(notifTables).not.toContain('exercises');
      expect(notifTables).not.toContain('workout_exercises');
      expect(notifTables).not.toContain('workout_sets');
      expect(listCommentsSpy).not.toHaveBeenCalled();

      // 2. Mount on FEED -> loads posts & batches comments without N+1 listComments calls or exercises/sets scans
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      listSpy.mockClear();
      listCommentsSpy.mockClear();

      const feedClient = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={feedClient}>
          <BoundSocialView
            social={s.social}
            initialSubTab="FEED"
            referenceDate="2026-09-05"
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 30; i += 1) {
        if (allText().includes('First feed post')) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      expect(allText()).toContain('First feed post');
      expect(allText()).toContain('Second feed post');
      expect(listCommentsSpy).not.toHaveBeenCalled();
      const feedTables = listSpy.mock.calls.map(([table]) => table);
      expect(feedTables).not.toContain('exercises');
      expect(feedTables).not.toContain('workout_exercises');
      expect(feedTables).not.toContain('workout_sets');
    } finally {
      s.close();
    }
  });
});
