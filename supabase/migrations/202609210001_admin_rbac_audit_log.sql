-- Wave 9 / Lot 29: Admin RBAC, Strictly Immutable Audit Log, Admin Food Overrides,
-- Transactional Admin RPCs & Final §175 Performance Indexes (§175, §185–§188).
-- Note: `admin_roles`, `admin_audit_logs`, and `admin_food_overrides` are strictly
-- admin/server-side tables and are NEVER in user sync RPC allowlists (66 push / 68 pull).

create table public.admin_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check(role in ('SUPPORT','MODERATOR','CONTENT_ADMIN','SUPER_ADMIN')),
  granted_by uuid references auth.users(id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index idx_admin_roles_role_active
  on public.admin_roles(role) where revoked_at is null;

create or replace function public.active_admin_role(p_user_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select r.role
  from public.admin_roles r
  where r.user_id = p_user_id
    and r.revoked_at is null
  limit 1;
$$;
revoke all on function public.active_admin_role(uuid) from public, anon;
grant execute on function public.active_admin_role(uuid) to authenticated;

create or replace function public.is_active_admin(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_roles r
    where r.user_id = p_user_id
      and r.revoked_at is null
  );
$$;
revoke all on function public.is_active_admin(uuid) from public, anon;
grant execute on function public.is_active_admin(uuid) to authenticated;

alter table public.admin_roles enable row level security;
create policy admin_read on public.admin_roles
  for select to authenticated
  using (public.is_active_admin(auth.uid()));
revoke all on public.admin_roles from public, anon, authenticated;
grant select on public.admin_roles to authenticated;

create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id),
  actor_role text not null check(actor_role in ('SUPPORT','MODERATOR','CONTENT_ADMIN','SUPER_ADMIN')),
  action text not null check(action in (
    'RESOLVE_FOOD_REPORT','MERGE_DUPLICATE_FOODS','VERIFY_FOOD','DISABLE_FOOD',
    'MANAGE_RESTAURANT_DATASET','MANAGE_PROGRAM_TEMPLATE','MANAGE_RECIPE_LIBRARY',
    'MANAGE_EXERCISE_CATALOG','MODERATE_REPORT','SUSPEND_USER','ASSIGN_ADMIN_ROLE'
  )),
  target_type text not null check(length(btrim(target_type)) between 1 and 80),
  target_id text not null check(length(btrim(target_id)) between 1 and 160),
  reason text not null check(length(btrim(reason)) between 1 and 1000),
  details jsonb not null default '{}'::jsonb check(jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);
create index idx_admin_audit_logs_created on public.admin_audit_logs(created_at desc);
create index idx_admin_audit_logs_actor_action on public.admin_audit_logs(actor_id, action, created_at desc);
create index idx_admin_audit_logs_target on public.admin_audit_logs(target_type, target_id);

-- Strictly append-only immutability trigger (§188): blocks UPDATE and DELETE unconditionally.
create or replace function public.prevent_admin_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'AUDIT_LOG_IMMUTABLE' using errcode = '42501';
end $$;

create trigger admin_audit_logs_immutable
  before update or delete on public.admin_audit_logs
  for each row execute function public.prevent_admin_audit_mutation();

alter table public.admin_audit_logs enable row level security;
create policy admin_read on public.admin_audit_logs
  for select to authenticated
  using (public.is_active_admin(auth.uid()));
revoke all on public.admin_audit_logs from public, anon, authenticated;
grant select on public.admin_audit_logs to authenticated;

create table public.admin_food_overrides (
  food_key text primary key,
  food_id text not null check(length(btrim(food_id)) between 1 and 160),
  provider text not null check(length(btrim(provider)) between 1 and 40),
  status text not null check(status in ('ACTIVE','VERIFIED','DISABLED','MERGED')),
  merged_into_food_id text,
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now()
);
create index idx_admin_food_overrides_status on public.admin_food_overrides(status, provider);

alter table public.admin_food_overrides enable row level security;
create policy admin_read on public.admin_food_overrides
  for select to authenticated
  using (public.is_active_admin(auth.uid()));
revoke all on public.admin_food_overrides from public, anon, authenticated;
grant select on public.admin_food_overrides to authenticated;

-- Final §175 composite performance indexes
create index if not exists idx_food_diary_entries_owner_updated
  on public.food_diary_entries(owner_id, updated_at, id);
create index if not exists idx_workouts_owner_updated
  on public.workouts(owner_id, updated_at, id);
create index if not exists idx_activity_entries_owner_date_source
  on public.activity_entries(owner_id, (payload->>'diaryDate'), (payload->>'source'))
  where payload->>'deletedAt' is null;

-- Transactional RBAC-guarded Admin RPCs (§185–§188)
create or replace function public.admin_resolve_food_report(
  p_report_id uuid,
  p_resolution_status text,
  p_reason text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_now timestamptz := clock_timestamp();
  v_audit_id uuid;
  v_row public.food_reports;
  v_next_rev bigint;
  v_next_payload jsonb;
begin
  if v_actor is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  v_role := public.active_admin_role(v_actor);
  if v_role is null then raise exception 'ADMIN_ROLE_REQUIRED' using errcode = '42501'; end if;
  if not v_role = any(array['MODERATOR','CONTENT_ADMIN','SUPER_ADMIN']) then
    raise exception 'ADMIN_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if p_resolution_status is null or not p_resolution_status = any(array['RESOLVED','SUBMITTED']) then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 1 or length(p_reason) > 1000 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;

  select * into v_row from public.food_reports where id = p_report_id for update;
  if not found then raise exception 'ADMIN_TARGET_NOT_FOUND'; end if;

  v_next_rev := v_row.revision + 1;
  v_next_payload := jsonb_set(
    jsonb_set(
      jsonb_set(v_row.payload, '{status}', to_jsonb(p_resolution_status)),
      '{revision}', to_jsonb(v_next_rev)
    ),
    '{updatedAt}', to_jsonb(to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  );

  update public.food_reports
  set revision = v_next_rev,
      payload = v_next_payload,
      updated_at = greatest(v_now, v_row.updated_at + interval '1 microsecond')
  where id = p_report_id;

  insert into public.admin_audit_logs(actor_id, actor_role, action, target_type, target_id, reason, details, created_at)
  values (
    v_actor, v_role, 'RESOLVE_FOOD_REPORT', 'FOOD_REPORT', p_report_id::text,
    btrim(p_reason), jsonb_build_object('resolutionStatus', p_resolution_status), v_now
  )
  returning id into v_audit_id;

  return v_audit_id;
end $$;
revoke all on function public.admin_resolve_food_report(uuid, text, text) from public, anon;
grant execute on function public.admin_resolve_food_report(uuid, text, text) to authenticated;

create or replace function public.admin_verify_food(
  p_food_id text,
  p_provider text,
  p_reason text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_now timestamptz := clock_timestamp();
  v_key text;
  v_audit_id uuid;
begin
  if v_actor is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  v_role := public.active_admin_role(v_actor);
  if v_role is null then raise exception 'ADMIN_ROLE_REQUIRED' using errcode = '42501'; end if;
  if not v_role = any(array['CONTENT_ADMIN','SUPER_ADMIN']) then
    raise exception 'ADMIN_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if p_food_id is null or length(btrim(p_food_id)) < 1 or p_provider is null or length(btrim(p_provider)) < 1 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 1 or length(p_reason) > 1000 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;

  v_key := btrim(p_provider) || ':' || btrim(p_food_id);
  insert into public.admin_food_overrides(food_key, food_id, provider, status, merged_into_food_id, updated_by, updated_at)
  values (v_key, btrim(p_food_id), btrim(p_provider), 'VERIFIED', null, v_actor, v_now)
  on conflict (food_key) do update set
    status = 'VERIFIED',
    merged_into_food_id = null,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at;

  insert into public.admin_audit_logs(actor_id, actor_role, action, target_type, target_id, reason, details, created_at)
  values (
    v_actor, v_role, 'VERIFY_FOOD', 'FOOD', v_key,
    btrim(p_reason), jsonb_build_object('foodId', btrim(p_food_id), 'provider', btrim(p_provider)), v_now
  )
  returning id into v_audit_id;

  return v_audit_id;
end $$;
revoke all on function public.admin_verify_food(text, text, text) from public, anon;
grant execute on function public.admin_verify_food(text, text, text) to authenticated;

create or replace function public.admin_disable_food(
  p_food_id text,
  p_provider text,
  p_reason text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_now timestamptz := clock_timestamp();
  v_key text;
  v_audit_id uuid;
begin
  if v_actor is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  v_role := public.active_admin_role(v_actor);
  if v_role is null then raise exception 'ADMIN_ROLE_REQUIRED' using errcode = '42501'; end if;
  if not v_role = any(array['CONTENT_ADMIN','SUPER_ADMIN']) then
    raise exception 'ADMIN_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if p_food_id is null or length(btrim(p_food_id)) < 1 or p_provider is null or length(btrim(p_provider)) < 1 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 1 or length(p_reason) > 1000 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;

  v_key := btrim(p_provider) || ':' || btrim(p_food_id);
  insert into public.admin_food_overrides(food_key, food_id, provider, status, merged_into_food_id, updated_by, updated_at)
  values (v_key, btrim(p_food_id), btrim(p_provider), 'DISABLED', null, v_actor, v_now)
  on conflict (food_key) do update set
    status = 'DISABLED',
    merged_into_food_id = null,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at;

  insert into public.admin_audit_logs(actor_id, actor_role, action, target_type, target_id, reason, details, created_at)
  values (
    v_actor, v_role, 'DISABLE_FOOD', 'FOOD', v_key,
    btrim(p_reason), jsonb_build_object('foodId', btrim(p_food_id), 'provider', btrim(p_provider)), v_now
  )
  returning id into v_audit_id;

  return v_audit_id;
end $$;
revoke all on function public.admin_disable_food(text, text, text) from public, anon;
grant execute on function public.admin_disable_food(text, text, text) to authenticated;

create or replace function public.admin_merge_duplicate_foods(
  p_duplicate_food_id text,
  p_canonical_food_id text,
  p_provider text,
  p_reason text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_now timestamptz := clock_timestamp();
  v_key text;
  v_audit_id uuid;
begin
  if v_actor is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  v_role := public.active_admin_role(v_actor);
  if v_role is null then raise exception 'ADMIN_ROLE_REQUIRED' using errcode = '42501'; end if;
  if not v_role = any(array['CONTENT_ADMIN','SUPER_ADMIN']) then
    raise exception 'ADMIN_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if p_duplicate_food_id is null or length(btrim(p_duplicate_food_id)) < 1
    or p_canonical_food_id is null or length(btrim(p_canonical_food_id)) < 1
    or p_provider is null or length(btrim(p_provider)) < 1 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if btrim(p_duplicate_food_id) = btrim(p_canonical_food_id) then
    raise exception 'SELF_ACTION_NOT_ALLOWED' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 1 or length(p_reason) > 1000 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;

  v_key := btrim(p_provider) || ':' || btrim(p_duplicate_food_id);
  insert into public.admin_food_overrides(food_key, food_id, provider, status, merged_into_food_id, updated_by, updated_at)
  values (v_key, btrim(p_duplicate_food_id), btrim(p_provider), 'MERGED', btrim(p_canonical_food_id), v_actor, v_now)
  on conflict (food_key) do update set
    status = 'MERGED',
    merged_into_food_id = excluded.merged_into_food_id,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at;

  insert into public.admin_audit_logs(actor_id, actor_role, action, target_type, target_id, reason, details, created_at)
  values (
    v_actor, v_role, 'MERGE_DUPLICATE_FOODS', 'FOOD', v_key,
    btrim(p_reason), jsonb_build_object(
      'duplicateFoodId', btrim(p_duplicate_food_id),
      'canonicalFoodId', btrim(p_canonical_food_id),
      'provider', btrim(p_provider)
    ), v_now
  )
  returning id into v_audit_id;

  return v_audit_id;
end $$;
revoke all on function public.admin_merge_duplicate_foods(text, text, text, text) from public, anon;
grant execute on function public.admin_merge_duplicate_foods(text, text, text, text) to authenticated;

create or replace function public.admin_moderate_content(
  p_report_id uuid,
  p_decision text,
  p_reason text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_now timestamptz := clock_timestamp();
  v_audit_id uuid;
  v_row public.reports;
  v_next_rev bigint;
  v_next_payload jsonb;
begin
  if v_actor is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  v_role := public.active_admin_role(v_actor);
  if v_role is null then raise exception 'ADMIN_ROLE_REQUIRED' using errcode = '42501'; end if;
  if not v_role = any(array['MODERATOR','SUPER_ADMIN']) then
    raise exception 'ADMIN_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if p_decision is null or not p_decision = any(array['REVIEWED','ACTIONED','DISMISSED']) then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 1 or length(p_reason) > 1000 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;

  select * into v_row from public.reports where id = p_report_id for update;
  if not found then raise exception 'ADMIN_TARGET_NOT_FOUND'; end if;

  v_next_rev := v_row.revision + 1;
  v_next_payload := jsonb_set(
    jsonb_set(
      jsonb_set(v_row.payload, '{status}', to_jsonb(p_decision)),
      '{revision}', to_jsonb(v_next_rev)
    ),
    '{updatedAt}', to_jsonb(to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  );

  update public.reports
  set revision = v_next_rev,
      payload = v_next_payload,
      updated_at = greatest(v_now, v_row.updated_at + interval '1 microsecond')
  where id = p_report_id;

  insert into public.admin_audit_logs(actor_id, actor_role, action, target_type, target_id, reason, details, created_at)
  values (
    v_actor, v_role, 'MODERATE_REPORT', 'REPORT', p_report_id::text,
    btrim(p_reason), jsonb_build_object('decision', p_decision), v_now
  )
  returning id into v_audit_id;

  return v_audit_id;
end $$;
revoke all on function public.admin_moderate_content(uuid, text, text) from public, anon;
grant execute on function public.admin_moderate_content(uuid, text, text) to authenticated;
