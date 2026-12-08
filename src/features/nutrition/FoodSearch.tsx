import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tBarcodeCamera } from '../../i18n/barcodeCamera';
import { tNutrition, type NutritionCoreKey } from '../../i18n/nutritionCore';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { CanonicalFoodItem } from '../../types/nutrition';
import {
  BarcodeScannerModal,
  type BarcodeCameraAdapter,
} from './BarcodeScannerModal';

export type FoodSearchTab =
  'SEARCH' | 'RECENT' | 'FREQUENT' | 'FAVORITES' | 'MY_FOODS';

export type FoodProviderBannerStatus =
  'ONLINE' | 'OFFLINE' | 'CONFIG_REQUIRED' | 'DEGRADED';

export interface FoodSearchProps {
  results: CanonicalFoodItem[];
  recentFoods?: CanonicalFoodItem[];
  frequentFoods?: CanonicalFoodItem[];
  favoriteFoods?: CanonicalFoodItem[];
  myFoods?: CanonicalFoodItem[];
  favoriteIds?: ReadonlySet<string> | string[];
  providerStatus?: FoodProviderBannerStatus;
  providerStatusDetail?: string;
  loading?: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  debounceMs?: number;
  initialScannerOpen?: boolean;
  onScannerOpened?: () => void;
  initialTab?: FoodSearchTab;
  locale?: 'fr' | 'en';
  onSearch?: (query: string) => Promise<void> | void;
  onTabChange?: (tab: FoodSearchTab) => void;
  onBarcodeLookup?: (
    barcode: string,
  ) => Promise<CanonicalFoodItem | null> | CanonicalFoodItem | null;
  onSelectFood: (food: CanonicalFoodItem) => void;
  onQuickLog?: (food: CanonicalFoodItem) => Promise<void> | void;
  onToggleFavorite?: (food: CanonicalFoodItem) => Promise<void> | void;
  onCreateFood?: (prefillBarcode?: string) => void;
  onLoadMore?: () => Promise<void> | void;
  onClose?: () => void;
  cameraAdapter?: BarcodeCameraAdapter;
}

const SEARCH_TABS: readonly FoodSearchTab[] = [
  'SEARCH',
  'RECENT',
  'FREQUENT',
  'FAVORITES',
  'MY_FOODS',
] as const;

function formatMacroSummary(
  food: CanonicalFoodItem,
  locale: 'fr' | 'en',
): string {
  const dash = tNutrition(locale, 'nutrition.dash');
  const kcal =
    food.nutrients.energy_kcal !== undefined
      ? `${Number(food.nutrients.energy_kcal.value.toFixed(1))} ${tNutrition(locale, 'nutrition.kcal')}`
      : `${dash} ${tNutrition(locale, 'nutrition.kcal')}`;
  const p =
    food.nutrients.protein !== undefined
      ? `${Number(food.nutrients.protein.value.toFixed(1))}g`
      : dash;
  const c =
    food.nutrients.carbohydrates !== undefined
      ? `${Number(food.nutrients.carbohydrates.value.toFixed(1))}g`
      : dash;
  const f =
    food.nutrients.fat !== undefined
      ? `${Number(food.nutrients.fat.value.toFixed(1))}g`
      : dash;
  return `${kcal} · ${tNutrition(locale, 'nutrition.shortProtein')} ${p} · ${tNutrition(locale, 'nutrition.shortCarbs')} ${c} · ${tNutrition(locale, 'nutrition.shortFat')} ${f}`;
}

