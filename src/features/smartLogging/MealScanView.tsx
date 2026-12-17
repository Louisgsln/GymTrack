import { useEffect, useRef, useState } from 'react';
import * as RN from 'react-native';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { BrandPhoto } from '../../components/BrandArt';
import { Icon } from '../../components/Icon';
import { CircleAction, Group, MenuRow, Sheet } from '../../components/mobile';
import { tNutrition } from '../../i18n/nutritionCore';
import {
  tSmartLogging,
  type SmartLoggingMessageKey,
} from '../../i18n/smartLogging';
import {
  rescaleSmartLogItemQuantity,
  type MealVisionProvider,
  type SmartLogReviewItem,
} from '../../providers/smartLogging';
import type {
  MealScanProposalResult,
  ScanMealPhotoOptions,
} from '../../services/mealScan';
import type { IconName } from '../../theme/icons';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { inset, panel } from '../../theme/surfaces';
import { fontFace, typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  nutrientsToNutrientValues,
  type MealSlot,
} from '../../types/nutrition';
import { nutrientTotals } from '../nutrition/calculations';
import { mealIcon } from '../nutrition/mealIcon';
import type {
  pickMealPhoto,
  MealPhotoSourceMode,
  PickedMealPhoto,
} from './mealPhoto';

export interface MealScanConfirmPayload {
  proposal: MealScanProposalResult;
  editedItems: SmartLogReviewItem[];
  diaryDate: string;
  mealSlotId: string;
  mealName: string;
  confirmed: true;
  requestId: string;
}

export interface SmartLogActions {
  provider: Pick<MealVisionProvider, 'isConfigured'>;
  onPickPhoto?: typeof pickMealPhoto;
  onAnalyzePhoto: (
    input: Pick<
      ScanMealPhotoOptions,
      'image' | 'diaryDate' | 'mealSlotId' | 'locale' | 'keepExplicit'
    >,
  ) => Promise<MealScanProposalResult>;
  onConfirmLog: (payload: MealScanConfirmPayload) => Promise<void> | void;
}

export interface MealScanViewProps extends SmartLogActions {
  locale: 'fr' | 'en';
  isFocused?: boolean;
  diaryDate: string;
  mealSlots: readonly Pick<MealSlot, 'id' | 'label' | 'key'>[];
  mealSlotId?: string;
  onCancel: () => void;
}

function Action({
  title,
  icon,
  onPress,
  secondary,
  disabled,
  loading,
}: {
  title: string;
  icon: IconName;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  loading?: boolean;
}) {
  const c = useTheme();
  const color = secondary ? c.text : c.onPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        secondary ? panel(c) : { backgroundColor: c.primary },
        { opacity: disabled && !loading ? 0.45 : pressed ? 0.78 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <Icon name={icon} color={secondary ? c.accent : color} size={21} />
      )}
      <Text style={[styles.label, { color, flexShrink: 1 }]}>{title}</Text>
    </Pressable>
  );
}

const frameRatio = 1.15;

function PhotoFrame({
  photo,
  label,
}: {
  photo: PickedMealPhoto | null;
  label: string;
}) {
  const ratio = photo?.aspectRatio ?? frameRatio;
  return (
    <View style={styles.frame}>
      {photo ? (
        <Image
          accessibilityLabel={label}
          source={{ uri: photo.uri }}
          resizeMode="contain"
          resizeMethod="resize"
          style={[
            styles.preview,
            { aspectRatio: ratio },
            ratio < frameRatio ? { height: '100%' } : { width: '100%' },
          ]}
        />
      ) : (
        <>
          <BrandPhoto scene="nutrition" width="100%" style={styles.example} />
          <View pointerEvents="none" style={styles.finder}>
            <View style={[styles.corner, styles.topLeft]} />
            <View style={[styles.corner, styles.topRight]} />
            <View style={[styles.corner, styles.bottomLeft]} />
            <View style={[styles.corner, styles.bottomRight]} />
          </View>
        </>
      )}
    </View>
  );
}

type Job = MealPhotoSourceMode | 'ANALYZE' | 'SAVE';

