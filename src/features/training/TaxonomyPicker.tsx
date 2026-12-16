import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Button, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { matchesTaxonomy, taxonomyValue, type TaxonomyEntry } from './taxonomy';

export function TaxonomyPicker({
  title,
  entries,
  selected,
  onSelect,
  disabled = false,
}: {
  title: string;
  entries: readonly TaxonomyEntry[];
  selected: string[];
  onSelect(value: string): void;
  disabled?: boolean;
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const [open, setOpen] = useState(false),
    [search, setSearch] = useState('');
  const filtered = entries.filter((entry) =>
    matchesTaxonomy(entries, entry.id, search),
  );
  return (
    <>
      <Button
        title={title}
        secondary
        selected={open}
        disabled={disabled}
        onPress={() => setOpen((value) => !value)}
      />
      {open && (
        <View
          style={[
            styles.panel,
            { backgroundColor: c.soft, borderColor: c.border },
          ]}
        >
          <Field
            label={`${t('taxonomySearch')} · ${title}`}
            value={search}
            editable={!disabled}
            onChangeText={setSearch}
          />
          <Label muted>{t('taxonomyFreeHelp')}</Label>
          {!filtered.length && <Label>{t('taxonomyEmpty')}</Label>}
          <Row>
            {filtered.map((entry) => {
              const active = selected.some(
                (value) => taxonomyValue(entries, value) === entry.id,
              );
              return (
                <Pressable
                  key={entry.id}
                  testID={`taxonomy-option-${entry.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${title} · ${entry[locale]}`}
                  accessibilityState={{ selected: active, disabled }}
                  disabled={disabled}
                  onPress={() => onSelect(entry.id)}
                  style={({ pressed }) => [
                    styles.option,
                    {
                      backgroundColor: active ? c.accent : c.surface,
                      borderColor: active ? c.accent : c.border,
                      opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <AppText
                    style={{
                      color: active ? c.accentText : c.text,
                      fontSize: 14,
                      fontWeight: '600',
                    }}
                  >
                    {entry[locale]}
                  </AppText>
                </Pressable>
              );
            })}
          </Row>
        </View>
      )}
    </>
  );
}
const styles = StyleSheet.create({
  panel: {
    borderRadius: radius.md,
    padding: 12,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  option: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
});
