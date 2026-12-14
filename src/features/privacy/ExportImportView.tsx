import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { APP_NAME } from '../../constants/brand';
import { tPrivacy, type PrivacyMessageKey } from '../../i18n/privacy';
import type { ImportRowError } from '../../services/dataImport';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { DomainError } from '../../utils/errors';

export type ImportFormat = 'NUTRITION_CSV' | 'WORKOUT_CSV' | 'GYMTRACK_JSON';

export interface ImportPreviewSummary {
  validCount: number;
  errorRows: ImportRowError[];
}

export interface MobileExportFileInput {
  filename: string;
  content: string;
  mimeType: string;
  dialogTitle?: string;
  uti?: string;
}

export interface MobileExportDeliveryResult {
  status: 'SHARED' | 'SAVED_LOCAL' | 'DOWNLOADED' | 'UNAVAILABLE';
  fileUri?: string;
  bytes: number;
}

export interface MobileImportFileResult {
  status: 'PICKED' | 'CANCELLED' | 'UNAVAILABLE';
  filename?: string;
  content?: string;
  bytes?: number;
}

export interface MobileImportFileDeps {
  pickDocument?: (options: {
    type: string[];
    copyToCacheDirectory: boolean;
  }) => Promise<{
    canceled?: boolean;
    assets?: readonly { uri?: string; name?: string; size?: number }[] | null;
  }>;
  readFileText?: (uri: string) => Promise<string>;
}

export interface PrintableReportSummarySection {
  title: string;
  stats: { label: string; value: string }[];
  note?: string;
}

export interface PrintableReportSummary {
  title: string;
  metaLines: string[];
  privacyNote: string | null;
  sections: PrintableReportSummarySection[];
  fallbackText: string | null;
  bytes: number;
}

