import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { CircleAction } from '../../components/mobile';
import { Button, Label } from '../../components/ui';
import { VirtualList } from '../../components/VirtualList';
import { tBarcodeCamera } from '../../i18n/barcodeCamera';
import { tNutrition, type NutritionCoreKey } from '../../i18n/nutritionCore';
import { tSmartLogging } from '../../i18n/smartLogging';
import { fontFace } from '../../theme/typography';
import { FoodResult } from './FoodResult';
import { useTheme } from '../../theme/useTheme';
import { panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import type { CanonicalFoodItem } from '../../types/nutrition';
import {
  BarcodeScannerModal,
  type BarcodeCameraAdapter,
} from './BarcodeScannerModal';

export type FoodSearchTab =
  'SEARCH' | 'RECENT' | 'FREQUENT' | 'FAVORITES' | 'MY_FOODS';

export type FoodProviderBannerStatus =
  'ONLINE' | 'OFFLINE' | 'CONFIG_REQUIRED' | 'DEGRADED';

const foodKeyExtractor = (food: CanonicalFoodItem) => food.id;

export type RecentFood = CanonicalFoodItem & { historyOnly?: boolean };

export function canEditFood(
  food: RecentFood,
  tab: FoodSearchTab,
  myFoods: readonly CanonicalFoodItem[],
): boolean {
  if (food.provider !== 'CUSTOM') return false;
  // Recents also uses CUSTOM for scan estimates that have no saved food to edit.
  return (
    tab !== 'RECENT' ||
    (!food.historyOnly && myFoods.some((saved) => saved.id === food.id))
  );
}

export interface FoodSearchProps {
  mealName?: string;
  initialQuery?: string;
  onQueryChange?: (text: string) => void;
  onExpandSearch?: (query: string) => Promise<void> | void;
  expanding?: boolean;
  results: CanonicalFoodItem[];
  recentFoods?: RecentFood[];
  frequentFoods?: CanonicalFoodItem[];
  favoriteFoods?: CanonicalFoodItem[];
  myFoods?: CanonicalFoodItem[];
  favoriteIds?: ReadonlySet<string> | string[];
  providerStatus?: FoodProviderBannerStatus;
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
  onOpenSmartLog?: () => void;
  onSelectFood: (food: CanonicalFoodItem) => void;
  onQuickLog?: (food: CanonicalFoodItem) => Promise<void> | void;
  onToggleFavorite?: (food: CanonicalFoodItem) => Promise<void> | void;
  onCreateFood?: (prefillBarcode?: string) => void;
  onEditFood?: (food: CanonicalFoodItem) => void;
  onLoadMore?: () => Promise<void> | void;
  onClose?: () => void;
  cameraAdapter?: BarcodeCameraAdapter;
}

export function FoodSearch({
  initialQuery = '',
  onQueryChange,
  mealName,
  expanding = false,
  onExpandSearch,
  results,
  recentFoods = [],
  frequentFoods = [],
  favoriteFoods = [],
  myFoods = [],
  favoriteIds,
  providerStatus = 'ONLINE',
  loading = false,
  loadingMore = false,
  hasMore = false,
  debounceMs = 125,
  initialScannerOpen = false,
  onScannerOpened,
  initialTab = 'SEARCH',
  locale = 'fr',
  onSearch,
  onTabChange,
  onBarcodeLookup,
  onOpenSmartLog,
  onSelectFood,
  onQuickLog,
  onToggleFavorite,
  onCreateFood,
  onEditFood,
  onLoadMore,
  onClose,
  cameraAdapter,
}: FoodSearchProps) {
  const c = useTheme();
  const t = (key: NutritionCoreKey, params?: Record<string, string | number>) =>
    tNutrition(locale, key, params);

  const [activeTab, setActiveTab] = useState<FoodSearchTab>(initialTab);
  const [query, setQuery] = useState(initialQuery);
  const lastReportedQueryRef = useRef(initialQuery);
  useEffect(() => {
    if (initialQuery !== lastReportedQueryRef.current) {
      lastReportedQueryRef.current = initialQuery;
      setQuery(initialQuery);
    }
  }, [initialQuery]);
  const [focused, setFocused] = useState(false);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fr = locale === 'fr';
  const tabs = [
    ['SEARCH', 'search', fr ? 'Tous' : 'All'],
    ['RECENT', 'history', fr ? 'Récents' : 'Recent'],
    ['FREQUENT', 'activity', fr ? 'Top' : 'Top'],
    ['FAVORITES', 'star', fr ? 'Favoris' : 'Favorites'],
    ['MY_FOODS', 'notebook', fr ? 'Perso' : 'Mine'],
  ] as const;
  const [scannerOpen, setScannerOpen] = useState(initialScannerOpen);
  useEffect(() => {
    if (initialScannerOpen) onScannerOpened?.();
  }, [initialScannerOpen, onScannerOpened]);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeNotFound, setBarcodeNotFound] = useState<string | null>(null);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [quickLogging, setQuickLogging] = useState(false);
  const quickLogPending = useRef(false);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      quickLogPending.current = false;
    },
    [],
  );

  const changeQuery = (text: string) => {
    if (timer.current) clearTimeout(timer.current);
    lastReportedQueryRef.current = text;
    setQuery(text);
    setSubmitted(false);
    onQueryChange?.(text);
    setBarcodeError(null);
    setBarcodeNotFound(null);
    if (activeTab !== 'SEARCH') handleSelectTab('SEARCH');
    const search = () => {
      setPending(false);
      void onSearch?.(text.trim());
    };
    if (debounceMs <= 0 || !text.trim()) search();
    else {
      setPending(true);
      timer.current = setTimeout(search, debounceMs);
    }
  };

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

  const latestRef = useRef({
    onSelectFood,
    onToggleFavorite,
    onQuickLog,
    onClose,
    locale,
  });
  useLayoutEffect(() => {
    latestRef.current = {
      onSelectFood,
      onToggleFavorite,
      onQuickLog,
      onClose,
      locale,
    };
  });

  const handleSelectFoodRow = useCallback((food: CanonicalFoodItem) => {
    latestRef.current.onSelectFood(food);
  }, []);

  const handleToggleFavoriteRow = useCallback((food: CanonicalFoodItem) => {
    const toggle = latestRef.current.onToggleFavorite;
    if (!toggle) return;
    void Promise.resolve(toggle(food)).catch(() => {
      setActionError(
        tNutrition(latestRef.current.locale, 'nutrition.errorGeneric'),
      );
    });
  }, []);

  const handleQuickLog = useCallback(async (food: CanonicalFoodItem) => {
    const quickLog = latestRef.current.onQuickLog;
    if (!quickLog || quickLogPending.current) return;
    quickLogPending.current = true;
    setActionError(null);
    setQuickLogging(true);
    try {
      await quickLog(food);
      // Leaving this search during the write must not close a newer screen.
      if (quickLogPending.current) latestRef.current.onClose?.();
    } catch {
      setActionError(
        tNutrition(latestRef.current.locale, 'nutrition.errorGeneric'),
      );
    } finally {
      quickLogPending.current = false;
      setQuickLogging(false);
    }
  }, []);

  const handleAddFoodRow = useCallback(
    (food: CanonicalFoodItem) => {
      void handleQuickLog(food);
    },
    [handleQuickLog],
  );

  const renderFoodItem = useCallback(
    ({ item: food, index }: ListRenderItemInfo<CanonicalFoodItem>) => {
      const canEditCustom = onEditFood && canEditFood(food, activeTab, myFoods);
      return (
        <View>
          <FoodResult
            locale={locale}
            food={food}
            divider={index > 0}
            favorite={favoriteSet.has(food.id)}
            busy={quickLogging}
            onSelect={handleSelectFoodRow}
            onFavorite={onToggleFavorite ? handleToggleFavoriteRow : undefined}
            onAdd={onQuickLog ? handleAddFoodRow : undefined}
          />
          {canEditCustom && (
            <View style={s.customEditRow}>
              <Pressable
                testID={`food-edit-${food.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${tNutrition(locale, 'nutrition.search.editCustomFood')} · ${food.name}`}
                onPress={() => onEditFood?.(food)}
                style={({ pressed }) => [
                  s.customEditButton,
                  { backgroundColor: c.soft, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Icon name="pencil" size={14} color={c.accent} />
                <Text style={[s.customEditLabel, { color: c.accent }]}>
                  {tNutrition(locale, 'nutrition.search.editCustomFood')}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      );
    },
    [
      activeTab,
      c.accent,
      c.soft,
      favoriteSet,
      handleAddFoodRow,
      handleSelectFoodRow,
      handleToggleFavoriteRow,
      locale,
      myFoods,
      onEditFood,
      onQuickLog,
      onToggleFavorite,
      quickLogging,
    ],
  );

  const term = query.trim();
  const barcode =
    onBarcodeLookup && /^(?:\d{8}|\d{12,14})$/.test(term.replace(/[ -]/g, ''))
      ? term.replace(/[ -]/g, '')
      : null;
  const searching = activeTab === 'SEARCH';
  const expand =
    searching &&
    term.length >= 2 &&
    !!onExpandSearch &&
    providerStatus !== 'OFFLINE' &&
    !barcode;
  const submit = () => {
    if (!searching || !term || barcodeLoading || expanding) return;
    if (timer.current) clearTimeout(timer.current);
    setPending(false);
    if (barcode) void lookupBarcodeCode(barcode);
    else if (expand) {
      setSubmitted(true);
      void onExpandSearch?.(term);
    } else void onSearch?.(term);
  };
  const phase = barcodeLoading
    ? 'barcode'
    : !searching
      ? null
      : pending
        ? 'search'
        : expanding
          ? 'extend'
          : loadingMore
            ? 'more'
            : loading
              ? 'search'
              : null;
  const keepResults = phase === 'extend' || phase === 'more';
  const showResults = (!phase || keepResults) && displayedFoods.length > 0;
  const showFooterLoader = phase === 'more' && showResults;
  const loader = phase && (
    <FoodSearchLoading
      compact={showResults}
      label={t(
        phase === 'barcode'
          ? 'nutrition.search.findingProduct'
          : phase === 'more' || !term
            ? 'nutrition.search.loadingFoods'
            : 'nutrition.search.findingFoods',
      )}
    />
  );
  const title = searching
    ? term
      ? fr
        ? 'Résultats'
        : 'Results'
      : 'Suggestions'
    : t(`nutrition.search.tab.${activeTab}`);
  const heading = t('nutrition.search.title');
  const placeholder = t('nutrition.search.placeholder');
  const captureBusy = barcodeLoading || quickLogging;
  const scanTitle = tSmartLogging(locale, 'smartLogging.mealScan.title');
  const expanded = submitted && providerStatus === 'ONLINE' && !expanding;
  const onlineTitle = fr ? 'Rechercher en ligne' : 'Search online';
  return (
    <View testID="food-search" style={s.page}>
      <View style={s.head}>
        {onClose && (
          <CircleAction
            icon="arrow-left"
            label={t('nutrition.close')}
            onPress={onClose}
          />
        )}
        <View style={s.flex}>
          {mealName && (
            <Text numberOfLines={1} style={[s.eyebrow, { color: c.accent }]}>
              {mealName}
            </Text>
          )}
          <Text
            testID="diary-screen"
            accessibilityRole="header"
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            numberOfLines={1}
            style={[s.title, { color: c.text }]}
          >
            {heading}
          </Text>
        </View>
      </View>
      <View
        style={[
          s.field,
          {
            borderColor: focused ? c.accent : c.border,
            backgroundColor: c.surface,
          },
        ]}
      >
        <Icon name="search" color={focused ? c.accent : c.muted} size={19} />
        <TextInput
          ref={inputRef}
          testID="food-query"
          accessibilityLabel={placeholder}
          placeholder={placeholder}
          placeholderTextColor={c.muted}
          autoFocus={false}
          autoCorrect
          autoCapitalize="none"
          autoComplete="off"
          value={query}
          onChangeText={changeQuery}
          maxLength={160}
          returnKeyType="search"
          onSubmitEditing={submit}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          selectionColor={c.accent}
          style={[s.input, { color: c.text }]}
        />
        {!!query.length && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('nutrition.search.clear')}
            onPress={() => {
              changeQuery('');
              inputRef.current?.focus();
            }}
            style={s.clear}
          >
            <Icon name="x" size={18} color={c.muted} />
          </Pressable>
        )}
      </View>
      {(onOpenSmartLog || onBarcodeLookup) && (
        <View style={s.captureRow}>
          {onOpenSmartLog && (
            <Pressable
              accessibilityRole="button"
              testID="food-search-smart-log"
              accessibilityLabel={scanTitle}
              accessibilityHint={
                fr
                  ? 'Prendre ou importer une photo du repas'
                  : 'Take or import a meal photo'
              }
              disabled={captureBusy}
              onPress={() => {
                inputRef.current?.blur();
                onOpenSmartLog();
              }}
              style={({ pressed }) => [
                s.captureButton,
                {
                  backgroundColor: c.primary,
                  opacity: captureBusy ? 0.45 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <Icon name="camera" size={20} color={c.onPrimary} />
              <Text style={[s.action, s.captureLabel, { color: c.onPrimary }]}>
                {scanTitle}
              </Text>
            </Pressable>
          )}
          {onBarcodeLookup && (
            <Pressable
              accessibilityRole="button"
              testID="food-scanner"
              accessibilityLabel={tBarcodeCamera(
                locale,
                'barcodeCamera.openScanner',
              )}
              disabled={captureBusy}
              onPress={() => {
                inputRef.current?.blur();
                setScannerOpen(true);
              }}
              style={({ pressed }) => [
                s.captureButton,
                {
                  backgroundColor: c.iconSurface,
                  borderWidth: 1,
                  borderColor: c.iconEdge,
                  opacity: captureBusy ? 0.45 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <Icon name="scan-barcode" size={20} color={c.accent} />
              <Text style={[s.action, s.captureLabel, { color: c.accent }]}>
                {t('nutrition.details.barcode')}
              </Text>
            </Pressable>
          )}
        </View>
      )}
      <View style={[s.tabs, { borderColor: c.border }]}>
        {tabs.map(([tab, icon, short]) => {
          const selected = tab === activeTab;
          const color = selected ? c.accent : c.muted;
          return (
            <Pressable
              key={tab}
              accessibilityRole="button"
              accessibilityLabel={t(`nutrition.search.tab.${tab}`)}
              accessibilityState={{ selected }}
              onPress={() => handleSelectTab(tab)}
              style={[
                s.tab,
                { borderBottomColor: selected ? c.accent : 'transparent' },
              ]}
            >
              <Icon name={icon} size={18} color={color} />
              <Text
                style={{
                  fontWeight: selected ? '800' : '600',
                  fontSize: 12,
                  color,
                }}
              >
                {short}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {scannerOpen && (
        <BarcodeScannerModal
          visible
          locale={locale}
          cameraAdapter={cameraAdapter}
          onClose={() => setScannerOpen(false)}
          onBarcodeScanned={async (code) => {
            setScannerOpen(false);
            await lookupBarcodeCode(code);
          }}
        />
      )}
      {searching && !phase && providerBannerText && (
        <View accessibilityRole="alert">
          <Text style={[s.note, { color: c.muted }]}>{providerBannerText}</Text>
        </View>
      )}
      {barcodeNotFound && (
        <View style={s.empty}>
          <Label muted>
            {t('nutrition.search.barcodeNotFound', {
              barcode: barcodeNotFound,
            })}
          </Label>
          {onCreateFood && (
            <Button
              title={t('nutrition.search.barcodeCreateCta')}
              onPress={() => onCreateFood(barcodeNotFound)}
            />
          )}
        </View>
      )}
      {(barcodeError || actionError) && (
        <Text accessibilityRole="alert" style={{ color: c.danger }}>
          {barcodeError || actionError}
        </Text>
      )}
      <View style={s.section}>
        {searching &&
        !barcodeLoading &&
        !expanding &&
        (barcode || (expand && !expanded)) ? (
          <Pressable
            accessibilityRole="button"
            testID="food-search-expand"
            accessibilityLabel={
              barcode ? t('nutrition.search.barcodeSubmit') : onlineTitle
            }
            onPress={submit}
            style={[s.extend, { backgroundColor: c.soft }]}
          >
            <Icon
              name={barcode ? 'scan-barcode' : 'search'}
              size={16}
              color={c.accent}
            />
            <Text style={[s.action, { flexShrink: 1, color: c.accent }]}>
              {barcode ? t('nutrition.search.barcodeSubmit') : onlineTitle}
            </Text>
            <Icon name="arrow-right" size={16} color={c.accent} />
          </Pressable>
        ) : (
          <Text
            accessibilityRole="header"
            style={[s.sectionTitle, { color: c.text }]}
          >
            {searching && expanded
              ? fr
                ? 'Résultats étendus'
                : 'All results'
              : title}
          </Text>
        )}
        {onCreateFood && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('nutrition.search.createCta')}
            onPress={() => onCreateFood()}
            style={s.create}
          >
            <Icon name="plus" color={c.accent} size={16} />
            <Text style={[s.action, { color: c.accent }]}>
              {fr ? 'Créer' : 'Create'}
            </Text>
          </Pressable>
        )}
      </View>
      {!showFooterLoader && loader}
      {!phase && !showResults && (
        <View style={s.empty}>
          <Label muted>
            {searching
              ? t('nutrition.search.empty')
              : t('nutrition.search.emptyTab')}
          </Label>
        </View>
      )}
      {showResults && (
        <VirtualList
          testID="food-search-list"
          style={[panel(c), s.list]}
          data={displayedFoods}
          keyExtractor={foodKeyExtractor}
          renderItem={renderFoodItem}
          extraData={favoriteSet}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={5}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        />
      )}
      {showFooterLoader && loader}
      {searching && !phase && hasMore && onLoadMore && (
        <Button
          secondary
          title={t('nutrition.search.loadMore')}
          onPress={() => void onLoadMore()}
        />
      )}
    </View>
  );
}

function FoodSearchLoading({
  compact,
  label,
}: {
  compact: boolean;
  label: string;
}) {
  const c = useTheme();
  return (
    <View
      testID="food-search-loading"
      accessible
      accessibilityRole="progressbar"
      accessibilityState={{ busy: true }}
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={compact ? s.loadingInline : s.loading}
    >
      <View
        style={compact ? undefined : [s.spinner, { backgroundColor: c.soft }]}
      >
        <ActivityIndicator
          accessible={false}
          color={c.accent}
          size={compact ? 'small' : 'large'}
        />
      </View>
      <Text style={[s.loadingLabel, { color: c.muted }]}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  loading: {
    width: '100%',
    minHeight: 208,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 16,
  },
  spinner: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingInline: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    gap: 10,
    paddingHorizontal: 16,
  },
  loadingLabel: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    flexShrink: 1,
  },
  page: { gap: 10 },
  flex: { flex: 1, minWidth: 0 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  title: { fontSize: 20, fontWeight: '800', letterSpacing: -0.75 },
  eyebrow: { fontSize: 13, fontWeight: '700', marginBottom: 1 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1.3,
    paddingLeft: 14,
    gap: 8,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    fontFamily: fontFace('500'),
    minHeight: 48,
    paddingVertical: 8,
    paddingRight: 4,
  },
  clear: {
    minWidth: 40,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureRow: { flexDirection: 'row', gap: 10 },
  captureLabel: { flexShrink: 1, textAlign: 'center' },
  captureButton: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 5,
    paddingBottom: 10,
    gap: 5,
    borderBottomWidth: 2,
  },
  extend: {
    flexShrink: 1,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: -1,
  },
  sectionTitle: {
    fontSize: 19,
    letterSpacing: -0.5,
    fontWeight: '800',
    flex: 1,
  },
  action: { fontSize: 14, fontWeight: '700' },
  create: {
    flexDirection: 'row',
    gap: 4,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  list: { overflow: 'hidden' },
  customEditRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 14,
    paddingBottom: 10,
    marginTop: -6,
  },
  customEditButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    minHeight: 32,
    borderRadius: 12,
  },
  customEditLabel: { fontSize: 12, fontWeight: '700' },
  note: { fontSize: 13, fontWeight: '500', lineHeight: 19 },
  empty: { gap: 10, paddingVertical: 12 },
});
