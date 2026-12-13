import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { useTranslation } from '../i18n/useTranslation';
import { useTheme } from '../theme/useTheme';
import { triggerHaptic } from '../utils/haptics';
import { AppText } from './AppText';
import { Icon } from './Icon';

const ROW_HEIGHT = 76;

function dragPosition(from: number, delta: number, count: number) {
  const center = Math.max(
    0,
    Math.min((count - 1) * ROW_HEIGHT, from * ROW_HEIGHT + delta),
  );
  return {
    from,
    to: Math.round(center / ROW_HEIGHT),
    offset: center - from * ROW_HEIGHT,
  };
}

type Drag = {
  from: number;
  startY: number;
  startScroll: number;
  delta: number;
};

function moveRow<T>(rows: T[], from: number, to: number) {
  if (from === to || to < 0 || to >= rows.length) return rows;
  const next = rows.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

interface Props<T> {
  prefix: string;
  rows: T[];
  disabled: boolean;
  rowId: (entry: T) => string;
  rowName: (entry: T) => string;
  renderContent: (entry: T, name: string) => ReactNode;
  onOrder: (rows: T[]) => void;
  // Grouped rows such as supersets can supply their own moves and numbering.
  reorder?: (rows: T[], from: number, to: number) => T[];
  numbers?: (rows: T[]) => Record<string, string>;
}

export function ReorderList<T>({
  prefix,
  rows,
  disabled,
  rowId,
  rowName,
  renderContent,
  onOrder,
  reorder = moveRow,
  numbers,
}: Props<T>) {
  const t = useTranslation();
  const c = useTheme();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  const height = useRef(0);
  const gesture = useRef<Drag | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [drag, setDrag] = useState<ReturnType<typeof dragPosition> | null>(
    null,
  );
  const from = drag?.from;
  const to = drag?.to;
  const slots = useMemo(() => {
    const preview =
      from === undefined || to === undefined ? rows : reorder(rows, from, to);
    const labels = numbers?.(preview);
    return new Map(
      preview.map((entry, index) => {
        const id = rowId(entry);
        return [id, { index, number: labels?.[id] ?? String(index + 1) }];
      }),
    );
  }, [rows, from, to, rowId, numbers, reorder]);

  const stopScrolling = () => {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stopScrolling, []);

  const position = (current: Drag) =>
    dragPosition(
      current.from,
      current.delta + scrollY.current - current.startScroll,
      rows.length,
    );

  const start = (index: number, y: number) => {
    if (disabled || gesture.current) return;
    const current = {
      from: index,
      startY: y,
      startScroll: scrollY.current,
      delta: 0,
    };
    gesture.current = current;
    setDrag(position(current));
    triggerHaptic('light');
  };

  const move = (event: GestureResponderEvent) => {
    const current = gesture.current;
    if (!current) return;
    current.delta = event.nativeEvent.pageY - current.startY;
    setDrag(position(current));
    const viewport = height.current;
    const limit = rows.length * ROW_HEIGHT - viewport;
    if (!viewport || limit <= 0 || timer.current !== null) return;
    // Keep scrolling while the user holds the handle near an edge, including
    // when the finger is stationary and no further move events arrive.
    timer.current = setInterval(() => {
      const y =
        (current.from + 0.5) * ROW_HEIGHT - current.startScroll + current.delta;
      const edge = Math.min(60, viewport / 3);
      const speed = y < edge ? y - edge : Math.max(0, y - viewport + edge);
      const next = Math.max(
        0,
        Math.min(
          limit,
          scrollY.current + Math.max(-14, Math.min(14, speed * 0.32)),
        ),
      );
      if (next === scrollY.current) return stopScrolling();
      scrollY.current = next;
      scroll.current?.scrollTo({ y: next, animated: false });
      setDrag(position(current));
    }, 16);
  };

  const cancel = () => {
    stopScrolling();
    gesture.current = null;
    setDrag(null);
  };
  const release = (event: GestureResponderEvent) => {
    const current = gesture.current;
    if (!current) return;
    if (Number.isFinite(event.nativeEvent.pageY))
      current.delta = event.nativeEvent.pageY - current.startY;
    const result = position(current);
    cancel();
    if (!disabled && result.from !== result.to) {
      onOrder(reorder(rows, result.from, result.to));
      triggerHaptic('light');
    }
  };

  return (
    <ScrollView
      ref={scroll}
      testID={prefix + '-order-list'}
      style={s.list}
      scrollEnabled={!drag}
      disableScrollViewPanResponder={!!drag}
      scrollEventThrottle={16}
      removeClippedSubviews={false}
      onLayout={(event) => {
        height.current = event.nativeEvent.layout.height;
      }}
      onScroll={(event) => {
        if (!gesture.current)
          scrollY.current = Math.max(0, event.nativeEvent.contentOffset.y);
      }}
    >
      {rows.map((entry, index) => {
        const id = rowId(entry);
        const active = drag?.from === index;
        const slot = slots.get(id)!;
        const name = rowName(entry);
        const translateY = active
          ? drag.offset
          : (slot.index - index) * ROW_HEIGHT;
        return (
          <View
            key={id}
            style={[
              s.slot,
              { zIndex: active ? 2 : 0, transform: [{ translateY }] },
            ]}
          >
            <View
              style={[
                s.row,
                {
                  backgroundColor: active ? c.soft : c.raised,
                  borderColor: active ? c.accent : 'transparent',
                },
              ]}
            >
              <AppText
                style={[s.number, { color: c.accent }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {slot.number}
              </AppText>
              {renderContent(entry, name)}
              <View
                testID={`${prefix}-drag-${id}`}
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel={`${t('dragItem')} · ${name}`}
                accessibilityState={{ disabled }}
                accessibilityValue={{
                  min: 1,
                  now: slot.index + 1,
                  max: rows.length,
                }}
                accessibilityActions={[
                  { name: 'decrement', label: t('moveUp') },
                  { name: 'increment', label: t('moveDown') },
                ]}
                onAccessibilityAction={({ nativeEvent }) => {
                  if (disabled || gesture.current) return;
                  if (
                    nativeEvent.actionName !== 'increment' &&
                    nativeEvent.actionName !== 'decrement'
                  )
                    return;
                  const step = nativeEvent.actionName === 'increment' ? 1 : -1;
                  onOrder(reorder(rows, index, index + step));
                }}
                onStartShouldSetResponder={() => !disabled && !gesture.current}
                onResponderGrant={(event) =>
                  start(index, event.nativeEvent.pageY)
                }
                onResponderMove={move}
                onResponderRelease={release}
                onResponderTerminationRequest={() => false}
                onResponderTerminate={cancel}
                style={s.handle}
              >
                <View pointerEvents="none">
                  <Icon
                    name="grip-lines"
                    color={active ? c.accent : c.muted}
                    size={21}
                  />
                </View>
              </View>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

// Let the handle own the gesture in a touch browser, while the rest of
// the row retains the normal scroll behaviour of its parent.
const gestureStyle = { touchAction: 'none' } as const;
const s = StyleSheet.create({
  list: { flexGrow: 0, flexShrink: 1 },
  slot: { height: ROW_HEIGHT, paddingVertical: 4 },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    gap: 8,
    paddingLeft: 8,
    paddingRight: 2,
    borderWidth: 1.5,
  },
  number: { width: 23, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  handle: {
    width: 46,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    ...gestureStyle,
  },
});
