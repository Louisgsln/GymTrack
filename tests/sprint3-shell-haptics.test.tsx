import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderedText } from './helpers/renderedText';
import { palettes } from '../src/theme/colors';
import { dockLayout, tabTransitionMs } from '../src/components/NavigationDock';
import {
  Field,
  INPUT_BORDER_DARK,
  INPUT_BORDER_LIGHT,
  Page,
  PageBottomInsetContext,
} from '../src/components/ui';
import { Group, Sheet } from '../src/components/mobile';
import {
  SkeletonCard,
  SkeletonDashboard,
  SkeletonLine,
} from '../src/components/Skeleton';
import {
  preferencesSchema,
  setHapticsEnabled,
  usePreferences,
} from '../src/store/preferences';
import {
  mineralCopyEn,
  mineralCopyFr,
  tMineral,
} from '../src/i18n/mineralCopy';
import TabNavigation, {
  isCompactTabBar,
  isOnTrainTab,
} from '../app/(tabs)/_layout';
import Welcome from '../app/welcome';
import AccountRoute from '../app/account/[mode]';
import PreferencesScreen from '../app/preferences';

const mockState = vi.hoisted(() => ({
  colorScheme: 'light' as 'light' | 'dark',
  width: 375,
  height: 812,
  fontScale: 1,
  pathname: '/',
  reducedMotion: false,
  searchParams: {} as Record<string, string | undefined>,
  cloudConfigured: false,
  activeWorkout: null as {
    id: string;
    title: string;
    startedAt?: string;
    restEndsAt?: string | null;
  } | null,
  routerPush: vi.fn(),
  routerReplace: vi.fn(),
  routerBack: vi.fn(),
  routerCanGoBack: vi.fn(() => true),
  enter: vi.fn(async () => {}),
  reloadAccount: vi.fn(async () => {}),
  settingsSave: vi.fn(async () => {}),
  getUserProfile: vi.fn(async () => ({ onboardingCompleted: true })),
  capturedPanConfig: null as Record<
    string,
    (...args: unknown[]) => unknown
  > | null,
}));

vi.mock('react-native', () => ({
  Modal: 'Modal',
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Platform: { OS: 'ios' },
  Easing: { out: (easing: unknown) => easing, cubic: (t: number) => t ** 3 },
  StyleSheet: {
    create: (v: unknown) => v,
    hairlineWidth: 1,
    absoluteFill: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
  },
  PanResponder: {
    create: (config: Record<string, (...args: unknown[]) => unknown>) => {
      mockState.capturedPanConfig = config;
      return { panHandlers: { testPanResponder: true } };
    },
  },
  useColorScheme: () => mockState.colorScheme,
  useWindowDimensions: () => ({
    width: mockState.width,
    height: mockState.height,
    fontScale: mockState.fontScale,
    scale: 2,
  }),
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}));

vi.mock('react-native-svg', () => ({
  SvgXml: 'SvgXml',
}));
vi.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
vi.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: vi.fn(),
  openAuthSessionAsync: vi.fn(async () => ({ type: 'cancel' })),
}));
vi.mock('expo-linking', () => ({
  createURL: vi.fn((path: string) => `gymtrack://${path}`),
}));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { BASE64: 'base64' },
  digestStringAsync: vi.fn(async () => 'abc'),
  getRandomBytesAsync: vi.fn(async () => new Uint8Array(32)),
}));
vi.mock('expo-router/react-navigation', () => ({
  PlatformPressable: 'PlatformPressable',
}));
vi.mock('react-native-reanimated', () => ({
  default: { View: 'AnimatedView' },
  useReducedMotion: () => mockState.reducedMotion,
  Easing: { out: vi.fn(), cubic: vi.fn() },
  useDerivedValue: (get: () => number) => ({ get }),
  useAnimatedStyle: (compute: () => unknown) => compute(),
  withTiming: (value: number) => value,
}));

