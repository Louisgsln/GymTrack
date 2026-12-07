-- Wave 3 / Lot 23: Health, Activity, Progress, Body Metrics, Daily Completions & Fasting tables, RLS, and RPC allowlist (33 syncable tables).

create table public.water_logs (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','diaryDate','amountMl','loggedAt']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','diaryDate','amountMl','loggedAt','note','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null and (payload->>'loggedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'diaryDate') = 'string' and (payload->>'diaryDate')::date is not null) is true),
  check((jsonb_typeof(payload->'amountMl') = 'number' and (payload->>'amountMl')::numeric > 0 and (payload->>'amountMl')::numeric <= 20000) is true),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 1000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.water_logs enable row level security;
create policy owner_read on public.water_logs for select to authenticated using (owner_id = auth.uid());
revoke all on public.water_logs from anon, authenticated;
grant select on public.water_logs to authenticated;
create index water_logs_owner_updated on public.water_logs(owner_id, updated_at);
create index water_logs_owner_date on public.water_logs(owner_id, (payload->>'diaryDate')) where payload->>'deletedAt' is null;

create table public.activity_entries (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','diaryDate','activityType','label','durationMinutes','caloriesEstimated','source']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt','diaryDate','activityType','label',
    'durationMinutes','distanceMeters','caloriesEstimated','source','externalEventId',
    'startedAt','endedAt','note','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'diaryDate') = 'string' and (payload->>'diaryDate')::date is not null) is true),
  check((jsonb_typeof(payload->'activityType') = 'string' and payload->>'activityType' in ('CARDIO','WALKING','RUNNING','CYCLING','SWIMMING','HIIT','SPORTS','OTHER')) is true),
  check((jsonb_typeof(payload->'label') = 'string' and length(btrim(payload->>'label')) between 1 and 160) is true),
  check((jsonb_typeof(payload->'durationMinutes') = 'number' and (payload->>'durationMinutes')::numeric > 0 and (payload->>'durationMinutes')::numeric <= 1440) is true),
  check(not (payload ? 'distanceMeters') or (jsonb_typeof(payload->'distanceMeters') = 'number' and (payload->>'distanceMeters')::numeric between 0 and 500000)),
  check((jsonb_typeof(payload->'caloriesEstimated') = 'number' and (payload->>'caloriesEstimated')::numeric between 0 and 25000) is true),
  check((jsonb_typeof(payload->'source') = 'string' and payload->>'source' in ('WORKOUT_LOG','MANUAL_CARDIO','APPLE_HEALTH','HEALTH_CONNECT','STRAVA','GARMIN','FITBIT','WATCH')) is true),
  check(not (payload ? 'externalEventId') or (jsonb_typeof(payload->'externalEventId') = 'string' and length(btrim(payload->>'externalEventId')) between 1 and 160)),
  check(not (payload ? 'startedAt') or (payload->>'startedAt')::timestamptz is not null),
  check(not (payload ? 'endedAt') or (payload->>'endedAt')::timestamptz is not null),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 2000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.activity_entries enable row level security;
create policy owner_read on public.activity_entries for select to authenticated using (owner_id = auth.uid());
revoke all on public.activity_entries from anon, authenticated;
grant select on public.activity_entries to authenticated;
create index activity_entries_owner_updated on public.activity_entries(owner_id, updated_at);
create index activity_entries_owner_date on public.activity_entries(owner_id, (payload->>'diaryDate')) where payload->>'deletedAt' is null;
create index activity_entries_owner_source_ext on public.activity_entries(owner_id, (payload->>'source'), (payload->>'externalEventId'))
  where payload->>'externalEventId' is not null and payload->>'deletedAt' is null;

create table public.step_entries (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','diaryDate','steps','source']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','diaryDate','steps','source','externalEventId','caloriesEstimated','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'diaryDate') = 'string' and (payload->>'diaryDate')::date is not null) is true),
  check((jsonb_typeof(payload->'steps') = 'number' and (payload->>'steps')::numeric between 0 and 250000 and mod((payload->>'steps')::numeric, 1) = 0) is true),
  check((jsonb_typeof(payload->'source') = 'string' and payload->>'source' in ('WORKOUT_LOG','MANUAL_CARDIO','APPLE_HEALTH','HEALTH_CONNECT','STRAVA','GARMIN','FITBIT','WATCH')) is true),
  check(not (payload ? 'externalEventId') or (jsonb_typeof(payload->'externalEventId') = 'string' and length(btrim(payload->>'externalEventId')) between 1 and 160)),
  check(not (payload ? 'caloriesEstimated') or (jsonb_typeof(payload->'caloriesEstimated') = 'number' and (payload->>'caloriesEstimated')::numeric between 0 and 25000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.step_entries enable row level security;
create policy owner_read on public.step_entries for select to authenticated using (owner_id = auth.uid());
revoke all on public.step_entries from anon, authenticated;
grant select on public.step_entries to authenticated;
create index step_entries_owner_updated on public.step_entries(owner_id, updated_at);
create index step_entries_owner_date on public.step_entries(owner_id, (payload->>'diaryDate')) where payload->>'deletedAt' is null;
create index step_entries_owner_source_ext on public.step_entries(owner_id, (payload->>'source'), (payload->>'externalEventId'))
  where payload->>'externalEventId' is not null and payload->>'deletedAt' is null;

create table public.weight_entries (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','diaryDate','weightKg','loggedAt']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','diaryDate','weightKg','bodyFatPercent','loggedAt','note','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null and (payload->>'loggedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'diaryDate') = 'string' and (payload->>'diaryDate')::date is not null) is true),
  check((jsonb_typeof(payload->'weightKg') = 'number' and (payload->>'weightKg')::numeric between 10 and 500) is true),
  check(not (payload ? 'bodyFatPercent') or (jsonb_typeof(payload->'bodyFatPercent') = 'number' and (payload->>'bodyFatPercent')::numeric between 1 and 75)),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 2000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.weight_entries enable row level security;
create policy owner_read on public.weight_entries for select to authenticated using (owner_id = auth.uid());
revoke all on public.weight_entries from anon, authenticated;
grant select on public.weight_entries to authenticated;
create index weight_entries_owner_updated on public.weight_entries(owner_id, updated_at);
create index weight_entries_owner_date on public.weight_entries(owner_id, (payload->>'diaryDate')) where payload->>'deletedAt' is null;

create table public.measurement_types (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','key','label','unit','isDefault','position']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','key','label','unit','isDefault','position','archived','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'key') = 'string' and length(btrim(payload->>'key')) between 1 and 80) is true),
  check((jsonb_typeof(payload->'label') = 'string' and length(btrim(payload->>'label')) between 1 and 100) is true),
  check((jsonb_typeof(payload->'unit') = 'string' and payload->>'unit' in ('cm','mm','percent')) is true),
  check(jsonb_typeof(payload->'isDefault') = 'boolean'),
  check((jsonb_typeof(payload->'position') = 'number' and (payload->>'position')::numeric >= 0 and mod((payload->>'position')::numeric, 1) = 0) is true),
  check(not (payload ? 'archived') or jsonb_typeof(payload->'archived') = 'boolean'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.measurement_types enable row level security;
create policy owner_read on public.measurement_types for select to authenticated using (owner_id = auth.uid());
revoke all on public.measurement_types from anon, authenticated;
grant select on public.measurement_types to authenticated;
create index measurement_types_owner_updated on public.measurement_types(owner_id, updated_at);
create index measurement_types_owner_position on public.measurement_types(owner_id, ((payload->>'position')::bigint)) where payload->>'deletedAt' is null;
create unique index measurement_types_owner_key_active on public.measurement_types(owner_id, (payload->>'key')) where payload->>'deletedAt' is null;

create table public.measurement_entries (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  measurement_type_id uuid generated always as ((payload->>'measurementTypeId')::uuid) stored not null,
  unique(id, owner_id),
  foreign key(measurement_type_id, owner_id) references public.measurement_types(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','measurementTypeId','diaryDate','valueCanonical','unit','loggedAt']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','measurementTypeId','diaryDate','valueCanonical','unit','loggedAt','note','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null and (payload->>'loggedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'diaryDate') = 'string' and (payload->>'diaryDate')::date is not null) is true),
  check((jsonb_typeof(payload->'valueCanonical') = 'number' and (payload->>'valueCanonical')::numeric > 0 and (payload->>'valueCanonical')::numeric <= 10000) is true),
  check((jsonb_typeof(payload->'unit') = 'string' and payload->>'unit' in ('cm','mm','percent')) is true),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 2000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.measurement_entries enable row level security;
create policy owner_read on public.measurement_entries for select to authenticated using (owner_id = auth.uid());
revoke all on public.measurement_entries from anon, authenticated;
grant select on public.measurement_entries to authenticated;
create index measurement_entries_owner_updated on public.measurement_entries(owner_id, updated_at);
create index measurement_entries_owner_type_date on public.measurement_entries(owner_id, measurement_type_id, (payload->>'diaryDate')) where payload->>'deletedAt' is null;

create table public.daily_completions (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','diaryDate','completedAt','totalCalories','status']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','diaryDate','completedAt','totalCalories','goalCalories','status','note','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null and (payload->>'completedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'diaryDate') = 'string' and (payload->>'diaryDate')::date is not null) is true),
  check((jsonb_typeof(payload->'totalCalories') = 'number' and (payload->>'totalCalories')::numeric between 0 and 50000) is true),
  check(not (payload ? 'goalCalories') or (jsonb_typeof(payload->'goalCalories') = 'number' and (payload->>'goalCalories')::numeric > 0 and (payload->>'goalCalories')::numeric <= 25000)),
  check((jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('COMPLETED','REOPENED')) is true),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 2000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.daily_completions enable row level security;
create policy owner_read on public.daily_completions for select to authenticated using (owner_id = auth.uid());
revoke all on public.daily_completions from anon, authenticated;
grant select on public.daily_completions to authenticated;
create index daily_completions_owner_updated on public.daily_completions(owner_id, updated_at);
create unique index daily_completions_owner_date_active on public.daily_completions(owner_id, (payload->>'diaryDate')) where payload->>'deletedAt' is null;

create table public.fasting_plans (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','protocol','fastingHours','eatingHours','enabled','nonMedicalAcknowledged']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','protocol','fastingHours','eatingHours','enabled','nonMedicalAcknowledged','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'protocol') = 'string' and payload->>'protocol' in ('16_8','18_6','14_10','20_4','CUSTOM')) is true),
  check((jsonb_typeof(payload->'fastingHours') = 'number' and (payload->>'fastingHours')::numeric between 1 and 24) is true),
  check((jsonb_typeof(payload->'eatingHours') = 'number' and (payload->>'eatingHours')::numeric between 0 and 23) is true),
  check(((payload->>'fastingHours')::numeric + (payload->>'eatingHours')::numeric <= 24) is true),
  check(jsonb_typeof(payload->'enabled') = 'boolean'),
  check(jsonb_typeof(payload->'nonMedicalAcknowledged') = 'boolean'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.fasting_plans enable row level security;
create policy owner_read on public.fasting_plans for select to authenticated using (owner_id = auth.uid());
revoke all on public.fasting_plans from anon, authenticated;
grant select on public.fasting_plans to authenticated;
create index fasting_plans_owner_updated on public.fasting_plans(owner_id, updated_at);
create index fasting_plans_owner_enabled on public.fasting_plans(owner_id, ((payload->>'enabled')::boolean)) where payload->>'deletedAt' is null;

create table public.fasting_logs (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  plan_id uuid generated always as ((payload->>'planId')::uuid) stored,
  unique(id, owner_id),
  foreign key(plan_id, owner_id) references public.fasting_plans(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','startedAt','targetEndAt','status']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','planId','startedAt','targetEndAt','endedAt','status','note','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null and (payload->>'startedAt')::timestamptz is not null and (payload->>'targetEndAt')::timestamptz is not null),
  check(not (payload ? 'endedAt') or payload->>'endedAt' is null or (payload->>'endedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('ACTIVE','COMPLETED','CANCELLED')) is true),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 2000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.fasting_logs enable row level security;
create policy owner_read on public.fasting_logs for select to authenticated using (owner_id = auth.uid());
revoke all on public.fasting_logs from anon, authenticated;
grant select on public.fasting_logs to authenticated;
create index fasting_logs_owner_updated on public.fasting_logs(owner_id, updated_at);
create index fasting_logs_owner_started on public.fasting_logs(owner_id, (payload->>'startedAt')) where payload->>'deletedAt' is null;
create unique index one_active_fast on public.fasting_logs(owner_id) where payload->>'status' = 'ACTIVE' and payload->>'deletedAt' is null;

create or replace function public.apply_local_operation(
  p_operation_id uuid, p_entity_type text, p_entity_id uuid, p_base_revision bigint, p_payload jsonb
) returns text language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  receipt public.sync_receipts;
  current_revision bigint;
  current_owner uuid;
begin
  if owner is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_entity_type is null or not p_entity_type = any(array[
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
  execute format('select revision, owner_id from public.%I where id = $1 for update', p_entity_type)
    into current_revision, current_owner using p_entity_id;
  if current_owner is not null and current_owner != owner then
    raise exception 'OWNER_MISMATCH' using errcode = '42501';
  end if;
  if coalesce(current_revision, 0) != p_base_revision then return 'CONFLICT'; end if;
  execute format('insert into public.%I(id, owner_id, revision, payload) values ($1, $2, $3, $4)
    on conflict(id) do update set revision = excluded.revision, payload = excluded.payload, updated_at = now()', p_entity_type)
    using p_entity_id, owner, p_base_revision + 1, p_payload;
  insert into public.sync_receipts(operation_id, owner_id, entity_type, entity_id, base_revision, payload)
    values(p_operation_id, owner, p_entity_type, p_entity_id, p_base_revision, p_payload);
  return 'APPLIED';
exception when unique_violation then return 'CONFLICT';
end $$;
revoke all on function public.apply_local_operation(uuid, text, uuid, bigint, jsonb) from public, anon;
grant execute on function public.apply_local_operation(uuid, text, uuid, bigint, jsonb) to authenticated;
