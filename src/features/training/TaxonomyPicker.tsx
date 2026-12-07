import { useState } from 'react';
import { Button, Card, Field, Label } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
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
        <Card>
          <Field
            label={`${t('taxonomySearch')} · ${title}`}
            value={search}
            editable={!disabled}
            onChangeText={setSearch}
          />
          <Label muted>{t('taxonomyFreeHelp')}</Label>
          {!filtered.length && <Label>{t('taxonomyEmpty')}</Label>}
          {filtered.map((entry) => (
            <Button
              key={entry.id}
              title={`${title} · ${entry[locale]}`}
              secondary
              selected={selected.some(
                (value) => taxonomyValue(entries, value) === entry.id,
              )}
              disabled={disabled}
              onPress={() => onSelect(entry.id)}
            />
          ))}
        </Card>
      )}
    </>
  );
}
