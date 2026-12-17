import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  Animated,
  Pressable,
  type ScrollView,
  StyleSheet,
  useAnimatedValue,
  View,
} from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';

const gutter = 12;
const idleDelay = 140;
const sports = ['strength', 'running'] as const;
export type RoutineSport = (typeof sports)[number];

function nearestSport(x: number, width: number) {
  return x >= width / 2 ? 'running' : 'strength';
}

export function RoutineSportsPager({
  sport,
  onChange,
  strength,
  running,
}: {
  sport: RoutineSport;
  onChange: (sport: RoutineSport) => void;
  strength: ReactNode;
  running: ReactNode;
}) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const [width, setWidth] = useState(0);
  const stride = width ? width + gutter : 0;
  const alignedWidth = useRef(0);
  const position = useRef(0);
  const dragging = useRef(false);
  const target = useRef<RoutineSport | null>(null);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [resting, setResting] = useState<RoutineSport | null>(sport);
  const offset = useAnimatedValue(0);
  const indicatorX = useMemo(
    () => Animated.divide(offset, width ? (2 * stride) / width : 2),
    [offset, stride, width],
  );
  const [heights, setHeights] = useState<Partial<Record<RoutineSport, number>>>(
    {},
  );
  const pages = { strength, running };
  const labels = {
    strength: locale === 'fr' ? 'Muscu' : 'Strength',
    running: 'Running',
  };
  const cancelIdle = useCallback(() => {
    if (idle.current !== null) clearTimeout(idle.current);
    idle.current = null;
  }, []);
  useEffect(() => cancelIdle, [cancelIdle]);

  const settle = useCallback(
    (x: number, pageWidth: number) => {
      if (dragging.current || pageWidth <= 0) return;
      cancelIdle();
      const next = target.current ?? nearestSport(x, pageWidth);
      const edge = next === 'running' ? pageWidth : 0;
      target.current = null;
      position.current = edge;
      if (Math.abs(x - edge) > 0.5) {
        pager.current?.scrollTo({ x: edge, animated: false });
      }
      setResting(next);
      onChange(next);
    },
    [cancelIdle, onChange],
  );

  // A slow release or interrupted scroll may never emit momentum-end.
  // Wait for the native animation to stop rather than snapping mid-swipe.
  const waitForIdle = useCallback(
    (pageWidth: number) => {
      cancelIdle();
      idle.current = setTimeout(
        () => settle(position.current, pageWidth),
        idleDelay,
      );
    },
    [cancelIdle, settle],
  );

  const trackScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: offset } } }], {
        useNativeDriver: true,
      }),
    [offset],
  );
  useEffect(() => {
    if (!stride || resting !== null) return;
    const token = offset.addListener(({ value }) => {
      position.current = value;
      if (idle.current !== null) waitForIdle(stride);
    });
    return () => offset.removeListener(token);
  }, [offset, resting, stride, waitForIdle]);

  const slideTo = useCallback(
    (key: RoutineSport) => {
      if (!stride || alignedWidth.current !== stride) return;
      const x = key === 'running' ? stride : 0;
      if (
        !target.current &&
        Math.abs(position.current - x) <= 0.5 &&
        !dragging.current
      )
        return;
      dragging.current = false;
      target.current = key;
      setResting(null);
      pager.current?.scrollTo({ x, animated: true });
      waitForIdle(stride);
    },
    [stride, waitForIdle],
  );
  // Tab presses and saving a new session can both change the sport.
  useLayoutEffect(() => slideTo(sport), [slideTo, sport]);

  // While both lists are visible, let the taller one determine the height.
  const height = resting === sport ? heights[sport] : undefined;
  return (
    <View
      testID="routine-sports-layout"
      style={s.library}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
    >
      <View
        accessibilityRole="tablist"
        style={[s.tabs, { borderColor: c.border }]}
      >
        {sports.map((key) => {
          const selected = sport === key;
          const color = selected ? c.accent : c.muted;
          return (
            <Pressable
              key={key}
              testID={`routine-tab-${key}`}
              accessibilityRole="tab"
              accessibilityLabel={labels[key]}
              accessibilityState={{ selected }}
              onPress={() => (key === sport ? slideTo(key) : onChange(key))}
              style={({ pressed }) => [s.tab, pressed && { opacity: 0.65 }]}
            >
              <Icon
                name={key === 'running' ? 'runner' : 'dumbbell'}
                color={color}
                size={19}
              />
              <AppText style={[s.tabLabel, { color }]}>{labels[key]}</AppText>
            </Pressable>
          );
        })}
        <Animated.View
          pointerEvents="none"
          style={[s.indicator, { transform: [{ translateX: indicatorX }] }]}
        >
          <View style={[s.line, { backgroundColor: c.accent }]} />
        </Animated.View>
      </View>
      <View style={s.clip}>
        <Animated.ScrollView
          ref={pager}
          testID="routine-sports-pager"
          horizontal
          pagingEnabled
          bounces={false}
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={trackScroll}
          onContentSizeChange={(contentWidth) => {
            if (
              !stride ||
              stride === alignedWidth.current ||
              Math.abs(contentWidth - 2 * stride) >= 1
            )
              return;
            cancelIdle();
            alignedWidth.current = stride;
            dragging.current = false;
            target.current = null;
            position.current = sport === 'running' ? stride : 0;
            setResting(sport);
            pager.current?.scrollTo({ x: position.current, animated: false });
          }}
          onScrollBeginDrag={() => {
            cancelIdle();
            dragging.current = true;
            target.current = null;
            setResting(null);
          }}
          onScrollEndDrag={({
            nativeEvent: {
              contentOffset,
              layoutMeasurement,
              targetContentOffset,
            },
          }) => {
            dragging.current = false;
            const pageWidth = layoutMeasurement.width;
            if (pageWidth <= 0) return;
            const x = contentOffset.x;
            position.current = x;
            if (targetContentOffset)
              target.current = nearestSport(targetContentOffset.x, pageWidth);
            if (!targetContentOffset && (x <= 0 || x >= pageWidth)) {
              settle(x, pageWidth);
            } else {
              waitForIdle(pageWidth);
            }
          }}
          onMomentumScrollEnd={({
            nativeEvent: { contentOffset, layoutMeasurement },
          }) => settle(contentOffset.x, layoutMeasurement.width)}
          style={[s.viewport, { height }]}
          contentContainerStyle={s.track}
        >
          {sports.map((key) => (
            <View
              key={key}
              testID={`routine-page-${key}`}
              accessibilityElementsHidden={key !== sport}
              importantForAccessibility={
                key !== sport ? 'no-hide-descendants' : 'auto'
              }
              pointerEvents={key === sport ? 'auto' : 'none'}
              style={[s.page, { width: stride }]}
              onLayout={({ nativeEvent }) => {
                const { height, width: measured } = nativeEvent.layout;
                if (!measured) return;
                setHeights((prev) =>
                  prev[key] === height ? prev : { ...prev, [key]: height },
                );
              }}
            >
              {pages[key]}
            </View>
          ))}
        </Animated.ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  library: { gap: 14, width: '100%' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1 },
  tab: {
    flex: 1,
    minHeight: 46,
    paddingBottom: 6,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  tabLabel: { fontWeight: '700', fontSize: 16, flexShrink: 1 },
  indicator: {
    position: 'absolute',
    bottom: -1,
    left: 0,
    width: '50%',
    paddingHorizontal: 8,
  },
  line: { height: 3, borderRadius: 2 },
  clip: { overflow: 'hidden' },
  viewport: { flexGrow: 0, marginHorizontal: -gutter / 2 },
  track: { alignItems: 'flex-start' },
  page: { gap: 16, paddingHorizontal: gutter / 2, minHeight: 260 },
});
