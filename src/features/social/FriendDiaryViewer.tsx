import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Card, Label, Row } from '../../components/ui';
import {
  tSocialSharing,
  type SocialSharingMessageKey,
} from '../../i18n/socialSharing';
import type {
  SharedDiaryMealGroup,
  SharedDiaryView,
} from '../../services/diarySharing';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export type FriendDiaryErrorCode =
  | 'USER_BLOCKED'
  | 'SOCIAL_PRIVACY_DENIED'
  | 'DIARY_SHARE_REVOKED'
  | 'SHARE_LINK_EXPIRED';

export interface FriendDiaryViewerProps {
  locale: 'fr' | 'en';
  friendDisplayName: string;
  sharedDiary: SharedDiaryView | null;
  errorCode?: FriendDiaryErrorCode | null;
  targetDate: string;
  isCopying?: boolean;
  onCopyMeal(mealGroup: SharedDiaryMealGroup): Promise<void> | void;
}

const ERROR_KEY_MAP: Record<FriendDiaryErrorCode, SocialSharingMessageKey> = {
  USER_BLOCKED: 'socialSharing.viewer.error.USER_BLOCKED',
  SOCIAL_PRIVACY_DENIED: 'socialSharing.viewer.error.SOCIAL_PRIVACY_DENIED',
  DIARY_SHARE_REVOKED: 'socialSharing.viewer.error.DIARY_SHARE_REVOKED',
  SHARE_LINK_EXPIRED: 'socialSharing.viewer.error.SHARE_LINK_EXPIRED',
};

