-- Wave 10: Clean, Complete Removal of AI Coach (§125–§132, §173, §236)
-- Drops public.ai_messages, public.ai_generated_drafts, public.ai_permissions,
-- and public.ai_conversations; cleans home_preferences/entitlements/feature_flags
-- constraints; and updates sync RPC allowlists to 62 pushable / 64 pullable tables.
-- Keeps Smart Logging and Optional Medication/GLP-1 tables 100% intact.

drop table if exists public.ai_messages cascade;
drop table if exists public.ai_generated_drafts cascade;
drop table if exists public.ai_permissions cascade;
drop table if exists public.ai_conversations cascade;

-- Remove stale AI_COACH rows and tighten feature_key/flag_key CHECK constraints
delete from public.entitlements where payload->>'featureKey' = 'AI_COACH';
delete from public.feature_flags where flag_key = 'AI_COACH';

do $$
declare
  v_con record;
begin
  -- Drop legacy CHECK constraints on public.home_preferences that reference coachTone or old card count 8
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.home_preferences'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) like '%coachTone%'
        or pg_get_constraintdef(oid) like '%cardOrder%'
        or pg_get_constraintdef(oid) like '%hiddenCards%'
      )
  loop
    execute format('alter table public.home_preferences drop constraint %I', v_con.conname);
  end loop;

  -- Strip legacy coachTone key from any existing home_preferences rows
  update public.home_preferences
  set payload = payload - 'coachTone'
  where payload ? 'coachTone';

  -- Drop legacy CHECK constraints on public.entitlements and public.feature_flags mentioning AI_COACH
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.entitlements'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%AI_COACH%'
  loop
    execute format('alter table public.entitlements drop constraint %I', v_con.conname);
  end loop;

  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.feature_flags'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%AI_COACH%'
  loop
    execute format('alter table public.feature_flags drop constraint %I', v_con.conname);
  end loop;
end $$;

alter table public.home_preferences
  add constraint home_preferences_required_keys_v19 check(
    payload ?& array['id','ownerId','revision','createdAt','updatedAt','cardOrder','hiddenCards','compactMode','dismissedDiscoveryTips']
  ),
  add constraint home_preferences_allowed_keys_v19 check(
    payload - array[
      'id','ownerId','revision','createdAt','updatedAt',
      'cardOrder','hiddenCards','compactMode',
      'dismissedDiscoveryTips','deletedAt'
    ] = '{}'::jsonb
  ),
  add constraint home_preferences_card_order_v19 check(
    jsonb_typeof(payload->'cardOrder') = 'array' and jsonb_array_length(payload->'cardOrder') between 1 and 7
  ),
  add constraint home_preferences_hidden_cards_v19 check(
    jsonb_typeof(payload->'hiddenCards') = 'array' and jsonb_array_length(payload->'hiddenCards') <= 7
  );

alter table public.entitlements
  add constraint entitlements_feature_key_v19 check(
    jsonb_typeof(payload->'featureKey') = 'string' and payload->>'featureKey' in (
      'MEAL_SCAN','VOICE_LOGGING','MEAL_PLANNER','ADVANCED_ANALYTICS',
      'UNLIMITED_ROUTINES','DATA_EXPORT','SOCIAL_LEADERBOARDS','HEALTH_INTEGRATIONS',
      'GLP1_TRACKING','WEB_COMPANION'
    )
  );

alter table public.feature_flags
  add constraint feature_flags_flag_key_v19 check(
    flag_key in (
      'MEAL_SCAN','VOICE_LOGGING','MEAL_PLANNER','ADVANCED_ANALYTICS',
      'UNLIMITED_ROUTINES','DATA_EXPORT','SOCIAL_LEADERBOARDS','HEALTH_INTEGRATIONS',
      'GLP1_TRACKING','WEB_COMPANION'
    )
  );

-- Update sync RPCs:
-- - `apply_local_operation`: 62 pushable tables (rejects `subscriptions`/`entitlements` with `PULL_ONLY_ENTITY`
--   and rejects removed `ai_*` tables with `INVALID_ENTITY`)
-- - `pull_owner_changes` & `get_remote_entity`: 64 pullable tables (rejects removed `ai_*` tables with `INVALID_ENTITY`)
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