const MAX_INLINE_TEXTINPUT_CHARS = 50_000;

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function stripHtmlTags(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts a human-readable structured summary from a generated printable HTML report
 * so users never see raw `<!DOCTYPE html>` or CSS rules before sharing.
 */
export function summarizePrintableReportHtml(
  html: string,
  locale: 'fr' | 'en',
): PrintableReportSummary {
  const bytes = html.length;
  const cleaned = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ');

  const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(cleaned);
  const titleTagMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(cleaned);
  const title =
    stripHtmlTags(h1Match?.[1] ?? titleTagMatch?.[1] ?? '') ||
    (locale === 'fr' ? 'Rapport imprimable' : 'Printable Report');

  const metaLines: string[] = [];
  const metaRegex =
    /<p[^>]*class=["'][^"']*meta[^"']*["'][^>]*>([\s\S]*?)<\/p>/gi;
  let metaMatch: RegExpExecArray | null;
  while ((metaMatch = metaRegex.exec(cleaned)) !== null) {
    const line = stripHtmlTags(metaMatch[1] ?? '');
    if (line) metaLines.push(line);
  }

  const privacyMatch =
    /<div[^>]*class=["'][^"']*privacy[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(
      cleaned,
    );
  const privacyNote = privacyMatch
    ? stripHtmlTags(privacyMatch[1] ?? '') || null
    : null;

  const sections: PrintableReportSummarySection[] = [];
  const sectionRegex = /<section[^>]*>([\s\S]*?)<\/section>/gi;
  let sectionMatch: RegExpExecArray | null;
  while ((sectionMatch = sectionRegex.exec(cleaned)) !== null) {
    const block = sectionMatch[1] ?? '';
    const h2Match = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(block);
    const sectionTitle = stripHtmlTags(h2Match?.[1] ?? '');
    const stats: { label: string; value: string }[] = [];
    const statRegex =
      /<div[^>]*class=["'][^"']*stat[^"']*["'][^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>\s*<strong[^>]*>([\s\S]*?)<\/strong>\s*<\/div>/gi;
    let statMatch: RegExpExecArray | null;
    while ((statMatch = statRegex.exec(block)) !== null) {
      const label = stripHtmlTags(statMatch[1] ?? '');
      const value = stripHtmlTags(statMatch[2] ?? '');
      if (label && value) stats.push({ label, value });
    }
    const mutedMatch =
      /<p[^>]*class=["'][^"']*muted[^"']*["'][^>]*>([\s\S]*?)<\/p>/i.exec(
        block,
      );
    const note = mutedMatch ? stripHtmlTags(mutedMatch[1] ?? '') : undefined;
    if (sectionTitle || stats.length > 0 || note) {
      sections.push({
        title: sectionTitle,
        stats,
        ...(note ? { note } : {}),
      });
    }
  }

  let fallbackText: string | null = null;
  if (sections.length === 0 && metaLines.length === 0) {
    const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(cleaned);
    const plain = stripHtmlTags(bodyMatch?.[1] ?? cleaned);
    fallbackText = plain ? plain.slice(0, 240) : null;
  }

  return {
    title,
    metaLines,
    privacyNote,
    sections,
    fallbackText,
    bytes,
  };
}

function formatByteSize(bytes: number, locale: 'fr' | 'en'): string {
  if (bytes >= 1024 * 1024) {
    const mb = (bytes / (1024 * 1024)).toFixed(1);
    return locale === 'fr' ? `${mb.replace('.', ',')} Mo` : `${mb} MB`;
  }
  if (bytes >= 1024) {
    const kb = (bytes / 1024).toFixed(1);
    return locale === 'fr' ? `${kb.replace('.', ',')} Ko` : `${kb} KB`;
  }
  return locale === 'fr' ? `${bytes} o` : `${bytes} B`;
}

/**
 * Picks a JSON or CSV file via optional dynamic `expo-document-picker` + `expo-file-system`,
 * falling back cleanly to `'UNAVAILABLE'` when running in Node/Vitest or Expo Go without the module.
 */
export async function pickMobileImportFile(
  format: ImportFormat,
  deps?: MobileImportFileDeps,
): Promise<MobileImportFileResult> {
  const mimeTypes =
    format === 'GYMTRACK_JSON'
      ? ['application/json', 'text/plain', '*/*']
      : ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'];

  try {
    let pickFn = deps?.pickDocument;
    if (!pickFn) {
      const expo = await import('expo');
      const nativePicker = expo.requireOptionalNativeModule?.<{
        getDocumentAsync?: MobileImportFileDeps['pickDocument'];
      }>('ExpoDocumentPicker');
      if (typeof nativePicker?.getDocumentAsync === 'function') {
        pickFn = nativePicker.getDocumentAsync.bind(nativePicker);
      }
    }
    if (!pickFn) {
      return { status: 'UNAVAILABLE' };
    }

    const picked = await pickFn({
      type: mimeTypes,
      copyToCacheDirectory: true,
    });
    if (picked?.canceled || !picked?.assets || picked.assets.length === 0) {
      return { status: 'CANCELLED' };
    }

    const asset = picked.assets[0];
    if (!asset?.uri) {
      return { status: 'CANCELLED' };
    }

    let content: string | null = null;
    if (deps?.readFileText) {
      content = await deps.readFileText(asset.uri);
    } else {
      try {
        const fs = await import('expo-file-system');
        if (fs?.File) {
          const fileObj = new fs.File(asset.uri) as {
            text?: () => Promise<string>;
          };
          if (typeof fileObj.text === 'function') {
            content = await fileObj.text();
          }
        }
      } catch {
        // Fallback to fetch(uri) below
      }
      if (content === null && typeof globalThis.fetch === 'function') {
        const response = await globalThis.fetch(asset.uri);
        content = await response.text();
      }
    }

    if (typeof content !== 'string') {
      return { status: 'UNAVAILABLE' };
    }

    return {
      status: 'PICKED',
      filename:
        asset.name ??
        (format === 'GYMTRACK_JSON' ? 'backup.json' : 'import.csv'),
      content,
      bytes: asset.size ?? content.length,
    };
  } catch {
    return { status: 'UNAVAILABLE' };
  }
}

function sanitizeExportFilename(raw: string): string {
  return (
    raw.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 120) ||
    `${APP_NAME}-export.txt`
  );
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  date.setUTCDate(date.getUTCDate() + deltaDays);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface MobileExportFileDeps {
  writeTempFile?: (filename: string, content: string) => Promise<string>;
  isSharingAvailable?: () => Promise<boolean>;
  shareUri?: (
    uri: string,
    options: { mimeType: string; dialogTitle?: string; UTI?: string },
  ) => Promise<void>;
}

/**
 * Persists an exported GDPR payload (JSON / CSV / HTML) to a temporary cache file
 * via `expo-file-system` and opens the native OS share sheet via `expo-sharing`,
 * with clean browser-download and Node/Vitest fallbacks.
 */
export async function deliverMobileExportFile(
  input: MobileExportFileInput,
  deps?: MobileExportFileDeps,
): Promise<MobileExportDeliveryResult> {
  const safeName = sanitizeExportFilename(input.filename);
  const bytes = input.content.length;

  try {
    let fileUri: string | null = null;
    if (deps?.writeTempFile) {
      fileUri = await deps.writeTempFile(safeName, input.content);
    } else {
      const fs = await import('expo-file-system');
      if (fs?.File && fs?.Paths?.cache) {
        const targetFile = new fs.File(fs.Paths.cache, safeName);
        if (typeof targetFile.write === 'function') {
          await targetFile.write(input.content);
          fileUri = targetFile.uri;
        }
      }
    }

    if (fileUri) {
      let available = false;
      let shareFn = deps?.shareUri;
      if (deps?.isSharingAvailable) {
        available = await deps.isSharingAvailable();
      } else {
        const Sharing = await import('expo-sharing');
        available =
          typeof Sharing?.isAvailableAsync === 'function'
            ? await Sharing.isAvailableAsync()
            : false;
        if (!shareFn && typeof Sharing?.shareAsync === 'function') {
          shareFn = (uri, opts) => Sharing.shareAsync(uri, opts);
        }
      }
      if (available && shareFn) {
        await shareFn(fileUri, {
          mimeType: input.mimeType,
          dialogTitle: input.dialogTitle ?? safeName,
          ...(input.uti ? { UTI: input.uti } : {}),
        });
        return { status: 'SHARED', fileUri, bytes };
      }
      return { status: 'SAVED_LOCAL', fileUri, bytes };
    }
  } catch {
    // Fall through to web download or Node/headless fallback below
  }

  const g = globalThis as {
    document?: {
      createElement?: (tag: string) => {
        href: string;
        download: string;
        click: () => void;
      };
    };
  };
  if (
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    typeof g.document?.createElement === 'function'
  ) {
    try {
      const blob = new Blob([input.content], { type: input.mimeType });
      const href = URL.createObjectURL(blob);
      const anchor = g.document.createElement('a');
      anchor.href = href;
      anchor.download = safeName;
      anchor.click();
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(href);
      }
      return { status: 'DOWNLOADED', bytes };
    } catch {
      // Ignore DOM fallback errors in non-browser environments
    }
  }

  return { status: 'UNAVAILABLE', bytes };
}

export interface ExportImportViewProps {
  locale: 'fr' | 'en';
  defaultStartDate?: string;
  defaultEndDate?: string;
  isSubmitting?: boolean;
  onShareFile?: (
    input: MobileExportFileInput,
  ) => Promise<MobileExportDeliveryResult> | MobileExportDeliveryResult;
  onPickImportFile?: (
    format: ImportFormat,
  ) => Promise<MobileImportFileResult> | MobileImportFileResult;
  onExportJson(options: {
    includeSensitiveHealth: boolean;
    includePrivateNotes: boolean;
  }): Promise<string | void> | string | void;
  onExportDiaryCsv(): Promise<string | void> | string | void;
  onExportWorkoutsCsv(): Promise<string | void> | string | void;
  onGenerateReportHtml(options: {
    startDate: string;
    endDate: string;
    locale: 'fr' | 'en';
  }): Promise<string | void> | string | void;
  onPreviewImport(input: {
    format: ImportFormat;
    rawText: string;
  }): Promise<ImportPreviewSummary> | ImportPreviewSummary;
  onConfirmImport(input: {
    format: ImportFormat;
    rawText: string;
  }):
    | Promise<{ importedCount: number } | void>
    | { importedCount: number }
    | void;
}

const IMPORT_FORMATS: readonly ImportFormat[] = [
  'NUTRITION_CSV',
  'WORKOUT_CSV',
  'GYMTRACK_JSON',
] as const;

const FORMAT_LABEL_KEY: Record<ImportFormat, PrivacyMessageKey> = {
  NUTRITION_CSV: 'privacy.import.format.NUTRITION_CSV',
  WORKOUT_CSV: 'privacy.import.format.WORKOUT_CSV',
  GYMTRACK_JSON: 'privacy.import.format.GYMTRACK_JSON',
};

export function ExportImportView({
  locale,
  defaultStartDate = '2026-08-06',
  defaultEndDate = '2026-09-05',
  isSubmitting = false,
  onShareFile,
  onPickImportFile,
  onExportJson,
  onExportDiaryCsv,
  onExportWorkoutsCsv,
  onGenerateReportHtml,
  onPreviewImport,
  onConfirmImport,
}: ExportImportViewProps) {
  const theme = useTheme();
  const t = (
    key: PrivacyMessageKey,
    params?: Record<string, string | number>,
  ) => tPrivacy(locale, key, params);

  // Explicit opt-in checkboxes MUST default OFF (§182)
  const [includeSensitiveHealth, setIncludeSensitiveHealth] = useState(false);
  const [includePrivateNotes, setIncludePrivateNotes] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [reportHtmlPreview, setReportHtmlPreview] = useState<string | null>(
    null,
  );
  const [reportStatus, setReportStatus] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  const [importFormat, setImportFormat] =
    useState<ImportFormat>('NUTRITION_CSV');
  const [importText, setImportText] = useState('');
  const [pickedImportFile, setPickedImportFile] = useState<{
    filename: string;
    content: string;
    bytes: number;
  } | null>(null);
  const [importFileNotice, setImportFileNotice] = useState<string | null>(null);
  const [importPreview, setImportPreview] =
    useState<ImportPreviewSummary | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [busyLocal, setBusyLocal] = useState(false);

  const busy = isSubmitting || busyLocal;

  const shareFile = onShareFile ?? deliverMobileExportFile;
  const pickImportFile = onPickImportFile ?? pickMobileImportFile;
  const effectiveImportPayload = pickedImportFile?.content ?? importText;
  const reportSummary = reportHtmlPreview
    ? summarizePrintableReportHtml(reportHtmlPreview, locale)
    : null;

  const runExport = async (
    spec: {
      formatLabel: string;
      filename: string;
      mimeType: string;
      uti: string;
    },
    work: () => Promise<string | void> | string | void,
  ) => {
    if (busy) return;
    setExportError(null);
    setExportStatus(null);
    setBusyLocal(true);
    try {
      const output = await work();
      const chars = typeof output === 'string' ? output.length : 0;
      if (typeof output === 'string' && output.length > 0) {
        const delivery = await shareFile({
          filename: spec.filename,
          content: output,
          mimeType: spec.mimeType,
          dialogTitle: spec.formatLabel,
          uti: spec.uti,
        });
        if (delivery.status === 'SHARED' || delivery.status === 'DOWNLOADED') {
          setExportStatus(
            t('privacy.export.shared', {
              format: spec.formatLabel,
              filename: spec.filename,
              chars,
            }),
          );
        } else if (delivery.status === 'SAVED_LOCAL') {
          setExportStatus(
            t('privacy.export.savedLocal', {
              format: spec.formatLabel,
              filename: spec.filename,
            }),
          );
        } else {
          setExportStatus(
            t('privacy.export.ready', { format: spec.formatLabel, chars }),
          );
        }
      } else {
        setExportStatus(
          t('privacy.export.ready', { format: spec.formatLabel, chars }),
        );
      }
    } catch {
      setExportError(t('privacy.export.error'));
    } finally {
      setBusyLocal(false);
    }
  };

  const shareReportHtml = async (html: string) => {
    const filename = `${APP_NAME}-report-${startDate.trim()}-${endDate.trim()}.html`;
    const delivery = await shareFile({
      filename,
      content: html,
      mimeType: 'text/html',
      dialogTitle: t('privacy.report.title'),
      uti: 'public.html',
    });
    if (delivery.status === 'SHARED' || delivery.status === 'DOWNLOADED') {
      setReportStatus(t('privacy.report.shared', { filename }));
    } else if (delivery.status === 'SAVED_LOCAL') {
      setReportStatus(
        t('privacy.export.savedLocal', { format: 'HTML', filename }),
      );
    }
  };

  const handleGenerateReport = async () => {
    if (busy) return;
    setReportError(null);
    setReportStatus(null);
    setBusyLocal(true);
    try {
      const html = await onGenerateReportHtml({
        startDate: startDate.trim(),
        endDate: endDate.trim(),
        locale,
      });
      if (typeof html === 'string') {
        setReportHtmlPreview(html);
        await shareReportHtml(html);
      }
    } catch (err) {
      if (err instanceof DomainError && err.code === 'INVALID_DATE_RANGE') {
        setReportError(t('privacy.report.errorDate'));
      } else {
        setReportError(t('privacy.report.errorGeneric'));
      }
    } finally {
      setBusyLocal(false);
    }
  };

  const handlePickImportFile = async () => {
    if (busy) return;
    setImportError(null);
    setImportSuccess(null);
    setImportFileNotice(null);
    setImportPreview(null);
    setBusyLocal(true);
    try {
      const picked = await pickImportFile(importFormat);
      if (picked.status === 'PICKED' && typeof picked.content === 'string') {
        const bytes = picked.bytes ?? picked.content.length;
        const filename =
          picked.filename ??
          (importFormat === 'GYMTRACK_JSON' ? 'backup.json' : 'import.csv');
        setPickedImportFile({
          filename,
          content: picked.content,
          bytes,
        });
        if (picked.content.length <= MAX_INLINE_TEXTINPUT_CHARS) {
          setImportText(picked.content);
        } else {
          setImportText('');
        }
        setImportFileNotice(
          locale === 'fr'
            ? `Fichier chargé : ${filename} (${formatByteSize(bytes, locale)})`
            : `File loaded: ${filename} (${formatByteSize(bytes, locale)})`,
        );
      } else if (picked.status === 'UNAVAILABLE') {
        setImportFileNotice(
          locale === 'fr'
            ? 'Sélecteur de fichiers natif indisponible dans cet environnement : collez le contenu ci-dessous.'
            : 'Native file picker is unavailable in this environment: paste the payload below.',
        );
      }
    } catch {
      setImportFileNotice(
        locale === 'fr'
          ? 'Sélecteur de fichiers natif indisponible : collez le contenu ci-dessous.'
          : 'Native file picker unavailable: paste the payload below.',
      );
    } finally {
      setBusyLocal(false);
    }
  };

  const handlePreviewImport = async () => {
    if (busy) return;
    setImportError(null);
    setImportSuccess(null);
    setImportPreview(null);
    setBusyLocal(true);
    try {
      const preview = await onPreviewImport({
        format: importFormat,
        rawText: effectiveImportPayload,
      });
      setImportPreview(preview);
    } catch {
      setImportError(t('privacy.import.errorInvalid'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleConfirmImport = async () => {
    if (busy) return;
    if (!importPreview || importPreview.validCount === 0) {
      setImportError(t('privacy.import.errorNoValidRows'));
      return;
    }
    setImportError(null);
    setBusyLocal(true);
    try {
      const result = await onConfirmImport({
        format: importFormat,
        rawText: effectiveImportPayload,
      });
      const count = result?.importedCount ?? importPreview.validCount;
      setImportSuccess(t('privacy.import.commitSuccess', { count }));
      setImportPreview(null);
    } catch {
      setImportError(t('privacy.import.errorInvalid'));
    } finally {
      setBusyLocal(false);
    }
  };

  return (
    <View style={styles.container}>
      <Card>
        <Label large>{t('privacy.export.title')}</Label>
        <Label muted>{t('privacy.export.subtitle')}</Label>
        <View
          style={[
            styles.noticeBox,
            { backgroundColor: theme.raised, borderColor: theme.border },
          ]}
        >
          <Text style={{ color: theme.text, fontSize: typography.caption }}>
            {t('privacy.export.optInNotice')}
          </Text>
        </View>

        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={t('privacy.export.includeSensitiveHealth')}
          accessibilityState={{
            checked: includeSensitiveHealth,
            disabled: busy,
          }}
          disabled={busy}
          onPress={() => setIncludeSensitiveHealth((prev) => !prev)}
          style={[
            styles.checkboxRow,
            {
              borderColor: includeSensitiveHealth ? theme.accent : theme.border,
              backgroundColor: theme.background,
            },
          ]}
        >
          <Text style={{ color: theme.text, fontSize: typography.caption }}>
            {`${includeSensitiveHealth ? '[x]' : '[ ]'} ${t('privacy.export.includeSensitiveHealth')}`}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={t('privacy.export.includePrivateNotes')}
          accessibilityState={{ checked: includePrivateNotes, disabled: busy }}
          disabled={busy}
          onPress={() => setIncludePrivateNotes((prev) => !prev)}
          style={[
            styles.checkboxRow,
            {
              borderColor: includePrivateNotes ? theme.accent : theme.border,
              backgroundColor: theme.background,
            },
          ]}
        >
          <Text style={{ color: theme.text, fontSize: typography.caption }}>
            {`${includePrivateNotes ? '[x]' : '[ ]'} ${t('privacy.export.includePrivateNotes')}`}
          </Text>
        </Pressable>

        <Row>
          <Button
            disabled={busy}
            title={
              busy
                ? t('privacy.export.working')
                : t('privacy.export.jsonButton')
            }
            onPress={() =>
              runExport(
                {
                  formatLabel: 'JSON',
                  filename: `${APP_NAME}-export-${endDate.trim() || 'data'}.json`,
                  mimeType: 'application/json',
                  uti: 'public.json',
                },
                () =>
                  onExportJson({
                    includeSensitiveHealth,
                    includePrivateNotes,
                  }),
              )
            }
          />
          <Button
            secondary
            disabled={busy}
            title={t('privacy.export.diaryCsvButton')}
            onPress={() =>
              runExport(
                {
                  formatLabel: 'Diary CSV',
                  filename: `${APP_NAME}-diary-${endDate.trim() || 'data'}.csv`,
                  mimeType: 'text/csv',
                  uti: 'public.comma-separated-values-text',
                },
                onExportDiaryCsv,
              )
            }
          />
          <Button
            secondary
            disabled={busy}
            title={t('privacy.export.workoutsCsvButton')}
            onPress={() =>
              runExport(
                {
                  formatLabel: 'Workouts CSV',
                  filename: `${APP_NAME}-workouts-${endDate.trim() || 'data'}.csv`,
                  mimeType: 'text/csv',
                  uti: 'public.comma-separated-values-text',
                },
                onExportWorkoutsCsv,
              )
            }
          />
        </Row>

        {exportStatus ? (
          <Text style={{ color: theme.accent, fontSize: typography.caption }}>
            {exportStatus}
          </Text>
        ) : null}
        {exportError ? (
          <Text style={{ color: theme.danger, fontSize: typography.caption }}>
            {exportError}
          </Text>
        ) : null}
      </Card>

      <Card>
        <Label large>{t('privacy.report.title')}</Label>
        <Label muted>{t('privacy.report.subtitle')}</Label>
        <Row>
          {(
            [
              { id: '7d', days: 7, label: locale === 'fr' ? '7 j' : '7d' },
              { id: '30d', days: 30, label: locale === 'fr' ? '30 j' : '30d' },
              { id: '90d', days: 90, label: locale === 'fr' ? '90 j' : '90d' },
            ] as const
          ).map((preset) => {
            const anchorEnd = /^\d{4}-\d{2}-\d{2}$/.test(endDate.trim())
              ? endDate.trim()
              : defaultEndDate;
            const targetStart = shiftIsoDate(anchorEnd, -(preset.days - 1));
            const selected = startDate === targetStart && endDate === anchorEnd;
            return (
              <Pressable
                key={preset.id}
                testID={`report-range-${preset.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${t('privacy.report.title')} · ${preset.label}`}
                accessibilityState={{ selected }}
                disabled={busy}
                onPress={() => {
                  setReportError(null);
                  setStartDate(targetStart);
                  setEndDate(anchorEnd);
                }}
                style={[
                  styles.formatChip,
                  {
                    backgroundColor: selected ? theme.accent : theme.raised,
                    borderColor: selected ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: selected ? theme.accentText : theme.text,
                    fontSize: typography.caption,
                    fontWeight: '600',
                  }}
                >
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </Row>
        <Row>
          <Field
            label={t('privacy.report.startDate')}
            value={startDate}
            onChangeText={setStartDate}
          />
          <Field
            label={t('privacy.report.endDate')}
            value={endDate}
            onChangeText={setEndDate}
          />
        </Row>
        <Button
          disabled={busy}
          title={
            busy
              ? t('privacy.report.generating')
              : t('privacy.report.generateButton')
          }
          onPress={() => handleGenerateReport()}
        />
        {reportError ? (
          <Text style={{ color: theme.danger, fontSize: typography.caption }}>
            {reportError}
          </Text>
        ) : null}
        {reportHtmlPreview && reportSummary ? (
          <View
            testID="report-structured-preview"
            style={[
              styles.previewBox,
              { borderColor: theme.accent, backgroundColor: theme.background },
            ]}
          >
            <Text
              style={{
                color: theme.accent,
                fontSize: typography.caption,
                fontWeight: '700',
              }}
            >
              {t('privacy.report.previewTitle')}
            </Text>
            {reportStatus ? (
              <Text
                style={{ color: theme.accent, fontSize: typography.caption }}
              >
                {reportStatus}
              </Text>
            ) : null}
            <Text
              style={{
                color: theme.text,
                fontSize: typography.body,
                fontWeight: '700',
              }}
            >
              {reportSummary.title}
            </Text>
            {reportSummary.metaLines.map((line, idx) => (
              <Text
                key={`meta-${idx}`}
                style={{ color: theme.muted, fontSize: typography.caption }}
              >
                {line}
              </Text>
            ))}
            {reportSummary.privacyNote ? (
              <Text
                style={{ color: theme.muted, fontSize: typography.caption }}
              >
                {reportSummary.privacyNote}
              </Text>
            ) : null}
            {reportSummary.sections.map((sec, idx) => (
              <View
                key={`sec-${idx}`}
                style={[
                  styles.reportSection,
                  { borderColor: theme.border, backgroundColor: theme.raised },
                ]}
              >
                {sec.title ? (
                  <Text
                    style={{
                      color: theme.text,
                      fontSize: typography.caption,
                      fontWeight: '700',
                    }}
                  >
                    {sec.title}
                  </Text>
                ) : null}
                {sec.stats.map((stat, sIdx) => (
                  <Text
                    key={`stat-${idx}-${sIdx}`}
                    style={{ color: theme.text, fontSize: typography.caption }}
                  >
                    {`${stat.label} : ${stat.value}`}
                  </Text>
                ))}
                {sec.note ? (
                  <Text
                    style={{ color: theme.muted, fontSize: typography.caption }}
                  >
                    {sec.note}
                  </Text>
                ) : null}
              </View>
            ))}
            {reportSummary.fallbackText ? (
              <Text
                style={{ color: theme.muted, fontSize: typography.caption }}
              >
                {reportSummary.fallbackText}
              </Text>
            ) : null}
            <Text style={{ color: theme.muted, fontSize: typography.caption }}>
              {locale === 'fr'
                ? `Document HTML prêt (${formatByteSize(reportSummary.bytes, locale)})`
                : `HTML document ready (${formatByteSize(reportSummary.bytes, locale)})`}
            </Text>
            <Button
              secondary
              disabled={busy}
              title={t('privacy.report.shareButton')}
              onPress={() => shareReportHtml(reportHtmlPreview)}
            />
          </View>
        ) : null}
      </Card>

      <Card>
        <Label large>{t('privacy.import.title')}</Label>
        <Label muted>{t('privacy.import.subtitle')}</Label>
        <Label>{t('privacy.import.formatLabel')}</Label>
        <Row>
          {IMPORT_FORMATS.map((fmt) => {
            const selected = importFormat === fmt;
            const fmtLabel = t(FORMAT_LABEL_KEY[fmt]);
            return (
              <Pressable
                key={fmt}
                accessibilityRole="button"
                accessibilityLabel={fmtLabel}
                accessibilityState={{ selected }}
                onPress={() => {
                  setImportFormat(fmt);
                  setPickedImportFile(null);
                  setImportFileNotice(null);
                  setImportPreview(null);
                  setImportError(null);
                  setImportSuccess(null);
                }}
                style={[
                  styles.formatChip,
                  {
                    backgroundColor: selected ? theme.accent : theme.raised,
                    borderColor: selected ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: selected ? theme.accentText : theme.text,
                    fontSize: typography.caption,
                    fontWeight: '600',
                  }}
                >
                  {fmtLabel}
                </Text>
              </Pressable>
            );
          })}
        </Row>

        <Row>
          <Button
            testID="import-pick-file"
            secondary
            disabled={busy}
            title={
              importFormat === 'GYMTRACK_JSON'
                ? locale === 'fr'
                  ? 'Choisir un fichier JSON'
                  : 'Choose a JSON file'
                : locale === 'fr'
                  ? 'Choisir un fichier CSV'
                  : 'Choose a CSV file'
            }
            onPress={() => {
              void handlePickImportFile();
            }}
          />
          {pickedImportFile ? (
            <Button
              testID="import-clear-file"
              secondary
              disabled={busy}
              title={locale === 'fr' ? 'Retirer le fichier' : 'Clear file'}
              onPress={() => {
                setPickedImportFile(null);
                setImportFileNotice(null);
                setImportText('');
                setImportPreview(null);
              }}
            />
          ) : null}
        </Row>

        {importFileNotice ? (
          <Text
            testID="import-file-notice"
            style={{ color: theme.accent, fontSize: typography.caption }}
          >
            {importFileNotice}
          </Text>
        ) : null}

        <Field
          label={t('privacy.import.payloadLabel')}
          placeholder={t('privacy.import.payloadPlaceholder')}
          value={importText}
          onChangeText={(value) => {
            setPickedImportFile(null);
            setImportFileNotice(null);
            setImportText(value);
            setImportPreview(null);
            setImportError(null);
            setImportSuccess(null);
          }}
          multiline
        />

        <Row>
          <Button
            secondary
            disabled={busy}
            title={t('privacy.import.previewButton')}
            onPress={() => {
              void handlePreviewImport();
            }}
          />
          {importPreview && importPreview.validCount > 0 ? (
            <Button
              disabled={busy}
              title={t('privacy.import.confirmButton')}
              onPress={() => {
                void handleConfirmImport();
              }}
            />
          ) : null}
        </Row>

        {importPreview ? (
          <View
            style={[
              styles.previewBox,
              { borderColor: theme.border, backgroundColor: theme.background },
            ]}
          >
            <Text
              style={{
                color: theme.text,
                fontSize: typography.body,
                fontWeight: '600',
              }}
            >
              {t('privacy.import.previewSummary', {
                valid: importPreview.validCount,
                errors: importPreview.errorRows.length,
              })}
            </Text>
            {importPreview.errorRows.slice(0, 5).map((err) => (
              <Text
                key={`${err.rowNumber}-${err.field ?? 'row'}`}
                style={{ color: theme.danger, fontSize: typography.caption }}
              >
                {t('privacy.import.rowError', {
                  row: err.rowNumber,
                  message: err.message,
                })}
              </Text>
            ))}
          </View>
        ) : null}

        {importError ? (
          <Text style={{ color: theme.danger, fontSize: typography.caption }}>
            {importError}
          </Text>
        ) : null}
        {importSuccess ? (
          <Text style={{ color: theme.accent, fontSize: typography.caption }}>
            {importSuccess}
          </Text>
        ) : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  noticeBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  checkboxRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
  },
  formatChip: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
  },
  previewBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  reportSection: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
});