vi.mock('expo-router', () => {
  const TabsComponent = (props: Record<string, unknown>) =>
    React.createElement('Tabs', props);
  const Screen = (props: Record<string, unknown>) =>
    React.createElement('TabsScreen', props);
  const Tabs = Object.assign(TabsComponent, { Screen });
  return {
    Tabs,
    Redirect: (props: Record<string, unknown>) =>
      React.createElement('Redirect', props),
    router: {
      push: mockState.routerPush,
      replace: mockState.routerReplace,
      back: mockState.routerBack,
      canGoBack: mockState.routerCanGoBack,
    },
    usePathname: () => mockState.pathname,
    useLocalSearchParams: () => mockState.searchParams,
  };
});

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => ({
    authSync: {
      ownerId: 'owner-1',
      isCloudConfigured: () => mockState.cloudConfigured,
      getUserProfile: mockState.getUserProfile,
      inspectLocalMigrationCandidates: vi.fn(async () => ({})),
      auth: {
        getState: () => ({ session: null }),
        signInWithEmail: vi.fn(async () => {}),
        signUpWithEmail: vi.fn(async () => {}),
      },
    },
    settings: {
      save: mockState.settingsSave,
    },
    training: {
      state: vi.fn(async () => ({ active: mockState.activeWorkout })),
    },
  }),
  useAppSession: () => ({
    enter: mockState.enter,
    reloadAccount: mockState.reloadAccount,
  }),
}));

vi.mock('../src/hooks/useTraining', () => ({
  useTraining: () => ({
    data: mockState.activeWorkout
      ? {
          active: mockState.activeWorkout,
          history: [],
          exercises: [],
          sets: [],
          workoutExercises: [],
        }
      : {
          active: null,
          history: [],
          exercises: [],
          sets: [],
          workoutExercises: [],
        },
    training: {},
    isError: false,
    refetch: vi.fn(),
  }),
}));

vi.mock('../src/hooks/useActiveWorkout', () => ({
  useActiveWorkout: () => ({
    data: mockState.activeWorkout,
    isError: false,
    refetch: vi.fn(),
  }),
}));

vi.mock('../src/features/training/RestNotificationPreference', () => ({
  RestNotificationPreference: () => null,
}));

vi.mock('../src/hooks/useAction', () => ({
  useAction: () => ({
    run: async (fn: () => Promise<void>) => {
      await fn();
      return true;
    },
    retry: vi.fn(),
    error: false,
    pending: false,
  }),
}));

vi.mock('../src/components/WorkoutHero', () => ({
  BrandWordmark: 'BrandWordmark',
  TrainingPhoto: 'TrainingPhoto',
  WorkoutHero: 'WorkoutHero',
}));

vi.mock('../src/features/auth/passwordRecovery', () => ({
  sendRecovery: vi.fn(async () => {}),
  finishRecovery: vi.fn(async () => {}),
}));

vi.mock('../src/features/auth/ConnectedAccountView', () => ({
  ConnectedAccountView: 'ConnectedAccountView',
}));
vi.mock('../src/features/social/ConnectedSocialView', () => ({
  ConnectedSocialView: 'ConnectedSocialView',
}));
vi.mock('../src/features/platform/ConnectedEcosystemView', () => ({
  ConnectedEcosystemView: 'ConnectedEcosystemView',
}));

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const channels = [0, 2, 4].map((offset) => {
    const srgb = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function flattenStyle(input: unknown): Record<string, unknown> {
  if (!input) return {};
  if (typeof input === 'function') {
    return flattenStyle(input({ pressed: false }));
  }
  if (Array.isArray(input)) {
    return input.reduce<Record<string, unknown>>(
      (acc, entry) => ({ ...acc, ...flattenStyle(entry) }),
      {},
    );
  }
  return typeof input === 'object' ? (input as Record<string, unknown>) : {};
}

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  mockState.colorScheme = 'light';
  mockState.width = 375;
  mockState.height = 812;
  mockState.fontScale = 1;
  mockState.pathname = '/';
  mockState.reducedMotion = false;
  mockState.searchParams = {};
  mockState.cloudConfigured = false;
  mockState.activeWorkout = null;
  mockState.capturedPanConfig = null;
  usePreferences.setState({
    locale: 'fr',
    theme: 'light',
    weightUnit: 'kg',
    effort: 'RPE',
    hapticsEnabled: true,
  });
  vi.clearAllMocks();
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
});

async function mount(element: React.ReactElement) {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = undefined;
  }
  await act(async () => {
    root = create(element);
  });
}

