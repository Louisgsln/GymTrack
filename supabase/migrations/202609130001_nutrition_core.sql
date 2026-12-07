-- Wave 1 / Lot 21: Nutrition Core syncable tables, additive diary metadata, RLS, and RPC allowlist.

create function public.valid_string_list(
  value jsonb,
  max_items integer,
  max_len integer
) returns boolean
language plpgsql immutable set search_path = '' as $$
declare entry jsonb;
begin
  if jsonb_typeof(value) is distinct from 'array' then return false; end if;
  if jsonb_array_length(value) > max_items then return false; end if;
  for entry in select * from jsonb_array_elements(value) loop
    if jsonb_typeof(entry) is distinct from 'string'
      or length(btrim(entry #>> '{}')) not between 1 and max_len then
      return false;
    end if;
  end loop;
  return true;
end $$;

create function public.valid_food_servings(value jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare item jsonb;
begin
  if jsonb_typeof(value) is distinct from 'array' then return false; end if;
  if jsonb_array_length(value) not between 1 and 30 then return false; end if;
  for item in select * from jsonb_array_elements(value) loop
    if jsonb_typeof(item) is distinct from 'object' then return false; end if;
    if not (item ?& array['id','label','unit','amount']) then return false; end if;
    if jsonb_typeof(item->'id') is distinct from 'string'
      or length(btrim(item->>'id')) not between 1 and 80 then return false; end if;
    if jsonb_typeof(item->'label') is distinct from 'string'
      or length(btrim(item->>'label')) not between 1 and 120 then return false; end if;
    if jsonb_typeof(item->'unit') is distinct from 'string'
      or item->>'unit' not in ('g','ml','piece','serving','cup','tbsp','tsp','oz','slice','package') then
      return false;
    end if;
    if jsonb_typeof(item->'amount') is distinct from 'number'
      or (item->>'amount')::numeric <= 0 then return false; end if;
    if (item ? 'gramWeight') and (
      jsonb_typeof(item->'gramWeight') is distinct from 'number'
      or (item->>'gramWeight')::numeric <= 0
    ) then return false; end if;
    if (item ? 'mlVolume') and (
      jsonb_typeof(item->'mlVolume') is distinct from 'number'
      or (item->>'mlVolume')::numeric <= 0
    ) then return false; end if;
    if (item ? 'isDefault') and jsonb_typeof(item->'isDefault') is distinct from 'boolean' then
      return false;
    end if;
  end loop;
  return true;
end $$;

create table public.meal_slots (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','key','label','position','isDefault']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','key','label','position','isDefault','archived','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'key') = 'string' and length(btrim(payload->>'key')) between 1 and 80) is true),
  check((jsonb_typeof(payload->'label') = 'string' and length(btrim(payload->>'label')) between 1 and 100) is true),
  check((jsonb_typeof(payload->'position') = 'number' and (payload->>'position')::numeric >= 0 and mod((payload->>'position')::numeric, 1) = 0) is true),
  check(jsonb_typeof(payload->'isDefault') = 'boolean'),
  check(not (payload ? 'archived') or jsonb_typeof(payload->'archived') = 'boolean'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.meal_slots enable row level security;
create policy owner_read on public.meal_slots for select to authenticated using (owner_id = auth.uid());
revoke all on public.meal_slots from anon, authenticated;
grant select on public.meal_slots to authenticated;
create index meal_slots_owner_updated on public.meal_slots(owner_id, updated_at);
create index meal_slots_owner_position on public.meal_slots(owner_id, ((payload->>'position')::bigint)) where payload->>'deletedAt' is null;
create unique index meal_slots_owner_key_active on public.meal_slots(owner_id, (payload->>'key')) where payload->>'deletedAt' is null;

create table public.user_foods (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','provider','name','baseQuantity','baseUnit','nutrients','servings','qualityScore','qualityLabel']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt','externalId','provider','barcode','name','aliases',
    'brand','description','category','country','language','baseQuantity','baseUnit','nutrients','servings',
    'qualityScore','qualityLabel','verifiedSource','allergens','dietaryTags','visibility','archived','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'provider') = 'string' and payload->>'provider' in ('INTERNAL','CUSTOM','OPEN_FOOD_FACTS','USDA','RESTAURANT')) is true),
  check((jsonb_typeof(payload->'name') = 'string' and length(btrim(payload->>'name')) between 1 and 160) is true),
  check((jsonb_typeof(payload->'baseQuantity') = 'number' and (payload->>'baseQuantity')::numeric > 0) is true),
  check((jsonb_typeof(payload->'baseUnit') = 'string' and payload->>'baseUnit' in ('g','ml','serving')) is true),
  check(public.valid_nutrients(payload->'nutrients')),
  check(public.valid_food_servings(payload->'servings')),
  check((jsonb_typeof(payload->'qualityScore') = 'number' and (payload->>'qualityScore')::numeric between 0 and 100) is true),
  check((jsonb_typeof(payload->'qualityLabel') = 'string' and payload->>'qualityLabel' in ('VERIFIED','TRUSTED','COMMUNITY','PERSONAL')) is true),
  check(not (payload ? 'barcode') or (jsonb_typeof(payload->'barcode') = 'string' and length(btrim(payload->>'barcode')) between 4 and 32)),
  check(not (payload ? 'brand') or (jsonb_typeof(payload->'brand') = 'string' and length(btrim(payload->>'brand')) between 1 and 120)),
  check(not (payload ? 'aliases') or public.valid_string_list(payload->'aliases', 20, 120)),
  check(not (payload ? 'allergens') or public.valid_string_list(payload->'allergens', 40, 80)),
  check(not (payload ? 'dietaryTags') or public.valid_string_list(payload->'dietaryTags', 40, 80)),
  check(not (payload ? 'visibility') or (jsonb_typeof(payload->'visibility') = 'string' and payload->>'visibility' in ('PRIVATE','COMMUNITY_CANDIDATE'))),
  check(not (payload ? 'archived') or jsonb_typeof(payload->'archived') = 'boolean'),
  check(not (payload ? 'verifiedSource') or jsonb_typeof(payload->'verifiedSource') = 'boolean'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.user_foods enable row level security;
create policy owner_read on public.user_foods for select to authenticated using (owner_id = auth.uid());
revoke all on public.user_foods from anon, authenticated;
grant select on public.user_foods to authenticated;
create index user_foods_owner_updated on public.user_foods(owner_id, updated_at);
create index user_foods_owner_name on public.user_foods(owner_id, (payload->>'name')) where payload->>'deletedAt' is null;
create index user_foods_owner_barcode on public.user_foods(owner_id, (payload->>'barcode')) where payload->>'barcode' is not null and payload->>'deletedAt' is null;
create index user_foods_owner_brand on public.user_foods(owner_id, (payload->>'brand')) where payload->>'brand' is not null and payload->>'deletedAt' is null;

create table public.food_notes (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  meal_slot_id uuid generated always as ((payload->>'mealSlotId')::uuid) stored,
  unique(id, owner_id),
  foreign key(meal_slot_id, owner_id) references public.meal_slots(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','diaryDate','content','isPrivate']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','diaryDate','mealSlotId','content','isPrivate','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'diaryDate') = 'string' and (payload->>'diaryDate')::date is not null) is true),
  check((jsonb_typeof(payload->'content') = 'string' and length(payload->>'content') <= 2000) is true),
  check(payload->'isPrivate' = 'true'::jsonb),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.food_notes enable row level security;
create policy owner_read on public.food_notes for select to authenticated using (owner_id = auth.uid());
revoke all on public.food_notes from anon, authenticated;
grant select on public.food_notes to authenticated;
create index food_notes_owner_updated on public.food_notes(owner_id, updated_at);
create index food_notes_owner_date on public.food_notes(owner_id, (payload->>'diaryDate'), meal_slot_id) where payload->>'deletedAt' is null;

create table public.food_reports (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','provider','externalId','foodName','reason','status']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','provider','externalId','barcode','foodName','reason','suggestedNutrients','comment','status'] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'provider') = 'string' and payload->>'provider' in ('INTERNAL','CUSTOM','OPEN_FOOD_FACTS','USDA','RESTAURANT')) is true),
  check((jsonb_typeof(payload->'externalId') = 'string' and length(btrim(payload->>'externalId')) between 1 and 160) is true),
  check((jsonb_typeof(payload->'foodName') = 'string' and length(btrim(payload->>'foodName')) between 1 and 160) is true),
  check((jsonb_typeof(payload->'reason') = 'string' and payload->>'reason' in ('INCORRECT_CALORIES','INCORRECT_MACROS','WRONG_SERVING','WRONG_BARCODE','WRONG_BRAND','DUPLICATE','OTHER')) is true),
  check((jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('PENDING','SUBMITTED','RESOLVED')) is true),
  check(not (payload ? 'barcode') or (jsonb_typeof(payload->'barcode') = 'string' and length(btrim(payload->>'barcode')) between 4 and 32)),
  check(not (payload ? 'suggestedNutrients') or public.valid_nutrients(payload->'suggestedNutrients')),
  check(not (payload ? 'comment') or (jsonb_typeof(payload->'comment') = 'string' and length(payload->>'comment') <= 2000))
);
alter table public.food_reports enable row level security;
create policy owner_read on public.food_reports for select to authenticated using (owner_id = auth.uid());
revoke all on public.food_reports from anon, authenticated;
grant select on public.food_reports to authenticated;
create index food_reports_owner_updated on public.food_reports(owner_id, updated_at);
create index food_reports_owner_status on public.food_reports(owner_id, (payload->>'status'));
create index food_reports_provider_food on public.food_reports((payload->>'provider'), (payload->>'externalId'));

-- Non-destructive additive metadata & composite meal-slot ownership on public.food_diary_entries.
alter table public.food_diary_entries
  add column meal_slot_id uuid generated always as ((payload->>'mealSlotId')::uuid) stored;
alter table public.food_diary_entries
  add constraint diary_meal_slot_owner_fk
  foreign key(meal_slot_id, owner_id) references public.meal_slots(id, owner_id);
alter table public.food_diary_entries
  add constraint diary_optional_wave1_values check (
    (not (payload ? 'servings') or payload->'servings' = 'null'::jsonb
      or (jsonb_typeof(payload->'servings') = 'number' and (payload->>'servings')::numeric > 0))
    and (not (payload ? 'servingId') or payload->'servingId' = 'null'::jsonb
      or (jsonb_typeof(payload->'servingId') = 'string' and length(btrim(payload->>'servingId')) between 1 and 80))
    and (not (payload ? 'servingDescription') or payload->'servingDescription' = 'null'::jsonb
      or (jsonb_typeof(payload->'servingDescription') = 'string' and length(btrim(payload->>'servingDescription')) between 1 and 120))
    and (not (payload ? 'timestampHidden') or jsonb_typeof(payload->'timestampHidden') = 'boolean')
    and (not (payload ? 'note') or payload->'note' = 'null'::jsonb
      or (jsonb_typeof(payload->'note') = 'string' and length(payload->>'note') <= 2000))
    and (not (payload ? 'foodProvider') or payload->'foodProvider' = 'null'::jsonb
      or (jsonb_typeof(payload->'foodProvider') = 'string'
        and payload->>'foodProvider' in ('INTERNAL','CUSTOM','OPEN_FOOD_FACTS','USDA','RESTAURANT')))
    and (not (payload ? 'foodExternalId') or payload->'foodExternalId' = 'null'::jsonb
      or (jsonb_typeof(payload->'foodExternalId') = 'string' and length(btrim(payload->>'foodExternalId')) between 1 and 160))
    and (not (payload ? 'foodQualityLabel') or payload->'foodQualityLabel' = 'null'::jsonb
      or (jsonb_typeof(payload->'foodQualityLabel') = 'string'
        and payload->>'foodQualityLabel' in ('VERIFIED','TRUSTED','COMMUNITY','PERSONAL')))
    and (not (payload ? 'foodBarcode') or payload->'foodBarcode' = 'null'::jsonb
      or (jsonb_typeof(payload->'foodBarcode') = 'string' and length(btrim(payload->>'foodBarcode')) between 4 and 32))
    and (not (payload ? 'foodBrand') or payload->'foodBrand' = 'null'::jsonb
      or (jsonb_typeof(payload->'foodBrand') = 'string' and length(btrim(payload->>'foodBrand')) between 1 and 120))
    and (not (payload ? 'foodSnapshot') or jsonb_typeof(payload->'foodSnapshot') = 'object')
  );
create index diary_owner_date_slot on public.food_diary_entries(owner_id, (payload->>'diaryDate'), meal_slot_id);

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
    'user_foods','meal_slots','food_notes','food_reports'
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
