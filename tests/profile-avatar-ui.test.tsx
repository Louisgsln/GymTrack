import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '../src/database/connection';
import { ProfileAvatar } from '../src/features/profile/ProfileAvatar';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import {
  pickProfileAvatar,
  readProfileAvatar,
  removeProfileAvatar,
} from '../src/services/profileAvatar';
import { renderedText } from './helpers/renderedText';

const platform = vi.hoisted(() => ({ OS: 'ios' }));
vi.mock('react-native', () => ({
  Platform: platform,
  ActivityIndicator: 'ActivityIndicator',
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  useColorScheme: () => 'dark',
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
vi.mock('expo-router', () => ({ router: { push: vi.fn() } }));
vi.mock('../src/services/profileAvatar', () => ({
  readProfileAvatar: vi.fn(),
  pickProfileAvatar: vi.fn(),
  removeProfileAvatar: vi.fn(),
}));

const db = {} as Database;
const alice = '00000000-0000-4000-8000-000000000001';
const bob = '00000000-0000-4000-8000-000000000002';
const photo = 'data:image/jpeg;base64,/9j/2Q==';
const replacement = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
let root: ReactTestRenderer | undefined;
let client: ReturnType<typeof createLocalQueryClient>;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  client = createLocalQueryClient();
  platform.OS = 'ios';
  vi.resetAllMocks();
  vi.mocked(readProfileAvatar).mockResolvedValue(null);
  vi.mocked(removeProfileAvatar).mockResolvedValue(undefined);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  client.clear();
});

const byId = (testID: string) => root!.root.findByProps({ testID });
const avatarUri = () =>
  root!.root.findAllByProps({ testID: 'profile-avatar-image' })[0]?.props.source
    ?.uri;

async function flushQueries() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function show(ownerId = alice) {
  const screen = (
    <QueryClientProvider client={client}>
      <ProfileAvatar
        db={db}
        ownerId={ownerId}
        name={ownerId === alice ? 'Alice Martin' : 'Bob Durand'}
        locale="fr"
      />
    </QueryClientProvider>
  );
  await act(async () => {
    if (root) root.update(screen);
    else root = create(screen);
  });
  await flushQueries();
}

async function tap(testID: string) {
  const node = byId(testID);
  expect(node.props.disabled).not.toBe(true);
  await act(async () => {
    await node.props.onPress();
  });
  await flushQueries();
}

describe('Profile avatar', () => {
  it('uses initials without a photo and opens the library directly for the first selection', async () => {
    vi.mocked(pickProfileAvatar).mockResolvedValue(photo);
    await show();
    expect(renderedText(byId('profile-avatar'))).toContain('AM');
    await tap('profile-avatar');
    expect(pickProfileAvatar).toHaveBeenCalledWith(db, alice);
    expect(avatarUri()).toBe(photo);
  });

  it('opens the iOS picker after the action sheet has finished closing', async () => {
    vi.mocked(readProfileAvatar).mockResolvedValue(photo);
    vi.mocked(pickProfileAvatar).mockResolvedValue(replacement);
    await show();
    await tap('profile-avatar');
    await tap('profile-avatar-replace');
    expect(pickProfileAvatar).not.toHaveBeenCalled();
    const sheet = root!.root.find((node) => String(node.type) === 'Modal');
    expect(sheet.props.visible).toBe(false);
    await act(async () => {
      await sheet.props.onDismiss();
    });
    await flushQueries();
    expect(pickProfileAvatar).toHaveBeenCalledTimes(1);
    expect(avatarUri()).toBe(replacement);
  });

  it('keeps the previous photo on cancellation or picker errors, and restores initials on removal', async () => {
    platform.OS = 'android';
    vi.mocked(readProfileAvatar).mockResolvedValue(photo);
    vi.mocked(pickProfileAvatar)
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('picker failed'));
    await show();
    await tap('profile-avatar');
    await tap('profile-avatar-replace');
    expect(pickProfileAvatar).toHaveBeenCalledTimes(1);
    expect(avatarUri()).toBe(photo);
    expect(
      root!.root.findAllByProps({ testID: 'profile-avatar-error' }),
    ).toHaveLength(0);

    await tap('profile-avatar');
    await tap('profile-avatar-replace');
    expect(avatarUri()).toBe(photo);
    expect(renderedText(byId('profile-avatar-error'))).not.toBe('');
    expect(removeProfileAvatar).not.toHaveBeenCalled();

    await tap('profile-avatar');
    await tap('profile-avatar-remove');
    expect(removeProfileAvatar).toHaveBeenCalledWith(db, alice);
    expect(avatarUri()).toBeUndefined();
    expect(renderedText(byId('profile-avatar'))).toContain('AM');
  });

  it('never shows the previous account’s photo while loading a different owner', async () => {
    let finish!: (uri: string | null) => void;
    const pending = new Promise<string | null>((resolve) => {
      finish = resolve;
    });
    vi.mocked(readProfileAvatar).mockImplementation(async (_, owner) =>
      owner === alice ? photo : pending,
    );
    await show();
    expect(avatarUri()).toBe(photo);
    await show(bob);
    expect(readProfileAvatar).toHaveBeenCalledWith(db, bob);
    expect(avatarUri()).toBeUndefined();
    await act(async () => {
      finish(null);
      await pending;
    });
    await flushQueries();
    expect(renderedText(byId('profile-avatar'))).toContain('BD');
    await show(alice);
    expect(avatarUri()).toBe(photo);
  });
});
