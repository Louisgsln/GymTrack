import React, { useContext } from 'react';
import * as RN from 'react-native';
import type { FlatListProps, ListRenderItemInfo } from 'react-native';
import { PageScrollContext } from './ui';

type RenderableSlot =
  | React.ComponentType<Record<string, never>>
  | React.ReactElement
  | null
  | undefined;

const noopSeparators: ListRenderItemInfo<never>['separators'] = {
  highlight: () => {},
  unhighlight: () => {},
  updateProps: () => {},
};

function isRenderableFlatList(
  candidate: unknown,
): candidate is typeof RN.FlatList {
  return (
    typeof candidate === 'function' ||
    (typeof candidate === 'object' && candidate !== null)
  );
}

function renderSlot(slot: RenderableSlot): React.ReactNode {
  if (slot == null) return null;
  if (React.isValidElement(slot)) return slot;
  if (typeof slot === 'function' || typeof slot === 'object') {
    return React.createElement(slot as React.ComponentType);
  }
  return null;
}

export type VirtualListProps<ItemT> = Omit<
  FlatListProps<ItemT>,
  'data' | 'ListHeaderComponent' | 'ListFooterComponent' | 'ListEmptyComponent'
> & {
  data: readonly ItemT[] | null | undefined;
  ListHeaderComponent?: FlatListProps<ItemT>['ListHeaderComponent'] | null;
  ListFooterComponent?: FlatListProps<ItemT>['ListFooterComponent'] | null;
  ListEmptyComponent?: FlatListProps<ItemT>['ListEmptyComponent'] | null;
};

/**
 * Thin FlatList wrapper with sensible virtualization defaults.
 *
 * - On native/web (and tests that mock `FlatList` as a real/function component),
 *   renders `RN.FlatList` directly for windowed 60fps virtualization.
 * - Automatically disables nested vertical scrolling (`scrollEnabled={false}`)
 *   when mounted inside a scrollable `<Page>`, avoiding React Native's
 *   `VirtualizedLists should never be nested inside plain ScrollViews` warning,
 *   while preserving full independent scrolling inside `<Page scrollable={false}>`
 *   or standalone containers.
 * - In unit tests that mock `react-native` without `FlatList` (or as a string),
 *   falls back cleanly to rendering header, items, separators, empty state, and
 *   footer so existing UI test suites remain 100% compatible.
 */
export function VirtualList<ItemT>({
  data,
  renderItem,
  keyExtractor,
  ListHeaderComponent,
  ListHeaderComponentStyle,
  ListFooterComponent,
  ListFooterComponentStyle,
  ListEmptyComponent,
  ItemSeparatorComponent,
  initialNumToRender = 10,
  maxToRenderPerBatch = 10,
  windowSize = 5,
  keyboardShouldPersistTaps = 'handled',
  scrollEnabled,
  removeClippedSubviews,
  showsVerticalScrollIndicator,
  horizontal,
  style,
  contentContainerStyle,
  testID,
  ...rest
}: VirtualListProps<ItemT>) {
  const insideScrollablePage = useContext(PageScrollContext);
  const resolvedScrollEnabled =
    scrollEnabled ?? (horizontal ? true : !insideScrollablePage);
  const isAndroid = 'Platform' in RN && RN.Platform?.OS === 'android';
  // On Android, clipping subviews on a non-scrolling nested FlatList can drop
  // offscreen rows; enable it by default only when this FlatList owns scrolling.
  const resolvedRemoveClipped =
    removeClippedSubviews ?? (isAndroid && resolvedScrollEnabled);
  const resolvedShowIndicator =
    showsVerticalScrollIndicator ?? (resolvedScrollEnabled ? undefined : false);

  const flatListCandidate = 'FlatList' in RN ? RN.FlatList : undefined;
  if (isRenderableFlatList(flatListCandidate)) {
    const FlatListComponent = flatListCandidate;
    return (
      <FlatListComponent
        {...rest}
        testID={testID}
        data={data ?? undefined}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        horizontal={horizontal}
        ListHeaderComponent={ListHeaderComponent ?? undefined}
        ListHeaderComponentStyle={ListHeaderComponentStyle}
        ListFooterComponent={ListFooterComponent ?? undefined}
        ListFooterComponentStyle={ListFooterComponentStyle}
        ListEmptyComponent={ListEmptyComponent ?? undefined}
        ItemSeparatorComponent={ItemSeparatorComponent}
        initialNumToRender={initialNumToRender}
        maxToRenderPerBatch={maxToRenderPerBatch}
        windowSize={windowSize}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        scrollEnabled={resolvedScrollEnabled}
        removeClippedSubviews={resolvedRemoveClipped}
        showsVerticalScrollIndicator={resolvedShowIndicator}
        style={style}
        contentContainerStyle={contentContainerStyle}
      />
    );
  }

  const header = renderSlot(ListHeaderComponent);
  const footer = renderSlot(ListFooterComponent);
  const empty = renderSlot(ListEmptyComponent);
  const items = data ?? [];

  return (
    <RN.View testID={testID} style={[style, contentContainerStyle]}>
      {header != null &&
        (ListHeaderComponentStyle ? (
          <RN.View style={ListHeaderComponentStyle}>{header}</RN.View>
        ) : (
          header
        ))}
      {items.length === 0
        ? empty
        : items.map((item, index) => {
            const key = keyExtractor
              ? keyExtractor(item, index)
              : String(index);
            return (
              <React.Fragment key={key}>
                {index > 0 && ItemSeparatorComponent
                  ? renderSlot(ItemSeparatorComponent as RenderableSlot)
                  : null}
                {renderItem
                  ? renderItem({
                      item,
                      index,
                      separators: noopSeparators,
                    })
                  : null}
              </React.Fragment>
            );
          })}
      {footer != null &&
        (ListFooterComponentStyle ? (
          <RN.View style={ListFooterComponentStyle}>{footer}</RN.View>
        ) : (
          footer
        ))}
    </RN.View>
  );
}
