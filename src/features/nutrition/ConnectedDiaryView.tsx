import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import {
  CircleAction,
  Group,
  Heading,
  MenuRow,
  Sheet,
} from '../../components/mobile';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { SkeletonCard, TabLoadingCards } from '../../components/Skeleton';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { inset, panel, selectedSurface } from '../../theme/surfaces';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { useTranslation } from '../../i18n/useTranslation';
import { tNutrition } from '../../i18n/nutritionCore';
import { usePreferences } from '../../store/preferences';
import { useServices } from '../../providers/AppProvider';
import {
  getWeekDates,
  scaleCatalogFoodForEditor,
  scaleNutrients,
  type ProjectedFoodHistoryItem,
} from './diaryOperations';
import { getRecentAndFrequentFoods } from '../../services/nutritionDiary';
import { useDiaryDates } from './useDiaryDates';
import { userFoodToCanonical } from './providers/custom';
import type { ProviderStatus } from './providers/types';
import { searchFrProducts } from './providers/frProducts';
import type { ParsedIngredientProposal } from './recipes';
import { getFoodKey } from '../../services/foodCatalog';
import { mealSlotLabel } from '../../services/mealSlots';
import type { NutritionCoreServices } from '../../services/nutritionCore';
import {
  createNutritionAdvancedServices,
  type NutritionAdvancedServices,
} from '../../services/nutritionAdvanced';
import {
  createAiSmartHealthServices,
  type AiSmartHealthServices,
} from '../../services/aiSmartHealth';
import {
  createSocialServices,
  type SocialServices,
} from '../../services/social';
import type { AuthSyncServices } from '../../services/authSync';
import type {
  CreateRecipeInput,
  RecipeIngredientDraft,
  RecipeWithDetails,
} from '../../services/recipes';
import type {
  SavedMealItemDraft,
  SavedMealWithItems,
} from '../../services/savedMeals';
import type { SaveNutritionGoalInput } from '../../services/nutritionGoals';
import type {
  CanonicalFoodItem,
  CanonicalNutrientKey,
  DiaryEntry,
  FoodFavoriteRef,
  FoodServingOption,
  MealSlot,
} from '../../types/nutrition';
import type { NutritionDashboardMode } from '../../types/nutritionAdvanced';
import type { AnalyticsNutrientKey } from './analytics';
import {
  BulkIngredientImport,
  type ConfirmedBulkImportPayload,
} from './BulkIngredientImport';
import { DailyNutrientView } from './DailyNutrientView';
import { DiaryView } from './DiaryView';
import { FoodAnalysis } from './FoodAnalysis';
import type { FoodCreatorSubmitInput } from './FoodCreator';
import type { FoodDetailsLogInput } from './FoodDetails';
import type { FoodProviderBannerStatus } from './FoodSearch';
import { GoalSettings } from './GoalSettings';
import { MacrosByMeal } from './MacrosByMeal';
import { NutrientDashboard } from './NutrientDashboard';
import type { QuickAddSubmitInput } from './QuickAdd';
import { RecipeEditor } from './RecipeEditor';
import { SavedMealsView } from './SavedMealsView';
import {
  MealScanView,
  type MealScanConfirmPayload,
} from '../smartLogging/MealScanView';
import {
  VoiceLogView,
  type VoiceLogConfirmPayload,
} from '../smartLogging/VoiceLogView';
import {
  DiarySharingView,
  type DiaryShareLinkFormPayload,
  type DiarySharePermissionFormPayload,
} from '../social/DiarySharingView';

export type NutritionSectionTab =
  'DIARY' | 'SMART_LOG' | 'MEALS_RECIPES' | 'GOALS' | 'ANALYTICS' | 'SHARING';

type AnalyticsSubTab = 'DASHBOARD' | 'DAILY' | 'ANALYSIS' | 'MEALS';
type MealsSubView = 'LIST' | 'RECIPE_EDITOR' | 'IMPORT' | 'SAVED_MEAL_EDITOR';
type SmartLogSubMode = 'VOICE' | 'SCAN';
type EditEntryUnit = 'portion' | 'g' | 'ml';

export type MealPhotoSourceMode = 'CAMERA' | 'GALLERY';

export interface PickedMealPhoto {
  uri: string;
  mimeType: string;
  byteSize: number;
}

export interface BoundDiaryViewProps {
  onOpenFoodPage?: () => void;
  onOpenPlan?: () => void;
  isFocused?: boolean;
  nutritionCore: NutritionCoreServices;
  nutritionAdvanced?: NutritionAdvancedServices;
  aiSmartHealth?: AiSmartHealthServices;
  social?: SocialServices;
  authSync?: AuthSyncServices;
  userAllergens?: string[];
  initialAction?: 'quick-add' | 'barcode' | 'search';
  initialSearchQuery?: string;
  initialDate?: string;
  todayDate?: string;
  initialSection?: NutritionSectionTab;
  searchDebounceMs?: number;
  includeRemoteSearch?: boolean;
  pickMealPhoto?: (
    source: MealPhotoSourceMode,
  ) => Promise<PickedMealPhoto | null>;
  captureVoiceAudio?: (options: {
    locale: 'fr' | 'en';
  }) => Promise<string | null>;
}
export type ConnectedDiaryViewProps = Omit<
  BoundDiaryViewProps,
  | 'nutritionCore'
  | 'nutritionAdvanced'
  | 'aiSmartHealth'
  | 'social'
  | 'authSync'
>;

const PAGE_SIZE = 20;

function deriveBannerStatus(
  statuses: Partial<Record<string, ProviderStatus>>,
  offline: boolean,
): FoodProviderBannerStatus {
  if (offline) return 'OFFLINE';
  const values = Object.values(statuses);
  if (values.includes('OFFLINE')) return 'OFFLINE';
  if (values.includes('RATE_LIMITED') || values.includes('UNAVAILABLE')) {
    return 'DEGRADED';
  }
  if (values.includes('CONFIG_REQUIRED') && statuses.OPEN_FOOD_FACTS !== 'OK')
    return 'CONFIG_REQUIRED';
  return 'ONLINE';
}

export function historyItemToCanonical(
  item: ProjectedFoodHistoryItem,
  catalogMap: ReadonlyMap<string, CanonicalFoodItem>,
): CanonicalFoodItem {
  const existing = catalogMap.get(item.foodKey.toLowerCase());
  if (existing) return existing;

  const baseCommon = {
    id: item.foodId ?? item.foodKey,
    externalId: item.externalId ?? undefined,
    provider: item.provider ?? 'CUSTOM',
    barcode: item.barcode ?? undefined,
    name: item.name,
    brand: item.brand ?? undefined,
    nutrients: item.lastNutrients,
    qualityScore: 70,
    qualityLabel: item.qualityLabel ?? 'PERSONAL',
    createdAt: item.lastLoggedAt,
    updatedAt: item.lastLoggedAt,
  } as const;

  if (item.lastGrams !== null && item.lastGrams > 0) {
    const grams = item.lastGrams;
    return {
      ...baseCommon,
      baseQuantity: grams,
      baseUnit: 'g',
      servings: [
        {
          id: item.lastServingId ?? 'serving-last',
          label: item.lastServingDescription ?? `${grams} g`,
          unit: 'g',
          amount: grams,
          gramWeight: grams,
          isDefault: true,
        },
      ],
    };
  }

  const parsedMl = parseEntryVolumeMl({
    servingDescription: item.lastServingDescription,
  });
  if (parsedMl !== null && parsedMl > 0) {
    return {
      ...baseCommon,
      baseQuantity: parsedMl,
      baseUnit: 'ml',
      servings: [
        {
          id: item.lastServingId ?? 'serving-last',
          label: item.lastServingDescription ?? `${parsedMl} ml`,
          unit: 'ml',
          amount: parsedMl,
          mlVolume: parsedMl,
          isDefault: true,
        },
      ],
    };
  }

  const parsedGrams = parseEntryMassGrams({
    grams: null,
    servingDescription: item.lastServingDescription,
  });
  if (parsedGrams !== null && parsedGrams > 0) {
    return {
      ...baseCommon,
      baseQuantity: parsedGrams,
      baseUnit: 'g',
      servings: [
        {
          id: item.lastServingId ?? 'serving-last',
          label: item.lastServingDescription ?? `${parsedGrams} g`,
          unit: 'g',
          amount: parsedGrams,
          gramWeight: parsedGrams,
          isDefault: true,
        },
      ],
    };
  }

  return {
    ...baseCommon,
    baseQuantity: 1,
    baseUnit: 'serving',
    servings: [
      {
        id: item.lastServingId ?? 'serving-last',
        label: item.lastServingDescription ?? '1 serving',
        unit: 'serving',
        amount: 1,
        isDefault: true,
      },
    ],
  };
}

function favoriteRefToCanonical(
  fav: FoodFavoriteRef,
  catalogMap: ReadonlyMap<string, CanonicalFoodItem>,
  recentMap: ReadonlyMap<string, CanonicalFoodItem>,
): CanonicalFoodItem | null {
  const key = `${fav.provider}:${fav.externalId ?? fav.foodId}`.toLowerCase();
  return catalogMap.get(key) ?? recentMap.get(key) ?? null;
}

function estimateProposalBaseAmount(
  proposal: ParsedIngredientProposal,
  food: CanonicalFoodItem,
): { amount: number; servingDescription: string } {
  const qty = proposal.parsedQuantity;
  const unit = proposal.parsedUnit?.toLowerCase() ?? null;
  const defaultServing =
    food.servings.find((s) => s.isDefault) ?? food.servings[0];
  const defaultWeight =
    defaultServing?.gramWeight ?? defaultServing?.mlVolume ?? food.baseQuantity;

  if (qty === null || !Number.isFinite(qty) || qty <= 0) {
    return {
      amount: defaultWeight > 0 ? defaultWeight : 100,
      servingDescription: defaultServing?.label ?? `100 ${food.baseUnit}`,
    };
  }

  const label = unit ? `${qty} ${unit}` : `${qty} ×`;

  if (unit === 'g' || unit === 'ml') {
    return { amount: qty, servingDescription: `${qty} ${unit}` };
  }
  if (unit === 'kg' || unit === 'l') {
    return { amount: qty * 1000, servingDescription: `${qty} ${unit}` };
  }
  if (unit === 'cl') {
    return { amount: qty * 10, servingDescription: `${qty} cl` };
  }
  if (unit === 'oz') {
    return { amount: qty * 28.3495, servingDescription: `${qty} oz` };
  }

  const unitServing = unit
    ? food.servings.find((s) => s.unit.toLowerCase() === unit)
    : food.servings.find(
        (s) => s.isDefault && (s.unit === 'piece' || s.unit === 'serving'),
      );
  if (unitServing) {
    const perUnit =
      (unitServing.gramWeight ?? unitServing.mlVolume ?? food.baseQuantity) /
      Math.max(unitServing.amount, 0.0001);
    return {
      amount: qty * perUnit,
      servingDescription: label,
    };
  }

  if (unit === 'tbsp') {
    return { amount: qty * 15, servingDescription: `${qty} tbsp` };
  }
  if (unit === 'tsp') {
    return { amount: qty * 5, servingDescription: `${qty} tsp` };
  }
  if (unit === 'cup') {
    return { amount: qty * 150, servingDescription: `${qty} cup` };
  }
  if (unit === 'piece') {
    return {
      amount: qty * (defaultWeight > 0 ? defaultWeight : 100),
      servingDescription: label,
    };
  }

  // Unitless quantity: small counts (e.g. "2 oeufs") multiply default piece/serving weight;
  // larger values (e.g. "150 poulet") are interpreted directly in base unit.
  const unitlessWeight =
    qty < 15 && defaultWeight > 0 && defaultWeight !== 100
      ? qty * defaultWeight
      : qty;
  return {
    amount: unitlessWeight,
    servingDescription: `${qty} ${food.baseUnit}`,
  };
}

/**
 * Convert a parsed & catalog-matched recipe import proposal into a `RecipeIngredientDraft`
 * with real nutrients scaled from `proposal.matchedFood` (`amount / baseQuantity`).
 * Unmatched lines keep empty `{}` nutrients so totals are never distorted by fake `0 kcal`.
 */
