-- Migration 25: Performance hardening for production Supabase Postgres
-- 1) Fix all 56 `auth_rls_initplan` WARN findings by wrapping `auth.uid()` in `(select auth.uid())`
--    so Postgres evaluates the caller UID once per query (InitPlan) instead of per row.
-- 2) Add covering B-tree indexes for all 39 `unindexed_foreign_keys` findings so relational joins
--    and GDPR ON DELETE CASCADE purges avoid sequential scans.

-- ============================================================================
-- Part 1: RLS InitPlan optimization (46 owner_read + 3 admin_read + 7 social)
-- ============================================================================

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'account_deletion_requests',
    'activity_adjustments',
    'activity_entries',
    'blocks',
    'consent_records',
    'daily_completions',
    'daily_nutrition_overrides',
    'diary_share_permissions',
    'entitlements',
    'exercise_media',
    'fasting_logs',
    'fasting_plans',
    'follow_requests',
    'follows',
    'food_notes',
    'food_reports',
    'grocery_items',
    'grocery_lists',
    'group_members',
    'health_connections',
    'home_preferences',
    'meal_plan_days',
    'meal_plan_meals',
    'meal_plans',
    'meal_slots',
    'measurement_entries',
    'measurement_types',
    'notifications',
    'nutrition_goals',
    'optional_medication_logs',
    'optional_side_effect_logs',
    'pantry_items',
    'progress_photos',
    'recipe_ingredients',
    'recipes',
    'reports',
    'saved_meal_items',
    'saved_meals',
    'share_links',
    'step_entries',
    'subscriptions',
    'user_foods',
    'user_profiles',
    'water_logs',
    'weight_entries',
    'workout_media'
  ]
  loop
    execute format(
      'alter policy owner_read on public.%I using (owner_id = (select auth.uid()))',
      tbl
    );
  end loop;

  foreach tbl in array array[
    'admin_audit_logs',
    'admin_food_overrides',
    'admin_roles'
  ]
  loop
    execute format(
      'alter policy admin_read on public.%I using (gymtrack_private.is_active_admin((select auth.uid())))',
      tbl
    );
  end loop;
end
$$;

alter policy comments_visibility_read on public.comments
  using (
    owner_id = (select auth.uid())
    or (
      payload->>'deletedAt' is null
      and not gymtrack_private.is_blocked_between((select auth.uid()), owner_id)
    )
  );

alter policy community_groups_visibility_read on public.community_groups
  using (
    owner_id = (select auth.uid())
    or (
      payload->>'deletedAt' is null
      and payload->>'visibility' = 'PUBLIC'
      and not gymtrack_private.is_blocked_between((select auth.uid()), owner_id)
    )
  );

alter policy group_comments_visibility_read on public.group_comments
  using (
    owner_id = (select auth.uid())
    or (
      payload->>'deletedAt' is null
      and not gymtrack_private.is_blocked_between((select auth.uid()), owner_id)
      and exists (
        select 1
        from public.group_posts gp
        where gp.id = group_comments.group_post_id
          and gp.payload->>'deletedAt' is null
          and gp.payload->>'moderationStatus' = 'APPROVED'
      )
    )
  );

alter policy group_posts_visibility_read on public.group_posts
  using (
    owner_id = (select auth.uid())
    or (
      payload->>'deletedAt' is null
      and payload->>'moderationStatus' = 'APPROVED'
      and not gymtrack_private.is_blocked_between((select auth.uid()), owner_id)
      and exists (
        select 1
        from public.community_groups g
        where g.id = group_posts.group_id
          and g.payload->>'deletedAt' is null
          and g.payload->>'visibility' = 'PUBLIC'
      )
    )
  );

alter policy likes_visibility_read on public.likes
  using (
    owner_id = (select auth.uid())
    or (
      payload->>'deletedAt' is null
      and not gymtrack_private.is_blocked_between((select auth.uid()), owner_id)
    )
  );

alter policy posts_visibility_read on public.posts
  using (
    owner_id = (select auth.uid())
    or (
      payload->>'deletedAt' is null
      and not gymtrack_private.is_blocked_between((select auth.uid()), owner_id)
      and (
        payload->>'visibility' = 'PUBLIC'
        or (
          payload->>'visibility' = 'FRIENDS'
          and gymtrack_private.is_following_active((select auth.uid()), owner_id)
        )
      )
    )
  );

alter policy workout_posts_visibility_read on public.workout_posts
  using (
    owner_id = (select auth.uid())
    or (
      payload->>'deletedAt' is null
      and not gymtrack_private.is_blocked_between((select auth.uid()), owner_id)
      and (
        payload->>'visibility' = 'PUBLIC'
        or (
          payload->>'visibility' = 'FRIENDS'
          and gymtrack_private.is_following_active((select auth.uid()), owner_id)
        )
      )
    )
  );

