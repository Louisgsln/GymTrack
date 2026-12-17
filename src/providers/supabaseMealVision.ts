import type { AuthService } from '../services/auth';
import { isDeviceSession } from './deviceAuth';
import {
  clampConfidence,
  confidenceToLabel,
  type MealVisionDetectedItem,
  type MealVisionImageInput,
  type MealVisionProvider,
  type MealVisionResult,
} from './smartLogging';
import type { Nutrients } from '../types/nutrition';

const DEFAULT_EDGE_TIMEOUT_MS = 60_000;
const MAX_UPLOAD_WIDTH = 1280;
const JPEG_COMPRESS_QUALITY = 0.82;

export interface PreparedMealPhotoBase64 {
  base64: string;
  mimeType: string;
}

export type MealPhotoBase64Preparer = (
  input: MealVisionImageInput,
) => Promise<PreparedMealPhotoBase64 | null>;

export interface SupabaseEdgeMealVisionOptions {
  url?: string;
  anonKey?: string;
  fetchFn?: typeof fetch;
  prepareImageBase64?: MealPhotoBase64Preparer;
  timeoutMs?: number;
}

interface SmartLogEdgeItem {
  name?: unknown;
  quantity?: unknown;
  unit?: unknown;
  calories?: unknown;
  protein?: unknown;
  carbohydrates?: unknown;
  fat?: unknown;
  confidence?: unknown;
}

interface SmartLogEdgeResponse {
  provider?: unknown;
  items?: unknown;
  error?: { code?: unknown; message?: unknown };
}

/**
 * Resize/transcode meal photo to JPEG (stripping EXIF and converting iOS HEIC)
 * and return clean base64 payload for the `smart-logging` Edge Function.
 */
export async function defaultPrepareMealPhotoBase64(
  input: MealVisionImageInput,
): Promise<PreparedMealPhotoBase64 | null> {
  const uri = input.localUri?.trim() ?? '';
  if (!uri) return null;

  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(uri)) {
    const [header, data] = uri.split(',', 2);
    const mimeMatch = /^data:(image\/[a-z0-9.+-]+);base64$/i.exec(header ?? '');
    if (data && data.trim().length > 0) {
      return {
        base64: data.trim(),
        mimeType: mimeMatch?.[1]?.toLowerCase() ?? 'image/jpeg',
      };
    }
  }

  try {
    const manipulator = await import('expo-image-manipulator');
    const context = manipulator.ImageManipulator?.manipulate?.(uri);
    if (context) {
      context.resize({ width: MAX_UPLOAD_WIDTH });
      const rendered = await context.renderAsync();
      try {
        const saved = await rendered.saveAsync({
          format: manipulator.SaveFormat.JPEG,
          compress: JPEG_COMPRESS_QUALITY,
          base64: true,
        });
        if (
          typeof saved.base64 === 'string' &&
          saved.base64.trim().length > 0
        ) {
          return { base64: saved.base64.trim(), mimeType: 'image/jpeg' };
        }
      } finally {
        rendered.release?.();
        context.release?.();
      }
    }
  } catch {
    // Fall back to direct File base64 read if native manipulator is unavailable.
  }

  try {
    const fs = await import('expo-file-system');
    const file = new fs.File(uri);
    if (file.exists && typeof file.base64 === 'function') {
      const encoded = await file.base64();
      if (typeof encoded === 'string' && encoded.trim().length > 0) {
        return {
          base64: encoded.trim(),
          mimeType: input.mimeType?.trim() || 'image/jpeg',
        };
      }
    }
  } catch {
    // Unable to read local file.
  }

  return null;
}

function buildEstimatedNutrients(item: SmartLogEdgeItem): Nutrients {
  const nutrients: Nutrients = {};
  const add = (
    key: 'energy_kcal' | 'protein' | 'carbohydrates' | 'fat',
    raw: unknown,
    unit: 'kcal' | 'g',
  ) => {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
      nutrients[key] = { value: raw, unit };
    }
  };
  add('energy_kcal', item.calories, 'kcal');
  add('protein', item.protein, 'g');
  add('carbohydrates', item.carbohydrates, 'g');
  add('fat', item.fat, 'g');
  return nutrients;
}

function mapEdgeItemsToVisionItems(
  rawItems: unknown,
): MealVisionDetectedItem[] {
  if (!Array.isArray(rawItems)) return [];
  const items: MealVisionDetectedItem[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as SmartLogEdgeItem;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name) continue;
    const quantity =
      typeof raw.quantity === 'number' &&
      Number.isFinite(raw.quantity) &&
      raw.quantity > 0
        ? raw.quantity
        : 1;
    const unit =
      typeof raw.unit === 'string' && raw.unit.trim().length > 0
        ? raw.unit.trim()
        : 'serving';
    const confidence = clampConfidence(
      typeof raw.confidence === 'number' ? raw.confidence : 0.6,
    );
    const estimatedNutrients = buildEstimatedNutrients(raw);
    const estimatedGrams = unit.toLowerCase() === 'g' ? quantity : undefined;
    items.push({
      rawLabel: `${quantity} ${unit} ${name}`.trim(),
      foodName: name,
      quantity,
      unit,
      ...(estimatedGrams !== undefined ? { estimatedGrams } : {}),
      confidence,
      confidenceLabel: confidenceToLabel(confidence),
      ...(Object.keys(estimatedNutrients).length > 0
        ? { estimatedNutrients }
        : {}),
    });
  }
  return items;
}

