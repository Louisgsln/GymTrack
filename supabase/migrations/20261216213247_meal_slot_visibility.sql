-- Validate diary calendar days without interpreting them as UTC timestamps.
create function gymtrack_private.valid_meal_slot_dates(slot jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when slot ? 'hiddenDates' and jsonb_typeof(slot->'hiddenDates') <> 'array' then false
    else not exists (
      select 1
      from (
        select value as day from jsonb_array_elements(slot->'hiddenDates')
        union all select slot->'visibleFrom' where slot ? 'visibleFrom'
        union all select slot->'hiddenFrom' where slot ? 'hiddenFrom'
      ) dates
      where jsonb_typeof(day) <> 'string'
        or (day #>> '{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or not pg_input_is_valid(day #>> '{}', 'date')
    )
    -- The end is exclusive. A meal added and removed the same day has an empty interval.
    and coalesce((slot->>'visibleFrom') <= (slot->>'hiddenFrom'), true)
  end
$$;
revoke execute on function gymtrack_private.valid_meal_slot_dates(jsonb)
  from public, anon, authenticated;

-- Only replace the unnamed payload key allowlist, retaining every other check.
do $$
declare
  previous_name name;
begin
  select conname into strict previous_name
  from pg_constraint
  where conrelid = 'public.meal_slots'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%position%isDefault%archived%deletedAt%';

  execute format('alter table public.meal_slots drop constraint %I', previous_name);
  alter table public.meal_slots
    add constraint meal_slots_allowed_keys check (payload - array[
      'id','ownerId','revision','createdAt','updatedAt','key','label','position',
      'isDefault','archived','deletedAt','hiddenDates','visibleFrom','hiddenFrom'
    ] = '{}'::jsonb),
    add constraint meal_slots_valid_dates check (gymtrack_private.valid_meal_slot_dates(payload));
end $$;
