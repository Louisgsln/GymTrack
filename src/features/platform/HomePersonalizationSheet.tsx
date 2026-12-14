import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import { tPlatform, type PlatformMessageKey } from '../../i18n/platform';
import type { HomePreferencesPatch } from '../../services/personalization';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  activeHomeCardOrder,
  createDefaultHomePreferencesValues,
  type ActiveHomeCardId,
  type HomeCardId,
  type HomePreferences,
} from '../../types/ecosystemPlatform';

export interface HomePersonalizationSheetProps {
  locale: 'fr' | 'en';
  visible: boolean;
  preferences: HomePreferences;
  /** When true (rendered inside `<Sheet>`), omits the duplicate inner header and Close button. */
  embeddedInSheet?: boolean;
  onSave(patch: HomePreferencesPatch): Promise<void> | void;
  onClose(): void;
}

const CARD_LABEL_KEYS: Record<ActiveHomeCardId, PlatformMessageKey> = {
  TRAINING: 'platform.homePrefs.card.TRAINING',
  NUTRITION: 'platform.homePrefs.card.NUTRITION',
  HYDRATION: 'platform.homePrefs.card.HYDRATION',
  ACTIVITY: 'platform.homePrefs.card.ACTIVITY',
  FASTING: 'platform.homePrefs.card.FASTING',
  PROGRESS: 'platform.homePrefs.card.PROGRESS',
};

