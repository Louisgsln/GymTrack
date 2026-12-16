import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Icon } from '../../components/Icon';
import { AppText } from '../../components/AppText';
import { Label } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { dropTarget, type DropRect, type FolderRow } from './folderDrag';
export function FolderDragBoard({
  rows,
  pending,
  onDrop,
  controls,
}: {
  rows: FolderRow[];
  pending: boolean;
  onDrop(source: FolderRow, target: FolderRow): void;
  controls(row: FolderRow): ReactNode;
}) {
  const t = useTranslation();
  const theme = useTheme();
  const nodes = useRef(new Map<string, ComponentRef<typeof View>>());
  const drag = useRef<{
    source: FolderRow;
    x: number;
    y: number;
    rects: Promise<DropRect[]>;
  } | null>(null);
  const [visual, setVisual] = useState<{
    key: string;
    dx: number;
    dy: number;
  } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const cancel = () => {
    drag.current = null;
    setVisual(null);
    setHover(null);
  };
  useEffect(
    () => () => {
      drag.current = null;
    },
    [],
  );
  const start = (row: FolderRow, event: GestureResponderEvent) => {
    const { pageX: x, pageY: y } = event.nativeEvent;
    const rects = Promise.all(
      rows.map(
        (target) =>
          new Promise<DropRect | null>((resolve) => {
            const node = nodes.current.get(target.key);
            if (!node) {
              resolve(null);
              return;
            }
            const timeout = setTimeout(() => resolve(null), 300);
            node.measureInWindow((left, top, width, height) => {
              clearTimeout(timeout);
              resolve({ row: target, x: left, y: top, width, height });
            });
          }),
      ),
    ).then((values) => values.filter((v): v is DropRect => v !== null));
    drag.current = { source: row, x, y, rects };
    setVisual({ key: row.key, dx: 0, dy: 0 });
  };
  const move = (event: GestureResponderEvent) => {
    const current = drag.current;
    if (!current) return;
    const { pageX: x, pageY: y } = event.nativeEvent;
    setVisual({
      key: current.source.key,
      dx: x - current.x,
      dy: y - current.y,
    });
    void current.rects.then((rects) => {
      if (drag.current === current)
        setHover(dropTarget(current.source, rects, x, y)?.key ?? null);
    });
  };
  const release = async (event: GestureResponderEvent) => {
    const current = drag.current;
    if (!current) return;
    const { pageX: x, pageY: y } = event.nativeEvent;
    const rects = await current.rects;
    if (drag.current !== current) return;
    const target = dropTarget(current.source, rects, x, y);
    cancel();
    if (target && !pending) onDrop(current.source, target);
  };
  return (
    <View style={styles.board}>
      <Label muted>{t('folderDragHelp')}</Label>
      {rows.map((row) => {
        const dragging = visual?.key === row.key;
        const draggable = row.kind === 'folder' || row.kind === 'routine';
        return (
          <View
            key={row.key}
            nativeID={`drop-${row.key}`}
            collapsable={false}
            ref={(node) => {
              if (node) nodes.current.set(row.key, node);
              else nodes.current.delete(row.key);
            }}
            style={[
              styles.rowCard,
              {
                borderColor: hover === row.key ? theme.accent : theme.border,
                borderWidth: hover === row.key ? 2 : StyleSheet.hairlineWidth,
                backgroundColor:
                  row.kind === 'folder' || row.kind === 'root'
                    ? theme.surface
                    : theme.soft,
                zIndex: dragging ? 2 : 0,
              },
            ]}
          >
            <View style={styles.rowHeader}>
              <View style={styles.rowTitle}>
                <Label large={row.kind === 'folder' || row.kind === 'root'}>
                  {row.label}
                </Label>
              </View>
              {draggable && (
                <View
                  nativeID={`drag-${row.key}`}
                  testID={`drag-handle-${row.key}`}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={`${t('dragItem')} · ${row.label}`}
                  accessibilityHint={t('folderDragHelp')}
                  onStartShouldSetResponder={() => !pending}
                  onResponderGrant={(event) => start(row, event)}
                  onResponderMove={move}
                  onResponderRelease={(event) => {
                    void release(event);
                  }}
                  onResponderTerminationRequest={() => !drag.current}
                  onResponderTerminate={cancel}
                  style={[
                    styles.handle,
                    {
                      backgroundColor: dragging
                        ? theme.accent
                        : theme.iconSurface,
                      borderColor: dragging ? theme.accent : theme.iconEdge,
                      transform: dragging
                        ? [{ translateX: visual.dx }, { translateY: visual.dy }]
                        : [],
                    },
                  ]}
                >
                  {dragging ? (
                    <AppText
                      style={{
                        color: theme.accentText,
                        fontSize: 13,
                        fontWeight: '600',
                      }}
                    >
                      {t('draggingItem')}
                    </AppText>
                  ) : (
                    <Icon name="grip-lines" size={20} color={theme.accent} />
                  )}
                </View>
              )}
            </View>
            {controls(row)}
          </View>
        );
      })}
    </View>
  );
}
const styles = StyleSheet.create({
  board: { gap: 8 },
  rowCard: {
    padding: 12,
    borderRadius: radius.md,
    gap: 8,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowTitle: { flex: 1, minWidth: 0 },
  handle: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
