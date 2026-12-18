import {
  CircleAction,
  Group,
  Heading,
  MenuRow,
  Sheet,
} from '../../components/mobile';
import { Icon, IconButton } from '../../components/Icon';
import { DiaryEntryRow } from './DiaryEntryRow';
import { SwipeableDiaryRow } from './SwipeableDiaryRow';
import { localDiaryDate, nutrientTotals } from './calculations';
import { getWeekDates, shiftDiaryDate } from './diaryOperations';
import { computeDisplayedCarbs } from './goals';
import { NutritionSummary } from '../../components/NutritionSummary';
import { matchLegacyMealSlot } from '../../services/mealSlots';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tNutrition, type NutritionCoreKey } from '../../i18n/nutritionCore';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { iconTile, panel } from '../../theme/surfaces';
import type {
  CanonicalFoodItem,
  DiaryEntry,
  MealSlot,
  Nutrients,
} from '../../types/nutrition';
import type {
  CarbDisplayMode,
  NetCarbsRegion,
} from '../../types/nutritionAdvanced';
import { FoodCreator, type FoodCreatorSubmitInput } from './FoodCreator';
import { FoodDetails, type FoodDetailsLogInput } from './FoodDetails';
import { MealOrderSheet } from './MealOrderSheet';
import { mealIcon } from './mealIcon';
import {
  canEditFood,
  FoodSearch,
  type FoodProviderBannerStatus,
  type FoodSearchTab,
  type RecentFood,
} from './FoodSearch';
import {
  MealScanView,
  type SmartLogActions,
} from '../smartLogging/MealScanView';
import { QuickAdd, type QuickAddSubmitInput } from './QuickAdd';

export interface DiaryViewProps {
  isFocused?: boolean;
  onOpenFoodPage?: () => void;
  onOpenNutritionGoals?: () => void;
  title?: string;
  initialAction?: 'quick-add' | 'barcode' | 'search' | 'smart-log';
  smartLog?: SmartLogActions;
  initialSearchQuery?: string;
  calorieGoal?: number;
  baseCalorieGoal?: number;
  exerciseCaloriesAdded?: number;
  carbDisplayMode?: CarbDisplayMode;
  netCarbsRegion?: NetCarbsRegion;
  proteinGoalG?: number;
  carbsGoalG?: number;
  fatGoalG?: number;
  date: string;
  todayDate?: string;
  mealSlots: MealSlot[];
  entries: DiaryEntry[];
  loggedDates?: ReadonlySet<string> | string[];
  dailyTotals?: Nutrients;
  userAllergens?: string[];
  locale?: 'fr' | 'en';

  // Search / Catalog state injected by container
  searchResults?: CanonicalFoodItem[];
  recentFoods?: RecentFood[];
  frequentFoods?: CanonicalFoodItem[];
  favoriteFoods?: CanonicalFoodItem[];
  myFoods?: CanonicalFoodItem[];
  favoriteIds?: ReadonlySet<string> | string[];
  providerStatus?: FoodProviderBannerStatus;
  searchLoading?: boolean;
  searchHasMore?: boolean;
  searchLoadingMore?: boolean;
  searchDebounceMs?: number;
  searchExpanding?: boolean;
  onExpandSearch?: (query: string) => Promise<void> | void;

  // Date navigation
  onChangeDate: (nextDate: string) => void;
  onPrepareDate?: (nextDate: string) => void;
  dayFallback?: ReactNode;

  // Meal slot callbacks
  onCreateMealSlot?: (label: string) => Promise<void> | void;
  onReorderMealSlots?: (ids: string[]) => Promise<void> | void;
  onDeleteMealSlot?: (
    slotId: string,
    entryIds: string[],
  ) => Promise<void> | void;
  onCopyMeal?: (mealSlotId: string, targetDate: string) => Promise<void> | void;
  /** Returns the actual source date, or null when no previous meal exists. */
  onCopyFromYesterday?: (
    mealSlotId: string,
  ) => Promise<string | null | void> | void;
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
  onSubViewChange?: (subView: DiarySubView) => void;
}

export type DiarySubView =
  'SMART_LOG' | 'DIARY' | 'SEARCH' | 'DETAILS' | 'CREATOR' | 'QUICK_ADD';

function parseIsoDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function sumEntryNutrients(entries: DiaryEntry[]): Nutrients {
  const active = entries.filter((entry) => !entry.deletedAt);
  try {
    return nutrientTotals(active.map((entry) => entry.nutrients));
  } catch {
    const totals: Nutrients = {};
    for (const entry of active) {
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
}

export function DiaryView({
  isFocused = true,
  title,
  onOpenNutritionGoals,
  initialAction,
  smartLog,
  initialSearchQuery,
  calorieGoal,
  baseCalorieGoal,
  exerciseCaloriesAdded,
  carbDisplayMode = 'TOTAL_CARBS',
  netCarbsRegion = 'EU',
  proteinGoalG,
  carbsGoalG,
  fatGoalG,
  date,
  todayDate,
  mealSlots,
  entries,
  loggedDates,
  dailyTotals,
  userAllergens,
  locale = 'fr',
  searchResults = [],
  recentFoods = [],
  frequentFoods = [],
  favoriteFoods = [],
  myFoods = [],
  favoriteIds,
  providerStatus = 'ONLINE',
  searchLoading = false,
  searchHasMore = false,
  searchLoadingMore = false,
  searchDebounceMs = 125,
  onOpenFoodPage,
  searchExpanding,
  onExpandSearch,
  onChangeDate: changeDate,
  onPrepareDate,
  dayFallback,
  onCreateMealSlot,
  onReorderMealSlots,
  onDeleteMealSlot,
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
  onSearchFoods,
  onSearchTabChange,
  onSearchLoadMore,
  onBarcodeLookup,
  onToggleFavorite,
  onCreateCustomFood,
  onSubViewChange,
}: DiaryViewProps) {
  const c = useTheme();
  const t = (key: NutritionCoreKey, params?: Record<string, string | number>) =>
    tNutrition(locale, key, params);

  const resolvedToday = todayDate ?? localDiaryDate(new Date());

  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPanel, setBulkPanel] = useState<'NONE' | 'MOVE' | 'COPY'>('NONE');
  const [bulkTargetDate, setBulkTargetDate] = useState(date);
  const [bulkTargetSlotId, setBulkTargetSlotId] = useState<string>('');

  const [orderingMeals, setOrderingMeals] = useState(false);
  const [newSlotLabel, setNewSlotLabel] = useState<string | null>(null);

  const [copyingSlotId, setCopyingSlotId] = useState<string | null>(null);
  const [copySlotTargetDate, setCopySlotTargetDate] = useState(date);
  const pendingCopies = useRef(new Set<string>());
  const [copyNotice, setCopyNotice] = useState<{
    mealKey: string;
    kind: 'copied' | 'error';
    message: string;
  } | null>(null);
  useEffect(() => {
    if (!copyNotice) return;
    const timer = setTimeout(() => setCopyNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [copyNotice]);

  const [savingMealSlotId, setSavingMealSlotId] = useState<string | null>(null);
  const [saveMealNameDraft, setSaveMealNameDraft] = useState('');

  const [movingEntryId, setMovingEntryId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const [subView, setSubView] = useState<DiarySubView>(
    initialAction === 'smart-log' && smartLog
      ? 'SMART_LOG'
      : initialAction === 'quick-add'
        ? 'QUICK_ADD'
        : initialAction === 'barcode' || initialAction === 'search'
          ? 'SEARCH'
          : 'DIARY',
  );
  useLayoutEffect(() => {
    if (subView !== 'DIARY') onOpenFoodPage?.();
  }, [subView, onOpenFoodPage]);
  useEffect(() => {
    onSubViewChange?.(subView);
  }, [onSubViewChange, subView]);
  const [openScanner, setOpenScanner] = useState(initialAction === 'barcode');
  const [searchText, setSearchText] = useState(initialSearchQuery ?? '');
  const [searchTab, setSearchTab] = useState<FoodSearchTab>('SEARCH');
  const appliedInitialQueryRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    const trimmed = initialSearchQuery?.trim();
    if (!trimmed || appliedInitialQueryRef.current === trimmed) return;
    appliedInitialQueryRef.current = trimmed;
    setSearchText(initialSearchQuery ?? '');
    if (subView === 'SEARCH') {
      void onSearchFoods?.(trimmed);
    }
  }, [initialSearchQuery, onSearchFoods, subView]);
  const exitSearch = () => {
    setSearchText('');
    setSearchTab('SEARCH');
    setEditingCustomFood(null);
    void onSearchFoods?.('');
    setSubView('DIARY');
  };
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [selectedFood, setSelectedFood] = useState<CanonicalFoodItem | null>(
    null,
  );
  const [editingCustomFood, setEditingCustomFood] =
    useState<CanonicalFoodItem | null>(null);
  const [creatorBarcode, setCreatorBarcode] = useState<string | undefined>(
    undefined,
  );

  const [actionError, setActionError] = useState<string | null>(null);
  const [entryMenu, setEntryMenu] = useState<string | null>(null);
  const [mealMenu, setMealMenu] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [expandedMeals, setExpandedMeals] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [busy, setBusy] = useState(false);

  // The next day can have different meals, even when both days are cached.
  const [selectionDate, setSelectionDate] = useState(date);
  if (selectionDate !== date) {
    setSelectionDate(date);
    setSelectedIds([]);
    setBulkMode(false);
    setBulkPanel('NONE');
    setBulkTargetSlotId('');
    setCopyingSlotId(null);
    setCopyNotice(null);
    setMovingEntryId(null);
    setEntryMenu(null);
    setMealMenu(null);
    setSavingMealSlotId(null);
    setOrderingMeals(false);
  }

  const visibleDate = isFocused && subView === 'DIARY' ? date : null;
  const [previousVisibleDate, setPreviousVisibleDate] = useState(visibleDate);
  if (previousVisibleDate !== visibleDate) {
    setPreviousVisibleDate(visibleDate);
    setExpandedMeals(new Set());
    setRevealedKey(null);
  }

  const activeSlots = useMemo(
    () =>
      mealSlots
        .filter((slot) => !slot.archived && !slot.deletedAt)
        .sort((a, b) => a.position - b.position),
    [mealSlots],
  );

  const canOrderMeals =
    !!onReorderMealSlots && activeSlots.length > 1 && !bulkMode;

  const activeEntries = useMemo(
    () => entries.filter((entry) => !entry.deletedAt),
    [entries],
  );

  const computedTotals = useMemo(
    () => dailyTotals ?? sumEntryNutrients(activeEntries),
    [dailyTotals, activeEntries],
  );
  // An empty diary has zero intake. A logged food may have missing nutrients.
  const emptyDayValue = activeEntries.length === 0 ? 0 : undefined;

  const displayedCarbs = useMemo(
    () =>
      computeDisplayedCarbs(computedTotals, carbDisplayMode, netCarbsRegion),
    [computedTotals, carbDisplayMode, netCarbsRegion],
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

  const slotSummaries = useMemo(() => {
    const groups = new Map<MealSlot | null, DiaryEntry[]>();
    const byId = new Map(activeSlots.map((slot) => [slot.id, slot]));
    for (const slot of activeSlots) groups.set(slot, []);
    const unassigned: DiaryEntry[] = [];
    for (const entry of activeEntries) {
      // Only legacy entries without a slot ID may be matched by name.
      const slot = entry.mealSlotId
        ? byId.get(entry.mealSlotId)
        : matchLegacyMealSlot(activeSlots, entry.meal);
      if (slot) groups.get(slot)!.push(entry);
      else unassigned.push(entry);
    }
    if (unassigned.length) groups.set(null, unassigned);
    return Array.from(groups, ([slot, slotEntries]) => ({
      slot,
      slotEntries,
      slotTotals: sumEntryNutrients(slotEntries),
    }));
  }, [activeSlots, activeEntries]);

  const onChangeDate = (nextDate: string) => {
    setRevealedKey(null);
    changeDate(nextDate);
  };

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

  // Copying is local to one meal. Do not toggle the screen-wide busy flag:
  // it also disables navigation and unmounts every swipeable row.
  const copyPreviousMeal = async (slot: MealSlot) => {
    const mealKey = date + ':' + slot.id;
    if (!onCopyFromYesterday || busy || pendingCopies.current.has(mealKey))
      return;
    pendingCopies.current.add(mealKey);
    setRevealedKey(null);
    setMealMenu(null);
    try {
      const sourceDate = await onCopyFromYesterday(slot.id);
      if (!sourceDate) return;
      setCopyNotice({
        mealKey,
        kind: 'copied',
        message: t('nutrition.diary.copiedFromDate', {
          date:
            parseIsoDate(sourceDate)?.toLocaleDateString(locale, {
              day: 'numeric',
              month: 'short',
            }) ?? sourceDate,
        }),
      });
    } catch {
      setCopyNotice({
        mealKey,
        kind: 'error',
        message: t('nutrition.errorGeneric'),
      });
    } finally {
      pendingCopies.current.delete(mealKey);
    }
  };

  const createMealSlot = () => {
    const label = newSlotLabel?.trim();
    if (!label || !onCreateMealSlot) return;
    void runAction(async () => {
      await onCreateMealSlot(label);
      setNewSlotLabel(null);
    });
  };

  const toggleSelectEntry = (entryId: string) => {
    setSelectedIds((prev) =>
      prev.includes(entryId)
        ? prev.filter((id) => id !== entryId)
        : [...prev, entryId],
    );
  };

  const toggleMeal = (key: string) => {
    setExpandedMeals((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const startSelection = (entryId: string) => {
    setRevealedKey(null);
    setMovingEntryId(null);
    setSelectedIds([entryId]);
    setBulkPanel('NONE');
    setBulkMode(true);
  };

  const endSelection = () => {
    setSelectedIds([]);
    setBulkPanel('NONE');
    setBulkMode(false);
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

  const diaryTitle = title ?? (locale === 'fr' ? 'Journal' : 'Diary');
  const subHeader = <Heading testID="diary-screen" title={diaryTitle} />;

  if (subView === 'QUICK_ADD') {
    return (
      <View style={styles.container}>
        {subHeader}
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
        {subHeader}
        <FoodCreator
          initialFood={editingCustomFood ?? undefined}
          initialBarcode={creatorBarcode}
          locale={locale}
          onSubmit={async (input) => {
            const created = await onCreateCustomFood?.(input);
            setCreatorBarcode(undefined);
            setEditingCustomFood(null);
            if (created) {
              setSelectedFood(created);
              setSubView('DETAILS');
            } else {
              setSubView('SEARCH');
            }
          }}
          onCancel={() => {
            setCreatorBarcode(undefined);
            setEditingCustomFood(null);
            setSubView(selectedFood ? 'DETAILS' : 'SEARCH');
          }}
        />
      </View>
    );
  }

  if (subView === 'DETAILS' && selectedFood) {
    return (
      <FoodDetails
        food={selectedFood}
        isFocused={isFocused}
        diaryDate={date}
        mealSlots={activeSlots}
        initialMealSlotId={activeSlot?.id}
        isFavorite={favoriteSet.has(selectedFood.id)}
        userAllergens={userAllergens}
        locale={locale}
        onToggleFavorite={onToggleFavorite}
        onEditFood={
          onCreateCustomFood && canEditFood(selectedFood, searchTab, myFoods)
            ? (food) => {
                setEditingCustomFood(food);
                setCreatorBarcode(undefined);
                setSubView('CREATOR');
              }
            : undefined
        }
        onLog={async (input) => {
          await onLogFood?.(input);
          setSelectedFood(null);
          exitSearch();
        }}
        onClose={() => {
          setSelectedFood(null);
          setSubView('SEARCH');
        }}
      />
    );
  }

  if (subView === 'SMART_LOG' && smartLog) {
    return (
      <MealScanView
        key={date}
        {...smartLog}
        isFocused={isFocused}
        locale={locale}
        diaryDate={date}
        mealSlots={activeSlots}
        mealSlotId={activeSlot?.id}
        onCancel={() => setSubView('SEARCH')}
        onConfirmLog={async (payload) => {
          await smartLog.onConfirmLog(payload);
          exitSearch();
        }}
      />
    );
  }

  if (subView === 'SEARCH') {
    return (
      <View style={styles.container}>
        <FoodSearch
          mealName={activeSlot?.label}
          initialQuery={searchText}
          initialTab={searchTab}
          onQueryChange={setSearchText}
          expanding={searchExpanding}
          onExpandSearch={onExpandSearch}
          initialScannerOpen={openScanner}
          onScannerOpened={() => setOpenScanner(false)}
          results={searchResults}
          recentFoods={recentFoods}
          frequentFoods={frequentFoods}
          favoriteFoods={favoriteFoods}
          myFoods={myFoods}
          favoriteIds={favoriteSet}
          providerStatus={providerStatus}
          loading={searchLoading}
          loadingMore={searchLoadingMore}
          hasMore={searchHasMore}
          debounceMs={searchDebounceMs}
          locale={locale}
          onSearch={onSearchFoods}
          onTabChange={(tab) => {
            setSearchTab(tab);
            onSearchTabChange?.(tab);
          }}
          onLoadMore={onSearchLoadMore}
          onOpenSmartLog={smartLog ? () => setSubView('SMART_LOG') : undefined}
          onBarcodeLookup={onBarcodeLookup}
          onToggleFavorite={onToggleFavorite}
          onSelectFood={(food) => {
            setSelectedFood(food);
            setSubView('DETAILS');
          }}
          onEditFood={
            onCreateCustomFood
              ? (food) => {
                  setSelectedFood(null);
                  setEditingCustomFood(food);
                  setCreatorBarcode(undefined);
                  setSubView('CREATOR');
                }
              : undefined
          }
          onQuickLog={
            onQuickLogFood
              ? (food) => onQuickLogFood(food, activeSlot)
              : undefined
          }
          onCreateFood={(prefillBarcode) => {
            setSelectedFood(null);
            setEditingCustomFood(null);
            setCreatorBarcode(prefillBarcode);
            setSubView('CREATOR');
          }}
          onClose={exitSearch}
        />
      </View>
    );
  }

  const selectedDate = parseIsoDate(date);
  const previousWeekDate = shiftDiaryDate(date, -7);
  const nextWeekDate = shiftDiaryDate(date, 7);
  const yesterday = shiftDiaryDate(resolvedToday, -1);
  const tomorrow = shiftDiaryDate(resolvedToday, 1);
  const dayLabel =
    date === resolvedToday
      ? t('nutrition.diary.today')
      : date === yesterday
        ? t('nutrition.diary.quickDateYesterday')
        : date === tomorrow
          ? t('nutrition.diary.quickDateTomorrow')
          : (selectedDate?.toLocaleDateString(locale, { weekday: 'long' }) ??
            date);
  const dateLabel =
    selectedDate?.toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }) ?? date;

  const deleteFood = (entryId: string) => {
    if (!onDeleteEntry || busy || bulkMode) return;
    setEntryMenu(null);
    setRevealedKey(null);
    void runAction(async () => {
      await onDeleteEntry(entryId);
      if (movingEntryId === entryId) setMovingEntryId(null);
    });
  };
  const deleteMeal = (slot: MealSlot, entries: DiaryEntry[]) => {
    if (!onDeleteMealSlot || busy || bulkMode) return;
    setMealMenu(null);
    setRevealedKey(null);
    void runAction(async () => {
      await onDeleteMealSlot(
        slot.id,
        entries.map((entry) => entry.id),
      );
      if (activeSlotId === slot.id) setActiveSlotId(null);
      if (copyingSlotId === slot.id) setCopyingSlotId(null);
      if (bulkTargetSlotId === slot.id) setBulkTargetSlotId('');
    });
  };
  const canSelectEntries =
    onBulkDelete || onBulkMove || onBulkCopy || onBulkDuplicate;
  const menuEntry = entryMenu
    ? activeEntries.find((entry) => entry.id === entryMenu)
    : null;
  const menuSlot = menuEntry
    ? slotSummaries.find(({ slotEntries }) => slotEntries.includes(menuEntry))
        ?.slot
    : null;

  const calendar = (
    <>
      {subHeader}
      <View style={[panel(c), styles.calendar]}>
        <View style={styles.dateControls}>
          <IconButton
            name="arrow-left"
            label={t('nutrition.diary.prevWeek')}
            disabled={busy}
            onPressIn={() => onPrepareDate?.(previousWeekDate)}
            onPress={() => onChangeDate(previousWeekDate)}
          />
          <Pressable
            testID="diary-selected-date"
            accessibilityRole="button"
            accessibilityLabel={dayLabel}
            accessibilityValue={{ text: dateLabel }}
            accessibilityHint={
              date !== resolvedToday
                ? t('nutrition.diary.returnToday')
                : undefined
            }
            disabled={busy}
            onPressIn={() => onPrepareDate?.(resolvedToday)}
            onPress={() => onChangeDate(resolvedToday)}
            style={styles.dateButton}
          >
            <Text
              style={{
                color: c.accent,
                fontSize: 15,
                fontWeight: '800',
                textAlign: 'center',
              }}
            >
              {dayLabel.charAt(0).toLocaleUpperCase(locale) + dayLabel.slice(1)}
            </Text>
            <Text
              style={{
                color: c.muted,
                fontSize: 12,
                fontWeight: '600',
                textAlign: 'center',
              }}
            >
              {dateLabel}
            </Text>
          </Pressable>
          <IconButton
            name="arrow-right"
            label={t('nutrition.diary.nextWeek')}
            disabled={busy}
            onPressIn={() => onPrepareDate?.(nextWeekDate)}
            onPress={() => onChangeDate(nextWeekDate)}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 3 }}>
          {weekDates.map((day) => {
            const isSelected = day === date;
            const hasEntries = loggedDateSet.has(day);
            const shortDay = Number(day.slice(8, 10));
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
                onPressIn={() => onPrepareDate?.(day)}
                onPress={() => onChangeDate(day)}
                style={[
                  styles.dayPill,
                  isSelected && { backgroundColor: c.accent },
                  !isSelected &&
                    day === resolvedToday && {
                      borderWidth: 1,
                      borderColor: c.accent,
                    },
                ]}
              >
                <Text
                  style={{
                    fontWeight: '600',
                    fontSize: 12,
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
                  <View
                    accessible={false}
                    style={[
                      styles.dayDot,
                      { backgroundColor: isSelected ? c.accentText : c.accent },
                    ]}
                  />
                )}
              </Pressable>
            );
          })}
        </View>
      </View>
    </>
  );
  if (dayFallback) {
    return (
      <View style={styles.container}>
        {calendar}
        {dayFallback}
      </View>
    );
  }
  return (
    <View style={styles.container}>
      {calendar}
      <Card>
        <NutritionSummary
          variant="diary"
          locale={locale}
          heading={
            <View
              style={[
                styles.energyHeading,
                onOpenNutritionGoals && styles.energyHeadingWithAction,
              ]}
            >
              <Icon name="zap" color={c.accent} size={16} filled />
              <Text
                accessibilityRole="header"
                style={{
                  color: c.text,
                  fontWeight: '800',
                  fontSize: 15,
                  flex: 1,
                }}
              >
                {t('nutrition.diary.dailyEnergy')}
              </Text>
              {onOpenNutritionGoals && (
                <IconButton
                  name="ellipsis"
                  label={t('nutrition.diary.openGoals')}
                  testID="diary-tools"
                  onPress={onOpenNutritionGoals}
                />
              )}
            </View>
          }
          caloriesConsumed={computedTotals.energy_kcal?.value ?? emptyDayValue}
          caloriesGoal={calorieGoal}
          proteinG={computedTotals.protein?.value ?? emptyDayValue}
          carbsG={displayedCarbs.value ?? emptyDayValue}
          fatG={computedTotals.fat?.value ?? emptyDayValue}
          proteinGoalG={proteinGoalG}
          carbsGoalG={carbsGoalG}
          fatGoalG={fatGoalG}
        />
        {((exerciseCaloriesAdded !== undefined &&
          exerciseCaloriesAdded > 0 &&
          baseCalorieGoal !== undefined &&
          calorieGoal !== undefined) ||
          carbDisplayMode === 'NET_CARBS') && (
          <View style={styles.summaryMetaRow}>
            {exerciseCaloriesAdded !== undefined &&
              exerciseCaloriesAdded > 0 &&
              baseCalorieGoal !== undefined &&
              calorieGoal !== undefined && (
                <View
                  testID="diary-activity-budget"
                  style={[styles.summaryMetaPill, { backgroundColor: c.soft }]}
                >
                  <Text style={[styles.summaryMetaText, { color: c.accent }]}>
                    {t('nutrition.diary.activityBudget', {
                      base: Math.round(baseCalorieGoal),
                      activity: Math.round(exerciseCaloriesAdded),
                      total: Math.round(calorieGoal),
                    })}
                  </Text>
                </View>
              )}
            {carbDisplayMode === 'NET_CARBS' && (
              <View
                testID="diary-net-carbs-badge"
                style={[styles.summaryMetaPill, { backgroundColor: c.soft }]}
              >
                <Text style={[styles.summaryMetaText, { color: c.accent }]}>
                  {displayedCarbs.value !== undefined &&
                  displayedCarbs.totalCarbsG !== undefined &&
                  displayedCarbs.value !== displayedCarbs.totalCarbsG
                    ? t('nutrition.diary.netCarbsDetail', {
                        region:
                          netCarbsRegion === 'US'
                            ? 'US'
                            : locale === 'fr'
                              ? 'UE'
                              : 'EU',
                        net: Number(displayedCarbs.value.toFixed(1)),
                        total: Number(displayedCarbs.totalCarbsG.toFixed(1)),
                      })
                    : t('nutrition.diary.netCarbsBadge', {
                        region:
                          netCarbsRegion === 'US'
                            ? 'US'
                            : locale === 'fr'
                              ? 'UE'
                              : 'EU',
                      })}
                </Text>
              </View>
            )}
          </View>
        )}
        {hasPartialTotals && (
          <Label muted>{t('nutrition.diary.partialTotals')}</Label>
        )}
      </Card>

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

      <View testID="diary-meals" style={[panel(c), styles.meals]}>
        <View style={styles.mealsHeader}>
          <Text
            accessibilityRole="header"
            style={[styles.mealsTitle, { color: c.text }]}
          >
            {locale === 'fr' ? 'Mes repas' : 'My meals'}
          </Text>
        </View>
        {bulkMode && (
          <View
            style={[
              styles.bulkBar,
              { backgroundColor: c.raised, borderColor: c.border },
            ]}
          >
            <View style={styles.mealsHeader}>
              <Label>
                {t('nutrition.diary.bulkSelectedCount', {
                  count: selectedIds.length,
                })}
              </Label>
              <IconButton
                name="x"
                label={t('nutrition.diary.bulkCancel')}
                disabled={busy}
                onPress={endSelection}
              />
            </View>
            <Row>
              <Button
                title={t('nutrition.diary.bulkDelete')}
                secondary
                disabled={busy || selectedIds.length === 0}
                onPress={() => {
                  if (!onBulkDelete || selectedIds.length === 0) return;
                  void runAction(async () => {
                    await onBulkDelete(selectedIds);
                    endSelection();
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
                    endSelection();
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
                      endSelection();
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
                        target: yesterday,
                      },
                      {
                        label: t('nutrition.diary.today'),
                        target: resolvedToday,
                      },
                      {
                        label: t('nutrition.diary.quickDateTomorrow'),
                        target: tomorrow,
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
                      endSelection();
                      setActionFeedback(t('nutrition.diary.actionCompleted'));
                    });
                  }}
                />
              </View>
            )}
          </View>
        )}
        {slotSummaries.map(({ slot, slotEntries, slotTotals }, index) => {
          const kcal = slotTotals.energy_kcal?.value;
          const id = slot?.id ?? 'unassigned';
          const name = slot?.label ?? t('nutrition.diary.unassigned');
          const mealKey = date + ':' + id;
          const notice = copyNotice?.mealKey === mealKey ? copyNotice : null;
          const copied = notice?.kind === 'copied';
          const hasEntries = slotEntries.length > 0;
          const showCopy =
            slot && !hasEntries && onCopyFromYesterday && !bulkMode;
          const energyLabel = showCopy
            ? undefined
            : kcal === undefined
              ? t('nutrition.dash')
              : `${Math.round(kcal)} kcal`;
          const mealValue = copied
            ? [notice.message, energyLabel].filter(Boolean).join(' ')
            : energyLabel;
          const expanded = hasEntries && expandedMeals.has(mealKey);
          const optionsLabel = 'Options · ' + name;
          const canDelete = slot && onDeleteMealSlot && !busy && !bulkMode;
          const deleteLabel = t(
            slot?.isDefault
              ? 'nutrition.diary.deleteSlotForDay'
              : 'nutrition.diary.deleteSlotFromDay',
          );
          const canOpenEntry =
            onEditEntry ||
            onDeleteEntry ||
            (onMoveEntry && activeSlots.some((target) => target !== slot));
          const header = (
            <View style={styles.mealRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={hasEntries ? name : optionsLabel}
                accessibilityActions={
                  canDelete
                    ? [
                        {
                          name: 'delete',
                          label: deleteLabel,
                        },
                      ]
                    : undefined
                }
                onAccessibilityAction={(event) => {
                  if (canDelete && event.nativeEvent.actionName === 'delete')
                    deleteMeal(slot, slotEntries);
                }}
                accessibilityState={{
                  expanded: hasEntries ? expanded : undefined,
                  disabled: busy,
                }}
                accessibilityLiveRegion={copied ? 'polite' : undefined}
                accessibilityValue={mealValue ? { text: mealValue } : undefined}
                testID={
                  hasEntries || !slot
                    ? 'meal-toggle-' + id
                    : 'meal-options-' + slot.key
                }
                disabled={busy}
                onPress={() => {
                  setRevealedKey(null);
                  if (hasEntries) toggleMeal(mealKey);
                  else if (slot) setMealMenu(slot.id);
                }}
                style={({ pressed }) => [
                  styles.mealSummary,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <Icon
                  name={copied ? 'check' : mealIcon(slot?.key ?? '')}
                  size={22}
                  color={c.accent}
                />
                <View style={styles.mealInfo}>
                  <View style={styles.mealTitle}>
                    <Text style={[styles.mealLabel, { color: c.text }]}>
                      {name}
                    </Text>
                    {hasEntries && (
                      <Icon
                        name={expanded ? 'chevron-down' : 'chevron-right'}
                        size={16}
                        color={c.accent}
                      />
                    )}
                  </View>
                  {!showCopy && (
                    <Text style={[styles.mealEnergy, { color: c.text }]}>
                      {kcal === undefined
                        ? t('nutrition.dash')
                        : Math.round(kcal)}
                      {kcal !== undefined && (
                        <Text
                          style={{
                            fontWeight: '500',
                            color: c.muted,
                            fontSize: 13,
                          }}
                        >
                          {' '}
                          kcal
                        </Text>
                      )}
                    </Text>
                  )}
                </View>
              </Pressable>
              {slot && hasEntries && (
                <IconButton
                  name="ellipsis"
                  label={optionsLabel}
                  testID={'meal-options-' + slot.key}
                  color={c.muted}
                  disabled={busy}
                  onPress={() => {
                    setRevealedKey(null);
                    setMealMenu(slot.id);
                  }}
                />
              )}
              {showCopy && (
                <Pressable
                  testID={'meal-copy-yesterday-' + slot.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('nutrition.diary.copyYesterdayInline')} · ${slot.label}`}
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  onPress={() => void copyPreviousMeal(slot)}
                  style={({ pressed }) => [
                    styles.copyTarget,
                    { opacity: busy ? 0.45 : pressed ? 0.6 : 1 },
                  ]}
                >
                  <View style={[styles.copyButton, { borderColor: c.border }]}>
                    <Icon name="copy" size={15} color={c.muted} />
                    <Text style={[styles.copyLabel, { color: c.muted }]}>
                      {t('nutrition.diary.quickDateYesterday')}
                    </Text>
                  </View>
                </Pressable>
              )}
              {slot && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t('nutrition.diary.slotAddFood')} · ${slot.label}`}
                  disabled={busy}
                  onPress={() => {
                    setRevealedKey(null);
                    setActiveSlotId(slot.id);
                    setSubView('SEARCH');
                  }}
                  style={({ pressed }) => [
                    styles.iconTarget,
                    { opacity: busy ? 0.45 : pressed ? 0.65 : 1 },
                  ]}
                >
                  <View style={iconTile(c, 34)}>
                    <Icon name="plus" color={c.accent} size={19} />
                  </View>
                </Pressable>
              )}
            </View>
          );
          return (
            <View
              key={id}
              testID={'diary-meal-' + id}
              style={
                index > 0
                  ? {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: c.border,
                    }
                  : undefined
              }
            >
              {canDelete ? (
                <SwipeableDiaryRow
                  kind="meal"
                  id={id}
                  deleteLabel={deleteLabel}
                  revealedKey={revealedKey}
                  onReveal={setRevealedKey}
                  onDelete={() => deleteMeal(slot, slotEntries)}
                  locale={locale}
                  title={name}
                  icon={mealIcon(slot.key)}
                >
                  {header}
                </SwipeableDiaryRow>
              ) : (
                header
              )}
              {notice?.kind === 'error' && (
                <Text
                  accessibilityLiveRegion="polite"
                  style={[styles.copyNote, { color: c.muted }]}
                >
                  {notice.message}
                </Text>
              )}
              {expanded && (
                <View style={[styles.foodList, { backgroundColor: c.raised }]}>
                  {slotEntries.map((entry, foodIndex) => {
                    const remove =
                      onDeleteEntry && !busy && !bulkMode
                        ? () => deleteFood(entry.id)
                        : undefined;
                    const entryRow = (
                      <DiaryEntryRow
                        entry={entry}
                        locale={locale}
                        disabled={busy}
                        onDelete={remove}
                        onLongPress={
                          !bulkMode && canSelectEntries
                            ? () => startSelection(entry.id)
                            : undefined
                        }
                        selected={
                          bulkMode ? selectedIds.includes(entry.id) : undefined
                        }
                        onPress={
                          bulkMode
                            ? () => toggleSelectEntry(entry.id)
                            : canOpenEntry
                              ? () => {
                                  setRevealedKey(null);
                                  setEntryMenu(entry.id);
                                }
                              : undefined
                        }
                      />
                    );
                    return (
                      <View key={entry.id} testID={'diary-entry-' + entry.id}>
                        {foodIndex > 0 && (
                          <View
                            style={[
                              styles.foodDivider,
                              { backgroundColor: c.border },
                            ]}
                          />
                        )}
                        {remove ? (
                          <SwipeableDiaryRow
                            kind="food"
                            id={entry.id}
                            revealedKey={revealedKey}
                            onReveal={setRevealedKey}
                            onDelete={remove}
                            locale={locale}
                            title={entry.name}
                          >
                            {entryRow}
                          </SwipeableDiaryRow>
                        ) : (
                          entryRow
                        )}
                        {movingEntryId === entry.id && onMoveEntry && (
                          <View style={styles.moveTargets}>
                            {activeSlots
                              .filter((target) => target !== slot)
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
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
              {slot && (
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
                        icon="copy"
                        label={t('nutrition.diary.slotSameAsYesterday')}
                        accessibilityLabel={`${t('nutrition.diary.slotSameAsYesterday')} · ${slot.label}`}
                        onPress={() => void copyPreviousMeal(slot)}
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
                    {canDelete && (
                      <MenuRow
                        icon="trash"
                        destructive
                        label={deleteLabel}
                        onPress={() => deleteMeal(slot, slotEntries)}
                      />
                    )}
                  </Group>
                </Sheet>
              )}
              {slot && copyingSlotId === slot.id && onCopyMeal && (
                <View style={styles.section}>
                  <Row>
                    {(
                      [
                        {
                          label: t('nutrition.diary.quickDateYesterday'),
                          target: yesterday,
                        },
                        {
                          label: t('nutrition.diary.today'),
                          target: resolvedToday,
                        },
                        {
                          label: t('nutrition.diary.quickDateTomorrow'),
                          target: tomorrow,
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

              {slot &&
                savingMealSlotId === slot.id &&
                onSaveSlotAsSavedMeal &&
                slotEntries.length > 0 && (
                  <Sheet
                    title={t('nutrition.diary.saveAsMeal')}
                    visible
                    onClose={() => setSavingMealSlotId(null)}
                  >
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
                  </Sheet>
                )}
            </View>
          );
        })}
        {(onCreateMealSlot || canOrderMeals) && (
          <View style={[styles.mealFooter, { borderTopColor: c.border }]}>
            {newSlotLabel === null ? (
              <View style={styles.mealActions}>
                {onCreateMealSlot && (
                  <Pressable
                    testID="diary-add-meal"
                    accessibilityRole="button"
                    accessibilityLabel={t('nutrition.diary.addSlot')}
                    disabled={busy}
                    onPress={() => setNewSlotLabel('')}
                    style={({ pressed }) => [
                      styles.addMeal,
                      pressed && { backgroundColor: c.soft },
                      busy && { opacity: 0.45 },
                    ]}
                  >
                    <Icon name="plus" color={c.accent} size={19} />
                    <Text style={[styles.addMealLabel, { color: c.accent }]}>
                      {t('nutrition.diary.addSlot')}
                    </Text>
                  </Pressable>
                )}
                {canOrderMeals && (
                  <CircleAction
                    icon="sliders-horizontal"
                    testID="meal-order-open"
                    label={t('nutrition.diary.organizeMeals')}
                    disabled={busy}
                    onPress={() => {
                      setRevealedKey(null);
                      setOrderingMeals(true);
                    }}
                  />
                )}
              </View>
            ) : (
              <View style={styles.mealForm}>
                <Field
                  autoFocus
                  label={t('nutrition.diary.newSlotLabel')}
                  value={newSlotLabel}
                  editable={!busy}
                  onChangeText={setNewSlotLabel}
                  maxLength={100}
                  returnKeyType="done"
                  onSubmitEditing={createMealSlot}
                />
                <View style={styles.mealFormActions}>
                  <Button
                    title={t('nutrition.cancel')}
                    secondary
                    disabled={busy}
                    onPress={() => setNewSlotLabel(null)}
                  />
                  <Button
                    title={t('nutrition.diary.createSlot')}
                    disabled={busy || !newSlotLabel.trim()}
                    onPress={createMealSlot}
                  />
                </View>
              </View>
            )}
          </View>
        )}
      </View>

      {orderingMeals && onReorderMealSlots && (
        <MealOrderSheet
          key={activeSlots
            .map((slot) => slot.id)
            .sort()
            .join(':')}
          slots={slotSummaries.flatMap(({ slot, slotEntries }) =>
            slot ? [{ ...slot, count: slotEntries.length }] : [],
          )}
          locale={locale}
          onSave={onReorderMealSlots}
          onClose={() => setOrderingMeals(false)}
        />
      )}

      {menuEntry && (
        <Sheet
          title={menuEntry.name}
          visible
          onClose={() => setEntryMenu(null)}
        >
          <Group>
            {onMoveEntry &&
              activeSlots.some((target) => target !== menuSlot) && (
                <MenuRow
                  icon="arrow-right"
                  label={t('nutrition.diary.entryMove')}
                  onPress={() => {
                    setEntryMenu(null);
                    setMovingEntryId(menuEntry.id);
                  }}
                />
              )}
            {onEditEntry && (
              <MenuRow
                icon="notebook"
                label={t('nutrition.diary.entryEdit')}
                onPress={() => {
                  setEntryMenu(null);
                  onEditEntry(menuEntry);
                }}
              />
            )}
            {onDeleteEntry && (
              <MenuRow
                icon="trash"
                destructive
                label={t('nutrition.diary.entryDelete')}
                onPress={() => deleteFood(menuEntry.id)}
              />
            )}
          </Group>
        </Sheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  section: {
    gap: spacing.xs,
  },
  calendar: { padding: 7, gap: 5 },
  dateControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateButton: {
    minHeight: 44,
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 8,
    rowGap: 1,
    justifyContent: 'center',
    alignItems: 'center',
    alignContent: 'center',
  },
  dayPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    gap: 4,
    paddingVertical: 6,
  },
  dayPillText: {
    fontSize: 17,
    fontWeight: '800',
  },
  dayDot: {
    position: 'absolute',
    bottom: 3,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  meals: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  mealsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    minHeight: 44,
  },
  mealsTitle: {
    fontWeight: '800',
    fontSize: 20,
    letterSpacing: -0.8,
    flexShrink: 1,
  },
  mealFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.xs,
  },
  mealActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  addMeal: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
  },
  addMealLabel: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '700',
  },
  mealForm: {
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  mealFormActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  mealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
  },
  mealSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minHeight: 48,
    gap: 8,
    marginRight: 3,
  },
  mealInfo: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 6,
    rowGap: 2,
    paddingVertical: 6,
  },
  mealTitle: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  mealLabel: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  mealEnergy: {
    fontSize: 15,
    fontWeight: '700',
  },
  iconTarget: {
    minWidth: 44,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyTarget: {
    minHeight: 48,
    maxWidth: '43%',
    justifyContent: 'center',
    marginRight: 4,
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 32,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  copyLabel: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  copyNote: {
    fontSize: typography.caption,
    marginLeft: 29,
    marginBottom: spacing.sm,
  },
  energyHeading: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  energyHeadingWithAction: {
    marginRight: -10,
    marginTop: -10,
    marginBottom: -8,
  },
  summaryMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  summaryMetaPill: {
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  summaryMetaText: {
    fontSize: 12,
    fontWeight: '700',
  },
  foodList: {
    borderRadius: radius.md,
    marginBottom: 13,
    marginTop: 1,
    overflow: 'hidden',
  },
  foodDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 13 },
  moveTargets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 13,
    paddingBottom: 12,
  },
  bulkBar: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  banner: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  bannerText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
