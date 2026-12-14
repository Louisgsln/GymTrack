import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tGrocery, type GroceryMessageKey } from '../../i18n/grocery';
import {
  unconfiguredGroceryProvider,
  type GroceryCartExportResult,
  type GroceryProvider,
} from '../../providers/groceryProvider';
import {
  exportGroceryListPortable,
  formatStructuredChecklist,
  groupGroceryItemsByCategory,
  type AddGroceryItemInput,
} from '../../services/groceryList';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  groceryCategories,
  groceryUnits,
  type GroceryCategory,
  type GroceryItem,
  type GroceryList,
  type GroceryUnit,
} from '../../types/planningPhotos';

export interface GroceryListViewProps {
  list: GroceryList | null;
  items: readonly GroceryItem[];
  locale?: 'fr' | 'en';
  provider?: GroceryProvider;
  showEmptyCategories?: boolean;
  onToggleChecked?: (
    itemId: string,
    nextChecked: boolean,
  ) => Promise<void> | void;
  onToggleInPantry?: (
    itemId: string,
    nextInPantry: boolean,
  ) => Promise<void> | void;
  onAddItem?: (input: AddGroceryItemInput) => Promise<void> | void;
  onDeleteItem?: (itemId: string) => Promise<void> | void;
  onUndoDeleteItem?: (item: GroceryItem) => Promise<void> | void;
  onDeleteList?: (listId: string) => Promise<void> | void;
  onTransferCheckedToPantry?: (listId: string) => Promise<void> | void;
  onShareChecklist?: (
    text: string,
    portableJson: string,
  ) => Promise<void> | void;
  onExportToProvider?: (
    result: GroceryCartExportResult,
  ) => Promise<void> | void;
}

