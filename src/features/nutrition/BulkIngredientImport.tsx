import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tMealsRecipes, type MealsRecipesKey } from '../../i18n/mealsRecipes';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { DomainError } from '../../utils/errors';
import {
  parseBulkIngredientLines,
  parseWebRecipeJsonLd,
  type ParsedIngredientProposal,
  type ParsedWebRecipeDraft,
} from './recipes';

export type ImportMode = 'BULK_IMPORT' | 'WEB_JSONLD';

export interface ConfirmedBulkImportPayload {
  confirmed: true;
  sourceType: ImportMode;
  recipeName: string;
  totalServings: number;
  description?: string;
  sourceUrl?: string;
  prepMinutes?: number;
  cookMinutes?: number;
  instructions: string[];
  proposals: ParsedIngredientProposal[];
}

export interface BulkIngredientImportProps {
  locale?: 'fr' | 'en';
  initialMode?: ImportMode;
  /** Optional catalog matcher (e.g. `matchBulkIngredients`). Strictly read-only, never auto-saves. */
  onMatchIngredients?: (text: string) => Promise<ParsedIngredientProposal[]>;
  /** Invoked ONLY after explicit user review and confirmation (`confirmed: true`). */
  onConfirmImport?: (
    payload: ConfirmedBulkImportPayload,
  ) => Promise<void> | void;
  onCancel?: () => void;
}

interface EditableProposalRow {
  id: string;
  proposal: ParsedIngredientProposal;
  quantityText: string;
  unitText: string;
  nameText: string;
}

