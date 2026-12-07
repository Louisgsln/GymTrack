-- Wave 5 / Lot 25: Progress Photos (§105–§106), Meal Planner & Recipe Library (§113–§118),
-- Grocery List & Pantry (§119–§124), and 41-table sync RPC allowlists.
-- Note: `progress_photo_files` remains strictly SQLite-only and is never synced.

create table public.progress_photos (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','diaryDate','pose','visibility','mimeType','byteSize','capturedAt']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'diaryDate','pose','customPoseLabel','visibility','weightKgSnapshot',
    'note','mimeType','byteSize','width','height','sha256',
    'storagePath','localFileId','capturedAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((payload->>'diaryDate')::date is not null),
  check(jsonb_typeof(payload->'pose') = 'string' and payload->>'pose' in ('FRONT','SIDE','BACK','CUSTOM')),
  check(not (payload ? 'customPoseLabel') or (jsonb_typeof(payload->'customPoseLabel') = 'string' and length(btrim(payload->>'customPoseLabel')) between 1 and 80)),
  check(jsonb_typeof(payload->'visibility') = 'string' and payload->>'visibility' = 'PRIVATE'),
  check(not (payload ? 'weightKgSnapshot') or (jsonb_typeof(payload->'weightKgSnapshot') = 'number' and (payload->>'weightKgSnapshot')::numeric between 10 and 500)),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 2000)),
  check(jsonb_typeof(payload->'mimeType') = 'string' and payload->>'mimeType' in ('image/jpeg','image/png','image/webp')),
  check((jsonb_typeof(payload->'byteSize') = 'number' and (payload->>'byteSize')::numeric > 0 and (payload->>'byteSize')::numeric <= 26214400 and mod((payload->>'byteSize')::numeric, 1) = 0) is true),
  check(not (payload ? 'width') or (jsonb_typeof(payload->'width') = 'number' and (payload->>'width')::numeric between 1 and 16384 and mod((payload->>'width')::numeric, 1) = 0)),
  check(not (payload ? 'height') or (jsonb_typeof(payload->'height') = 'number' and (payload->>'height')::numeric between 1 and 16384 and mod((payload->>'height')::numeric, 1) = 0)),
  check(not (payload ? 'sha256') or (jsonb_typeof(payload->'sha256') = 'string' and length(btrim(payload->>'sha256')) between 1 and 128)),
  check(not (payload ? 'storagePath') or (jsonb_typeof(payload->'storagePath') = 'string' and length(btrim(payload->>'storagePath')) between 1 and 1000)),
  check(not (payload ? 'localFileId') or (jsonb_typeof(payload->'localFileId') = 'string' and length(btrim(payload->>'localFileId')) between 1 and 160)),
  check((payload->>'capturedAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.progress_photos enable row level security;
create policy owner_read on public.progress_photos for select to authenticated using (owner_id = auth.uid());
revoke all on public.progress_photos from anon, authenticated;
grant select on public.progress_photos to authenticated;
create index progress_photos_owner_updated on public.progress_photos(owner_id, updated_at, id);
create index progress_photos_owner_date on public.progress_photos(owner_id, (payload->>'diaryDate')) where payload->>'deletedAt' is null;

create table public.meal_plans (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','name','startDate','daysCount','targetCalories','targetProteinG','targetCarbsG','targetFatG','mealsPerDay','status']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'name','startDate','daysCount','targetCalories','targetProteinG',
    'targetCarbsG','targetFatG','mealsPerDay','budgetLevel','maxPrepMinutes',
    'dietaryPreferences','allergensExcluded','status','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'name') = 'string' and length(btrim(payload->>'name')) between 1 and 160),
  check((payload->>'startDate')::date is not null),
  check((jsonb_typeof(payload->'daysCount') = 'number' and (payload->>'daysCount')::numeric between 1 and 14 and mod((payload->>'daysCount')::numeric, 1) = 0) is true),
  check((jsonb_typeof(payload->'targetCalories') = 'number' and (payload->>'targetCalories')::numeric > 0 and (payload->>'targetCalories')::numeric <= 25000) is true),
  check((jsonb_typeof(payload->'targetProteinG') = 'number' and (payload->>'targetProteinG')::numeric >= 0 and (payload->>'targetProteinG')::numeric <= 1000) is true),
  check((jsonb_typeof(payload->'targetCarbsG') = 'number' and (payload->>'targetCarbsG')::numeric >= 0 and (payload->>'targetCarbsG')::numeric <= 2000) is true),
  check((jsonb_typeof(payload->'targetFatG') = 'number' and (payload->>'targetFatG')::numeric >= 0 and (payload->>'targetFatG')::numeric <= 1000) is true),
  check((jsonb_typeof(payload->'mealsPerDay') = 'number' and (payload->>'mealsPerDay')::numeric between 1 and 6 and mod((payload->>'mealsPerDay')::numeric, 1) = 0) is true),
  check(not (payload ? 'budgetLevel') or (jsonb_typeof(payload->'budgetLevel') = 'string' and payload->>'budgetLevel' in ('LOW','MEDIUM','FLEXIBLE'))),
  check(not (payload ? 'maxPrepMinutes') or (jsonb_typeof(payload->'maxPrepMinutes') = 'number' and (payload->>'maxPrepMinutes')::numeric between 1 and 480 and mod((payload->>'maxPrepMinutes')::numeric, 1) = 0)),
  check(not (payload ? 'dietaryPreferences') or (jsonb_typeof(payload->'dietaryPreferences') = 'array' and jsonb_array_length(payload->'dietaryPreferences') <= 30)),
  check(not (payload ? 'allergensExcluded') or (jsonb_typeof(payload->'allergensExcluded') = 'array' and jsonb_array_length(payload->'allergensExcluded') <= 40)),
  check(jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('DRAFT','ACTIVE','ARCHIVED')),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.meal_plans enable row level security;
create policy owner_read on public.meal_plans for select to authenticated using (owner_id = auth.uid());
revoke all on public.meal_plans from anon, authenticated;
grant select on public.meal_plans to authenticated;
create index meal_plans_owner_updated on public.meal_plans(owner_id, updated_at, id);
create index meal_plans_owner_status_start on public.meal_plans(owner_id, (payload->>'status'), (payload->>'startDate')) where payload->>'deletedAt' is null;

create table public.meal_plan_days (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  meal_plan_id uuid generated always as ((payload->>'mealPlanId')::uuid) stored not null,
  unique(id, owner_id),
  unique(id, meal_plan_id, owner_id),
  foreign key (meal_plan_id, owner_id) references public.meal_plans(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','mealPlanId','dayIndex','diaryDate']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'mealPlanId','dayIndex','diaryDate','isTrainingDay','targetCalories',
    'notes','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'dayIndex') = 'number' and (payload->>'dayIndex')::numeric between 0 and 13 and mod((payload->>'dayIndex')::numeric, 1) = 0) is true),
  check((payload->>'diaryDate')::date is not null),
  check(not (payload ? 'isTrainingDay') or jsonb_typeof(payload->'isTrainingDay') = 'boolean'),
  check(not (payload ? 'targetCalories') or (jsonb_typeof(payload->'targetCalories') = 'number' and (payload->>'targetCalories')::numeric > 0 and (payload->>'targetCalories')::numeric <= 25000)),
  check(not (payload ? 'notes') or (jsonb_typeof(payload->'notes') = 'string' and length(payload->>'notes') <= 2000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.meal_plan_days enable row level security;
create policy owner_read on public.meal_plan_days for select to authenticated using (owner_id = auth.uid());
revoke all on public.meal_plan_days from anon, authenticated;
grant select on public.meal_plan_days to authenticated;
create index meal_plan_days_owner_updated on public.meal_plan_days(owner_id, updated_at, id);
create index meal_plan_days_plan_day on public.meal_plan_days(meal_plan_id, ((payload->>'dayIndex')::int)) where payload->>'deletedAt' is null;

create table public.meal_plan_meals (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  meal_plan_day_id uuid generated always as ((payload->>'mealPlanDayId')::uuid) stored not null,
  meal_plan_id uuid generated always as ((payload->>'mealPlanId')::uuid) stored not null,
  unique(id, owner_id),
  foreign key (meal_plan_day_id, meal_plan_id, owner_id) references public.meal_plan_days(id, meal_plan_id, owner_id),
  foreign key (meal_plan_id, owner_id) references public.meal_plans(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','mealPlanDayId','mealPlanId','position','slotKey','title','sourceType','sourceId','servings','nutrients','ingredients']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'mealPlanDayId','mealPlanId','position','slotKey','title',
    'sourceType','sourceId','servings','prepMinutes','nutrients',
    'ingredients','loggedDiaryEntryId','loggedAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'position') = 'number' and (payload->>'position')::numeric >= 0 and mod((payload->>'position')::numeric, 1) = 0) is true),
  check(jsonb_typeof(payload->'slotKey') = 'string' and length(btrim(payload->>'slotKey')) between 1 and 80),
  check(jsonb_typeof(payload->'title') = 'string' and length(btrim(payload->>'title')) between 1 and 200),
  check(jsonb_typeof(payload->'sourceType') = 'string' and payload->>'sourceType' in ('RECIPE_LIBRARY','USER_RECIPE','SAVED_MEAL','FOOD')),
  check(jsonb_typeof(payload->'sourceId') = 'string' and length(btrim(payload->>'sourceId')) between 1 and 160),
  check((jsonb_typeof(payload->'servings') = 'number' and (payload->>'servings')::numeric > 0 and (payload->>'servings')::numeric <= 100) is true),
  check(not (payload ? 'prepMinutes') or (jsonb_typeof(payload->'prepMinutes') = 'number' and (payload->>'prepMinutes')::numeric between 0 and 480 and mod((payload->>'prepMinutes')::numeric, 1) = 0)),
  check(jsonb_typeof(payload->'nutrients') = 'object'),
  check(jsonb_typeof(payload->'ingredients') = 'array' and jsonb_array_length(payload->'ingredients') <= 100),
  check(not (payload ? 'loggedDiaryEntryId') or payload->>'loggedDiaryEntryId' is null or (payload->>'loggedDiaryEntryId')::uuid is not null),
  check(not (payload ? 'loggedAt') or payload->>'loggedAt' is null or (payload->>'loggedAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.meal_plan_meals enable row level security;
create policy owner_read on public.meal_plan_meals for select to authenticated using (owner_id = auth.uid());
revoke all on public.meal_plan_meals from anon, authenticated;
grant select on public.meal_plan_meals to authenticated;
create index meal_plan_meals_owner_updated on public.meal_plan_meals(owner_id, updated_at, id);
create index meal_plan_meals_day_position on public.meal_plan_meals(meal_plan_day_id, ((payload->>'position')::int)) where payload->>'deletedAt' is null;

create table public.grocery_lists (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  meal_plan_id uuid generated always as ((payload->>'mealPlanId')::uuid) stored,
  unique(id, owner_id),
  foreign key (meal_plan_id, owner_id) references public.meal_plans(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','name','status']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'name','mealPlanId','startDate','endDate','status','shareCode','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'name') = 'string' and length(btrim(payload->>'name')) between 1 and 160),
  check(not (payload ? 'mealPlanId') or payload->>'mealPlanId' is null or (payload->>'mealPlanId')::uuid is not null),
  check(not (payload ? 'startDate') or (payload->>'startDate')::date is not null),
  check(not (payload ? 'endDate') or (payload->>'endDate')::date is not null),
  check(jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('ACTIVE','COMPLETED','ARCHIVED')),
  check(not (payload ? 'shareCode') or (jsonb_typeof(payload->'shareCode') = 'string' and length(btrim(payload->>'shareCode')) between 1 and 120)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.grocery_lists enable row level security;
create policy owner_read on public.grocery_lists for select to authenticated using (owner_id = auth.uid());
revoke all on public.grocery_lists from anon, authenticated;
grant select on public.grocery_lists to authenticated;
create index grocery_lists_owner_updated on public.grocery_lists(owner_id, updated_at, id);
create index grocery_lists_owner_status on public.grocery_lists(owner_id, (payload->>'status')) where payload->>'deletedAt' is null;

create table public.grocery_items (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  grocery_list_id uuid generated always as ((payload->>'groceryListId')::uuid) stored not null,
  unique(id, owner_id),
  foreign key (grocery_list_id, owner_id) references public.grocery_lists(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','groceryListId','name','normalizedName','quantity','unit','category','checked','alreadyInPantry']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'groceryListId','name','normalizedName','quantity','unit',
    'category','checked','alreadyInPantry','sourceMealIds','note','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'name') = 'string' and length(btrim(payload->>'name')) between 1 and 160),
  check(jsonb_typeof(payload->'normalizedName') = 'string' and length(btrim(payload->>'normalizedName')) between 1 and 160),
  check((jsonb_typeof(payload->'quantity') = 'number' and (payload->>'quantity')::numeric > 0 and (payload->>'quantity')::numeric <= 100000) is true),
  check(jsonb_typeof(payload->'unit') = 'string' and payload->>'unit' in ('g','kg','ml','l','piece','tbsp','tsp','cup','oz','serving')),
  check(jsonb_typeof(payload->'category') = 'string' and payload->>'category' in ('PRODUCE','PROTEIN','DAIRY','GRAINS','PANTRY_STAPLES','FROZEN','BEVERAGES','SPICES_CONDIMENTS','OTHER')),
  check(jsonb_typeof(payload->'checked') = 'boolean'),
  check(jsonb_typeof(payload->'alreadyInPantry') = 'boolean'),
  check(not (payload ? 'sourceMealIds') or (jsonb_typeof(payload->'sourceMealIds') = 'array' and jsonb_array_length(payload->'sourceMealIds') <= 200)),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 1000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.grocery_items enable row level security;
create policy owner_read on public.grocery_items for select to authenticated using (owner_id = auth.uid());
revoke all on public.grocery_items from anon, authenticated;
grant select on public.grocery_items to authenticated;
create index grocery_items_owner_updated on public.grocery_items(owner_id, updated_at, id);
create index grocery_items_list_category on public.grocery_items(grocery_list_id, (payload->>'category')) where payload->>'deletedAt' is null;

create table public.pantry_items (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','name','normalizedName','quantity','unit','category']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'name','normalizedName','quantity','unit','category',
    'expiresOn','lowStockThreshold','note','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'name') = 'string' and length(btrim(payload->>'name')) between 1 and 160),
  check(jsonb_typeof(payload->'normalizedName') = 'string' and length(btrim(payload->>'normalizedName')) between 1 and 160),
  check((jsonb_typeof(payload->'quantity') = 'number' and (payload->>'quantity')::numeric >= 0 and (payload->>'quantity')::numeric <= 100000) is true),
  check(jsonb_typeof(payload->'unit') = 'string' and payload->>'unit' in ('g','kg','ml','l','piece','tbsp','tsp','cup','oz','serving')),
  check(jsonb_typeof(payload->'category') = 'string' and payload->>'category' in ('PRODUCE','PROTEIN','DAIRY','GRAINS','PANTRY_STAPLES','FROZEN','BEVERAGES','SPICES_CONDIMENTS','OTHER')),
  check(not (payload ? 'expiresOn') or (payload->>'expiresOn')::date is not null),
  check(not (payload ? 'lowStockThreshold') or (jsonb_typeof(payload->'lowStockThreshold') = 'number' and (payload->>'lowStockThreshold')::numeric >= 0 and (payload->>'lowStockThreshold')::numeric <= 100000)),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 1000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.pantry_items enable row level security;
create policy owner_read on public.pantry_items for select to authenticated using (owner_id = auth.uid());
revoke all on public.pantry_items from anon, authenticated;
grant select on public.pantry_items to authenticated;
create index pantry_items_owner_updated on public.pantry_items(owner_id, updated_at, id);
create index pantry_items_owner_name on public.pantry_items(owner_id, (payload->>'normalizedName')) where payload->>'deletedAt' is null;

-- Update sync RPC allowlists to all 41 syncable tables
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
    'grocery_lists','grocery_items','pantry_items'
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
    'grocery_lists','grocery_items','pantry_items'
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
    'grocery_lists','grocery_items','pantry_items'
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
