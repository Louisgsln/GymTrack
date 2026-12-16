import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { fontFace } from '../../theme/typography';
import { inset } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { machineBrands } from '../../data/machineModels';
import type { ExerciseFilters } from './exerciseSearch';

export function ExerciseToolbar({
  filters,
  filter,
  expanded,
  toggleFilters,
  multiple,
  toggleMultiple,
  allowMultiple = true,
  count,
  disabled,
  unavailable,
  onCreate,
}: {
  filters: ExerciseFilters;
  filter: (patch: Partial<ExerciseFilters>) => void;
  expanded: boolean;
  toggleFilters: () => void;
  multiple: boolean;
  toggleMultiple: () => void;
  allowMultiple?: boolean;
  count: number;
  disabled: boolean;
  unavailable: boolean;
  onCreate?: () => void;
}) {
  const c = useTheme();
  const t = useTranslation();
  const fr = usePreferences((s) => s.locale) === 'fr';
  const advanced = !!(
    filters.muscle ||
    filters.equipment ||
    filters.trackingType
  );
  const active = expanded || advanced;
  const brand = filters.machineBrand;
  const chips = [
    {
      label: fr ? 'Tous' : 'All',
      selected: !(
        filters.favorites ||
        filters.recent ||
        filters.custom ||
        brand
      ),
      unavailable: false,
      press: () =>
        filter({
          favorites: false,
          recent: false,
          custom: false,
          machineBrand: '',
        }),
    },
    {
      label: fr ? 'Marques' : 'Brands',
      selected: !!brand,
      unavailable: false,
      press: () => filter({ machineBrand: brand ? '' : 'all', custom: false }),
    },
    {
      label: t('filterFavorites'),
      selected: filters.favorites,
      unavailable,
      press: () => filter({ favorites: !filters.favorites }),
    },
    {
      label: t('filterRecent'),
      selected: filters.recent,
      unavailable,
      press: () => filter({ recent: !filters.recent }),
    },
    {
      label: t('filterCustom'),
      selected: filters.custom,
      unavailable: false,
      press: () => filter({ custom: !filters.custom, machineBrand: '' }),
    },
  ];
  return (
    <View style={s.toolbar}>
      <View style={s.row}>
        <View
          style={[s.search, inset(c), { borderColor: c.edge, borderWidth: 1 }]}
        >
          <Icon name="search" color={c.muted} size={20} />
          <TextInput
            testID="exercise-search"
            accessibilityLabel={t('search')}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            placeholder={fr ? 'Exercice ou marque' : 'Exercise or brand'}
            placeholderTextColor={c.muted}
            value={filters.search}
            onChangeText={(search) => filter({ search })}
            style={[s.input, { color: c.text }]}
          />
          {!!filters.search && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={fr ? 'Effacer la recherche' : 'Clear search'}
              style={s.clear}
              hitSlop={6}
              onPress={() => filter({ search: '' })}
            >
              <Icon name="x" size={18} color={c.muted} />
            </Pressable>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('exerciseFilters')}
          accessibilityState={{ expanded, selected: active }}
          disabled={false}
          onPress={toggleFilters}
          style={({ pressed }) => [
            s.filters,
            {
              opacity: pressed ? 0.72 : 1,
              backgroundColor: active ? c.primary : c.soft,
            },
          ]}
        >
          <Icon
            name={expanded ? 'x' : 'sliders-horizontal'}
            color={active ? c.onPrimary : c.accent}
            size={22}
          />
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.chips}
      >
        {chips.map((chip) => (
          <Pressable
            key={chip.label}
            accessibilityRole="button"
            accessibilityState={{
              selected: chip.selected,
              disabled: chip.unavailable,
            }}
            accessibilityLabel={chip.label}
            disabled={chip.unavailable}
            onPress={chip.press}
            style={({ pressed }) => [
              s.chip,
              {
                backgroundColor: chip.selected ? c.accent : c.soft,
                opacity: chip.unavailable ? 0.48 : pressed ? 0.72 : 1,
              },
            ]}
          >
            <Text
              style={[
                s.chipLabel,
                { color: chip.selected ? c.accentText : c.text },
              ]}
            >
              {chip.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {!!brand && (
        <View style={[s.brands, inset(c)]}>
          {machineBrands.map((name) => {
            const selected = brand === name;
            return (
              <Pressable
                key={name}
                testID={'machine-brand-' + name}
                accessibilityRole="button"
                accessibilityLabel={name}
                accessibilityState={{ selected }}
                disabled={disabled}
                onPress={() =>
                  filter({ machineBrand: selected ? 'all' : name })
                }
                style={({ pressed }) => [
                  s.brand,
                  {
                    flex:
                      name === 'Hammer Strength'
                        ? 1.7
                        : name === 'Technogym'
                          ? 1.25
                          : 0.88,
                    backgroundColor: selected ? c.primary : 'transparent',
                    opacity: pressed ? 0.65 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    s.brandLabel,
                    { color: selected ? c.onPrimary : c.text },
                  ]}
                >
                  {name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={s.commands}>
        <Text
          numberOfLines={1}
          accessibilityLiveRegion="polite"
          style={[s.counter, { color: c.muted }]}
        >
          {count}{' '}
          {fr
            ? count > 1
              ? 'exercices'
              : 'exercice'
            : count === 1
              ? 'exercise'
              : 'exercises'}
        </Text>
        {allowMultiple && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('selectMultipleExercises')}
            accessibilityState={{ selected: multiple }}
            disabled={disabled}
            onPress={toggleMultiple}
            style={s.command}
          >
            <Icon name={multiple ? 'x' : 'layers'} color={c.accent} size={16} />
            <Text style={[s.commandLabel, { color: c.accent }]}>
              {multiple ? t('cancel') : fr ? 'Sélection' : 'Select'}
            </Text>
          </Pressable>
        )}
        {onCreate && !multiple && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={fr ? 'Nouvel exercice' : 'New exercise'}
            disabled={disabled}
            onPress={onCreate}
            style={s.command}
          >
            <Icon name="plus" color={c.accent} size={17} />
            <Text style={[s.commandLabel, { color: c.accent }]}>
              {fr ? 'Créer' : 'Create'}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  toolbar: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  search: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
    paddingLeft: 14,
    paddingRight: 8,
  },
  input: {
    fontFamily: fontFace(500),
    fontSize: 15,
    flex: 1,
    minWidth: 0,
    padding: 0,
    minHeight: 46,
  },
  clear: {
    width: 30,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filters: {
    height: 48,
    width: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brands: { flexDirection: 'row', padding: 3, marginTop: -4 },
  brand: {
    borderRadius: radius.sm,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: 5,
  },
  brandLabel: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  chips: { gap: 7, paddingVertical: 2 },
  chip: {
    borderRadius: radius.sm,
    paddingHorizontal: 13,
    minHeight: 40,
    justifyContent: 'center',
  },
  chipLabel: { fontSize: 13, fontWeight: '700' },
  commands: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 13,
    marginVertical: -7,
  },
  counter: { fontSize: 13, fontWeight: '600', flex: 1 },
  command: {
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 43,
  },
  commandLabel: { fontSize: 13, fontWeight: '700' },
});