function parsePositiveDecimal(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+([.,]\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function BulkIngredientImport({
  locale = 'fr',
  initialMode = 'BULK_IMPORT',
  onMatchIngredients,
  onConfirmImport,
  onCancel,
}: BulkIngredientImportProps) {
  const c = useTheme();
  const t = (key: MealsRecipesKey, params?: Record<string, string | number>) =>
    tMealsRecipes(locale, key, params);

  const [mode, setMode] = useState<ImportMode>(initialMode);
  const [rawInput, setRawInput] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [recipeName, setRecipeName] = useState('');
  const [totalServingsText, setTotalServingsText] = useState('1');
  const [draftMeta, setDraftMeta] = useState<ParsedWebRecipeDraft | null>(null);
  const [rows, setRows] = useState<EditableProposalRow[]>([]);
  const [hasParsed, setHasParsed] = useState(false);
  const [confirmedChecked, setConfirmedChecked] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const lockRef = useRef(false);

  const switchMode = (nextMode: ImportMode) => {
    setMode(nextMode);
    setHasParsed(false);
    setRows([]);
    setDraftMeta(null);
    setConfirmedChecked(false);
    setErrorMessage(null);
  };

  const toEditableRows = (
    proposals: ParsedIngredientProposal[],
  ): EditableProposalRow[] =>
    proposals.map((proposal, index) => ({
      id: `row-${index}-${proposal.rawLine}`,
      proposal,
      quantityText:
        proposal.parsedQuantity !== null ? String(proposal.parsedQuantity) : '',
      unitText: proposal.parsedUnit ?? '',
      nameText: proposal.parsedName,
    }));

  const handleParse = async () => {
    if (lockRef.current) return;
    setErrorMessage(null);
    setConfirmedChecked(false);

    if (!rawInput.trim()) {
      setErrorMessage(t('mealsRecipes.import.validationEmptyInput'));
      return;
    }

    lockRef.current = true;
    setParsing(true);
    try {
      if (mode === 'BULK_IMPORT') {
        const proposals = onMatchIngredients
          ? await onMatchIngredients(rawInput)
          : parseBulkIngredientLines(rawInput);
        setDraftMeta(null);
        setRows(toEditableRows(proposals));
        setHasParsed(true);
      } else {
        const draft = parseWebRecipeJsonLd(
          rawInput,
          sourceUrl.trim() || undefined,
        );
        const proposals = onMatchIngredients
          ? await onMatchIngredients(draft.rawIngredients.join('\n'))
          : draft.proposals;
        setDraftMeta(draft);
        setRecipeName(draft.name);
        setTotalServingsText(String(draft.totalServings));
        if (draft.sourceUrl) {
          setSourceUrl(draft.sourceUrl);
        }
        setRows(toEditableRows(proposals));
        setHasParsed(true);
      }
    } catch (error) {
      setHasParsed(false);
      setRows([]);
      setDraftMeta(null);
      if (error instanceof DomainError) {
        if (error.code === 'UNSUPPORTED_RECIPE_SCHEMA') {
          setErrorMessage(t('mealsRecipes.import.errorUnsupportedSchema'));
        } else if (error.code === 'INVALID_RECIPE_IMPORT') {
          setErrorMessage(t('mealsRecipes.import.errorInvalidJsonLd'));
        } else {
          setErrorMessage(t('mealsRecipes.errorGeneric'));
        }
      } else {
        setErrorMessage(t('mealsRecipes.errorGeneric'));
      }
    } finally {
      lockRef.current = false;
      setParsing(false);
    }
  };

  const updateRow = (
    index: number,
    patch: Partial<
      Pick<EditableProposalRow, 'quantityText' | 'unitText' | 'nameText'>
    >,
  ) => {
    setRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    );
  };

  const removeRow = (index: number) => {
    setRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleConfirm = async () => {
    if (!onConfirmImport || lockRef.current) return;
    setErrorMessage(null);

    if (!confirmedChecked) {
      setErrorMessage(t('mealsRecipes.import.validationConfirmRequired'));
      return;
    }
    const trimmedName = recipeName.trim();
    if (!trimmedName) {
      setErrorMessage(t('mealsRecipes.import.validationRecipeName'));
      return;
    }
    if (rows.length === 0) {
      setErrorMessage(t('mealsRecipes.import.noProposals'));
      return;
    }

    const servings = parsePositiveDecimal(totalServingsText) ?? 1;
    const finalizedProposals: ParsedIngredientProposal[] = rows.map((row) => {
      const parsedQuantity = parsePositiveDecimal(row.quantityText);
      const parsedUnit = row.unitText.trim() || null;
      const parsedName = row.nameText.trim() || row.proposal.parsedName;
      return {
        ...row.proposal,
        parsedQuantity,
        parsedUnit,
        parsedName,
        queryText: parsedName,
        requiresConfirmation: true,
      };
    });

    lockRef.current = true;
    setImporting(true);
    try {
      await onConfirmImport({
        confirmed: true,
        sourceType: mode,
        recipeName: trimmedName,
        totalServings: servings,
        ...(draftMeta?.description
          ? { description: draftMeta.description }
          : {}),
        ...(sourceUrl.trim() ? { sourceUrl: sourceUrl.trim() } : {}),
        ...(draftMeta?.prepMinutes !== undefined
          ? { prepMinutes: draftMeta.prepMinutes }
          : {}),
        ...(draftMeta?.cookMinutes !== undefined
          ? { cookMinutes: draftMeta.cookMinutes }
          : {}),
        instructions: draftMeta?.instructions ?? [],
        proposals: finalizedProposals,
      });
    } catch {
      setErrorMessage(t('mealsRecipes.errorGeneric'));
    } finally {
      lockRef.current = false;
      setImporting(false);
    }
  };

  const confidenceLabel = (
    confidence: ParsedIngredientProposal['confidence'],
  ): string => {
    const key =
      `mealsRecipes.import.confidence.${confidence}` as MealsRecipesKey;
    return t(key);
  };

  return (
    <View style={styles.container}>
      <Card>
        <Label large>{t('mealsRecipes.import.title')}</Label>
        <Label muted>{t('mealsRecipes.import.offlineNotice')}</Label>

        <Row>
          <Button
            title={t('mealsRecipes.import.modeBulk')}
            secondary={mode !== 'BULK_IMPORT'}
            selected={mode === 'BULK_IMPORT'}
            onPress={() => switchMode('BULK_IMPORT')}
          />
          <Button
            title={t('mealsRecipes.import.modeJsonLd')}
            secondary={mode !== 'WEB_JSONLD'}
            selected={mode === 'WEB_JSONLD'}
            onPress={() => switchMode('WEB_JSONLD')}
          />
        </Row>

        <Field
          label={
            mode === 'BULK_IMPORT'
              ? t('mealsRecipes.import.bulkInput')
              : t('mealsRecipes.import.jsonLdInput')
          }
          value={rawInput}
          onChangeText={(text) => {
            setRawInput(text);
            setConfirmedChecked(false);
          }}
          multiline
        />

        {mode === 'WEB_JSONLD' ? (
          <Field
            label={t('mealsRecipes.import.sourceUrl')}
            value={sourceUrl}
            onChangeText={setSourceUrl}
          />
        ) : null}

        <Row>
          <Button
            title={
              parsing
                ? t('mealsRecipes.import.parsing')
                : t('mealsRecipes.import.parseAction')
            }
            disabled={parsing || importing}
            onPress={() => void handleParse()}
          />
          {onCancel ? (
            <Button
              title={t('mealsRecipes.cancel')}
              secondary
              disabled={parsing || importing}
              onPress={onCancel}
            />
          ) : null}
        </Row>

        {errorMessage ? (
          <Text style={[styles.errorText, { color: c.danger }]}>
            {errorMessage}
          </Text>
        ) : null}
      </Card>

      {hasParsed ? (
        <Card>
          <Label large>
            {t('mealsRecipes.import.previewTitle', { count: rows.length })}
          </Label>

          <Row>
            <Field
              label={t('mealsRecipes.import.recipeName')}
              value={recipeName}
              onChangeText={setRecipeName}
            />
            <Field
              label={t('mealsRecipes.import.totalServings')}
              value={totalServingsText}
              onChangeText={setTotalServingsText}
              keyboardType="decimal-pad"
            />
          </Row>

          {rows.length === 0 ? (
            <Label muted>{t('mealsRecipes.import.noProposals')}</Label>
          ) : (
            rows.map((row, index) => (
              <View
                key={row.id}
                style={[
                  styles.proposalCard,
                  { backgroundColor: c.background, borderColor: c.border },
                ]}
              >
                <Label muted>{row.proposal.rawLine}</Label>
                <Row>
                  <Field
                    label={`${t('mealsRecipes.import.quantityLabel')} #${index + 1}`}
                    value={row.quantityText}
                    onChangeText={(val) =>
                      updateRow(index, { quantityText: val })
                    }
                    keyboardType="decimal-pad"
                  />
                  <Field
                    label={`${t('mealsRecipes.import.unitLabel')} #${index + 1}`}
                    value={row.unitText}
                    onChangeText={(val) => updateRow(index, { unitText: val })}
                  />
                  <Field
                    label={`${t('mealsRecipes.import.nameLabel')} #${index + 1}`}
                    value={row.nameText}
                    onChangeText={(val) => updateRow(index, { nameText: val })}
                  />
                </Row>
                <Row>
                  <Label muted>
                    {confidenceLabel(row.proposal.confidence)} ·{' '}
                    {row.proposal.matchedFoodName
                      ? t('mealsRecipes.import.matchedLabel', {
                          name: row.proposal.matchedFoodName,
                        })
                      : t('mealsRecipes.import.unmatchedLabel')}
                  </Label>
                  <Button
                    title={`${t('mealsRecipes.import.removeProposal')} #${index + 1}`}
                    secondary
                    onPress={() => removeRow(index)}
                  />
                </Row>
              </View>
            ))
          )}

          {rows.length > 0 ? (
            <View style={styles.confirmGate}>
              <Button
                title={t('mealsRecipes.import.confirmToggle')}
                secondary={!confirmedChecked}
                selected={confirmedChecked}
                disabled={importing}
                onPress={() => setConfirmedChecked((prev) => !prev)}
              />
              <Button
                title={
                  importing
                    ? t('mealsRecipes.saving')
                    : t('mealsRecipes.import.confirmAction')
                }
                disabled={!confirmedChecked || importing}
                onPress={() => void handleConfirm()}
              />
            </View>
          ) : null}
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  proposalCard: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  confirmGate: {
    gap: spacing.sm,
  },
  errorText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
});
