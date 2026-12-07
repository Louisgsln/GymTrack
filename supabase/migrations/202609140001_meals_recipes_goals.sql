-- Wave 2 / Lot 22: Saved Meals, Recipes, Nutrition Goals & Daily Overrides tables, RLS, and RPC allowlist.

create table public.saved_meals (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  default_meal_slot_id uuid generated always as ((payload->>'defaultMealSlotId')::uuid) stored,
  unique(id, owner_id),
  foreign key(default_meal_slot_id, owner_id) references public.meal_slots(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','name']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','name','description','defaultMealSlotId','tags','archived','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'name') = 'string' and length(btrim(payload->>'name')) between 1 and 160) is true),
  check(not (payload ? 'description') or (jsonb_typeof(payload->'description') = 'string' and length(payload->>'description') <= 2000)),
  check(not (payload ? 'tags') or public.valid_string_list(payload->'tags', 20, 60)),
  check(not (payload ? 'archived') or jsonb_typeof(payload->'archived') = 'boolean'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.saved_meals enable row level security;
create policy owner_read on public.saved_meals for select to authenticated using (owner_id = auth.uid());
revoke all on public.saved_meals from anon, authenticated;
grant select on public.saved_meals to authenticated;
create index saved_meals_owner_updated on public.saved_meals(owner_id, updated_at);
create index saved_meals_owner_name on public.saved_meals(owner_id, (payload->>'name')) where payload->>'deletedAt' is null;

create table public.saved_meal_items (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  saved_meal_id uuid generated always as ((payload->>'savedMealId')::uuid) stored not null,
  unique(id, owner_id),
  foreign key(saved_meal_id, owner_id) references public.saved_meals(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','savedMealId','position','foodProvider','foodName','servingDescription','servings','nutrients','foodSnapshot']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt','savedMealId','position',
    'foodProvider','foodExternalId','foodBarcode','foodName','foodBrand',
    'servingId','servingDescription','servings','nutrients','foodSnapshot','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'position') = 'number' and (payload->>'position')::numeric >= 0 and mod((payload->>'position')::numeric, 1) = 0) is true),
  check((jsonb_typeof(payload->'foodProvider') = 'string' and payload->>'foodProvider' in ('INTERNAL','CUSTOM','OPEN_FOOD_FACTS','USDA','RESTAURANT')) is true),
  check((jsonb_typeof(payload->'foodName') = 'string' and length(btrim(payload->>'foodName')) between 1 and 160) is true),
  check((jsonb_typeof(payload->'servingDescription') = 'string' and length(btrim(payload->>'servingDescription')) between 1 and 120) is true),
  check((jsonb_typeof(payload->'servings') = 'number' and (payload->>'servings')::numeric > 0) is true),
  check(public.valid_nutrients(payload->'nutrients')),
  check(jsonb_typeof(payload->'foodSnapshot') = 'object'),
  check(not (payload ? 'foodBarcode') or (jsonb_typeof(payload->'foodBarcode') = 'string' and length(btrim(payload->>'foodBarcode')) between 4 and 32)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.saved_meal_items enable row level security;
create policy owner_read on public.saved_meal_items for select to authenticated using (owner_id = auth.uid());
revoke all on public.saved_meal_items from anon, authenticated;
grant select on public.saved_meal_items to authenticated;
create index saved_meal_items_owner_updated on public.saved_meal_items(owner_id, updated_at);
create index saved_meal_items_parent on public.saved_meal_items(owner_id, saved_meal_id, ((payload->>'position')::bigint)) where payload->>'deletedAt' is null;

create table public.recipes (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','name','totalServings']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt','name','description',
    'totalServings','totalYieldGrams','prepMinutes','cookMinutes','instructions',
    'sourceUrl','sourceType','tags','archived','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'name') = 'string' and length(btrim(payload->>'name')) between 1 and 160) is true),
  check((jsonb_typeof(payload->'totalServings') = 'number' and (payload->>'totalServings')::numeric > 0) is true),
  check(not (payload ? 'totalYieldGrams') or (jsonb_typeof(payload->'totalYieldGrams') = 'number' and (payload->>'totalYieldGrams')::numeric > 0)),
  check(not (payload ? 'prepMinutes') or (jsonb_typeof(payload->'prepMinutes') = 'number' and (payload->>'prepMinutes')::numeric between 0 and 10080 and mod((payload->>'prepMinutes')::numeric, 1) = 0)),
  check(not (payload ? 'cookMinutes') or (jsonb_typeof(payload->'cookMinutes') = 'number' and (payload->>'cookMinutes')::numeric between 0 and 10080 and mod((payload->>'cookMinutes')::numeric, 1) = 0)),
  check(not (payload ? 'description') or (jsonb_typeof(payload->'description') = 'string' and length(payload->>'description') <= 4000)),
  check(not (payload ? 'instructions') or public.valid_string_list(payload->'instructions', 100, 2000)),
  check(not (payload ? 'sourceUrl') or (jsonb_typeof(payload->'sourceUrl') = 'string' and length(btrim(payload->>'sourceUrl')) between 1 and 2000)),
  check(not (payload ? 'sourceType') or (jsonb_typeof(payload->'sourceType') = 'string' and payload->>'sourceType' in ('MANUAL','BULK_IMPORT','WEB_JSONLD'))),
  check(not (payload ? 'tags') or public.valid_string_list(payload->'tags', 20, 60)),
  check(not (payload ? 'archived') or jsonb_typeof(payload->'archived') = 'boolean'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.recipes enable row level security;
create policy owner_read on public.recipes for select to authenticated using (owner_id = auth.uid());
revoke all on public.recipes from anon, authenticated;
grant select on public.recipes to authenticated;
create index recipes_owner_updated on public.recipes(owner_id, updated_at);
create index recipes_owner_name on public.recipes(owner_id, (payload->>'name')) where payload->>'deletedAt' is null;

create table public.recipe_ingredients (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  recipe_id uuid generated always as ((payload->>'recipeId')::uuid) stored not null,
  unique(id, owner_id),
  foreign key(recipe_id, owner_id) references public.recipes(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','recipeId','position','foodProvider','foodName','servingDescription','servings','nutrients','foodSnapshot']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt','recipeId','position','rawText',
    'foodProvider','foodExternalId','foodBarcode','foodName','foodBrand',
    'servingId','servingDescription','servings','gramWeight','nutrients','foodSnapshot','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'position') = 'number' and (payload->>'position')::numeric >= 0 and mod((payload->>'position')::numeric, 1) = 0) is true),
  check((jsonb_typeof(payload->'foodProvider') = 'string' and payload->>'foodProvider' in ('INTERNAL','CUSTOM','OPEN_FOOD_FACTS','USDA','RESTAURANT')) is true),
  check((jsonb_typeof(payload->'foodName') = 'string' and length(btrim(payload->>'foodName')) between 1 and 160) is true),
  check((jsonb_typeof(payload->'servingDescription') = 'string' and length(btrim(payload->>'servingDescription')) between 1 and 120) is true),
  check((jsonb_typeof(payload->'servings') = 'number' and (payload->>'servings')::numeric > 0) is true),
  check(not (payload ? 'gramWeight') or (jsonb_typeof(payload->'gramWeight') = 'number' and (payload->>'gramWeight')::numeric > 0)),
  check(public.valid_nutrients(payload->'nutrients')),
  check(jsonb_typeof(payload->'foodSnapshot') = 'object'),
  check(not (payload ? 'rawText') or (jsonb_typeof(payload->'rawText') = 'string' and length(btrim(payload->>'rawText')) between 1 and 500)),
  check(not (payload ? 'foodBarcode') or (jsonb_typeof(payload->'foodBarcode') = 'string' and length(btrim(payload->>'foodBarcode')) between 4 and 32)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.recipe_ingredients enable row level security;
create policy owner_read on public.recipe_ingredients for select to authenticated using (owner_id = auth.uid());
revoke all on public.recipe_ingredients from anon, authenticated;
grant select on public.recipe_ingredients to authenticated;
create index recipe_ingredients_owner_updated on public.recipe_ingredients(owner_id, updated_at);
create index recipe_ingredients_parent on public.recipe_ingredients(owner_id, recipe_id, ((payload->>'position')::bigint)) where payload->>'deletedAt' is null;

create table public.nutrition_goals (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','mode','targetCalories','proteinG','carbsG','fatG','carbDisplayMode','netCarbsRegion','dashboardMode','exerciseCalorieMode','active']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt','mode','targetCalories','proteinG','carbsG','fatG',
    'proteinPct','carbsPct','fatPct','fiberG','sodiumMg','sugarG','saturatedFatG',
    'carbDisplayMode','netCarbsRegion','dashboardMode','customDashboardNutrients',
    'exerciseCalorieMode','exerciseCaloriePercent','trainingDayCaloriesDelta','trainingDayCarbsDeltaG',
    'trainingDayProteinDeltaG','restDayCaloriesDelta','restDayCarbsDeltaG','dayOfWeekTargets',
    'mealGoals','energyProfile','active','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'mode') = 'string' and payload->>'mode' in ('GRAMS','PERCENTAGE')) is true),
  check((jsonb_typeof(payload->'targetCalories') = 'number' and (payload->>'targetCalories')::numeric > 0 and (payload->>'targetCalories')::numeric <= 25000) is true),
  check((jsonb_typeof(payload->'proteinG') = 'number' and (payload->>'proteinG')::numeric >= 0) is true),
  check((jsonb_typeof(payload->'carbsG') = 'number' and (payload->>'carbsG')::numeric >= 0) is true),
  check((jsonb_typeof(payload->'fatG') = 'number' and (payload->>'fatG')::numeric >= 0) is true),
  check((jsonb_typeof(payload->'carbDisplayMode') = 'string' and payload->>'carbDisplayMode' in ('TOTAL_CARBS','NET_CARBS')) is true),
  check((jsonb_typeof(payload->'netCarbsRegion') = 'string' and payload->>'netCarbsRegion' in ('US','EU')) is true),
  check((jsonb_typeof(payload->'dashboardMode') = 'string' and payload->>'dashboardMode' in ('MACROS','BALANCED','HEART','LOW_CARB','CUSTOM')) is true),
  check((jsonb_typeof(payload->'exerciseCalorieMode') = 'string' and payload->>'exerciseCalorieMode' in ('OFF','ADD_TO_GOAL','PERCENTAGE')) is true),
  check(jsonb_typeof(payload->'active') = 'boolean'),
  check(not (payload ? 'exerciseCaloriePercent') or (jsonb_typeof(payload->'exerciseCaloriePercent') = 'number' and (payload->>'exerciseCaloriePercent')::numeric between 0 and 100)),
  check(
    payload->>'mode' != 'PERCENTAGE' or (
      jsonb_typeof(payload->'proteinPct') = 'number'
      and jsonb_typeof(payload->'carbsPct') = 'number'
      and jsonb_typeof(payload->'fatPct') = 'number'
      and (payload->>'proteinPct')::numeric between 0 and 100
      and (payload->>'carbsPct')::numeric between 0 and 100
      and (payload->>'fatPct')::numeric between 0 and 100
      and abs((payload->>'proteinPct')::numeric + (payload->>'carbsPct')::numeric + (payload->>'fatPct')::numeric - 100) <= 0.01
    )
  ),
  check(not (payload ? 'customDashboardNutrients') or public.valid_string_list(payload->'customDashboardNutrients', 20, 40)),
  check(not (payload ? 'dayOfWeekTargets') or jsonb_typeof(payload->'dayOfWeekTargets') = 'object'),
  check(not (payload ? 'mealGoals') or jsonb_typeof(payload->'mealGoals') = 'object'),
  check(not (payload ? 'energyProfile') or jsonb_typeof(payload->'energyProfile') = 'object'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.nutrition_goals enable row level security;
create policy owner_read on public.nutrition_goals for select to authenticated using (owner_id = auth.uid());
revoke all on public.nutrition_goals from anon, authenticated;
grant select on public.nutrition_goals to authenticated;
create index nutrition_goals_owner_updated on public.nutrition_goals(owner_id, updated_at);
create index nutrition_goals_owner_active on public.nutrition_goals(owner_id, ((payload->>'active')::boolean)) where payload->>'deletedAt' is null;

create table public.daily_nutrition_overrides (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','diaryDate','dayType']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt','diaryDate','dayType',
    'customCalories','customProteinG','customCarbsG','customFatG','note','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'diaryDate') = 'string' and (payload->>'diaryDate')::date is not null) is true),
  check((jsonb_typeof(payload->'dayType') = 'string' and payload->>'dayType' in ('AUTO','TRAINING','REST','CUSTOM')) is true),
  check(not (payload ? 'customCalories') or (jsonb_typeof(payload->'customCalories') = 'number' and (payload->>'customCalories')::numeric > 0 and (payload->>'customCalories')::numeric <= 25000)),
  check(not (payload ? 'customProteinG') or (jsonb_typeof(payload->'customProteinG') = 'number' and (payload->>'customProteinG')::numeric >= 0)),
  check(not (payload ? 'customCarbsG') or (jsonb_typeof(payload->'customCarbsG') = 'number' and (payload->>'customCarbsG')::numeric >= 0)),
  check(not (payload ? 'customFatG') or (jsonb_typeof(payload->'customFatG') = 'number' and (payload->>'customFatG')::numeric >= 0)),
  check(not (payload ? 'note') or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 2000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.daily_nutrition_overrides enable row level security;
create policy owner_read on public.daily_nutrition_overrides for select to authenticated using (owner_id = auth.uid());
revoke all on public.daily_nutrition_overrides from anon, authenticated;
grant select on public.daily_nutrition_overrides to authenticated;
create index daily_nutrition_overrides_owner_updated on public.daily_nutrition_overrides(owner_id, updated_at);
create unique index daily_nutrition_overrides_owner_date_active on public.daily_nutrition_overrides(owner_id, (payload->>'diaryDate')) where payload->>'deletedAt' is null;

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
    'nutrition_goals','daily_nutrition_overrides'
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