describe('WCAG 1.4.11 TextInput border contrast & focus accent', () => {
  it('meets >= 3:1 contrast in Light and Dark palettes and switches to c.accent on focus', async () => {
    expect(
      contrastRatio(INPUT_BORDER_LIGHT, palettes.light.surface),
    ).toBeGreaterThanOrEqual(3);
    expect(
      contrastRatio(INPUT_BORDER_LIGHT, palettes.light.background),
    ).toBeGreaterThanOrEqual(3);
    expect(
      contrastRatio(INPUT_BORDER_DARK, palettes.dark.surface),
    ).toBeGreaterThanOrEqual(3);
    expect(
      contrastRatio(INPUT_BORDER_DARK, palettes.dark.background),
    ).toBeGreaterThanOrEqual(3);

    await mount(<Field label="Email" testID="wcag-input" />);
    const findTextInput = (id: string) =>
      root!.root.find(
        (n) => String(n.type) === 'TextInput' && n.props?.testID === id,
      );
    let input = findTextInput('wcag-input');
    expect(flattenStyle(input.props.style).borderColor).toBe(
      INPUT_BORDER_LIGHT,
    );

    await act(async () => {
      input.props.onFocus({});
    });
    input = findTextInput('wcag-input');
    expect(flattenStyle(input.props.style).borderColor).toBe(
      palettes.light.accent,
    );

    await act(async () => {
      input.props.onBlur({});
    });
    input = findTextInput('wcag-input');
    expect(flattenStyle(input.props.style).borderColor).toBe(
      INPUT_BORDER_LIGHT,
    );

    // Dark theme
    await act(async () => {
      usePreferences.setState({ theme: 'dark' });
    });
    await mount(<Field label="Email" testID="wcag-input-dark" />);
    let darkInput = findTextInput('wcag-input-dark');
    expect(flattenStyle(darkInput.props.style).borderColor).toBe(
      INPUT_BORDER_DARK,
    );

    await act(async () => {
      darkInput.props.onFocus({});
    });
    darkInput = findTextInput('wcag-input-dark');
    expect(flattenStyle(darkInput.props.style).borderColor).toBe(
      palettes.dark.accent,
    );
  });
});

