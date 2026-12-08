import {
  CircleAction,
  Group,
  MenuRow,
  SectionTitle,
  Sheet,
} from '../../components/mobile';
import { Icon } from '../../components/Icon';
import { mealSlotLabel } from '../../services/mealSlots';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import foodPhoto from '../../../assets/images/food.jpg';
import { MetricRing } from '../../components/MetricRing';
import { useMemo, useState } from 'react';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tNutrition, type NutritionCoreKey } from '../../i18n/nutritionCore';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type {
  CanonicalFoodItem,
  DiaryEntry,
  FoodNote,
  FoodReportReason,
  MealSlot,
  Nutrients,
} from '../../types/nutrition';
import { FoodCreator, type FoodCreatorSubmitInput } from './FoodCreator';
import { FoodDetails, type FoodDetailsLogInput } from './FoodDetails';
import {
  FoodSearch,
  type FoodProviderBannerStatus,
  type FoodSearchTab,
} from './FoodSearch';
import { QuickAdd, type QuickAddSubmitInput } from './QuickAdd';

export interface DiaryViewProps {
  initialAction?: 'quick-add' | 'barcode' | 'search';
  calorieGoal?: number;
  date: string;
  todayDate?: string;
  mealSlots: MealSlot[];
  entries: DiaryEntry[];
  notes?: FoodNote[];
  loggedDates?: ReadonlySet<string> | string[];
  dailyTotals?: Nutrients;
  hideTimestamps?: boolean;
  userAllergens?: string[];
  locale?: 'fr' | 'en';

  // Search / Catalog state injected by container
  searchResults?: CanonicalFoodItem[];
  recentFoods?: CanonicalFoodItem[];
  frequentFoods?: CanonicalFoodItem[];
  favoriteFoods?: CanonicalFoodItem[];
  myFoods?: CanonicalFoodItem[];
  favoriteIds?: ReadonlySet<string> | string[];
  providerStatus?: FoodProviderBannerStatus;
  providerStatusDetail?: string;
  searchLoading?: boolean;
  searchHasMore?: boolean;
  searchLoadingMore?: boolean;
  searchDebounceMs?: number;

  // Date & preferences callbacks
  onChangeDate: (nextDate: string) => void;
  onToggleHideTimestamps?: (hidden: boolean) => Promise<void> | void;

  // Meal slot callbacks
  onCreateMealSlot?: (label: string) => Promise<void> | void;
  onCopyMeal?: (mealSlotId: string, targetDate: string) => Promise<void> | void;
  onCopyFromYesterday?: (mealSlotId: string) => Promise<void> | void;
  onSaveSlotAsSavedMeal?: (
    slot: MealSlot,
    entries: DiaryEntry[],
    mealName: string,
  ) => Promise<void> | void;

  // Single-entry callbacks
  onQuickAdd?: (input: QuickAddSubmitInput) => Promise<void> | void;
  onLogFood?: (input: FoodDetailsLogInput) => Promise<void> | void;
  onQuickLogFood?: (
    food: CanonicalFoodItem,
    mealSlot: MealSlot | null,
  ) => Promise<void> | void;
  onDeleteEntry?: (entryId: string) => Promise<void> | void;
  onMoveEntry?: (
    entryId: string,
    targetMealSlotId: string,
  ) => Promise<void> | void;
  onEditEntry?: (entry: DiaryEntry) => void;

  // Bulk callbacks
  onBulkDelete?: (entryIds: string[]) => Promise<void> | void;
  onBulkMove?: (
    entryIds: string[],
    targetMealSlotId: string,
  ) => Promise<void> | void;
  onBulkCopy?: (
    entryIds: string[],
    targetDate: string,
    targetMealSlotId?: string | null,
  ) => Promise<void> | void;
  onBulkDuplicate?: (entryIds: string[]) => Promise<void> | void;

  // Notes callback (mealSlotId === null for daily note)
  onSaveNote?: (
    content: string,
    mealSlotId: string | null,
  ) => Promise<void> | void;

  // Food search / details / creator callbacks
  onSearchFoods?: (query: string) => Promise<void> | void;
  onSearchTabChange?: (tab: FoodSearchTab) => void;
  onSearchLoadMore?: () => Promise<void> | void;
  onBarcodeLookup?: (
    barcode: string,
  ) => Promise<CanonicalFoodItem | null> | CanonicalFoodItem | null;
  onToggleFavorite?: (food: CanonicalFoodItem) => Promise<void> | void;
  onCreateCustomFood?: (
    input: FoodCreatorSubmitInput,
  ) => Promise<CanonicalFoodItem | void> | CanonicalFoodItem | void;
  onReportFoodError?: (
    food: CanonicalFoodItem,
    reason: FoodReportReason,
    comment?: string,
  ) => Promise<void> | void;
}

type SubView = 'DIARY' | 'SEARCH' | 'DETAILS' | 'CREATOR' | 'QUICK_ADD';

function parseIsoDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  parsed.setDate(parsed.getDate() + deltaDays);
  return formatIsoDate(parsed);
}

function getWeekDates(iso: string): string[] {
  const parsed = parseIsoDate(iso);
  if (!parsed) return [iso];
  const day = parsed.getDay(); // 0=Sun..6=Sat
  const offsetToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate() + offsetToMonday,
  );
  return [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const d = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + i,
    );
    return formatIsoDate(d);
  });
}

function formatTimestamp(isoTimestamp: string): string {
  const match = /T(\d{2}:\d{2})/.exec(isoTimestamp);
  if (match && match[1]) return match[1];
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return '';
  return `${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}`;
}

function sumEntryNutrients(entries: DiaryEntry[]): Nutrients {
  const totals: Nutrients = {};
  for (const entry of entries) {
    if (entry.deletedAt) continue;
    for (const [key, nutrient] of Object.entries(entry.nutrients)) {
      const current = totals[key];
      if (!current) {
        totals[key] = { ...nutrient };
      } else if (current.unit === nutrient.unit) {
        current.value += nutrient.value;
      }
    }
  }
  return totals;
}