export function computeProposalIngredientDraft(
  proposal: ParsedIngredientProposal,
  position: number,
): { draft: RecipeIngredientDraft; unmatched: boolean } {
  const matched = proposal.matchedFood;
  if (!matched || proposal.confidence === 'UNMATCHED') {
    const fallbackQty =
      proposal.parsedQuantity !== null &&
      Number.isFinite(proposal.parsedQuantity) &&
      proposal.parsedQuantity > 0
        ? proposal.parsedQuantity
        : undefined;
    return {
      unmatched: true,
      draft: {
        position,
        rawText: proposal.rawLine,
        foodProvider: 'INTERNAL',
        foodExternalId: proposal.matchedFoodId,
        foodName: proposal.matchedFoodName ?? proposal.parsedName,
        servingDescription:
          fallbackQty !== undefined && proposal.parsedUnit
            ? `${fallbackQty} ${proposal.parsedUnit}`
            : fallbackQty !== undefined
              ? `${fallbackQty} g`
              : '100 g',
        servings: 1,
        gramWeight: fallbackQty,
        nutrients: {},
      },
    };
  }

  const { amount, servingDescription } = estimateProposalBaseAmount(
    proposal,
    matched,
  );
  const baseQty = matched.baseQuantity > 0 ? matched.baseQuantity : 100;
  const factor = amount > 0 ? amount / baseQty : 1;
  const scaledNutrients = scaleNutrients(matched.nutrients, factor);

  return {
    unmatched: false,
    draft: {
      position,
      rawText: proposal.rawLine,
      foodProvider: matched.provider,
      foodExternalId: matched.externalId ?? matched.id,
      foodBarcode: matched.barcode,
      foodName: matched.name,
      foodBrand: matched.brand,
      servingDescription,
      servings: 1,
      gramWeight: Number(amount.toFixed(2)),
      nutrients: scaledNutrients,
    },
  };
}

