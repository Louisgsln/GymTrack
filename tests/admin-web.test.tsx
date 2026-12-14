import React from 'react';
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AdminWebApp,
  getVisibleAdminTabs,
  type AdminFoodItemRow,
} from '../web/admin';
import type {
  AdminAuditLogRecord,
  AdminFoodOverride,
  AdminRoleAssignment,
} from '../src/types/adminAudit';
import type { FoodReport } from '../src/types/nutrition';
import type { Report } from '../src/types/social';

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

async function mount(element: React.ReactElement): Promise<void> {
  await act(async () => {
    root = create(element);
  });
}

function findByTestId(testId: string): ReactTestInstance | undefined {
  return root!.root.findAll(
    (node) =>
      node.props['data-testid'] === testId && typeof node.type === 'string',
  )[0];
}

function findAllByType(type: string): ReactTestInstance[] {
  return root!.root.findAll((node) => node.type === type);
}

function findByAriaLabel(
  type: string,
  label: string,
): ReactTestInstance | undefined {
  return findAllByType(type).find((node) => node.props['aria-label'] === label);
}

function collectText(node: ReactTestInstance): string {
  return node.children
    .map((child) => (typeof child === 'string' ? child : collectText(child)))
    .join('');
}

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const TARGET_USER_ID = '33333333-3333-4333-8333-333333333333';

const SAMPLE_FOODS: AdminFoodItemRow[] = [
  {
    foodId: 'off-100',
    name: 'Organic Rolled Oats',
    provider: 'OPEN_FOOD_FACTS',
    brand: 'Nordic Grains',
  },
  {
    foodId: 'usda-200',
    name: 'Chicken Breast Raw',
    provider: 'USDA',
  },
];

const SAMPLE_OVERRIDES: AdminFoodOverride[] = [
  {
    foodId: 'usda-200',
    provider: 'USDA',
    status: 'VERIFIED',
    mergedIntoFoodId: null,
    verifiedBy: ADMIN_ID,
    updatedAt: '2026-09-21T10:00:00.000Z',
  },
];

const SAMPLE_FOOD_REPORTS: FoodReport[] = [
  {
    id: '44444444-4444-4444-8444-444444444444',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: '2026-09-21T09:00:00.000Z',
    updatedAt: '2026-09-21T09:00:00.000Z',
    provider: 'OPEN_FOOD_FACTS',
    externalId: 'off-100',
    foodName: 'Organic Rolled Oats',
    reason: 'INCORRECT_CALORIES',
    status: 'PENDING',
  },
];

const SAMPLE_ABUSE_REPORTS: Report[] = [
  {
    id: '55555555-5555-4555-8555-555555555555',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: '2026-09-21T09:30:00.000Z',
    updatedAt: '2026-09-21T09:30:00.000Z',
    reporterId: OWNER_ID,
    targetType: 'POST',
    targetId: '66666666-6666-4666-8666-666666666666',
    reason: 'SPAM',
    details: 'Promotional link spam',
    status: 'OPEN',
    deletedAt: null,
  },
];

const SAMPLE_AUDIT_LOGS: AdminAuditLogRecord[] = [
  {
    id: '77777777-7777-4777-8777-777777777777',
    actorId: ADMIN_ID,
    actorRole: 'CONTENT_ADMIN',
    action: 'VERIFY_FOOD',
    targetType: 'FOOD',
    targetId: 'usda-200',
    reason: 'Verified against USDA FDC',
    details: { provider: 'USDA' },
    createdAt: '2026-09-21T10:00:00.000Z',
  },
  {
    id: '88888888-8888-4888-8888-888888888888',
    actorId: ADMIN_ID,
    actorRole: 'MODERATOR',
    action: 'MODERATE_REPORT',
    targetType: 'ABUSE_REPORT',
    targetId: '55555555-5555-4555-8555-555555555555',
    reason: 'Removed spam post',
    details: { decision: 'ACTIONED' },
    createdAt: '2026-09-21T10:05:00.000Z',
  },
];

const SAMPLE_ROLES: AdminRoleAssignment[] = [
  {
    userId: ADMIN_ID,
    role: 'SUPER_ADMIN',
    grantedBy: null,
    grantedAt: '2026-09-21T08:00:00.000Z',
    revokedAt: null,
  },
  {
    userId: TARGET_USER_ID,
    role: 'MODERATOR',
    grantedBy: ADMIN_ID,
    grantedAt: '2026-09-21T08:05:00.000Z',
    revokedAt: null,
  },
];