function formatValue(value: number | undefined, dash: string): string {
  return value !== undefined ? String(Number(value.toFixed(1))) : dash;
}

function formatMacroLine(
  nutrients: Nutrients,
  locale: 'fr' | 'en',
  includeFiber = false,
): string {
  const dash = tNutrition(locale, 'nutrition.dash');
  const kcal = formatValue(nutrients.energy_kcal?.value, dash);
  const p = formatValue(nutrients.protein?.value, dash);
  const carbs = formatValue(nutrients.carbohydrates?.value, dash);
  const f = formatValue(nutrients.fat?.value, dash);
  const parts = [
    `${kcal} ${tNutrition(locale, 'nutrition.kcal')}`,
    `${tNutrition(locale, 'nutrition.shortProtein')} ${p}g`,
    `${tNutrition(locale, 'nutrition.shortCarbs')} ${carbs}g`,
    `${tNutrition(locale, 'nutrition.shortFat')} ${f}g`,
  ];
  if (includeFiber && nutrients.fiber !== undefined) {
    parts.push(
      `${tNutrition(locale, 'nutrition.shortFiber')} ${formatValue(nutrients.fiber.value, dash)}g`,
    );
  }
  return parts.join(' · ');
}

export function DiaryView({
  initialAction,
  calorieGoal,
  date,
  todayDate,
  mealSlots,
  entries,
  notes = [],
  loggedDates,
  dailyTotals,
  hideTimestamps,
  userAllergens,
  locale = 'fr',
  searchResults = [],
  recentFoods = [],
  frequentFoods = [],
  favoriteFoods = [],
  myFoods = [],
  favoriteIds,
  providerStatus = 'ONLINE',
  providerStatusDetail,
  searchLoading = false,
  searchHasMore = false,
  searchLoadingMore = false,
  searchDebounceMs = 200,
  onChangeDate,
  onToggleHideTimestamps,
  onCreateMealSlot,
  onCopyMeal,
  onCopyFromYesterday,
  onSaveSlotAsSavedMeal,
  onQuickAdd,
  onLogFood,
  onQuickLogFood,
  onDeleteEntry,
  onMoveEntry,
  onEditEntry,
  onBulkDelete,
  onBulkMove,
  onBulkCopy,
  onBulkDuplicate,
  onSaveNote,
  onSearchFoods,
  onSearchTabChange,
  onSearchLoadMore,
  onBarcodeLookup,
  onToggleFavorite,
  onCreateCustomFood,
  onReportFoodError,
}: DiaryViewProps) {
  const c = useTheme();
  const t = (key: NutritionCoreKey, params?: Record<string, string | number>) =>
    tNutrition(locale, key, params);

  const resolvedToday = todayDate ?? formatIsoDate(new Date());

  const [internalHideTimestamps, setInternalHideTimestamps] = useState(
    hideTimestamps ?? false,
  );
  const effectiveHideTimestamps = hideTimestamps ?? internalHideTimestamps;

  const [bulkMode, setBulkMode] = useState(false);
  const [selectedState, setSelectedState] = useState<{
    date: string;
    ids: string[];
  }>({ date, ids: [] });
  const selectedIds = useMemo(
    () => (selectedState.date === date ? selectedState.ids : []),
    [selectedState, date],
  );
  const setSelectedIds = (updater: string[] | ((prev: string[]) => string[])) =>
    setSelectedState((prev) => {
      const current = prev.date === date ? prev.ids : [];
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { date, ids: next };
    });
  const [bulkPanel, setBulkPanel] = useState<'NONE' | 'MOVE' | 'COPY'>('NONE');
  const [bulkTargetDate, setBulkTargetDate] = useState(date);
  const [bulkTargetSlotId, setBulkTargetSlotId] = useState<string>('');

  const [creatingSlot, setCreatingSlot] = useState(false);
  const [newSlotLabel, setNewSlotLabel] = useState('');

  const [copyingSlotId, setCopyingSlotId] = useState<string | null>(null);
  const [copySlotTargetDate, setCopySlotTargetDate] = useState(date);

  const [savingMealSlotId, setSavingMealSlotId] = useState<string | null>(null);
  const [saveMealNameDraft, setSaveMealNameDraft] = useState('');

  const [openSlotNoteId, setOpenSlotNoteId] = useState<string | null>(null);
  const [slotNoteDraft, setSlotNoteDraft] = useState('');

  const [movingEntryId, setMovingEntryId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const [subView, setSubView] = useState<SubView>(
    initialAction === 'quick-add'
      ? 'QUICK_ADD'
      : initialAction === 'barcode' || initialAction === 'search'
        ? 'SEARCH'
        : 'DIARY',
  );
  const [openScanner, setOpenScanner] = useState(initialAction === 'barcode');
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [selectedFood, setSelectedFood] = useState<CanonicalFoodItem | null>(
    null,
  );
  const [creatorBarcode, setCreatorBarcode] = useState<string | undefined>(
    undefined,
  );

  const [actionError, setActionError] = useState<string | null>(null);
  const [entryMenu, setEntryMenu] = useState<string | null>(null);
  const [mealMenu, setMealMenu] = useState<string | null>(null);
  const [dayMenu, setDayMenu] = useState(false);
  const [noteDate, setNoteDate] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeSlots = useMemo(
    () =>
      mealSlots
        .filter((slot) => !slot.archived && !slot.deletedAt)
        .sort((a, b) => a.position - b.position),
    [mealSlots],
  );

  const activeEntries = useMemo(
    () => entries.filter((entry) => !entry.deletedAt),
    [entries],
  );

  const dailyNoteRecord = useMemo(
    () =>
      notes.find(
        (n) => n.diaryDate === date && !n.mealSlotId && !n.deletedAt,
      ) ?? null,
    [notes, date],
  );

  const dailyNoteBase = dailyNoteRecord?.content ?? '';
  const [dailyNoteState, setDailyNoteState] = useState<{
    date: string;
    base: string;
    draft: string;
    saved: boolean;
  } | null>(null);
  const isCurrentNoteState =
    dailyNoteState !== null &&
    dailyNoteState.date === date &&
    dailyNoteState.base === dailyNoteBase;
  const dailyNoteDraft = isCurrentNoteState
    ? dailyNoteState.draft
    : dailyNoteBase;
  const dailyNoteSaved = isCurrentNoteState ? dailyNoteState.saved : false;
  const setDailyNoteDraft = (next: string) =>
    setDailyNoteState({
      date,
      base: dailyNoteBase,
      draft: next,
      saved: false,
    });
  const setDailyNoteSaved = (saved: boolean) =>
    setDailyNoteState((prev) => ({
      date,
      base: dailyNoteBase,
      draft:
        prev && prev.date === date && prev.base === dailyNoteBase
          ? prev.draft
          : dailyNoteBase,
      saved,
    }));

  const computedTotals = useMemo(
    () => dailyTotals ?? sumEntryNutrients(activeEntries),
    [dailyTotals, activeEntries],
  );

  const hasPartialTotals = useMemo(
    () =>
      activeEntries.some((entry) =>
        (['energy_kcal', 'protein', 'carbohydrates', 'fat'] as const).some(
          (key) => entry.nutrients[key] === undefined,
        ),
      ),
    [activeEntries],
  );

  const loggedDateSet = useMemo(() => {
    if (!loggedDates) return new Set<string>();
    return loggedDates instanceof Set ? loggedDates : new Set(loggedDates);
  }, [loggedDates]);

  const weekDates = useMemo(() => getWeekDates(date), [date]);

  const favoriteSet = useMemo(() => {
    if (!favoriteIds) return new Set<string>();
    return favoriteIds instanceof Set ? favoriteIds : new Set(favoriteIds);
  }, [favoriteIds]);

  const entriesBySlot = useMemo(() => {
    const map = new Map<string, DiaryEntry[]>();
    for (const slot of activeSlots) {
      map.set(slot.id, []);
    }
    for (const entry of activeEntries) {
      if (entry.mealSlotId && map.has(entry.mealSlotId)) {
        map.get(entry.mealSlotId)!.push(entry);
        continue;
      }
      const matchedByName = activeSlots.find(
        (slot) =>
          mealSlotLabel(slot, 'fr').toLowerCase() ===
            entry.meal.toLowerCase() ||
          mealSlotLabel(slot, 'en').toLowerCase() ===
            entry.meal.toLowerCase() ||
          slot.key.toLowerCase() === entry.meal.toLowerCase(),
      );
      if (matchedByName) {
        map.get(matchedByName.id)!.push(entry);
      } else if (activeSlots[0]) {
        map.get(activeSlots[0].id)!.push(entry);
      }
    }
    return map;
  }, [activeSlots, activeEntries]);

  const runAction = async (fn: () => Promise<void> | void) => {
    if (busy) return;
    setActionError(null);
    setBusy(true);
    try {
      await fn();
    } catch {
      setActionError(t('nutrition.errorGeneric'));
    } finally {
      setBusy(false);
    }
  };

  const toggleSelectEntry = (entryId: string) => {
    setSelectedIds((prev) =>
      prev.includes(entryId)
        ? prev.filter((id) => id !== entryId)
        : [...prev, entryId],
    );
  };

  const handleToggleTimestamps = () => {
    const next = !effectiveHideTimestamps;
    setInternalHideTimestamps(next);
    if (onToggleHideTimestamps) {
      void runAction(() => onToggleHideTimestamps(next));
    }
  };

  const defaultCurrentSlot = useMemo(() => {
    if (activeSlots.length === 0) return null;
    const hour = new Date().getHours();
    const preferredKey =
      hour < 11
        ? 'BREAKFAST'
        : hour < 15
          ? 'LUNCH'
          : hour < 18
            ? 'SNACKS'
            : 'DINNER';
    return (
      activeSlots.find((slot) => slot.key === preferredKey) ??
      activeSlots[0] ??
      null
    );
  }, [activeSlots]);

  const activeSlot =
    activeSlots.find((slot) => slot.id === activeSlotId) ??
    defaultCurrentSlot ??
    activeSlots[0] ??
    null;

  if (subView === 'QUICK_ADD') {
    return (
      <View style={styles.container}>
        <QuickAdd
          date={date}
          mealSlots={activeSlots}
          initialMealSlotId={activeSlot?.id}
          locale={locale}
          onSubmit={async (input) => {
            await onQuickAdd?.(input);
            setSubView('DIARY');
          }}
          onCancel={() => setSubView('DIARY')}
        />
      </View>
    );
  }

  if (subView === 'CREATOR') {
    return (
      <View style={styles.container}>
        <FoodCreator
          initialBarcode={creatorBarcode}
          locale={locale}
          onSubmit={async (input) => {
            const created = await onCreateCustomFood?.(input);
            setCreatorBarcode(undefined);
            if (created) {
              setSelectedFood(created);
              setSubView('DETAILS');
            } else {
              setSubView('SEARCH');
            }
          }}
          onCancel={() => {
            setCreatorBarcode(undefined);
            setSubView('SEARCH');
          }}
        />
      </View>
    );
  }

  if (subView === 'DETAILS' && selectedFood) {
    return (
      <View style={styles.container}>
        <FoodDetails
          food={selectedFood}
          diaryDate={date}
          mealSlots={activeSlots}
          initialMealSlotId={activeSlot?.id}
          isFavorite={favoriteSet.has(selectedFood.id)}
          userAllergens={userAllergens}
          locale={locale}
          onToggleFavorite={onToggleFavorite}
          onLog={async (input) => {
            await onLogFood?.(input);
            setSelectedFood(null);
            setSubView('DIARY');
          }}
          onReportError={
            onReportFoodError
              ? (reason, comment) =>
                  onReportFoodError(selectedFood, reason, comment)
              : undefined
          }
          onClose={() => {
            setSelectedFood(null);
            setSubView('SEARCH');
          }}
        />
      </View>
    );
  }

  if (subView === 'SEARCH') {
    return (
      <View style={styles.container}>
        <FoodSearch
          initialScannerOpen={openScanner}
          onScannerOpened={() => setOpenScanner(false)}
          results={searchResults}
          recentFoods={recentFoods}
          frequentFoods={frequentFoods}
          favoriteFoods={favoriteFoods}
          myFoods={myFoods}
          favoriteIds={favoriteSet}
          providerStatus={providerStatus}
          providerStatusDetail={providerStatusDetail}
          loading={searchLoading}
          loadingMore={searchLoadingMore}
          hasMore={searchHasMore}
          debounceMs={searchDebounceMs}
          locale={locale}
          onSearch={onSearchFoods}
          onTabChange={onSearchTabChange}
          onLoadMore={onSearchLoadMore}
          onBarcodeLookup={onBarcodeLookup}
          onToggleFavorite={onToggleFavorite}
          onSelectFood={(food) => {
            setSelectedFood(food);
            setSubView('DETAILS');
          }}
          onQuickLog={
            onQuickLogFood
              ? async (food) => {
                  await onQuickLogFood(food, activeSlot);
                  setSubView('DIARY');
                }
              : undefined
          }
          onCreateFood={(prefillBarcode) => {
            setCreatorBarcode(prefillBarcode);
            setSubView('CREATOR');
          }}
          onClose={() => setSubView('DIARY')}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Date Navigation & 7-day Strip */}
      <View style={{ gap: 8 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
          }}
        >
          <CircleAction
            icon="arrow-left"
            label={t('nutrition.diary.prevDay')}
            disabled={busy}
            onPress={() => onChangeDate(shiftIsoDate(date, -1))}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('nutrition.diary.today')}
            disabled={busy}
            onPress={() => onChangeDate(resolvedToday)}
            style={{
              flex: 1,
              minHeight: 44,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <Text
              style={{
                color: c.text,
                fontWeight: '600',
                fontSize: 18,
                textAlign: 'center',
              }}
            >
              {parseIsoDate(date)?.toLocaleDateString(locale, {
                day: 'numeric',
                month: 'long',
              }) ?? date}
            </Text>
          </Pressable>
          <CircleAction
            icon="arrow-right"
            label={t('nutrition.diary.nextDay')}
            disabled={busy}
            onPress={() => onChangeDate(shiftIsoDate(date, 1))}
          />
          <Pressable
            testID="diary-scan-barcode"
            accessibilityRole="button"
            accessibilityLabel={t('nutrition.diary.scanBarcode')}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => {
              setActiveSlotId(
                defaultCurrentSlot?.id ?? activeSlots[0]?.id ?? null,
              );
              setOpenScanner(true);
              setSubView('SEARCH');
            }}
            style={({ pressed }) => [
              styles.scanBarcodeAction,
              {
                backgroundColor: c.soft,
                opacity: busy ? 0.45 : pressed ? 0.7 : 1,
              },
            ]}
          >
            <SvgXml
              accessible={false}
              width={20}
              height={20}
              xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${c.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 7v10"/><path d="M12 7v10"/><path d="M17 7v10"/></svg>`}
            />
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', gap: 3 }}>
          {weekDates.map((day) => {
            const isSelected = day === date;
            const hasEntries = loggedDateSet.has(day);
            const shortDay = day.slice(8, 10);
            return (
              <Pressable
                key={day}
                accessibilityRole="button"
                accessibilityLabel={
                  hasEntries
                    ? `${day} · ${t('nutrition.diary.dayHasEntries')}`
                    : day
                }
                accessibilityState={{ selected: isSelected }}
                onPress={() => onChangeDate(day)}
                style={[
                  styles.dayPill,
                  { flex: 1, minWidth: 0, paddingHorizontal: 1, minHeight: 48 },
                  {
                    backgroundColor: isSelected ? c.accent : c.surface,
                    borderColor: c.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontWeight: '600',
                    fontSize: 11,
                    color: isSelected ? c.accentText : c.muted,
                  }}
                >
                  {parseIsoDate(day)?.toLocaleDateString(locale, {
                    weekday: 'narrow',
                  })}
                </Text>
                <Text
                  style={[
                    styles.dayPillText,
                    { color: isSelected ? c.accentText : c.text },
                  ]}
                >
                  {shortDay}
                </Text>
                {hasEntries && (
                  <Text
                    style={[
                      styles.dayDot,
                      { color: isSelected ? c.accentText : c.accent },
                    ]}
                  >
                    •
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Daily Summary & Controls */}
      {activeEntries.length > 0 || calorieGoal !== undefined ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Label muted>
                {t('nutrition.diary.summaryTitle')}
                {activeEntries.length > 0
                  ? ' · ' +
                    t('nutrition.diary.entriesCount', {
                      count: activeEntries.length,
                    })
                  : ''}
              </Label>
              <Label metric>
                {Math.round(computedTotals.energy_kcal?.value ?? 0)}{' '}
                <Text style={{ fontSize: 16, color: c.muted }}>kcal</Text>
              </Label>
              {calorieGoal !== undefined && (
                <Label muted>
                  {locale === 'fr' ? 'Objectif' : 'Goal'} ·{' '}
                  {Math.round(calorieGoal)} kcal
                </Label>
              )}
              {activeEntries.length > 0 && (
                <Label muted>
                  {formatMacroLine(computedTotals, locale, true)}
                </Label>
              )}
            </View>
            {calorieGoal !== undefined && calorieGoal > 0 && (
              <MetricRing
                percent={Math.round(
                  (100 * (computedTotals.energy_kcal?.value ?? 0)) /
                    calorieGoal,
                )}
              />
            )}
            {activeEntries.length > 0 && (
              <CircleAction
                icon="ellipsis"
                label={locale === 'fr' ? 'Options du jour' : 'Day options'}
                onPress={() => setDayMenu(true)}
              />
            )}
          </View>
          {hasPartialTotals && (
            <Label muted>{t('nutrition.diary.partialTotals')}</Label>
          )}
          <Sheet
            visible={dayMenu}
            title={locale === 'fr' ? 'Options du jour' : 'Day options'}
            onClose={() => setDayMenu(false)}
          >
            <Group>
              <MenuRow
                label={t(
                  effectiveHideTimestamps
                    ? 'nutrition.diary.showTimestamps'
                    : 'nutrition.diary.hideTimestamps',
                )}
                onPress={() => {
                  setDayMenu(false);
                  handleToggleTimestamps();
                }}
              />
              <MenuRow
                label={t(
                  bulkMode
                    ? 'nutrition.diary.bulkCancel'
                    : 'nutrition.diary.bulkSelect',
                )}
                onPress={() => {
                  setDayMenu(false);
                  setBulkMode(!bulkMode);
                  setSelectedIds([]);
                  setBulkPanel('NONE');
                }}
              />
            </Group>
          </Sheet>
          {bulkMode && (
            <View
              style={[
                styles.bulkBar,
                { backgroundColor: c.raised, borderColor: c.border },
              ]}
            >
              <Label>
                {t('nutrition.diary.bulkSelectedCount', {
                  count: selectedIds.length,
                })}
              </Label>
              <Row>
                <Button
                  title={t('nutrition.diary.bulkDelete')}
                  secondary
                  disabled={busy || selectedIds.length === 0}
                  onPress={() => {
                    if (!onBulkDelete || selectedIds.length === 0) return;
                    void runAction(async () => {
                      await onBulkDelete(selectedIds);
                      setSelectedIds([]);
                      setBulkMode(false);
                    });
                  }}
                />
                <Button
                  title={t('nutrition.diary.bulkMove')}
                  secondary
                  disabled={busy || selectedIds.length === 0}
                  onPress={() => {
                    setBulkTargetSlotId(activeSlots[0]?.id ?? '');
                    setBulkPanel((prev) => (prev === 'MOVE' ? 'NONE' : 'MOVE'));
                  }}
                />
                <Button
                  title={t('nutrition.diary.bulkCopy')}
                  secondary
                  disabled={busy || selectedIds.length === 0}
                  onPress={() => {
                    setBulkTargetDate(date);
                    setBulkTargetSlotId(activeSlots[0]?.id ?? '');
                    setBulkPanel((prev) => (prev === 'COPY' ? 'NONE' : 'COPY'));
                  }}
                />
                <Button
                  title={t('nutrition.diary.bulkDuplicate')}
                  secondary
                  disabled={busy || selectedIds.length === 0}
                  onPress={() => {
                    if (!onBulkDuplicate || selectedIds.length === 0) return;
                    void runAction(async () => {
                      await onBulkDuplicate(selectedIds);
                      setSelectedIds([]);
                      setBulkMode(false);
                    });
                  }}
                />
              </Row>

              {bulkPanel === 'MOVE' && (
                <View style={styles.section}>
                  <Label muted>{t('nutrition.diary.bulkTargetSlot')}</Label>
                  <Row>
                    {activeSlots.map((slot) => (
                      <Button
                        key={slot.id}
                        title={`${t('nutrition.diary.bulkTargetSlot')} · ${slot.label}`}
                        selected={bulkTargetSlotId === slot.id}
                        secondary={bulkTargetSlotId !== slot.id}
                        disabled={busy}
                        onPress={() => setBulkTargetSlotId(slot.id)}
                      />
                    ))}
                  </Row>
                  <Button
                    title={t('nutrition.diary.confirmMove')}
                    disabled={
                      busy || !bulkTargetSlotId || selectedIds.length === 0
                    }
                    onPress={() => {
                      if (!onBulkMove || !bulkTargetSlotId) return;
                      void runAction(async () => {
                        await onBulkMove(selectedIds, bulkTargetSlotId);
                        setSelectedIds([]);
                        setBulkPanel('NONE');
                        setBulkMode(false);
                      });
                    }}
                  />
                </View>
              )}

              {bulkPanel === 'COPY' && (
                <View style={styles.section}>
                  <Row>
                    {(
                      [
                        {
                          label: t('nutrition.diary.quickDateYesterday'),
                          target: shiftIsoDate(resolvedToday, -1),
                        },
                        {
                          label: t('nutrition.diary.today'),
                          target: resolvedToday,
                        },
                        {
                          label: t('nutrition.diary.quickDateTomorrow'),
                          target: shiftIsoDate(resolvedToday, 1),
                        },
                      ] as const
                    ).map((preset) => (
                      <Button
                        key={preset.label}
                        title={`${preset.label} (${preset.target})`}
                        selected={bulkTargetDate === preset.target}
                        secondary={bulkTargetDate !== preset.target}
                        disabled={busy}
                        onPress={() => setBulkTargetDate(preset.target)}
                      />
                    ))}
                  </Row>
                  <Field
                    label={t('nutrition.diary.bulkTargetDate')}
                    value={bulkTargetDate}
                    editable={!busy}
                    onChangeText={setBulkTargetDate}
                    maxLength={10}
                  />
                  <Label muted>{t('nutrition.diary.bulkTargetSlot')}</Label>
                  <Row>
                    {activeSlots.map((slot) => (
                      <Button
                        key={slot.id}
                        title={`${t('nutrition.diary.bulkTargetSlot')} · ${slot.label}`}
                        selected={bulkTargetSlotId === slot.id}
                        secondary={bulkTargetSlotId !== slot.id}
                        disabled={busy}
                        onPress={() => setBulkTargetSlotId(slot.id)}
                      />
                    ))}
                  </Row>
                  <Button
                    title={t('nutrition.diary.confirmCopy')}
                    disabled={
                      busy ||
                      !/^\d{4}-\d{2}-\d{2}$/.test(bulkTargetDate) ||
                      selectedIds.length === 0
                    }
                    onPress={() => {
                      if (!onBulkCopy) return;
                      void runAction(async () => {
                        await onBulkCopy(
                          selectedIds,
                          bulkTargetDate,
                          bulkTargetSlotId || null,
                        );
                        setSelectedIds([]);
                        setBulkPanel('NONE');
                        setBulkMode(false);
                        setActionFeedback(t('nutrition.diary.actionCompleted'));
                      });
                    }}
                  />
                </View>
              )}
            </View>
          )}
        </Card>
      ) : (
        activeSlots[0] && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setActiveSlotId(activeSlots[0]!.id);
              setSubView('SEARCH');
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              borderRadius: 18,
              overflow: 'hidden',
              backgroundColor: c.soft,
            }}
          >
            <Image
              source={foodPhoto}
              accessible={false}
              style={{ width: 80, height: 83 }}
            />
            <View style={{ flex: 1, paddingVertical: 10 }}>
              <Text style={{ fontSize: 13, color: c.muted }}>
                {t('nutrition.diary.summaryTitle')}
              </Text>
              <Text
                style={{ fontSize: 17, fontWeight: '600', color: c.accent }}
              >
                {locale === 'fr' ? 'Ajouter un aliment' : 'Log a food'}
              </Text>
            </View>
            <View style={{ marginRight: 16 }}>
              <Icon name="arrow-right" size={18} color={c.accent} />
            </View>
          </Pressable>
        )
      )}

      {actionFeedback && (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            { borderColor: c.accent, backgroundColor: c.raised },
          ]}
        >
          <Text style={[styles.bannerText, { color: c.accent }]}>
            {actionFeedback}
          </Text>
        </View>
      )}

      {actionError && (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            { borderColor: c.danger, backgroundColor: c.raised },
          ]}
        >
          <Text style={[styles.bannerText, { color: c.danger }]}>
            {actionError}
          </Text>
        </View>
      )}

      {/* Meal Slot Sections */}
      <SectionTitle>{locale === 'fr' ? 'Repas' : 'Meals'}</SectionTitle>
      <Group>
        {activeSlots.map((slot) => {
          const slotEntries = entriesBySlot.get(slot.id) ?? [];
          const slotTotals = sumEntryNutrients(slotEntries);
          const existingSlotNote = notes.find(
            (n) =>
              n.diaryDate === date && n.mealSlotId === slot.id && !n.deletedAt,
          );

          return (
            <View
              key={slot.id}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 8,
                gap: 5,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderColor: c.border,
              }}
            >
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <View style={{ flex: 1, gap: 3 }}>
                  <Text
                    style={{ fontSize: 17, fontWeight: '600', color: c.text }}
                  >
                    {slot.label}
                  </Text>
                  {slotEntries.length > 0 && (
                    <Label muted>{formatMacroLine(slotTotals, locale)}</Label>
                  )}
                </View>
                <CircleAction
                  icon="plus"
                  label={`${t('nutrition.diary.slotAddFood')} · ${slot.label}`}
                  disabled={busy}
                  onPress={() => {
                    setActiveSlotId(slot.id);
                    setSubView('SEARCH');
                  }}
                />
                <CircleAction
                  icon="ellipsis"
                  label={`Options · ${slot.label}`}
                  testID={'meal-options-' + slot.key}
                  disabled={busy}
                  onPress={() => setMealMenu(slot.id)}
                />
              </View>
              <Sheet
                title={slot.label}
                visible={mealMenu === slot.id}
                onClose={() => setMealMenu(null)}
              >
                <Group>
                  <MenuRow
                    icon="plus"
                    label={t('nutrition.diary.slotQuickAdd')}
                    accessibilityLabel={`${t('nutrition.diary.slotQuickAdd')} · ${slot.label}`}
                    onPress={() => {
                      setMealMenu(null);
                      setActiveSlotId(slot.id);
                      setSubView('QUICK_ADD');
                    }}
                  />
                  {onCopyFromYesterday && (
                    <MenuRow
                      icon="arrow-left"
                      label={t('nutrition.diary.slotSameAsYesterday')}
                      accessibilityLabel={`${t('nutrition.diary.slotSameAsYesterday')} · ${slot.label}`}
                      onPress={() => {
                        setMealMenu(null);
                        void runAction(() => onCopyFromYesterday(slot.id));
                      }}
                    />
                  )}
                  {onCopyMeal && slotEntries.length > 0 && (
                    <MenuRow
                      icon="layers"
                      label={t('nutrition.diary.slotCopy')}
                      accessibilityLabel={`${t('nutrition.diary.slotCopy')} · ${slot.label}`}
                      onPress={() => {
                        setMealMenu(null);
                        setCopySlotTargetDate(date);
                        setCopyingSlotId(slot.id);
                      }}
                    />
                  )}
                  {onSaveSlotAsSavedMeal && slotEntries.length > 0 && (
                    <MenuRow
                      icon="star"
                      label={t('nutrition.diary.saveAsMeal')}
                      accessibilityLabel={`${t('nutrition.diary.saveAsMeal')} · ${slot.label}`}
                      onPress={() => {
                        setMealMenu(null);
                        setSaveMealNameDraft(slot.label);
                        setSavingMealSlotId(slot.id);
                      }}
                    />
                  )}
                  {onSaveNote && (
                    <MenuRow
                      icon="notebook"
                      label={t('nutrition.diary.slotNote')}
                      accessibilityLabel={`${t('nutrition.diary.slotNote')} · ${slot.label}`}
                      onPress={() => {
                        setMealMenu(null);
                        setSlotNoteDraft(existingSlotNote?.content ?? '');
                        setOpenSlotNoteId(slot.id);
                      }}
                    />
                  )}
                </Group>
              </Sheet>
              {copyingSlotId === slot.id && onCopyMeal && (
                <View style={styles.section}>
                  <Row>
                    {(
                      [
                        {
                          label: t('nutrition.diary.quickDateYesterday'),
                          target: shiftIsoDate(resolvedToday, -1),
                        },
                        {
                          label: t('nutrition.diary.today'),
                          target: resolvedToday,
                        },
                        {
                          label: t('nutrition.diary.quickDateTomorrow'),
                          target: shiftIsoDate(resolvedToday, 1),
                        },
                      ] as const
                    ).map((preset) => (
                      <Button
                        key={preset.label}
                        title={preset.label}
                        selected={copySlotTargetDate === preset.target}
                        secondary={copySlotTargetDate !== preset.target}
                        disabled={busy}
                        onPress={() => setCopySlotTargetDate(preset.target)}
                      />
                    ))}
                  </Row>
                  <Field
                    label={t('nutrition.diary.bulkTargetDate')}
                    value={copySlotTargetDate}
                    editable={!busy}
                    onChangeText={setCopySlotTargetDate}
                    maxLength={10}
                  />
                  <Button
                    title={t('nutrition.diary.confirmCopy')}
                    disabled={
                      busy || !/^\d{4}-\d{2}-\d{2}$/.test(copySlotTargetDate)
                    }
                    onPress={() => {
                      void runAction(async () => {
                        await onCopyMeal(slot.id, copySlotTargetDate);
                        setCopyingSlotId(null);
                        setActionFeedback(t('nutrition.diary.actionCompleted'));
                      });
                    }}
                  />
                </View>
              )}

              {savingMealSlotId === slot.id &&
                onSaveSlotAsSavedMeal &&
                slotEntries.length > 0 && (
                  <View style={styles.section}>
                    <Field
                      label={t('nutrition.diary.saveAsMealName')}
                      value={saveMealNameDraft}
                      editable={!busy}
                      onChangeText={setSaveMealNameDraft}
                      maxLength={100}
                    />
                    <Row>
                      <Button
                        title={t('nutrition.diary.saveAsMealConfirm')}
                        disabled={busy || !saveMealNameDraft.trim()}
                        onPress={() => {
                          const trimmed = saveMealNameDraft.trim();
                          if (!trimmed) return;
                          void runAction(async () => {
                            await onSaveSlotAsSavedMeal(
                              slot,
                              slotEntries,
                              trimmed,
                            );
                            setSavingMealSlotId(null);
                            setSaveMealNameDraft('');
                            setActionFeedback(
                              t('nutrition.diary.saveAsMealSaved', {
                                name: trimmed,
                              }),
                            );
                          });
                        }}
                      />
                      <Button
                        title={t('nutrition.cancel')}
                        secondary
                        disabled={busy}
                        onPress={() => setSavingMealSlotId(null)}
                      />
                    </Row>
                  </View>
                )}

              {onSaveSlotAsSavedMeal &&
                slotEntries.length > 0 &&
                savingMealSlotId !== slot.id && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t('nutrition.diary.saveAsMeal')} · ${slot.label}`}
                    disabled={busy}
                    onPress={() => {
                      setSaveMealNameDraft(slot.label);
                      setSavingMealSlotId(slot.id);
                    }}
                    style={[
                      styles.saveMealChip,
                      { backgroundColor: c.soft, borderColor: c.border },
                    ]}
                  >
                    <Icon name="star" size={14} color={c.accent} />
                    <Text
                      style={[styles.saveMealChipText, { color: c.accent }]}
                    >
                      {t('nutrition.diary.saveAsMeal')}
                    </Text>
                  </Pressable>
                )}

              {openSlotNoteId === slot.id && onSaveNote && (
                <View style={styles.section}>
                  <Field
                    label={`${t('nutrition.diary.slotNote')} · ${slot.label}`}
                    value={slotNoteDraft}
                    editable={!busy}
                    onChangeText={setSlotNoteDraft}
                    multiline
                    maxLength={2000}
                  />
                  <Button
                    title={t('nutrition.diary.slotNoteSave')}
                    disabled={busy}
                    onPress={() => {
                      void runAction(async () => {
                        await onSaveNote(slotNoteDraft, slot.id);
                        setOpenSlotNoteId(null);
                      });
                    }}
                  />
                </View>
              )}

              {slotEntries.length > 0 &&
                slotEntries.map((entry) => {
                  const isSelected = selectedIds.includes(entry.id);
                  const showTime =
                    !effectiveHideTimestamps && !entry.timestampHidden;
                  const timeStr = showTime
                    ? formatTimestamp(entry.loggedAt)
                    : '';
                  const servingInfo =
                    entry.servingDescription ??
                    (entry.grams !== null ? `${entry.grams} g` : null);

                  return (
                    <View
                      key={entry.id}
                      style={[
                        styles.entryRow,
                        { backgroundColor: c.raised, borderColor: c.border },
                      ]}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <View style={[styles.section, { flex: 1 }]}>
                          <Text style={[styles.entryName, { color: c.text }]}>
                            {entry.name}
                          </Text>
                          {servingInfo && (
                            <Text
                              style={[styles.entryMeta, { color: c.muted }]}
                            >
                              {servingInfo}
                            </Text>
                          )}
                          <Text style={[styles.entryMeta, { color: c.text }]}>
                            {formatMacroLine(entry.nutrients, locale)}
                          </Text>
                          {showTime && timeStr.length > 0 && (
                            <Text
                              style={[styles.entryMeta, { color: c.muted }]}
                            >
                              {timeStr}
                            </Text>
                          )}
                        </View>

                        {bulkMode ? (
                          <Pressable
                            accessibilityRole="checkbox"
                            accessibilityLabel={
                              isSelected
                                ? `${t('nutrition.diary.entryDeselect')} · ${entry.name}`
                                : `${t('nutrition.diary.entrySelect')} · ${entry.name}`
                            }
                            accessibilityState={{
                              checked: isSelected,
                              selected: isSelected,
                              disabled: busy,
                            }}
                            disabled={busy}
                            onPress={() => toggleSelectEntry(entry.id)}
                            style={[
                              styles.bulkCheckbox,
                              {
                                borderColor: isSelected ? c.accent : c.border,
                                backgroundColor: isSelected
                                  ? c.accent
                                  : c.surface,
                              },
                            ]}
                          >
                            {isSelected ? (
                              <Icon
                                name="check"
                                size={18}
                                color={c.accentText}
                              />
                            ) : null}
                          </Pressable>
                        ) : (
                          (onMoveEntry || onEditEntry || onDeleteEntry) && (
                            <CircleAction
                              icon="ellipsis"
                              label={`Options · ${entry.name}`}
                              disabled={busy}
                              onPress={() => setEntryMenu(entry.id)}
                            />
                          )
                        )}
                      </View>
                      <Sheet
                        title={entry.name}
                        visible={entryMenu === entry.id}
                        onClose={() => setEntryMenu(null)}
                      >
                        <Group>
                          {onMoveEntry && activeSlots.length > 1 && (
                            <MenuRow
                              icon="arrow-right"
                              label={t('nutrition.diary.entryMove')}
                              onPress={() => {
                                setEntryMenu(null);
                                setMovingEntryId(entry.id);
                              }}
                            />
                          )}
                          {onEditEntry && (
                            <MenuRow
                              icon="notebook"
                              label={t('nutrition.diary.entryEdit')}
                              onPress={() => {
                                setEntryMenu(null);
                                onEditEntry(entry);
                              }}
                            />
                          )}
                          {onDeleteEntry && (
                            <MenuRow
                              icon="x"
                              destructive
                              label={t('nutrition.diary.entryDelete')}
                              onPress={() => {
                                setEntryMenu(null);
                                void runAction(() => onDeleteEntry(entry.id));
                              }}
                            />
                          )}
                        </Group>
                      </Sheet>

                      {movingEntryId === entry.id && onMoveEntry && (
                        <Row>
                          {activeSlots
                            .filter((target) => target.id !== slot.id)
                            .map((target) => (
                              <Button
                                key={target.id}
                                title={`${t('nutrition.diary.entryMove')} → ${target.label}`}
                                secondary
                                disabled={busy}
                                onPress={() => {
                                  void runAction(async () => {
                                    await onMoveEntry(entry.id, target.id);
                                    setMovingEntryId(null);
                                  });
                                }}
                              />
                            ))}
                        </Row>
                      )}
                    </View>
                  );
                })}
            </View>
          );
        })}
      </Group>

      {/* Add Custom Meal Slot */}
      {onCreateMealSlot && (
        <Group>
          <MenuRow
            icon="plus"
            label={t('nutrition.diary.addSlot')}
            disabled={busy}
            onPress={() => setCreatingSlot(!creatingSlot)}
          />
          {creatingSlot && (
            <View style={{ padding: 14, gap: 8 }}>
              <Field
                label={t('nutrition.diary.newSlotLabel')}
                value={newSlotLabel}
                editable={!busy}
                onChangeText={setNewSlotLabel}
                maxLength={100}
              />
              <Button
                title={t('nutrition.diary.createSlot')}
                disabled={busy || !newSlotLabel.trim()}
                onPress={() => {
                  const trimmed = newSlotLabel.trim();
                  if (!trimmed) return;
                  void runAction(async () => {
                    await onCreateMealSlot(trimmed);
                    setNewSlotLabel('');
                    setCreatingSlot(false);
                  });
                }}
              />
            </View>
          )}
        </Group>
      )}

      {/* Daily Private Note (§68) */}
      {onSaveNote && (
        <Group>
          <MenuRow
            icon="lock"
            label={t('nutrition.diary.privateNoteTitle')}
            detail={dailyNoteBase ? dailyNoteBase.slice(0, 75) : undefined}
            onPress={() => setNoteDate(noteDate === date ? null : date)}
          />
          {noteDate === date && (
            <View style={{ padding: 14, gap: 9 }}>
              <Label muted>{t('nutrition.diary.privateNoteBadge')}</Label>
              <Field
                label={t('nutrition.diary.privateNoteTitle')}
                placeholder={t('nutrition.diary.privateNotePlaceholder')}
                value={dailyNoteDraft}
                editable={!busy}
                onChangeText={(next) => {
                  setDailyNoteDraft(next);
                  setDailyNoteSaved(false);
                }}
                multiline
                maxLength={2000}
              />
              {dailyNoteSaved && (
                <Label muted>{t('nutrition.diary.privateNoteSaved')}</Label>
              )}
              <Button
                title={t('nutrition.diary.privateNoteSave')}
                disabled={busy}
                onPress={() => {
                  void runAction(async () => {
                    await onSaveNote(dailyNoteDraft, null);
                    setDailyNoteSaved(true);
                  });
                }}
              />
            </View>
          )}
        </Group>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  section: {
    gap: spacing.xs,
  },
  dayPill: {
    minWidth: 42,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  scanBarcodeAction: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayPillText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  dayDot: {
    fontSize: typography.caption,
    lineHeight: 12,
    fontWeight: '700',
  },
  bulkBar: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  entryRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  entryName: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  entryMeta: {
    fontSize: typography.caption,
  },
  badge: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  badgeText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  banner: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  bannerText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  bulkCheckbox: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveMealChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
  },
  saveMealChipText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
