import React, { useMemo, useState } from 'react';
import { APP_NAME } from '../../src/constants/brand';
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
export type AdminWebLocale = 'en' | 'fr';
export type AdminWebTheme = 'light' | 'dark';
export const ADMIN_THEME_STORAGE_KEY = 'gymtrack_web_theme';

function persistAdminStorageValue(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage failures in private browsing or test environments
  }
}

interface AdminCopy {
  appTitle: string;
  signedInAs: string;
  defaultActor: string;
  roleLabel: string;
  localeGroupLabel: string;
  themeToggleLabel: string;
  lightThemeLabel: string;
  darkThemeLabel: string;
  navLabel: string;
  tablistLabel: string;
  accessDeniedHeading: string;
  accessDeniedBody: string;
  actionFailed: string;
  tabs: Record<AdminWebTab, string>;
  contentActions: Record<ContentCatalogAction, string>;
  food: {
    heading: string;
    readOnlyBadge: (role: AdminRole) => string;
    auditReasonLabel: string;
    auditReasonAria: string;
    auditReasonPlaceholder: string;
    auditReasonRequired: string;
    tableAria: string;
    foodIdCol: string;
    nameCol: string;
    providerCol: string;
    statusCol: string;
    actionsCol: string;
    verifyBtn: string;
    verifyAria: (name: string) => string;
    verifiedStatus: (foodId: string) => string;
    disableBtn: string;
    disableAria: (name: string) => string;
    disabledStatus: (foodId: string) => string;
    canonicalAria: (name: string) => string;
    canonicalPlaceholder: string;
    canonicalRequired: string;
    mergeBtn: string;
    mergeAria: (name: string) => string;
    mergedStatus: (foodId: string, target: string) => string;
    noFoods: string;
    reportsHeading: string;
    reportsTableAria: string;
    reportIdCol: string;
    foodCol: string;
    reasonCol: string;
    resolveBtn: string;
    resolveAria: (reportId: string) => string;
    resolvedStatus: (reportId: string) => string;
    markSubmittedBtn: string;
    markSubmittedAria: (reportId: string) => string;
    submittedStatus: (reportId: string) => string;
    noReports: string;
  };
  content: {
    heading: string;
    formAria: string;
    domainLabel: string;
    domainAria: string;
    targetIdLabel: string;
    targetIdAria: string;
    summaryLabel: string;
    summaryAria: string;
    reasonLabel: string;
    reasonAria: string;
    submitBtn: string;
    submitAria: string;
    targetAndReasonRequired: string;
    defaultSummary: string;
    recordedStatus: (action: ContentCatalogAction, targetId: string) => string;
    itemsTableAria: string;
    idCol: string;
    domainCol: string;
    titleCol: string;
    summaryCol: string;
  };
  moderation: {
    heading: string;
    defaultReason: string;
    reasonLabel: string;
    reasonAria: string;
    reasonRequired: string;
    tableAria: string;
    reportIdCol: string;
    targetCol: string;
    reasonCol: string;
    statusCol: string;
    decisionCol: string;
    reviewBtn: string;
    reviewAria: (reportId: string) => string;
    reviewedStatus: (reportId: string) => string;
    actionBtn: string;
    actionAria: (reportId: string) => string;
    actionedStatus: (reportId: string) => string;
    dismissBtn: string;
    dismissAria: (reportId: string) => string;
    dismissedStatus: (reportId: string) => string;
    noReports: string;
    suspendFormAria: string;
    suspendHeading: string;
    suspendUserIdLabel: string;
    suspendUserIdAria: string;
    suspendDurationLabel: string;
    suspendDurationAria: string;
    suspendReasonLabel: string;
    suspendReasonAria: string;
    suspendSubmitBtn: string;
    suspendSubmitAria: string;
    suspendUserAndReasonRequired: string;
    suspendDurationInvalid: string;
    suspendedStatus: (userId: string) => string;
  };
  auditLog: {
    heading: string;
    immutableBadgeStrong: string;
    immutableBadgeRest: string;
    filterActionLabel: string;
    filterActionAria: string;
    allActions: string;
    filterTargetLabel: string;
    filterTargetAria: string;
    tableAria: string;
    timestampCol: string;
    actorCol: string;
    roleCol: string;
    actionCol: string;
    targetCol: string;
    reasonCol: string;
    noLogs: string;
  };
  roles: {
    heading: string;
    formAria: string;
    userIdLabel: string;
    userIdAria: string;
    roleLabel: string;
    roleAria: string;
    reasonLabel: string;
    reasonAria: string;
    assignBtn: string;
    assignAria: string;
    userAndReasonRequired: string;
    assignedStatus: (role: AdminRole, userId: string) => string;
    tableAria: string;
    grantedAtCol: string;
    statusCol: string;
    actionCol: string;
    activeStatus: string;
    revokedStatus: string;
    revokeBtn: string;
    revokeAria: (userId: string) => string;
    defaultRevokeReason: string;
    revokedStatusMsg: (userId: string) => string;
    noRoles: string;
  };
}

