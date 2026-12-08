import React, { useMemo, useState } from 'react';
import {
  CONTENT_ACTION_CAPABILITY_MAP,
  CONTENT_CATALOG_ACTIONS,
  type ContentCatalogAction,
} from '../../src/services/adminService';
import {
  ADMIN_ACTION_TYPES,
  ADMIN_ROLES,
  roleHasAdminCapability,
  type AdminActionType,
  type AdminAuditLogRecord,
  type AdminFoodOverride,
  type AdminRole,
  type AdminRoleAssignment,
} from '../../src/types/adminAudit';
import type { FoodProviderId, FoodReport } from '../../src/types/nutrition';
import type { Report } from '../../src/types/social';

// ---------------------------------------------------------------------------
// Admin Web Console Types & RBAC Tab Visibility (§185–§188)
// ---------------------------------------------------------------------------

export const ADMIN_WEB_TABS = [
  'FOOD',
  'CONTENT',
  'MODERATION',
  'AUDIT_LOG',
  'ROLES',
] as const;

export type AdminWebTab = (typeof ADMIN_WEB_TABS)[number];

export const ADMIN_TAB_LABELS: Readonly<Record<AdminWebTab, string>> = {
  FOOD: 'Food Moderation',
  CONTENT: 'Content Catalog',
  MODERATION: 'Abuse Moderation',
  AUDIT_LOG: 'Audit Log',
  ROLES: 'Admin Roles',
};

export const CONTENT_ACTION_LABELS: Readonly<
  Record<ContentCatalogAction, string>
> = {
  MANAGE_PROGRAM_TEMPLATE: 'Program Template',
  MANAGE_RECIPE_LIBRARY: 'Recipe Library',
  MANAGE_EXERCISE_CATALOG: 'Exercise Catalog',
  MANAGE_RESTAURANT_DATASET: 'Restaurant Dataset',
};

export interface AdminFoodItemRow {
  foodId: string;
  name: string;
  provider: FoodProviderId;
  brand?: string;
}

export interface AdminContentCatalogItem {
  id: string;
  action: ContentCatalogAction;
  title: string;
  summary?: string;
}

export interface AdminWebAppProps {
  actorId?: string;
  actorLabel?: string;
  actorRole: AdminRole | null;
  initialTab?: AdminWebTab;
  foods?: readonly AdminFoodItemRow[];
  foodOverrides?: readonly AdminFoodOverride[];
  foodReports?: readonly FoodReport[];
  contentItems?: readonly AdminContentCatalogItem[];
  abuseReports?: readonly Report[];
  auditLogs?: readonly AdminAuditLogRecord[];
  adminRoles?: readonly AdminRoleAssignment[];
  onVerifyFood?: (payload: {
    foodId: string;
    provider: FoodProviderId;
    reason: string;
  }) => void | Promise<void>;
  onDisableFood?: (payload: {
    foodId: string;
    provider: FoodProviderId;
    reason: string;
  }) => void | Promise<void>;
  onMergeDuplicateFoods?: (payload: {
    duplicateFoodId: string;
    canonicalFoodId: string;
    provider: FoodProviderId;
    reason: string;
  }) => void | Promise<void>;
  onResolveFoodReport?: (payload: {
    reportId: string;
    resolutionStatus: 'RESOLVED' | 'SUBMITTED';
    reason: string;
  }) => void | Promise<void>;
  onRecordContentAction?: (payload: {
    action: ContentCatalogAction;
    targetId: string;
    reason: string;
    details: Record<string, unknown>;
  }) => void | Promise<void>;
  onModerateAbuseReport?: (payload: {
    reportId: string;
    decision: 'REVIEWED' | 'ACTIONED' | 'DISMISSED';
    reason: string;
  }) => void | Promise<void>;
  onSuspendUser?: (payload: {
    targetUserId: string;
    reason: string;
    durationDays?: number;
  }) => void | Promise<void>;
  onFilterAuditLogs?: (filter: {
    action?: AdminActionType;
    targetType?: string;
  }) => void | Promise<void>;
  onAssignAdminRole?: (payload: {
    targetUserId: string;
    role: AdminRole;
    reason: string;
  }) => void | Promise<void>;
  onRevokeAdminRole?: (payload: {
    targetUserId: string;
    reason: string;
  }) => void | Promise<void>;
}