-- ============================================================================
-- Part 2: Covering B-tree indexes for all 39 unindexed foreign keys
-- ============================================================================

create index if not exists idx_fk_account_deletion_requests_owner_id
  on public.account_deletion_requests(owner_id);
create index if not exists idx_fk_admin_food_overrides_updated_by
  on public.admin_food_overrides(updated_by);
create index if not exists idx_fk_admin_roles_granted_by
  on public.admin_roles(granted_by);
create index if not exists idx_fk_exercise_media_exercise_owner
  on public.exercise_media(exercise_id, owner_id);
create index if not exists idx_fk_fasting_logs_plan_owner
  on public.fasting_logs(plan_id, owner_id);
create index if not exists idx_fk_food_diary_entries_meal_slot_owner
  on public.food_diary_entries(meal_slot_id, owner_id);
create index if not exists idx_fk_food_notes_meal_slot_owner
  on public.food_notes(meal_slot_id, owner_id);
create index if not exists idx_fk_grocery_items_list_owner
  on public.grocery_items(grocery_list_id, owner_id);
create index if not exists idx_fk_grocery_lists_meal_plan_owner
  on public.grocery_lists(meal_plan_id, owner_id);
create index if not exists idx_fk_group_comments_group_owner
  on public.group_comments(group_id, owner_id);
create index if not exists idx_fk_group_comments_post_group_owner
  on public.group_comments(group_post_id, group_id, owner_id);
create index if not exists idx_fk_group_members_group_owner
  on public.group_members(group_id, owner_id);
create index if not exists idx_fk_group_posts_group_owner
  on public.group_posts(group_id, owner_id);
create index if not exists idx_fk_meal_plan_days_plan_owner
  on public.meal_plan_days(meal_plan_id, owner_id);
create index if not exists idx_fk_meal_plan_meals_day_plan_owner
  on public.meal_plan_meals(meal_plan_day_id, meal_plan_id, owner_id);
create index if not exists idx_fk_meal_plan_meals_plan_owner
  on public.meal_plan_meals(meal_plan_id, owner_id);
create index if not exists idx_fk_measurement_entries_type_owner
  on public.measurement_entries(measurement_type_id, owner_id);
create index if not exists idx_fk_program_routines_program_owner
  on public.program_routines(program_id, owner_id);
create index if not exists idx_fk_program_routines_routine_owner
  on public.program_routines(routine_id, owner_id);
create index if not exists idx_fk_recipe_ingredients_recipe_owner
  on public.recipe_ingredients(recipe_id, owner_id);
create index if not exists idx_fk_routine_exercises_exercise_owner
  on public.routine_exercises(exercise_id, owner_id);
create index if not exists idx_fk_routine_exercises_routine_owner
  on public.routine_exercises(routine_id, owner_id);
create index if not exists idx_fk_routine_exercises_superset_owner_routine
  on public.routine_exercises(superset_group_id, owner_id, routine_id);
create index if not exists idx_fk_routine_sets_routine_exercise_owner
  on public.routine_sets(routine_exercise_id, owner_id);
create index if not exists idx_fk_routines_folder_owner
  on public.routines(folder_id, owner_id);
create index if not exists idx_fk_saved_meal_items_saved_meal_owner
  on public.saved_meal_items(saved_meal_id, owner_id);
create index if not exists idx_fk_saved_meals_default_slot_owner
  on public.saved_meals(default_meal_slot_id, owner_id);
create index if not exists idx_fk_share_links_permission_owner
  on public.share_links(permission_id, owner_id);
create index if not exists idx_fk_subscription_events_owner_id
  on public.subscription_events(owner_id);
create index if not exists idx_fk_superset_groups_routine_owner
  on public.superset_groups(routine_id, owner_id);
create index if not exists idx_fk_superset_groups_workout_owner
  on public.superset_groups(workout_id, owner_id);
create index if not exists idx_fk_sync_receipts_owner_id
  on public.sync_receipts(owner_id);
create index if not exists idx_fk_workout_exercises_exercise_owner
  on public.workout_exercises(exercise_id, owner_id);
create index if not exists idx_fk_workout_exercises_superset_owner_workout
  on public.workout_exercises(superset_group_id, owner_id, workout_id);
create index if not exists idx_fk_workout_exercises_workout_owner
  on public.workout_exercises(workout_id, owner_id);
create index if not exists idx_fk_workout_media_workout_owner
  on public.workout_media(workout_id, owner_id);
create index if not exists idx_fk_workout_posts_post_owner
  on public.workout_posts(post_id, owner_id);
create index if not exists idx_fk_workout_sets_workout_exercise_owner
  on public.workout_sets(workout_exercise_id, owner_id);
create index if not exists idx_fk_workouts_routine_owner
  on public.workouts(routine_id, owner_id);