/**
 * Cloud `MealVisionProvider` backed by the Supabase `smart-logging` Edge Function
 * (OpenAI GPT-6 Luna vision with server-side API key and zero client secrets).
 */
export function createSupabaseEdgeMealVisionProvider(
  auth: AuthService,
  options: SupabaseEdgeMealVisionOptions = {},
): MealVisionProvider {
  const baseUrl = (options.url ?? process.env.EXPO_PUBLIC_SUPABASE_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  const anonKey = (
    options.anonKey ??
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
    ''
  ).trim();
  const fetchFn = options.fetchFn ?? fetch;
  const prepareImageBase64 =
    options.prepareImageBase64 ?? defaultPrepareMealPhotoBase64;
  const timeoutMs = options.timeoutMs ?? DEFAULT_EDGE_TIMEOUT_MS;

  const getActiveCloudSession = () => {
    const session = auth.getState().session;
    if (!session || isDeviceSession(session) || !session.accessToken?.trim()) {
      return null;
    }
    return session;
  };

  return {
    id: 'supabase-smart-logging',
    name: 'Cime Meal Vision',

    isConfigured(): boolean {
      return (
        baseUrl.startsWith('https://') &&
        anonKey.length > 0 &&
        getActiveCloudSession() !== null
      );
    },

    async analyzeMealPhoto(
      input: MealVisionImageInput,
    ): Promise<MealVisionResult> {
      if (!baseUrl.startsWith('https://') || anonKey.length === 0) {
        return {
          status: 'CONFIG_REQUIRED',
          providerId: 'supabase-smart-logging',
          items: [],
          isEstimate: true,
          message: 'Supabase cloud backend is not configured.',
        };
      }

      let session = getActiveCloudSession();
      if (!session) {
        return {
          status: 'CONFIG_REQUIRED',
          providerId: 'supabase-smart-logging',
          items: [],
          isEstimate: true,
          message: 'Sign in with a cloud account to scan meal photos.',
        };
      }

      let refreshedBeforeRequest = false;
      if (Date.parse(session.expiresAt) <= Date.now() + 15_000) {
        try {
          const next = (await auth.refreshSession()).session;
          if (next && !isDeviceSession(next) && next.accessToken?.trim()) {
            session = next;
          }
          refreshedBeforeRequest = true;
        } catch {
          return {
            status: 'UNAVAILABLE',
            providerId: 'supabase-smart-logging',
            items: [],
            isEstimate: true,
            message: 'Session expired. Please sign in again.',
          };
        }
      }

      const prepared = await prepareImageBase64(input);
      if (!prepared) {
        return {
          status: 'UNAVAILABLE',
          providerId: 'supabase-smart-logging',
          items: [],
          isEstimate: true,
          message: 'Unable to read the selected meal photo.',
        };
      }

      const send = (accessToken: string) =>
        fetchFn(`${baseUrl}/functions/v1/smart-logging`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: anonKey,
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            mode: 'MEAL_SCAN',
            payload: {
              imageBase64: prepared.base64,
              mimeType: prepared.mimeType,
              locale: input.locale ?? 'fr',
            },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });

      let response: Response;
      try {
        response = await send(session.accessToken);
        if (response.status === 401 && !refreshedBeforeRequest) {
          const next = (await auth.refreshSession()).session;
          if (next && !isDeviceSession(next) && next.accessToken?.trim()) {
            response = await send(next.accessToken);
          }
        }
      } catch {
        return {
          status: 'OFFLINE',
          providerId: 'supabase-smart-logging',
          items: [],
          isEstimate: true,
          message: 'Unable to reach meal analysis service.',
        };
      }

      let body: SmartLogEdgeResponse | null = null;
      try {
        body = (await response.json()) as SmartLogEdgeResponse;
      } catch {
        body = null;
      }

      if (!response.ok) {
        const errCode =
          typeof body?.error?.code === 'string' ? body.error.code : '';
        const errMessage =
          typeof body?.error?.message === 'string'
            ? body.error.message
            : `HTTP ${response.status}`;
        if (response.status === 503 || errCode === 'CONFIG_REQUIRED') {
          return {
            status: 'CONFIG_REQUIRED',
            providerId: 'supabase-smart-logging',
            items: [],
            isEstimate: true,
            message: errMessage,
          };
        }
        return {
          status: 'UNAVAILABLE',
          providerId: 'supabase-smart-logging',
          items: [],
          isEstimate: true,
          message: errMessage,
        };
      }

      const providerId =
        typeof body?.provider === 'string' && body.provider.trim().length > 0
          ? body.provider.trim()
          : 'supabase-smart-logging';
      const items = mapEdgeItemsToVisionItems(body?.items);
      return {
        status: 'OK',
        providerId,
        items,
        isEstimate: true,
      };
    },
  };
}
