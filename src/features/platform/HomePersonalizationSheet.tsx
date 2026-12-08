import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import { tPlatform, type PlatformMessageKey } from '../../i18n/platform';
import type { HomePreferencesPatch } from '../../services/personalization';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  createDefaultHomePreferencesValues,
  HOME_CARD_IDS,
  type HomeCardId,
  type HomePreferences,
} from '../../types/ecosystemPlatform';

export interface HomePersonalizationSheetProps {
  locale: 'fr' | 'en';
  visible: boolean;
  preferences: HomePreferences;
  onSave(patch: HomePreferencesPatch): Promise<void> | void;
  onClose(): void;
}

const CARD_LABEL_KEYS: Record<HomeCardId, PlatformMessageKey> = {
  TRAINING: 'platform.homePrefs.card.TRAINING',
  NUTRITION: 'platform.homePrefs.card.NUTRITION',
  HYDRATION: 'platform.homePrefs.card.HYDRATION',
  ACTIVITY: 'platform.homePrefs.card.ACTIVITY',
  FASTING: 'platform.homePrefs.card.FASTING',
  STREAKS: 'platform.homePrefs.card.STREAKS',
  PROGRESS: 'platform.homePrefs.card.PROGRESS',
};

function ensureFullOrder(order: readonly HomeCardId[]): HomeCardId[] {
  const seen = new Set<HomeCardId>();
  const result: HomeCardId[] = [];
  for (const id of order) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  for (const id of HOME_CARD_IDS) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

export function HomePersonalizationSheet({
  locale,
  visible,
  preferences,
  onSave,
  onClose,
}: HomePersonalizationSheetProps) {
  const theme = useTheme();
  const t = (
    key: PlatformMessageKey,
    params?: Record<string, string | number>,
  ) => tPlatform(locale, key, params);

  const [cardOrder, setCardOrder] = useState<HomeCardId[]>(() =>
    ensureFullOrder(preferences.cardOrder),
  );
  const [hiddenCards, setHiddenCards] = useState<HomeCardId[]>(() => [
    ...preferences.hiddenCards,
  ]);
  const [compactMode, setCompactMode] = useState<boolean>(
    preferences.compactMode,
  );
  const [saving, setSaving] = useState(false);

  if (!visible) {
    return null;
  }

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
    setCardOrder([...defaults.cardOrder]);
    setHiddenCards([...defaults.hiddenCards]);
    setCompactMode(defaults.compactMode);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave({
        cardOrder,
        hiddenCards,
        compactMode,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <Row>
        <Label large>{t('platform.homePrefs.title')}</Label>
        <Button
          title={t('platform.homePrefs.close')}
          secondary
          onPress={onClose}
        />
      </Row>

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
                <Button
                  title={t('platform.homePrefs.moveUp', { card: cardLabel })}
                  secondary
                  disabled={index === 0}
                  onPress={() => moveCard(index, -1)}
                />
                <Button
                  title={t('platform.homePrefs.moveDown', { card: cardLabel })}
                  secondary
                  disabled={index === cardOrder.length - 1}
                  onPress={() => moveCard(index, 1)}
                />
                <Button
                  title={
                    isHidden
                      ? t('platform.homePrefs.showCard', { card: cardLabel })
                      : t('platform.homePrefs.hideCard', { card: cardLabel })
                  }
                  secondary
                  selected={!isHidden}
                  onPress={() => toggleCardVisibility(cardId)}
                />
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
    </Card>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.sm,
  },
  cardRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
});
