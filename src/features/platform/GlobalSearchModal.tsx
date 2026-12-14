import { EmptyArtwork } from '../../components/EmptyArtwork';
import { SkeletonCard } from '../../components/Skeleton';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tPlatform, type PlatformMessageKey } from '../../i18n/platform';
import {
  createDebouncedAbortableSearch,
  type GlobalSearchDomain,
  type GlobalSearchResultGroup,
  type GlobalSearchResultItem,
  type SearchEngineProvider,
} from '../../services/globalSearch';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { SearchHistoryRecord } from '../../types/ecosystemPlatform';

export interface GlobalSearchModalProps {
  locale: 'fr' | 'en';
  visible: boolean;
  provider: SearchEngineProvider;
  recentQueries?: readonly SearchHistoryRecord[];
  debounceMs?: number;
  domains?: readonly GlobalSearchDomain[];
  /** When true (rendered inside `<Sheet>`), omits the duplicate inner header and Close button. */
  embeddedInSheet?: boolean;
  onRecordHistory?(query: string): Promise<void> | void;
  onClearHistory?(): Promise<void> | void;
  onSelectResult(item: GlobalSearchResultItem): void;
  onClose(): void;
}

const DOMAIN_LABEL_KEYS: Record<GlobalSearchDomain, PlatformMessageKey> = {
  EXERCISES: 'platform.search.domain.EXERCISES',
  ROUTINES: 'platform.search.domain.ROUTINES',
  WORKOUTS: 'platform.search.domain.WORKOUTS',
  FOODS: 'platform.search.domain.FOODS',
  RECIPES: 'platform.search.domain.RECIPES',
  SAVED_MEALS: 'platform.search.domain.SAVED_MEALS',
  MEAL_PLANS: 'platform.search.domain.MEAL_PLANS',
};

export function GlobalSearchModal({
  locale,
  visible,
  provider,
  recentQueries = [],
  debounceMs = 200,
  domains,
  embeddedInSheet = false,
  onRecordHistory,
  onClearHistory,
  onSelectResult,
  onClose,
}: GlobalSearchModalProps) {
  const theme = useTheme();
  const t = (
    key: PlatformMessageKey,
    params?: Record<string, string | number>,
  ) => tPlatform(locale, key, params);

  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState<GlobalSearchResultGroup[]>([]);
  const [searching, setSearching] = useState(false);
  const [prevVisible, setPrevVisible] = useState(visible);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (!visible) {
      setQuery('');
      setGroups([]);
      setSearching(false);
    }
  }

  const debounced = useMemo(
    () =>
      createDebouncedAbortableSearch<
        {
          text: string;
          engine: SearchEngineProvider;
          scopeDomains?: readonly GlobalSearchDomain[];
          searchLocale: 'fr' | 'en';
        },
        GlobalSearchResultGroup[]
      >(
        ({ text, engine, scopeDomains, searchLocale }, signal) =>
          engine.search({
            query: text,
            domains: scopeDomains,
            locale: searchLocale,
            signal,
          }),
        debounceMs,
      ),
    [debounceMs],
  );

  useEffect(() => {
    if (!visible) {
      debounced.cancel();
    }
    return () => {
      debounced.cancel();
    };
  }, [debounced, visible]);

  if (!visible) {
    return null;
  }

  const runSearch = async (text: string) => {
    setQuery(text);
    const trimmed = text.trim();
    if (!trimmed) {
      debounced.cancel();
      setSearching(false);
      setGroups([]);
      return;
    }

    setSearching(true);
    try {
      const outcome = await debounced.search({
        text: trimmed,
        engine: provider,
        scopeDomains: domains,
        searchLocale: locale,
      });
      if (!outcome.aborted) {
        setGroups(outcome.data);
        setSearching(false);
      }
    } catch {
      setSearching(false);
    }
  };

  const handleSelectItem = async (item: GlobalSearchResultItem) => {
    const trimmed = query.trim();
    if (trimmed && onRecordHistory) {
      await onRecordHistory(trimmed);
    }
    onSelectResult(item);
  };

  const handleClose = () => {
    debounced.cancel();
    setQuery('');
    setGroups([]);
    setSearching(false);
    onClose();
  };

  const totalResults = groups.reduce((sum, g) => sum + g.items.length, 0);

  const content = (
    <>
      {!embeddedInSheet ? (
        <Row>
          <Label large>{t('platform.search.title')}</Label>
          <Button
            title={t('platform.search.close')}
            secondary
            onPress={handleClose}
          />
        </Row>
      ) : null}

      <Field
        label={t('platform.search.inputLabel')}
        placeholder={t('platform.search.placeholder')}
        value={query}
        onChangeText={(text) => {
          void runSearch(text);
        }}
      />

      {query.trim().length === 0 ? (
        <View style={styles.section}>
          {recentQueries.length > 0 ? (
            <>
              <Row>
                <Label muted>{t('platform.search.recentTitle')}</Label>
                {onClearHistory ? (
                  <Button
                    title={t('platform.search.clearHistory')}
                    secondary
                    onPress={() => {
                      void onClearHistory();
                    }}
                  />
                ) : null}
              </Row>
              <Row>
                {recentQueries.map((entry) => (
                  <Pressable
                    key={entry.id}
                    testID={`global-search-chip-${entry.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={entry.query}
                    onPress={() => {
                      void runSearch(entry.query);
                    }}
                    style={({ pressed }) => [
                      styles.chip,
                      {
                        backgroundColor: theme.raised,
                        borderColor: theme.border,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: theme.text,
                        fontSize: typography.caption,
                      }}
                    >
                      {entry.query}
                    </Text>
                  </Pressable>
                ))}
              </Row>
            </>
          ) : (
            <EmptyArtwork kind="search">
              <Label muted>{t('platform.search.emptyPrompt')}</Label>
            </EmptyArtwork>
          )}
        </View>
      ) : searching ? (
        <View style={styles.section}>
          <Label muted>{t('platform.search.searching')}</Label>
          <SkeletonCard
            lines={2}
            showHeader={false}
            compact
            testID="global-search-skeleton"
          />
        </View>
      ) : groups.length === 0 ? (
        <Label muted>
          {t('platform.search.noResults', { query: query.trim() })}
        </Label>
      ) : (
        <View style={styles.section}>
          <Label muted>
            {t('platform.search.resultCount', { count: totalResults })}
          </Label>
          {groups.map((group) => (
            <View key={group.domain} style={styles.group}>
              <Text style={[styles.groupTitle, { color: theme.muted }]}>
                {t(DOMAIN_LABEL_KEYS[group.domain])} ({group.totalCount})
              </Text>
              {group.items.map((item) => (
                <Pressable
                  key={`${item.domain}:${item.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={item.title}
                  onPress={() => {
                    void handleSelectItem(item);
                  }}
                  style={({ pressed }) => [
                    styles.resultRow,
                    {
                      backgroundColor: theme.raised,
                      borderColor: theme.border,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: theme.text,
                      fontSize: typography.body,
                      fontWeight: '600',
                    }}
                  >
                    {item.title}
                  </Text>
                  {item.subtitle ? (
                    <Text
                      style={{
                        color: theme.muted,
                        fontSize: typography.caption,
                      }}
                    >
                      {item.subtitle}
                    </Text>
                  ) : null}
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      )}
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
  group: {
    gap: spacing.xs,
  },
  groupTitle: {
    fontSize: typography.caption,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
  },
  resultRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
    gap: spacing.xs,
  },
});