const ADMIN_COPY: Readonly<Record<AdminWebLocale, AdminCopy>> = {
  en: {
    appTitle: `${APP_NAME} Admin Console`,
    signedInAs: 'Signed in as',
    defaultActor: 'Admin',
    roleLabel: 'Role',
    localeGroupLabel: 'Language',
    themeToggleLabel: 'Toggle light and dark theme',
    lightThemeLabel: 'Light theme',
    darkThemeLabel: 'Dark theme',
    navLabel: 'Admin sections',
    tablistLabel: 'Admin navigation tabs',
    accessDeniedHeading: 'Access Denied — Admin Role Required',
    accessDeniedBody: `An active administrative role (SUPPORT, MODERATOR, CONTENT_ADMIN, or SUPER_ADMIN) is required to access the ${APP_NAME} Admin Console.`,
    actionFailed: 'Admin action failed',
    tabs: {
      FOOD: 'Food Moderation',
      CONTENT: 'Content Catalog',
      MODERATION: 'Abuse Moderation',
      AUDIT_LOG: 'Audit Log',
      ROLES: 'Admin Roles',
    },
    contentActions: {
      MANAGE_PROGRAM_TEMPLATE: 'Program Template',
      MANAGE_RECIPE_LIBRARY: 'Recipe Library',
      MANAGE_EXERCISE_CATALOG: 'Exercise Catalog',
      MANAGE_RESTAURANT_DATASET: 'Restaurant Dataset',
    },
    food: {
      heading: 'Food Moderation & Data Quality',
      readOnlyBadge: (role) =>
        `Read-only inspection mode (role ${role} cannot modify foods or resolve reports).`,
      auditReasonLabel: 'Audit reason',
      auditReasonAria: 'Food moderation audit reason',
      auditReasonPlaceholder: 'Enter audit reason (required)',
      auditReasonRequired: 'Audit reason is required.',
      tableAria: 'Food moderation table',
      foodIdCol: 'Food ID',
      nameCol: 'Name',
      providerCol: 'Provider',
      statusCol: 'Status',
      actionsCol: 'Actions',
      verifyBtn: 'Verify',
      verifyAria: (name) => `Verify ${name}`,
      verifiedStatus: (foodId) => `Verified ${foodId}`,
      disableBtn: 'Disable',
      disableAria: (name) => `Disable ${name}`,
      disabledStatus: (foodId) => `Disabled ${foodId}`,
      canonicalAria: (name) => `Canonical food ID for ${name}`,
      canonicalPlaceholder: 'Canonical food ID',
      canonicalRequired: 'Canonical food ID is required to merge.',
      mergeBtn: 'Merge',
      mergeAria: (name) => `Merge ${name}`,
      mergedStatus: (foodId, target) => `Merged ${foodId} into ${target}`,
      noFoods: 'No food items loaded.',
      reportsHeading: 'Food Correction Reports',
      reportsTableAria: 'Food correction reports table',
      reportIdCol: 'Report ID',
      foodCol: 'Food',
      reasonCol: 'Reason',
      resolveBtn: 'Resolve',
      resolveAria: (reportId) => `Resolve food report ${reportId}`,
      resolvedStatus: (reportId) => `Resolved food report ${reportId}`,
      markSubmittedBtn: 'Mark Submitted',
      markSubmittedAria: (reportId) => `Mark food report ${reportId} submitted`,
      submittedStatus: (reportId) => `Marked food report ${reportId} submitted`,
      noReports: 'No food reports pending.',
    },
    content: {
      heading: 'Content Catalog Manager',
      formAria: 'Content catalog audit form',
      domainLabel: 'Catalog Domain',
      domainAria: 'Catalog domain action',
      targetIdLabel: 'Target ID',
      targetIdAria: 'Content target ID',
      summaryLabel: 'Change Summary',
      summaryAria: 'Content change summary',
      reasonLabel: 'Audit Reason',
      reasonAria: 'Content audit reason',
      submitBtn: 'Record Content Change',
      submitAria: 'Record content catalog change',
      targetAndReasonRequired: 'Target ID and audit reason are required.',
      defaultSummary: 'Updated catalog item',
      recordedStatus: (action, targetId) =>
        `Recorded ${action} for ${targetId}`,
      itemsTableAria: 'Managed catalog items',
      idCol: 'ID',
      domainCol: 'Domain',
      titleCol: 'Title',
      summaryCol: 'Summary',
    },
    moderation: {
      heading: 'Abuse Reports & User Moderation',
      defaultReason: 'Reviewed per community guidelines',
      reasonLabel: 'Moderation Reason',
      reasonAria: 'Moderation audit reason',
      reasonRequired: 'Moderation reason is required.',
      tableAria: 'Abuse reports table',
      reportIdCol: 'Report ID',
      targetCol: 'Target',
      reasonCol: 'Reason',
      statusCol: 'Status',
      decisionCol: 'Decision',
      reviewBtn: 'Review',
      reviewAria: (reportId) => `Mark abuse report ${reportId} reviewed`,
      reviewedStatus: (reportId) => `Marked report ${reportId} REVIEWED`,
      actionBtn: 'Action',
      actionAria: (reportId) => `Action abuse report ${reportId}`,
      actionedStatus: (reportId) => `Actioned report ${reportId}`,
      dismissBtn: 'Dismiss',
      dismissAria: (reportId) => `Dismiss abuse report ${reportId}`,
      dismissedStatus: (reportId) => `Dismissed report ${reportId}`,
      noReports: 'No abuse reports in queue.',
      suspendFormAria: 'User suspension form',
      suspendHeading: 'Suspend User Account',
      suspendUserIdLabel: 'Target User ID',
      suspendUserIdAria: 'Target user ID to suspend',
      suspendDurationLabel: 'Duration (days, blank for indefinite)',
      suspendDurationAria: 'Suspension duration in days',
      suspendReasonLabel: 'Suspension Reason',
      suspendReasonAria: 'Suspension audit reason',
      suspendSubmitBtn: 'Suspend User',
      suspendSubmitAria: 'Suspend user',
      suspendUserAndReasonRequired:
        'Target user ID and suspension reason are required.',
      suspendDurationInvalid:
        'Suspension duration must be a positive number of days.',
      suspendedStatus: (userId) => `Suspended user ${userId}`,
    },
    auditLog: {
      heading: 'Immutable Audit Log',
      immutableBadgeStrong: 'Append-Only · Immutable Audit Log',
      immutableBadgeRest: 'Entries cannot be edited or deleted.',
      filterActionLabel: 'Filter by Action',
      filterActionAria: 'Filter audit logs by action',
      allActions: 'All Actions',
      filterTargetLabel: 'Filter by Target Type',
      filterTargetAria: 'Filter audit logs by target type',
      tableAria: 'Immutable admin audit log table',
      timestampCol: 'Timestamp',
      actorCol: 'Actor',
      roleCol: 'Role',
      actionCol: 'Action',
      targetCol: 'Target',
      reasonCol: 'Reason',
      noLogs: 'No audit log entries match the filter.',
    },
    roles: {
      heading: 'Admin Role Management',
      formAria: 'Assign admin role form',
      userIdLabel: 'User ID',
      userIdAria: 'Target admin user ID',
      roleLabel: 'Role',
      roleAria: 'Admin role selection',
      reasonLabel: 'Audit Reason',
      reasonAria: 'Role assignment audit reason',
      assignBtn: 'Assign Role',
      assignAria: 'Assign admin role',
      userAndReasonRequired: 'Target user ID and reason are required.',
      assignedStatus: (role, userId) => `Assigned ${role} to ${userId}`,
      tableAria: 'Admin role assignments table',
      grantedAtCol: 'Granted At',
      statusCol: 'Status',
      actionCol: 'Action',
      activeStatus: 'ACTIVE',
      revokedStatus: 'REVOKED',
      revokeBtn: 'Revoke',
      revokeAria: (userId) => `Revoke role for ${userId}`,
      defaultRevokeReason: 'Role revoked by SUPER_ADMIN',
      revokedStatusMsg: (userId) => `Revoked role for ${userId}`,
      noRoles: 'No admin role assignments found.',
    },
  },
  fr: {
    appTitle: `Console Admin ${APP_NAME}`,
    signedInAs: 'Connecté en tant que',
    defaultActor: 'Administrateur',
    roleLabel: 'Rôle',
    localeGroupLabel: 'Langue',
    themeToggleLabel: 'Basculer entre thème clair et sombre',
    lightThemeLabel: 'Thème clair',
    darkThemeLabel: 'Thème sombre',
    navLabel: 'Sections d’administration',
    tablistLabel: 'Onglets de navigation admin',
    accessDeniedHeading: 'Accès refusé — Rôle administrateur requis',
    accessDeniedBody: `Un rôle administrateur actif (SUPPORT, MODERATOR, CONTENT_ADMIN ou SUPER_ADMIN) est requis pour accéder à la console d’administration ${APP_NAME}.`,
    actionFailed: 'Échec de l’action administrateur',
    tabs: {
      FOOD: 'Modération aliments',
      CONTENT: 'Catalogue contenus',
      MODERATION: 'Modération abus',
      AUDIT_LOG: 'Journal d’audit',
      ROLES: 'Rôles admin',
    },
    contentActions: {
      MANAGE_PROGRAM_TEMPLATE: 'Modèle de programme',
      MANAGE_RECIPE_LIBRARY: 'Bibliothèque de recettes',
      MANAGE_EXERCISE_CATALOG: 'Catalogue d’exercices',
      MANAGE_RESTAURANT_DATASET: 'Base restaurants',
    },
    food: {
      heading: 'Modération alimentaire & Qualité des données',
      readOnlyBadge: (role) =>
        `Mode consultation seule (le rôle ${role} ne peut ni modifier les aliments ni résoudre les signalements).`,
      auditReasonLabel: 'Motif d’audit',
      auditReasonAria: 'Motif d’audit pour la modération alimentaire',
      auditReasonPlaceholder: 'Saisir un motif d’audit (obligatoire)',
      auditReasonRequired: 'Le motif d’audit est obligatoire.',
      tableAria: 'Tableau de modération alimentaire',
      foodIdCol: 'ID aliment',
      nameCol: 'Nom',
      providerCol: 'Source',
      statusCol: 'Statut',
      actionsCol: 'Actions',
      verifyBtn: 'Vérifier',
      verifyAria: (name) => `Vérifier ${name}`,
      verifiedStatus: (foodId) => `Aliment ${foodId} vérifié`,
      disableBtn: 'Désactiver',
      disableAria: (name) => `Désactiver ${name}`,
      disabledStatus: (foodId) => `Aliment ${foodId} désactivé`,
      canonicalAria: (name) => `ID aliment canonique pour ${name}`,
      canonicalPlaceholder: 'ID aliment canonique',
      canonicalRequired: 'L’ID aliment canonique est requis pour fusionner.',
      mergeBtn: 'Fusionner',
      mergeAria: (name) => `Fusionner ${name}`,
      mergedStatus: (foodId, target) => `${foodId} fusionné vers ${target}`,
      noFoods: 'Aucun aliment chargé.',
      reportsHeading: 'Signalements de correction alimentaire',
      reportsTableAria: 'Tableau des signalements alimentaires',
      reportIdCol: 'ID signalement',
      foodCol: 'Aliment',
      reasonCol: 'Motif',
      resolveBtn: 'Résoudre',
      resolveAria: (reportId) => `Résoudre le signalement ${reportId}`,
      resolvedStatus: (reportId) => `Signalement ${reportId} résolu`,
      markSubmittedBtn: 'Marquer transmis',
      markSubmittedAria: (reportId) =>
        `Marquer le signalement ${reportId} comme transmis`,
      submittedStatus: (reportId) => `Signalement ${reportId} marqué transmis`,
      noReports: 'Aucun signalement alimentaire en attente.',
    },
    content: {
      heading: 'Gestionnaire du catalogue de contenus',
      formAria: 'Formulaire d’audit du catalogue de contenus',
      domainLabel: 'Domaine du catalogue',
      domainAria: 'Action de domaine du catalogue',
      targetIdLabel: 'ID cible',
      targetIdAria: 'ID cible du contenu',
      summaryLabel: 'Résumé de modification',
      summaryAria: 'Résumé de modification du contenu',
      reasonLabel: 'Motif d’audit',
      reasonAria: 'Motif d’audit du contenu',
      submitBtn: 'Enregistrer la modification',
      submitAria: 'Enregistrer la modification du catalogue',
      targetAndReasonRequired: 'L’ID cible et le motif d’audit sont requis.',
      defaultSummary: 'Élément du catalogue mis à jour',
      recordedStatus: (action, targetId) =>
        `Action ${action} enregistrée pour ${targetId}`,
      itemsTableAria: 'Éléments du catalogue gérés',
      idCol: 'ID',
      domainCol: 'Domaine',
      titleCol: 'Titre',
      summaryCol: 'Résumé',
    },
    moderation: {
      heading: 'Signalements d’abus & Modération utilisateurs',
      defaultReason: 'Examiné selon les règles de la communauté',
      reasonLabel: 'Motif de modération',
      reasonAria: 'Motif d’audit de modération',
      reasonRequired: 'Le motif de modération est obligatoire.',
      tableAria: 'Tableau des signalements d’abus',
      reportIdCol: 'ID signalement',
      targetCol: 'Cible',
      reasonCol: 'Motif',
      statusCol: 'Statut',
      decisionCol: 'Décision',
      reviewBtn: 'Examiner',
      reviewAria: (reportId) =>
        `Marquer le signalement ${reportId} comme examiné`,
      reviewedStatus: (reportId) => `Signalement ${reportId} marqué EXAMINÉ`,
      actionBtn: 'Sanctionner',
      actionAria: (reportId) => `Sanctionner le signalement ${reportId}`,
      actionedStatus: (reportId) => `Signalement ${reportId} sanctionné`,
      dismissBtn: 'Rejeter',
      dismissAria: (reportId) => `Rejeter le signalement ${reportId}`,
      dismissedStatus: (reportId) => `Signalement ${reportId} rejeté`,
      noReports: 'Aucun signalement d’abus en attente.',
      suspendFormAria: 'Formulaire de suspension utilisateur',
      suspendHeading: 'Suspendre un compte utilisateur',
      suspendUserIdLabel: 'ID utilisateur cible',
      suspendUserIdAria: 'ID utilisateur à suspendre',
      suspendDurationLabel: 'Durée (jours, vide pour indéterminée)',
      suspendDurationAria: 'Durée de suspension en jours',
      suspendReasonLabel: 'Motif de suspension',
      suspendReasonAria: 'Motif d’audit de suspension',
      suspendSubmitBtn: 'Suspendre l’utilisateur',
      suspendSubmitAria: 'Suspendre l’utilisateur',
      suspendUserAndReasonRequired:
        'L’ID utilisateur cible et le motif de suspension sont requis.',
      suspendDurationInvalid:
        'La durée de suspension doit être un nombre positif de jours.',
      suspendedStatus: (userId) => `Utilisateur ${userId} suspendu`,
    },
    auditLog: {
      heading: 'Journal d’audit immuable',
      immutableBadgeStrong: 'Ajout seul · Journal d’audit immuable',
      immutableBadgeRest:
        'Les entrées ne peuvent être ni modifiées ni supprimées.',
      filterActionLabel: 'Filtrer par action',
      filterActionAria: 'Filtrer le journal d’audit par action',
      allActions: 'Toutes les actions',
      filterTargetLabel: 'Filtrer par type de cible',
      filterTargetAria: 'Filtrer le journal d’audit par type de cible',
      tableAria: 'Tableau du journal d’audit admin immuable',
      timestampCol: 'Horodatage',
      actorCol: 'Acteur',
      roleCol: 'Rôle',
      actionCol: 'Action',
      targetCol: 'Cible',
      reasonCol: 'Motif',
      noLogs: 'Aucune entrée du journal ne correspond au filtre.',
    },
    roles: {
      heading: 'Gestion des rôles administrateur',
      formAria: 'Formulaire d’attribution de rôle administrateur',
      userIdLabel: 'ID utilisateur',
      userIdAria: 'ID utilisateur admin cible',
      roleLabel: 'Rôle',
      roleAria: 'Sélection du rôle administrateur',
      reasonLabel: 'Motif d’audit',
      reasonAria: 'Motif d’audit d’attribution de rôle',
      assignBtn: 'Attribuer le rôle',
      assignAria: 'Attribuer un rôle administrateur',
      userAndReasonRequired: 'L’ID utilisateur cible et le motif sont requis.',
      assignedStatus: (role, userId) => `Rôle ${role} attribué à ${userId}`,
      tableAria: 'Tableau des attributions de rôles administrateur',
      grantedAtCol: 'Accordé le',
      statusCol: 'Statut',
      actionCol: 'Action',
      activeStatus: 'ACTIF',
      revokedStatus: 'RÉVOQUÉ',
      revokeBtn: 'Révoquer',
      revokeAria: (userId) => `Révoquer le rôle de ${userId}`,
      defaultRevokeReason: 'Rôle révoqué par SUPER_ADMIN',
      revokedStatusMsg: (userId) => `Rôle révoqué pour ${userId}`,
      noRoles: 'Aucune attribution de rôle administrateur trouvée.',
    },
  },
};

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
  locale?: AdminWebLocale;
  theme?: AdminWebTheme;
  onLocaleChange?: (locale: AdminWebLocale) => void;
  onThemeChange?: (theme: AdminWebTheme) => void;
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
    locale: initialLocale = 'en',
    theme: initialTheme = 'light',
    onLocaleChange,
    onThemeChange,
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

  const normalizedInitialLocale: AdminWebLocale =
    initialLocale === 'fr' ? 'fr' : 'en';
  const normalizedInitialTheme: AdminWebTheme =
    initialTheme === 'dark' ? 'dark' : 'light';
  const [localeOverride, setLocaleOverride] = useState<{
    base: AdminWebLocale;
    value: AdminWebLocale;
  } | null>(null);
  const [themeOverride, setThemeOverride] = useState<{
    base: AdminWebTheme;
    value: AdminWebTheme;
  } | null>(null);
  const locale: AdminWebLocale =
    localeOverride && localeOverride.base === normalizedInitialLocale
      ? localeOverride.value
      : normalizedInitialLocale;
  const theme: AdminWebTheme =
    themeOverride && themeOverride.base === normalizedInitialTheme
      ? themeOverride.value
      : normalizedInitialTheme;

  const t = ADMIN_COPY[locale];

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
    ADMIN_COPY[initialLocale === 'fr' ? 'fr' : 'en'].moderation.defaultReason,
  );
  const [suspendTargetUserId, setSuspendTargetUserId] = useState<string>('');
  const [suspendDurationDays, setSuspendDurationDays] = useState<string>('7');
  const [suspendReason, setSuspendReason] = useState<string>('');

  const selectLocale = (nextLocale: AdminWebLocale) => {
    setLocaleOverride({ base: normalizedInitialLocale, value: nextLocale });
    setModerationReason((prev) =>
      prev === ADMIN_COPY[locale].moderation.defaultReason
        ? ADMIN_COPY[nextLocale].moderation.defaultReason
        : prev,
    );
    if (typeof document !== 'undefined') {
      document.documentElement.lang = nextLocale;
    }
    onLocaleChange?.(nextLocale);
  };

  const toggleTheme = () => {
    const nextTheme: AdminWebTheme = theme === 'dark' ? 'light' : 'dark';
    setThemeOverride({ base: normalizedInitialTheme, value: nextTheme });
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = nextTheme;
    }
    persistAdminStorageValue(ADMIN_THEME_STORAGE_KEY, nextTheme);
    onThemeChange?.(nextTheme);
  };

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
      setErrorMessage(err instanceof Error ? err.message : t.actionFailed);
    }
  }

  const heading = (
    <h1>
      <span className="visually-hidden">{t.appTitle}</span>
      <span className="product-area" aria-hidden="true">
        {locale === 'fr' ? 'Administration' : 'Admin Console'}
      </span>
    </h1>
  );

  // Explicit RBAC Access Denied Gate when actorRole is null (§185)
  if (!actorRole) {
    return (
      <main aria-label={t.appTitle} data-testid="admin-web-root" lang={locale}>
        <header>{heading}</header>
        <section
          role="alert"
          aria-live="assertive"
          data-testid="admin-access-denied"
        >
          <h2>{t.accessDeniedHeading}</h2>
          <p>{t.accessDeniedBody}</p>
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
    <main aria-label={t.appTitle} data-testid="admin-web-root" lang={locale}>
      <header>
        {heading}
        <div className="header-controls">
          <p data-testid="admin-actor-badge">
            {t.signedInAs} {actorLabel ?? actorId ?? t.defaultActor} ·{' '}
            {t.roleLabel}: <strong>{actorRole}</strong>
          </p>
          <button
            type="button"
            data-testid="admin-theme-toggle"
            aria-label={t.themeToggleLabel}
            aria-pressed={theme === 'dark'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? t.lightThemeLabel : t.darkThemeLabel}
          </button>
          <div role="group" aria-label={t.localeGroupLabel}>
            <button
              type="button"
              data-testid="admin-locale-en"
              aria-pressed={locale === 'en'}
              onClick={() => selectLocale('en')}
            >
              EN
            </button>
            <button
              type="button"
              data-testid="admin-locale-fr"
              aria-pressed={locale === 'fr'}
              onClick={() => selectLocale('fr')}
            >
              FR
            </button>
          </div>
        </div>
      </header>

      <nav aria-label={t.navLabel}>
        <div role="tablist" aria-label={t.tablistLabel}>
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
                {t.tabs[tab]}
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
          <h2>{t.food.heading}</h2>
          {isFoodReadOnly ? (
            <p data-testid="food-readonly-badge">
              {t.food.readOnlyBadge(actorRole)}
            </p>
          ) : (
            <div>
              <label htmlFor="admin-food-reason">
                {t.food.auditReasonLabel}
              </label>
              <input
                id="admin-food-reason"
                type="text"
                aria-label={t.food.auditReasonAria}
                placeholder={t.food.auditReasonPlaceholder}
                value={foodReason}
                onChange={(event) => setFoodReason(event.target.value)}
              />
            </div>
          )}

          <table aria-label={t.food.tableAria}>
            <thead>
              <tr>
                <th scope="col">{t.food.foodIdCol}</th>
                <th scope="col">{t.food.nameCol}</th>
                <th scope="col">{t.food.providerCol}</th>
                <th scope="col">{t.food.statusCol}</th>
                {!isFoodReadOnly ? (
                  <th scope="col">{t.food.actionsCol}</th>
                ) : null}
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
                            aria-label={t.food.verifyAria(food.name)}
                            data-testid={`verify-food-${food.foodId}`}
                            onClick={() => {
                              const trimmedReason = foodReason.trim();
                              if (!trimmedReason) {
                                setErrorMessage(t.food.auditReasonRequired);
                                return;
                              }
                              void runAction(
                                t.food.verifiedStatus(food.foodId),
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
                            {t.food.verifyBtn}
                          </button>
                        ) : null}

                        {canDisableFood ? (
                          <button
                            disabled={!onDisableFood}
                            type="button"
                            aria-label={t.food.disableAria(food.name)}
                            data-testid={`disable-food-${food.foodId}`}
                            onClick={() => {
                              const trimmedReason = foodReason.trim();
                              if (!trimmedReason) {
                                setErrorMessage(t.food.auditReasonRequired);
                                return;
                              }
                              void runAction(
                                t.food.disabledStatus(food.foodId),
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
                            {t.food.disableBtn}
                          </button>
                        ) : null}

                        {canMergeFood ? (
                          <span>
                            <input
                              type="text"
                              aria-label={t.food.canonicalAria(food.name)}
                              placeholder={t.food.canonicalPlaceholder}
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
                              aria-label={t.food.mergeAria(food.name)}
                              data-testid={`merge-food-${food.foodId}`}
                              onClick={() => {
                                const trimmedReason = foodReason.trim();
                                const trimmedTarget = mergeTarget.trim();
                                if (!trimmedReason) {
                                  setErrorMessage(t.food.auditReasonRequired);
                                  return;
                                }
                                if (!trimmedTarget) {
                                  setErrorMessage(t.food.canonicalRequired);
                                  return;
                                }
                                void runAction(
                                  t.food.mergedStatus(
                                    food.foodId,
                                    trimmedTarget,
                                  ),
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
                              {t.food.mergeBtn}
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
                  <td colSpan={isFoodReadOnly ? 4 : 5}>{t.food.noFoods}</td>
                </tr>
              ) : null}
            </tbody>
          </table>

          <h3>{t.food.reportsHeading}</h3>
          <table aria-label={t.food.reportsTableAria}>
            <thead>
              <tr>
                <th scope="col">{t.food.reportIdCol}</th>
                <th scope="col">{t.food.foodCol}</th>
                <th scope="col">{t.food.providerCol}</th>
                <th scope="col">{t.food.reasonCol}</th>
                <th scope="col">{t.food.statusCol}</th>
                {canResolveFoodReports ? (
                  <th scope="col">{t.food.actionsCol}</th>
                ) : null}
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
                        aria-label={t.food.resolveAria(report.id)}
                        data-testid={`resolve-food-report-${report.id}`}
                        onClick={() => {
                          const trimmedReason = foodReason.trim();
                          if (!trimmedReason) {
                            setErrorMessage(t.food.auditReasonRequired);
                            return;
                          }
                          void runAction(
                            t.food.resolvedStatus(report.id),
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
                        {t.food.resolveBtn}
                      </button>
                      <button
                        disabled={!onResolveFoodReport}
                        type="button"
                        aria-label={t.food.markSubmittedAria(report.id)}
                        data-testid={`submit-food-report-${report.id}`}
                        onClick={() => {
                          const trimmedReason = foodReason.trim();
                          if (!trimmedReason) {
                            setErrorMessage(t.food.auditReasonRequired);
                            return;
                          }
                          void runAction(
                            t.food.submittedStatus(report.id),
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
                        {t.food.markSubmittedBtn}
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
              {foodReports.length === 0 ? (
                <tr>
                  <td colSpan={canResolveFoodReports ? 6 : 5}>
                    {t.food.noReports}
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
          <h2>{t.content.heading}</h2>
          <form
            aria-label={t.content.formAria}
            onSubmit={(event) => {
              event.preventDefault();
              if (!onRecordContentAction) return;
              const trimmedTarget = contentTargetId.trim();
              const trimmedReason = contentReason.trim();
              if (!trimmedTarget || !trimmedReason) {
                setErrorMessage(t.content.targetAndReasonRequired);
                return;
              }
              void runAction(
                t.content.recordedStatus(effectiveContentAction, trimmedTarget),
                async () => {
                  await onRecordContentAction?.({
                    action: effectiveContentAction,
                    targetId: trimmedTarget,
                    reason: trimmedReason,
                    details: {
                      summary:
                        contentSummary.trim() || t.content.defaultSummary,
                    },
                  });
                },
              );
            }}
          >
            <div>
              <label htmlFor="content-action-select">
                {t.content.domainLabel}
              </label>
              <select
                id="content-action-select"
                aria-label={t.content.domainAria}
                value={effectiveContentAction}
                onChange={(event) =>
                  setContentAction(event.target.value as ContentCatalogAction)
                }
              >
                {permittedContentActions.map((action) => (
                  <option key={action} value={action}>
                    {t.contentActions[action]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="content-target-id">
                {t.content.targetIdLabel}
              </label>
              <input
                id="content-target-id"
                type="text"
                aria-label={t.content.targetIdAria}
                value={contentTargetId}
                onChange={(event) => setContentTargetId(event.target.value)}
              />
            </div>

            <div>
              <label htmlFor="content-summary">{t.content.summaryLabel}</label>
              <input
                id="content-summary"
                type="text"
                aria-label={t.content.summaryAria}
                value={contentSummary}
                onChange={(event) => setContentSummary(event.target.value)}
              />
            </div>

            <div>
              <label htmlFor="content-reason">{t.content.reasonLabel}</label>
              <input
                id="content-reason"
                type="text"
                aria-label={t.content.reasonAria}
                value={contentReason}
                onChange={(event) => setContentReason(event.target.value)}
              />
            </div>

            <button
              disabled={!onRecordContentAction}
              type="submit"
              aria-label={t.content.submitAria}
              data-testid="submit-content-action"
            >
              {t.content.submitBtn}
            </button>
          </form>

          {contentItems.length > 0 ? (
            <table aria-label={t.content.itemsTableAria}>
              <thead>
                <tr>
                  <th scope="col">{t.content.idCol}</th>
                  <th scope="col">{t.content.domainCol}</th>
                  <th scope="col">{t.content.titleCol}</th>
                  <th scope="col">{t.content.summaryCol}</th>
                </tr>
              </thead>
              <tbody>
                {contentItems.map((item) => (
                  <tr key={`${item.action}:${item.id}`}>
                    <td>{item.id}</td>
                    <td>{t.contentActions[item.action]}</td>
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
          <h2>{t.moderation.heading}</h2>

          {canReviewAbuseReports ? (
            <div>
              <div>
                <label htmlFor="moderation-reason">
                  {t.moderation.reasonLabel}
                </label>
                <input
                  id="moderation-reason"
                  type="text"
                  aria-label={t.moderation.reasonAria}
                  value={moderationReason}
                  onChange={(event) => setModerationReason(event.target.value)}
                />
              </div>

              <table aria-label={t.moderation.tableAria}>
                <thead>
                  <tr>
                    <th scope="col">{t.moderation.reportIdCol}</th>
                    <th scope="col">{t.moderation.targetCol}</th>
                    <th scope="col">{t.moderation.reasonCol}</th>
                    <th scope="col">{t.moderation.statusCol}</th>
                    <th scope="col">{t.moderation.decisionCol}</th>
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
                          aria-label={t.moderation.reviewAria(report.id)}
                          data-testid={`review-abuse-report-${report.id}`}
                          onClick={() => {
                            const trimmedReason = moderationReason.trim();
                            if (!trimmedReason) {
                              setErrorMessage(t.moderation.reasonRequired);
                              return;
                            }
                            void runAction(
                              t.moderation.reviewedStatus(report.id),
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
                          {t.moderation.reviewBtn}
                        </button>
                        <button
                          disabled={!onModerateAbuseReport}
                          type="button"
                          aria-label={t.moderation.actionAria(report.id)}
                          data-testid={`action-abuse-report-${report.id}`}
                          onClick={() => {
                            const trimmedReason = moderationReason.trim();
                            if (!trimmedReason) {
                              setErrorMessage(t.moderation.reasonRequired);
                              return;
                            }
                            void runAction(
                              t.moderation.actionedStatus(report.id),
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
                          {t.moderation.actionBtn}
                        </button>
                        <button
                          disabled={!onModerateAbuseReport}
                          type="button"
                          aria-label={t.moderation.dismissAria(report.id)}
                          data-testid={`dismiss-abuse-report-${report.id}`}
                          onClick={() => {
                            const trimmedReason = moderationReason.trim();
                            if (!trimmedReason) {
                              setErrorMessage(t.moderation.reasonRequired);
                              return;
                            }
                            void runAction(
                              t.moderation.dismissedStatus(report.id),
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
                          {t.moderation.dismissBtn}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {abuseReports.length === 0 ? (
                    <tr>
                      <td colSpan={5}>{t.moderation.noReports}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          ) : null}

          {canManageUsers ? (
            <form
              aria-label={t.moderation.suspendFormAria}
              onSubmit={(event) => {
                event.preventDefault();
                if (!onSuspendUser) return;
                const trimmedUserId = suspendTargetUserId.trim();
                const trimmedReason = suspendReason.trim();
                if (!trimmedUserId || !trimmedReason) {
                  setErrorMessage(t.moderation.suspendUserAndReasonRequired);
                  return;
                }
                const parsedDays = suspendDurationDays.trim()
                  ? Number.parseInt(suspendDurationDays.trim(), 10)
                  : undefined;
                if (
                  parsedDays !== undefined &&
                  (!Number.isFinite(parsedDays) || parsedDays <= 0)
                ) {
                  setErrorMessage(t.moderation.suspendDurationInvalid);
                  return;
                }
                void runAction(
                  t.moderation.suspendedStatus(trimmedUserId),
                  async () => {
                    await onSuspendUser?.({
                      targetUserId: trimmedUserId,
                      reason: trimmedReason,
                      durationDays: parsedDays,
                    });
                  },
                );
              }}
            >
              <h3>{t.moderation.suspendHeading}</h3>
              <div>
                <label htmlFor="suspend-user-id">
                  {t.moderation.suspendUserIdLabel}
                </label>
                <input
                  id="suspend-user-id"
                  type="text"
                  aria-label={t.moderation.suspendUserIdAria}
                  value={suspendTargetUserId}
                  onChange={(event) =>
                    setSuspendTargetUserId(event.target.value)
                  }
                />
              </div>
              <div>
                <label htmlFor="suspend-duration-days">
                  {t.moderation.suspendDurationLabel}
                </label>
                <input
                  id="suspend-duration-days"
                  type="text"
                  aria-label={t.moderation.suspendDurationAria}
                  value={suspendDurationDays}
                  onChange={(event) =>
                    setSuspendDurationDays(event.target.value)
                  }
                />
              </div>
              <div>
                <label htmlFor="suspend-reason">
                  {t.moderation.suspendReasonLabel}
                </label>
                <input
                  id="suspend-reason"
                  type="text"
                  aria-label={t.moderation.suspendReasonAria}
                  value={suspendReason}
                  onChange={(event) => setSuspendReason(event.target.value)}
                />
              </div>
              <button
                disabled={!onSuspendUser}
                type="submit"
                aria-label={t.moderation.suspendSubmitAria}
                data-testid="submit-suspend-user"
              >
                {t.moderation.suspendSubmitBtn}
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
          <h2>{t.auditLog.heading}</h2>
          <p data-testid="audit-log-immutable-badge">
            <strong>{t.auditLog.immutableBadgeStrong}</strong> —{' '}
            {t.auditLog.immutableBadgeRest}
          </p>

          <div>
            <label htmlFor="audit-action-filter">
              {t.auditLog.filterActionLabel}
            </label>
            <select
              id="audit-action-filter"
              aria-label={t.auditLog.filterActionAria}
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
              <option value="ALL">{t.auditLog.allActions}</option>
              {ADMIN_ACTION_TYPES.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </select>

            <label htmlFor="audit-target-type-filter">
              {t.auditLog.filterTargetLabel}
            </label>
            <input
              id="audit-target-type-filter"
              type="text"
              aria-label={t.auditLog.filterTargetAria}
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

          <table aria-label={t.auditLog.tableAria}>
            <thead>
              <tr>
                <th scope="col">{t.auditLog.timestampCol}</th>
                <th scope="col">{t.auditLog.actorCol}</th>
                <th scope="col">{t.auditLog.roleCol}</th>
                <th scope="col">{t.auditLog.actionCol}</th>
                <th scope="col">{t.auditLog.targetCol}</th>
                <th scope="col">{t.auditLog.reasonCol}</th>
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
                  <td colSpan={6}>{t.auditLog.noLogs}</td>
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
          <h2>{t.roles.heading}</h2>

          <form
            aria-label={t.roles.formAria}
            onSubmit={(event) => {
              event.preventDefault();
              if (!onAssignAdminRole) return;
              const trimmedUserId = roleTargetUserId.trim();
              const trimmedReason = roleReason.trim();
              if (!trimmedUserId || !trimmedReason) {
                setErrorMessage(t.roles.userAndReasonRequired);
                return;
              }
              void runAction(
                t.roles.assignedStatus(roleSelection, trimmedUserId),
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
              <label htmlFor="role-target-user-id">{t.roles.userIdLabel}</label>
              <input
                id="role-target-user-id"
                type="text"
                aria-label={t.roles.userIdAria}
                value={roleTargetUserId}
                onChange={(event) => setRoleTargetUserId(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="role-select">{t.roles.roleLabel}</label>
              <select
                id="role-select"
                aria-label={t.roles.roleAria}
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
              <label htmlFor="role-reason">{t.roles.reasonLabel}</label>
              <input
                id="role-reason"
                type="text"
                aria-label={t.roles.reasonAria}
                value={roleReason}
                onChange={(event) => setRoleReason(event.target.value)}
              />
            </div>
            <button
              disabled={!onAssignAdminRole}
              type="submit"
              aria-label={t.roles.assignAria}
              data-testid="submit-assign-role"
            >
              {t.roles.assignBtn}
            </button>
          </form>

          <table aria-label={t.roles.tableAria}>
            <thead>
              <tr>
                <th scope="col">{t.roles.userIdLabel}</th>
                <th scope="col">{t.roles.roleLabel}</th>
                <th scope="col">{t.roles.grantedAtCol}</th>
                <th scope="col">{t.roles.statusCol}</th>
                <th scope="col">{t.roles.actionCol}</th>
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
                  <td>
                    {assignment.revokedAt
                      ? t.roles.revokedStatus
                      : t.roles.activeStatus}
                  </td>
                  <td>
                    {!assignment.revokedAt ? (
                      <button
                        disabled={!onRevokeAdminRole}
                        type="button"
                        aria-label={t.roles.revokeAria(assignment.userId)}
                        data-testid={`revoke-role-${assignment.userId}`}
                        onClick={() => {
                          const trimmedReason =
                            roleReason.trim() || t.roles.defaultRevokeReason;
                          void runAction(
                            t.roles.revokedStatusMsg(assignment.userId),
                            async () => {
                              await onRevokeAdminRole?.({
                                targetUserId: assignment.userId,
                                reason: trimmedReason,
                              });
                            },
                          );
                        }}
                      >
                        {t.roles.revokeBtn}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {adminRoles.length === 0 ? (
                <tr>
                  <td colSpan={5}>{t.roles.noRoles}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </section>
      ) : null}
    </main>
  );
}