export function MealScanView({
  locale,
  isFocused = true,
  diaryDate,
  mealSlots,
  mealSlotId,
  provider,
  onPickPhoto,
  onAnalyzePhoto,
  onConfirmLog,
  onCancel,
}: MealScanViewProps) {
  const c = useTheme();
  const t = (key: SmartLoggingMessageKey) => tSmartLogging(locale, key);
  const [photo, setPhoto] = useState<PickedMealPhoto | null>(null);
  const [proposal, setProposal] = useState<MealScanProposalResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const lock = useRef(false);
  const busy = job !== null;
  const configured = provider.isConfigured();

  // An unsubmitted preview never reaches the service's temporary file registry.
  useEffect(
    () => () => {
      void photo?.dispose?.().catch(() => {});
    },
    [photo],
  );

  useEffect(() => {
    if (!isFocused || !('BackHandler' in RN)) return;
    const sub = RN.BackHandler?.addEventListener?.('hardwareBackPress', () => {
      if (!lock.current) onCancel();
      return true;
    });
    return () => sub?.remove();
  }, [isFocused, onCancel]);

  const run = async (action: Job, work: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setJob(action);
    setError(null);
    try {
      await work();
    } catch (reason) {
      if (action === 'CAMERA' || action === 'GALLERY') {
        setError(
          tNutrition(
            locale,
            reason instanceof Error &&
              reason.message === 'CAMERA_PERMISSION_DENIED'
              ? 'nutrition.smartLog.cameraPermissionDenied'
              : 'nutrition.smartLog.photoPickerUnavailable',
          ),
        );
      } else {
        setError(
          t(
            action === 'ANALYZE'
              ? 'smartLogging.mealScan.failed'
              : 'smartLogging.common.errorGeneric',
          ),
        );
      }
    } finally {
      lock.current = false;
      setJob(null);
    }
  };

  const pick = (source: MealPhotoSourceMode) =>
    run(source, async () => {
      // Keep native modules in the Metro bundle, but resolve them only on demand.
      const picker =
        onPickPhoto ??
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        (require('./mealPhoto') as typeof import('./mealPhoto')).pickMealPhoto;
      setPhoto(await picker(source));
    });

  const analyze = () =>
    run('ANALYZE', async () => {
      if (!photo || !configured) return;
      try {
        const result = await onAnalyzePhoto({
          image: {
            localUri: photo.uri,
            mimeType: photo.mimeType,
            byteSize: photo.byteSize,
          },
          diaryDate,
          mealSlotId,
          locale,
          keepExplicit: false,
        });
        if (result.providerStatus === 'CONFIG_REQUIRED') {
          setError(t('smartLogging.mealScan.configRequiredNotice'));
        } else if (result.providerStatus === 'OFFLINE') {
          setError(t('smartLogging.mealScan.offline'));
        } else if (result.providerStatus !== 'OK') {
          setError(t('smartLogging.mealScan.failed'));
        } else if (!result.items.length) {
          setError(t('smartLogging.mealScan.empty'));
        } else {
          setProposal(result);
        }
      } finally {
        // The service purges the image even if the request fails.
        setPhoto(null);
      }
    });

  const changePhoto = () => {
    setError(null);
    setPhoto(null);
    setProposal(null);
  };
  const notice =
    error ??
    (!configured && !proposal
      ? t('smartLogging.mealScan.accountRequired')
      : null);

  return (
    <View style={styles.page} testID="smart-log">
      <View style={styles.row}>
        <CircleAction
          icon="arrow-left"
          label={t('smartLogging.mealScan.back')}
          onPress={onCancel}
          disabled={busy}
        />
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: c.text }]}
        >
          {t('smartLogging.mealScan.title')}
        </Text>
        {proposal && (
          <CircleAction
            icon="refresh-cw"
            label={t('smartLogging.mealScan.change')}
            onPress={changePhoto}
            disabled={busy}
          />
        )}
      </View>
      {proposal ? (
        <MealReview
          locale={locale}
          proposal={proposal}
          mealSlots={mealSlots}
          mealSlotId={mealSlotId}
          saving={job === 'SAVE'}
          error={error}
          onConfirm={(payload) =>
            run('SAVE', async () => {
              await onConfirmLog(payload);
            })
          }
        />
      ) : (
        <>
          <PhotoFrame
            photo={photo}
            label={t('smartLogging.mealScan.preview')}
          />
          <Text style={[styles.description, { color: c.muted }]}>
            {t(
              photo
                ? 'smartLogging.mealScan.privacy'
                : 'smartLogging.mealScan.subtitle',
            )}
          </Text>
          {notice && (
            <Text
              accessibilityRole="alert"
              style={[styles.notice, { color: c.warning }]}
            >
              {notice}
            </Text>
          )}
          <View style={styles.actions}>
            {photo ? (
              <>
                <Action
                  title={t(
                    job === 'ANALYZE'
                      ? 'smartLogging.mealScan.analyzing'
                      : 'smartLogging.mealScan.scanButton',
                  )}
                  icon="arrow-right"
                  onPress={analyze}
                  disabled={busy || !configured}
                  loading={job === 'ANALYZE'}
                />
                <Action
                  secondary
                  title={t('smartLogging.mealScan.change')}
                  icon="refresh-cw"
                  onPress={changePhoto}
                  disabled={busy}
                />
              </>
            ) : (
              <>
                <Action
                  title={t('smartLogging.mealScan.camera')}
                  icon="camera"
                  onPress={() => pick('CAMERA')}
                  disabled={busy}
                  loading={job === 'CAMERA'}
                />
                <Action
                  secondary
                  title={t('smartLogging.mealScan.gallery')}
                  icon="photo"
                  onPress={() => pick('GALLERY')}
                  disabled={busy}
                  loading={job === 'GALLERY'}
                />
              </>
            )}
          </View>
        </>
      )}
    </View>
  );
}

