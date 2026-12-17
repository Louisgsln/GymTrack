import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { redirectSystemPath } from '../app/+native-intent';
import { BoundFeedDiscoverView } from '../src/features/social/ConnectedFeedDiscoverView';
import { PublicProfileSheet } from '../src/features/social/PublicProfileSheet';
import { SocialProfileView } from '../src/features/social/SocialProfileView';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import {
  filterDiscoverableProfiles,
  isProfilePublic,
  resolveProfileAccess,
  type DiscoverableProfile,
  type RemoteSocialDiscoveryProvider,
} from '../src/services/profileDiscovery';
import { createSocialServices } from '../src/services/social';
import type { FeedItem } from '../src/services/socialFeed';
import { usePreferences } from '../src/store/preferences';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setup } from './helpers/database';
import { renderedText } from './helpers/renderedText';

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEWS');
  },
}));

vi.mock('react-native', () => ({
  Modal: ({
    visible,
    children,
  }: {
    visible?: boolean;
    children?: React.ReactNode;
  }) =>
    visible === false ? null : React.createElement('Modal', null, children),
  PanResponder: {
    create: (handlers: Record<string, unknown>) => ({ panHandlers: handlers }),
  },
  Platform: { OS: 'ios', select: (map: Record<string, unknown>) => map.ios },
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  FlatList: ({
    data = [],
    renderItem,
    ListHeaderComponent,
    ListEmptyComponent,
  }: {
    data?: unknown[];
    renderItem?: (info: { item: unknown; index: number }) => React.ReactNode;
    ListHeaderComponent?: React.ReactNode;
    ListEmptyComponent?: React.ReactNode;
  }) =>
    React.createElement(
      'FlatList',
      null,
      ListHeaderComponent,
      data.length > 0 && renderItem
        ? data.map((item, index) =>
            React.createElement(
              React.Fragment,
              { key: String(index) },
              renderItem({ item, index }),
            ),
          )
        : ListEmptyComponent,
    ),
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Share: { share: vi.fn() },
  StyleSheet: {
    create: (value: unknown) => value,
    hairlineWidth: 1,
    absoluteFill: {},
  },
  useColorScheme: () => 'dark',
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock('react-native-svg', () => ({
  SvgXml: 'SvgXml',
}));

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const PUBLIC_USER_ID = '00000000-0000-4000-8000-000000000011';
const PRIVATE_USER_ID = '00000000-0000-4000-8000-000000000022';
const BLOCKED_USER_ID = '00000000-0000-4000-8000-000000000033';
const PUBLIC_POST_ID = '00000000-0000-4000-8000-000000000111';
const PRIVATE_POST_ID = '00000000-0000-4000-8000-000000000222';

function makePublicCandidate(
  overrides: Partial<DiscoverableProfile> = {},
): DiscoverableProfile {
  return {
    userId: PUBLIC_USER_ID,
    displayName: 'Clara Trail',
    username: 'clara_run',
    bio: 'Trail & force 4x/semaine',
    accountVisibility: 'PUBLIC',
    trainingInterest: 'both',
    followerCount: 14,
    followingCount: 9,
    publicPostCount: 3,
    ...overrides,
  };
}

function makePrivateCandidate(
  overrides: Partial<DiscoverableProfile> = {},
): DiscoverableProfile {
  return {
    userId: PRIVATE_USER_ID,
    displayName: 'Hugo Discret',
    username: 'hugo_priv',
    bio: 'SECRET_PRIVATE_BIO_NEVER_LEAK',
    accountVisibility: 'PRIVATE',
    trainingInterest: 'strength',
    followerCount: 42,
    followingCount: 12,
    publicPostCount: 5,
    ...overrides,
  };
}

function makePostItem(
  id: string,
  authorId: string,
  visibility: 'PUBLIC' | 'FRIENDS' | 'PRIVATE',
  body: string,
): FeedItem {
  const ts = '2026-12-17T10:00:00.000Z';
  return {
    kind: 'POST',
    id,
    authorId,
    visibility,
    createdAt: ts,
    updatedAt: ts,
    post: {
      id,
      ownerId: authorId,
      revision: 1,
      createdAt: ts,
      updatedAt: ts,
      authorId,
      visibility,
      body,
      deletedAt: null,
    },
    likeCount: 2,
    likedByViewer: false,
    viewerReaction: null,
    commentCount: 0,
  };
}

describe('Feed & Discover tab navigation placement', () => {
  it('places the feed tab strictly between Today (index) and Diary (diary) and routes /feed', () => {
    const layoutSource = readFileSync(
      resolve(__dirname, '../app/(tabs)/_layout.tsx'),
      'utf8',
    );
    const tabsMatch = /const tabs = \[([\s\S]*?)\] as const;/.exec(
      layoutSource,
    );
    expect(tabsMatch).not.toBeNull();
    const names = [...tabsMatch![1]!.matchAll(/\['([^']+)'/g)].map((m) => m[1]);
    const indexPos = names.indexOf('index');
    const feedPos = names.indexOf('feed');
    const diaryPos = names.indexOf('diary');
    expect(indexPos).toBe(0);
    expect(feedPos).toBe(1);
    expect(diaryPos).toBe(2);

    expect(redirectSystemPath({ path: '/feed', initial: true })).toBe('/feed');
    expect(
      redirectSystemPath({ path: 'gymtrack://feed', initial: false }),
    ).toBe('/feed');
  });
});

describe('Public profile discovery & strict private account privacy gate', () => {
  it('treats missing or PRIVATE visibility as strictly non-public', () => {
    expect(isProfilePublic(null)).toBe(false);
    expect(isProfilePublic(undefined)).toBe(false);
    expect(isProfilePublic({})).toBe(false);
    expect(isProfilePublic({ accountVisibility: 'PRIVATE' })).toBe(false);
    expect(isProfilePublic({ accountVisibility: 'PUBLIC' })).toBe(true);
  });

  it('strictly excludes private, own, and blocked profiles from discovery', () => {
    const candidates: DiscoverableProfile[] = [
      makePublicCandidate({ userId: OWNER_ID, displayName: 'Me' }),
      makePublicCandidate(),
      makePrivateCandidate(),
      makePublicCandidate({
        userId: BLOCKED_USER_ID,
        displayName: 'Blocked Public',
        username: 'blocked_user',
      }),
    ];

    const visible = filterDiscoverableProfiles(candidates, {
      viewerId: OWNER_ID,
      blockedIds: [BLOCKED_USER_ID],
    });
    expect(visible.map((p) => p.userId)).toEqual([PUBLIC_USER_ID]);

    const searched = filterDiscoverableProfiles(candidates, {
      viewerId: OWNER_ID,
      query: 'hugo',
    });
    expect(searched).toHaveLength(0);

    const matchedPublic = filterDiscoverableProfiles(candidates, {
      viewerId: OWNER_ID,
      query: '@clara_run',
    });
    expect(matchedPublic.map((p) => p.userId)).toEqual([PUBLIC_USER_ID]);
  });

  it('locks private profiles on inspection and hides bio, counts, and posts', () => {
    const privateCandidate = makePrivateCandidate();
    const privatePost = makePostItem(
      PRIVATE_POST_ID,
      PRIVATE_USER_ID,
      'PUBLIC',
      'SHOULD_NOT_BE_VISIBLE',
    );

    const locked = resolveProfileAccess(OWNER_ID, privateCandidate, {
      targetUserId: PRIVATE_USER_ID,
      posts: [privatePost],
    });
    expect(locked).toEqual({
      access: 'PRIVATE_LOCKED',
      userId: PRIVATE_USER_ID,
      displayName: 'Hugo Discret',
      username: 'hugo_priv',
    });
    expect('profile' in locked).toBe(false);
    expect('posts' in locked).toBe(false);

    const publicCandidate = makePublicCandidate();
    const publicPost = makePostItem(
      PUBLIC_POST_ID,
      PUBLIC_USER_ID,
      'PUBLIC',
      'Sortie 12 km validée',
    );
    const privatePostByPublicUser = makePostItem(
      '00000000-0000-4000-8000-000000000333',
      PUBLIC_USER_ID,
      'PRIVATE',
      'Note privée',
    );
    const opened = resolveProfileAccess(OWNER_ID, publicCandidate, {
      targetUserId: PUBLIC_USER_ID,
      posts: [publicPost, privatePostByPublicUser],
    });
    expect(opened.access).toBe('PUBLIC');
    if (opened.access === 'PUBLIC') {
      expect(opened.profile.bio).toBe('Trail & force 4x/semaine');
      expect(opened.posts.map((p) => p.id)).toEqual([PUBLIC_POST_ID]);
    }
  });
});

describe('Feed & Discover UI integration', () => {
  let root: ReactTestRenderer | null = null;
  let client: QueryClient | null = null;
  let sys: Awaited<ReturnType<typeof setup>> | null = null;

  beforeEach(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    usePreferences.setState({ locale: 'fr' });
  });

  afterEach(async () => {
    if (root) {
      await act(async () => root!.unmount());
      root = null;
    }
    client?.clear();
    client = null;
    if (sys) {
      await sys.close();
      sys = null;
    }
  });

  async function settle() {
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await new Promise((resolveFn) => setTimeout(resolveFn, 15));
      });
    }
  }

  it('renders private locked state in PublicProfileSheet and SocialProfileView without leaking bio or counts', async () => {
    await act(async () => {
      root = create(
        <PublicProfileSheet
          visible
          locale="fr"
          detail={{
            access: 'PRIVATE_LOCKED',
            userId: PRIVATE_USER_ID,
            displayName: 'Hugo Discret',
            username: 'hugo_priv',
          }}
          onClose={() => {}}
        />,
      );
    });
    const sheetText = renderedText(root!.root);
    expect(sheetText).toContain('Compte privé');
    expect(sheetText).toContain('ne peuvent pas être consultés');
    expect(sheetText).not.toContain('SECRET_PRIVATE_BIO_NEVER_LEAK');

    await act(async () => {
      root!.unmount();
      root = create(
        <SocialProfileView
          locale="fr"
          isOwnProfile={false}
          profile={{
            userId: PRIVATE_USER_ID,
            displayName: 'Hugo Discret',
            username: 'hugo_priv',
            bio: 'SECRET_PRIVATE_BIO_NEVER_LEAK',
            isPrivateAccount: true,
            followerCount: 99,
            followingCount: 88,
            workoutPostCount: 77,
          }}
        />,
      );
    });
    const profileText = renderedText(root!.root);
    expect(profileText).toContain('Compte privé');
    expect(profileText).not.toContain('SECRET_PRIVATE_BIO_NEVER_LEAK');
    expect(profileText).not.toContain('Abonnés : 99');
  });

  it('discovers public profiles, blocks viewing private accounts, follows a public profile, and toggles own visibility', async () => {
    sys = await setup();
    const publicProfile = makePublicCandidate();
    const privateProfile = makePrivateCandidate();
    const publicPost = makePostItem(
      PUBLIC_POST_ID,
      PUBLIC_USER_ID,
      'PUBLIC',
      'Séance jambes bouclée !',
    );
    const privateAuthorPost = makePostItem(
      PRIVATE_POST_ID,
      PRIVATE_USER_ID,
      'FRIENDS',
      'Post privé visible uniquement aux amis',
    );

    const mockRemote: RemoteSocialDiscoveryProvider = {
      discoverPublicProfiles: vi.fn(async (query?: string) => {
        // Deliberately include a private account in raw response to verify defense-in-depth filtering.
        const raw = [publicProfile, privateProfile];
        const q = (query ?? '').trim().toLowerCase();
        return raw.filter(
          (p) =>
            !q ||
            p.displayName.toLowerCase().includes(q) ||
            (p.username?.toLowerCase().includes(q) ?? false),
        );
      }),
      getPublicProfileDetail: vi.fn(async (targetUserId: string) => {
        if (targetUserId === PUBLIC_USER_ID) {
          return {
            access: 'PUBLIC' as const,
            profile: publicProfile,
            posts: [publicPost],
          };
        }
        return {
          access: 'PRIVATE_LOCKED' as const,
          userId: targetUserId,
          displayName: privateProfile.displayName,
          username: privateProfile.username,
        };
      }),
      listRemoteFeed: vi.fn(async () => ({
        items: [publicPost, privateAuthorPost],
        authorNames: {
          [PUBLIC_USER_ID]: publicProfile.displayName,
          [PRIVATE_USER_ID]: privateProfile.displayName,
        },
        authorVisibility: {
          [PUBLIC_USER_ID]: 'PUBLIC' as const,
          [PRIVATE_USER_ID]: 'PRIVATE' as const,
        },
      })),
    };

    const socialWithRemote = createSocialServices(sys.repo, {
      remoteDiscovery: mockRemote,
    });

    client = createLocalQueryClient();
    await act(async () => {
      root = create(
        <QueryClientProvider client={client!}>
          <BoundFeedDiscoverView
            social={socialWithRemote}
            authSync={sys!.authSync}
          />
        </QueryClientProvider>,
      );
    });
    await settle();

    // 1. Default own visibility is Privé, and feed renders followed/remote items
    expect(
      renderedText(
        root!.root.findByProps({ testID: 'feed-account-visibility-pill' }),
      ),
    ).toContain('Privé');
    expect(renderedText(root!.root)).toContain('Séance jambes bouclée !');

    // 2. Tapping a PRIVATE author in the feed opens the locked private sheet
    const privateAuthorBtn = root!.root.findByProps({
      testID: `feed-author-${PRIVATE_POST_ID}`,
    });
    await act(async () => {
      privateAuthorBtn.props.onPress();
    });
    await settle();
    expect(
      root!.root.findByProps({ testID: 'public-profile-sheet-private-locked' }),
    ).toBeDefined();
    expect(renderedText(root!.root)).not.toContain(
      'SECRET_PRIVATE_BIO_NEVER_LEAK',
    );

    // Close profile sheet
    const closeBtn = root!.root.findByProps({ testID: 'sheet-close' });
    await act(async () => {
      closeBtn.props.onPress();
    });
    await settle();

    // 3. Switch to Découvrir tab -> ONLY public profile shown, private profile NEVER listed
    const discoverTab = root!.root.findByProps({ testID: 'feed-tab-discover' });
    await act(async () => {
      discoverTab.props.onPress();
    });
    await settle();

    const discoverText = renderedText(root!.root);
    expect(discoverText).toContain('Clara Trail');
    expect(discoverText).not.toContain('Hugo Discret');

    // 4. Tap Clara's card -> opens public profile sheet with bio & public post, then Follow
    const claraCard = root!.root.findByProps({
      testID: `discover-profile-card-${PUBLIC_USER_ID}`,
    });
    await act(async () => {
      claraCard.props.onPress();
    });
    await settle();

    expect(
      root!.root.findByProps({ testID: 'public-profile-sheet-public' }),
    ).toBeDefined();
    expect(renderedText(root!.root)).toContain('Trail & force 4x/semaine');

    const followBtn = root!.root.findByProps({
      testID: 'public-profile-follow',
    });
    await act(async () => {
      followBtn.props.onPress();
    });
    await settle();

    const following = await socialWithRemote.graph.listFollowing();
    expect(following.map((f) => f.followeeId)).toEqual([PUBLIC_USER_ID]);

    // Close sheet & toggle own visibility to PUBLIC
    const closeBtn2 = root!.root.findByProps({ testID: 'sheet-close' });
    await act(async () => {
      closeBtn2.props.onPress();
    });
    await settle();

    const visPill = root!.root.findByProps({
      testID: 'feed-account-visibility-pill',
    });
    await act(async () => {
      visPill.props.onPress();
    });
    await settle();

    const publicOption = root!.root.findByProps({
      testID: 'account-visibility-option-public',
    });
    await act(async () => {
      publicOption.props.onPress();
    });
    const saveVisBtn = root!.root.findByProps({
      testID: 'account-visibility-save',
    });
    await act(async () => {
      saveVisBtn.props.onPress();
    });
    await settle();

    const savedPrivacy = await socialWithRemote.graph.getPrivacySettings();
    const savedProfile = await sys.authSync.getUserProfile();
    expect(savedPrivacy.accountVisibility).toBe('PUBLIC');
    expect(savedProfile?.accountVisibility).toBe('PUBLIC');
  });
});
