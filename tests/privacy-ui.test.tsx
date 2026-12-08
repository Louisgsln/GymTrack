import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deliverMobileExportFile,
  ExportImportView,
} from '../src/features/privacy/ExportImportView';
import { PrivacyCenterView } from '../src/features/privacy/PrivacyCenterView';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import { privacyEn, privacyFr, tPrivacy } from '../src/i18n/privacy';
import type { ConsentRecord } from '../src/types/ecosystemPlatform';
import { DomainError } from '../src/utils/errors';

vi.mock('react-native', () => ({
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (value: unknown) => value },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((node) => String(node.type) === type);

const findPressable = (label: string) =>
  nodes('Pressable').find((node) => node.props.accessibilityLabel === label);

const findInput = (label: string) =>
  nodes('TextInput').find((node) => node.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((node) => renderedText(node))
    .join('\n');

async function tap(label: string) {
  const btn = findPressable(label);
  expect(btn, `Missing pressable "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeInto(label: string, value: string) {
  const input = findInput(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

const OWNER_ID = '11111111-1111-4111-8111-111111111111';

const ACTIVE_PRIVACY_CONSENT: ConsentRecord = {
  id: '22222222-2222-4222-8222-222222222222',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T12:00:00.000Z',
  updatedAt: '2026-09-05T12:00:00.000Z',
  consentType: 'PRIVACY',
  version: '2026-09-v1',
  granted: true,
  grantedAt: '2026-09-05T12:00:00.000Z',
  revokedAt: null,
  deletedAt: null,
};

describe('privacy i18n parity & collision safety', () => {
  it('enforces 100% FR/EN parity, privacy.* prefix, interpolation, and 0 collisions with messages.ts', () => {
    const frKeys = Object.keys(privacyFr).sort() as (keyof typeof privacyFr)[];
    const enKeys = Object.keys(privacyEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThanOrEqual(45);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;

    for (const key of frKeys) {
      expect(key.startsWith('privacy.')).toBe(true);
      expect(privacyFr[key].length).toBeGreaterThan(0);
      expect(privacyEn[key].length).toBeGreaterThan(0);
      expect(baseFrMap[key]).toBe(privacyFr[key]);
      expect(baseEnMap[key]).toBe(privacyEn[key]);
    }

    expect(tPrivacy('en', 'privacy.deletion.successLocal', { count: 42 })).toBe(
      'Local data deleted (42 rows cleared).',
    );
    expect(tPrivacy('fr', 'privacy.deletion.successLocal', { count: 42 })).toBe(
      'Données locales supprimées (42 lignes effacées).',
    );
  });
});

describe('PrivacyCenterView UI', () => {
  it('toggles GDPR consents, renders retention summary, and enforces 2-step DELETE confirmation', async () => {
    const onToggleConsent = vi.fn();
    const onRequestDeletion = vi.fn(async () => ({
      ownerId: OWNER_ID,
      localStatus: 'DELETED' as const,
      cloudPurgeStatus: 'PENDING_CLOUD_CONFIG' as const,
      deletedAt: '2026-09-05T14:00:00.000Z',
      tablesCleared: { workouts: 2 },
      totalLocalRowsDeleted: 12,
    }));

    await mount(
      <PrivacyCenterView
        locale="en"
        activeConsents={[ACTIVE_PRIVACY_CONSENT]}
        onToggleConsent={onToggleConsent}
        onRequestDeletion={onRequestDeletion}
      />,
    );

    // Retention policy summary rendered
    expect(allText()).toContain('Data Retention Policy');
    expect(allText()).toContain('auto-purged after 24h');
    expect(allText()).toContain('never auto-shared');
    expect(allText()).toContain('Optional medication / GLP-1 logs');

    // Toggle already-granted PRIVACY -> revokes (granted: false)
    const privacySwitch = findPressable('Privacy Policy');
    expect(privacySwitch?.props.accessibilityState.checked).toBe(true);
    await tap('Privacy Policy');
    expect(onToggleConsent).toHaveBeenCalledWith({
      consentType: 'PRIVACY',
      granted: false,
      version: '2026-09-v1',
    });

    // Toggle ungranted ANALYTICS -> grants (granted: true)
    const analyticsSwitch = findPressable('Product Analytics (PII-free)');
    expect(analyticsSwitch?.props.accessibilityState.checked).toBe(false);
    await tap('Product Analytics (PII-free)');
    expect(onToggleConsent).toHaveBeenCalledWith({
      consentType: 'ANALYTICS',
      granted: true,
      version: '2026-09-v1',
    });

    // Multi-step Account Deletion form
    await tap('Start Account Deletion');
    expect(allText()).toContain('Mandatory 2-Step Confirmation');

    // Attempt deletion without checkbox & DELETE -> blocked with error
    await tap('Permanently Delete Account');
    expect(onRequestDeletion).not.toHaveBeenCalled();
    expect(allText()).toContain(
      tPrivacy('en', 'privacy.deletion.errorRequired'),
    );

    // Check box + type wrong phrase -> still blocked
    await tap('I understand all my local data will be permanently deleted');
    await typeInto('Type DELETE to confirm', 'REMOVE');
    await tap('Permanently Delete Account');
    expect(onRequestDeletion).not.toHaveBeenCalled();

    // Type DELETE -> executes and displays honest cloudPurgeStatus
    await typeInto('Type DELETE to confirm', 'DELETE');
    await tap('Permanently Delete Account');
    expect(onRequestDeletion).toHaveBeenCalledWith({
      confirmed: true,
      confirmationPhrase: 'DELETE',
    });
    expect(allText()).toContain('Local data deleted (12 rows cleared).');
    expect(allText()).toContain('pending cloud configuration');
  });
});

describe('ExportImportView UI', () => {
  it('defaults sensitive health & private notes opt-ins OFF, triggers exports & printable report, and executes preview+confirm import flow', async () => {
    const onExportJson = vi.fn(async () => '{"schemaVersion":1}');
    const onExportDiaryCsv = vi.fn(async () => 'diary_date,meal,name');
    const onExportWorkoutsCsv = vi.fn(async () => 'workout_date,workout_title');
    const onGenerateReportHtml = vi
      .fn()
      .mockRejectedValueOnce(new DomainError('INVALID_DATE_RANGE'))
      .mockResolvedValueOnce('<!DOCTYPE html><html><body>Report</body></html>');
    const onPreviewImport = vi.fn(async () => ({
      validCount: 2,
      errorRows: [{ rowNumber: 3, message: 'Bad date' }],
    }));
    const onConfirmImport = vi.fn(async () => ({ importedCount: 2 }));

    await mount(
      <ExportImportView
        locale="en"
        onExportJson={onExportJson}
        onExportDiaryCsv={onExportDiaryCsv}
        onExportWorkoutsCsv={onExportWorkoutsCsv}
        onGenerateReportHtml={onGenerateReportHtml}
        onPreviewImport={onPreviewImport}
        onConfirmImport={onConfirmImport}
      />,
    );

    // Both sensitive opt-in checkboxes MUST default OFF
    const healthBox = findPressable(
      'Include sensitive health logs (medication / side effects)',
    );
    const notesBox = findPressable('Include private food notes');
    expect(healthBox?.props.accessibilityState.checked).toBe(false);
    expect(notesBox?.props.accessibilityState.checked).toBe(false);

    // Default JSON export sends false/false
    await tap('Export JSON');
    expect(onExportJson).toHaveBeenNthCalledWith(1, {
      includeSensitiveHealth: false,
      includePrivateNotes: false,
    });

    // Opt-in toggles update export options
    await tap('Include sensitive health logs (medication / side effects)');
    await tap('Include private food notes');
    await tap('Export JSON');
    expect(onExportJson).toHaveBeenNthCalledWith(2, {
      includeSensitiveHealth: true,
      includePrivateNotes: true,
    });

    // CSV exports
    await tap('Export Diary CSV');
    expect(onExportDiaryCsv).toHaveBeenCalledTimes(1);
    await tap('Export Workouts CSV');
    expect(onExportWorkoutsCsv).toHaveBeenCalledTimes(1);

    // Printable report error then success preview
    await tap('Generate Printable Report');
    expect(allText()).toContain(tPrivacy('en', 'privacy.report.errorDate'));

    await tap('Generate Printable Report');
    expect(allText()).toContain('Printable Report Preview Ready');
    expect(allText()).toContain('<!DOCTYPE html>');

    // Import flow: confirm button hidden until preview succeeds
    expect(findPressable('Confirm Import')).toBeUndefined();
    await tap('Workouts CSV');
    await typeInto(
      'CSV or JSON payload to import',
      'workout_date,workout_title,exercise_name,weight_kg,reps\n2026-09-05,Push,Bench,80,8',
    );
    await tap('Preview Import');
    expect(onPreviewImport).toHaveBeenCalledWith({
      format: 'WORKOUT_CSV',
      rawText:
        'workout_date,workout_title,exercise_name,weight_kg,reps\n2026-09-05,Push,Bench,80,8',
    });
    expect(allText()).toContain('Preview: 2 valid row(s), 1 error(s).');
    expect(allText()).toContain('Row 3: Bad date');

    // Now Confirm Import is available and commits cleanly
    await tap('Confirm Import');
    expect(onConfirmImport).toHaveBeenCalledTimes(1);
    expect(allText()).toContain('Atomic import complete: 2 item(s) saved.');
  });

  it('writes generated JSON/CSV/HTML exports to temporary files and opens the native share sheet (with SAVED_LOCAL fallback)', async () => {
    const written = new Map<string, string>();
    const shareUri = vi.fn(async () => {});
    const delivered = await deliverMobileExportFile(
      {
        filename: 'gymtrack-export-2026-09-05.json',
        content: '{"schemaVersion":1,"ok":true}',
        mimeType: 'application/json',
        dialogTitle: 'JSON',
        uti: 'public.json',
      },
      {
        writeTempFile: async (filename, content) => {
          const uri = `file:///cache/${filename}`;
          written.set(uri, content);
          return uri;
        },
        isSharingAvailable: async () => true,
        shareUri,
      },
    );
    expect(delivered.status).toBe('SHARED');
    expect(delivered.fileUri).toBe(
      'file:///cache/gymtrack-export-2026-09-05.json',
    );
    expect(written.get(delivered.fileUri!)).toBe(
      '{"schemaVersion":1,"ok":true}',
    );
    expect(shareUri).toHaveBeenCalledWith(
      'file:///cache/gymtrack-export-2026-09-05.json',
      {
        mimeType: 'application/json',
        dialogTitle: 'JSON',
        UTI: 'public.json',
      },
    );

    const savedOnly = await deliverMobileExportFile(
      {
        filename: 'gymtrack-report.html',
        content: '<!DOCTYPE html><html></html>',
        mimeType: 'text/html',
      },
      {
        writeTempFile: async (filename) => `file:///cache/${filename}`,
        isSharingAvailable: async () => false,
        shareUri,
      },
    );
    expect(savedOnly.status).toBe('SAVED_LOCAL');

    const onShareFile = vi.fn(async (input) => ({
      status: 'SHARED' as const,
      fileUri: `file:///cache/${input.filename}`,
      bytes: input.content.length,
    }));
    await mount(
      <ExportImportView
        locale="fr"
        defaultStartDate="2026-08-06"
        defaultEndDate="2026-09-05"
        onShareFile={onShareFile}
        onExportJson={async () => '{"schemaVersion":1}'}
        onExportDiaryCsv={async () => 'date,kcal\n2026-09-05,2100'}
        onExportWorkoutsCsv={async () => 'date,title\n2026-09-05,Push'}
        onGenerateReportHtml={async () =>
          '<!DOCTYPE html><html><body>Rapport</body></html>'
        }
        onPreviewImport={() => ({ validCount: 0, errorRows: [] })}
        onConfirmImport={() => ({ importedCount: 0 })}
      />,
    );

    await tap('Exporter en JSON');
    expect(onShareFile).toHaveBeenCalledWith(
      expect.objectContaining({
        filename: 'gymtrack-export-2026-09-05.json',
        content: '{"schemaVersion":1}',
        mimeType: 'application/json',
      }),
    );
    expect(allText()).toContain('gymtrack-export-2026-09-05.json');

    await tap('Générer le rapport imprimable');
    expect(onShareFile).toHaveBeenCalledWith(
      expect.objectContaining({
        filename: 'gymtrack-report-2026-08-06-2026-09-05.html',
        mimeType: 'text/html',
      }),
    );
    expect(findPressable('Partager le rapport (HTML)')).toBeDefined();

    // Format chips and quick report range shortcuts meet WCAG >= 44pt
    const formatChip = findPressable('Journal CSV');
    expect(formatChip?.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );

    const range7d = nodes('Pressable').find(
      (n) => n.props.testID === 'report-range-7d',
    );
    expect(range7d).toBeDefined();
    expect(range7d!.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    await act(async () => {
      await range7d!.props.onPress();
    });
    await tap('Générer le rapport imprimable');
    expect(onShareFile).toHaveBeenLastCalledWith(
      expect.objectContaining({
        filename: 'gymtrack-report-2026-08-30-2026-09-05.html',
        mimeType: 'text/html',
      }),
    );
  });
});
