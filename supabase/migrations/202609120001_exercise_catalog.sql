-- Optional metadata preserves legacy payloads and immutable sync receipts.
create function public.valid_exercise_aliases(value jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare entry jsonb;
begin
  if jsonb_typeof(value) is distinct from 'array' then return false; end if;
  if jsonb_array_length(value)>20 then return false; end if;
  for entry in select * from jsonb_array_elements(value) loop
    if jsonb_typeof(entry) is distinct from 'string'
      or length(btrim(entry #>> '{}')) not between 1 and 120 then return false; end if;
  end loop;
  return true;
end $$;
alter table public.exercises add constraint exercise_catalog_metadata check (
  (not (payload ? 'aliases') or public.valid_exercise_aliases(payload->'aliases'))
  and (not (payload ? 'source') or
    (jsonb_typeof(payload->'source')='string' and payload->>'source' in ('CUSTOM','GYMTRACK','IMPORTED')) is true)
);
