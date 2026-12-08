import { exerciseSchema, type Exercise } from '../../types/entities';
import { equipment, muscles, normalizeTaxonomy } from './taxonomy';

export const WGER_SEARCH_ENDPOINT = 'https://wger.de/api/v2/exercise/search/';
export const WGER_TIMEOUT_MS = 5000;

export type ExerciseDefinitionInput = Omit<
  Exercise,
  'id' | 'ownerId' | 'revision' | 'createdAt' | 'updatedAt'
>;

export interface WgerSuggestionData {
  id?: number;
  base_id?: number;
  name?: string;
  category?: string;
  image?: string | null;
  image_thumbnail?: string | null;
  equipment?: string | string[] | null;
  muscles?: string[] | null;
  description?: string | null;
}

export interface WgerSuggestion {
  value?: string;
  data?: WgerSuggestionData;
}

export interface WgerSearchResponse {
  suggestions?: WgerSuggestion[];
}

export interface WgerExerciseResult {
  wgerId: number;
  name: string;
  category: string;
  imageThumbnail: string | null;
  definition: ExerciseDefinitionInput;
}

export type WgerSearchStatus = 'ok' | 'offline' | 'timeout' | 'error';

export interface WgerSearchOutcome {
  status: WgerSearchStatus;
  items: WgerExerciseResult[];
}

const definitionSchema = exerciseSchema.omit({
  id: true,
  ownerId: true,
  revision: true,
  createdAt: true,
  updatedAt: true,
});

const validMuscleIds = new Set(muscles.map((m) => m.id));
const validEquipmentIds = new Set(equipment.map((e) => e.id));

const stripHtml = (raw: string) =>
  raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function mapWgerCategoryToMuscle(
  category?: string | null,
  name?: string | null,
): string {
  const cat = normalizeTaxonomy(category ?? '');
  const title = normalizeTaxonomy(name ?? '');

  if (
    title.includes('incline') ||
    title.includes('inclinee') ||
    title.includes('incline ') ||
    title.includes('haut des pec')
  ) {
    if (cat.includes('chest') || cat.includes('pec') || title.includes('press'))
      return 'upper_chest';
  }
  if (cat.includes('chest') || cat.includes('pec') || cat.includes('brust'))
    return 'chest';
  if (cat.includes('calf') || cat.includes('calves') || cat.includes('mollet'))
    return 'calves';
  if (cat.includes('ab') || cat.includes('ventre') || cat.includes('bauch')) {
    if (
      title.includes('oblique') ||
      title.includes('twist') ||
      title.includes('rotation') ||
      title.includes('side') ||
      title.includes('lateral')
    )
      return 'obliques';
    return 'abs';
  }
  if (
    cat.includes('shoulder') ||
    cat.includes('epaule') ||
    cat.includes('schulter')
  ) {
    if (
      title.includes('rear') ||
      title.includes('oiseau') ||
      title.includes('face pull') ||
      title.includes('reverse') ||
      title.includes('post')
    )
      return 'rear_delts';
    if (
      title.includes('lateral') ||
      title.includes('side') ||
      title.includes('elevation')
    )
      return 'side_delts';
    return 'front_delts';
  }
  if (cat.includes('arm') || cat.includes('bras')) {
    if (
      title.includes('tricep') ||
      title.includes('pushdown') ||
      title.includes('dip') ||
      title.includes('extension') ||
      title.includes('skull') ||
      title.includes('barre au front')
    )
      return 'triceps';
    if (
      title.includes('wrist') ||
      title.includes('forearm') ||
      title.includes('poignet') ||
      title.includes('avant-bras') ||
      title.includes('farmer')
    )
      return 'forearms';
    return 'biceps';
  }
  if (cat.includes('back') || cat.includes('dos') || cat.includes('rucken')) {
    if (title.includes('shrug') || title.includes('trapeze')) return 'traps';
    if (
      title.includes('hyperextension') ||
      title.includes('lombaire') ||
      title.includes('good morning') ||
      title.includes('back extension')
    )
      return 'lower_back';
    if (
      title.includes('pull-up') ||
      title.includes('pullup') ||
      title.includes('chin-up') ||
      title.includes('traction') ||
      title.includes('pulldown') ||
      title.includes('tirage vertical') ||
      title.includes('lat')
    )
      return 'lats';
    return 'back';
  }
  if (cat.includes('leg') || cat.includes('jambe') || cat.includes('bein')) {
    if (
      title.includes('hamstring') ||
      title.includes('leg curl') ||
      title.includes('ischio') ||
      title.includes('romanian') ||
      title.includes('roumain') ||
      title.includes('nordic')
    )
      return 'hamstrings';
    if (
      title.includes('glute') ||
      title.includes('hip thrust') ||
      title.includes('fessier') ||
      title.includes('bridge') ||
      title.includes('pont')
    )
      return 'glutes';
    if (title.includes('adduct')) return 'adductors';
    return 'quadriceps';
  }
  if (cat.includes('glute') || cat.includes('fessier')) return 'glutes';
  if (cat.includes('cardio')) return 'quadriceps';

  // Fallback heuristics from title when category is unknown
  if (title.includes('bicep') || title.includes('curl')) return 'biceps';
  if (title.includes('tricep') || title.includes('dip')) return 'triceps';
  if (title.includes('bench') || title.includes('pec') || title.includes('fly'))
    return 'chest';
  if (title.includes('squat') || title.includes('lunge')) return 'quadriceps';
  if (title.includes('deadlift') || title.includes('souleve'))
    return 'hamstrings';
  if (title.includes('row') || title.includes('tirage')) return 'back';
  if (title.includes('plank') || title.includes('crunch')) return 'abs';

  return 'chest';
}