/** Return ONLY the Admin Web tabs permitted by the RBAC matrix for `actorRole`. */
export function getVisibleAdminTabs(
  actorRole: AdminRole | null,
): AdminWebTab[] {
  if (!actorRole) return [];
  const tabs: AdminWebTab[] = [];

  if (roleHasAdminCapability(actorRole, 'FOOD_INSPECT')) {
    tabs.push('FOOD');
  }

  const canManageContent = CONTENT_CATALOG_ACTIONS.some((action) =>
    roleHasAdminCapability(actorRole, CONTENT_ACTION_CAPABILITY_MAP[action]),
  );
  if (canManageContent) {
    tabs.push('CONTENT');
  }

  if (
    roleHasAdminCapability(actorRole, 'MODERATION_REVIEW_REPORTS') ||
    roleHasAdminCapability(actorRole, 'MODERATION_MANAGE_USERS')
  ) {
    tabs.push('MODERATION');
  }

  if (roleHasAdminCapability(actorRole, 'AUDIT_LOG_READ')) {
    tabs.push('AUDIT_LOG');
  }

  if (roleHasAdminCapability(actorRole, 'ROLE_MANAGE')) {
    tabs.push('ROLES');
  }

  return tabs;
}

/** Return ONLY the content catalog actions permitted for `actorRole`. */
export function getPermittedContentActions(
  actorRole: AdminRole | null,
): ContentCatalogAction[] {
  if (!actorRole) return [];
  return CONTENT_CATALOG_ACTIONS.filter((action) =>
    roleHasAdminCapability(actorRole, CONTENT_ACTION_CAPABILITY_MAP[action]),
  );
}

// ---------------------------------------------------------------------------
// Accessible RBAC-Gated Admin Web Console Component (§185–§188)
// ---------------------------------------------------------------------------

