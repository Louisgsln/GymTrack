/**
 * Migration v19: Unconditional owner_id-leading indexes for every entity table
 * queried by `WHERE owner_id = ?` (including child tables that previously had no
 * owner_id index and tables whose only owner_id index was partial `WHERE deleted_at IS NULL`)
 * plus a composite index on `sync_queue(owner_id, entity_type, entity_id, status)`.
 */
export const performanceIndexesMigration = {
  version: 19,
  sql: `
    -- Core child & social tables previously lacking any owner_id-leading index
    CREATE INDEX IF NOT EXISTS idx_workout_exercises_owner_workout
      ON workout_exercises(owner_id, workout_id);
    CREATE INDEX IF NOT EXISTS idx_workout_sets_owner_we
      ON workout_sets(owner_id, workout_exercise_id);
    CREATE INDEX IF NOT EXISTS idx_routine_exercises_owner_routine
      ON routine_exercises(owner_id, routine_id);
    CREATE INDEX IF NOT EXISTS idx_routine_sets_owner_re
      ON routine_sets(owner_id, routine_exercise_id);
    CREATE INDEX IF NOT EXISTS idx_program_routines_owner_program
      ON program_routines(owner_id, program_id);
    CREATE INDEX IF NOT EXISTS idx_meal_plan_days_owner_plan
      ON meal_plan_days(owner_id, meal_plan_id);
    CREATE INDEX IF NOT EXISTS idx_grocery_items_owner_list
      ON grocery_items(owner_id, grocery_list_id);
    CREATE INDEX IF NOT EXISTS idx_group_members_owner_group
      ON group_members(owner_id, group_id);
    CREATE INDEX IF NOT EXISTS idx_group_posts_owner_group
      ON group_posts(owner_id, group_id);
    CREATE INDEX IF NOT EXISTS idx_group_comments_owner_post
      ON group_comments(owner_id, group_post_id);
    CREATE INDEX IF NOT EXISTS idx_comments_owner_target
      ON comments(owner_id, target_type, target_id);

    -- Composite index for sync_queue entity lookups & status filtering
    CREATE INDEX IF NOT EXISTS idx_sync_queue_owner_entity_status
      ON sync_queue(owner_id, entity_type, entity_id, status);

    -- Unconditional owner_id-leading indexes so EntityRepository.list()
    -- (SELECT payload FROM <table> WHERE owner_id = ? ORDER BY rowid)
    -- never falls back to a full table SCAN on soft-delete partial indexes
    CREATE INDEX IF NOT EXISTS idx_activity_adjustments_owner_date_all
      ON activity_adjustments(owner_id, diary_date);
    CREATE INDEX IF NOT EXISTS idx_blocks_owner_all
      ON blocks(owner_id);
    CREATE INDEX IF NOT EXISTS idx_community_groups_owner_all
      ON community_groups(owner_id);
    CREATE INDEX IF NOT EXISTS idx_consent_records_owner_all
      ON consent_records(owner_id);
    CREATE INDEX IF NOT EXISTS idx_daily_completions_owner_date_all
      ON daily_completions(owner_id, diary_date);
    CREATE INDEX IF NOT EXISTS idx_daily_nutrition_overrides_owner_date_all
      ON daily_nutrition_overrides(owner_id, diary_date);
    CREATE INDEX IF NOT EXISTS idx_diary_share_permissions_owner_all
      ON diary_share_permissions(owner_id);
    CREATE INDEX IF NOT EXISTS idx_entitlements_owner_all
      ON entitlements(owner_id);
    CREATE INDEX IF NOT EXISTS idx_exercise_media_owner_exercise_all
      ON exercise_media(owner_id, exercise_id);
    CREATE INDEX IF NOT EXISTS idx_fasting_logs_owner_started_all
      ON fasting_logs(owner_id, started_at);
    CREATE INDEX IF NOT EXISTS idx_fasting_plans_owner_all
      ON fasting_plans(owner_id);
    CREATE INDEX IF NOT EXISTS idx_follow_requests_owner_all
      ON follow_requests(owner_id);
    CREATE INDEX IF NOT EXISTS idx_follows_owner_all
      ON follows(owner_id);
    CREATE INDEX IF NOT EXISTS idx_food_notes_owner_date_all
      ON food_notes(owner_id, diary_date);
    CREATE INDEX IF NOT EXISTS idx_grocery_lists_owner_all
      ON grocery_lists(owner_id);
    CREATE INDEX IF NOT EXISTS idx_health_connections_owner_all
      ON health_connections(owner_id);
    CREATE INDEX IF NOT EXISTS idx_home_preferences_owner_all
      ON home_preferences(owner_id);
    CREATE INDEX IF NOT EXISTS idx_likes_owner_target_all
      ON likes(owner_id, target_type, target_id);
    CREATE INDEX IF NOT EXISTS idx_meal_plan_meals_owner_plan_all
      ON meal_plan_meals(owner_id, meal_plan_id);
    CREATE INDEX IF NOT EXISTS idx_meal_plans_owner_all
      ON meal_plans(owner_id);
    CREATE INDEX IF NOT EXISTS idx_meal_slots_owner_all
      ON meal_slots(owner_id);
    CREATE INDEX IF NOT EXISTS idx_measurement_entries_owner_date_all
      ON measurement_entries(owner_id, diary_date);
    CREATE INDEX IF NOT EXISTS idx_measurement_types_owner_all
      ON measurement_types(owner_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_owner_created_all
      ON notifications(owner_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_nutrition_goals_owner_all
      ON nutrition_goals(owner_id);
    CREATE INDEX IF NOT EXISTS idx_optional_medication_logs_owner_date_all
      ON optional_medication_logs(owner_id, diary_date);
    CREATE INDEX IF NOT EXISTS idx_optional_side_effect_logs_owner_date_all
      ON optional_side_effect_logs(owner_id, diary_date);
    CREATE INDEX IF NOT EXISTS idx_pantry_items_owner_all
      ON pantry_items(owner_id);
    CREATE INDEX IF NOT EXISTS idx_posts_owner_created_all
      ON posts(owner_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_programs_owner_all
      ON programs(owner_id);
    CREATE INDEX IF NOT EXISTS idx_progress_photos_owner_date_all
      ON progress_photos(owner_id, diary_date);
    CREATE INDEX IF NOT EXISTS idx_recipe_ingredients_owner_recipe_all
      ON recipe_ingredients(owner_id, recipe_id);
    CREATE INDEX IF NOT EXISTS idx_recipes_owner_all
      ON recipes(owner_id);
    CREATE INDEX IF NOT EXISTS idx_reports_owner_all
      ON reports(owner_id);
    CREATE INDEX IF NOT EXISTS idx_routine_folders_owner_all
      ON routine_folders(owner_id);
    CREATE INDEX IF NOT EXISTS idx_saved_meal_items_owner_meal_all
      ON saved_meal_items(owner_id, saved_meal_id);
    CREATE INDEX IF NOT EXISTS idx_saved_meals_owner_all
      ON saved_meals(owner_id);
    CREATE INDEX IF NOT EXISTS idx_share_links_owner_perm_all
      ON share_links(owner_id, permission_id);
    CREATE INDEX IF NOT EXISTS idx_step_entries_owner_date_all
      ON step_entries(owner_id, diary_date);
    CREATE INDEX IF NOT EXISTS idx_subscriptions_owner_all
      ON subscriptions(owner_id);
    CREATE INDEX IF NOT EXISTS idx_user_foods_owner_all
      ON user_foods(owner_id);
    CREATE INDEX IF NOT EXISTS idx_user_profiles_owner_all
      ON user_profiles(owner_id);
    CREATE INDEX IF NOT EXISTS idx_water_logs_owner_date_all
      ON water_logs(owner_id, diary_date);
    CREATE INDEX IF NOT EXISTS idx_weight_entries_owner_date_all
      ON weight_entries(owner_id, diary_date);
    CREATE INDEX IF NOT EXISTS idx_workout_media_owner_workout_all
      ON workout_media(owner_id, workout_id);
    CREATE INDEX IF NOT EXISTS idx_workout_posts_owner_created_all
      ON workout_posts(owner_id, created_at);
  `,
} as const;