function MealReview({
  locale,
  proposal,
  mealSlotId,
  mealSlots,
  saving,
  error,
  onConfirm,
}: Pick<MealScanViewProps, 'locale' | 'mealSlots' | 'mealSlotId'> & {
  proposal: MealScanProposalResult;
  error: string | null;
  saving: boolean;
  onConfirm: SmartLogActions['onConfirmLog'];
}) {
  const c = useTheme();
  const t = (key: SmartLoggingMessageKey, params?: Record<string, string>) =>
    tSmartLogging(locale, key, params);
  const [choosing, setChoosing] = useState(false);
  const [targetId, setTargetId] = useState(mealSlotId);
  const target = mealSlots.find((slot) => slot.id === targetId) ?? mealSlots[0];
  const decimal = (n: number) =>
    locale === 'fr' ? String(n).replace('.', ',') : String(n);
  const [rows, setRows] = useState(() =>
    proposal.items.map((item) => ({
      item,
      text: decimal(item.quantity),
      invalid: false,
    })),
  );

  const edit = (original: SmartLogReviewItem, text: string) => {
    const quantity = Number(text.trim().replace(',', '.'));
    let updated: SmartLogReviewItem | undefined;
    if (Number.isFinite(quantity) && quantity > 0) {
      try {
        updated = rescaleSmartLogItemQuantity(original, quantity);
      } catch {
        // An out-of-range quantity or estimated mass is not a valid serving.
      }
    }
    setRows((current) =>
      current.map((row) =>
        row.item.itemId === original.itemId
          ? { item: updated ?? row.item, text, invalid: !updated }
          : row,
      ),
    );
  };
  const toggle = (id: string) =>
    setRows((current) =>
      current.map((row) =>
        row.item.itemId === id
          ? { ...row, item: { ...row.item, selected: !row.item.selected } }
          : row,
      ),
    );
  const selected = rows.filter((row) => row.item.selected);
  const invalid = selected.some((row) => row.invalid);
  const total = nutrientsToNutrientValues(
    nutrientTotals(selected.map(({ item }) => item.nutrients)),
  );
  const disabled = !target || !selected.length || invalid || saving;
  const confirm = () => {
    if (!target || disabled) return;
    return onConfirm({
      proposal,
      diaryDate: proposal.diaryDate,
      mealSlotId: target.id,
      mealName: target.label,
      editedItems: selected.map(({ item }) => item),
      confirmed: true,
      requestId: proposal.proposalId + '-confirm',
    });
  };
  const energy = (kcal?: number) =>
    kcal === undefined
      ? t('smartLogging.mealScan.missingEnergy')
      : Math.round(kcal) + ' kcal';
  const macros = [
    [tNutrition(locale, 'nutrition.shortProtein'), total.proteinG, c.protein],
    [tNutrition(locale, 'nutrition.shortCarbs'), total.carbsG, c.carbs],
    [tNutrition(locale, 'nutrition.shortFat'), total.fatG, c.fat],
  ] as const;

  return (
    <View style={styles.review}>
      <View style={[panel(c), styles.total]}>
        <View style={styles.energyRow}>
          <Text style={{ color: c.muted }}>
            {t('smartLogging.mealScan.estimate')}
          </Text>
          <Text style={[styles.kcal, { color: c.text }]}>
            {invalid ? '—' : energy(selected.length ? total.calories : 0)}
          </Text>
        </View>
        <View style={styles.macros}>
          {macros.map(([label, amount, color]) => (
            <View key={label} style={styles.macro}>
              <View style={[styles.dot, { backgroundColor: color }]} />
              <Text style={{ color: c.muted }}>
                {label}{' '}
                {amount === undefined || invalid
                  ? '—'
                  : decimal(Math.round(amount * 10) / 10) + ' g'}
              </Text>
            </View>
          ))}
        </View>
      </View>
      <View style={{ gap: 4 }}>
        <Text style={[styles.label, { color: c.text }]}>
          {t('smartLogging.mealScan.review')}
        </Text>
        <Text style={{ color: c.muted }}>
          {t('smartLogging.mealScan.hint')}
        </Text>
      </View>
      <View style={[panel(c), styles.items]}>
        {rows.map(({ item, text, invalid: bad }, i) => {
          const { itemId, foodName, selected: included } = item;
          const params = { name: foodName };
          const needsCheck =
            item.confidenceLabel === 'LOW' && !item.editedByUser;
          return (
            <View
              key={itemId}
              style={[
                styles.food,
                i > 0 && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: c.border,
                },
              ]}
            >
              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel={t(
                  included
                    ? 'smartLogging.common.excludeItem'
                    : 'smartLogging.common.includeItem',
                  params,
                )}
                accessibilityState={{ checked: included }}
                disabled={saving}
                onPress={() => toggle(itemId)}
                style={styles.toggle}
              >
                <View
                  style={[
                    styles.check,
                    {
                      backgroundColor: included ? c.primary : c.raised,
                      borderColor: included ? c.primary : c.edge,
                    },
                  ]}
                >
                  {included && (
                    <Icon name="check" size={15} color={c.onPrimary} />
                  )}
                </View>
                <View style={styles.name}>
                  <Text
                    style={[
                      styles.foodName,
                      { color: included ? c.text : c.muted },
                    ]}
                  >
                    {foodName}
                  </Text>
                  {included && (
                    <Text
                      style={{ color: bad ? c.danger : c.muted, fontSize: 13 }}
                    >
                      {bad
                        ? t('smartLogging.mealScan.invalidQuantity')
                        : energy(item.nutrients.energy_kcal?.value)}
                    </Text>
                  )}
                  {included && needsCheck && (
                    <Text style={{ color: c.warning, fontSize: 12 }}>
                      {t('smartLogging.mealScan.lowConfidence')}
                    </Text>
                  )}
                </View>
              </Pressable>
              {included && (
                <View
                  style={[
                    inset(c),
                    styles.portion,
                    bad && { borderColor: c.danger, borderWidth: 1 },
                  ]}
                >
                  <TextInput
                    accessibilityLabel={t(
                      'smartLogging.common.quantityForItem',
                      params,
                    )}
                    editable={!saving}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    selectTextOnFocus
                    value={text}
                    onChangeText={(value) => edit(proposal.items[i]!, value)}
                    style={[styles.input, { color: c.text }]}
                  />
                  <Text style={{ color: c.muted, fontSize: 13, flexShrink: 1 }}>
                    {item.unit}
                  </Text>
                </View>
              )}
            </View>
          );
        })}
      </View>
      {target ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('smartLogging.mealScan.choose')}
          accessibilityValue={{ text: target.label }}
          onPress={() => setChoosing(true)}
          disabled={saving}
          style={({ pressed }) => [
            panel(c),
            styles.row,
            styles.destination,
            { opacity: pressed ? 0.75 : 1 },
          ]}
        >
          <Icon name={mealIcon(target.key)} color={c.accent} size={22} />
          <View style={styles.name}>
            <Text style={{ color: c.muted, fontSize: 13 }}>
              {t('smartLogging.mealScan.target')}
            </Text>
            <Text style={[styles.label, { color: c.text }]}>
              {target.label}
            </Text>
          </View>
          <Icon name="chevron-down" color={c.accent} size={20} />
        </Pressable>
      ) : (
        <Text style={{ color: c.warning }}>
          {t('smartLogging.mealScan.noMeal')}
        </Text>
      )}
      <Sheet
        visible={choosing}
        title={t('smartLogging.mealScan.choose')}
        onClose={() => setChoosing(false)}
      >
        <Group>
          {mealSlots.map((slot) => (
            <MenuRow
              key={slot.id}
              label={slot.label}
              icon={mealIcon(slot.key)}
              selected={slot.id === target?.id}
              onPress={() => {
                setTargetId(slot.id);
                setChoosing(false);
              }}
            />
          ))}
        </Group>
      </Sheet>
      {error && (
        <Text accessibilityRole="alert" style={{ color: c.danger }}>
          {error}
        </Text>
      )}
      <Action
        icon="plus"
        title={t(
          saving ? 'smartLogging.mealScan.saving' : 'smartLogging.mealScan.add',
        )}
        onPress={confirm}
        disabled={disabled}
        loading={saving}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { flex: 1, fontSize: 26, fontWeight: '800', letterSpacing: -1 },
  frame: {
    overflow: 'hidden',
    borderRadius: radius.lg,
    backgroundColor: '#061A2A',
    aspectRatio: frameRatio,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  preview: { borderRadius: radius.lg },
  example: { height: '100%', aspectRatio: undefined },
  finder: { position: 'absolute', top: 18, left: 18, right: 18, bottom: 18 },
  corner: {
    position: 'absolute',
    width: 27,
    height: 27,
    borderColor: '#BDF9FF',
  },
  topLeft: {
    top: 0,
    left: 0,
    borderTopLeftRadius: 12,
    borderTopWidth: 2,
    borderLeftWidth: 2,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopRightRadius: 12,
    borderTopWidth: 2,
    borderRightWidth: 2,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomLeftRadius: 12,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomRightRadius: 12,
    borderBottomWidth: 2,
    borderRightWidth: 2,
  },
  description: {
    textAlign: 'center',
    fontSize: 15,
    lineHeight: 21,
    alignSelf: 'center',
    maxWidth: 330,
  },
  notice: { textAlign: 'center', fontSize: typography.caption, lineHeight: 20 },
  actions: { gap: 10 },
  action: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 54,
    padding: 12,
    borderRadius: radius.lg,
  },
  label: { fontSize: typography.body, fontWeight: '700', letterSpacing: -0.3 },
  review: { gap: 12 },
  energyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 8,
  },
  total: { gap: 4, padding: 14 },
  kcal: { fontSize: 28, fontWeight: '800', letterSpacing: -1 },
  macros: { flexDirection: 'row', gap: 14, flexWrap: 'wrap', marginTop: 4 },
  macro: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  items: { paddingHorizontal: spacing.md },
  food: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 7,
  },
  toggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 44,
  },
  check: {
    width: 23,
    height: 23,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
  },
  name: { flex: 1, gap: 2 },
  foodName: { fontSize: 15, fontWeight: '700' },
  portion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    maxWidth: '44%',
  },
  input: {
    minWidth: 46,
    minHeight: 44,
    fontSize: 16,
    textAlign: 'center',
    padding: 0,
    fontFamily: fontFace('700'),
  },
  destination: { paddingVertical: 12, paddingHorizontal: 16 },
});