export function AdminWebApp(props: AdminWebAppProps): React.ReactElement {
  const {
    actorId,
    actorLabel,
    actorRole,
    initialTab,
    foods = [],
    foodOverrides = [],
    foodReports = [],
    contentItems = [],
    abuseReports = [],
    auditLogs = [],
    adminRoles = [],
    onVerifyFood,
    onDisableFood,
    onMergeDuplicateFoods,
    onResolveFoodReport,
    onRecordContentAction,
    onModerateAbuseReport,
    onSuspendUser,
    onFilterAuditLogs,
    onAssignAdminRole,
    onRevokeAdminRole,
  } = props;

  const visibleTabs = useMemo(
    () => getVisibleAdminTabs(actorRole),
    [actorRole],
  );
  const permittedContentActions = useMemo(
    () => getPermittedContentActions(actorRole),
    [actorRole],
  );

  const defaultTab: AdminWebTab =
    initialTab && visibleTabs.includes(initialTab)
      ? initialTab
      : (visibleTabs[0] ?? 'FOOD');

  const [selectedTab, setSelectedTab] = useState<AdminWebTab>(defaultTab);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Food tab form state
  const [foodReason, setFoodReason] = useState<string>('');
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({});

  // Content tab form state
  const [contentAction, setContentAction] = useState<ContentCatalogAction>(
    permittedContentActions[0] ?? 'MANAGE_PROGRAM_TEMPLATE',
  );
  const [contentTargetId, setContentTargetId] = useState<string>('');
  const [contentReason, setContentReason] = useState<string>('');
  const [contentSummary, setContentSummary] = useState<string>('');

  // Moderation tab form state
  const [moderationReason, setModerationReason] = useState<string>(
    'Reviewed per community guidelines',
  );
  const [suspendTargetUserId, setSuspendTargetUserId] = useState<string>('');
  const [suspendDurationDays, setSuspendDurationDays] = useState<string>('7');
  const [suspendReason, setSuspendReason] = useState<string>('');

  // Audit log filter state
  const [auditActionFilter, setAuditActionFilter] = useState<
    AdminActionType | 'ALL'
  >('ALL');
  const [auditTargetTypeFilter, setAuditTargetTypeFilter] =
    useState<string>('');

  // Roles tab form state
  const [roleTargetUserId, setRoleTargetUserId] = useState<string>('');
  const [roleSelection, setRoleSelection] = useState<AdminRole>('SUPPORT');
  const [roleReason, setRoleReason] = useState<string>('');

  const activeTab: AdminWebTab = visibleTabs.includes(selectedTab)
    ? selectedTab
    : (visibleTabs[0] ?? 'FOOD');

  const effectiveContentAction: ContentCatalogAction =
    permittedContentActions.includes(contentAction)
      ? contentAction
      : (permittedContentActions[0] ?? 'MANAGE_PROGRAM_TEMPLATE');

  const overrideMap = useMemo(() => {
    const map = new Map<string, AdminFoodOverride>();
    for (const override of foodOverrides) {
      map.set(`${override.provider}:${override.foodId}`, override);
    }
    return map;
  }, [foodOverrides]);

  const filteredAuditLogs = useMemo(() => {
    const targetNeedle = auditTargetTypeFilter.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (auditActionFilter !== 'ALL' && entry.action !== auditActionFilter) {
        return false;
      }
      if (
        targetNeedle.length > 0 &&
        !entry.targetType.toLowerCase().includes(targetNeedle)
      ) {
        return false;
      }
      return true;
    });
  }, [auditLogs, auditActionFilter, auditTargetTypeFilter]);

  async function runAction(
    label: string,
    work: () => void | Promise<void>,
  ): Promise<void> {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await work();
      setStatusMessage(label);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Admin action failed',
      );
    }
  }

  // Explicit RBAC Access Denied Gate when actorRole is null (§185)
  if (!actorRole) {
    return (
      <main aria-label="GymTrack Admin Console" data-testid="admin-web-root">
        <header>
          <h1>GymTrack Admin Console</h1>
        </header>
        <section
          role="alert"
          aria-live="assertive"
          data-testid="admin-access-denied"
        >
          <h2>Access Denied — Admin Role Required</h2>
          <p>
            An active administrative role (SUPPORT, MODERATOR, CONTENT_ADMIN, or
            SUPER_ADMIN) is required to access the GymTrack Admin Console.
          </p>
        </section>
      </main>
    );
  }

  const canVerifyFood = roleHasAdminCapability(actorRole, 'FOOD_VERIFY');
  const canDisableFood = roleHasAdminCapability(actorRole, 'FOOD_DISABLE');
  const canMergeFood = roleHasAdminCapability(actorRole, 'FOOD_MERGE');
  const canResolveFoodReports = roleHasAdminCapability(
    actorRole,
    'FOOD_RESOLVE_REPORT',
  );
  const canReviewAbuseReports = roleHasAdminCapability(
    actorRole,
    'MODERATION_REVIEW_REPORTS',
  );
  const canManageUsers = roleHasAdminCapability(
    actorRole,
    'MODERATION_MANAGE_USERS',
  );
  const canManageRoles = roleHasAdminCapability(actorRole, 'ROLE_MANAGE');

  const isFoodReadOnly =
    !canVerifyFood &&
    !canDisableFood &&
    !canMergeFood &&
    !canResolveFoodReports;

  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    if (visibleTabs.length === 0) return;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % visibleTabs.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + visibleTabs.length) % visibleTabs.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = visibleTabs.length - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = visibleTabs[nextIndex];
      if (targetTab) {
        setSelectedTab(targetTab);
      }
    }
  }

  return (
    <main aria-label="GymTrack Admin Console" data-testid="admin-web-root">
      <header>
        <h1>GymTrack Admin Console</h1>
        <p data-testid="admin-actor-badge">
          Signed in as {actorLabel ?? actorId ?? 'Admin'} · Role:{' '}
          <strong>{actorRole}</strong>
        </p>
      </header>

      <nav aria-label="Admin sections">
        <div role="tablist" aria-label="Admin navigation tabs">
          {visibleTabs.map((tab, index) => {
            const isSelected = activeTab === tab;
            return (
              <button
                key={tab}
                id={`admin-tab-${tab}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`admin-panel-${tab}`}
                tabIndex={isSelected ? 0 : -1}
                data-testid={`admin-tab-${tab}`}
                onClick={() => setSelectedTab(tab)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                {ADMIN_TAB_LABELS[tab]}
              </button>
            );
          })}
        </div>
      </nav>

      {statusMessage ? (
        <div role="status" aria-live="polite" data-testid="admin-status">
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div role="alert" aria-live="assertive" data-testid="admin-error">
          {errorMessage}
        </div>
      ) : null}

      {activeTab === 'FOOD' ? (
        <section
          id="admin-panel-FOOD"
          role="tabpanel"
          aria-labelledby="admin-tab-FOOD"
          data-testid="admin-panel-FOOD"
        >
          <h2>Food Moderation &amp; Data Quality</h2>
          {isFoodReadOnly ? (
            <p data-testid="food-readonly-badge">
              Read-only inspection mode (role {actorRole} cannot modify foods or
              resolve reports).
            </p>
          ) : (
            <div>
              <label htmlFor="admin-food-reason">Audit reason</label>
              <input
                id="admin-food-reason"
                type="text"
                aria-label="Food moderation audit reason"
                placeholder="Enter audit reason (required)"
                value={foodReason}
                onChange={(event) => setFoodReason(event.target.value)}
              />
            </div>
          )}

          <table aria-label="Food moderation table">
            <thead>
              <tr>
                <th scope="col">Food ID</th>
                <th scope="col">Name</th>
                <th scope="col">Provider</th>
                <th scope="col">Status</th>
                {!isFoodReadOnly ? <th scope="col">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {foods.map((food) => {
                const foodKey = `${food.provider}:${food.foodId}`;
                const override = overrideMap.get(foodKey);
                const status = override?.status ?? 'ACTIVE';
                const mergeTarget = mergeTargets[foodKey] ?? '';

                return (
                  <tr key={foodKey} data-testid={`food-row-${food.foodId}`}>
                    <td>{food.foodId}</td>
                    <td>
                      {food.name}
                      {food.brand ? ` (${food.brand})` : ''}
                    </td>
                    <td>{food.provider}</td>
                    <td>
                      {status}
                      {override?.mergedIntoFoodId
                        ? ` -> ${override.mergedIntoFoodId}`
                        : ''}
                    </td>
                    {!isFoodReadOnly ? (
                      <td>
                        {canVerifyFood ? (
                          <button
                            disabled={!onVerifyFood}
                            type="button"
                            aria-label={`Verify ${food.name}`}
                            data-testid={`verify-food-${food.foodId}`}
                            onClick={() => {
                              const trimmedReason = foodReason.trim();
                              if (!trimmedReason) {
                                setErrorMessage('Audit reason is required.');
                                return;
                              }
                              void runAction(
                                `Verified ${food.foodId}`,
                                async () => {
                                  await onVerifyFood?.({
                                    foodId: food.foodId,
                                    provider: food.provider,
                                    reason: trimmedReason,
                                  });
                                },
                              );
                            }}
                          >
                            Verify
                          </button>
                        ) : null}

                        {canDisableFood ? (
                          <button
                            disabled={!onDisableFood}
                            type="button"
                            aria-label={`Disable ${food.name}`}
                            data-testid={`disable-food-${food.foodId}`}
                            onClick={() => {
                              const trimmedReason = foodReason.trim();
                              if (!trimmedReason) {
                                setErrorMessage('Audit reason is required.');
                                return;
                              }
                              void runAction(
                                `Disabled ${food.foodId}`,
                                async () => {
                                  await onDisableFood?.({
                                    foodId: food.foodId,
                                    provider: food.provider,
                                    reason: trimmedReason,
                                  });
                                },
                              );
                            }}
                          >
                            Disable
                          </button>
                        ) : null}

                        {canMergeFood ? (
                          <span>
                            <input
                              type="text"
                              aria-label={`Canonical food ID for ${food.name}`}
                              placeholder="Canonical food ID"
                              value={mergeTarget}
                              onChange={(event) =>
                                setMergeTargets((prev) => ({
                                  ...prev,
                                  [foodKey]: event.target.value,
                                }))
                              }
                            />
                            <button
                              disabled={!onMergeDuplicateFoods}
                              type="button"
                              aria-label={`Merge ${food.name}`}
                              data-testid={`merge-food-${food.foodId}`}
                              onClick={() => {
                                const trimmedReason = foodReason.trim();
                                const trimmedTarget = mergeTarget.trim();
                                if (!trimmedReason) {
                                  setErrorMessage('Audit reason is required.');
                                  return;
                                }
                                if (!trimmedTarget) {
                                  setErrorMessage(
                                    'Canonical food ID is required to merge.',
                                  );
                                  return;
                                }
                                void runAction(
                                  `Merged ${food.foodId} into ${trimmedTarget}`,
                                  async () => {
                                    await onMergeDuplicateFoods?.({
                                      duplicateFoodId: food.foodId,
                                      canonicalFoodId: trimmedTarget,
                                      provider: food.provider,
                                      reason: trimmedReason,
                                    });
                                  },
                                );
                              }}
                            >
                              Merge
                            </button>
                          </span>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
              {foods.length === 0 ? (
                <tr>
                  <td colSpan={isFoodReadOnly ? 4 : 5}>
                    No food items loaded.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>

          <h3>Food Correction Reports</h3>
          <table aria-label="Food correction reports table">
            <thead>
              <tr>
                <th scope="col">Report ID</th>
                <th scope="col">Food</th>
                <th scope="col">Provider</th>
                <th scope="col">Reason</th>
                <th scope="col">Status</th>
                {canResolveFoodReports ? <th scope="col">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {foodReports.map((report) => (
                <tr key={report.id} data-testid={`food-report-${report.id}`}>
                  <td>{report.id}</td>
                  <td>{report.foodName}</td>
                  <td>{report.provider}</td>
                  <td>{report.reason}</td>
                  <td>{report.status}</td>
                  {canResolveFoodReports ? (
                    <td>
                      <button
                        disabled={!onResolveFoodReport}
                        type="button"
                        aria-label={`Resolve food report ${report.id}`}
                        data-testid={`resolve-food-report-${report.id}`}
                        onClick={() => {
                          const trimmedReason = foodReason.trim();
                          if (!trimmedReason) {
                            setErrorMessage('Audit reason is required.');
                            return;
                          }
                          void runAction(
                            `Resolved food report ${report.id}`,
                            async () => {
                              await onResolveFoodReport?.({
                                reportId: report.id,
                                resolutionStatus: 'RESOLVED',
                                reason: trimmedReason,
                              });
                            },
                          );
                        }}
                      >
                        Resolve
                      </button>
                      <button
                        disabled={!onResolveFoodReport}
                        type="button"
                        aria-label={`Mark food report ${report.id} submitted`}
                        data-testid={`submit-food-report-${report.id}`}
                        onClick={() => {
                          const trimmedReason = foodReason.trim();
                          if (!trimmedReason) {
                            setErrorMessage('Audit reason is required.');
                            return;
                          }
                          void runAction(
                            `Marked food report ${report.id} submitted`,
                            async () => {
                              await onResolveFoodReport?.({
                                reportId: report.id,
                                resolutionStatus: 'SUBMITTED',
                                reason: trimmedReason,
                              });
                            },
                          );
                        }}
                      >
                        Mark Submitted
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
              {foodReports.length === 0 ? (
                <tr>
                  <td colSpan={canResolveFoodReports ? 6 : 5}>
                    No food reports pending.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </section>
      ) : null}

      {activeTab === 'CONTENT' && permittedContentActions.length > 0 ? (
        <section
          id="admin-panel-CONTENT"
          role="tabpanel"
          aria-labelledby="admin-tab-CONTENT"
          data-testid="admin-panel-CONTENT"
        >
          <h2>Content Catalog Manager</h2>
          <form
            aria-label="Content catalog audit form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!onRecordContentAction) return;
              const trimmedTarget = contentTargetId.trim();
              const trimmedReason = contentReason.trim();
              if (!trimmedTarget || !trimmedReason) {
                setErrorMessage('Target ID and audit reason are required.');
                return;
              }
              void runAction(
                `Recorded ${effectiveContentAction} for ${trimmedTarget}`,
                async () => {
                  await onRecordContentAction?.({
                    action: effectiveContentAction,
                    targetId: trimmedTarget,
                    reason: trimmedReason,
                    details: {
                      summary: contentSummary.trim() || 'Updated catalog item',
                    },
                  });
                },
              );
            }}
          >
            <div>
              <label htmlFor="content-action-select">Catalog Domain</label>
              <select
                id="content-action-select"
                aria-label="Catalog domain action"
                value={effectiveContentAction}
                onChange={(event) =>
                  setContentAction(event.target.value as ContentCatalogAction)
                }
              >
                {permittedContentActions.map((action) => (
                  <option key={action} value={action}>
                    {CONTENT_ACTION_LABELS[action]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="content-target-id">Target ID</label>
              <input
                id="content-target-id"
                type="text"
                aria-label="Content target ID"
                value={contentTargetId}
                onChange={(event) => setContentTargetId(event.target.value)}
              />
            </div>

            <div>
              <label htmlFor="content-summary">Change Summary</label>
              <input
                id="content-summary"
                type="text"
                aria-label="Content change summary"
                value={contentSummary}
                onChange={(event) => setContentSummary(event.target.value)}
              />
            </div>

            <div>
              <label htmlFor="content-reason">Audit Reason</label>
              <input
                id="content-reason"
                type="text"
                aria-label="Content audit reason"
                value={contentReason}
                onChange={(event) => setContentReason(event.target.value)}
              />
            </div>

            <button
              disabled={!onRecordContentAction}
              type="submit"
              aria-label="Record content catalog change"
              data-testid="submit-content-action"
            >
              Record Content Change
            </button>
          </form>

          {contentItems.length > 0 ? (
            <table aria-label="Managed catalog items">
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Domain</th>
                  <th scope="col">Title</th>
                  <th scope="col">Summary</th>
                </tr>
              </thead>
              <tbody>
                {contentItems.map((item) => (
                  <tr key={`${item.action}:${item.id}`}>
                    <td>{item.id}</td>
                    <td>{CONTENT_ACTION_LABELS[item.action]}</td>
                    <td>{item.title}</td>
                    <td>{item.summary ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>
      ) : null}

      {activeTab === 'MODERATION' &&
      (canReviewAbuseReports || canManageUsers) ? (
        <section
          id="admin-panel-MODERATION"
          role="tabpanel"
          aria-labelledby="admin-tab-MODERATION"
          data-testid="admin-panel-MODERATION"
        >
          <h2>Abuse Reports &amp; User Moderation</h2>

          {canReviewAbuseReports ? (
            <div>
              <div>
                <label htmlFor="moderation-reason">Moderation Reason</label>
                <input
                  id="moderation-reason"
                  type="text"
                  aria-label="Moderation audit reason"
                  value={moderationReason}
                  onChange={(event) => setModerationReason(event.target.value)}
                />
              </div>

              <table aria-label="Abuse reports table">
                <thead>
                  <tr>
                    <th scope="col">Report ID</th>
                    <th scope="col">Target</th>
                    <th scope="col">Reason</th>
                    <th scope="col">Status</th>
                    <th scope="col">Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {abuseReports.map((report) => (
                    <tr
                      key={report.id}
                      data-testid={`abuse-report-${report.id}`}
                    >
                      <td>{report.id}</td>
                      <td>
                        {report.targetType}:{report.targetId}
                      </td>
                      <td>{report.reason}</td>
                      <td>{report.status}</td>
                      <td>
                        <button
                          disabled={!onModerateAbuseReport}
                          type="button"
                          aria-label={`Mark abuse report ${report.id} reviewed`}
                          data-testid={`review-abuse-report-${report.id}`}
                          onClick={() => {
                            const trimmedReason = moderationReason.trim();
                            if (!trimmedReason) {
                              setErrorMessage('Moderation reason is required.');
                              return;
                            }
                            void runAction(
                              `Marked report ${report.id} REVIEWED`,
                              async () => {
                                await onModerateAbuseReport?.({
                                  reportId: report.id,
                                  decision: 'REVIEWED',
                                  reason: trimmedReason,
                                });
                              },
                            );
                          }}
                        >
                          Review
                        </button>
                        <button
                          disabled={!onModerateAbuseReport}
                          type="button"
                          aria-label={`Action abuse report ${report.id}`}
                          data-testid={`action-abuse-report-${report.id}`}
                          onClick={() => {
                            const trimmedReason = moderationReason.trim();
                            if (!trimmedReason) {
                              setErrorMessage('Moderation reason is required.');
                              return;
                            }
                            void runAction(
                              `Actioned report ${report.id}`,
                              async () => {
                                await onModerateAbuseReport?.({
                                  reportId: report.id,
                                  decision: 'ACTIONED',
                                  reason: trimmedReason,
                                });
                              },
                            );
                          }}
                        >
                          Action
                        </button>
                        <button
                          disabled={!onModerateAbuseReport}
                          type="button"
                          aria-label={`Dismiss abuse report ${report.id}`}
                          data-testid={`dismiss-abuse-report-${report.id}`}
                          onClick={() => {
                            const trimmedReason = moderationReason.trim();
                            if (!trimmedReason) {
                              setErrorMessage('Moderation reason is required.');
                              return;
                            }
                            void runAction(
                              `Dismissed report ${report.id}`,
                              async () => {
                                await onModerateAbuseReport?.({
                                  reportId: report.id,
                                  decision: 'DISMISSED',
                                  reason: trimmedReason,
                                });
                              },
                            );
                          }}
                        >
                          Dismiss
                        </button>
                      </td>
                    </tr>
                  ))}
                  {abuseReports.length === 0 ? (
                    <tr>
                      <td colSpan={5}>No abuse reports in queue.</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          ) : null}

          {canManageUsers ? (
            <form
              aria-label="User suspension form"
              onSubmit={(event) => {
                event.preventDefault();
                if (!onSuspendUser) return;
                const trimmedUserId = suspendTargetUserId.trim();
                const trimmedReason = suspendReason.trim();
                if (!trimmedUserId || !trimmedReason) {
                  setErrorMessage(
                    'Target user ID and suspension reason are required.',
                  );
                  return;
                }
                const parsedDays = suspendDurationDays.trim()
                  ? Number.parseInt(suspendDurationDays.trim(), 10)
                  : undefined;
                if (
                  parsedDays !== undefined &&
                  (!Number.isFinite(parsedDays) || parsedDays <= 0)
                ) {
                  setErrorMessage(
                    'Suspension duration must be a positive number of days.',
                  );
                  return;
                }
                void runAction(`Suspended user ${trimmedUserId}`, async () => {
                  await onSuspendUser?.({
                    targetUserId: trimmedUserId,
                    reason: trimmedReason,
                    durationDays: parsedDays,
                  });
                });
              }}
            >
              <h3>Suspend User Account</h3>
              <div>
                <label htmlFor="suspend-user-id">Target User ID</label>
                <input
                  id="suspend-user-id"
                  type="text"
                  aria-label="Target user ID to suspend"
                  value={suspendTargetUserId}
                  onChange={(event) =>
                    setSuspendTargetUserId(event.target.value)
                  }
                />
              </div>
              <div>
                <label htmlFor="suspend-duration-days">
                  Duration (days, blank for indefinite)
                </label>
                <input
                  id="suspend-duration-days"
                  type="text"
                  aria-label="Suspension duration in days"
                  value={suspendDurationDays}
                  onChange={(event) =>
                    setSuspendDurationDays(event.target.value)
                  }
                />
              </div>
              <div>
                <label htmlFor="suspend-reason">Suspension Reason</label>
                <input
                  id="suspend-reason"
                  type="text"
                  aria-label="Suspension audit reason"
                  value={suspendReason}
                  onChange={(event) => setSuspendReason(event.target.value)}
                />
              </div>
              <button
                disabled={!onSuspendUser}
                type="submit"
                aria-label="Suspend user"
                data-testid="submit-suspend-user"
              >
                Suspend User
              </button>
            </form>
          ) : null}
        </section>
      ) : null}

      {activeTab === 'AUDIT_LOG' ? (
        <section
          id="admin-panel-AUDIT_LOG"
          role="tabpanel"
          aria-labelledby="admin-tab-AUDIT_LOG"
          data-testid="admin-panel-AUDIT_LOG"
        >
          <h2>Immutable Audit Log</h2>
          <p data-testid="audit-log-immutable-badge">
            <strong>Append-Only · Immutable Audit Log</strong> — Entries cannot
            be edited or deleted.
          </p>

          <div>
            <label htmlFor="audit-action-filter">Filter by Action</label>
            <select
              id="audit-action-filter"
              aria-label="Filter audit logs by action"
              value={auditActionFilter}
              onChange={(event) => {
                const nextAction = event.target.value as
                  AdminActionType | 'ALL';
                setAuditActionFilter(nextAction);
                void onFilterAuditLogs?.({
                  action: nextAction === 'ALL' ? undefined : nextAction,
                  targetType: auditTargetTypeFilter.trim() || undefined,
                });
              }}
            >
              <option value="ALL">All Actions</option>
              {ADMIN_ACTION_TYPES.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </select>

            <label htmlFor="audit-target-type-filter">
              Filter by Target Type
            </label>
            <input
              id="audit-target-type-filter"
              type="text"
              aria-label="Filter audit logs by target type"
              value={auditTargetTypeFilter}
              onChange={(event) => {
                const nextTargetType = event.target.value;
                setAuditTargetTypeFilter(nextTargetType);
                void onFilterAuditLogs?.({
                  action:
                    auditActionFilter === 'ALL' ? undefined : auditActionFilter,
                  targetType: nextTargetType.trim() || undefined,
                });
              }}
            />
          </div>

          <table aria-label="Immutable admin audit log table">
            <thead>
              <tr>
                <th scope="col">Timestamp</th>
                <th scope="col">Actor</th>
                <th scope="col">Role</th>
                <th scope="col">Action</th>
                <th scope="col">Target</th>
                <th scope="col">Reason</th>
              </tr>
            </thead>
            <tbody>
              {filteredAuditLogs.map((entry) => (
                <tr key={entry.id} data-testid={`audit-row-${entry.id}`}>
                  <td>{entry.createdAt}</td>
                  <td>{entry.actorId}</td>
                  <td>{entry.actorRole}</td>
                  <td>{entry.action}</td>
                  <td>
                    {entry.targetType}:{entry.targetId}
                  </td>
                  <td>{entry.reason}</td>
                </tr>
              ))}
              {filteredAuditLogs.length === 0 ? (
                <tr>
                  <td colSpan={6}>No audit log entries match the filter.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </section>
      ) : null}

      {activeTab === 'ROLES' && canManageRoles ? (
        <section
          id="admin-panel-ROLES"
          role="tabpanel"
          aria-labelledby="admin-tab-ROLES"
          data-testid="admin-panel-ROLES"
        >
          <h2>Admin Role Management</h2>

          <form
            aria-label="Assign admin role form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!onAssignAdminRole) return;
              const trimmedUserId = roleTargetUserId.trim();
              const trimmedReason = roleReason.trim();
              if (!trimmedUserId || !trimmedReason) {
                setErrorMessage('Target user ID and reason are required.');
                return;
              }
              void runAction(
                `Assigned ${roleSelection} to ${trimmedUserId}`,
                async () => {
                  await onAssignAdminRole?.({
                    targetUserId: trimmedUserId,
                    role: roleSelection,
                    reason: trimmedReason,
                  });
                },
              );
            }}
          >
            <div>
              <label htmlFor="role-target-user-id">User ID</label>
              <input
                id="role-target-user-id"
                type="text"
                aria-label="Target admin user ID"
                value={roleTargetUserId}
                onChange={(event) => setRoleTargetUserId(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="role-select">Role</label>
              <select
                id="role-select"
                aria-label="Admin role selection"
                value={roleSelection}
                onChange={(event) =>
                  setRoleSelection(event.target.value as AdminRole)
                }
              >
                {ADMIN_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="role-reason">Audit Reason</label>
              <input
                id="role-reason"
                type="text"
                aria-label="Role assignment audit reason"
                value={roleReason}
                onChange={(event) => setRoleReason(event.target.value)}
              />
            </div>
            <button
              disabled={!onAssignAdminRole}
              type="submit"
              aria-label="Assign admin role"
              data-testid="submit-assign-role"
            >
              Assign Role
            </button>
          </form>

          <table aria-label="Admin role assignments table">
            <thead>
              <tr>
                <th scope="col">User ID</th>
                <th scope="col">Role</th>
                <th scope="col">Granted At</th>
                <th scope="col">Status</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {adminRoles.map((assignment) => (
                <tr
                  key={assignment.userId}
                  data-testid={`role-row-${assignment.userId}`}
                >
                  <td>{assignment.userId}</td>
                  <td>{assignment.role}</td>
                  <td>{assignment.grantedAt}</td>
                  <td>{assignment.revokedAt ? 'REVOKED' : 'ACTIVE'}</td>
                  <td>
                    {!assignment.revokedAt ? (
                      <button
                        disabled={!onRevokeAdminRole}
                        type="button"
                        aria-label={`Revoke role for ${assignment.userId}`}
                        data-testid={`revoke-role-${assignment.userId}`}
                        onClick={() => {
                          const trimmedReason =
                            roleReason.trim() || 'Role revoked by SUPER_ADMIN';
                          void runAction(
                            `Revoked role for ${assignment.userId}`,
                            async () => {
                              await onRevokeAdminRole?.({
                                targetUserId: assignment.userId,
                                reason: trimmedReason,
                              });
                            },
                          );
                        }}
                      >
                        Revoke
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {adminRoles.length === 0 ? (
                <tr>
                  <td colSpan={5}>No admin role assignments found.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </section>
      ) : null}
    </main>
  );
}
