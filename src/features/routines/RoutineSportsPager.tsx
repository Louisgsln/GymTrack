import {
  useEffect,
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

const sports = ['strength', 'running'] as const;
export type RoutineSport = (typeof sports)[number];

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
  const alignedWidth = useRef(0);
  const offset = useAnimatedValue(0);
  const indicatorX = useMemo(() => Animated.divide(offset, 2), [offset]);
  const trackScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: offset } } }], {
        useNativeDriver: true,
      }),
    [offset],
  );
  const [heights, setHeights] = useState<Partial<Record<RoutineSport, number>>>(
    {},
  );
  const pages = { strength, running };
  const labels = {
    strength: locale === 'fr' ? 'Muscu' : 'Strength',
    running: 'Running',
  };
  useEffect(() => {
    // Saving a session can select the opposite tab without a gesture.
    if (!width || alignedWidth.current !== width) return;
    pager.current?.scrollTo({
      x: sport === 'running' ? width : 0,
      animated: true,
    });
  }, [sport, width]);
  return (
    <View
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
              onPress={() => onChange(key)}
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
          // Realign the selected sport on initial layout and after a rotation.
          if (
            width !== alignedWidth.current &&
            Math.abs(contentWidth - 2 * width) < 1
          ) {
            alignedWidth.current = width;
            pager.current?.scrollTo({
              x: sport === 'running' ? width : 0,
              animated: false,
            });
          }
        }}
        onScrollEndDrag={({
          nativeEvent: { contentOffset, layoutMeasurement },
        }) => {
          // A drag that stops exactly at an edge can end without momentum.
          if (layoutMeasurement.width <= 0) return;
          if (contentOffset.x <= 0) onChange('strength');
          else if (contentOffset.x >= layoutMeasurement.width)
            onChange('running');
        }}
        onMomentumScrollEnd={({
          nativeEvent: { contentOffset, layoutMeasurement },
        }) => {
          if (layoutMeasurement.width > 0) {
            onChange(
              contentOffset.x >= layoutMeasurement.width / 2
                ? 'running'
                : 'strength',
            );
          }
        }}
        style={{ flexGrow: 0, height: heights[sport] }}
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
            style={[s.page, { width }]}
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
  track: { alignItems: 'flex-start' },
  page: { gap: 16, minHeight: 260 },
});
