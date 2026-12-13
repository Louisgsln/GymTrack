-- The legacy profiles table predates user_profiles. No client uses it.
-- In particular, row policies cannot restrict TRUNCATE.
revoke all on table public.profiles from public, anon, authenticated;

-- Only triggers, constraints and the privileged admin RPCs need these helpers.
alter function public.prevent_admin_audit_mutation() set search_path = '';
revoke execute on function
  public.prevent_admin_audit_mutation(),
  public.active_admin_role(uuid),
  public.valid_exercise_aliases(jsonb),
  public.valid_food_servings(jsonb),
  public.valid_nutrients(jsonb),
  public.valid_string_list(jsonb, integer, integer)
from public, anon, authenticated;

-- Policies already reference these functions by OID and supply auth.uid().
-- Keep their EXECUTE grants for policy evaluation, but do not expose them
-- as RPCs accepting arbitrary user IDs through the public Data API.
create schema gymtrack_private;
revoke all on schema gymtrack_private from public, anon, authenticated;
alter function public.is_active_admin(uuid) set schema gymtrack_private;
alter function public.is_blocked_between(uuid, uuid) set schema gymtrack_private;
alter function public.is_following_active(uuid, uuid) set schema gymtrack_private;