export function FriendDiaryViewer({
  locale,
  friendDisplayName,
  sharedDiary,
  errorCode,
  targetDate,
  isCopying = false,
  onCopyMeal,
}: FriendDiaryViewerProps) {
  const theme = useTheme();
  const t = (
    key: SocialSharingMessageKey,
    params?: Record<string, string | number>,
  ) => tSocialSharing(locale, key, params);

  const [copyingMealKey, setCopyingMealKey] = useState<string | null>(null);
  const [copiedMealKeys, setCopiedMealKeys] = useState<Record<string, boolean>>(
    {},
  );
  const [copyError, setCopyError] = useState<string | null>(null);

  const handleCopyMeal = async (group: SharedDiaryMealGroup, key: string) => {
    if (isCopying || copyingMealKey !== null) return;
    setCopyError(null);
    setCopyingMealKey(key);
    try {
      await onCopyMeal(group);
      setCopiedMealKeys((prev) => ({ ...prev, [key]: true }));
    } catch {
      setCopyError(t('socialSharing.viewer.copyError'));
    } finally {
      setCopyingMealKey(null);
    }
  };

  if (errorCode) {
    return (
      <Card>
        <Label large>
          {t('socialSharing.viewer.title', { name: friendDisplayName })}
        </Label>
        <Text style={{ color: theme.danger, fontSize: typography.body }}>
          {t(ERROR_KEY_MAP[errorCode])}
        </Text>
      </Card>
    );
  }

  if (!sharedDiary) {
    return (
      <Card>
        <Label large>
          {t('socialSharing.viewer.title', { name: friendDisplayName })}
        </Label>
        <Label muted>
          {t('socialSharing.viewer.error.SOCIAL_PRIVACY_DENIED')}
        </Label>
      </Card>
    );
  }

  return (
    <View style={styles.container}>
      <Card>
        <Label large>
          {t('socialSharing.viewer.title', { name: friendDisplayName })}
        </Label>
        <Label muted>
          {t('socialSharing.viewer.dateLabel', { date: sharedDiary.diaryDate })}
        </Label>
        <Label muted>{t('socialSharing.viewer.privacyNotice')}</Label>

        <Row>
          {sharedDiary.sharedFields.calories &&
          sharedDiary.totalCalories !== undefined ? (
            <View
              style={[
                styles.statPill,
                { backgroundColor: theme.raised, borderColor: theme.border },
              ]}
            >
              <Text
                style={{
                  color: theme.text,
                  fontSize: typography.body,
                  fontWeight: '600',
                }}
              >
                {t('socialSharing.viewer.calories', {
                  value: sharedDiary.totalCalories,
                })}
              </Text>
            </View>
          ) : null}

          {sharedDiary.sharedFields.macros && sharedDiary.macros ? (
            <View
              style={[
                styles.statPill,
                { backgroundColor: theme.raised, borderColor: theme.border },
              ]}
            >
              <Text
                style={{
                  color: theme.text,
                  fontSize: typography.caption,
                  fontWeight: '600',
                }}
              >
                {t('socialSharing.viewer.macros', {
                  protein: sharedDiary.macros.proteinG,
                  carbs: sharedDiary.macros.carbsG,
                  fat: sharedDiary.macros.fatG,
                })}
              </Text>
            </View>
          ) : null}

          {sharedDiary.sharedFields.water &&
          sharedDiary.waterMl !== undefined ? (
            <View
              style={[
                styles.statPill,
                { backgroundColor: theme.raised, borderColor: theme.border },
              ]}
            >
              <Text
                style={{
                  color: theme.text,
                  fontSize: typography.caption,
                  fontWeight: '600',
                }}
              >
                {t('socialSharing.viewer.water', {
                  value: sharedDiary.waterMl,
                })}
              </Text>
            </View>
          ) : null}
        </Row>
      </Card>

      <Card>
        <Label large>{t('socialSharing.viewer.mealsTitle')}</Label>
        {copyError ? (
          <Text
            accessibilityRole="alert"
            style={{
              color: theme.danger,
              fontSize: typography.caption,
              fontWeight: '600',
            }}
          >
            {copyError}
          </Text>
        ) : null}
        {!sharedDiary.sharedFields.foods ? (
          <Label muted>{t('socialSharing.viewer.foodsHidden')}</Label>
        ) : !sharedDiary.meals || sharedDiary.meals.length === 0 ? (
          <Label muted>{t('socialSharing.viewer.emptyMeals')}</Label>
        ) : (
          sharedDiary.meals.map((group) => {
            const mealKey = `${group.mealSlotId ?? ''}::${group.meal}`;
            const busyThis = isCopying || copyingMealKey === mealKey;
            const copied = Boolean(copiedMealKeys[mealKey]);
            return (
              <View
                key={mealKey}
                style={[
                  styles.mealCard,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.background,
                  },
                ]}
              >
                <Text
                  style={{
                    color: theme.text,
                    fontSize: typography.body,
                    fontWeight: '700',
                  }}
                >
                  {group.meal}
                </Text>

                {group.entries.map((item) => (
                  <View key={item.id} style={styles.foodRow}>
                    <Text
                      style={{ color: theme.text, fontSize: typography.body }}
                    >
                      {item.foodBrand
                        ? `${item.name} (${item.foodBrand})`
                        : item.name}
                    </Text>
                    <Text
                      style={{
                        color: theme.muted,
                        fontSize: typography.caption,
                      }}
                    >
                      {[
                        item.grams !== null ? `${item.grams} g` : null,
                        item.calories !== undefined
                          ? `${item.calories} kcal`
                          : null,
                        item.macros
                          ? t('socialSharing.viewer.macros', {
                              protein: item.macros.proteinG,
                              carbs: item.macros.carbsG,
                              fat: item.macros.fatG,
                            })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                ))}

                {copied ? (
                  <Text
                    style={{
                      color: theme.accent,
                      fontSize: typography.caption,
                      fontWeight: '600',
                    }}
                  >
                    {`${t('socialSharing.viewer.copiedMeal')} (${targetDate})`}
                  </Text>
                ) : null}

                <Pressable
                  testID={`copy-meal-${group.meal}`}
                  accessibilityRole="button"
                  accessibilityLabel={
                    busyThis
                      ? t('socialSharing.viewer.copying')
                      : `${t('socialSharing.viewer.copyMeal')}: ${group.meal}`
                  }
                  accessibilityState={{ disabled: busyThis }}
                  disabled={busyThis}
                  onPress={() => {
                    void handleCopyMeal(group, mealKey);
                  }}
                  style={({ pressed }) => [
                    styles.copyBtn,
                    {
                      backgroundColor: theme.accent,
                      opacity: busyThis ? 0.45 : pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: theme.accentText,
                      fontSize: 15,
                      fontWeight: '600',
                      textAlign: 'center',
                    }}
                  >
                    {busyThis
                      ? t('socialSharing.viewer.copying')
                      : t('socialSharing.viewer.copyMeal')}
                  </Text>
                </Pressable>
              </View>
            );
          })
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  statPill: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  mealCard: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  foodRow: {
    gap: spacing.xs,
  },
  copyBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    justifyContent: 'center',
  },
});
