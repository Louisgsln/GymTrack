import { EmptyArtwork } from '../../components/EmptyArtwork';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tGrocery, type GroceryMessageKey } from '../../i18n/grocery';
import {
  daysUntilDate,
  getPantryExpiryStatus,
  type UpsertPantryItemInput,
} from '../../services/groceryList';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  groceryCategories,
  groceryUnits,
  type GroceryCategory,
  type GroceryUnit,
  type PantryItem,
} from '../../types/planningPhotos';

export interface PantryViewProps {
  items: readonly PantryItem[];
  locale?: 'fr' | 'en';
  referenceDate?: string;
  expiringWithinDays?: number;
  onUpsertItem?: (input: UpsertPantryItemInput) => Promise<void> | void;
  onAdjustQuantity?: (itemId: string, delta: number) => Promise<void> | void;
  onDeleteItem?: (itemId: string) => Promise<void> | void;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function defaultStepForUnit(unit: GroceryUnit): number {
  if (unit === 'g' || unit === 'ml') return 100;
  if (unit === 'kg' || unit === 'l') return 0.5;
  return 1;
}

function formatQty(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function PantryView({
  items,
  locale = 'fr',
  referenceDate,
  expiringWithinDays = 7,
  onUpsertItem,
  onAdjustQuantity,
  onDeleteItem,
}: PantryViewProps) {
  const c = useTheme();
  const t = (
    key: GroceryMessageKey,
    params?: Record<string, string | number>,
  ) => tGrocery(locale, key, params);

  const effectiveRefDate =
    referenceDate?.slice(0, 10) ?? new Date().toISOString().slice(0, 10);

  const [nameInput, setNameInput] = useState('');
  const [quantityInput, setQuantityInput] = useState('1');
  const [unitInput, setUnitInput] = useState<GroceryUnit>('g');
  const [categoryInput, setCategoryInput] =
    useState<GroceryCategory>('PANTRY_STAPLES');
  const [expiresOnInput, setExpiresOnInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);

  const activeItems = useMemo(
    () =>
      items
        .filter((item) => !item.deletedAt)
        .sort(
          (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
        ),
    [items],
  );

  const expiringCount = useMemo(
    () =>
      activeItems.filter((item) => {
        const status = getPantryExpiryStatus(
          item.expiresOn,
          effectiveRefDate,
          expiringWithinDays,
        );
        return status === 'EXPIRED' || status === 'EXPIRING_SOON';
      }).length,
    [activeItems, effectiveRefDate, expiringWithinDays],
  );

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

  const handleAdjust = (item: PantryItem, direction: -1 | 1) => {
    if (!onAdjustQuantity) return;
    const step = defaultStepForUnit(item.unit);
    void runLocked(async () => {
      await onAdjustQuantity(item.id, direction * step);
    });
  };

  const handleDelete = (itemId: string) => {
    if (!onDeleteItem) return;
    void runLocked(async () => {
      await onDeleteItem(itemId);
    });
  };

  const handleAddSubmit = () => {
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setFormError(t('grocery.list.validationNameRequired'));
      return;
    }
    const parsedQty = Number(quantityInput.replace(',', '.'));
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      setFormError(t('grocery.pantry.validationQuantityNonNegative'));
      return;
    }
    const trimmedExpiry = expiresOnInput.trim();
    if (trimmedExpiry && !ISO_DATE_PATTERN.test(trimmedExpiry)) {
      setFormError(t('grocery.pantry.validationDateFormat'));
      return;
    }
    setFormError(null);
    if (!onUpsertItem) return;
    void runLocked(async () => {
      await onUpsertItem({
        name: trimmedName,
        quantity: parsedQty,
        unit: unitInput,
        category: categoryInput,
        ...(trimmedExpiry ? { expiresOn: trimmedExpiry } : {}),
      });
      setNameInput('');
      setQuantityInput('1');
      setExpiresOnInput('');
    });
  };

  return (
    <View style={styles.container}>
      <Card>
        <View style={styles.header}>
          <Label large>{t('grocery.pantry.title')}</Label>
          <Label muted>
            {t('grocery.pantry.subtitle', { count: activeItems.length })}
          </Label>
        </View>

        {expiringCount > 0 ? (
          <Text style={[styles.alertText, { color: c.danger }]}>
            {t('grocery.pantry.expiringAlert', { count: expiringCount })}
          </Text>
        ) : null}

        {actionError ? (
          <Text style={[styles.alertText, { color: c.danger }]}>
            {actionError}
          </Text>
        ) : null}
      </Card>

      {activeItems.length === 0 ? (
        <Card>
          <EmptyArtwork kind="pantry">
            <Label muted>{t('grocery.pantry.empty')}</Label>
          </EmptyArtwork>
        </Card>
      ) : (
        activeItems.map((item) => {
          const expiryStatus = getPantryExpiryStatus(
            item.expiresOn,
            effectiveRefDate,
            expiringWithinDays,
          );
          const daysLeft = item.expiresOn
            ? daysUntilDate(item.expiresOn, effectiveRefDate)
            : null;
          const isLowStock =
            item.lowStockThreshold !== undefined &&
            item.quantity <= item.lowStockThreshold;
          const qtyLabel = `${formatQty(item.quantity)} ${t(`grocery.unit.${item.unit}`)}`;

          return (
            <Card key={item.id}>
              <View style={styles.itemHeader}>
                <Label large>{item.name}</Label>
                <Label muted>
                  {t(`grocery.category.${item.category}`)} · {qtyLabel}
                </Label>
              </View>

              <Row>
                {expiryStatus === 'EXPIRED' ? (
                  <Text style={[styles.badge, { color: c.danger }]}>
                    {t('grocery.pantry.badgeExpired')}
                  </Text>
                ) : expiryStatus === 'EXPIRING_SOON' && daysLeft !== null ? (
                  <Text style={[styles.badge, { color: c.danger }]}>
                    {t('grocery.pantry.badgeExpiringSoon', { days: daysLeft })}
                  </Text>
                ) : item.expiresOn ? (
                  <Text style={[styles.badge, { color: c.muted }]}>
                    {t('grocery.pantry.badgeExpiresOn', {
                      date: item.expiresOn,
                    })}
                  </Text>
                ) : null}

                {isLowStock ? (
                  <Text style={[styles.badge, { color: c.accent }]}>
                    {t('grocery.pantry.badgeLowStock')}
                  </Text>
                ) : null}
              </Row>

              <Row>
                {onAdjustQuantity ? (
                  <>
                    <Button
                      title={t('grocery.pantry.decreaseQty', {
                        name: item.name,
                      })}
                      secondary
                      disabled={busy || item.quantity <= 0}
                      onPress={() => handleAdjust(item, -1)}
                    />
                    <Button
                      title={t('grocery.pantry.increaseQty', {
                        name: item.name,
                      })}
                      secondary
                      disabled={busy}
                      onPress={() => handleAdjust(item, 1)}
                    />
                  </>
                ) : null}
                {onDeleteItem ? (
                  <Button
                    title={t('grocery.pantry.deleteItem', { name: item.name })}
                    secondary
                    disabled={busy}
                    onPress={() => handleDelete(item.id)}
                  />
                ) : null}
              </Row>
            </Card>
          );
        })
      )}

      {onUpsertItem ? (
        <Card>
          <Label large>{t('grocery.pantry.addTitle')}</Label>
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
            label={t('grocery.pantry.expiresOnLabel')}
            placeholder="2026-09-20"
            value={expiresOnInput}
            onChangeText={setExpiresOnInput}
          />

          {formError ? (
            <Text style={[styles.alertText, { color: c.danger }]}>
              {formError}
            </Text>
          ) : null}

          <Button
            title={t('grocery.pantry.addSubmit')}
            disabled={busy}
            onPress={handleAddSubmit}
          />
        </Card>
      ) : null}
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
  itemHeader: {
    gap: spacing.xs,
  },
  badge: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  alertText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  selectorGroup: {
    gap: spacing.xs,
  },
});