export function HomePersonalizationSheet({
  locale,
  visible,
  preferences,
  embeddedInSheet = false,
  onSave,
  onClose,
}: HomePersonalizationSheetProps) {
  const theme = useTheme();
  const t = (
    key: PlatformMessageKey,
    params?: Record<string, string | number>,
  ) => tPlatform(locale, key, params);

  const [cardOrder, setCardOrder] = useState<ActiveHomeCardId[]>(() =>
    activeHomeCardOrder(preferences.cardOrder),
  );
  const [hiddenCards, setHiddenCards] = useState<HomeCardId[]>(() =>
    preferences.hiddenCards.filter((id) => id !== 'STREAKS'),
  );
  const [compactMode, setCompactMode] = useState<boolean>(
    preferences.compactMode,
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [prevVisible, setPrevVisible] = useState(visible);
  const [prevPreferences, setPrevPreferences] = useState(preferences);

  if (visible !== prevVisible || preferences !== prevPreferences) {
    setPrevVisible(visible);
    setPrevPreferences(preferences);
    setCardOrder(activeHomeCardOrder(preferences.cardOrder));
    setHiddenCards(preferences.hiddenCards.filter((id) => id !== 'STREAKS'));
    setCompactMode(preferences.compactMode);
    setSaveError(null);
  }

  if (!visible) {
    return null;
  }

  const handleClose = () => {
    setCardOrder(activeHomeCardOrder(preferences.cardOrder));
    setHiddenCards(preferences.hiddenCards.filter((id) => id !== 'STREAKS'));
    setCompactMode(preferences.compactMode);
    setSaveError(null);
    onClose();
  };

  const moveCard = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= cardOrder.length) return;
    const next = [...cardOrder];
    const current = next[index];
    const target = next[targetIndex];
    if (!current || !target) return;
    next[index] = target;
    next[targetIndex] = current;
    setCardOrder(next);
  };

  const toggleCardVisibility = (id: HomeCardId) => {
    setHiddenCards((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleReset = () => {
    const defaults = createDefaultHomePreferencesValues();
    setCardOrder(activeHomeCardOrder(defaults.cardOrder));
    setHiddenCards([...defaults.hiddenCards]);
    setCompactMode(defaults.compactMode);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaveError(null);
    setSaving(true);
    try {
      await onSave({
        cardOrder,
        hiddenCards,
        compactMode,
      });
    } catch {
      setSaveError(t('platform.homePrefs.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const content = (
    <>
      {!embeddedInSheet ? (
        <Row>
          <Label large>{t('platform.homePrefs.title')}</Label>
          <Button
            title={t('platform.homePrefs.close')}
            secondary
            onPress={handleClose}
          />
        </Row>
      ) : null}

      <Label muted>{t('platform.homePrefs.subtitle')}</Label>

      <View style={styles.section}>
        <Label>{t('platform.homePrefs.cardsSection')}</Label>
        {cardOrder.map((cardId, index) => {
          const cardLabel = t(CARD_LABEL_KEYS[cardId]);
          const isHidden = hiddenCards.includes(cardId);
          return (
            <View
              key={cardId}
              style={[
                styles.cardRow,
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
                {cardLabel} —{' '}
                {isHidden
                  ? t('platform.homePrefs.hiddenBadge')
                  : t('platform.homePrefs.visibleBadge')}
              </Text>
              <Row>
                <Pressable
                  testID={`home-card-up-${cardId}`}
                  accessibilityRole="button"
                  accessibilityLabel={t('platform.homePrefs.moveUp', {
                    card: cardLabel,
                  })}
                  accessibilityState={{ disabled: index === 0 }}
                  disabled={index === 0}
                  onPress={() => moveCard(index, -1)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    {
                      backgroundColor: theme.surface,
                      opacity: index === 0 ? 0.45 : pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.actionBtnText, { color: theme.text }]}>
                    {t('platform.homePrefs.moveUpShort')}
                  </Text>
                </Pressable>
                <Pressable
                  testID={`home-card-down-${cardId}`}
                  accessibilityRole="button"
                  accessibilityLabel={t('platform.homePrefs.moveDown', {
                    card: cardLabel,
                  })}
                  accessibilityState={{
                    disabled: index === cardOrder.length - 1,
                  }}
                  disabled={index === cardOrder.length - 1}
                  onPress={() => moveCard(index, 1)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    {
                      backgroundColor: theme.surface,
                      opacity:
                        index === cardOrder.length - 1
                          ? 0.45
                          : pressed
                            ? 0.7
                            : 1,
                    },
                  ]}
                >
                  <Text style={[styles.actionBtnText, { color: theme.text }]}>
                    {t('platform.homePrefs.moveDownShort')}
                  </Text>
                </Pressable>
                <Pressable
                  testID={`home-card-toggle-${cardId}`}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isHidden
                      ? t('platform.homePrefs.showCard', { card: cardLabel })
                      : t('platform.homePrefs.hideCard', { card: cardLabel })
                  }
                  accessibilityState={{ selected: !isHidden }}
                  onPress={() => toggleCardVisibility(cardId)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    {
                      backgroundColor: !isHidden ? theme.soft : theme.surface,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: !isHidden ? theme.accent : theme.text },
                    ]}
                  >
                    {isHidden
                      ? t('platform.homePrefs.showShort')
                      : t('platform.homePrefs.hideShort')}
                  </Text>
                </Pressable>
              </Row>
            </View>
          );
        })}
      </View>

      <Button
        title={
          compactMode
            ? t('platform.homePrefs.compactOn')
            : t('platform.homePrefs.compactOff')
        }
        secondary={!compactMode}
        selected={compactMode}
        onPress={() => setCompactMode((prev) => !prev)}
      />

      {saveError ? (
        <Text
          accessibilityRole="alert"
          style={[styles.errorText, { color: theme.danger }]}
        >
          {saveError}
        </Text>
      ) : null}

      <Row>
        <Button
          title={t('platform.homePrefs.resetDefaults')}
          secondary
          onPress={handleReset}
        />
        <Button
          title={t('platform.homePrefs.save')}
          disabled={saving}
          onPress={() => {
            void handleSave();
          }}
        />
      </Row>
    </>
  );

  if (embeddedInSheet) {
    return <View style={styles.embeddedContainer}>{content}</View>;
  }
  return <Card>{content}</Card>;
}

const styles = StyleSheet.create({
  embeddedContainer: {
    gap: spacing.sm,
  },
  section: {
    gap: spacing.sm,
  },
  cardRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  actionBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 14,
    justifyContent: 'center',
  },
  actionBtnText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