function inferMimeFromUri(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

const LEADING_MULTIPLIER_RE = /^(\d+(?:[.,]\d+)?)\s*×\s*(.+)$/;
const VOLUME_TOKEN_RE =
  /(?:^|[\s(])(\d+(?:[.,]\d+)?)\s*(ml|cl|dl|l)(?=$|[\s),.;])/i;
const MASS_TOKEN_RE = /(?:^|[\s(])(\d+(?:[.,]\d+)?)\s*(kg|g|oz)(?=$|[\s),.;])/i;
const PURE_VOLUME_RE = /^(\d+(?:[.,]\d+)?)\s*(ml|cl|dl|l)$/i;
const PURE_MASS_RE = /^(\d+(?:[.,]\d+)?)\s*(kg|g|oz)$/i;

function parsePositiveDecimal(raw: string): number | null {
  const value = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function convertVolumeToMl(amount: number, unit: string): number {
  switch (unit.toLowerCase()) {
    case 'l':
      return amount * 1000;
    case 'dl':
      return amount * 100;
    case 'cl':
      return amount * 10;
    default:
      return amount;
  }
}

function convertMassToGrams(amount: number, unit: string): number {
  switch (unit.toLowerCase()) {
    case 'kg':
      return amount * 1000;
    case 'oz':
      return amount * 28.349523125;
    default:
      return amount;
  }
}

export function parseEntryVolumeMl(
  entry: Pick<DiaryEntry, 'servingDescription'>,
): number | null {
  const desc = entry.servingDescription?.trim();
  if (!desc) return null;
  const multMatch = LEADING_MULTIPLIER_RE.exec(desc);
  const multiplier = multMatch ? parsePositiveDecimal(multMatch[1] ?? '') : 1;
  const body = multMatch ? (multMatch[2] ?? '').trim() : desc;
  const volMatch = VOLUME_TOKEN_RE.exec(body);
  if (!volMatch) return null;
  const rawValue = parsePositiveDecimal(volMatch[1] ?? '');
  const unit = volMatch[2];
  if (rawValue === null || !unit || multiplier === null) return null;
  return convertVolumeToMl(rawValue, unit) * multiplier;
}

export function parseEntryMassGrams(
  entry: Pick<DiaryEntry, 'grams' | 'servingDescription'>,
): number | null {
  if (entry.grams !== null && Number.isFinite(entry.grams) && entry.grams > 0) {
    return entry.grams;
  }
  const desc = entry.servingDescription?.trim();
  if (!desc) return null;
  const multMatch = LEADING_MULTIPLIER_RE.exec(desc);
  const multiplier = multMatch ? parsePositiveDecimal(multMatch[1] ?? '') : 1;
  const body = multMatch ? (multMatch[2] ?? '').trim() : desc;
  const massMatch = MASS_TOKEN_RE.exec(body);
  if (!massMatch) return null;
  const rawValue = parsePositiveDecimal(massMatch[1] ?? '');
  const unit = massMatch[2];
  if (rawValue === null || !unit || multiplier === null) return null;
  return convertMassToGrams(rawValue, unit) * multiplier;
}

export function entryHasMassOrVolumeReference(
  entry: Pick<DiaryEntry, 'grams' | 'servingDescription'>,
): boolean {
  return (
    parseEntryMassGrams(entry) !== null || parseEntryVolumeMl(entry) !== null
  );
}

export function computeDiaryEntryEditPreview(
  editingEntry: DiaryEntry,
  editQuantityText: string,
  editUnit: EditEntryUnit,
  locale: 'fr' | 'en',
): {
  nutrients: DiaryEntry['nutrients'];
  grams: number | null;
  servings: number;
  servingDescription: string;
} | null {
  const trimmed = editQuantityText.trim().replace(',', '.');
  const qty = Number(trimmed);
  if (!trimmed || !Number.isFinite(qty) || qty <= 0) return null;

  let ratio = 1;
  let nextGrams: number | null = editingEntry.grams;
  let nextServings: number = editingEntry.servings ?? 1;
  let nextServingDescription: string;

  const volumeRef = parseEntryVolumeMl(editingEntry);
  const massRef = parseEntryMassGrams(editingEntry);

  if (editUnit === 'ml' && (volumeRef !== null || massRef !== null)) {
    const baseAmount = volumeRef ?? massRef!;
    ratio = qty / baseAmount;
    nextGrams = null;
    nextServings = 1;
    nextServingDescription = `${Number(qty.toFixed(1))} ml`;
  } else if (editUnit === 'g' && (massRef !== null || volumeRef !== null)) {
    const baseAmount = massRef ?? volumeRef!;
    ratio = qty / baseAmount;
    nextGrams = Number(qty.toFixed(1));
    nextServings = 1;
    nextServingDescription = `${Number(qty.toFixed(1))} g`;
  } else {
    const baseServings =
      editingEntry.servings && editingEntry.servings > 0
        ? editingEntry.servings
        : 1;
    ratio = qty / baseServings;
    nextServings = Number(qty.toFixed(2));
    nextGrams =
      editingEntry.grams !== null
        ? Number((editingEntry.grams * ratio).toFixed(1))
        : null;
    const baseDesc = editingEntry.servingDescription
      ? editingEntry.servingDescription.replace(/^\d+([.,]\d+)?\s*×\s*/, '')
      : nextGrams !== null
        ? `${nextGrams} g`
        : tNutrition(locale, 'nutrition.diary.editUnit.portion');
    nextServingDescription = `${Number(qty.toFixed(2))} × ${baseDesc}`;
  }

  return {
    nutrients: scaleNutrients(editingEntry.nutrients, ratio),
    grams: nextGrams,
    servings: nextServings,
    servingDescription: nextServingDescription,
  };
}

export function ConnectedDiaryView(props: ConnectedDiaryViewProps) {
  const { nutritionCore, nutritionAdvanced, aiSmartHealth, social, authSync } =
    useServices();
  return (
    <BoundDiaryView
      {...props}
      includeRemoteSearch={props.includeRemoteSearch ?? true}
      nutritionCore={nutritionCore}
      nutritionAdvanced={nutritionAdvanced}
      aiSmartHealth={aiSmartHealth}
      social={social}
      authSync={authSync}
    />
  );
}

export function BoundDiaryView({
  nutritionCore: core,
  nutritionAdvanced: explicitAdvanced,
  aiSmartHealth: explicitAiSmartHealth,
  social: explicitSocial,
  authSync,
  userAllergens: explicitUserAllergens,
  initialDate,
  initialAction,
  initialSearchQuery,
  todayDate,
  initialSection = 'DIARY',
  searchDebounceMs = 125,
  onOpenFoodPage,
  onOpenPlan,
  isFocused = true,
  includeRemoteSearch = false,
  pickMealPhoto: explicitPickMealPhoto,
  captureVoiceAudio: explicitCaptureVoiceAudio,
}: BoundDiaryViewProps) {
  const advanced = useMemo(
    () =>
      explicitAdvanced ??
      createNutritionAdvancedServices(core.repo, core.catalog),
    [core.catalog, core.repo, explicitAdvanced],
  );
  const smartHealth = useMemo(
    () =>
      explicitAiSmartHealth ??
      createAiSmartHealthServices(core.repo, core.catalog),
    [core.catalog, core.repo, explicitAiSmartHealth],
  );
  const social = useMemo(
    () => explicitSocial ?? createSocialServices(core.repo),
    [core.repo, explicitSocial],
  );
  const t = useTranslation();
  const locale = usePreferences((state) => state.locale);
  const queryClient = useQueryClient();

  const { date, setDate, resolvedToday } = useDiaryDates(
    initialDate,
    todayDate,
  );
  const [section, setSection] = useState<NutritionSectionTab>(initialSection);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [smartLogMode, setSmartLogMode] = useState<SmartLogSubMode>('VOICE');
  const [smartLogPhotoSource, setSmartLogPhotoSource] =
    useState<MealPhotoSourceMode>('GALLERY');
  const [smartLogSlotId, setSmartLogSlotId] = useState<string | null>(null);
  const c = useTheme();
  const [recipeLogSlotId, setRecipeLogSlotId] = useState<string | null>(null);
  const [smartLogNotice, setSmartLogNotice] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [lastShareToken, setLastShareToken] = useState<{
    linkId: string;
    rawToken: string;
  } | null>(null);
  const [mealsSubView, setMealsSubView] = useState<MealsSubView>('LIST');
  const [editingRecipe, setEditingRecipe] = useState<
    RecipeWithDetails | undefined
  >(undefined);
  const [editingSavedMeal, setEditingSavedMeal] =
    useState<SavedMealWithItems | null>(null);
  const [smName, setSmName] = useState('');
  const [smDescription, setSmDescription] = useState('');
  const [smDefaultSlotId, setSmDefaultSlotId] = useState<string | null>(null);
  const [smItems, setSmItems] = useState<SavedMealItemDraft[]>([]);
  const [smSearchQuery, setSmSearchQuery] = useState('');
  const [smSearchResults, setSmSearchResults] = useState<CanonicalFoodItem[]>(
    [],
  );
  const [smAmountText, setSmAmountText] = useState('100');
  const [smAmountEdited, setSmAmountEdited] = useState(false);
  const [smError, setSmError] = useState<string | null>(null);
  const [smSaving, setSmSaving] = useState(false);
  const smSearchSeqRef = useRef(0);
  const smSearchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [diarySubView, setDiarySubView] = useState<
    'DIARY' | 'SEARCH' | 'DETAILS' | 'CREATOR' | 'QUICK_ADD'
  >(
    initialAction === 'quick-add'
      ? 'QUICK_ADD'
      : initialAction === 'barcode' || initialAction === 'search'
        ? 'SEARCH'
        : 'DIARY',
  );

  useEffect(() => {
    return () => {
      if (smSearchTimerRef.current) {
        clearTimeout(smSearchTimerRef.current);
      }
    };
  }, []);

  // Entry edit sheet state (P1 #6)
  const [editingEntry, setEditingEntry] = useState<DiaryEntry | null>(null);
  const [editQuantityText, setEditQuantityText] = useState('1');
  const [editUnit, setEditUnit] = useState<EditEntryUnit>('portion');
  const [editSlotId, setEditSlotId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const [analyticsTab, setAnalyticsTab] =
    useState<AnalyticsSubTab>('DASHBOARD');
  useEffect(() => {
    const canGoBack =
      toolsOpen ||
      editingEntry !== null ||
      (section === 'MEALS_RECIPES' && mealsSubView !== 'LIST') ||
      (section === 'ANALYTICS' && analyticsTab !== 'DASHBOARD') ||
      section !== 'DIARY';
    if (
      !isFocused ||
      !canGoBack ||
      typeof BackHandler?.addEventListener !== 'function'
    ) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (toolsOpen) {
        setToolsOpen(false);
        return true;
      }
      if (editingEntry !== null) {
        setEditingEntry(null);
        setEditError(null);
        return true;
      }
      if (section === 'MEALS_RECIPES' && mealsSubView !== 'LIST') {
        setEditingRecipe(undefined);
        setEditingSavedMeal(null);
        setMealsSubView('LIST');
        return true;
      }
      if (section === 'ANALYTICS' && analyticsTab !== 'DASHBOARD') {
        setAnalyticsTab('DASHBOARD');
        return true;
      }
      if (section !== 'DIARY') {
        setSection('DIARY');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [analyticsTab, editingEntry, isFocused, mealsSubView, section, toolsOpen]);
  const [dashboardModeOverride, setDashboardModeOverride] =
    useState<NutritionDashboardMode | null>(null);
  const [customNutrientsOverride, setCustomNutrientsOverride] = useState<
    AnalyticsNutrientKey[] | null
  >(null);
  const [customSearch, setCustomSearch] = useState<{
    nextRemoteOffset?: number;
    items: CanonicalFoodItem[];
    hasMore: boolean;
    providerStatus: FoodProviderBannerStatus;
  } | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchExpanding, setSearchExpanding] = useState(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const activeQueryRef = useRef('');
  const pendingSearch = useRef<AbortController | null>(null);
  useEffect(() => () => pendingSearch.current?.abort(), []);
  const weekDates = useMemo(() => getWeekDates(date), [date]);

  const weekOptions = (start: string) => ({
    queryKey: ['nutrition', 'day', core.ownerId, 'week', start],
    queryFn: () => core.getDiaryWeek(start),
    staleTime: 5000,
  });
  const weekQuery = useQuery(weekOptions(weekDates[0]!));
  const dayData = weekQuery.data?.[date];

  const profileQuery = useQuery({
    queryKey: ['nutrition', 'userAllergens', authSync?.ownerId ?? core.ownerId],
    enabled: Boolean(authSync) && explicitUserAllergens === undefined,
    queryFn: () => authSync!.getUserProfile(),
  });
  const resolvedUserAllergens =
    explicitUserAllergens ?? profileQuery.data?.allergens ?? undefined;

  const goalOptions = (days: string[]) => ({
    queryKey: [
      'nutrition',
      'goal',
      core.ownerId,
      'week',
      days[0],
      resolvedToday,
    ],
    staleTime: 5000,
    queryFn: () => advanced.resolveDiaryWeekGoals(days),
  });
  const goalQuery = useQuery(goalOptions(weekDates));

  // Selecting a visible day needs no new reads. Warm the destination only
  // when crossing a week boundary or jumping back to today.
  const prepareDay = (day: string) => {
    if (weekDates.includes(day)) return;
    const days = getWeekDates(day);
    void queryClient.prefetchQuery(weekOptions(days[0]!));
    void queryClient.prefetchQuery(goalOptions(days));
  };

  const needsSearchLists =
    (section === 'DIARY' &&
      (diarySubView === 'SEARCH' || diarySubView === 'DETAILS')) ||
    (section === 'MEALS_RECIPES' && mealsSubView !== 'LIST');

  const mealsRecipesQuery = useQuery({
    queryKey: ['nutrition', 'mealsRecipes', core.ownerId],
    enabled: section === 'MEALS_RECIPES',
    queryFn: async () => {
      const [savedMeals, recipes] = await Promise.all([
        advanced.listSavedMeals({ includeArchived: false }),
        advanced.listRecipes({ includeArchived: false }),
      ]);
      return { savedMeals, recipes };
    },
  });

  const listsQuery = useQuery({
    queryKey: ['nutrition', 'lists', core.ownerId],
    enabled: needsSearchLists,
    queryFn: async () => {
      const [userFoods, favorites, history, internalRes] = await Promise.all([
        core.listUserFoods({ includeArchived: false }),
        core.listFavoriteFoods(),
        getRecentAndFrequentFoods(core.repo, core.ownerId, {
          recentLimit: 20,
          frequentLimit: 20,
        }),
        core.internalProvider.search('', { limit: 100 }),
      ]);
      const { recents, frequents } = history;

      const myFoods = userFoods.map(userFoodToCanonical);
      const catalogMap = new Map<string, CanonicalFoodItem>();
      for (const food of internalRes.data ?? []) {
        catalogMap.set(getFoodKey(food).toLowerCase(), food);
      }
      for (const food of myFoods) {
        catalogMap.set(getFoodKey(food).toLowerCase(), food);
      }

      const recentCanonical = recents.map((item) =>
        historyItemToCanonical(item, catalogMap),
      );
      const recentMap = new Map<string, CanonicalFoodItem>(
        recentCanonical.map((food) => [getFoodKey(food).toLowerCase(), food]),
      );
      const frequentCanonical = frequents.map((item) =>
        historyItemToCanonical(item, catalogMap),
      );

      const favoriteIds = new Set<string>();
      const resolvedFavorites = await Promise.all(
        favorites.map(async (fav): Promise<CanonicalFoodItem | null> => {
          favoriteIds.add(fav.foodId);
          favoriteIds.add(`${fav.provider}:${fav.externalId ?? fav.foodId}`);
          const resolved = favoriteRefToCanonical(fav, catalogMap, recentMap);
          if (resolved) return resolved;
          // Favorites can refer to products beyond the first page of the catalog.
          const id = fav.externalId ?? fav.foodId;
          if (fav.provider === 'INTERNAL') {
            const { data } = await core.internalProvider.getById(id);
            return data ?? null;
          }
          if (fav.provider !== 'CUSTOM') {
            const cached = await core.foodCache.getCachedFood(
              fav.provider,
              id,
              { allowStale: true },
            );
            const food =
              cached?.food ??
              (fav.provider === 'OPEN_FOOD_FACTS'
                ? searchFrProducts(id, 1)[0]
                : undefined);
            if (food && food.externalId === id) return food;
          }
          return null;
        }),
      );
      const favoriteCanonical = resolvedFavorites.filter(
        (food): food is CanonicalFoodItem => food !== null,
      );

      return {
        myFoods,
        recentFoods: recentCanonical,
        frequentFoods: frequentCanonical,
        favoriteFoods: favoriteCanonical,
        favoriteIds,
        favoriteKeys: favorites.map(
          (fav) => `${fav.provider}:${fav.externalId ?? fav.foodId}`,
        ),
        recentKeys: recents.map((item) => item.foodKey),
      };
    },
  });

  const favoriteKeysFingerprint = useMemo(
    () => (listsQuery.data?.favoriteKeys ?? []).join('|'),
    [listsQuery.data?.favoriteKeys],
  );
  const recentKeysFingerprint = useMemo(
    () => (listsQuery.data?.recentKeys ?? []).join('|'),
    [listsQuery.data?.recentKeys],
  );

  const defaultSearchQuery = useQuery({
    queryKey: [
      'nutrition',
      'defaultSearch',
      core.ownerId,
      locale,
      favoriteKeysFingerprint,
      recentKeysFingerprint,
    ],
    enabled:
      section === 'DIARY' &&
      (diarySubView === 'SEARCH' || diarySubView === 'DETAILS'),
    queryFn: () =>
      core.searchFoods({
        query: '',
        limit: PAGE_SIZE,
        offset: 0,
        includeRemote: false,
        favoriteKeys: listsQuery.data?.favoriteKeys,
        recentKeys: listsQuery.data?.recentKeys,
        language: locale,
      }),
  });

  const invalidateNutrition = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['nutrition'] });
    await queryClient.invalidateQueries({ queryKey: ['diary'] });
  }, [queryClient]);

  // Tabs stay mounted. Refresh the affected days and period reports together
  // without rereading the independent weight history on each food edit.
  const refreshDiaryTotals = useCallback(
    async (dates: readonly string[] | null = [date]) => {
      await Promise.all([
        invalidateNutrition(),
        queryClient.invalidateQueries({
          queryKey: ['today', core.ownerId],
          predicate: ({ queryKey }) =>
            queryKey.length === 3 &&
            (dates === null || dates.includes(String(queryKey[2]))),
        }),
        queryClient.invalidateQueries({ queryKey: ['progress', core.ownerId] }),
      ]);
    },
    [core.ownerId, date, invalidateNutrition, queryClient],
  );

  const runSearch = useCallback(
    async (query: string, append: boolean, expand = false) => {
      pendingSearch.current?.abort();
      const request = new AbortController();
      pendingSearch.current = request;
      const previousQuery = activeQueryRef.current;
      activeQueryRef.current = query;
      const remoteOffset = append ? customSearch?.nextRemoteOffset : undefined;
      const remote =
        (expand || remoteOffset !== undefined) &&
        includeRemoteSearch &&
        query.length >= 2;
      setSearchLoadingMore(append);
      setSearchExpanding(remote && !append);
      setSearchLoading(!append && !!query);
      if (!append && !query) {
        setCustomSearch(null);
        return;
      }
      const params = {
        query,
        offset: 0,
        limit: append
          ? (customSearch?.items.length ?? PAGE_SIZE) + PAGE_SIZE
          : PAGE_SIZE,
        favoriteKeys: listsQuery.data?.favoriteKeys,
        recentKeys: listsQuery.data?.recentKeys,
        language: locale,
        country: locale === 'fr' ? 'fr' : undefined,
        signal: request.signal,
      };
      const fetchPage = async (includeRemote: boolean) => {
        const res = await core.searchFoods({
          ...params,
          includeRemote,
          remoteOffset,
        });
        if (request.signal.aborted) return;
        setCustomSearch({
          items: res.items.map((item) => item.food),
          nextRemoteOffset: res.nextRemoteOffset,
          hasMore: res.hasMore,
          providerStatus: deriveBannerStatus(res.providerStatuses, res.offline),
        });
      };
      try {
        // Submitting before the debounce expires should still give immediate local results.
        if (!remote || previousQuery !== query) await fetchPage(false);
        if (remote && !request.signal.aborted) await fetchPage(true);
      } catch {
        if (!request.signal.aborted)
          setCustomSearch((prev) => ({
            items: remote || append ? (prev?.items ?? []) : [],
            hasMore: (remote || append) && !!prev?.hasMore,
            nextRemoteOffset: prev?.nextRemoteOffset,
            providerStatus: 'DEGRADED',
          }));
      } finally {
        if (!request.signal.aborted) {
          setSearchLoadingMore(false);
          setSearchLoading(false);
          setSearchExpanding(false);
        }
      }
    },
    [
      core,
      customSearch?.items.length,
      customSearch?.nextRemoteOffset,
      includeRemoteSearch,
      listsQuery.data?.favoriteKeys,
      listsQuery.data?.recentKeys,
      locale,
    ],
  );

  const searchResults = useMemo(
    () =>
      customSearch?.items ??
      defaultSearchQuery.data?.items.map((item) => item.food) ??
      [],
    [customSearch?.items, defaultSearchQuery.data?.items],
  );
  const searchHasMore =
    customSearch?.hasMore ?? defaultSearchQuery.data?.hasMore ?? false;
  const providerStatus: FoodProviderBannerStatus =
    customSearch?.providerStatus ??
    (defaultSearchQuery.data
      ? deriveBannerStatus(
          defaultSearchQuery.data.providerStatuses,
          defaultSearchQuery.data.offline,
        )
      : 'ONLINE');

  const handleSearchFoods = useCallback(
    async (query: string) => {
      await runSearch(query, false);
    },
    [runSearch],
  );

  const handleSearchLoadMore = useCallback(async () => {
    if (!searchHasMore || searchLoadingMore) return;
    await runSearch(activeQueryRef.current, true);
  }, [runSearch, searchHasMore, searchLoadingMore]);

  const handleBarcodeLookup = useCallback(
    async (barcode: string): Promise<CanonicalFoodItem | null> => {
      const res = await core.lookupBarcode(barcode, {
        language: locale,
        country: locale === 'fr' ? 'fr' : undefined,
      });
      const status = deriveBannerStatus(
        res.providerStatuses,
        Object.values(res.providerStatuses).includes('OFFLINE'),
      );
      setCustomSearch((prev) =>
        prev
          ? { ...prev, providerStatus: status }
          : {
              items:
                defaultSearchQuery.data?.items.map((item) => item.food) ?? [],
              hasMore: defaultSearchQuery.data?.hasMore ?? false,
              providerStatus: status,
            },
      );
      return res.food;
    },
    [core, defaultSearchQuery.data, locale],
  );

  const handleQuickLogFood = useCallback(
    async (food: CanonicalFoodItem, mealSlot: MealSlot | null) => {
      const defaultServing =
        food.servings.find((s) => s.isDefault) ?? food.servings[0];
      await core.quickLogFood({
        food,
        diaryDate: date,
        mealSlotId: mealSlot?.id ?? null,
        mealName: mealSlot?.label,
        servingId: defaultServing?.id ?? null,
        servings: 1,
      });
      await refreshDiaryTotals();
    },
    [core, date, refreshDiaryTotals],
  );

  const handleLogFood = useCallback(
    async (input: FoodDetailsLogInput) => {
      const dates = input.logDates.length > 0 ? input.logDates : [date];
      let targetFood = input.food;
      let targetServingId = input.servingId;
      let targetServings = input.servings;

      const isMl = input.food.baseUnit === 'ml';
      const customAmount = isMl ? input.ml : input.grams;
      if (
        targetServingId === null &&
        customAmount != null &&
        customAmount > 0
      ) {
        const customServing: FoodServingOption = {
          id: '__custom_inline__',
          label: input.servingDescription,
          unit: isMl ? 'ml' : 'g',
          amount: customAmount,
          ...(isMl ? { mlVolume: customAmount } : { gramWeight: customAmount }),
        };
        targetFood = {
          ...input.food,
          servings: [...input.food.servings, customServing],
        };
        targetServingId = customServing.id;
        targetServings = 1;
      }

      if (dates.length === 1) {
        await core.quickLogFood({
          food: targetFood,
          diaryDate: dates[0] ?? date,
          mealSlotId: input.mealSlotId,
          mealName: input.meal,
          servingId: targetServingId,
          servings: targetServings,
          note: input.note,
        });
      } else {
        await core.logFoodAcrossDates({
          food: targetFood,
          dates,
          mealSlotId: input.mealSlotId,
          mealName: input.meal,
          servingId: targetServingId,
          servings: targetServings,
          note: input.note,
        });
      }
      await refreshDiaryTotals(dates);
    },
    [core, date, refreshDiaryTotals],
  );

  const handleQuickAdd = useCallback(
    async (input: QuickAddSubmitInput) => {
      await core.quickAddNutrition({
        diaryDate: input.diaryDate,
        mealSlotId: input.mealSlotId,
        mealName: input.meal,
        label: input.name,
        calories: input.nutrients.energy_kcal?.value ?? 0,
        protein: input.nutrients.protein?.value ?? 0,
        carbs: input.nutrients.carbohydrates?.value ?? 0,
        fat: input.nutrients.fat?.value ?? 0,
        fiberG: input.nutrients.fiber?.value,
        sugarAlcoholsG: input.nutrients.sugar_alcohols?.value,
        note: input.note,
      });
      await refreshDiaryTotals([input.diaryDate]);
    },
    [core, refreshDiaryTotals],
  );

  const handleDeleteEntry = useCallback(
    async (entryId: string) => {
      await core.deleteDiaryEntry(entryId);
      await refreshDiaryTotals();
    },
    [core, refreshDiaryTotals],
  );

  const handleMoveEntry = useCallback(
    async (entryId: string, targetMealSlotId: string) => {
      await core.moveDiaryEntry({
        entryId,
        targetDate: date,
        targetMealSlotId,
      });
      await invalidateNutrition();
    },
    [core, date, invalidateNutrition],
  );

  const handleOpenEditEntry = useCallback((entry: DiaryEntry) => {
    setEditingEntry(entry);
    setEditError(null);
    const trimmedDesc = entry.servingDescription?.trim() ?? '';
    const volumeMl = parseEntryVolumeMl(entry);
    if (
      entry.grams !== null &&
      entry.grams > 0 &&
      (entry.servings === null ||
        entry.servings === undefined ||
        (entry.servings === 1 && PURE_MASS_RE.test(trimmedDesc)))
    ) {
      setEditUnit('g');
      setEditQuantityText(String(Number(entry.grams.toFixed(1))));
    } else if (
      volumeMl !== null &&
      (entry.servings === null ||
        entry.servings === undefined ||
        (entry.servings === 1 && PURE_VOLUME_RE.test(trimmedDesc)))
    ) {
      setEditUnit('ml');
      setEditQuantityText(String(Number(volumeMl.toFixed(1))));
    } else if (entry.servings && entry.servings > 0) {
      setEditUnit('portion');
      setEditQuantityText(String(Number(entry.servings.toFixed(2))));
    } else if (volumeMl !== null) {
      setEditUnit('ml');
      setEditQuantityText(String(Number(volumeMl.toFixed(1))));
    } else if (entry.grams !== null && entry.grams > 0) {
      setEditUnit('g');
      setEditQuantityText(String(Number(entry.grams.toFixed(1))));
    } else {
      setEditUnit('portion');
      setEditQuantityText('1');
    }
    setEditSlotId(entry.mealSlotId ?? null);
    setEditNote(entry.note ?? '');
  }, []);

  const handleSelectEditUnit = useCallback(
    (nextUnit: EditEntryUnit) => {
      if (
        editingEntry &&
        nextUnit !== 'portion' &&
        !entryHasMassOrVolumeReference(editingEntry)
      ) {
        return;
      }
      setEditUnit(nextUnit);
      setEditError(null);
      if (!editingEntry) return;
      if (nextUnit === 'ml') {
        const currentMl =
          parseEntryVolumeMl(editingEntry) ?? parseEntryMassGrams(editingEntry);
        if (currentMl !== null) {
          setEditQuantityText(String(Number(currentMl.toFixed(1))));
        }
      } else if (nextUnit === 'g') {
        const currentG =
          parseEntryMassGrams(editingEntry) ?? parseEntryVolumeMl(editingEntry);
        if (currentG !== null) {
          setEditQuantityText(String(Number(currentG.toFixed(1))));
        }
      } else if (editingEntry.servings && editingEntry.servings > 0) {
        setEditQuantityText(String(Number(editingEntry.servings.toFixed(2))));
      }
    },
    [editingEntry],
  );

  const editPreview = useMemo(
    () =>
      editingEntry
        ? computeDiaryEntryEditPreview(
            editingEntry,
            editQuantityText,
            editUnit,
            locale,
          )
        : null,
    [editQuantityText, editUnit, editingEntry, locale],
  );

  const handleSaveEditEntry = useCallback(async () => {
    if (!editingEntry || editSaving) return;
    if (!editPreview) {
      setEditError(tNutrition(locale, 'nutrition.validationPositive'));
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const targetSlot =
        (dayData?.slots ?? []).find((s) => s.id === editSlotId) ?? null;
      const trimmedNote = editNote.trim();
      await core.updateDiaryEntry(editingEntry.id, {
        ...(targetSlot
          ? {
              mealSlotId: targetSlot.id,
              mealName: mealSlotLabel(targetSlot, locale),
            }
          : {}),
        servings: editPreview.servings,
        grams: editPreview.grams,
        servingDescription: editPreview.servingDescription,
        nutrients: editPreview.nutrients,
        note: trimmedNote || null,
      });
      setEditingEntry(null);
      await refreshDiaryTotals([editingEntry.diaryDate]);
    } catch {
      setEditError(tNutrition(locale, 'nutrition.errorGeneric'));
    } finally {
      setEditSaving(false);
    }
  }, [
    core,
    dayData,
    editNote,
    editPreview,
    editSaving,
    editSlotId,
    editingEntry,
    refreshDiaryTotals,
    locale,
  ]);

  const handleSaveSlotAsSavedMeal = useCallback(
    async (slot: MealSlot, _entries: DiaryEntry[], mealName: string) => {
      await advanced.saveDiarySlotAsSavedMeal({
        diaryDate: date,
        mealSlotId: slot.id,
        name: mealName,
      });
      await invalidateNutrition();
    },
    [advanced, date, invalidateNutrition],
  );

  const handleCreateMealSlot = useCallback(
    async (label: string) => {
      await core.createMealSlot({ label, diaryDate: date });
      await invalidateNutrition();
    },
    [core, date, invalidateNutrition],
  );

  const handleReorderMealSlots = useCallback(
    async (ids: string[]) => {
      await core.reorderMealSlots(ids, date);
      // Slot positions apply to every date, independently of food search and totals.
      await queryClient.invalidateQueries({
        queryKey: ['nutrition', 'day', core.ownerId],
      });
    },
    [core, date, queryClient],
  );

  const handleDeleteMealSlot = useCallback(
    async (slotId: string, entryIds: string[]) => {
      await core.deleteMealSlot(slotId, { diaryDate: date, entryIds });
      await refreshDiaryTotals();
    },
    [core, date, refreshDiaryTotals],
  );

  const handleCopyMeal = useCallback(
    async (mealSlotId: string, targetDate: string) => {
      await core.copyMeal({
        sourceDate: date,
        sourceMealSlotId: mealSlotId,
        targetDate,
        targetMealSlotId: mealSlotId,
      });
      await refreshDiaryTotals([targetDate]);
    },
    [core, date, refreshDiaryTotals],
  );

  const handleCopyFromYesterday = useCallback(
    async (mealSlotId: string) => {
      const { sourceDate } = await core.copyPreviousMeal({
        targetDate: date,
        mealSlotId,
        lookbackDays: 1,
      });
      if (sourceDate) await refreshDiaryTotals();
      return sourceDate;
    },
    [core, date, refreshDiaryTotals],
  );

  const handleBulkDelete = useCallback(
    async (entryIds: string[]) => {
      await core.bulkDeleteEntries(entryIds);
      await refreshDiaryTotals();
    },
    [core, refreshDiaryTotals],
  );

  const handleBulkMove = useCallback(
    async (entryIds: string[], targetMealSlotId: string) => {
      await core.bulkMoveEntries({
        entryIds,
        targetDate: date,
        targetMealSlotId,
      });
      await invalidateNutrition();
    },
    [core, date, invalidateNutrition],
  );

  const handleBulkCopy = useCallback(
    async (
      entryIds: string[],
      targetDate: string,
      targetMealSlotId?: string | null,
    ) => {
      await core.bulkCopyEntries({
        entryIds,
        targetDate,
        targetMealSlotId,
      });
      await refreshDiaryTotals([targetDate]);
    },
    [core, refreshDiaryTotals],
  );

  const handleBulkDuplicate = useCallback(
    async (entryIds: string[]) => {
      await core.bulkDuplicateEntries({ entryIds });
      await refreshDiaryTotals();
    },
    [core, refreshDiaryTotals],
  );

  const handleToggleFavorite = useCallback(
    async (food: CanonicalFoodItem) => {
      await core.toggleFavoriteFood({
        foodId: food.id,
        provider: food.provider,
        externalId: food.externalId,
        name: food.name,
        brand: food.brand,
        addedAt: core.repo.runtime.now(),
      });
      await invalidateNutrition();
    },
    [core, invalidateNutrition],
  );

  const handleCreateCustomFood = useCallback(
    async (input: FoodCreatorSubmitInput): Promise<CanonicalFoodItem> => {
      const created = input.id
        ? await core.updateUserFood(input.id, {
            name: input.name,
            brand: input.brand ?? null,
            barcode: input.barcode ?? null,
            baseQuantity: input.baseQuantity,
            baseUnit: input.baseUnit,
            nutrients: input.nutrients,
            servings: input.servings,
            visibility: input.visibility,
          })
        : await core.createUserFood({
            name: input.name,
            brand: input.brand,
            barcode: input.barcode,
            baseQuantity: input.baseQuantity,
            baseUnit: input.baseUnit,
            nutrients: input.nutrients,
            servings: input.servings,
            visibility: input.visibility,
          });
      await invalidateNutrition();
      await runSearch(activeQueryRef.current, false);
      return userFoodToCanonical(created);
    },
    [core, invalidateNutrition, runSearch],
  );

  // Wave 2 handlers: Saved Meals, Recipes, Goals
  const handleLogSavedMeal = useCallback(
    async (savedMealId: string, scale: number, mealSlotId?: string | null) => {
      const slots = dayData?.slots ?? [];
      const savedMealEntry = mealsRecipesQuery.data?.savedMeals.find(
        (m) => m.meal.id === savedMealId,
      );
      const chosenSlot =
        (mealSlotId ? slots.find((s) => s.id === mealSlotId) : undefined) ??
        (savedMealEntry?.meal.defaultMealSlotId
          ? slots.find((s) => s.id === savedMealEntry.meal.defaultMealSlotId)
          : undefined) ??
        slots[0] ??
        null;
      const resolvedSlotLabel = chosenSlot
        ? mealSlotLabel(chosenSlot, locale)
        : undefined;
      await advanced.logSavedMeal({
        savedMealId,
        diaryDate: date,
        mealSlotId: chosenSlot?.id ?? null,
        mealName: resolvedSlotLabel,
        scale,
      });
      await refreshDiaryTotals();
    },
    [
      advanced,
      date,
      dayData?.slots,
      refreshDiaryTotals,
      locale,
      mealsRecipesQuery.data?.savedMeals,
    ],
  );

  const handleOpenCreateSavedMeal = useCallback(() => {
    setEditingSavedMeal(null);
    setSmName('');
    setSmDescription('');
    setSmDefaultSlotId(dayData?.slots[0]?.id ?? null);
    setSmItems([]);
    setSmSearchQuery('');
    setSmSearchResults([]);
    setSmAmountText('100');
    setSmAmountEdited(false);
    setSmError(null);
    setMealsSubView('SAVED_MEAL_EDITOR');
  }, [dayData?.slots]);

  const handleOpenEditSavedMeal = useCallback(
    (entry: SavedMealWithItems) => {
      const slots = dayData?.slots ?? [];
      setEditingSavedMeal(entry);
      setSmName(entry.meal.name);
      setSmDescription(entry.meal.description ?? '');
      setSmDefaultSlotId(
        slots.find((slot) => slot.id === entry.meal.defaultMealSlotId)?.id ??
          slots[0]?.id ??
          null,
      );
      setSmItems(
        entry.items.map((item, position) => ({
          position,
          foodProvider: item.foodProvider,
          foodExternalId: item.foodExternalId,
          foodBarcode: item.foodBarcode,
          foodName: item.foodName,
          foodBrand: item.foodBrand,
          servingId: item.servingId,
          servingDescription: item.servingDescription,
          servings: item.servings,
          nutrients: item.nutrients,
          foodSnapshot: item.foodSnapshot,
        })),
      );
      setSmSearchQuery('');
      setSmSearchResults([]);
      setSmAmountText('100');
      setSmAmountEdited(false);
      setSmError(null);
      setMealsSubView('SAVED_MEAL_EDITOR');
    },
    [dayData?.slots],
  );

  const handleSearchCatalogForPicker = useCallback(
    async (query: string): Promise<CanonicalFoodItem[]> => {
      const res = await core.searchFoods({
        query,
        limit: 8,
        offset: 0,
        includeRemote: false,
        favoriteKeys: listsQuery.data?.favoriteKeys,
        recentKeys: listsQuery.data?.recentKeys,
        language: locale,
        country: locale === 'fr' ? 'fr' : undefined,
      });
      return res.items.map((item) => item.food);
    },
    [core, listsQuery.data?.favoriteKeys, listsQuery.data?.recentKeys, locale],
  );

  const handleSaveSavedMeal = useCallback(async () => {
    if (smSaving) return;
    const trimmedName = smName.trim();
    if (!trimmedName) {
      setSmError(
        tNutrition(locale, 'nutrition.savedMealEditor.validationName'),
      );
      return;
    }
    if (smItems.length === 0) {
      setSmError(
        tNutrition(locale, 'nutrition.savedMealEditor.validationItems'),
      );
      return;
    }
    setSmSaving(true);
    setSmError(null);
    try {
      if (editingSavedMeal) {
        await advanced.updateSavedMeal(editingSavedMeal.meal.id, {
          name: trimmedName,
          description: smDescription.trim() || null,
          defaultMealSlotId: smDefaultSlotId,
          items: smItems,
        });
      } else {
        await advanced.createSavedMeal({
          name: trimmedName,
          ...(smDescription.trim()
            ? { description: smDescription.trim() }
            : {}),
          defaultMealSlotId: smDefaultSlotId,
          items: smItems,
        });
      }
      setEditingSavedMeal(null);
      setMealsSubView('LIST');
      await invalidateNutrition();
    } catch {
      setSmError(tNutrition(locale, 'nutrition.errorGeneric'));
    } finally {
      setSmSaving(false);
    }
  }, [
    advanced,
    editingSavedMeal,
    invalidateNutrition,
    locale,
    smDefaultSlotId,
    smDescription,
    smItems,
    smName,
    smSaving,
  ]);

  const handleDeleteSavedMeal = useCallback(
    async (savedMealId: string) => {
      await advanced.deleteSavedMeal(savedMealId);
      await invalidateNutrition();
    },
    [advanced, invalidateNutrition],
  );

  const handleSaveRecipe = useCallback(
    async (input: CreateRecipeInput) => {
      if (editingRecipe) {
        await advanced.updateRecipe(editingRecipe.recipe.id, {
          ...input,
          description: input.description ?? null,
          totalYieldGrams: input.totalYieldGrams ?? null,
          instructions: input.instructions ?? [],
        });
      } else {
        await advanced.createRecipe(input);
      }
      setEditingRecipe(undefined);
      setMealsSubView('LIST');
      await invalidateNutrition();
    },
    [advanced, editingRecipe, invalidateNutrition],
  );

  const handleLogRecipeServing = useCallback(
    async (recipeId: string, servings: number, mealSlotId?: string | null) => {
      const slots = dayData?.slots ?? [];
      const chosenSlotId = mealSlotId ?? recipeLogSlotId;
      const targetSlot =
        (chosenSlotId ? slots.find((s) => s.id === chosenSlotId) : undefined) ??
        slots[0] ??
        null;
      const resolvedSlotLabel = targetSlot
        ? mealSlotLabel(targetSlot, locale)
        : undefined;
      await advanced.logRecipeServing({
        recipeId,
        diaryDate: date,
        mealSlotId: targetSlot?.id ?? null,
        mealName: resolvedSlotLabel,
        servings,
      });
      await refreshDiaryTotals();
    },
    [
      advanced,
      date,
      dayData?.slots,
      refreshDiaryTotals,
      locale,
      recipeLogSlotId,
    ],
  );

  const handleConfirmImportedRecipe = useCallback(
    async (payload: ConfirmedBulkImportPayload) => {
      const built = payload.proposals.map((proposal, position) =>
        computeProposalIngredientDraft(proposal, position),
      );
      const ingredients: RecipeIngredientDraft[] = built.map(
        (item) => item.draft,
      );
      const unmatchedNames = built
        .filter((item) => item.unmatched)
        .map((item) => item.draft.foodName);

      const created = await advanced.confirmAndCreateImportedRecipe({
        confirmed: true,
        name: payload.recipeName,
        description: payload.description,
        totalServings: payload.totalServings,
        prepMinutes: payload.prepMinutes,
        cookMinutes: payload.cookMinutes,
        instructions: payload.instructions,
        sourceUrl: payload.sourceUrl,
        sourceType: payload.sourceType,
        ingredients,
      });

      const perServingKcal = Number(
        (created.nutrition.perServingNutrients.energy_kcal?.value ?? 0).toFixed(
          1,
        ),
      );
      setImportFeedback(
        unmatchedNames.length > 0
          ? tNutrition(locale, 'nutrition.import.unmatchedWarning', {
              kcal: perServingKcal,
              count: unmatchedNames.length,
              names: unmatchedNames.join(', '),
            })
          : tNutrition(locale, 'nutrition.import.matchedSuccess', {
              kcal: perServingKcal,
            }),
      );
      setMealsSubView('LIST');
      await invalidateNutrition();
    },
    [advanced, invalidateNutrition, locale],
  );

  const handleSaveGoal = useCallback(
    async (input: SaveNutritionGoalInput) => {
      await advanced.saveNutritionGoal(input);
      await refreshDiaryTotals(null);
    },
    [advanced, refreshDiaryTotals],
  );

  const handleCustomNutrientsChange = useCallback(
    (next: AnalyticsNutrientKey[]) => {
      setCustomNutrientsOverride(next);
      const goal = goalQuery.data?.activeGoal;
      if (goal) {
        const canonicalOnly = next.filter(
          (k): k is CanonicalNutrientKey => k !== 'net_carbs',
        );
        void advanced
          .saveNutritionGoal({
            id: goal.id,
            mode: goal.mode,
            targetCalories: goal.targetCalories,
            proteinG: goal.proteinG,
            carbsG: goal.carbsG,
            fatG: goal.fatG,
            proteinPct: goal.proteinPct,
            carbsPct: goal.carbsPct,
            fatPct: goal.fatPct,
            fiberG: goal.fiberG,
            sodiumMg: goal.sodiumMg,
            sugarG: goal.sugarG,
            saturatedFatG: goal.saturatedFatG,
            carbDisplayMode: goal.carbDisplayMode,
            netCarbsRegion: goal.netCarbsRegion,
            dashboardMode: 'CUSTOM',
            customDashboardNutrients: canonicalOnly,
            exerciseCalorieMode: goal.exerciseCalorieMode,
            exerciseCaloriePercent: goal.exerciseCaloriePercent,
            trainingDayCaloriesDelta: goal.trainingDayCaloriesDelta,
            trainingDayCarbsDeltaG: goal.trainingDayCarbsDeltaG,
            trainingDayProteinDeltaG: goal.trainingDayProteinDeltaG,
            restDayCaloriesDelta: goal.restDayCaloriesDelta,
            restDayCarbsDeltaG: goal.restDayCarbsDeltaG,
            dayOfWeekTargets: goal.dayOfWeekTargets,
            mealGoals: goal.mealGoals,
            energyProfile: goal.energyProfile,
          })
          .then(() => invalidateNutrition())
          .catch(() => {});
      }
    },
    [advanced, goalQuery.data?.activeGoal, invalidateNutrition],
  );

  const defaultPickMealPhoto = useCallback(
    async (source: MealPhotoSourceMode): Promise<PickedMealPhoto | null> => {
      try {
        const ImagePicker = await import('expo-image-picker');
        if (source === 'CAMERA') {
          if (typeof ImagePicker.requestCameraPermissionsAsync === 'function') {
            const perm = await ImagePicker.requestCameraPermissionsAsync();
            if (!perm.granted) {
              setSmartLogNotice(t('nutrition.smartLog.cameraPermissionDenied'));
              return null;
            }
          }
          const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            allowsEditing: false,
            exif: false,
            base64: false,
            quality: 0.85,
          });
          if (result.canceled || !result.assets?.[0]) return null;
          const asset = result.assets[0];
          return {
            uri: asset.uri,
            mimeType: asset.mimeType ?? inferMimeFromUri(asset.uri),
            byteSize:
              asset.fileSize && asset.fileSize > 0 ? asset.fileSize : 1024,
          };
        }

        if (
          typeof ImagePicker.requestMediaLibraryPermissionsAsync === 'function'
        ) {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) {
            setSmartLogNotice(t('nutrition.smartLog.galleryPermissionDenied'));
            return null;
          }
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: false,
          allowsEditing: false,
          exif: false,
          base64: false,
          quality: 0.85,
        });
        if (result.canceled || !result.assets?.[0]) return null;
        const asset = result.assets[0];
        let byteSize =
          asset.fileSize && asset.fileSize > 0 ? asset.fileSize : 0;
        if (byteSize <= 0) {
          try {
            const fs = await import('expo-file-system');
            const f = new fs.File(asset.uri);
            if (f.exists && f.size > 0) byteSize = f.size;
          } catch {
            // Fallback size when File API is unavailable in test/web environments
          }
        }
        return {
          uri: asset.uri,
          mimeType: asset.mimeType ?? inferMimeFromUri(asset.uri),
          byteSize: byteSize > 0 ? byteSize : 1024,
        };
      } catch {
        setSmartLogNotice(t('nutrition.smartLog.photoPickerUnavailable'));
        return null;
      }
    },
    [t],
  );

  const handlePickOrScanPhoto = useCallback(
    async (options: {
      keepExplicit: boolean;
      diaryDate: string;
      mealSlotId?: string | null;
    }) => {
      setSmartLogNotice(null);
      if (
        !explicitPickMealPhoto &&
        !smartHealth.smartLogging.mealVisionProvider.isConfigured()
      ) {
        setSmartLogNotice(
          tNutrition(locale, 'nutrition.smartLog.visionProviderRequired'),
        );
        return null;
      }
      const picked = explicitPickMealPhoto
        ? await explicitPickMealPhoto(smartLogPhotoSource)
        : await defaultPickMealPhoto(smartLogPhotoSource);
      if (!picked) return null;

      return smartHealth.smartLogging.scanMealPhoto({
        image: {
          localUri: picked.uri,
          mimeType: picked.mimeType,
          byteSize: picked.byteSize,
        },
        diaryDate: options.diaryDate,
        mealSlotId: options.mealSlotId,
        locale,
        keepExplicit: options.keepExplicit,
      });
    },
    [
      defaultPickMealPhoto,
      explicitPickMealPhoto,
      locale,
      smartHealth,
      smartLogPhotoSource,
    ],
  );

  const handleRecordVoice = useCallback(
    async (options: {
      locale: 'fr' | 'en';
      diaryDate: string;
      mealSlotId?: string | null;
    }) => {
      setSmartLogNotice(null);
      if (explicitCaptureVoiceAudio) {
        const audioUri = await explicitCaptureVoiceAudio({
          locale: options.locale,
        });
        if (!audioUri) return null;
        return smartHealth.smartLogging.transcribeAndParseVoice({
          audioUri,
          locale: options.locale,
          diaryDate: options.diaryDate,
          mealSlotId: options.mealSlotId,
        });
      }

      if (!smartHealth.smartLogging.speechProvider.isConfigured()) {
        setSmartLogNotice(
          tNutrition(options.locale, 'nutrition.smartLog.voiceDictationHint'),
        );
        return null;
      }

      return smartHealth.smartLogging.transcribeAndParseVoice({
        audioUri: 'local://voice-recording',
        locale: options.locale,
        diaryDate: options.diaryDate,
        mealSlotId: options.mealSlotId,
      });
    },
    [explicitCaptureVoiceAudio, smartHealth],
  );

  const handleConfirmMealScan = useCallback(
    async (payload: MealScanConfirmPayload) => {
      await smartHealth.smartLogging.confirmMealScan(payload);
      await refreshDiaryTotals([payload.diaryDate]);
      setSection('DIARY');
    },
    [refreshDiaryTotals, smartHealth],
  );

  const handleParseVoiceTranscript = useCallback(
    async (transcript: string) => {
      const slots = dayData?.slots ?? [];
      const chosenSlotId =
        smartLogSlotId && slots.some((s) => s.id === smartLogSlotId)
          ? smartLogSlotId
          : (slots[0]?.id ?? null);
      return smartHealth.smartLogging.transcribeAndParseVoice({
        manualTranscript: transcript,
        locale,
        diaryDate: date,
        mealSlotId: chosenSlotId,
      });
    },
    [date, dayData?.slots, locale, smartHealth, smartLogSlotId],
  );

  const handleConfirmVoiceLog = useCallback(
    async (payload: VoiceLogConfirmPayload) => {
      await smartHealth.smartLogging.confirmVoiceLog(payload);
      await refreshDiaryTotals([payload.diaryDate]);
      setSection('DIARY');
    },
    [refreshDiaryTotals, smartHealth],
  );

  const diarySharingQuery = useQuery({
    queryKey: ['diary-sharing', social.ownerId],
    enabled: section === 'SHARING',
    queryFn: async () => {
      const [permissions, shareLinks] = await Promise.all([
        social.diarySharing.listPermissions(),
        social.diarySharing.listLinks(),
      ]);
      return { permissions, shareLinks };
    },
  });

  const handleCreateDiarySharePermission = useCallback(
    async (input: DiarySharePermissionFormPayload) => {
      await social.diarySharing.createPermission({
        scope: input.scope,
        shareCalories: input.shareCalories,
        shareMacros: input.shareMacros,
        shareFoods: input.shareFoods,
        shareWater: input.shareWater,
      });
      await queryClient.invalidateQueries({ queryKey: ['diary-sharing'] });
      await queryClient.invalidateQueries({ queryKey: ['social'] });
    },
    [queryClient, social],
  );

  const handleRevokeDiarySharePermission = useCallback(
    async (permissionId: string) => {
      await social.diarySharing.revokePermission(permissionId);
      await queryClient.invalidateQueries({ queryKey: ['diary-sharing'] });
      await queryClient.invalidateQueries({ queryKey: ['social'] });
    },
    [queryClient, social],
  );

  const handleCreateDiaryShareLink = useCallback(
    async (input: DiaryShareLinkFormPayload) => {
      const created = await social.diarySharing.createLink(input);
      setLastShareToken({
        linkId: created.link.id,
        rawToken: created.rawToken,
      });
      await queryClient.invalidateQueries({ queryKey: ['diary-sharing'] });
      await queryClient.invalidateQueries({ queryKey: ['social'] });
    },
    [queryClient, social],
  );

  const handleRevokeDiaryShareLink = useCallback(
    async (linkId: string) => {
      await social.diarySharing.revokeLink(linkId);
      await queryClient.invalidateQueries({ queryKey: ['diary-sharing'] });
      await queryClient.invalidateQueries({ queryKey: ['social'] });
    },
    [queryClient, social],
  );

  const mealSlots = useMemo(
    () =>
      (dayData?.slots ?? []).map((slot) => ({
        ...slot,
        label: mealSlotLabel(slot, locale),
      })),
    [dayData?.slots, locale],
  );
  const dayEntries = useMemo(() => {
    if (!dayData) return [];
    const ordered: typeof dayData.unassignedEntries = [];
    for (const slot of dayData.slots) {
      ordered.push(...(dayData.entriesBySlot[slot.id] ?? []));
    }
    ordered.push(...dayData.unassignedEntries);
    return ordered;
  }, [dayData]);

  const loggedDates = useMemo(
    () =>
      new Set(
        Object.values(weekQuery.data ?? {})
          .filter((d) => d.dayTotals.entryCount > 0)
          .map((d) => d.diaryDate),
      ),
    [weekQuery.data],
  );

  // Keep the Journal and its calendar mounted after the initial load, including
  // on a failed day read. Never use another day's meal actions as placeholders.
  const [readyOwner, setReadyOwner] = useState<string>();
  if (dayData && readyOwner !== core.ownerId) setReadyOwner(core.ownerId);
  const keepCalendar = section === 'DIARY' && readyOwner === core.ownerId;
  if (!keepCalendar && weekQuery.isPending && !dayData) {
    return (
      <View style={{ gap: 14 }}>
        {section === 'DIARY' && <Heading title={t('diaryNav')} />}
        <TabLoadingCards label={t('loading')} />
      </View>
    );
  }

  const dayRetry =
    weekQuery.isError && !dayData ? (
      <Button title={t('retry')} onPress={() => void weekQuery.refetch()} />
    ) : null;
  if (!keepCalendar && dayRetry) return dayRetry;
  const activeGoal = goalQuery.data?.activeGoal ?? null;
  const computedGoal = goalQuery.data?.byDate[date] ?? null;
  const fr = locale === 'fr';
  const sections: Record<NutritionSectionTab, string> = {
    DIARY: t('diaryNav'),
    SMART_LOG: t('nutritionTabSmartLog'),
    MEALS_RECIPES: t('nutritionTabMeals'),
    GOALS: t('nutritionTabGoals'),
    ANALYTICS: t('nutritionTabAnalytics'),
    SHARING: t('diarySharingAction'),
  };
  const menuTitle = tNutrition(locale, 'nutrition.diary.tools');
  const openSection = (next: NutritionSectionTab) => {
    setToolsOpen(false);
    setSection(next);
    if (next === 'MEALS_RECIPES') {
      setMealsSubView('LIST');
    }
  };
  const toolsAction = (
    <CircleAction
      icon="ellipsis"
      label={menuTitle}
      testID="diary-tools"
      onPress={() => setToolsOpen(true)}
    />
  );
  const activeSmartLogSlot =
    (smartLogSlotId
      ? mealSlots.find((slot) => slot.id === smartLogSlotId)
      : undefined) ??
    mealSlots[0] ??
    null;
  const activeRecipeLogSlot =
    (recipeLogSlotId
      ? mealSlots.find((slot) => slot.id === recipeLogSlotId)
      : undefined) ??
    mealSlots[0] ??
    null;

  return (
    <View style={{ gap: 14 }}>
      {section !== 'DIARY' && (
        <CircleAction
          icon="arrow-left"
          label={fr ? 'Retour au journal' : 'Back to journal'}
          onPress={() => openSection('DIARY')}
        />
      )}
      {section !== 'DIARY' && (
        <Heading
          testID="diary-screen"
          title={sections[section]}
          action={toolsAction}
        />
      )}
      <Sheet
        title={menuTitle}
        visible={toolsOpen}
        onClose={() => setToolsOpen(false)}
      >
        <Group>
          <MenuRow
            label={sections.GOALS}
            icon="target"
            selected={section === 'GOALS'}
            onPress={() => openSection('GOALS')}
          />
          <MenuRow
            label={sections.MEALS_RECIPES}
            icon="book-open"
            selected={section === 'MEALS_RECIPES'}
            onPress={() => openSection('MEALS_RECIPES')}
          />
          {onOpenPlan && (
            <MenuRow
              label={t('planTabMealPlan')}
              icon="calendar-days"
              onPress={() => {
                setToolsOpen(false);
                onOpenPlan();
              }}
            />
          )}
          <MenuRow
            label={sections.ANALYTICS}
            icon="chart-no-axes-column-increasing"
            selected={section === 'ANALYTICS'}
            onPress={() => openSection('ANALYTICS')}
          />
          <MenuRow
            label={t('smartLogScanAction')}
            icon="camera"
            selected={section === 'SMART_LOG' && smartLogMode === 'SCAN'}
            onPress={() => {
              setSmartLogNotice(null);
              setSmartLogMode('SCAN');
              openSection('SMART_LOG');
            }}
          />
          <MenuRow
            label={t('smartLogVoiceAction')}
            icon="notebook"
            selected={section === 'SMART_LOG' && smartLogMode === 'VOICE'}
            onPress={() => {
              setSmartLogNotice(null);
              setSmartLogMode('VOICE');
              openSection('SMART_LOG');
            }}
          />
          <MenuRow
            label={sections.SHARING}
            icon="share-2"
            selected={section === 'SHARING'}
            onPress={() => openSection('SHARING')}
          />
        </Group>
      </Sheet>
      {section === 'DIARY' && (
        <>
          <DiaryView
            isFocused={isFocused}
            title={sections.DIARY}
            headerAction={toolsAction}
            initialAction={initialAction}
            initialSearchQuery={initialSearchQuery}
            calorieGoal={computedGoal?.effectiveCalories}
            baseCalorieGoal={computedGoal?.baseCalories}
            exerciseCaloriesAdded={computedGoal?.exerciseCaloriesAdded}
            carbDisplayMode={computedGoal?.carbDisplayMode}
            netCarbsRegion={computedGoal?.netCarbsRegion}
            proteinGoalG={computedGoal?.proteinG}
            carbsGoalG={computedGoal?.carbsG}
            fatGoalG={computedGoal?.fatG}
            date={date}
            todayDate={resolvedToday}
            mealSlots={mealSlots}
            entries={dayEntries}
            loggedDates={loggedDates}
            dailyTotals={dayData?.dayTotals.nutrients}
            userAllergens={resolvedUserAllergens}
            locale={locale}
            searchResults={searchResults}
            recentFoods={listsQuery.data?.recentFoods ?? []}
            frequentFoods={listsQuery.data?.frequentFoods ?? []}
            favoriteFoods={listsQuery.data?.favoriteFoods ?? []}
            myFoods={listsQuery.data?.myFoods ?? []}
            favoriteIds={listsQuery.data?.favoriteIds}
            providerStatus={providerStatus}
            searchLoading={
              searchLoading || (!customSearch && defaultSearchQuery.isPending)
            }
            searchHasMore={searchHasMore}
            searchLoadingMore={searchLoadingMore}
            searchDebounceMs={searchDebounceMs}
            onOpenFoodPage={onOpenFoodPage}
            searchExpanding={searchExpanding}
            onExpandSearch={
              includeRemoteSearch
                ? (query) => runSearch(query, false, true)
                : undefined
            }
            onChangeDate={setDate}
            onPrepareDate={prepareDay}
            dayFallback={
              dayRetry ??
              (!dayData ? (
                <View
                  accessibilityState={{ busy: true }}
                  accessibilityLabel={t('loading')}
                  style={{ gap: 14 }}
                >
                  <SkeletonCard lines={5} />
                  <SkeletonCard lines={8} />
                </View>
              ) : null)
            }
            onCreateMealSlot={handleCreateMealSlot}
            onReorderMealSlots={handleReorderMealSlots}
            onDeleteMealSlot={handleDeleteMealSlot}
            onCopyMeal={handleCopyMeal}
            onCopyFromYesterday={handleCopyFromYesterday}
            onSaveSlotAsSavedMeal={handleSaveSlotAsSavedMeal}
            onQuickAdd={handleQuickAdd}
            onLogFood={handleLogFood}
            onQuickLogFood={handleQuickLogFood}
            onDeleteEntry={handleDeleteEntry}
            onMoveEntry={handleMoveEntry}
            onEditEntry={handleOpenEditEntry}
            onBulkDelete={handleBulkDelete}
            onBulkMove={handleBulkMove}
            onBulkCopy={handleBulkCopy}
            onBulkDuplicate={handleBulkDuplicate}
            onSearchFoods={handleSearchFoods}
            onSearchLoadMore={handleSearchLoadMore}
            onBarcodeLookup={handleBarcodeLookup}
            onToggleFavorite={handleToggleFavorite}
            onCreateCustomFood={handleCreateCustomFood}
            onSubViewChange={setDiarySubView}
          />
          <Sheet
            title={tNutrition(locale, 'nutrition.diary.editTitle')}
            visible={editingEntry !== null}
            onClose={() => setEditingEntry(null)}
          >
            {editingEntry ? (
              <Card>
                <Label large>{editingEntry.name}</Label>
                <Field
                  label={tNutrition(locale, 'nutrition.diary.editQuantity')}
                  value={editQuantityText}
                  keyboardType="decimal-pad"
                  editable={!editSaving}
                  onChangeText={(next) => {
                    setEditQuantityText(next);
                    setEditError(null);
                  }}
                />
                <Label muted>
                  {tNutrition(locale, 'nutrition.diary.editUnit')}
                </Label>
                <Row>
                  {(['portion', 'g', 'ml'] as const).map((u) => (
                    <Button
                      key={u}
                      title={tNutrition(
                        locale,
                        `nutrition.diary.editUnit.${u}`,
                      )}
                      selected={editUnit === u}
                      secondary={editUnit !== u}
                      disabled={
                        editSaving ||
                        (u !== 'portion' &&
                          !entryHasMassOrVolumeReference(editingEntry))
                      }
                      onPress={() => handleSelectEditUnit(u)}
                    />
                  ))}
                </Row>
                {mealSlots.length > 0 ? (
                  <>
                    <Label muted>
                      {tNutrition(locale, 'nutrition.mealSlot')}
                    </Label>
                    <Row>
                      {mealSlots.map((slot) => (
                        <Button
                          key={slot.id}
                          title={slot.label}
                          selected={editSlotId === slot.id}
                          secondary={editSlotId !== slot.id}
                          disabled={editSaving}
                          onPress={() => setEditSlotId(slot.id)}
                        />
                      ))}
                    </Row>
                  </>
                ) : null}
                {editPreview ? (
                  <Label muted>
                    {`${Number((editPreview.nutrients.energy_kcal?.value ?? 0).toFixed(1))} kcal · ${tNutrition(locale, 'nutrition.shortProtein')} ${Number((editPreview.nutrients.protein?.value ?? 0).toFixed(1))}g · ${tNutrition(locale, 'nutrition.shortCarbs')} ${Number((editPreview.nutrients.carbohydrates?.value ?? 0).toFixed(1))}g · ${tNutrition(locale, 'nutrition.shortFat')} ${Number((editPreview.nutrients.fat?.value ?? 0).toFixed(1))}g`}
                  </Label>
                ) : null}
                <Field
                  label={tNutrition(locale, 'nutrition.details.note')}
                  value={editNote}
                  editable={!editSaving}
                  onChangeText={setEditNote}
                  multiline
                  maxLength={2000}
                />
                {editError ? <Label>{editError}</Label> : null}
                <Row>
                  <Button
                    title={
                      editSaving
                        ? tNutrition(locale, 'nutrition.saving')
                        : tNutrition(locale, 'nutrition.diary.editSave')
                    }
                    disabled={editSaving}
                    onPress={() => void handleSaveEditEntry()}
                  />
                  <Button
                    title={tNutrition(locale, 'nutrition.cancel')}
                    secondary
                    disabled={editSaving}
                    onPress={() => setEditingEntry(null)}
                  />
                </Row>
              </Card>
            ) : null}
          </Sheet>
        </>
      )}

      {section === 'SMART_LOG' && (
        <View style={smartLogStyles.container}>
          {/* Cime segmented mode bar */}
          <View style={[smartLogStyles.modeTrack, panel(c)]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('smartLogScanAction')}
              accessibilityState={{ selected: smartLogMode === 'SCAN' }}
              onPress={() => {
                setSmartLogNotice(null);
                setSmartLogMode('SCAN');
              }}
              style={({ pressed }) => [
                smartLogStyles.modeTab,
                smartLogMode === 'SCAN'
                  ? selectedSurface(c)
                  : smartLogStyles.modeTabIdle,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Icon
                name="camera"
                size={18}
                color={smartLogMode === 'SCAN' ? c.accent : c.muted}
              />
              <Text
                style={[
                  smartLogStyles.modeTabText,
                  { color: smartLogMode === 'SCAN' ? c.text : c.muted },
                ]}
              >
                {t('smartLogScanAction')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('smartLogVoiceAction')}
              accessibilityState={{ selected: smartLogMode === 'VOICE' }}
              onPress={() => {
                setSmartLogNotice(null);
                setSmartLogMode('VOICE');
              }}
              style={({ pressed }) => [
                smartLogStyles.modeTab,
                smartLogMode === 'VOICE'
                  ? selectedSurface(c)
                  : smartLogStyles.modeTabIdle,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Icon
                name="notebook"
                size={18}
                color={smartLogMode === 'VOICE' ? c.accent : c.muted}
              />
              <Text
                style={[
                  smartLogStyles.modeTabText,
                  { color: smartLogMode === 'VOICE' ? c.text : c.muted },
                ]}
              >
                {t('smartLogVoiceAction')}
              </Text>
            </Pressable>
          </View>

          {/* Compact Cime target meal slot strip */}
          {mealSlots.length > 0 ? (
            <View style={[smartLogStyles.slotPanel, panel(c)]}>
              <Text style={[smartLogStyles.slotHeading, { color: c.muted }]}>
                {tNutrition(locale, 'nutrition.smartLog.targetSlot')}
              </Text>
              <View style={smartLogStyles.chipRow}>
                {mealSlots.map((slot) => {
                  const selected = activeSmartLogSlot?.id === slot.id;
                  return (
                    <Pressable
                      key={slot.id}
                      accessibilityRole="button"
                      accessibilityLabel={slot.label}
                      accessibilityState={{ selected }}
                      onPress={() => setSmartLogSlotId(slot.id)}
                      style={({ pressed }) => [
                        smartLogStyles.slotChip,
                        selected
                          ? selectedSurface(c)
                          : {
                              backgroundColor: c.raised,
                              borderColor: c.border,
                              borderWidth: 1,
                            },
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <Text
                        style={[
                          smartLogStyles.slotChipText,
                          { color: selected ? c.accent : c.text },
                        ]}
                      >
                        {slot.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Cime photo source toggle */}
          {smartLogMode === 'SCAN' && (
            <View style={[smartLogStyles.sourceTrack, inset(c)]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('nutrition.smartLog.photoSourceGallery')}
                accessibilityState={{
                  selected: smartLogPhotoSource === 'GALLERY',
                }}
                onPress={() => setSmartLogPhotoSource('GALLERY')}
                style={({ pressed }) => [
                  smartLogStyles.sourcePill,
                  smartLogPhotoSource === 'GALLERY'
                    ? selectedSurface(c)
                    : smartLogStyles.modeTabIdle,
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Icon
                  name="photo"
                  size={16}
                  color={smartLogPhotoSource === 'GALLERY' ? c.accent : c.muted}
                />
                <Text
                  style={[
                    smartLogStyles.sourcePillText,
                    {
                      color:
                        smartLogPhotoSource === 'GALLERY' ? c.text : c.muted,
                    },
                  ]}
                >
                  {t('nutrition.smartLog.photoSourceGallery')}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('nutrition.smartLog.photoSourceCamera')}
                accessibilityState={{
                  selected: smartLogPhotoSource === 'CAMERA',
                }}
                onPress={() => setSmartLogPhotoSource('CAMERA')}
                style={({ pressed }) => [
                  smartLogStyles.sourcePill,
                  smartLogPhotoSource === 'CAMERA'
                    ? selectedSurface(c)
                    : smartLogStyles.modeTabIdle,
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Icon
                  name="camera"
                  size={16}
                  color={smartLogPhotoSource === 'CAMERA' ? c.accent : c.muted}
                />
                <Text
                  style={[
                    smartLogStyles.sourcePillText,
                    {
                      color:
                        smartLogPhotoSource === 'CAMERA' ? c.text : c.muted,
                    },
                  ]}
                >
                  {t('nutrition.smartLog.photoSourceCamera')}
                </Text>
              </Pressable>
            </View>
          )}

          {((smartLogMode === 'VOICE' &&
            !smartHealth.smartLogging.speechProvider.isConfigured()) ||
            (smartLogMode === 'SCAN' &&
              !smartHealth.smartLogging.mealVisionProvider.isConfigured())) && (
            <View
              testID="smart-log-provider-status"
              style={[
                smartLogStyles.alertCard,
                {
                  backgroundColor: c.surface,
                  borderColor: c.edge,
                  borderLeftColor: c.warning,
                },
              ]}
            >
              <Icon name="info" size={18} color={c.warning} />
              <Text
                style={[smartLogStyles.alertText, { color: c.muted, flex: 1 }]}
              >
                {smartLogMode === 'SCAN'
                  ? tNutrition(
                      locale,
                      'nutrition.smartLog.visionProviderRequired',
                    )
                  : tNutrition(
                      locale,
                      'nutrition.smartLog.voiceProviderRequired',
                    )}
              </Text>
            </View>
          )}

          {smartLogNotice ? (
            <View
              style={[
                smartLogStyles.noticeCard,
                panel(c),
                { borderColor: c.danger },
              ]}
            >
              <Text style={[smartLogStyles.alertText, { color: c.text }]}>
                {smartLogNotice}
              </Text>
              <Button
                title={t('nutrition.smartLog.fallbackSearchCta')}
                secondary
                onPress={() => setSection('DIARY')}
              />
            </View>
          ) : null}

          {smartLogMode === 'SCAN' ? (
            <MealScanView
              locale={locale}
              diaryDate={date}
              mealSlotId={activeSmartLogSlot?.id ?? null}
              mealName={activeSmartLogSlot?.label}
              provider={smartHealth.smartLogging.mealVisionProvider}
              onPickOrScanPhoto={handlePickOrScanPhoto}
              onConfirmLog={handleConfirmMealScan}
              onCancel={() => setSection('DIARY')}
            />
          ) : (
            <VoiceLogView
              locale={locale}
              diaryDate={date}
              mealSlotId={activeSmartLogSlot?.id ?? null}
              mealName={activeSmartLogSlot?.label}
              speechProvider={smartHealth.smartLogging.speechProvider}
              onRecordVoice={handleRecordVoice}
              onParseTranscript={handleParseVoiceTranscript}
              onConfirmLog={handleConfirmVoiceLog}
              onCancel={() => setSection('DIARY')}
            />
          )}
        </View>
      )}

      {section === 'SHARING' && (
        <View style={{ gap: 12 }}>
          <Button
            title={t('close')}
            secondary
            onPress={() => setSection('DIARY')}
          />
          <DiarySharingView
            locale={locale}
            permissions={diarySharingQuery.data?.permissions ?? []}
            shareLinks={diarySharingQuery.data?.shareLinks ?? []}
            lastCreatedToken={lastShareToken}
            onCreatePermission={handleCreateDiarySharePermission}
            onRevokePermission={handleRevokeDiarySharePermission}
            onCreateLink={handleCreateDiaryShareLink}
            onRevokeLink={handleRevokeDiaryShareLink}
          />
        </View>
      )}

      {section === 'MEALS_RECIPES' && mealsSubView === 'LIST' && (
        <View style={{ gap: 12 }}>
          <SavedMealsView
            savedMeals={mealsRecipesQuery.data?.savedMeals ?? []}
            mealSlots={mealSlots}
            locale={locale}
            onLogSavedMeal={handleLogSavedMeal}
            onDeleteSavedMeal={handleDeleteSavedMeal}
            onCreateSavedMeal={handleOpenCreateSavedMeal}
            onEditSavedMeal={handleOpenEditSavedMeal}
          />
          <Card>
            <Label large>{t('nutritionRecipesSection')}</Label>
            {importFeedback ? <Label muted>{importFeedback}</Label> : null}
            {mealSlots.length > 0 ? (
              <View style={{ gap: 6 }}>
                <Label muted>{tNutrition(locale, 'nutrition.mealSlot')}</Label>
                <Row>
                  {mealSlots.map((slot) => {
                    const selected = activeRecipeLogSlot?.id === slot.id;
                    return (
                      <Button
                        key={slot.id}
                        title={`${t('nutritionRecipesSection')} · ${slot.label}`}
                        selected={selected}
                        secondary={!selected}
                        onPress={() => setRecipeLogSlotId(slot.id)}
                      />
                    );
                  })}
                </Row>
              </View>
            ) : null}
            <Row>
              <Button
                title={t('nutritionNewRecipe')}
                onPress={() => {
                  setEditingRecipe(undefined);
                  setMealsSubView('RECIPE_EDITOR');
                }}
              />
              <Button
                title={t('nutritionImportRecipe')}
                secondary
                onPress={() => setMealsSubView('IMPORT')}
              />
            </Row>
            {(mealsRecipesQuery.data?.recipes ?? []).map((item) => (
              <Card key={item.recipe.id}>
                <Label>{item.recipe.name}</Label>
                <Label muted>
                  {`${item.recipe.totalServings} × · ${Number((item.nutrition.perServingNutrients.energy_kcal?.value ?? 0).toFixed(1))} kcal`}
                </Label>
                <Row>
                  <Button
                    title={`${t('log')} 1×`}
                    onPress={() => {
                      void handleLogRecipeServing(
                        item.recipe.id,
                        1,
                        activeRecipeLogSlot?.id ?? null,
                      );
                    }}
                  />
                  <Button
                    title={`${t('log')} 0.5×`}
                    secondary
                    onPress={() => {
                      void handleLogRecipeServing(
                        item.recipe.id,
                        0.5,
                        activeRecipeLogSlot?.id ?? null,
                      );
                    }}
                  />
                  <Button
                    title={t('mealsRecipes.savedMeals.edit')}
                    secondary
                    onPress={() => {
                      setEditingRecipe(item);
                      setMealsSubView('RECIPE_EDITOR');
                    }}
                  />
                </Row>
              </Card>
            ))}
          </Card>
        </View>
      )}

      {section === 'MEALS_RECIPES' && mealsSubView === 'SAVED_MEAL_EDITOR' && (
        <Card>
          <Label large>
            {editingSavedMeal
              ? tNutrition(locale, 'nutrition.savedMealEditor.titleEdit')
              : tNutrition(locale, 'nutrition.savedMealEditor.titleCreate')}
          </Label>
          <Field
            label={tNutrition(locale, 'nutrition.savedMealEditor.name')}
            value={smName}
            editable={!smSaving}
            onChangeText={(next) => {
              setSmName(next);
              setSmError(null);
            }}
            maxLength={100}
          />
          <Field
            label={tNutrition(locale, 'nutrition.savedMealEditor.description')}
            value={smDescription}
            editable={!smSaving}
            onChangeText={setSmDescription}
            maxLength={300}
          />
          {mealSlots.length > 0 ? (
            <View style={{ gap: 6 }}>
              <Label muted>
                {tNutrition(locale, 'nutrition.savedMealEditor.defaultSlot')}
              </Label>
              <Row>
                {mealSlots.map((slot) => (
                  <Button
                    key={slot.id}
                    title={slot.label}
                    selected={smDefaultSlotId === slot.id}
                    secondary={smDefaultSlotId !== slot.id}
                    disabled={smSaving}
                    onPress={() => setSmDefaultSlotId(slot.id)}
                  />
                ))}
              </Row>
            </View>
          ) : null}

          <Label large>
            {tNutrition(locale, 'nutrition.savedMealEditor.itemsTitle')}
          </Label>
          {smItems.length === 0 ? (
            <Label muted>
              {tNutrition(locale, 'nutrition.savedMealEditor.emptyItems')}
            </Label>
          ) : (
            smItems.map((item, idx) => (
              <Row key={`${item.foodName}-${idx}`}>
                <Label>
                  {`${item.foodName} (${item.servingDescription} · ${Number((item.nutrients.energy_kcal?.value ?? 0).toFixed(1))} kcal)`}
                </Label>
                <Button
                  title={`${t('mealsRecipes.recipeEditor.removeIngredient')} ${item.foodName}`}
                  secondary
                  disabled={smSaving}
                  onPress={() =>
                    setSmItems((prev) => prev.filter((_, i) => i !== idx))
                  }
                />
              </Row>
            ))
          )}

          <Row>
            <Field
              label={tNutrition(
                locale,
                'nutrition.savedMealEditor.addFromCatalog',
              )}
              placeholder={tNutrition(
                locale,
                'nutrition.recipeEditor.catalogSearchPlaceholder',
              )}
              value={smSearchQuery}
              editable={!smSaving}
              onChangeText={(next) => {
                setSmSearchQuery(next);
                if (smSearchTimerRef.current) {
                  clearTimeout(smSearchTimerRef.current);
                  smSearchTimerRef.current = null;
                }
                const trimmed = next.trim();
                const seq = ++smSearchSeqRef.current;
                if (!trimmed) {
                  setSmSearchResults([]);
                  return;
                }
                smSearchTimerRef.current = setTimeout(() => {
                  smSearchTimerRef.current = null;
                  void handleSearchCatalogForPicker(trimmed)
                    .then((items) => {
                      if (smSearchSeqRef.current !== seq) return;
                      setSmSearchResults(items.slice(0, 5));
                    })
                    .catch(() => {
                      if (smSearchSeqRef.current !== seq) return;
                      setSmSearchResults([]);
                    });
                }, 180);
              }}
            />
            <Field
              label={tNutrition(
                locale,
                'nutrition.recipeEditor.catalogQuantity',
              )}
              value={smAmountText}
              editable={!smSaving}
              keyboardType="decimal-pad"
              onChangeText={(next) => {
                setSmAmountEdited(true);
                setSmAmountText(next);
              }}
            />
          </Row>

          {smSearchResults.map((food) => (
            <Row key={food.id}>
              <Label>
                {`${food.name} (${Number((food.nutrients.energy_kcal?.value ?? 0).toFixed(1))} kcal / ${food.baseQuantity} ${food.baseUnit})`}
              </Label>
              <Button
                title={`${tNutrition(locale, 'nutrition.savedMealEditor.addFoodAction')} · ${food.name}`}
                secondary
                disabled={smSaving}
                onPress={() => {
                  const rawAmount = Number(smAmountText.replace(',', '.'));
                  const parsedAmount =
                    Number.isFinite(rawAmount) && rawAmount > 0
                      ? rawAmount
                      : null;
                  const scaled = scaleCatalogFoodForEditor(
                    food,
                    parsedAmount,
                    smAmountEdited,
                  );
                  setSmItems((prev) => [
                    ...prev,
                    {
                      position: prev.length,
                      foodProvider: food.provider,
                      foodExternalId: food.externalId ?? food.id,
                      ...(food.barcode ? { foodBarcode: food.barcode } : {}),
                      foodName: food.name,
                      ...(food.brand ? { foodBrand: food.brand } : {}),
                      servingDescription: scaled.servingDescription,
                      servings: 1,
                      nutrients: scaled.nutrients,
                    },
                  ]);
                  if (smSearchTimerRef.current) {
                    clearTimeout(smSearchTimerRef.current);
                    smSearchTimerRef.current = null;
                  }
                  smSearchSeqRef.current += 1;
                  setSmSearchQuery('');
                  setSmSearchResults([]);
                  setSmError(null);
                }}
              />
            </Row>
          ))}

          {smError ? <Label>{smError}</Label> : null}

          <Row>
            <Button
              title={
                smSaving
                  ? tNutrition(locale, 'nutrition.saving')
                  : tNutrition(locale, 'nutrition.save')
              }
              disabled={smSaving}
              onPress={() => void handleSaveSavedMeal()}
            />
            <Button
              title={tNutrition(locale, 'nutrition.cancel')}
              secondary
              disabled={smSaving}
              onPress={() => {
                setEditingSavedMeal(null);
                setMealsSubView('LIST');
              }}
            />
          </Row>
        </Card>
      )}

      {section === 'MEALS_RECIPES' && mealsSubView === 'RECIPE_EDITOR' && (
        <RecipeEditor
          initialRecipe={editingRecipe}
          mealSlots={mealSlots}
          defaultMealSlotId={activeRecipeLogSlot?.id ?? null}
          catalogFoods={searchResults}
          onSearchCatalogFoods={handleSearchCatalogForPicker}
          locale={locale}
          onSave={handleSaveRecipe}
          onLogServing={
            editingRecipe
              ? (servings, mealSlotId) =>
                  handleLogRecipeServing(
                    editingRecipe.recipe.id,
                    servings,
                    mealSlotId,
                  )
              : undefined
          }
          onCancel={() => {
            setEditingRecipe(undefined);
            setMealsSubView('LIST');
          }}
        />
      )}

      {section === 'MEALS_RECIPES' && mealsSubView === 'IMPORT' && (
        <BulkIngredientImport
          locale={locale}
          onMatchIngredients={(text) => advanced.matchBulkIngredients(text)}
          onConfirmImport={handleConfirmImportedRecipe}
          onCancel={() => setMealsSubView('LIST')}
        />
      )}

      {section === 'GOALS' && (
        <GoalSettings
          initialGoal={activeGoal}
          locale={locale}
          onSave={handleSaveGoal}
        />
      )}

      {section === 'ANALYTICS' && (
        <View style={{ gap: 12 }}>
          <Row>
            {(
              [
                { key: 'DASHBOARD', label: t('nutritionAnalyticsDashboard') },
                { key: 'DAILY', label: t('nutritionAnalyticsNutrients') },
                { key: 'ANALYSIS', label: t('nutritionAnalyticsFoodAnalysis') },
                { key: 'MEALS', label: t('nutritionAnalyticsByMeal') },
              ] as const
            ).map((sub) => (
              <Button
                key={sub.key}
                title={sub.label}
                secondary={analyticsTab !== sub.key}
                onPress={() => setAnalyticsTab(sub.key)}
              />
            ))}
          </Row>

          {analyticsTab === 'DASHBOARD' && (
            <NutrientDashboard
              entries={dayEntries}
              goal={activeGoal}
              computedGoal={computedGoal}
              mode={dashboardModeOverride ?? activeGoal?.dashboardMode}
              customNutrients={
                customNutrientsOverride ?? activeGoal?.customDashboardNutrients
              }
              diaryDate={date}
              locale={locale}
              onModeChange={setDashboardModeOverride}
              onCustomNutrientsChange={handleCustomNutrientsChange}
            />
          )}

          {analyticsTab === 'DAILY' && (
            <DailyNutrientView
              entries={dayEntries}
              goal={activeGoal}
              computedGoal={computedGoal}
              diaryDate={date}
              locale={locale}
            />
          )}

          {analyticsTab === 'ANALYSIS' && (
            <FoodAnalysis
              entries={dayEntries}
              diaryDate={date}
              netCarbsRegion={activeGoal?.netCarbsRegion}
              locale={locale}
            />
          )}

          {analyticsTab === 'MEALS' && (
            <MacrosByMeal
              entries={dayEntries}
              slots={mealSlots}
              goal={activeGoal}
              computedGoal={computedGoal}
              diaryDate={date}
              netCarbsRegion={activeGoal?.netCarbsRegion}
              locale={locale}
            />
          )}
        </View>
      )}
    </View>
  );
}

const smartLogStyles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  modeTrack: {
    flexDirection: 'row',
    padding: 4,
    gap: 6,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  modeTabIdle: {
    borderWidth: 1,
    borderColor: 'transparent',
  },
  modeTabText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  slotPanel: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  slotHeading: {
    fontSize: typography.micro,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotChip: {
    minHeight: 36,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotChipText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  sourceTrack: {
    flexDirection: 'row',
    padding: 4,
    gap: 6,
  },
  sourcePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 40,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  sourcePillText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderLeftWidth: 3,
  },
  noticeCard: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  alertText: {
    fontSize: typography.caption,
    lineHeight: 19,
    fontWeight: '500',
  },
});
