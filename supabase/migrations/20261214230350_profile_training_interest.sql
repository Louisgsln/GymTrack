-- The original profile key allowlist was an unnamed check. Identify it by
-- both ends of its field list, without relying on a generated constraint name.
do $$
declare
  previous_name name;
begin
  select conname into strict previous_name
  from pg_constraint
  where conrelid = 'public.user_profiles'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%username%liftingExperience%deletedAt%';

  execute format('alter table public.user_profiles drop constraint %I', previous_name);

  alter table public.user_profiles
    add constraint user_profiles_allowed_keys check (payload - array[
      'id','ownerId','revision','createdAt','updatedAt',
      'username','displayName','avatarUrl','birthDate','biologicalSex',
      'heightCm','weightKg','targetWeightKg','activityLevel','fitnessGoal',
      'trainingInterest','liftingExperience','weeklySessions','availableEquipment',
      'dietaryPreferences','allergens','weightUnit','distanceUnit',
      'measurementUnit','locale','onboardingCompleted','onboardingStep',
      'completedAt','deletedAt'
    ] = '{}'::jsonb),
    add constraint user_profiles_training_interest check (
      not (payload ? 'trainingInterest')
      or (payload->>'trainingInterest' in ('strength','running','both')) is true
    );
end $$;
