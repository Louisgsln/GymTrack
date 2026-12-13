import type {
  BarcodeFormat,
  CanonicalFoodItem,
  FoodProviderId,
} from '../../../types/nutrition';
import { DomainError } from '../../../utils/errors';

export type ProviderStatus =
  'OK' | 'OFFLINE' | 'CONFIG_REQUIRED' | 'RATE_LIMITED' | 'UNAVAILABLE';

export interface ProviderResult<T> {
  provider: FoodProviderId;
  status: ProviderStatus;
  data: T;
  fromCache?: boolean;
  hasMore?: boolean;
  message?: string;
}

export interface ProviderSearchOptions {
  limit?: number;
  offset?: number;
  country?: string;
  language?: string;
  signal?: AbortSignal;
}

export interface ProviderLookupOptions {
  country?: string;
  language?: string;
  signal?: AbortSignal;
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface FoodProvider {
  readonly id: FoodProviderId;
  readonly supportsBarcode: boolean;
  search(
    query: string,
    options?: ProviderSearchOptions,
  ): Promise<ProviderResult<CanonicalFoodItem[]>>;
  lookupBarcode(
    barcode: string,
    options?: ProviderLookupOptions,
  ): Promise<ProviderResult<CanonicalFoodItem | null>>;
  getById(
    externalId: string,
    options?: ProviderLookupOptions,
  ): Promise<ProviderResult<CanonicalFoodItem | null>>;
}

/**
 * Normalize text for food search: strip diacritics, lowercase, replace punctuation
 * with spaces, and collapse whitespace.
 */
export function normalizeFoodSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export interface ParsedBarcode {
  code: string;
  format: BarcodeFormat;
  expandedUpcA?: string;
}

function isValidGs1CheckDigit(digits: string): boolean {
  if (!/^\d+$/.test(digits) || digits.length < 2) return false;
  const checkDigit = Number(digits[digits.length - 1]);
  let sum = 0;
  let weight = 3;
  for (let i = digits.length - 2; i >= 0; i -= 1) {
    sum += Number(digits[i]) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  const expected = (10 - (sum % 10)) % 10;
  return checkDigit === expected;
}

/** Expand an 8-digit UPC-E barcode (number system + 6 body digits + check) to 12-digit UPC-A. */
export function expandUpcEToUpcA(upcE: string): string | null {
  if (!/^[01]\d{7}$/.test(upcE)) return null;
  const ns = upcE[0]!;
  const d1 = upcE[1]!;
  const d2 = upcE[2]!;
  const d3 = upcE[3]!;
  const d4 = upcE[4]!;
  const d5 = upcE[5]!;
  const d6 = upcE[6]!;
  const check = upcE[7]!;

  if (d6 === '0' || d6 === '1' || d6 === '2') {
    return `${ns}${d1}${d2}${d6}0000${d3}${d4}${d5}${check}`;
  }
  if (d6 === '3') {
    return `${ns}${d1}${d2}${d3}00000${d4}${d5}${check}`;
  }
  if (d6 === '4') {
    return `${ns}${d1}${d2}${d3}${d4}00000${d5}${check}`;
  }
  return `${ns}${d1}${d2}${d3}${d4}${d5}0000${d6}${check}`;
}

/**
 * Validate and normalize a retail barcode (EAN-8, EAN-13, UPC-A, or UPC-E)
 * with GS1 checksum verification. Throws `DomainError('INVALID_BARCODE')` if invalid.
 */
export function parseBarcode(raw: string): ParsedBarcode {
  const cleaned = raw.trim().replace(/[\s-]+/g, '');
  if (!/^\d+$/.test(cleaned)) {
    throw new DomainError('INVALID_BARCODE');
  }
  if (cleaned.length === 13) {
    if (!isValidGs1CheckDigit(cleaned)) {
      throw new DomainError('INVALID_BARCODE');
    }
    return { code: cleaned, format: 'EAN_13' };
  }
  if (cleaned.length === 12) {
    if (!isValidGs1CheckDigit(cleaned)) {
      throw new DomainError('INVALID_BARCODE');
    }
    return { code: cleaned, format: 'UPC_A' };
  }
  if (cleaned.length === 8) {
    if (isValidGs1CheckDigit(cleaned)) {
      return { code: cleaned, format: 'EAN_8' };
    }
    const expanded = expandUpcEToUpcA(cleaned);
    if (expanded && isValidGs1CheckDigit(expanded)) {
      return { code: cleaned, format: 'UPC_E', expandedUpcA: expanded };
    }
    throw new DomainError('INVALID_BARCODE');
  }
  throw new DomainError('INVALID_BARCODE');
}

/** Validate and return canonical digit-only barcode string. Throws `DomainError('INVALID_BARCODE')`. */
export function normalizeBarcode(raw: string): string {
  return parseBarcode(raw).code;
}

/** Return the validated barcode format. Throws `DomainError('INVALID_BARCODE')`. */
export function detectBarcodeFormat(raw: string): BarcodeFormat {
  return parseBarcode(raw).format;
}