describe('Minéral Sheet grabber, surface & swipe-to-dismiss', () => {
  it('renders 34x4 grabber, c.surface background, header divider, and dismisses on vertical swipe', async () => {
    const onClose = vi.fn();
    await mount(
      <Sheet title="Options" visible onClose={onClose}>
        <SkeletonLine />
      </Sheet>,
    );

    const surface = root!.root.find((n) => n.props.testID === 'sheet-surface');
    expect(flattenStyle(surface.props.style).backgroundColor).toBe(
      palettes.light.surface,
    );

    const grabber = root!.root.find((n) => n.props.testID === 'sheet-grabber');
    const grabberStyle = flattenStyle(grabber.props.style);
    expect(grabberStyle.width).toBe(34);
    expect(grabberStyle.height).toBe(4);

    const header = root!.root.find((n) => n.props.testID === 'sheet-header');
    expect(flattenStyle(header.props.style).borderBottomColor).toBe(
      palettes.light.border,
    );

    // PanResponder is attached to the drag handle, not the ScrollView
    const pan = mockState.capturedPanConfig;
    expect(pan).not.toBeNull();
    expect(pan!.onStartShouldSetPanResponder!()).toBe(false);
    expect(pan!.onMoveShouldSetPanResponder!({}, { dx: 20, dy: 8 })).toBe(
      false,
    );
    expect(pan!.onMoveShouldSetPanResponder!({}, { dx: 2, dy: 14 })).toBe(true);

    // Short swipe snaps back without closing
    await act(async () => {
      pan!.onPanResponderMove!({}, { dy: 30 });
      pan!.onPanResponderRelease!({}, { dy: 30, vy: 0.1 });
    });
    expect(onClose).not.toHaveBeenCalled();

    // Long vertical swipe dismisses the sheet
    await act(async () => {
      pan!.onPanResponderMove!({}, { dy: 110 });
      pan!.onPanResponderRelease!({}, { dy: 110, vy: 0.2 });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Skeleton components (Minéral)', () => {
  it('renders SkeletonLine, SkeletonCard, and accessible SkeletonDashboard using c.soft/c.raised', async () => {
    await mount(
      React.createElement(
        'View',
        null,
        <SkeletonLine tone="soft" testID="sk-soft" />,
        <SkeletonCard lines={2} testID="sk-card" />,
        <SkeletonDashboard label="Chargement…" testID="sk-dash" />,
      ),
    );

    const findView = (id: string) =>
      root!.root.find(
        (n) => String(n.type) === 'View' && n.props?.testID === id,
      );

    const line = findView('sk-soft');
    expect(flattenStyle(line.props.style).backgroundColor).toBe(
      palettes.light.soft,
    );
    const card = findView('sk-card');
    expect(flattenStyle(card.props.style).backgroundColor).toBe(
      palettes.light.surface,
    );
    const dash = findView('sk-dash');
    expect(dash.props.accessibilityRole).toBe('progressbar');
    expect(dash.props.accessibilityState).toEqual({ busy: true });
  });
});

describe('Haptics preference & PreferencesScreen', () => {
  it.each(['light', 'dark'] as const)(
    'keeps one continuous %s outline around the language choices, with only an inner divider',
    async (theme) => {
      usePreferences.setState({ theme });
      await mount(<PreferencesScreen />);
      const language = root!.root.find(
        (node) =>
          String(node.type) === 'Pressable' &&
          node.props.testID === 'preference-locale',
      );
      await act(async () => language.props.onPress());
      const sheet = root!.root.findByProps({ testID: 'sheet-surface' });
      const group = sheet.findByType(Group);
      const frame = group.find((node) => String(node.type) === 'View');
      const style = flattenStyle(frame.props.style);
      expect(style).toMatchObject({
        borderColor: palettes[theme].edge,
        borderWidth: 1,
        overflow: 'hidden',
      });
      expect(
        Object.keys(style).filter((key) =>
          /^border(Top|Bottom|Left|Right)(Width|Color)$/.test(key),
        ),
      ).toEqual([]);
      const rows = group.findAll((node) => String(node.type) === 'Pressable');
      expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
        'Français',
        'English',
      ]);
      expect(
        flattenStyle(rows[0]!.props.style).borderBottomWidth,
      ).toBeGreaterThan(0);
      expect(flattenStyle(rows[1]!.props.style).borderBottomWidth).toBe(0);
    },
  );

  it('omits the plate calculator and safely handles links to the retired screen', async () => {
    mockState.searchParams = { section: 'tools' };
    await mount(<PreferencesScreen />);
    const labels = root!.root
      .findAll((n) => String(n.type) === 'Pressable')
      .map((n) => n.props.accessibilityLabel);
    expect(labels).not.toContain('Calculateur de disques');
    expect(labels).toContain('Intégrations');
    mockState.searchParams = { section: 'plates' };
    await mount(<PreferencesScreen />);
    expect(
      root!.root.findByProps({ testID: 'preference-haptics' }),
    ).toBeDefined();
  });

  it('defaults hapticsEnabled to true, supports setHapticsEnabled, and toggles in PreferencesScreen', async () => {
    expect(usePreferences.getState().hapticsEnabled).toBe(true);
    expect(
      preferencesSchema.parse({
        locale: 'fr',
        theme: 'light',
        weightUnit: 'kg',
        effort: 'RPE',
      }).hapticsEnabled,
    ).toBe(true);

    setHapticsEnabled(false);
    expect(usePreferences.getState().hapticsEnabled).toBe(false);
    usePreferences.getState().setHapticsEnabled(true);
    expect(usePreferences.getState().hapticsEnabled).toBe(true);

    mockState.searchParams = { section: 'settings' };
    await mount(<PreferencesScreen />);

    const hapticsRow = root!.root.find(
      (n) =>
        String(n.type) === 'Pressable' &&
        n.props.testID === 'preference-haptics',
    );
    expect(hapticsRow.props.accessibilityLabel).toBe('Retours haptiques');
    expect(hapticsRow.props.accessibilityState).toEqual({
      selected: true,
      disabled: false,
    });

    await act(async () => {
      await hapticsRow.props.onPress();
    });

    expect(mockState.settingsSave).toHaveBeenCalledWith(
      expect.objectContaining({ hapticsEnabled: false }),
    );
    expect(usePreferences.getState().hapticsEnabled).toBe(false);
  });
});

describe('Tab Bar 375 px & Floating Active Workout Banner', () => {
  it('floats the capsule over the content and moves pages in sync with the selected tab', async () => {
    await mount(<TabNavigation />);
    const options = root!.root.find((n) => String(n.type) === 'Tabs').props
      .screenOptions;
    expect(options.tabBarBackground).toBeTypeOf('function');
    expect(options.tabBarStyle).toMatchObject({
      position: 'absolute',
      backgroundColor: 'transparent',
      borderTopWidth: 0,
      elevation: 0,
      shadowOpacity: 0,
    });
    expect(options.animation).toBe('shift');
    expect(options.transitionSpec.config.duration).toBe(tabTransitionMs);
    const progress = { interpolate: (config: unknown) => config };
    const { sceneStyle } = options.sceneStyleInterpolator({
      current: { progress },
    });
    expect(sceneStyle.opacity.outputRange).toEqual([0, 1, 0]);
    const [left, right] = sceneStyle.transform[0].translateX.outputRange;
    expect(left).toBeLessThan(0);
    expect(right).toBe(-left);
    await mount(options.tabBarBackground());
    const capsule = root!.root.find((n) => String(n.type) === 'View');
    expect(flattenStyle(capsule.props.style)).toMatchObject({
      backgroundColor: palettes.light.navigation,
      height: 60,
      borderRadius: 999,
    });
  });

  it('allows the last row to scroll clear of the overlay without adding space to a nested sheet', async () => {
    const { bar } = dockLayout(375, 34, 5, true);
    await mount(
      <PageBottomInsetContext.Provider value={bar.height}>
        <Page>
          <Page />
        </Page>
      </PageBottomInsetContext.Provider>,
    );
    const [page, sheet] = root!.root.findAll(
      (node) => String(node.type) === 'ScrollView',
    );
    expect(page!.props.scrollIndicatorInsets.bottom).toBe(bar.height);
    expect(
      flattenStyle(page!.props.contentContainerStyle).paddingBottom,
    ).toBeGreaterThan(bar.height);
    expect(sheet!.props.scrollIndicatorInsets).toBeUndefined();
    expect(
      flattenStyle(sheet!.props.contentContainerStyle).paddingBottom,
    ).toBeLessThan(bar.height);
  });

  it('does not animate the page when reduced motion is enabled', async () => {
    mockState.reducedMotion = true;
    await mount(<TabNavigation />);
    const options = root!.root.find((n) => String(n.type) === 'Tabs').props
      .screenOptions;
    expect(options.animation).toBe('none');
    expect(options.transitionSpec).toBeUndefined();
    expect(options.sceneStyleInterpolator).toBeUndefined();
  });

  it.each([320, 343, 375, 390, 393, 430, 768])(
    'keeps one expanded tab and four reachable icons inside the dock at %i px',
    (width) => {
      const { item, extra, bar } = dockLayout(
        width,
        34,
        5,
        isCompactTabBar(width),
      );
      expect(item).toBeGreaterThanOrEqual(44);
      expect(item + extra).toBeGreaterThanOrEqual(100);
      expect(5 * item + extra + 2 * bar.paddingHorizontal).toBeCloseTo(
        bar.width,
      );
      expect(bar.width).toBeLessThan(width);
      expect(bar.start).toBe(bar.end);
      expect(bar.start + bar.width + bar.end).toBeCloseTo(width);
      expect(bar.paddingBottom).toBeGreaterThanOrEqual(34);
      expect(
        bar.height - bar.paddingTop - bar.paddingBottom,
      ).toBeGreaterThanOrEqual(44);
    },
  );

  it('passes through all six tab names, links and press handlers while only expanding the selected tab', async () => {
    await mount(<TabNavigation />);
    const screens = root!.root.findAll((n) => String(n.type) === 'TabsScreen');
    expect(screens.map((n) => n.props.options.tabBarButtonTestID)).toEqual([
      'tab-index',
      'tab-feed',
      'tab-diary',
      'tab-train',
      'tab-progress',
      'tab-profile',
    ]);
    const onPress = vi.fn();
    const onLongPress = vi.fn();
    const buttons = screens.map(({ props: { name, options } }, index) =>
      options.tabBarButton({
        testID: options.tabBarButtonTestID,
        'aria-label': options.tabBarAccessibilityLabel,
        'aria-selected': index === 3,
        href: '/' + name,
        onPress,
        onLongPress,
      }),
    );
    await mount(
      <>
        {buttons.map((node, i) => (
          <React.Fragment key={i}>{node}</React.Fragment>
        ))}
      </>,
    );
    const controls = root!.root.findAll(
      (n) => String(n.type) === 'PlatformPressable',
    );
    expect(controls.map((n) => n.props['aria-label'])).toEqual([
      'Aujourd’hui',
      'Fil',
      'Journal',
      'Séance',
      'Progrès',
      'Profil',
    ]);
    const { item, extra } = dockLayout(375, 34, 6, true);
    for (const [i, control] of controls.entries()) {
      expect(control.parent!.props.style.width).toBeCloseTo(
        i === 3 ? item + extra : item,
      );
    }
    expect(controls[3]!.props.href).toBe('/train');
    controls[3]!.props.onLongPress();
    controls[5]!.props.onPress();
    expect(onLongPress).toHaveBeenCalledOnce();
    expect(onPress).toHaveBeenCalledOnce();
  });

  it('uses compact Accueil label up to 390 px and shows floating resume banner off the train tab', async () => {
    expect(isCompactTabBar(375, 1)).toBe(true);
    expect(isCompactTabBar(390, 1)).toBe(true);
    expect(isCompactTabBar(414, 1)).toBe(false);
    expect(isOnTrainTab('/train')).toBe(true);
    expect(isOnTrainTab('/diary')).toBe(false);

    mockState.width = 375;
    mockState.pathname = '/diary';
    mockState.activeWorkout = { id: 'w-1', title: 'Push Day' };

    await mount(<TabNavigation />);

    const screens = root!.root.findAll((n) => String(n.type) === 'TabsScreen');
    const indexScreen = screens.find((n) => n.props.name === 'index');
    expect(indexScreen?.props.options.tabBarLabel).toBe('Accueil');

    const banner = root!.root.find(
      (n) => n.props.testID === 'active-workout-floating-banner',
    );
    expect(renderedText(banner)).toContain('Continuer la séance');
    expect(renderedText(banner)).toContain('Push Day');

    await act(async () => {
      banner.props.onPress();
    });
    expect(mockState.routerPush).toHaveBeenCalledWith('/train');

    // Hidden on /train tab and never forces a hardcoded light StatusBar over light mode (US-6)
    mockState.pathname = '/train';
    await mount(<TabNavigation />);
    expect(
      root!.root.findAll((n) => String(n.type) === 'StatusBar'),
    ).toHaveLength(0);
    expect(
      root!.root.findAll(
        (n) => n.props.testID === 'active-workout-floating-banner',
      ),
    ).toHaveLength(0);

    // Hidden when no active workout
    mockState.activeWorkout = null;
    await mount(<TabNavigation />);
    expect(
      root!.root.findAll((n) => String(n.type) === 'StatusBar'),
    ).toHaveLength(0);
    mockState.pathname = '/';
    mockState.activeWorkout = null;
    await mount(<TabNavigation />);
    expect(
      root!.root.findAll(
        (n) => n.props.testID === 'active-workout-floating-banner',
      ),
    ).toHaveLength(0);
  });

  it('displays live elapsed clock and active rest countdown with 1s tick in ActiveWorkoutFloatingBanner (P3-02)', async () => {
    vi.useFakeTimers();
    try {
      const now = new Date('2026-09-08T12:05:30.000Z');
      vi.setSystemTime(now);
      mockState.pathname = '/diary';
      mockState.activeWorkout = {
        id: 'w-2',
        title: 'Upper Body',
        startedAt: '2026-09-08T12:00:00.000Z',
        restEndsAt: '2026-09-08T12:06:42.000Z',
      };
      await mount(<TabNavigation />);

      expect(
        renderedText(
          root!.root.findByProps({ testID: 'floating-banner-elapsed' }),
        ),
      ).toBe('05:30');
      expect(
        renderedText(
          root!.root.findByProps({ testID: 'floating-banner-rest' }),
        ),
      ).toBe('Repos 01:12');

      // Isolated 1s tick updates both elapsed and rest countdown
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(
        renderedText(
          root!.root.findByProps({ testID: 'floating-banner-elapsed' }),
        ),
      ).toBe('05:31');
      expect(
        renderedText(
          root!.root.findByProps({ testID: 'floating-banner-rest' }),
        ),
      ).toBe('Repos 01:11');

      // EN label and hidden rest pill once rest has expired
      await act(async () => {
        usePreferences.setState({ locale: 'en' });
      });
      expect(
        renderedText(
          root!.root.findByProps({ testID: 'floating-banner-rest' }),
        ),
      ).toBe('Rest 01:11');

      await act(async () => {
        vi.advanceTimersByTime(72_000);
      });
      expect(
        root!.root.findAll((n) => n.props.testID === 'floating-banner-rest'),
      ).toHaveLength(0);
      expect(
        renderedText(
          root!.root.findByProps({ testID: 'floating-banner-elapsed' }),
        ),
      ).toBe('06:43');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Welcome & Account polish', () => {
  it('renders FR/EN switcher on Welcome and accessible sign-in and registration without guest access', async () => {
    await mount(<Welcome />);

    const frBtn = root!.root.find(
      (n) => n.props.testID === 'welcome-locale-fr',
    );
    const enBtn = root!.root.find(
      (n) => n.props.testID === 'welcome-locale-en',
    );
    expect(flattenStyle(enBtn.props.style).minHeight).toBeGreaterThanOrEqual(
      44,
    );
    expect(frBtn.props.accessibilityState).toEqual({
      selected: true,
      disabled: false,
    });

    await act(async () => {
      enBtn.props.onPress();
    });
    expect(usePreferences.getState().locale).toBe('en');
    expect(mockState.settingsSave).toHaveBeenCalledWith(
      expect.objectContaining({ locale: 'en' }),
    );

    expect(root!.root.findAllByProps({ testID: 'welcome-guest' })).toHaveLength(
      0,
    );
    expect(root!.root.findByProps({ testID: 'welcome-login' })).toBeTruthy();
    const registerBtn = root!.root.findByProps({ testID: 'welcome-register' });
    expect(registerBtn.props.accessibilityState).toEqual({ disabled: false });
    expect(typeof registerBtn.props.style).toBe('function');
    const pressedRegisterStyle = flattenStyle(
      registerBtn.props.style({ pressed: true }),
    );
    expect(pressedRegisterStyle.opacity).toBeLessThan(1);
  });

  it('harmonizes password field height (48px), focus border, toggle accessibility, TextAction states & keyboard insets', async () => {
    mockState.searchParams = { mode: 'login' };
    await mount(<AccountRoute />);

    const scroll = root!.root.find((n) => String(n.type) === 'ScrollView');
    expect(scroll.props.automaticallyAdjustKeyboardInsets).toBe(true);

    const pwInput = root!.root.find((n) => n.props.testID === 'auth-password');
    expect(flattenStyle(pwInput.props.style).minHeight).toBe(48);
    expect(pwInput.props.secureTextEntry).toBe(true);

    const pwContainer = () =>
      root!.root.find((n) => n.props.testID === 'auth-password-container');
    expect(flattenStyle(pwContainer().props.style).borderColor).toBe(
      INPUT_BORDER_LIGHT,
    );

    await act(async () => {
      pwInput.props.onFocus();
    });
    expect(flattenStyle(pwContainer().props.style).borderColor).toBe(
      palettes.light.accent,
    );

    const toggle = () =>
      root!.root.find(
        (n) =>
          String(n.type) === 'Pressable' &&
          n.props.testID === 'auth-password-toggle',
      );
    expect(toggle().props.accessibilityLabel).toBe('Afficher le mot de passe');
    expect(toggle().props.accessibilityState).toEqual({
      disabled: false,
      selected: false,
    });

    await act(async () => {
      toggle().props.onPress();
    });
    expect(
      root!.root.find((n) => n.props.testID === 'auth-password').props
        .secureTextEntry,
    ).toBe(false);
    expect(toggle().props.accessibilityLabel).toBe('Masquer le mot de passe');
    expect(toggle().props.accessibilityState).toEqual({
      disabled: false,
      selected: true,
    });

    expect(root!.root.findAllByProps({ testID: 'auth-guest' })).toHaveLength(0);
    expect(root!.root.findAllByProps({ testID: 'auth-forgot' })).toHaveLength(
      0,
    );
    expect(root!.root.findByProps({ testID: 'auth-device-note' })).toBeTruthy();
    const switchAction = root!.root.find(
      (n) =>
        String(n.type) === 'Pressable' && n.props.testID === 'auth-switch-mode',
    );
    expect(switchAction.props.accessibilityState).toEqual({ disabled: false });
    expect(typeof switchAction.props.style).toBe('function');
    expect(
      flattenStyle(switchAction.props.style({ pressed: true })).opacity,
    ).toBeLessThan(1);
  });

  it('keeps 100% FR/EN parity across all new mineralCopy keys', () => {
    const frKeys = Object.keys(mineralCopyFr).sort();
    const enKeys = Object.keys(mineralCopyEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(tMineral('fr', 'mineral.tabs.continueWorkout')).toBe(
      'Continuer la séance',
    );
    expect(tMineral('en', 'mineral.tabs.continueWorkout')).toBe(
      'Continue workout',
    );
  });

  it('omits Continue on this device from Welcome and Account screens', async () => {
    mockState.cloudConfigured = true;
    await mount(<Welcome />);

    expect(
      root!.root.findAllByProps({ testID: 'welcome-device-mode' }),
    ).toHaveLength(0);
    expect(renderedText(root!.root)).not.toContain(
      'Continuer sur cet appareil',
    );

    mockState.searchParams = { mode: 'register' };
    await mount(<AccountRoute />);
    expect(
      root!.root.findAllByProps({ testID: 'auth-switch-storage' }),
    ).toHaveLength(0);
    expect(
      root!.root.findAllByProps({ testID: 'auth-device-note' }),
    ).toHaveLength(0);
  });

  it('defaults to system theme, renders Givre/Minuit switcher on Welcome, and swaps Cime artwork', async () => {
    expect(usePreferences.getInitialState().theme).toBe('system');

    usePreferences.setState({ theme: 'system' });
    mockState.colorScheme = 'light';
    await mount(<Welcome />);

    const lightRadio = root!.root.findByProps({
      testID: 'welcome-theme-light',
    });
    const darkRadio = root!.root.findByProps({ testID: 'welcome-theme-dark' });
    expect(
      flattenStyle(lightRadio.props.style).minHeight,
    ).toBeGreaterThanOrEqual(44);
    expect(lightRadio.props.accessibilityState).toEqual({
      selected: true,
      disabled: false,
    });
    expect(darkRadio.props.accessibilityState).toEqual({
      selected: false,
      disabled: false,
    });

    const heroImage = () => root!.root.find((n) => String(n.type) === 'Image');
    expect(String(heroImage().props.source)).toContain('cime-lake-light');

    await act(async () => {
      darkRadio.props.onPress();
    });
    expect(usePreferences.getState().theme).toBe('dark');
    expect(mockState.settingsSave).toHaveBeenCalledWith(
      expect.objectContaining({ theme: 'dark' }),
    );
    expect(String(heroImage().props.source)).toContain('cime-lake');
    expect(String(heroImage().props.source)).not.toContain('cime-lake-light');

    // System dark mode should immediately render Minuit + dark illustration
    usePreferences.setState({ theme: 'system' });
    mockState.colorScheme = 'dark';
    await mount(<Welcome />);
    expect(
      root!.root.findByProps({ testID: 'welcome-theme-dark' }).props
        .accessibilityState,
    ).toEqual({ selected: true, disabled: false });
    expect(String(heroImage().props.source)).not.toContain('cime-lake-light');

    // Switching back to Givre persists light theme and swaps back to frost illustration
    await act(async () => {
      root!.root.findByProps({ testID: 'welcome-theme-light' }).props.onPress();
    });
    expect(usePreferences.getState().theme).toBe('light');
    expect(mockState.settingsSave).toHaveBeenCalledWith(
      expect.objectContaining({ theme: 'light' }),
    );
    expect(String(heroImage().props.source)).toContain('cime-lake-light');
  });

  it('shows live 4-rule password checklist on Account register and enforces all rules', async () => {
    mockState.searchParams = { mode: 'register' };
    await mount(<AccountRoute />);

    const reqState = (key: string) =>
      root!.root.findByProps({ testID: `auth-pw-req-${key}` }).props
        .accessibilityState;
    expect(reqState('length')).toEqual({ checked: false });
    expect(reqState('upper')).toEqual({ checked: false });
    expect(reqState('digit')).toEqual({ checked: false });
    expect(reqState('special')).toEqual({ checked: false });

    const pwInput = () =>
      root!.root.find((n) => n.props.testID === 'auth-password');
    await act(async () => {
      pwInput().props.onChangeText('Abcdefg1');
    });
    expect(reqState('length')).toEqual({ checked: true });
    expect(reqState('upper')).toEqual({ checked: true });
    expect(reqState('digit')).toEqual({ checked: true });
    expect(reqState('special')).toEqual({ checked: false });

    await act(async () => {
      pwInput().props.onChangeText('Abcdefg1!');
    });
    expect(reqState('special')).toEqual({ checked: true });
  });

  it('renders Apple and Google OAuth buttons in cloud login/register and hides them in forgot/offline', async () => {
    mockState.cloudConfigured = false;
    mockState.searchParams = { mode: 'login' };
    await mount(<AccountRoute />);
    expect(
      root!.root.findAllByProps({ testID: 'auth-oauth-apple' }),
    ).toHaveLength(0);
    expect(
      root!.root.findAllByProps({ testID: 'auth-oauth-google' }),
    ).toHaveLength(0);

    mockState.cloudConfigured = true;
    await mount(<AccountRoute />);
    expect(root!.root.findByProps({ testID: 'auth-oauth-apple' })).toBeTruthy();
    expect(
      root!.root.findByProps({ testID: 'auth-oauth-google' }),
    ).toBeTruthy();

    mockState.searchParams = { mode: 'register' };
    await mount(<AccountRoute />);
    expect(root!.root.findByProps({ testID: 'auth-oauth-apple' })).toBeTruthy();
    expect(
      root!.root.findByProps({ testID: 'auth-oauth-google' }),
    ).toBeTruthy();

    mockState.searchParams = { mode: 'forgot' };
    await mount(<AccountRoute />);
    expect(
      root!.root.findAllByProps({ testID: 'auth-oauth-apple' }),
    ).toHaveLength(0);
  });
});
