import type { GroceryItem, GroceryList } from '../types/planningPhotos';
import { DomainError } from '../utils/errors';

export type GroceryCartExportStatus =
  'OK' | 'CONFIG_REQUIRED' | 'OFFLINE' | 'UNAVAILABLE';

export interface GroceryCartExportResult {
  status: GroceryCartExportStatus;
  checkoutUrl?: string;
  unmatchedItems?: string[];
  message?: string;
}

/**
 * Abstraction for authorized grocery retailer cart integrations (§124).
 * Implementations must never scrape third-party storefronts or fabricate live carts.
 */
export interface GroceryProvider {
  readonly id: string;
  readonly name: string;
  isConfigured(): boolean;
  exportCart(
    list: GroceryList,
    items: readonly GroceryItem[],
  ): Promise<GroceryCartExportResult>;
}

/**
 * Default honest provider returned when no authorized retailer integration is configured (§124).
 * Zero scraping, zero fake checkout links.
 */
export class UnconfiguredGroceryProvider implements GroceryProvider {
  readonly id: string;
  readonly name: string;

  constructor(
    options: {
      id?: string;
      name?: string;
    } = {},
  ) {
    this.id = options.id?.trim() || 'unconfigured';
    this.name = options.name?.trim() || 'Unconfigured Retailer Provider';
  }

  isConfigured(): boolean {
    return false;
  }

  async exportCart(
    list: GroceryList,
    items: readonly GroceryItem[],
  ): Promise<GroceryCartExportResult> {
    const activeUnchecked = items
      .filter(
        (item) => !item.deletedAt && !item.checked && !item.alreadyInPantry,
      )
      .map((item) => item.name);

    return {
      status: 'CONFIG_REQUIRED',
      unmatchedItems: activeUnchecked,
      message: `No authorized grocery retailer integration is configured for "${list.name}".`,
    };
  }
}

export const unconfiguredGroceryProvider = new UnconfiguredGroceryProvider();

/**
 * Registry allowing authorized grocery retailer adapters to register cleanly (§124).
 * Falls back to `UnconfiguredGroceryProvider` whenever no configured adapter is active.
 */
export class GroceryProviderRegistry {
  private readonly providers = new Map<string, GroceryProvider>();
  private defaultProviderId: string | null = null;
  private readonly fallback: GroceryProvider;

  constructor(fallback: GroceryProvider = unconfiguredGroceryProvider) {
    this.fallback = fallback;
  }

  register(
    provider: GroceryProvider,
    options?: { setAsDefault?: boolean },
  ): void {
    const id = provider.id.trim();
    const name = provider.name.trim();
    if (!id || !name) {
      throw new DomainError('PROVIDER_NOT_CONFIGURED');
    }
    this.providers.set(id, provider);
    if (options?.setAsDefault || this.defaultProviderId === null) {
      this.defaultProviderId = id;
    }
  }

  unregister(providerId: string): boolean {
    const removed = this.providers.delete(providerId);
    if (removed && this.defaultProviderId === providerId) {
      const next = this.providers.keys().next();
      this.defaultProviderId = next.done ? null : next.value;
    }
    return removed;
  }

  get(providerId: string): GroceryProvider | null {
    return this.providers.get(providerId) ?? null;
  }

  list(): GroceryProvider[] {
    return [...this.providers.values()];
  }

  setDefault(providerId: string): void {
    if (!this.providers.has(providerId)) {
      throw new DomainError('PROVIDER_NOT_CONFIGURED');
    }
    this.defaultProviderId = providerId;
  }

  getDefault(): GroceryProvider {
    if (this.defaultProviderId) {
      const candidate = this.providers.get(this.defaultProviderId);
      if (candidate) {
        return candidate;
      }
    }
    return this.fallback;
  }

  /**
   * Returns the default provider if configured, otherwise the first configured registered provider,
   * or the unconfigured fallback when no authorized integration is available.
   */
  getActiveProvider(): GroceryProvider {
    const preferred = this.getDefault();
    if (preferred.isConfigured()) {
      return preferred;
    }
    for (const provider of this.providers.values()) {
      if (provider.isConfigured()) {
        return provider;
      }
    }
    return this.fallback;
  }
}

export function createDefaultGroceryProviderRegistry(): GroceryProviderRegistry {
  return new GroceryProviderRegistry(unconfiguredGroceryProvider);
}
