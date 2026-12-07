-- Wave 4 / Lot 24: User Profiles (Onboarding Global §11), 34-table apply_local_operation,
-- and Bidirectional Sync keyset pull + remote entity lookup RPCs (§163–§165, §167).

create table public.user_profiles (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','onboardingCompleted','onboardingStep']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'username','displayName','avatarUrl','birthDate','biologicalSex',
    'heightCm','weightKg','targetWeightKg','activityLevel','fitnessGoal',
    'liftingExperience','weeklySessions','availableEquipment',
    'dietaryPreferences','allergens','weightUnit','distanceUnit',
    'measurementUnit','locale','onboardingCompleted','onboardingStep',
    'completedAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'onboardingCompleted') = 'boolean'),
  check((jsonb_typeof(payload->'onboardingStep') = 'number' and (payload->>'onboardingStep')::numeric between 0 and 6 and mod((payload->>'onboardingStep')::numeric, 1) = 0) is true),
  check(not (payload ? 'username') or (jsonb_typeof(payload->'username') = 'string' and (payload->>'username') ~ '^[a-z0-9_-]{3,32}$')),
  check(not (payload ? 'displayName') or (jsonb_typeof(payload->'displayName') = 'string' and length(btrim(payload->>'displayName')) between 1 and 80)),
  check(not (payload ? 'avatarUrl') or (jsonb_typeof(payload->'avatarUrl') = 'string' and length(btrim(payload->>'avatarUrl')) between 1 and 2000)),
  check(not (payload ? 'birthDate') or (jsonb_typeof(payload->'birthDate') = 'string' and (payload->>'birthDate')::date is not null)),
  check(not (payload ? 'biologicalSex') or (jsonb_typeof(payload->'biologicalSex') = 'string' and payload->>'biologicalSex' in ('MALE','FEMALE','UNSPECIFIED'))),
  check(not (payload ? 'heightCm') or (jsonb_typeof(payload->'heightCm') = 'number' and (payload->>'heightCm')::numeric between 50 and 280)),
  check(not (payload ? 'weightKg') or (jsonb_typeof(payload->'weightKg') = 'number' and (payload->>'weightKg')::numeric between 10 and 500)),
  check(not (payload ? 'targetWeightKg') or (jsonb_typeof(payload->'targetWeightKg') = 'number' and (payload->>'targetWeightKg')::numeric between 10 and 500)),
  check(not (payload ? 'activityLevel') or (jsonb_typeof(payload->'activityLevel') = 'string' and payload->>'activityLevel' in ('SEDENTARY','LIGHT','MODERATE','ACTIVE','VERY_ACTIVE'))),
  check(not (payload ? 'fitnessGoal') or (jsonb_typeof(payload->'fitnessGoal') = 'string' and payload->>'fitnessGoal' in ('FAT_LOSS','MUSCLE_GAIN','STRENGTH','RECOMPOSITION','MAINTENANCE','ENDURANCE'))),
  check(not (payload ? 'liftingExperience') or (jsonb_typeof(payload->'liftingExperience') = 'string' and payload->>'liftingExperience' in ('BEGINNER','INTERMEDIATE','ADVANCED'))),
  check(not (payload ? 'weeklySessions') or (jsonb_typeof(payload->'weeklySessions') = 'number' and (payload->>'weeklySessions')::numeric between 0 and 14 and mod((payload->>'weeklySessions')::numeric, 1) = 0)),
  check(not (payload ? 'availableEquipment') or (jsonb_typeof(payload->'availableEquipment') = 'array' and jsonb_array_length(payload->'availableEquipment') <= 40)),
  check(not (payload ? 'dietaryPreferences') or (jsonb_typeof(payload->'dietaryPreferences') = 'array' and jsonb_array_length(payload->'dietaryPreferences') <= 30)),
  check(not (payload ? 'allergens') or (jsonb_typeof(payload->'allergens') = 'array' and jsonb_array_length(payload->'allergens') <= 40)),
  check(not (payload ? 'weightUnit') or (jsonb_typeof(payload->'weightUnit') = 'string' and payload->>'weightUnit' in ('kg','lb'))),
  check(not (payload ? 'distanceUnit') or (jsonb_typeof(payload->'distanceUnit') = 'string' and payload->>'distanceUnit' in ('km','mi'))),
  check(not (payload ? 'measurementUnit') or (jsonb_typeof(payload->'measurementUnit') = 'string' and payload->>'measurementUnit' in ('cm','in'))),
  check(not (payload ? 'locale') or (jsonb_typeof(payload->'locale') = 'string' and payload->>'locale' in ('fr','en'))),
  check(not (payload ? 'completedAt') or payload->>'completedAt' is null or (payload->>'completedAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.user_profiles enable row level security;
create policy owner_read on public.user_profiles for select to authenticated using (owner_id = auth.uid());
revoke all on public.user_profiles from anon, authenticated;
grant select on public.user_profiles to authenticated;
create index user_profiles_owner_updated on public.user_profiles(owner_id, updated_at, id);
create unique index one_active_user_profile on public.user_profiles(owner_id) where payload->>'deletedAt' is null;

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
    'fasting_plans','fasting_logs'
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
    'fasting_plans','fasting_logs'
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
    'fasting_plans','fasting_logs'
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
