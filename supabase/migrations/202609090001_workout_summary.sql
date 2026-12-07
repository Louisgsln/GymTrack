-- Optional manual calories; legacy payloads and receipts stay byte-for-byte intact.
alter table public.workouts add constraint workout_calories check (
  not (payload ? 'caloriesKcal') or payload->'caloriesKcal'='null'::jsonb
  or (jsonb_typeof(payload->'caloriesKcal')='number'
    and (payload->>'caloriesKcal')::numeric between 0 and 100000)
);
