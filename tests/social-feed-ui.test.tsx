import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FollowRequestsView } from '../src/features/social/FollowRequestsView';
import {
  REPORT_MODAL_REASONS,
  ReportModal,
} from '../src/features/social/ReportModal';
import { SocialFeedView } from '../src/features/social/SocialFeedView';
import { SocialProfileView } from '../src/features/social/SocialProfileView';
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

vi.mock('react-native', () => ({
  Modal: 'Modal',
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
    expect(allText()).toContain('Like (2)');

    // Trigger optimistic like — UI count must immediately jump to 3 before promise settles
    const likeBtn = findPressable('Like (2)');
    expect(likeBtn).toBeDefined();
    await act(async () => {
      void likeBtn!.props.onPress();
    });
    expect(allText()).toContain('Liked (3)');

    // Now reject the write -> count must roll back to 2 and display error banner
    await act(async () => {
      rejectLike(new Error('DB_WRITE_FAILED'));
    });

    expect(allText()).toContain('Like (2)');
    expect(allText()).toContain(
      tSocialFeed('en', 'socialFeed.like.rollbackError'),
    );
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
});
