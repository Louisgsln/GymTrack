-- Wave 8 / Lot 28: Ecosystem Integrations, Server-Verified Subscriptions & Feature Flags,
-- GDPR/Storage Security, Full-Text Food Index & 66-Push / 68-Pull Sync RPC Allowlists
-- (§151–§160, §174–§176, §178, §180–§183, §226, §235–§242).
-- Note: `subscriptions` and `entitlements` are strictly PULL-ONLY (`PULL_ONLY_ENTITY` on client push).
-- Local-only tables (`search_history`, `background_jobs`, `feature_flags_cache`) are never synced.

-- 1. activity_adjustments (Push+Pull, §151–§154)
create table public.activity_adjustments (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','diaryDate','source','rawCalories','deduplicatedCalories','appliedBonusCalories']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'diaryDate','source','externalEventId','rawCalories',
    'deduplicatedCalories','appliedBonusCalories','reason','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((payload->>'diaryDate')::date is not null),
  check(jsonb_typeof(payload->'source') = 'string' and payload->>'source' in ('WORKOUT_LOG','MANUAL_CARDIO','APPLE_HEALTH','HEALTH_CONNECT','STRAVA','GARMIN','FITBIT','WATCH')),
  check(not (payload ? 'externalEventId') or (jsonb_typeof(payload->'externalEventId') = 'string' and length(btrim(payload->>'externalEventId')) between 1 and 160)),
  check((jsonb_typeof(payload->'rawCalories') = 'number' and (payload->>'rawCalories')::numeric between 0 and 100000) is true),
  check((jsonb_typeof(payload->'deduplicatedCalories') = 'number' and (payload->>'deduplicatedCalories')::numeric between 0 and 100000) is true),
  check((jsonb_typeof(payload->'appliedBonusCalories') = 'number' and (payload->>'appliedBonusCalories')::numeric between 0 and 100000) is true),
  check(not (payload ? 'reason') or (jsonb_typeof(payload->'reason') = 'string' and length(payload->>'reason') <= 1000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.activity_adjustments enable row level security;
create policy owner_read on public.activity_adjustments for select to authenticated using (owner_id = auth.uid());
revoke all on public.activity_adjustments from anon, authenticated;
grant select on public.activity_adjustments to authenticated;
create index activity_adjustments_owner_updated on public.activity_adjustments(owner_id, updated_at, id);
create index activity_adjustments_owner_date on public.activity_adjustments(owner_id, (payload->>'diaryDate')) where payload->>'deletedAt' is null;

-- 2. health_connections (Push+Pull, §151–§156 — shareNutritionDefault locked false, zero OAuth tokens)
create table public.health_connections (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','provider','status','scopes','shareNutritionDefault']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'provider','status','scopes','shareNutritionDefault',
    'lastSyncedAt','externalAccountLabel','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'provider') = 'string' and payload->>'provider' in ('APPLE_HEALTH','HEALTH_CONNECT','STRAVA','GARMIN','FITBIT','SAMSUNG_HEALTH','WEAR_OS','APPLE_WATCH')),
  check(jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('DISCONNECTED','CONNECTED','ERROR','UNAVAILABLE')),
  check(jsonb_typeof(payload->'scopes') = 'array' and jsonb_array_length(payload->'scopes') <= 50),
  check(jsonb_typeof(payload->'shareNutritionDefault') = 'boolean' and (payload->'shareNutritionDefault') = 'false'::jsonb),
  check(not (payload ? 'lastSyncedAt') or payload->>'lastSyncedAt' is null or (payload->>'lastSyncedAt')::timestamptz is not null),
  check(not (payload ? 'externalAccountLabel') or (jsonb_typeof(payload->'externalAccountLabel') = 'string' and length(btrim(payload->>'externalAccountLabel')) between 1 and 160)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.health_connections enable row level security;
create policy owner_read on public.health_connections for select to authenticated using (owner_id = auth.uid());
revoke all on public.health_connections from anon, authenticated;
grant select on public.health_connections to authenticated;
create index health_connections_owner_updated on public.health_connections(owner_id, updated_at, id);
create unique index health_connections_owner_provider_active on public.health_connections(owner_id, (payload->>'provider')) where payload->>'deletedAt' is null;

-- 3. consent_records (Push+Pull, §180, §195–§196)
create table public.consent_records (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','consentType','version','granted','grantedAt']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'consentType','version','granted','grantedAt','revokedAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'consentType') = 'string' and payload->>'consentType' in ('TERMS','PRIVACY','ANALYTICS','ERROR_TELEMETRY','AI_PROCESSING','HEALTH_SYNC','MARKETING')),
  check(jsonb_typeof(payload->'version') = 'string' and length(btrim(payload->>'version')) between 1 and 40),
  check(jsonb_typeof(payload->'granted') = 'boolean'),
  check((payload->>'grantedAt')::timestamptz is not null),
  check(not (payload ? 'revokedAt') or payload->>'revokedAt' is null or (payload->>'revokedAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.consent_records enable row level security;
create policy owner_read on public.consent_records for select to authenticated using (owner_id = auth.uid());
revoke all on public.consent_records from anon, authenticated;
grant select on public.consent_records to authenticated;
create index consent_records_owner_updated on public.consent_records(owner_id, updated_at, id);
create index consent_records_owner_type_granted on public.consent_records(owner_id, (payload->>'consentType'), (payload->>'grantedAt')) where payload->>'deletedAt' is null;

-- 4. home_preferences (Push+Pull, §235–§237)
create table public.home_preferences (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','cardOrder','hiddenCards','compactMode','coachTone','dismissedDiscoveryTips']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'cardOrder','hiddenCards','compactMode','coachTone',
    'dismissedDiscoveryTips','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'cardOrder') = 'array' and jsonb_array_length(payload->'cardOrder') between 1 and 8),
  check(jsonb_typeof(payload->'hiddenCards') = 'array' and jsonb_array_length(payload->'hiddenCards') <= 8),
  check(jsonb_typeof(payload->'compactMode') = 'boolean'),
  check(jsonb_typeof(payload->'coachTone') = 'string' and payload->>'coachTone' in ('CONCISE','DETAILED','ENCOURAGING')),
  check(jsonb_typeof(payload->'dismissedDiscoveryTips') = 'array' and jsonb_array_length(payload->'dismissedDiscoveryTips') <= 50),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.home_preferences enable row level security;
create policy owner_read on public.home_preferences for select to authenticated using (owner_id = auth.uid());
revoke all on public.home_preferences from anon, authenticated;
grant select on public.home_preferences to authenticated;
create index home_preferences_owner_updated on public.home_preferences(owner_id, updated_at, id);
create unique index one_active_home_preferences on public.home_preferences(owner_id) where payload->>'deletedAt' is null;

-- 5. subscriptions (PULL-ONLY server-authoritative, §158, §160, §174)
create table public.subscriptions (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','tier','status','billingProvider','cancelAtPeriodEnd','verifiedAt']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'tier','status','billingProvider','currentPeriodStart',
    'currentPeriodEnd','cancelAtPeriodEnd','verifiedAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'tier') = 'string' and payload->>'tier' in ('FREE','PRO','PRO_PLUS')),
  check(jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('ACTIVE','TRIALING','GRACE_PERIOD','EXPIRED','CANCELLED')),
  check(jsonb_typeof(payload->'billingProvider') = 'string' and payload->>'billingProvider' in ('NONE','APP_STORE','PLAY_STORE','STRIPE','SERVER_GRANT')),
  check(not (payload ? 'currentPeriodStart') or payload->>'currentPeriodStart' is null or (payload->>'currentPeriodStart')::timestamptz is not null),
  check(not (payload ? 'currentPeriodEnd') or payload->>'currentPeriodEnd' is null or (payload->>'currentPeriodEnd')::timestamptz is not null),
  check(jsonb_typeof(payload->'cancelAtPeriodEnd') = 'boolean'),
  check((payload->>'verifiedAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.subscriptions enable row level security;
create policy owner_read on public.subscriptions for select to authenticated using (owner_id = auth.uid());
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
create index subscriptions_owner_updated on public.subscriptions(owner_id, updated_at, id);
create unique index one_active_subscription on public.subscriptions(owner_id) where payload->>'deletedAt' is null;

-- 6. entitlements (PULL-ONLY server-authoritative, §158–§160, §174)
create table public.entitlements (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','featureKey','enabled','sourceTier','verifiedAt']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'featureKey','enabled','sourceTier','expiresAt','verifiedAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'featureKey') = 'string' and payload->>'featureKey' in (
    'AI_COACH','MEAL_SCAN','VOICE_LOGGING','MEAL_PLANNER','ADVANCED_ANALYTICS',
    'UNLIMITED_ROUTINES','DATA_EXPORT','SOCIAL_LEADERBOARDS','HEALTH_INTEGRATIONS',
    'GLP1_TRACKING','WEB_COMPANION'
  )),
  check(jsonb_typeof(payload->'enabled') = 'boolean'),
  check(jsonb_typeof(payload->'sourceTier') = 'string' and payload->>'sourceTier' in ('FREE','PRO','PRO_PLUS','OVERRIDE')),
  check(not (payload ? 'expiresAt') or payload->>'expiresAt' is null or (payload->>'expiresAt')::timestamptz is not null),
  check((payload->>'verifiedAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.entitlements enable row level security;
create policy owner_read on public.entitlements for select to authenticated using (owner_id = auth.uid());
revoke all on public.entitlements from anon, authenticated;
grant select on public.entitlements to authenticated;
create index entitlements_owner_updated on public.entitlements(owner_id, updated_at, id);
create unique index entitlements_owner_feature_active on public.entitlements(owner_id, (payload->>'featureKey')) where payload->>'deletedAt' is null;

-- Server-only billing webhook audit log, global feature flags, GDPR deletion queue,
-- full-text food search index, and 6-bucket storage policy metadata (§158–§160, §174–§176, §178, §181)
create table public.subscription_events (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  billing_provider text not null check(billing_provider in ('NONE','APP_STORE','PLAY_STORE','STRIPE','SERVER_GRANT')),
  event_type text not null check(length(btrim(event_type)) between 1 and 120),
  external_event_id text not null unique,
  payload jsonb not null check(jsonb_typeof(payload) = 'object'),
  received_at timestamptz not null default now()
);
alter table public.subscription_events enable row level security;
revoke all on public.subscription_events from public, anon, authenticated;

create table public.feature_flags (
  flag_key text primary key check(flag_key in (
    'AI_COACH','MEAL_SCAN','VOICE_LOGGING','MEAL_PLANNER','ADVANCED_ANALYTICS',
    'UNLIMITED_ROUTINES','DATA_EXPORT','SOCIAL_LEADERBOARDS','HEALTH_INTEGRATIONS',
    'GLP1_TRACKING','WEB_COMPANION'
  )),
  enabled boolean not null default true,
  min_tier text not null default 'FREE' check(min_tier in ('FREE','PRO','PRO_PLUS')),
  rollout_percent int not null default 100 check(rollout_percent between 0 and 100),
  updated_at timestamptz not null default now()
);
alter table public.feature_flags enable row level security;
create policy authenticated_read on public.feature_flags for select to authenticated using (true);
revoke all on public.feature_flags from public, anon, authenticated;
grant select on public.feature_flags to authenticated;

create table public.account_deletion_requests (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  status text not null check(status in ('REQUESTED','PROCESSING','COMPLETED','FAILED')),
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.account_deletion_requests enable row level security;
create policy owner_read on public.account_deletion_requests for select to authenticated using (owner_id = auth.uid());
revoke all on public.account_deletion_requests from public, anon, authenticated;
grant select on public.account_deletion_requests to authenticated;

-- Full-text search index on public.user_foods (§175–§176)
create index user_foods_fts_idx
  on public.user_foods
  using gin (
    to_tsvector(
      'simple',
      coalesce(payload->>'name', '') || ' ' || coalesce(payload->>'brand', '')
    )
  )
  where payload->>'deletedAt' is null;

-- 6-bucket storage policy metadata (§178 — all private, owner-prefixed, EXIF-stripped)
create table public.storage_bucket_policies (
  bucket text primary key check(bucket in (
    'avatars','workout-media','progress-photos',
    'meal-scan-temp','recipe-images','community-media'
  )),
  is_public boolean not null default false check(is_public = false),
  max_bytes bigint not null check(max_bytes > 0),
  allowed_mime_types text[] not null,
  signed_url_ttl_seconds int not null check(signed_url_ttl_seconds > 0),
  require_owner_prefix boolean not null default true check(require_owner_prefix = true),
  require_exif_stripped boolean not null default true
);
alter table public.storage_bucket_policies enable row level security;
create policy authenticated_read on public.storage_bucket_policies for select to authenticated using (true);
revoke all on public.storage_bucket_policies from public, anon, authenticated;
grant select on public.storage_bucket_policies to authenticated;

insert into public.storage_bucket_policies(
  bucket, is_public, max_bytes, allowed_mime_types,
  signed_url_ttl_seconds, require_owner_prefix, require_exif_stripped
) values
  ('avatars', false, 5242880, array['image/jpeg','image/png','image/webp'], 3600, true, true),
  ('workout-media', false, 104857600, array['image/jpeg','image/png','image/webp','video/mp4','video/quicktime'], 900, true, true),
  ('progress-photos', false, 15728640, array['image/jpeg','image/png','image/webp'], 300, true, true),
  ('meal-scan-temp', false, 10485760, array['image/jpeg','image/png','image/webp'], 300, true, true),
  ('recipe-images', false, 10485760, array['image/jpeg','image/png','image/webp'], 3600, true, true),
  ('community-media', false, 15728640, array['image/jpeg','image/png','image/webp'], 900, true, true)
on conflict (bucket) do nothing;

-- Update sync RPCs:
-- - `apply_local_operation`: 66 pushable tables; EXPLICITLY rejects `subscriptions` and `entitlements` with `PULL_ONLY_ENTITY`
-- - `pull_owner_changes` & `get_remote_entity`: all 68 syncable tables (including pulling `subscriptions` & `entitlements`)
create or replace function public.apply_local_operation(
  p_operation_id uuid, p_entity_type text, p_entity_id uuid, p_base_revision bigint, p_payload jsonb
) returns text language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  receipt public.sync_receipts;
  current_revision bigint;
  current_owner uuid;
  current_updated_at timestamptz;
  next_updated_at timestamptz;
begin
  if owner is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_entity_type in ('subscriptions','entitlements') then
    raise exception 'PULL_ONLY_ENTITY' using errcode = '42501';
  end if;
  if p_entity_type is null or not p_entity_type = any(array[
    'user_profiles',
    'exercises','workouts','workout_exercises','workout_sets','food_diary_entries',
    'routines','routine_exercises','routine_sets','superset_groups','routine_folders',
    'programs','program_routines','workout_media','exercise_media',
    'user_foods','meal_slots','food_notes','food_reports',
    'saved_meals','saved_meal_items','recipes','recipe_ingredients',
    'nutrition_goals','daily_nutrition_overrides',
    'water_logs','activity_entries','step_entries','weight_entries',
    'measurement_types','measurement_entries','daily_completions',
    'fasting_plans','fasting_logs',
    'progress_photos','meal_plans','meal_plan_days','meal_plan_meals',
    'grocery_lists','grocery_items','pantry_items',
    'ai_conversations','ai_messages','ai_permissions','ai_generated_drafts',
    'optional_medication_logs','optional_side_effect_logs',
    'follows','follow_requests','blocks','posts','workout_posts',
    'community_groups','group_members','group_posts','group_comments',
    'likes','comments','reports','notifications',
    'diary_share_permissions','share_links',
    'activity_adjustments','health_connections','consent_records','home_preferences'
  ]) then
    raise exception 'INVALID_ENTITY';
  end if;
  if p_payload is null or p_base_revision is null or p_base_revision < 0 or octet_length(p_payload::text) > 100000
    or (p_payload->>'ownerId')::uuid is distinct from owner
    or (p_payload->>'id')::uuid is distinct from p_entity_id
    or (p_payload->>'revision')::bigint is distinct from p_base_revision + 1 then
    raise exception 'INVALID_PAYLOAD' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
  select * into receipt from public.sync_receipts where operation_id = p_operation_id;
  if found then
    if receipt.owner_id = owner and receipt.entity_type = p_entity_type and receipt.entity_id = p_entity_id and receipt.base_revision = p_base_revision and receipt.payload = p_payload then
      return 'DUPLICATE';
    end if;
    raise exception 'OPERATION_ID_REUSED' using errcode = '42501';
  end if;
  execute format('select revision, owner_id, updated_at from public.%I where id = $1 for update', p_entity_type)
    into current_revision, current_owner, current_updated_at using p_entity_id;
  if current_owner is not null and current_owner != owner then
    raise exception 'OWNER_MISMATCH' using errcode = '42501';
  end if;
  if coalesce(current_revision, 0) != p_base_revision then return 'CONFLICT'; end if;
  next_updated_at := greatest(
    clock_timestamp(),
    coalesce(current_updated_at + interval '1 microsecond', clock_timestamp())
  );
  execute format('insert into public.%I(id, owner_id, revision, payload, updated_at) values ($1, $2, $3, $4, $5)
    on conflict(id) do update set revision = excluded.revision, payload = excluded.payload, updated_at = excluded.updated_at', p_entity_type)
    using p_entity_id, owner, p_base_revision + 1, p_payload, next_updated_at;
  insert into public.sync_receipts(operation_id, owner_id, entity_type, entity_id, base_revision, payload)
    values(p_operation_id, owner, p_entity_type, p_entity_id, p_base_revision, p_payload);
  return 'APPLIED';
exception when unique_violation then return 'CONFLICT';
end $$;
revoke all on function public.apply_local_operation(uuid, text, uuid, bigint, jsonb) from public, anon;
grant execute on function public.apply_local_operation(uuid, text, uuid, bigint, jsonb) to authenticated;

create or replace function public.pull_owner_changes(
  p_entity_type text,
  p_since_updated_at timestamptz default null,
  p_since_id uuid default null,
  p_limit int default 100
) returns table(
  id uuid,
  owner_id uuid,
  revision bigint,
  payload jsonb,
  updated_at timestamptz
) language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  v_limit int := greatest(1, least(coalesce(p_limit, 100), 500));
begin
  if owner is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_entity_type is null or not p_entity_type = any(array[
    'user_profiles',
    'exercises','workouts','workout_exercises','workout_sets','food_diary_entries',
    'routines','routine_exercises','routine_sets','superset_groups','routine_folders',
    'programs','program_routines','workout_media','exercise_media',
    'user_foods','meal_slots','food_notes','food_reports',
    'saved_meals','saved_meal_items','recipes','recipe_ingredients',
    'nutrition_goals','daily_nutrition_overrides',
    'water_logs','activity_entries','step_entries','weight_entries',
    'measurement_types','measurement_entries','daily_completions',
    'fasting_plans','fasting_logs',
    'progress_photos','meal_plans','meal_plan_days','meal_plan_meals',
    'grocery_lists','grocery_items','pantry_items',
    'ai_conversations','ai_messages','ai_permissions','ai_generated_drafts',
    'optional_medication_logs','optional_side_effect_logs',
    'follows','follow_requests','blocks','posts','workout_posts',
    'community_groups','group_members','group_posts','group_comments',
    'likes','comments','reports','notifications',
    'diary_share_permissions','share_links',
    'activity_adjustments','health_connections','consent_records','home_preferences',
    'subscriptions','entitlements'
  ]) then
    raise exception 'INVALID_ENTITY';
  end if;

  if p_since_updated_at is null then
    return query execute format(
      'select id, owner_id, revision, payload, updated_at from public.%I where owner_id = $1 order by updated_at asc, id asc limit $2',
      p_entity_type
    ) using owner, v_limit;
  elsif p_since_id is null then
    return query execute format(
      'select id, owner_id, revision, payload, updated_at from public.%I where owner_id = $1 and updated_at > $2 order by updated_at asc, id asc limit $3',
      p_entity_type
    ) using owner, p_since_updated_at, v_limit;
  else
    return query execute format(
      'select id, owner_id, revision, payload, updated_at from public.%I where owner_id = $1 and (updated_at, id) > ($2, $3) order by updated_at asc, id asc limit $4',
      p_entity_type
    ) using owner, p_since_updated_at, p_since_id, v_limit;
  end if;
end $$;
revoke all on function public.pull_owner_changes(text, timestamptz, uuid, int) from public, anon;
grant execute on function public.pull_owner_changes(text, timestamptz, uuid, int) to authenticated;

create or replace function public.get_remote_entity(
  p_entity_type text,
  p_entity_id uuid
) returns table(
  id uuid,
  owner_id uuid,
  revision bigint,
  payload jsonb,
  updated_at timestamptz
) language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
begin
  if owner is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_entity_type is null or not p_entity_type = any(array[
    'user_profiles',
    'exercises','workouts','workout_exercises','workout_sets','food_diary_entries',
    'routines','routine_exercises','routine_sets','superset_groups','routine_folders',
    'programs','program_routines','workout_media','exercise_media',
    'user_foods','meal_slots','food_notes','food_reports',
    'saved_meals','saved_meal_items','recipes','recipe_ingredients',
    'nutrition_goals','daily_nutrition_overrides',
    'water_logs','activity_entries','step_entries','weight_entries',
    'measurement_types','measurement_entries','daily_completions',
    'fasting_plans','fasting_logs',
    'progress_photos','meal_plans','meal_plan_days','meal_plan_meals',
    'grocery_lists','grocery_items','pantry_items',
    'ai_conversations','ai_messages','ai_permissions','ai_generated_drafts',
    'optional_medication_logs','optional_side_effect_logs',
    'follows','follow_requests','blocks','posts','workout_posts',
    'community_groups','group_members','group_posts','group_comments',
    'likes','comments','reports','notifications',
    'diary_share_permissions','share_links',
    'activity_adjustments','health_connections','consent_records','home_preferences',
    'subscriptions','entitlements'
  ]) then
    raise exception 'INVALID_ENTITY';
  end if;
  if p_entity_id is null then
    return;
  end if;

  return query execute format(
    'select id, owner_id, revision, payload, updated_at from public.%I where owner_id = $1 and id = $2 limit 1',
    p_entity_type
  ) using owner, p_entity_id;
end $$;
revoke all on function public.get_remote_entity(text, uuid) from public, anon;
grant execute on function public.get_remote_entity(text, uuid) to authenticated;
