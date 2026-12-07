-- Wave 6 / Lot 26: Unified AI Coach (§125–§132, §173), Optional Private Health/GLP-1 (§133–§136, §171, §227),
-- and 47-table sync RPC allowlists.
-- Note: `temp_ai_images` (§179) remains strictly SQLite-only and is never synced.

create table public.ai_conversations (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','title','domain']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'title','domain','archived','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'title') = 'string' and length(btrim(payload->>'title')) between 1 and 160),
  check(jsonb_typeof(payload->'domain') = 'string' and payload->>'domain' in ('UNIFIED','NUTRITION','TRAINING')),
  check(not (payload ? 'archived') or jsonb_typeof(payload->'archived') = 'boolean'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.ai_conversations enable row level security;
create policy owner_read on public.ai_conversations for select to authenticated using (owner_id = auth.uid());
revoke all on public.ai_conversations from anon, authenticated;
grant select on public.ai_conversations to authenticated;
create index ai_conversations_owner_updated on public.ai_conversations(owner_id, updated_at, id);

create table public.ai_messages (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  conversation_id uuid generated always as ((payload->>'conversationId')::uuid) stored not null,
  unique(id, owner_id),
  foreign key (conversation_id, owner_id) references public.ai_conversations(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','conversationId','role','content']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'conversationId','role','content','contextDomainsUsed',
    'providerId','model','isOfflineFallback','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'role') = 'string' and payload->>'role' in ('USER','ASSISTANT','SYSTEM')),
  check(jsonb_typeof(payload->'content') = 'string' and length(btrim(payload->>'content')) >= 1 and length(payload->>'content') <= 8000),
  check(not (payload ? 'contextDomainsUsed') or (jsonb_typeof(payload->'contextDomainsUsed') = 'array' and jsonb_array_length(payload->'contextDomainsUsed') <= 20)),
  check(not (payload ? 'providerId') or (jsonb_typeof(payload->'providerId') = 'string' and length(btrim(payload->>'providerId')) between 1 and 80)),
  check(not (payload ? 'model') or (jsonb_typeof(payload->'model') = 'string' and length(btrim(payload->>'model')) between 1 and 120)),
  check(not (payload ? 'isOfflineFallback') or jsonb_typeof(payload->'isOfflineFallback') = 'boolean'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.ai_messages enable row level security;
create policy owner_read on public.ai_messages for select to authenticated using (owner_id = auth.uid());
revoke all on public.ai_messages from anon, authenticated;
grant select on public.ai_messages to authenticated;
create index ai_messages_owner_updated on public.ai_messages(owner_id, updated_at, id);
create index ai_messages_conversation_created on public.ai_messages(conversation_id, (payload->>'createdAt')) where payload->>'deletedAt' is null;

create table public.ai_permissions (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','allowTrainingData','allowNutritionData','allowBodyMetrics','allowHealthActivity','allowProgressPhotos','allowPrivateFoodNotes','allowMedicationData','updatedByUserAt']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'allowTrainingData','allowNutritionData','allowBodyMetrics','allowHealthActivity',
    'allowProgressPhotos','allowPrivateFoodNotes','allowMedicationData',
    'updatedByUserAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'allowTrainingData') = 'boolean'),
  check(jsonb_typeof(payload->'allowNutritionData') = 'boolean'),
  check(jsonb_typeof(payload->'allowBodyMetrics') = 'boolean'),
  check(jsonb_typeof(payload->'allowHealthActivity') = 'boolean'),
  check(jsonb_typeof(payload->'allowProgressPhotos') = 'boolean'),
  check(jsonb_typeof(payload->'allowPrivateFoodNotes') = 'boolean'),
  check(jsonb_typeof(payload->'allowMedicationData') = 'boolean'),
  check((payload->>'updatedByUserAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.ai_permissions enable row level security;
create policy owner_read on public.ai_permissions for select to authenticated using (owner_id = auth.uid());
revoke all on public.ai_permissions from anon, authenticated;
grant select on public.ai_permissions to authenticated;
create index ai_permissions_owner_updated on public.ai_permissions(owner_id, updated_at, id);
create unique index one_active_ai_permissions on public.ai_permissions(owner_id) where payload->>'deletedAt' is null;

create table public.ai_generated_drafts (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  conversation_id uuid generated always as ((payload->>'conversationId')::uuid) stored,
  unique(id, owner_id),
  foreign key (conversation_id, owner_id) references public.ai_conversations(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','draftType','title','status','draftPayload']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'conversationId','draftType','title','status','draftPayload',
    'validatedNutrients','confirmedAt','appliedEntityId','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(not (payload ? 'conversationId') or payload->>'conversationId' is null or (payload->>'conversationId')::uuid is not null),
  check(jsonb_typeof(payload->'draftType') = 'string' and payload->>'draftType' in ('ROUTINE','MEAL','RECIPE','MEAL_PLAN')),
  check(jsonb_typeof(payload->'title') = 'string' and length(btrim(payload->>'title')) between 1 and 200),
  check(jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('PROPOSED','CONFIRMED','DISMISSED')),
  check(jsonb_typeof(payload->'draftPayload') = 'object'),
  check(not (payload ? 'validatedNutrients') or jsonb_typeof(payload->'validatedNutrients') = 'object'),
  check(not (payload ? 'confirmedAt') or payload->>'confirmedAt' is null or (payload->>'confirmedAt')::timestamptz is not null),
  check(not (payload ? 'appliedEntityId') or payload->>'appliedEntityId' is null or (payload->>'appliedEntityId')::uuid is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.ai_generated_drafts enable row level security;
create policy owner_read on public.ai_generated_drafts for select to authenticated using (owner_id = auth.uid());
revoke all on public.ai_generated_drafts from anon, authenticated;
grant select on public.ai_generated_drafts to authenticated;
create index ai_generated_drafts_owner_updated on public.ai_generated_drafts(owner_id, updated_at, id);
create index ai_generated_drafts_owner_status on public.ai_generated_drafts(owner_id, (payload->>'status')) where payload->>'deletedAt' is null;

create table public.optional_medication_logs (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','medicationName','category','doseValue','doseUnit','takenAt','diaryDate','visibility']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'medicationName','category','doseValue','doseUnit','takenAt',
    'diaryDate','injectionSite','note','visibility','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'medicationName') = 'string' and length(btrim(payload->>'medicationName')) between 1 and 160),
  check(jsonb_typeof(payload->'category') = 'string' and payload->>'category' in ('GLP1','OTHER_OPTIONAL')),
  check((jsonb_typeof(payload->'doseValue') = 'number' and (payload->>'doseValue')::numeric > 0 and (payload->>'doseValue')::numeric <= 100000) is true),
  check(jsonb_typeof(payload->'doseUnit') = 'string' and payload->>'doseUnit' in ('mg','mcg','ml','iu','tablet')),
  check((payload->>'takenAt')::timestamptz is not null),
  check((payload->>'diaryDate')::date is not null),
  check(not (payload ? 'injectionSite') or (jsonb_typeof(payload->'injectionSite') = 'string' and length(btrim(payload->>'injectionSite')) between 1 and 120)),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 2000)),
  check(jsonb_typeof(payload->'visibility') = 'string' and payload->>'visibility' = 'PRIVATE'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.optional_medication_logs enable row level security;
create policy owner_read on public.optional_medication_logs for select to authenticated using (owner_id = auth.uid());
revoke all on public.optional_medication_logs from anon, authenticated;
grant select on public.optional_medication_logs to authenticated;
create index optional_medication_logs_owner_updated on public.optional_medication_logs(owner_id, updated_at, id);
create index optional_medication_logs_owner_date on public.optional_medication_logs(owner_id, (payload->>'diaryDate')) where payload->>'deletedAt' is null;

create table public.optional_side_effect_logs (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','diaryDate','loggedAt','symptom','severity','visibility']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'diaryDate','loggedAt','symptom','customSymptom','severity',
    'note','visibility','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((payload->>'diaryDate')::date is not null),
  check((payload->>'loggedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'symptom') = 'string' and payload->>'symptom' in ('NAUSEA','FATIGUE','HEADACHE','APPETITE_CHANGE','GI_DISCOMFORT','DIZZINESS','OTHER')),
  check(not (payload ? 'customSymptom') or (jsonb_typeof(payload->'customSymptom') = 'string' and length(btrim(payload->>'customSymptom')) between 1 and 120)),
  check((jsonb_typeof(payload->'severity') = 'number' and (payload->>'severity')::numeric between 1 and 5 and mod((payload->>'severity')::numeric, 1) = 0) is true),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 2000)),
  check(jsonb_typeof(payload->'visibility') = 'string' and payload->>'visibility' = 'PRIVATE'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.optional_side_effect_logs enable row level security;
create policy owner_read on public.optional_side_effect_logs for select to authenticated using (owner_id = auth.uid());
revoke all on public.optional_side_effect_logs from anon, authenticated;
grant select on public.optional_side_effect_logs to authenticated;
create index optional_side_effect_logs_owner_updated on public.optional_side_effect_logs(owner_id, updated_at, id);
create index optional_side_effect_logs_owner_date on public.optional_side_effect_logs(owner_id, (payload->>'diaryDate')) where payload->>'deletedAt' is null;

-- Update sync RPC allowlists to all 47 syncable tables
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
    'optional_medication_logs','optional_side_effect_logs'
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
    'optional_medication_logs','optional_side_effect_logs'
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
    'optional_medication_logs','optional_side_effect_logs'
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
