import type {
  BillingProvider as BillingProviderKind,
  SubscriptionTier,
} from '../types/ecosystemPlatform';
import { DomainError } from '../utils/errors';

export type BillingPurchaseStatus =
  | 'PENDING_SERVER_VERIFICATION'
  | 'CANCELLED'
  | 'CONFIG_REQUIRED'
  | 'UNAVAILABLE';

export type BillingRestoreStatus =
  | 'PENDING_SERVER_VERIFICATION'
  | 'NO_PURCHASES_FOUND'
  | 'CONFIG_REQUIRED'
  | 'UNAVAILABLE';

export interface BillingOfferingPackage {
  packageId: string;
  tier: Exclude<SubscriptionTier, 'FREE'>;
  billingPeriod: 'MONTHLY' | 'ANNUAL';
  displayPrice: string;
  currencyCode: string;
  trialDays?: number;
}

export interface BillingOfferingsResult {
  status: 'OK' | 'CONFIG_REQUIRED' | 'UNAVAILABLE';
  offerings: BillingOfferingPackage[];
  message?: string;
}

export interface BillingPurchaseResult {
  status: BillingPurchaseStatus;
  receiptToken?: string;
  transactionId?: string;
  message?: string;
}

export interface BillingRestoreResult {
  status: BillingRestoreStatus;
  receiptTokens?: string[];
  message?: string;
}

export type FeatureAccessDisplayState = 'ACTIVE' | 'BETA_INCLUDED' | 'DISABLED';

/**
 * Resolves the honest user-facing availability state of a feature flag.
 * While store billing is unconfigured (open beta), tier-gated features that are
 * not blocked by a kill-switch or server deny are honestly surfaced as
 * `BETA_INCLUDED` instead of falsely saying "Disabled / PRO required".
 */
export function resolveBillingFeatureDisplayState(input: {
  billingConfigured: boolean;
  enabled: boolean;
  reason: string;
}): FeatureAccessDisplayState {
  if (input.enabled) return 'ACTIVE';
  if (
    !input.billingConfigured &&
    (input.reason === 'TIER_REQUIRED' ||
      input.reason === 'SUBSCRIPTION_INACTIVE')
  ) {
    return 'BETA_INCLUDED';
  }
  return 'DISABLED';
}

/**
 * Abstraction for store billing / RevenueCat adapters (§160).
 * Purchase & restore operations may only yield receipts for server verification;
 * clients MUST NEVER grant paid entitlements locally.
 */
export interface BillingProvider {
  readonly id: string;
  readonly name?: string;
  isConfigured(): boolean;
  isPaywallEnforced?(): boolean;
  fetchOfferings(): Promise<BillingOfferingsResult>;
  purchasePackage(packageId: string): Promise<BillingPurchaseResult>;
  restorePurchases(): Promise<BillingRestoreResult>;
}

/**
 * Default honest billing provider used until RevenueCat / App Store / Play Billing
 * server verification is configured (§160). Never fabricates receipts or grants local access.
 */
export class UnconfiguredBillingProvider implements BillingProvider {
  readonly id: string;
  readonly name: string;

  constructor(
    options: {
      id?: string;
      name?: string;
    } = {},
  ) {
    this.id = options.id?.trim() || 'unconfigured';
    this.name = options.name?.trim() || 'Unconfigured Billing Provider';
  }

  isConfigured(): boolean {
    return false;
  }

  isPaywallEnforced(): boolean {
    return false;
  }

  async fetchOfferings(): Promise<BillingOfferingsResult> {
    return {
      status: 'CONFIG_REQUIRED',
      offerings: [],
      message:
        'Billing backend verification (RevenueCat / App Store / Play Billing) is not configured.',
    };
  }

  async purchasePackage(packageId: string): Promise<BillingPurchaseResult> {
    const trimmed = packageId.trim();
    return {
      status: 'CONFIG_REQUIRED',
      message: `Cannot purchase "${trimmed || 'unknown'}" until server-verified billing is configured.`,
    };
  }

  async restorePurchases(): Promise<BillingRestoreResult> {
    return {
      status: 'CONFIG_REQUIRED',
      message:
        'Cannot restore purchases until server-verified billing is configured.',
    };
  }
}

export const unconfiguredBillingProvider = new UnconfiguredBillingProvider();

export interface ServerVerificationContext {
  source?: 'SERVER_PULL' | 'SERVER_WEBHOOK' | 'CLIENT' | 'LOCAL' | string;
  serverVerified?: boolean;
  verifiedAt?: string | null;
  tier?: SubscriptionTier;
  billingProvider?: BillingProviderKind;
}

const TRUSTED_SERVER_SOURCES = new Set<string>([
  'SERVER_PULL',
  'SERVER_WEBHOOK',
]);

/**
 * Guard enforcing the server-authoritative billing invariant (§158–§160, §174).
 * Throws `DomainError('BILLING_SERVER_VERIFICATION_REQUIRED')` whenever a client
 * attempts to self-grant a subscription or entitlement without a server-verified pull payload.
 */
export function assertServerVerifiedGrant(
  context: ServerVerificationContext | null | undefined,
): void {
  if (!context) {
    throw new DomainError('BILLING_SERVER_VERIFICATION_REQUIRED');
  }

  if (context.serverVerified !== true) {
    throw new DomainError('BILLING_SERVER_VERIFICATION_REQUIRED');
  }

  if (!context.source || !TRUSTED_SERVER_SOURCES.has(context.source)) {
    throw new DomainError('BILLING_SERVER_VERIFICATION_REQUIRED');
  }

  if (
    typeof context.verifiedAt !== 'string' ||
    context.verifiedAt.trim().length === 0 ||
    Number.isNaN(Date.parse(context.verifiedAt))
  ) {
    throw new DomainError('BILLING_SERVER_VERIFICATION_REQUIRED');
  }

  if (
    context.tier &&
    context.tier !== 'FREE' &&
    context.billingProvider === 'NONE'
  ) {
    throw new DomainError('BILLING_SERVER_VERIFICATION_REQUIRED');
  }
}