export function FoodSearch({
  results,
  recentFoods = [],
  frequentFoods = [],
  favoriteFoods = [],
  myFoods = [],
  favoriteIds,
  providerStatus = 'ONLINE',
  providerStatusDetail,
  loading = false,
  loadingMore = false,
  hasMore = false,
  debounceMs = 200,
  initialScannerOpen = false,
  onScannerOpened,
  initialTab = 'SEARCH',
  locale = 'fr',
  onSearch,
  onTabChange,
  onBarcodeLookup,
  onSelectFood,
  onQuickLog,
  onToggleFavorite,
  onCreateFood,
  onLoadMore,
  onClose,
  cameraAdapter,
}: FoodSearchProps) {
  const c = useTheme();
  const t = (key: NutritionCoreKey, params?: Record<string, string | number>) =>
    tNutrition(locale, key, params);

  const [activeTab, setActiveTab] = useState<FoodSearchTab>(initialTab);
  const [query, setQuery] = useState('');
  const [barcode, setBarcode] = useState('');
  const [scannerOpen, setScannerOpen] = useState(initialScannerOpen);
  useEffect(() => {
    if (initialScannerOpen) onScannerOpened?.();
  }, [initialScannerOpen, onScannerOpened]);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeNotFound, setBarcodeNotFound] = useState<string | null>(null);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [quickLoggingId, setQuickLoggingId] = useState<string | null>(null);
  const hasInteractedRef = useRef(false);
  const onSearchRef = useRef(onSearch);

  useEffect(() => {
    onSearchRef.current = onSearch;
  }, [onSearch]);

  useEffect(() => {
    if (!hasInteractedRef.current) return;
    if (debounceMs <= 0) {
      void onSearchRef.current?.(query.trim());
      return;
    }
    const timer = setTimeout(() => {
      void onSearchRef.current?.(query.trim());
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [query, debounceMs]);

  const favoriteSet = useMemo(() => {
    if (!favoriteIds) return new Set<string>();
    return favoriteIds instanceof Set ? favoriteIds : new Set(favoriteIds);
  }, [favoriteIds]);

  const displayedFoods = useMemo(() => {
    switch (activeTab) {
      case 'SEARCH':
        return results;
      case 'RECENT':
        return recentFoods;
      case 'FREQUENT':
        return frequentFoods;
      case 'FAVORITES':
        return favoriteFoods;
      case 'MY_FOODS':
        return myFoods;
    }
  }, [activeTab, results, recentFoods, frequentFoods, favoriteFoods, myFoods]);

  const providerBannerText = useMemo(() => {
    if (providerStatus === 'OFFLINE') {
      return tNutrition(locale, 'nutrition.search.providerOffline');
    }
    if (providerStatus === 'CONFIG_REQUIRED') {
      return tNutrition(locale, 'nutrition.search.providerConfigRequired');
    }
    if (providerStatus === 'DEGRADED') {
      return tNutrition(locale, 'nutrition.search.providerDegraded');
    }
    return null;
  }, [providerStatus, locale]);

  const handleSelectTab = (tab: FoodSearchTab) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  const lookupBarcodeCode = async (rawCode: string) => {
    const trimmed = rawCode.trim();
    if (!trimmed || !onBarcodeLookup || barcodeLoading) return;
    setBarcodeLoading(true);
    setBarcodeNotFound(null);
    setBarcodeError(null);
    try {
      const found = await onBarcodeLookup(trimmed);
      if (found) {
        onSelectFood(found);
      } else {
        setBarcodeNotFound(trimmed);
      }
    } catch {
      setBarcodeError(t('nutrition.errorGeneric'));
    } finally {
      setBarcodeLoading(false);
    }
  };

  const handleBarcodeSubmit = async () => {
    await lookupBarcodeCode(barcode);
  };

  const handleQuickLog = async (food: CanonicalFoodItem) => {
    if (!onQuickLog || quickLoggingId === food.id) return;
    setActionError(null);
    setQuickLoggingId(food.id);
    try {
      await onQuickLog(food);
    } catch {
      setActionError(t('nutrition.errorGeneric'));
    } finally {
      setQuickLoggingId(null);
    }
  };

  return (
    <Card>
      <Row>
        <View style={styles.flex}>
          <Label large>{t('nutrition.search.title')}</Label>
        </View>
        {onClose && (
          <Button title={t('nutrition.close')} secondary onPress={onClose} />
        )}
      </Row>

      {providerBannerText && (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            { backgroundColor: c.raised, borderColor: c.border },
          ]}
        >
          <Text style={[styles.bannerText, { color: c.text }]}>
            {providerBannerText}
          </Text>
          {providerStatusDetail && (
            <Text style={[styles.bannerSubtext, { color: c.muted }]}>
              {providerStatusDetail}
            </Text>
          )}
        </View>
      )}

      <Row>
        <Field
          label={t('nutrition.search.placeholder')}
          value={query}
          onChangeText={(next) => {
            hasInteractedRef.current = true;
            setQuery(next);
            if (activeTab !== 'SEARCH') handleSelectTab('SEARCH');
          }}
          maxLength={160}
        />
        {query.length > 0 && (
          <Button
            title={t('nutrition.search.clear')}
            secondary
            onPress={() => {
              hasInteractedRef.current = true;
              setQuery('');
              if (activeTab !== 'SEARCH') handleSelectTab('SEARCH');
            }}
          />
        )}
      </Row>

      {onBarcodeLookup && (
        <View style={styles.section}>
          <Row>
            <Field
              label={t('nutrition.search.barcodeLabel')}
              placeholder={t('nutrition.search.barcodePlaceholder')}
              keyboardType="number-pad"
              value={barcode}
              editable={!barcodeLoading}
              onChangeText={(next) => {
                setBarcode(next);
                setBarcodeNotFound(null);
                setBarcodeError(null);
              }}
              maxLength={32}
            />
            <Button
              title={
                barcodeLoading
                  ? t('nutrition.loading')
                  : t('nutrition.search.barcodeSubmit')
              }
              secondary
              disabled={barcodeLoading || !barcode.trim()}
              onPress={() => {
                void handleBarcodeSubmit();
              }}
            />
            <Button
              title={tBarcodeCamera(locale, 'barcodeCamera.openScanner')}
              secondary
              disabled={barcodeLoading}
              onPress={() => setScannerOpen(true)}
            />
          </Row>

          {scannerOpen && (
            <BarcodeScannerModal
              visible
              locale={locale}
              cameraAdapter={cameraAdapter}
              onClose={() => setScannerOpen(false)}
              onBarcodeScanned={async (code) => {
                setScannerOpen(false);
                setBarcode(code);
                await lookupBarcodeCode(code);
              }}
            />
          )}

          {barcodeError && (
            <Text style={[styles.errorText, { color: c.danger }]}>
              {barcodeError}
            </Text>
          )}

          {barcodeNotFound && (
            <View
              style={[
                styles.banner,
                { backgroundColor: c.raised, borderColor: c.border },
              ]}
            >
              <Text style={[styles.bannerText, { color: c.text }]}>
                {t('nutrition.search.barcodeNotFound', {
                  barcode: barcodeNotFound,
                })}
              </Text>
              {onCreateFood && (
                <Button
                  title={t('nutrition.search.barcodeCreateCta')}
                  onPress={() => onCreateFood(barcodeNotFound)}
                />
              )}
            </View>
          )}
        </View>
      )}

      <Row>
        {SEARCH_TABS.map((tab) => (
          <Button
            key={tab}
            title={t(`nutrition.search.tab.${tab}`)}
            selected={activeTab === tab}
            secondary={activeTab !== tab}
            onPress={() => handleSelectTab(tab)}
          />
        ))}
      </Row>

      {actionError && (
        <Text style={[styles.errorText, { color: c.danger }]}>
          {actionError}
        </Text>
      )}

      {loading ? (
        <Label muted>{t('nutrition.loading')}</Label>
      ) : displayedFoods.length === 0 ? (
        <View style={styles.emptyBox}>
          <Label muted>
            {activeTab === 'SEARCH'
              ? t('nutrition.search.empty')
              : t('nutrition.search.emptyTab')}
          </Label>
          {onCreateFood && (
            <Button
              title={t('nutrition.search.createCta')}
              onPress={() => onCreateFood()}
            />
          )}
        </View>
      ) : (
        <View style={styles.list}>
          {displayedFoods.map((food) => {
            const isFav = favoriteSet.has(food.id);
            const busy = quickLoggingId === food.id;
            return (
              <View
                key={food.id}
                style={[
                  styles.rowCard,
                  { backgroundColor: c.raised, borderColor: c.border },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={food.name}
                  onPress={() => onSelectFood(food)}
                  style={styles.rowMain}
                >
                  <Text style={[styles.foodName, { color: c.text }]}>
                    {food.name}
                  </Text>
                  {food.brand && (
                    <Text style={[styles.metaText, { color: c.muted }]}>
                      {food.brand}
                    </Text>
                  )}
                  <Text style={[styles.metaText, { color: c.muted }]}>
                    {`${t(`nutrition.quality.${food.qualityLabel}`)} · ${food.baseQuantity} ${food.baseUnit}`}
                  </Text>
                  <Text style={[styles.macroText, { color: c.text }]}>
                    {formatMacroSummary(food, locale)}
                  </Text>
                </Pressable>

                <View style={styles.rowActions}>
                  {onToggleFavorite && (
                    <Button
                      title={
                        isFav
                          ? `${t('nutrition.details.favoriteRemove')} · ${food.name}`
                          : `${t('nutrition.details.favoriteAdd')} · ${food.name}`
                      }
                      secondary={!isFav}
                      selected={isFav}
                      onPress={() => {
                        void onToggleFavorite(food);
                      }}
                    />
                  )}
                  {onQuickLog && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${t('nutrition.search.quickLogLabel')} · ${food.name}`}
                      accessibilityState={{ disabled: busy }}
                      disabled={busy}
                      onPress={() => {
                        void handleQuickLog(food);
                      }}
                      style={({ pressed }) => [
                        styles.quickLogButton,
                        {
                          backgroundColor: c.accent,
                          opacity: busy ? 0.45 : pressed ? 0.7 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.quickLogText, { color: c.accentText }]}
                      >
                        {t('nutrition.search.quickLog')}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {activeTab === 'SEARCH' && hasMore && onLoadMore && (
        <Button
          title={
            loadingMore
              ? t('nutrition.loading')
              : t('nutrition.search.loadMore')
          }
          secondary
          disabled={loadingMore}
          onPress={() => {
            void onLoadMore();
          }}
        />
      )}

      {displayedFoods.length > 0 && onCreateFood && (
        <Button
          title={t('nutrition.search.createCta')}
          secondary
          onPress={() => onCreateFood()}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  section: {
    gap: spacing.sm,
  },
  banner: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  bannerText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  bannerSubtext: {
    fontSize: typography.caption,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  emptyBox: {
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  list: {
    gap: spacing.sm,
  },
  rowCard: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  rowMain: {
    gap: spacing.xs,
  },
  foodName: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  metaText: {
    fontSize: typography.caption,
  },
  macroText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  rowActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    alignItems: 'center',
  },
  quickLogButton: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  quickLogText: {
    fontSize: typography.heading,
    fontWeight: '700',
  },
});