function formatQty(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function GroceryListView({
  list,
  items,
  locale = 'fr',
  provider = unconfiguredGroceryProvider,
  showEmptyCategories = false,
  onToggleChecked,
  onToggleInPantry,
  onAddItem,
  onDeleteItem,
  onUndoDeleteItem,
  onDeleteList,
  onTransferCheckedToPantry,
  onShareChecklist,
  onExportToProvider,
}: GroceryListViewProps) {
  const c = useTheme();
  const t = (
    key: GroceryMessageKey,
    params?: Record<string, string | number>,
  ) => tGrocery(locale, key, params);

  const [hidePantryItems, setHidePantryItems] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [quantityInput, setQuantityInput] = useState('1');
  const [unitInput, setUnitInput] = useState<GroceryUnit>('g');
  const [categoryInput, setCategoryInput] =
    useState<GroceryCategory>('PRODUCE');
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [lastDeletedItem, setLastDeletedItem] = useState<GroceryItem | null>(
    null,
  );
  const [confirmDeleteList, setConfirmDeleteList] = useState(false);
  const [sharedPreview, setSharedPreview] = useState<string | null>(null);
  const [providerResult, setProviderResult] =
    useState<GroceryCartExportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);

  const activeItems = useMemo(
    () => items.filter((item) => !item.deletedAt),
    [items],
  );

  const visibleItems = useMemo(
    () =>
      hidePantryItems
        ? activeItems.filter((item) => !item.alreadyInPantry)
        : activeItems,
    [activeItems, hidePantryItems],
  );

  const uncheckedVisibleItems = useMemo(
    () => visibleItems.filter((item) => !item.checked),
    [visibleItems],
  );

  const checkedVisibleItems = useMemo(
    () =>
      visibleItems
        .filter((item) => item.checked)
        .sort(
          (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
        ),
    [visibleItems],
  );

  const grouped = useMemo(
    () =>
      groupGroceryItemsByCategory(uncheckedVisibleItems, {
        includeEmpty: showEmptyCategories,
      }),
    [uncheckedVisibleItems, showEmptyCategories],
  );

  const checkedCount = activeItems.filter((item) => item.checked).length;
  const inPantryCount = activeItems.filter(
    (item) => item.alreadyInPantry,
  ).length;
  const isProviderConfigured = provider.isConfigured();

  const runLocked = async (work: () => Promise<void>) => {
    if (lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    setActionError(null);
    try {
      await work();
    } catch {
      setActionError(t('grocery.errorGeneric'));
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  };

  const handleToggleChecked = (item: GroceryItem) => {
    if (!onToggleChecked) return;
    void runLocked(async () => {
      await onToggleChecked(item.id, !item.checked);
    });
  };

  const handleToggleInPantry = (item: GroceryItem) => {
    if (!onToggleInPantry) return;
    void runLocked(async () => {
      await onToggleInPantry(item.id, !item.alreadyInPantry);
    });
  };

  const handleDelete = (item: GroceryItem) => {
    if (!onDeleteItem) return;
    void runLocked(async () => {
      await onDeleteItem(item.id);
      setLastDeletedItem(item);
      setActionFeedback(null);
    });
  };

  const handleUndoDelete = () => {
    if (!lastDeletedItem) return;
    const itemToRestore = lastDeletedItem;
    void runLocked(async () => {
      if (onUndoDeleteItem) {
        await onUndoDeleteItem(itemToRestore);
      } else if (onAddItem) {
        await onAddItem({
          name: itemToRestore.name,
          quantity: itemToRestore.quantity,
          unit: itemToRestore.unit,
          category: itemToRestore.category,
          checked: itemToRestore.checked,
          alreadyInPantry: itemToRestore.alreadyInPantry,
          ...(itemToRestore.note ? { note: itemToRestore.note } : {}),
        });
      }
      setLastDeletedItem(null);
    });
  };

  const handleDeleteListConfirm = () => {
    if (!list || !onDeleteList) return;
    void runLocked(async () => {
      await onDeleteList(list.id);
      setConfirmDeleteList(false);
    });
  };

  const handleTransferToPantry = () => {
    if (!list || !onTransferCheckedToPantry || checkedCount === 0) return;
    const count = checkedCount;
    void runLocked(async () => {
      await onTransferCheckedToPantry(list.id);
      setActionFeedback(t('grocery.list.transferToPantrySuccess', { count }));
    });
  };

  const handleAddSubmit = () => {
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setFormError(t('grocery.list.validationNameRequired'));
      return;
    }
    const parsedQty = Number(quantityInput.replace(',', '.'));
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setFormError(t('grocery.list.validationQuantityPositive'));
      return;
    }
    setFormError(null);
    if (!onAddItem) return;
    const trimmedNote = noteInput.trim();
    void runLocked(async () => {
      await onAddItem({
        name: trimmedName,
        quantity: parsedQty,
        unit: unitInput,
        category: categoryInput,
        ...(trimmedNote ? { note: trimmedNote } : {}),
      });
      setNameInput('');
      setQuantityInput('1');
      setNoteInput('');
    });
  };

  const handleShare = () => {
    if (!list) return;
    const text = formatStructuredChecklist(list, activeItems, locale);
    const portableJson = exportGroceryListPortable(list, activeItems);
    setSharedPreview(text);
    if (!onShareChecklist) return;
    void runLocked(async () => {
      await onShareChecklist(text, portableJson);
    });
  };

  const handleExportToProvider = () => {
    if (!list) return;
    void runLocked(async () => {
      const result = await provider.exportCart(list, activeItems);
      setProviderResult(result);
      if (onExportToProvider) {
        await onExportToProvider(result);
      }
    });
  };

  if (!list) {
    return (
      <Card>
        <Label large>{t('grocery.list.title')}</Label>
        <Label muted>{t('grocery.list.emptyList')}</Label>
      </Card>
    );
  }

  const providerStatusMessage = (() => {
    if (providerResult) {
      if (providerResult.status === 'OK') {
        return t('grocery.provider.statusExported', { name: provider.name });
      }
      if (providerResult.status === 'OFFLINE') {
        return t('grocery.provider.statusOffline');
      }
      if (providerResult.status === 'UNAVAILABLE') {
        return t('grocery.provider.statusUnavailable');
      }
      return t('grocery.provider.statusConfigRequired');
    }
    return isProviderConfigured
      ? t('grocery.provider.statusReady', { name: provider.name })
      : t('grocery.provider.statusConfigRequired');
  })();

  return (
    <View style={styles.container}>
      <Card>
        <View style={styles.header}>
          <Label large>{list.name}</Label>
          <Label muted>
            {t('grocery.list.progress', {
              checked: checkedCount,
              total: activeItems.length,
            })}
            {inPantryCount > 0
              ? ` · ${t('grocery.list.inPantryCount', { count: inPantryCount })}`
              : ''}
          </Label>
        </View>

        <Row>
          <Button
            title={t('grocery.share.button')}
            disabled={busy}
            onPress={handleShare}
          />
          {inPantryCount > 0 ? (
            <Button
              title={
                hidePantryItems
                  ? t('grocery.list.showPantry')
                  : t('grocery.list.hidePantry')
              }
              secondary
              selected={hidePantryItems}
              disabled={busy}
              onPress={() => setHidePantryItems((prev) => !prev)}
            />
          ) : null}
          {onTransferCheckedToPantry && checkedCount > 0 ? (
            <Button
              title={t('grocery.list.transferToPantry', {
                count: checkedCount,
              })}
              disabled={busy}
              onPress={handleTransferToPantry}
            />
          ) : null}
          {onDeleteList && !confirmDeleteList ? (
            <Button
              title={t('grocery.list.deleteList')}
              secondary
              disabled={busy}
              onPress={() => setConfirmDeleteList(true)}
            />
          ) : null}
        </Row>

        {onDeleteList && confirmDeleteList ? (
          <View
            testID="grocery-delete-list-confirm-box"
            style={[
              styles.undoBanner,
              { backgroundColor: c.background, borderColor: c.danger },
            ]}
          >
            <Label>{t('grocery.list.deleteListPrompt')}</Label>
            <Row>
              <Button
                title={t('grocery.list.deleteListConfirm')}
                disabled={busy}
                onPress={handleDeleteListConfirm}
              />
              <Button
                title={t('grocery.list.deleteListCancel')}
                secondary
                disabled={busy}
                onPress={() => setConfirmDeleteList(false)}
              />
            </Row>
          </View>
        ) : null}

        {lastDeletedItem ? (
          <View
            testID="grocery-undo-banner"
            style={[
              styles.undoBanner,
              { backgroundColor: c.background, borderColor: c.accent },
            ]}
          >
            <Text style={[styles.undoText, { color: c.text }]}>
              {t('grocery.list.undoDeleted', { name: lastDeletedItem.name })}
            </Text>
            <Button
              title={t('grocery.list.undoButton')}
              secondary
              disabled={busy}
              onPress={handleUndoDelete}
            />
          </View>
        ) : null}

        {actionFeedback ? (
          <Text style={[styles.feedbackText, { color: c.accent }]}>
            {actionFeedback}
          </Text>
        ) : null}

        {actionError ? (
          <Text style={[styles.errorText, { color: c.danger }]}>
            {actionError}
          </Text>
        ) : null}

        {sharedPreview ? (
          <View
            style={[
              styles.previewBox,
              { backgroundColor: c.background, borderColor: c.border },
            ]}
          >
            <Label muted>{t('grocery.share.previewTitle')}</Label>
            <Text style={[styles.previewText, { color: c.text }]}>
              {sharedPreview}
            </Text>
          </View>
        ) : null}
      </Card>

      {/* Categorized Grocery Sections (unchecked items first, §122, P2-12) */}
      {grouped.length === 0 && checkedVisibleItems.length === 0 ? (
        <Card>
          <Label muted>{t('grocery.list.emptyItems')}</Label>
        </Card>
      ) : (
        <>
          {grouped.map((group) => (
            <Card key={group.category}>
              <View style={styles.sectionHeader}>
                <Label large>{t(`grocery.category.${group.category}`)}</Label>
                <Label muted>
                  {t('grocery.list.categoryCount', {
                    count: group.items.length,
                  })}
                </Label>
              </View>

              {group.items.map((item) => {
                const qtyLabel = `${formatQty(item.quantity)} ${t(`grocery.unit.${item.unit}`)}`;
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.itemRow,
                      { backgroundColor: c.background, borderColor: c.border },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityLabel={t(
                        item.checked
                          ? 'grocery.list.uncheckItem'
                          : 'grocery.list.checkItem',
                        { name: item.name },
                      )}
                      accessibilityState={{
                        checked: item.checked,
                        disabled: busy || !onToggleChecked,
                      }}
                      disabled={busy || !onToggleChecked}
                      onPress={() => handleToggleChecked(item)}
                      style={styles.itemPressableMain}
                    >
                      <View
                        style={[
                          styles.checkboxBox,
                          {
                            borderColor: item.checked ? c.accent : c.border,
                            backgroundColor: item.checked
                              ? c.accent
                              : c.surface,
                          },
                        ]}
                      >
                        {item.checked ? (
                          <Icon name="check" size={16} color={c.accentText} />
                        ) : null}
                      </View>
                      <View style={styles.itemInfo}>
                        <Text
                          style={[
                            styles.itemTitle,
                            {
                              color: item.checked ? c.muted : c.text,
                              textDecorationLine: item.checked
                                ? 'line-through'
                                : 'none',
                            },
                          ]}
                        >
                          {item.name} — {qtyLabel}
                        </Text>
                        {item.alreadyInPantry ? (
                          <Text style={[styles.badge, { color: c.accent }]}>
                            {t('grocery.list.inPantryTag')}
                          </Text>
                        ) : null}
                        {item.note ? (
                          <Text style={[styles.metaText, { color: c.muted }]}>
                            {item.note}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>

                    <View style={styles.itemCompactActions}>
                      {onToggleInPantry ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t(
                            item.alreadyInPantry
                              ? 'grocery.list.removeInPantry'
                              : 'grocery.list.toggleInPantry',
                            { name: item.name },
                          )}
                          accessibilityState={{
                            selected: item.alreadyInPantry,
                            disabled: busy,
                          }}
                          disabled={busy}
                          onPress={() => handleToggleInPantry(item)}
                          style={[
                            styles.compactActionChip,
                            {
                              backgroundColor: item.alreadyInPantry
                                ? c.soft
                                : c.raised,
                              borderColor: item.alreadyInPantry
                                ? c.accent
                                : c.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.compactActionText,
                              {
                                color: item.alreadyInPantry ? c.accent : c.text,
                              },
                            ]}
                          >
                            {t('grocery.list.alreadyHave')}
                          </Text>
                        </Pressable>
                      ) : null}
                      {onDeleteItem ? (
                        <Pressable
                          testID={`grocery-delete-item-${item.id}`}
                          accessibilityRole="button"
                          accessibilityLabel={t('grocery.list.deleteItem', {
                            name: item.name,
                          })}
                          accessibilityState={{ disabled: busy }}
                          disabled={busy}
                          onPress={() => handleDelete(item)}
                          style={[
                            styles.compactIconBtn,
                            {
                              backgroundColor: c.raised,
                              borderColor: c.border,
                            },
                          ]}
                        >
                          <Icon name="x" size={16} color={c.muted} />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </Card>
          ))}

          {checkedVisibleItems.length > 0 ? (
            <Card>
              <View
                testID="grocery-in-cart-section"
                style={styles.sectionHeader}
              >
                <Label large>
                  {t('grocery.list.inCartTitle', {
                    count: checkedVisibleItems.length,
                  })}
                </Label>
                <Label muted>
                  {t('grocery.list.categoryCount', {
                    count: checkedVisibleItems.length,
                  })}
                </Label>
              </View>

              {checkedVisibleItems.map((item) => {
                const qtyLabel = `${formatQty(item.quantity)} ${t(`grocery.unit.${item.unit}`)}`;
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.itemRow,
                      { backgroundColor: c.background, borderColor: c.border },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityLabel={t('grocery.list.uncheckItem', {
                        name: item.name,
                      })}
                      accessibilityState={{
                        checked: true,
                        disabled: busy || !onToggleChecked,
                      }}
                      disabled={busy || !onToggleChecked}
                      onPress={() => handleToggleChecked(item)}
                      style={styles.itemPressableMain}
                    >
                      <View
                        style={[
                          styles.checkboxBox,
                          {
                            borderColor: c.accent,
                            backgroundColor: c.accent,
                          },
                        ]}
                      >
                        <Icon name="check" size={16} color={c.accentText} />
                      </View>
                      <View style={styles.itemInfo}>
                        <Text
                          style={[
                            styles.itemTitle,
                            {
                              color: c.muted,
                              textDecorationLine: 'line-through',
                            },
                          ]}
                        >
                          {item.name} — {qtyLabel}
                        </Text>
                        <Text style={[styles.metaText, { color: c.muted }]}>
                          {t(`grocery.category.${item.category}`)}
                          {item.note ? ` · ${item.note}` : ''}
                        </Text>
                      </View>
                    </Pressable>

                    <View style={styles.itemCompactActions}>
                      {onDeleteItem ? (
                        <Pressable
                          testID={`grocery-delete-item-${item.id}`}
                          accessibilityRole="button"
                          accessibilityLabel={t('grocery.list.deleteItem', {
                            name: item.name,
                          })}
                          accessibilityState={{ disabled: busy }}
                          disabled={busy}
                          onPress={() => handleDelete(item)}
                          style={[
                            styles.compactIconBtn,
                            {
                              backgroundColor: c.raised,
                              borderColor: c.border,
                            },
                          ]}
                        >
                          <Icon name="x" size={16} color={c.muted} />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </Card>
          ) : null}
        </>
      )}

      {/* Add Custom Item Form */}
      {onAddItem ? (
        <Card>
          <Label large>{t('grocery.list.addTitle')}</Label>
          <Field
            label={t('grocery.list.itemNameLabel')}
            placeholder={t('grocery.list.itemNamePlaceholder')}
            value={nameInput}
            onChangeText={setNameInput}
          />
          <Field
            label={t('grocery.list.quantityLabel')}
            keyboardType="decimal-pad"
            value={quantityInput}
            onChangeText={setQuantityInput}
          />

          <View style={styles.selectorGroup}>
            <Label muted>{t('grocery.list.unitLabel')}</Label>
            <Row>
              {groceryUnits.map((unit) => (
                <Button
                  key={unit}
                  title={t(`grocery.unit.${unit}`)}
                  secondary={unitInput !== unit}
                  selected={unitInput === unit}
                  disabled={busy}
                  onPress={() => setUnitInput(unit)}
                />
              ))}
            </Row>
          </View>

          <View style={styles.selectorGroup}>
            <Label muted>{t('grocery.list.categoryLabel')}</Label>
            <Row>
              {groceryCategories.map((category) => (
                <Button
                  key={category}
                  title={t(`grocery.category.${category}`)}
                  secondary={categoryInput !== category}
                  selected={categoryInput === category}
                  disabled={busy}
                  onPress={() => setCategoryInput(category)}
                />
              ))}
            </Row>
          </View>

          <Field
            label={t('grocery.list.noteLabel')}
            value={noteInput}
            onChangeText={setNoteInput}
          />

          {formError ? (
            <Text style={[styles.errorText, { color: c.danger }]}>
              {formError}
            </Text>
          ) : null}

          <Button
            title={t('grocery.list.addSubmit')}
            disabled={busy}
            onPress={handleAddSubmit}
          />
        </Card>
      ) : null}

      {/* Honest Retailer Provider Status Notice (§124) — placed below categories */}
      <Card>
        <Label large>{t('grocery.provider.title')}</Label>
        <Label muted>{providerStatusMessage}</Label>
        {providerResult?.message ? (
          <Text style={[styles.metaText, { color: c.muted }]}>
            {providerResult.message}
          </Text>
        ) : null}
        <Row>
          <Button
            title={t('grocery.provider.exportButton')}
            secondary={!isProviderConfigured}
            disabled={busy}
            onPress={handleExportToProvider}
          />
        </Row>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  header: {
    gap: spacing.xs,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  itemRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  itemPressableMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
  },
  checkboxBox: {
    width: 26,
    height: 26,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  itemInfo: {
    flex: 1,
    gap: 2,
  },
  itemCompactActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 0,
  },
  compactActionChip: {
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  compactIconBtn: {
    minWidth: 44,
    minHeight: 44,
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoBanner: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  undoText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  feedbackText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  itemTitle: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  badge: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  metaText: {
    fontSize: typography.caption,
  },
  previewBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  previewText: {
    fontSize: typography.caption,
  },
  selectorGroup: {
    gap: spacing.xs,
  },
  errorText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
});