describe('AdminWebApp RBAC-gated console (§185–§188)', () => {
  it('renders explicit Access Denied gate and hides all tabs/actions when actorRole is null', async () => {
    expect(getVisibleAdminTabs(null)).toEqual([]);

    await mount(
      <AdminWebApp
        actorRole={null}
        foods={SAMPLE_FOODS}
        foodReports={SAMPLE_FOOD_REPORTS}
        abuseReports={SAMPLE_ABUSE_REPORTS}
        auditLogs={SAMPLE_AUDIT_LOGS}
      />,
    );

    const gate = findByTestId('admin-access-denied');
    expect(gate).toBeDefined();
    expect(collectText(gate!)).toContain('Access Denied');
    expect(collectText(gate!)).toContain('Admin Role Required');

    // Zero navigation tabs, zero tables, zero buttons exposed
    expect(
      findAllByType('button').filter((b) => b.props.role === 'tab'),
    ).toHaveLength(0);
    expect(findAllByType('table')).toHaveLength(0);
    expect(findAllByType('button')).toHaveLength(0);
  });

  it('enforces exact tab and action visibility across SUPPORT, MODERATOR, CONTENT_ADMIN, and SUPER_ADMIN', async () => {
    expect(getVisibleAdminTabs('SUPPORT')).toEqual(['FOOD', 'AUDIT_LOG']);
    expect(getVisibleAdminTabs('MODERATOR')).toEqual([
      'FOOD',
      'MODERATION',
      'AUDIT_LOG',
    ]);
    expect(getVisibleAdminTabs('CONTENT_ADMIN')).toEqual([
      'FOOD',
      'CONTENT',
      'AUDIT_LOG',
    ]);
    expect(getVisibleAdminTabs('SUPER_ADMIN')).toEqual([
      'FOOD',
      'CONTENT',
      'MODERATION',
      'AUDIT_LOG',
      'ROLES',
    ]);

    // SUPPORT: read-only Food tab, no Verify/Disable/Merge/Resolve buttons
    await mount(
      <AdminWebApp
        actorId={ADMIN_ID}
        actorRole="SUPPORT"
        foods={SAMPLE_FOODS}
        foodOverrides={SAMPLE_OVERRIDES}
        foodReports={SAMPLE_FOOD_REPORTS}
      />,
    );
    expect(findByTestId('admin-tab-FOOD')).toBeDefined();
    expect(findByTestId('admin-tab-AUDIT_LOG')).toBeDefined();
    expect(findByTestId('admin-tab-CONTENT')).toBeUndefined();
    expect(findByTestId('admin-tab-MODERATION')).toBeUndefined();
    expect(findByTestId('admin-tab-ROLES')).toBeUndefined();
    expect(findByTestId('food-readonly-badge')).toBeDefined();
    expect(findByTestId('verify-food-off-100')).toBeUndefined();
    expect(findByTestId('disable-food-off-100')).toBeUndefined();
    expect(findByTestId('merge-food-off-100')).toBeUndefined();
    expect(
      findByTestId(`resolve-food-report-${SAMPLE_FOOD_REPORTS[0]!.id}`),
    ).toBeUndefined();

    // MODERATOR: can resolve food reports & moderate abuse/users, cannot verify/disable/merge food
    await act(async () => {
      root!.unmount();
    });
    root = undefined;

    await mount(
      <AdminWebApp
        actorId={ADMIN_ID}
        actorRole="MODERATOR"
        foods={SAMPLE_FOODS}
        foodReports={SAMPLE_FOOD_REPORTS}
        abuseReports={SAMPLE_ABUSE_REPORTS}
      />,
    );
    expect(findByTestId('admin-tab-MODERATION')).toBeDefined();
    expect(findByTestId('admin-tab-CONTENT')).toBeUndefined();
    expect(findByTestId('admin-tab-ROLES')).toBeUndefined();
    expect(findByTestId('verify-food-off-100')).toBeUndefined();
    expect(findByTestId('disable-food-off-100')).toBeUndefined();
    expect(findByTestId('merge-food-off-100')).toBeUndefined();
    expect(
      findByTestId(`resolve-food-report-${SAMPLE_FOOD_REPORTS[0]!.id}`),
    ).toBeDefined();
  });

  it('invokes food verify, disable, merge, resolve report, and content catalog callbacks for CONTENT_ADMIN', async () => {
    const onVerifyFood = vi.fn();
    const onDisableFood = vi.fn();
    const onMergeDuplicateFoods = vi.fn();
    const onResolveFoodReport = vi.fn();
    const onRecordContentAction = vi.fn();

    await mount(
      <AdminWebApp
        actorId={ADMIN_ID}
        actorLabel="content@gymtrack.app"
        actorRole="CONTENT_ADMIN"
        foods={SAMPLE_FOODS}
        foodOverrides={SAMPLE_OVERRIDES}
        foodReports={SAMPLE_FOOD_REPORTS}
        onVerifyFood={onVerifyFood}
        onDisableFood={onDisableFood}
        onMergeDuplicateFoods={onMergeDuplicateFoods}
        onResolveFoodReport={onResolveFoodReport}
        onRecordContentAction={onRecordContentAction}
      />,
    );

    // Food audit reason defaults to empty so Disable never sends a stale Verify message
    const reasonInput = findByAriaLabel(
      'input',
      'Food moderation audit reason',
    );
    expect(reasonInput).toBeDefined();
    expect(reasonInput!.props.value).toBe('');

    await act(async () => {
      await findByTestId('disable-food-off-100')!.props.onClick();
    });
    expect(onDisableFood).not.toHaveBeenCalled();
    expect(collectText(findByTestId('admin-error')!)).toContain(
      'Audit reason is required.',
    );

    // Update food audit reason
    await act(async () => {
      reasonInput!.props.onChange({ target: { value: 'Label audit Q3' } });
    });

    // Verify food
    await act(async () => {
      await findByTestId('verify-food-off-100')!.props.onClick();
    });
    expect(onVerifyFood).toHaveBeenCalledWith({
      foodId: 'off-100',
      provider: 'OPEN_FOOD_FACTS',
      reason: 'Label audit Q3',
    });

    // Disable food
    await act(async () => {
      await findByTestId('disable-food-off-100')!.props.onClick();
    });
    expect(onDisableFood).toHaveBeenCalledWith({
      foodId: 'off-100',
      provider: 'OPEN_FOOD_FACTS',
      reason: 'Label audit Q3',
    });

    // Merge duplicate food
    const canonicalInput = findByAriaLabel(
      'input',
      'Canonical food ID for Organic Rolled Oats',
    );
    await act(async () => {
      canonicalInput!.props.onChange({ target: { value: 'off-canonical-1' } });
    });
    await act(async () => {
      await findByTestId('merge-food-off-100')!.props.onClick();
    });
    expect(onMergeDuplicateFoods).toHaveBeenCalledWith({
      duplicateFoodId: 'off-100',
      canonicalFoodId: 'off-canonical-1',
      provider: 'OPEN_FOOD_FACTS',
      reason: 'Label audit Q3',
    });

    // Resolve food report
    await act(async () => {
      await findByTestId(
        `resolve-food-report-${SAMPLE_FOOD_REPORTS[0]!.id}`,
      )!.props.onClick();
    });
    expect(onResolveFoodReport).toHaveBeenCalledWith({
      reportId: SAMPLE_FOOD_REPORTS[0]!.id,
      resolutionStatus: 'RESOLVED',
      reason: 'Label audit Q3',
    });

    // Keyboard navigate from FOOD tab to CONTENT tab with ArrowRight
    const foodTab = findByTestId('admin-tab-FOOD')!;
    await act(async () => {
      foodTab.props.onKeyDown({
        key: 'ArrowRight',
        preventDefault: vi.fn(),
      });
    });
    expect(findByTestId('admin-panel-CONTENT')).toBeDefined();

    // Submit content catalog action
    await act(async () => {
      findByAriaLabel('select', 'Catalog domain action')!.props.onChange({
        target: { value: 'MANAGE_RECIPE_LIBRARY' },
      });
      findByAriaLabel('input', 'Content target ID')!.props.onChange({
        target: { value: 'recipe-high-protein-oats' },
      });
      findByAriaLabel('input', 'Content change summary')!.props.onChange({
        target: { value: 'Adjusted protein macro per serving' },
      });
      findByAriaLabel('input', 'Content audit reason')!.props.onChange({
        target: { value: 'Nutritionist QA sign-off' },
      });
    });

    const contentForm = findByAriaLabel('form', 'Content catalog audit form')!;
    await act(async () => {
      contentForm.props.onSubmit({ preventDefault: vi.fn() });
    });
    expect(onRecordContentAction).toHaveBeenCalledWith({
      action: 'MANAGE_RECIPE_LIBRARY',
      targetId: 'recipe-high-protein-oats',
      reason: 'Nutritionist QA sign-off',
      details: { summary: 'Adjusted protein macro per serving' },
    });
  });

  it('supports abuse moderation, user suspension, immutable audit log filtering, and SUPER_ADMIN role management', async () => {
    const onModerateAbuseReport = vi.fn();
    const onSuspendUser = vi.fn();
    const onFilterAuditLogs = vi.fn();
    const onAssignAdminRole = vi.fn();
    const onRevokeAdminRole = vi.fn();

    await mount(
      <AdminWebApp
        actorId={ADMIN_ID}
        actorRole="SUPER_ADMIN"
        initialTab="MODERATION"
        abuseReports={SAMPLE_ABUSE_REPORTS}
        auditLogs={SAMPLE_AUDIT_LOGS}
        adminRoles={SAMPLE_ROLES}
        onModerateAbuseReport={onModerateAbuseReport}
        onSuspendUser={onSuspendUser}
        onFilterAuditLogs={onFilterAuditLogs}
        onAssignAdminRole={onAssignAdminRole}
        onRevokeAdminRole={onRevokeAdminRole}
      />,
    );

    // Moderate abuse report
    await act(async () => {
      await findByTestId(
        `action-abuse-report-${SAMPLE_ABUSE_REPORTS[0]!.id}`,
      )!.props.onClick();
    });
    expect(onModerateAbuseReport).toHaveBeenCalledWith({
      reportId: SAMPLE_ABUSE_REPORTS[0]!.id,
      decision: 'ACTIONED',
      reason: 'Reviewed per community guidelines',
    });

    // Suspend user
    await act(async () => {
      findByAriaLabel('input', 'Target user ID to suspend')!.props.onChange({
        target: { value: TARGET_USER_ID },
      });
      findByAriaLabel('input', 'Suspension duration in days')!.props.onChange({
        target: { value: '14' },
      });
      findByAriaLabel('input', 'Suspension audit reason')!.props.onChange({
        target: { value: 'Repeated spam' },
      });
    });
    await act(async () => {
      findByAriaLabel('form', 'User suspension form')!.props.onSubmit({
        preventDefault: vi.fn(),
      });
    });
    expect(onSuspendUser).toHaveBeenCalledWith({
      targetUserId: TARGET_USER_ID,
      reason: 'Repeated spam',
      durationDays: 14,
    });

    // Switch to AUDIT_LOG tab -> verify append-only badge, 0 edit/delete buttons, and action filter
    await act(async () => {
      findByTestId('admin-tab-AUDIT_LOG')!.props.onClick();
    });
    const badge = findByTestId('audit-log-immutable-badge');
    expect(badge).toBeDefined();
    expect(collectText(badge!)).toContain('Append-Only');
    expect(collectText(badge!)).toContain('Immutable');

    expect(findByTestId(`audit-row-${SAMPLE_AUDIT_LOGS[0]!.id}`)).toBeDefined();
    expect(findByTestId(`audit-row-${SAMPLE_AUDIT_LOGS[1]!.id}`)).toBeDefined();

    // Filter audit logs by action
    await act(async () => {
      findByAriaLabel('select', 'Filter audit logs by action')!.props.onChange({
        target: { value: 'VERIFY_FOOD' },
      });
    });
    expect(onFilterAuditLogs).toHaveBeenCalledWith({
      action: 'VERIFY_FOOD',
      targetType: undefined,
    });
    expect(findByTestId(`audit-row-${SAMPLE_AUDIT_LOGS[0]!.id}`)).toBeDefined();
    expect(
      findByTestId(`audit-row-${SAMPLE_AUDIT_LOGS[1]!.id}`),
    ).toBeUndefined();

    // Ensure no edit or delete buttons exist in the Audit Log panel
    const auditPanel = findByTestId('admin-panel-AUDIT_LOG')!;
    const auditButtons = auditPanel.findAll((node) => node.type === 'button');
    expect(auditButtons).toHaveLength(0);

    // Switch to ROLES tab -> assign and revoke roles
    await act(async () => {
      findByTestId('admin-tab-ROLES')!.props.onClick();
    });
    expect(findByTestId('admin-panel-ROLES')).toBeDefined();

    await act(async () => {
      findByAriaLabel('input', 'Target admin user ID')!.props.onChange({
        target: { value: OWNER_ID },
      });
      findByAriaLabel('select', 'Admin role selection')!.props.onChange({
        target: { value: 'CONTENT_ADMIN' },
      });
      findByAriaLabel('input', 'Role assignment audit reason')!.props.onChange({
        target: { value: 'Promote catalog curator' },
      });
    });
    await act(async () => {
      findByAriaLabel('form', 'Assign admin role form')!.props.onSubmit({
        preventDefault: vi.fn(),
      });
    });
    expect(onAssignAdminRole).toHaveBeenCalledWith({
      targetUserId: OWNER_ID,
      role: 'CONTENT_ADMIN',
      reason: 'Promote catalog curator',
    });

    await act(async () => {
      await findByTestId(`revoke-role-${TARGET_USER_ID}`)!.props.onClick();
    });
    expect(onRevokeAdminRole).toHaveBeenCalledWith({
      targetUserId: TARGET_USER_ID,
      reason: 'Promote catalog curator',
    });
  });

  it('supports full FR/EN localization on access denied gate, tabs, forms, audit log, and header language switch', async () => {
    const onLocaleChange = vi.fn();

    // 1. Access Denied gate in FR (0 buttons exposed)
    await mount(<AdminWebApp actorRole={null} locale="fr" />);
    const gate = findByTestId('admin-access-denied')!;
    expect(collectText(gate)).toContain('Accès refusé');
    expect(collectText(gate)).toContain('Rôle administrateur requis');
    expect(findAllByType('button')).toHaveLength(0);

    await act(async () => {
      root!.unmount();
    });
    root = undefined;

    // 2. Authenticated SUPER_ADMIN in FR + live switch to EN
    await mount(
      <AdminWebApp
        actorId={ADMIN_ID}
        actorLabel="admin@gymtrack.app"
        actorRole="SUPER_ADMIN"
        locale="fr"
        foods={SAMPLE_FOODS}
        foodReports={SAMPLE_FOOD_REPORTS}
        abuseReports={SAMPLE_ABUSE_REPORTS}
        auditLogs={SAMPLE_AUDIT_LOGS}
        adminRoles={SAMPLE_ROLES}
        onLocaleChange={onLocaleChange}
        onDisableFood={vi.fn()}
      />,
    );

    const rootMain = findByTestId('admin-web-root')!;
    expect(rootMain.props.lang).toBe('fr');
    expect(collectText(rootMain)).toContain('Console Admin Orbit');
    expect(collectText(findByTestId('admin-tab-FOOD')!)).toBe(
      'Modération aliments',
    );
    expect(collectText(findByTestId('admin-tab-CONTENT')!)).toBe(
      'Catalogue contenus',
    );
    expect(collectText(findByTestId('admin-tab-MODERATION')!)).toBe(
      'Modération abus',
    );
    expect(collectText(findByTestId('admin-tab-AUDIT_LOG')!)).toBe(
      'Journal d’audit',
    );
    expect(collectText(findByTestId('admin-tab-ROLES')!)).toBe('Rôles admin');

    // Validation error in FR when audit reason is empty
    await act(async () => {
      findByTestId('disable-food-off-100')!.props.onClick();
    });
    expect(collectText(findByTestId('admin-error')!)).toContain(
      'Le motif d’audit est obligatoire.',
    );

    // Audit log immutable badge in FR
    await act(async () => {
      findByTestId('admin-tab-AUDIT_LOG')!.props.onClick();
    });
    expect(collectText(findByTestId('audit-log-immutable-badge')!)).toContain(
      'Ajout seul · Journal d’audit immuable',
    );

    // Switch back to EN via header button
    await act(async () => {
      findByTestId('admin-locale-en')!.props.onClick();
    });
    expect(onLocaleChange).toHaveBeenCalledWith('en');
    expect(collectText(findByTestId('admin-tab-AUDIT_LOG')!)).toBe('Audit Log');
    expect(collectText(findByTestId('audit-log-immutable-badge')!)).toContain(
      'Append-Only · Immutable Audit Log',
    );
  });

  it('provides a header light/dark theme toggle aligned with Web Companion (P2-20)', async () => {
    const onThemeChange = vi.fn();

    await mount(
      <AdminWebApp
        actorId={ADMIN_ID}
        actorRole="SUPER_ADMIN"
        locale="fr"
        theme="light"
        onThemeChange={onThemeChange}
      />,
    );

    const toggle = findByTestId('admin-theme-toggle');
    expect(toggle).toBeDefined();
    expect(toggle!.props['aria-pressed']).toBe(false);
    expect(collectText(toggle!)).toBe('Thème sombre');

    await act(async () => {
      toggle!.props.onClick();
    });
    expect(onThemeChange).toHaveBeenCalledWith('dark');
    expect(toggle!.props['aria-pressed']).toBe(true);
    expect(collectText(toggle!)).toBe('Thème clair');
  });
});
