import { useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tNutrition } from '../../i18n/nutritionCore';
import type { IconName } from '../../theme/icons';
import { useTheme } from '../../theme/useTheme';
import { radius } from '../../theme/radius';
import { triggerHaptic } from '../../utils/haptics';

const REVEAL = 112;

type Props = PropsWithChildren<{
  kind: 'meal' | 'food';
  id: string;
  revealedKey: string | null;
  onReveal: (id: string | null) => void;
  onDelete: () => void;
  deleteLabel?: string;
  locale: 'fr' | 'en';
  title: string;
  icon?: IconName;
}>;

type Phase = 'idle' | 'swiping' | 'ready';

function createRowResponder({
  rowKey,
  open,
  onReveal,
  onDelete,
  deleteAt,
  offset,
  setPhase,
}: Pick<Props, 'onReveal' | 'onDelete'> & {
  rowKey: string;
  open: boolean;
  deleteAt: number;
  offset: Animated.Value;
  setPhase: (phase: Phase) => void;
}) {
  const distance = (dx: number) => (open ? REVEAL : 0) - dx;
  let phase: Phase = 'idle';
  function updatePhase(next: Phase) {
    if (phase === next) return;
    phase = next;
    setPhase(next);
    if (next === 'ready') triggerHaptic('light');
  }
  return PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) =>
      numberActiveTouches === 1 &&
      (open || dx < 0) &&
      Math.abs(dx) > 9 &&
      Math.abs(dx) > Math.abs(dy) * 1.5,
    onPanResponderGrant: () => {
      offset.stopAnimation();
      updatePhase('swiping');
    },
    onPanResponderStart: (_, { numberActiveTouches }) => {
      if (numberActiveTouches > 1) updatePhase('idle');
    },
    onPanResponderMove: (_, { dx, dy }) => {
      if (phase === 'idle') return;
      const pull = distance(dx);
      offset.setValue(-Math.min(deleteAt, Math.max(0, pull)));
      updatePhase(pull >= deleteAt && -dx > Math.abs(dy) ? 'ready' : 'swiping');
    },
    onPanResponderRelease: (_, { dx, vx }) => {
      if (phase === 'idle') return;
      const shouldDelete = phase === 'ready' && distance(dx) >= deleteAt;
      updatePhase('idle');
      if (shouldDelete) {
        onDelete();
        return;
      }
      // A fast flick can reveal the action, but only a deep pull can delete.
      const travel = open ? dx : -dx;
      const speed = open ? vx : -vx;
      if (travel > REVEAL / 3 || (travel > 12 && speed > 0.5)) {
        onReveal(open ? null : rowKey);
      }
    },
    onPanResponderTerminate: () => updatePhase('idle'),
  });
}

export function SwipeableDiaryRow({
  id,
  kind,
  revealedKey,
  onReveal,
  onDelete,
  deleteLabel,
  locale,
  title,
  icon,
  children,
}: Props) {
  const c = useTheme();
  const rowKey = kind + ':' + id;
  const open = revealedKey === rowKey;
  const isFood = kind === 'food';
  const label = tNutrition(locale, 'nutrition.diary.entryDelete');
  const [offset] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(330);
  const [phase, setPhase] = useState<Phase>('idle');
  const dragging = phase !== 'idle';
  const ready = phase === 'ready';
  const deleteAt = Math.max(REVEAL + 60, Math.min(240, width * 0.65));

  useEffect(() => {
    if (dragging) return;
    const motion = Animated.timing(offset, {
      toValue: open ? -REVEAL : 0,
      duration: 160,
      useNativeDriver: Platform.OS !== 'web',
    });
    motion.start();
    return () => motion.stop();
  }, [dragging, offset, open]);

  const responder = useMemo(
    () =>
      createRowResponder({
        rowKey,
        open,
        onReveal,
        onDelete,
        deleteAt,
        offset,
        setPhase,
      }),
    [rowKey, open, onReveal, onDelete, deleteAt, offset],
  );

  return (
    <View
      testID={kind + '-swipe-' + id}
      style={[styles.clip, !isFood && styles.mealOffset]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      {...responder.panHandlers}
    >
      {(open || dragging) && (
        <Pressable
          accessible={false}
          style={[styles.summary, isFood && styles.foodInset]}
          onPress={() => onReveal(null)}
        >
          {icon && <Icon name={icon} color={c.accent} size={21} />}
          <AppText numberOfLines={2} style={[styles.name, { color: c.text }]}>
            {title}
          </AppText>
        </Pressable>
      )}
      <View style={styles.track} pointerEvents="none">
        <Animated.View
          style={[
            styles.fill,
            {
              backgroundColor: c.dangerFill,
              transform: [
                {
                  translateX: offset.interpolate({
                    inputRange: [-deleteAt, -REVEAL, 0],
                    outputRange: [0, width - REVEAL + 6, width - REVEAL + 6],
                  }),
                },
              ],
            },
          ]}
        />
      </View>
      <Pressable
        testID={kind + '-delete-' + id}
        accessibilityRole="button"
        accessibilityLabel={(deleteLabel ?? label) + ' · ' + title}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'yes' : 'no-hide-descendants'}
        disabled={!open || dragging}
        onPress={onDelete}
        style={({ pressed }) => [
          styles.delete,
          ready ? styles.full : styles.short,
          { opacity: pressed ? 0.75 : 1 },
        ]}
      >
        <AppText style={[styles.label, { color: c.onPrimary }]}>
          {ready
            ? tNutrition(locale, 'nutrition.diary.releaseToDelete')
            : label}
        </AppText>
      </Pressable>
      <Animated.View
        pointerEvents={open ? 'none' : 'auto'}
        accessibilityElementsHidden={open}
        importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
        style={{
          backgroundColor: isFood ? c.raised : c.surface,
          transform: [{ translateX: offset }],
          opacity: offset.interpolate({
            inputRange: [-REVEAL, -REVEAL / 3, 0],
            outputRange: [0, 1, 1],
            extrapolate: 'clamp',
          }),
        }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  mealOffset: { marginRight: -6 },
  foodInset: { paddingLeft: 13 },
  summary: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: REVEAL,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  name: { flexShrink: 1, fontSize: 15, fontWeight: '700', letterSpacing: -0.3 },
  track: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 0,
    right: 6,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  fill: { flex: 1, borderRadius: radius.md },
  full: { left: 0 },
  short: { width: REVEAL - 12 },
  delete: {
    position: 'absolute',
    right: 6,
    top: 4,
    bottom: 4,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  label: { fontSize: 14, fontWeight: '700' },
});