export function mapWgerEquipment(
  name?: string | null,
  rawEquipment?: string | string[] | null,
): string {
  const combined = normalizeTaxonomy(
    [
      name ?? '',
      Array.isArray(rawEquipment)
        ? rawEquipment.join(' ')
        : (rawEquipment ?? ''),
    ].join(' '),
  );
  if (combined.includes('smith')) return 'smith_machine';
  if (
    combined.includes('ez bar') ||
    combined.includes('ez-bar') ||
    combined.includes('barre ez') ||
    combined.includes('sz-stange')
  )
    return 'ez_bar';
  if (combined.includes('trap bar') || combined.includes('hex bar'))
    return 'trap_bar';
  if (combined.includes('kettlebell')) return 'kettlebell';
  if (
    combined.includes('band') ||
    combined.includes('elastique') ||
    combined.includes('resistance')
  )
    return 'resistance_band';
  if (combined.includes('assist')) return 'assisted';
  if (
    combined.includes('cable') ||
    combined.includes('poulie') ||
    combined.includes('pulley')
  )
    return 'cable';
  if (
    combined.includes('dumbbell') ||
    combined.includes('haltere') ||
    combined.includes('kurzhantel')
  )
    return 'dumbbell';
  if (
    combined.includes('barbell') ||
    combined.includes('barre') ||
    combined.includes('langhantel')
  )
    return 'barbell';
  if (combined.includes('machine') || combined.includes('leg press'))
    return 'machine';
  if (combined.includes('plate') || combined.includes('disque')) return 'plate';
  if (
    /\b(bodyweight|none|push-up|pushup|pompe|pompes|pull-up|pullup|traction|tractions|plank|planche|burpee|burpees|crunch)\b/.test(
      combined,
    ) ||
    combined.includes('poids du corps')
  )
    return 'bodyweight';
  return 'other';
}

export function inferWgerTrackingType(
  category?: string | null,
  name?: string | null,
  equipmentId?: string,
): Exercise['trackingType'] {
  const cat = normalizeTaxonomy(category ?? '');
  const title = normalizeTaxonomy(name ?? '');
  if (equipmentId === 'assisted' || title.includes('assist'))
    return 'ASSISTED_BODYWEIGHT';
  if (
    cat.includes('cardio') ||
    /\b(running|jogging|cycling|course|velo|treadmill|ergometer|rameur|natation|swimming)\b/.test(
      title,
    ) ||
    title.includes('rowing machine')
  )
    return 'DISTANCE_DURATION';
  if (
    title.includes('plank') ||
    title.includes('planche') ||
    title.includes('gainage') ||
    title.includes('wall sit') ||
    title.includes('hollow hold') ||
    title.includes('stretch') ||
    title.includes('etirement')
  )
    return 'DURATION';
  if (title.includes('farmer') || title.includes('static hold'))
    return 'WEIGHT_DURATION';
  if (equipmentId === 'bodyweight') return 'BODYWEIGHT_REPS';
  return 'WEIGHT_REPS';
}

