import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Label } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
import { inset } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { fontFace } from '../../theme/typography';
import { muscles as muscleTaxonomy, taxonomyLabel } from '../training/taxonomy';
import figures from './anatomy.json';
import type { MuscleRole, MuscleRow } from './muscles';

type ChipView = 'active' | 'front' | 'back';

type MuscleMapProps = {
  rows: MuscleRow[];
  role: MuscleRole;
  locale: 'fr' | 'en';
  selectedMuscle?: string | null;
  onSelect: (muscle: string) => void;
  onClear?: () => void;
};

const MuscleMapContent = memo(function MuscleMapContent({
  rows,
  role,
  locale,
  selectedMuscle: controlledSelected,
  onSelect,
  onClear,
}: MuscleMapProps) {
  const c = useTheme();
  const t = useTranslation();
  const [internalSelected, setInternalSelected] = useState<string | null>(null);
  const [chipView, setChipView] = useState<ChipView>('active');
  const selected =
    controlledSelected !== undefined ? controlledSelected : internalSelected;

  const counts = useMemo(
    () => new Map(rows.map((row) => [row.muscle, row[role].sets])),
    [rows, role],
  );
  const maximum = Math.max(1, ...counts.values());

  const activeIds = useMemo(
    () =>
      rows
        .filter((row) => row[role].sets > 0)
        .sort(
          (a, b) =>
            b[role].sets - a[role].sets ||
            taxonomyLabel(muscleTaxonomy, a.muscle, locale).localeCompare(
              taxonomyLabel(muscleTaxonomy, b.muscle, locale),
              locale,
            ),
        )
        .map((row) => row.muscle),
    [rows, role, locale],
  );

  const effectiveView: ChipView =
    chipView === 'active' && activeIds.length === 0 ? 'front' : chipView;

  const chipIds = useMemo(() => {
    if (effectiveView === 'active') return activeIds;
    return figures[effectiveView].muscles.map((m) => m.id);
  }, [effectiveView, activeIds]);

  const handleSelect = (muscleId: string) => {
    if (selected === muscleId) {
      setInternalSelected(null);
      if (onClear) onClear();
      else onSelect('');
      return;
    }
    setInternalSelected(muscleId);
    onSelect(muscleId);
  };

  const handleClear = () => {
    setInternalSelected(null);
    if (onClear) onClear();
    else onSelect('');
  };

  const faceSummary = (face: 'front' | 'back') => {
    const faceTitle = t(face === 'front' ? 'muscleMapFront' : 'muscleMapBack');
    const worked = figures[face].muscles
      .map((m) => ({
        id: m.id,
        count: counts.get(m.id) ?? 0,
      }))
      .filter((entry) => entry.count > 0)
      .map(
        (entry) =>
          `${taxonomyLabel(muscleTaxonomy, entry.id, locale)} (${entry.count})`,
      );
    return `${faceTitle} · ${worked.length > 0 ? worked.join(', ') : t('muscleMapNoActive')}`;
  };

  const tabs: { key: ChipView; label: string }[] = [
    ...(activeIds.length > 0
      ? [{ key: 'active' as const, label: t('muscleMapActive') }]
      : []),
    { key: 'front', label: t('muscleMapFront') },
    { key: 'back', label: t('muscleMapBack') },
  ];

  return (
    <View style={[inset(c), styles.container]}>
      <View style={styles.figuresRow}>
        {(['front', 'back'] as const).map((face) => (
          <View key={face} style={styles.figureColumn}>
            <Svg
              testID={`muscle-map-svg-${face}`}
              viewBox="0 0 118 236"
              width={104}
              height={208}
              accessible
              accessibilityLabel={faceSummary(face)}
            >
              <Path
                d={figures[face].outline}
                fill={c.surface}
                stroke={c.border}
              />
              {figures[face].muscles.map((muscle) => {
                const count = counts.get(muscle.id) ?? 0;
                const isSelected = selected === muscle.id;
                return (
                  <G
                    key={muscle.id}
                    onPress={() => handleSelect(muscle.id)}
                    fill={count ? c.accent : c.border}
                    fillOpacity={count ? 0.4 + (0.6 * count) / maximum : 1}
                    stroke={isSelected ? c.text : c.surface}
                    strokeWidth={isSelected ? 1.6 : 0.8}
                  >
                    {muscle.paths.map((path, i) => (
                      <Path
                        key={i}
                        d={path.d}
                        transform={
                          'transform' in path ? path.transform : undefined
                        }
                      />
                    ))}
                  </G>
                );
              })}
            </Svg>
            <Label muted>
              {t(face === 'front' ? 'muscleMapFront' : 'muscleMapBack')}
            </Label>
          </View>
        ))}
      </View>

      <View style={[styles.chipsSection, { borderTopColor: c.border }]}>
        <View style={styles.chipsHeader}>
          <View style={styles.tabRow}>
            {tabs.map((tab) => {
              const isTabActive = effectiveView === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  testID={`muscle-map-view-${tab.key}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('muscleMapGroups')} · ${tab.label}`}
                  accessibilityState={{ selected: isTabActive }}
                  onPress={() => setChipView(tab.key)}
                  style={({ pressed }) => [
                    styles.tabPill,
                    {
                      backgroundColor: isTabActive ? c.surface : 'transparent',
                      borderColor: isTabActive ? c.border : 'transparent',
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <AppText
                    style={{
                      fontSize: 12,
                      fontWeight: '600',
                      color: isTabActive ? c.text : c.muted,
                    }}
                  >
                    {tab.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          {selected !== null && (
            <Pressable
              testID="muscle-map-clear-filter"
              accessibilityRole="button"
              accessibilityLabel={t('muscleMapClearFilter')}
              onPress={handleClear}
              style={({ pressed }) => [
                styles.clearButton,
                {
                  backgroundColor: pressed ? c.raised : c.surface,
                  borderColor: c.border,
                },
              ]}
            >
              <AppText
                style={{
                  fontSize: 16,
                  fontWeight: '700',
                  color: c.text,
                  lineHeight: 18,
                }}
              >
                ×
              </AppText>
            </Pressable>
          )}
        </View>
        <View style={styles.chipsGrid}>
          {chipIds.map((muscleId) => {
            const label = taxonomyLabel(muscleTaxonomy, muscleId, locale);
            const count = counts.get(muscleId) ?? 0;
            const isSelected = selected === muscleId;
            return (
              <Pressable
                key={muscleId}
                testID={`muscle-chip-${muscleId}`}
                accessibilityRole="button"
                accessibilityLabel={count > 0 ? `${label} · ${count}` : label}
                accessibilityState={{ selected: isSelected }}
                onPress={() => handleSelect(muscleId)}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: isSelected ? c.accent : c.surface,
                    borderColor: isSelected ? c.accent : c.border,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <AppText
                  numberOfLines={1}
                  style={{
                    fontSize: 13,
                    fontWeight: '600',
                    color: isSelected ? c.accentText : c.text,
                    fontFamily: count > 0 ? fontFace('600', true) : undefined,
                  }}
                >
                  {count > 0 ? `${label} · ${count}` : label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
});

export function MuscleMap(props: MuscleMapProps) {
  return <MuscleMapContent {...props} />;
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 14,
    paddingHorizontal: 12,
    gap: 12,
  },
  figuresRow: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
  },
  figureColumn: {
    alignItems: 'center',
    gap: 4,
  },
  chipsSection: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    gap: 8,
  },
  chipsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  tabRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    flex: 1,
    minWidth: 0,
  },
  tabPill: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearButton: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
