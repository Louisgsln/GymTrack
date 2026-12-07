create table public.exercise_media (
  id uuid primary key, owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision>0), payload jsonb not null, updated_at timestamptz not null default now(),
  exercise_id uuid generated always as ((payload->>'exerciseId')::uuid) stored not null,
  unique(id,owner_id), foreign key(exercise_id,owner_id) references public.exercises(id,owner_id),
  check(jsonb_typeof(payload)='object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','exerciseId','kind','mimeType','sizeBytes','width','height','durationSeconds','caption','position','deletedAt']),
  check(payload - array['id','ownerId','revision','createdAt','updatedAt','exerciseId','kind','mimeType','sizeBytes','width','height','durationSeconds','caption','position','deletedAt'] = '{}'::jsonb),
  check(((payload->>'id')::uuid=id and (payload->>'ownerId')::uuid=owner_id and (payload->>'revision')::bigint=revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((payload->>'mimeType' in ('image/jpeg','image/png','image/webp','image/heic','video/mp4','video/quicktime')) is true),
  check((payload->>'kind'=case when payload->>'mimeType' like 'image/%' then 'IMAGE' else 'VIDEO' end) is true),
  check((jsonb_typeof(payload->'sizeBytes')='number' and (payload->>'sizeBytes')::numeric between 1 and 104857600 and mod((payload->>'sizeBytes')::numeric,1)=0) is true),
  check((payload->>'kind'!='IMAGE' or (payload->>'sizeBytes')::numeric<=20971520) is true),
  check((jsonb_typeof(payload->'width')='number' and (payload->>'width')::numeric between 1 and 16384 and mod((payload->>'width')::numeric,1)=0) is true),
  check((jsonb_typeof(payload->'height')='number' and (payload->>'height')::numeric between 1 and 16384 and mod((payload->>'height')::numeric,1)=0) is true),
  check((payload->'durationSeconds'='null'::jsonb or (jsonb_typeof(payload->'durationSeconds')='number' and (payload->>'durationSeconds')::numeric>=0)) is true),
  check((jsonb_typeof(payload->'caption')='string' and length(payload->>'caption')<=2000) is true),
  check((jsonb_typeof(payload->'position')='number' and (payload->>'position')::numeric>=0 and mod((payload->>'position')::numeric,1)=0) is true),
  check(payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.exercise_media enable row level security;
create policy owner_read on public.exercise_media for select to authenticated using(owner_id=auth.uid());
revoke all on public.exercise_media from anon,authenticated;
grant select on public.exercise_media to authenticated;
create index exercise_media_owner_updated on public.exercise_media(owner_id,updated_at);
create index exercise_media_parent on public.exercise_media(owner_id,exercise_id,((payload->>'position')::bigint)) where payload->>'deletedAt' is null;
create or replace function public.apply_local_operation(
  p_operation_id uuid,p_entity_type text,p_entity_id uuid,p_base_revision bigint,p_payload jsonb
) returns text language plpgsql security definer set search_path='' as $$
declare
  owner uuid := auth.uid(); receipt public.sync_receipts;
  current_revision bigint; current_owner uuid;
begin
  if owner is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_entity_type is null or not p_entity_type=any(array['exercises','workouts','workout_exercises','workout_sets','food_diary_entries','routines','routine_exercises','routine_sets','superset_groups','routine_folders','programs','program_routines','workout_media','exercise_media']) then raise exception 'INVALID_ENTITY'; end if;
  if p_payload is null or p_base_revision is null or p_base_revision<0 or octet_length(p_payload::text)>100000
    or (p_payload->>'ownerId')::uuid is distinct from owner
    or (p_payload->>'id')::uuid is distinct from p_entity_id
    or (p_payload->>'revision')::bigint is distinct from p_base_revision+1 then
    raise exception 'INVALID_PAYLOAD' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text,0));
  select * into receipt from public.sync_receipts where operation_id=p_operation_id;
  if found then
    if receipt.owner_id=owner and receipt.entity_type=p_entity_type and receipt.entity_id=p_entity_id and receipt.base_revision=p_base_revision and receipt.payload=p_payload then return 'DUPLICATE'; end if;
    raise exception 'OPERATION_ID_REUSED' using errcode='42501';
  end if;
  execute format('select revision,owner_id from public.%I where id=$1 for update',p_entity_type)
    into current_revision,current_owner using p_entity_id;
  if current_owner is not null and current_owner!=owner then raise exception 'OWNER_MISMATCH' using errcode='42501'; end if;
  if coalesce(current_revision,0)!=p_base_revision then return 'CONFLICT'; end if;
  execute format('insert into public.%I(id,owner_id,revision,payload) values ($1,$2,$3,$4)
    on conflict(id) do update set revision=excluded.revision,payload=excluded.payload,updated_at=now()',p_entity_type)
    using p_entity_id,owner,p_base_revision+1,p_payload;
  insert into public.sync_receipts(operation_id,owner_id,entity_type,entity_id,base_revision,payload)
    values(p_operation_id,owner,p_entity_type,p_entity_id,p_base_revision,p_payload);
  return 'APPLIED';
exception when unique_violation then return 'CONFLICT';
end $$;
revoke all on function public.apply_local_operation(uuid,text,uuid,bigint,jsonb) from public,anon;
grant execute on function public.apply_local_operation(uuid,text,uuid,bigint,jsonb) to authenticated;