export function mapWgerSuggestionToExerciseInput(
  suggestion: WgerSuggestion,
  locale: 'fr' | 'en' = 'fr',
): WgerExerciseResult | null {
  const data = suggestion.data ?? {};
  const rawName = (data.name ?? suggestion.value ?? '').trim();
  if (!rawName) return null;
  const name = rawName.slice(0, 120);
  const wgerId = Number(data.base_id ?? data.id ?? 0);
  const category = (data.category ?? '').trim();
  const primaryCandidate = mapWgerCategoryToMuscle(category, name);
  const primaryMuscle = validMuscleIds.has(primaryCandidate)
    ? primaryCandidate
    : 'chest';
  const equipmentCandidate = mapWgerEquipment(name, data.equipment);
  const equipmentId = validEquipmentIds.has(equipmentCandidate)
    ? equipmentCandidate
    : 'other';
  const trackingType = inferWgerTrackingType(category, name, equipmentId);

  const cleanedDesc = data.description ? stripHtml(data.description) : '';
  const instructions = cleanedDesc
    ? cleanedDesc.slice(0, 5000)
    : locale === 'fr'
      ? `Exercice importé depuis le catalogue open-source Wger (${category || 'Musculation'}). / Imported from the open-source Wger catalog (${category || 'Strength'}).`
      : `Imported from the open-source Wger catalog (${category || 'Strength'}). / Exercice importé depuis le catalogue open-source Wger (${category || 'Musculation'}).`;

  const parsed = definitionSchema.safeParse({
    name,
    aliases: [],
    source: 'IMPORTED',
    primaryMuscle,
    secondaryMuscles: [],
    equipment: equipmentId,
    trackingType,
    instructions,
    defaultRestSeconds: trackingType === 'DURATION' ? 60 : 90,
  });
  if (!parsed.success) return null;

  const thumbnail =
    typeof data.image_thumbnail === 'string' &&
    data.image_thumbnail.trim().length > 0
      ? data.image_thumbnail.startsWith('http')
        ? data.image_thumbnail
        : `https://wger.de${data.image_thumbnail}`
      : null;

  return {
    wgerId: Number.isFinite(wgerId) ? wgerId : 0,
    name: parsed.data.name,
    category,
    imageThumbnail: thumbnail,
    definition: parsed.data,
  };
}

export async function searchWgerExercises(
  term: string,
  options?: {
    locale?: 'fr' | 'en';
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
  },
): Promise<WgerSearchOutcome> {
  const trimmed = term.trim();
  if (trimmed.length < 2) return { status: 'ok', items: [] };

  const locale = options?.locale ?? 'fr';
  const timeoutMs = options?.timeoutMs ?? WGER_TIMEOUT_MS;
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return { status: 'offline', items: [] };
  }

  const language = locale === 'fr' ? 'french' : 'english';
  const url = `${WGER_SEARCH_ENDPOINT}?term=${encodeURIComponent(trimmed)}&language=${language}`;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const externalSignal = options?.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      return { status: 'timeout', items: [] };
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      return { status: 'error', items: [] };
    }
    const payload = (await response.json()) as WgerSearchResponse;
    const suggestions = Array.isArray(payload?.suggestions)
      ? payload.suggestions
      : [];
    const seen = new Set<string>();
    const items: WgerExerciseResult[] = [];
    for (const suggestion of suggestions) {
      const mapped = mapWgerSuggestionToExerciseInput(suggestion, locale);
      if (!mapped) continue;
      const dedupeKey =
        mapped.wgerId > 0
          ? `id:${mapped.wgerId}`
          : `name:${normalizeTaxonomy(mapped.name)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      items.push(mapped);
      if (items.length >= 20) break;
    }
    return { status: 'ok', items };
  } catch (cause) {
    if (timedOut) return { status: 'timeout', items: [] };
    if (
      cause instanceof Error &&
      (cause.name === 'AbortError' || cause.message.includes('abort'))
    ) {
      return { status: 'timeout', items: [] };
    }
    if (cause instanceof TypeError) {
      return { status: 'offline', items: [] };
    }
    const msg = cause instanceof Error ? cause.message.toLowerCase() : '';
    if (
      msg.includes('network') ||
      msg.includes('offline') ||
      msg.includes('fetch') ||
      msg.includes('econn') ||
      msg.includes('enotfound')
    ) {
      return { status: 'offline', items: [] };
    }
    return { status: 'error', items: [] };
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
