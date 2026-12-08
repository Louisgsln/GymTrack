-- Sprint 0 Backend Hardening (P0 #2 & P0 #3):
-- 1. Fix GDPR account_deletion_requests FK (ON DELETE SET NULL, nullable owner_id, SHA-256 owner_id_hash)
--    so COMPLETED audit records survive auth.users deletion without FK violation 23503.
-- 2. Add transactional service-role RPC public.apply_billing_webhook_event(...) that atomically
--    inserts into subscription_events and upserts subscriptions + entitlements with monotonic revisions.

-- =============================================================================
-- 1. GDPR account_deletion_requests FK hardening
-- =============================================================================

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.account_deletion_requests'::regclass
      and contype = 'f'
  loop
    execute format('alter table public.account_deletion_requests drop constraint %I', v_con.conname);
  end loop;
end $$;

alter table public.account_deletion_requests
  alter column owner_id drop not null,
  add column if not exists owner_id_hash text;

alter table public.account_deletion_requests
  drop constraint if exists account_deletion_requests_owner_id_hash_check,
  add constraint account_deletion_requests_owner_id_hash_check
    check (owner_id_hash is null or owner_id_hash ~ '^[0-9a-f]{64}$'),
  drop constraint if exists account_deletion_requests_owner_id_fkey,
  add constraint account_deletion_requests_owner_id_fkey
    foreign key (owner_id) references auth.users(id) on delete set null;

create index if not exists account_deletion_requests_owner_hash_idx
  on public.account_deletion_requests(owner_id_hash)
  where owner_id_hash is not null;

-- =============================================================================
-- 2. Transactional billing webhook persistence RPC
-- =============================================================================

create or replace function public.apply_billing_webhook_event(
  p_event_id uuid,
  p_owner_id uuid,
  p_billing_provider text,
  p_event_type text,
  p_external_event_id text,
  p_event_payload jsonb,
  p_tier text,
  p_status text,
  p_current_period_end timestamptz,
  p_cancel_at_period_end boolean,
  p_verified_at timestamptz,
  p_entitlements jsonb
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := coalesce(p_verified_at, clock_timestamp());
  v_now_iso text := to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_sub_id uuid;
  v_sub_rev bigint;
  v_sub_created_at text;
  v_sub_updated_at timestamptz;
  v_sub_next_updated_at timestamptz;
  v_sub_payload jsonb;
  v_ent jsonb;
  v_feature_key text;
  v_ent_id uuid;
  v_ent_rev bigint;
  v_ent_created_at text;
  v_ent_updated_at timestamptz;
  v_ent_next_updated_at timestamptz;
  v_ent_payload jsonb;
  v_ent_expires_at text;
  v_ent_verified_at text;
begin
  if p_owner_id is null then
    raise exception 'INVALID_BILLING_OWNER' using errcode = '22023';
  end if;
  if p_external_event_id is null or length(btrim(p_external_event_id)) = 0 then
    raise exception 'INVALID_EXTERNAL_EVENT_ID' using errcode = '22023';
  end if;
  if p_entitlements is not null and jsonb_typeof(p_entitlements) != 'array' then
    raise exception 'INVALID_ENTITLEMENTS_ARRAY' using errcode = '22023';
  end if;

  -- Serialize billing writes per owner to keep revisions and pull cursors monotonic.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner_id::text, 101));

  -- 1. Idempotent audit insert into public.subscription_events
  insert into public.subscription_events(
    id,
    owner_id,
    billing_provider,
    event_type,
    external_event_id,
    payload,
    received_at
  ) values (
    coalesce(p_event_id, pg_catalog.gen_random_uuid()),
    p_owner_id,
    p_billing_provider,
    p_event_type,
    p_external_event_id,
    coalesce(p_event_payload, '{}'::jsonb),
    v_now
  )
  on conflict (external_event_id) do nothing;

  if not found then
    return 'DUPLICATE';
  end if;

  -- 2. Upsert active public.subscriptions row for owner
  select id, revision, payload->>'createdAt', updated_at
    into v_sub_id, v_sub_rev, v_sub_created_at, v_sub_updated_at
  from public.subscriptions
  where owner_id = p_owner_id
    and payload->>'deletedAt' is null
  for update;

  if found then
    v_sub_rev := v_sub_rev + 1;
    v_sub_next_updated_at := greatest(
      v_now,
      coalesce(v_sub_updated_at + interval '1 microsecond', v_now)
    );
  else
    v_sub_id := pg_catalog.gen_random_uuid();
    v_sub_rev := 1;
    v_sub_created_at := v_now_iso;
    v_sub_next_updated_at := v_now;
  end if;

  v_sub_payload := jsonb_build_object(
    'id', v_sub_id,
    'ownerId', p_owner_id,
    'revision', v_sub_rev,
    'createdAt', v_sub_created_at,
    'updatedAt', to_char(v_sub_next_updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'tier', p_tier,
    'status', p_status,
    'billingProvider', p_billing_provider,
    'currentPeriodEnd', case
      when p_current_period_end is null then null
      else to_char(p_current_period_end at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    end,
    'cancelAtPeriodEnd', coalesce(p_cancel_at_period_end, false),
    'verifiedAt', v_now_iso,
    'deletedAt', null
  );

  insert into public.subscriptions(id, owner_id, revision, payload, updated_at)
  values (v_sub_id, p_owner_id, v_sub_rev, v_sub_payload, v_sub_next_updated_at)
  on conflict (id) do update
    set revision = excluded.revision,
        payload = excluded.payload,
        updated_at = excluded.updated_at;

  -- 3. Upsert all server-verified public.entitlements rows for owner
  if p_entitlements is not null then
    for v_ent in select value from jsonb_array_elements(p_entitlements)
    loop
      v_feature_key := v_ent->>'featureKey';
      select id, revision, payload->>'createdAt', updated_at
        into v_ent_id, v_ent_rev, v_ent_created_at, v_ent_updated_at
      from public.entitlements
      where owner_id = p_owner_id
        and payload->>'featureKey' = v_feature_key
        and payload->>'deletedAt' is null
      for update;

      if found then
        v_ent_rev := v_ent_rev + 1;
        v_ent_next_updated_at := greatest(
          v_now,
          coalesce(v_ent_updated_at + interval '1 microsecond', v_now)
        );
      else
        v_ent_id := pg_catalog.gen_random_uuid();
        v_ent_rev := 1;
        v_ent_created_at := v_now_iso;
        v_ent_next_updated_at := v_now;
      end if;

      v_ent_expires_at := nullif(v_ent->>'expiresAt', '');
      v_ent_verified_at := coalesce(nullif(v_ent->>'verifiedAt', ''), v_now_iso);

      v_ent_payload := jsonb_build_object(
        'id', v_ent_id,
        'ownerId', p_owner_id,
        'revision', v_ent_rev,
        'createdAt', v_ent_created_at,
        'updatedAt', to_char(v_ent_next_updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'featureKey', v_feature_key,
        'enabled', (v_ent->>'enabled')::boolean,
        'sourceTier', v_ent->>'sourceTier',
        'expiresAt', v_ent_expires_at,
        'verifiedAt', v_ent_verified_at,
        'deletedAt', null
      );

      insert into public.entitlements(id, owner_id, revision, payload, updated_at)
      values (v_ent_id, p_owner_id, v_ent_rev, v_ent_payload, v_ent_next_updated_at)
      on conflict (id) do update
        set revision = excluded.revision,
            payload = excluded.payload,
            updated_at = excluded.updated_at;
    end loop;
  end if;

  return 'APPLIED';
end $$;

revoke all on function public.apply_billing_webhook_event(
  uuid, uuid, text, text, text, jsonb, text, text, timestamptz, boolean, timestamptz, jsonb
) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_billing_webhook_event(
      uuid, uuid, text, text, text, jsonb, text, text, timestamptz, boolean, timestamptz, jsonb
    ) to service_role;
  end if;
end $$;
