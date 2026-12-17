-- Public profile discovery & account visibility ('PRIVATE' by default, opt-in 'PUBLIC')
-- Ensures private profiles are NEVER listed in discovery and NEVER expose bio, stats, or posts.

alter table public.user_profiles
  drop constraint if exists user_profiles_allowed_keys;

alter table public.user_profiles
  add constraint user_profiles_allowed_keys check (payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'username','displayName','avatarUrl','bio','accountVisibility',
    'birthDate','biologicalSex',
    'heightCm','weightKg','targetWeightKg','activityLevel','fitnessGoal',
    'trainingInterest','liftingExperience','weeklySessions','availableEquipment',
    'dietaryPreferences','allergens','weightUnit','distanceUnit',
    'measurementUnit','locale','onboardingCompleted','onboardingStep',
    'completedAt','deletedAt'
  ] = '{}'::jsonb);

alter table public.user_profiles
  drop constraint if exists user_profiles_bio,
  drop constraint if exists user_profiles_account_visibility;

alter table public.user_profiles
  add constraint user_profiles_bio check (
    not (payload ? 'bio')
    or (jsonb_typeof(payload->'bio') = 'string' and length(payload->>'bio') <= 240)
  ),
  add constraint user_profiles_account_visibility check (
    not (payload ? 'accountVisibility')
    or (payload->>'accountVisibility' in ('PRIVATE','PUBLIC')) is true
  );

-- Partial index for fast discovery of active PUBLIC accounts only.
create index if not exists user_profiles_public_discovery_idx
  on public.user_profiles (updated_at desc, owner_id)
  where payload->>'deletedAt' is null and payload->>'accountVisibility' = 'PUBLIC';

-- 1. Discover PUBLIC profiles (excludes private accounts, own profile, and blocked users).
create or replace function public.discover_public_profiles(
  p_query text default '',
  p_limit integer default 30
)
returns table (
  user_id uuid,
  display_name text,
  username text,
  avatar_url text,
  bio text,
  account_visibility text,
  training_interest text,
  fitness_goal text,
  weekly_sessions integer,
  follower_count integer,
  following_count integer,
  public_post_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_query text := lower(ltrim(btrim(coalesce(p_query, '')), '@'));
  v_limit integer := greatest(1, least(50, coalesce(p_limit, 30)));
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  return query
  select
    up.owner_id as user_id,
    coalesce(nullif(btrim(up.payload->>'displayName'), ''), '@' || nullif(btrim(up.payload->>'username'), ''), 'Membre') as display_name,
    nullif(btrim(up.payload->>'username'), '') as username,
    nullif(btrim(up.payload->>'avatarUrl'), '') as avatar_url,
    nullif(btrim(up.payload->>'bio'), '') as bio,
    'PUBLIC'::text as account_visibility,
    nullif(btrim(up.payload->>'trainingInterest'), '') as training_interest,
    nullif(btrim(up.payload->>'fitnessGoal'), '') as fitness_goal,
    case
      when jsonb_typeof(up.payload->'weeklySessions') = 'number'
        then (up.payload->>'weeklySessions')::integer
      else null
    end as weekly_sessions,
    (
      select count(distinct f.follower_id)::integer
      from public.follows f
      where f.followee_id = up.owner_id
        and f.payload->>'deletedAt' is null
        and f.payload->>'status' = 'ACTIVE'
    ) as follower_count,
    (
      select count(distinct f.followee_id)::integer
      from public.follows f
      where f.follower_id = up.owner_id
        and f.payload->>'deletedAt' is null
        and f.payload->>'status' = 'ACTIVE'
    ) as following_count,
    (
      (
        select count(*)::integer
        from public.posts p
        where p.owner_id = up.owner_id
          and p.payload->>'deletedAt' is null
          and p.payload->>'visibility' = 'PUBLIC'
      ) + (
        select count(*)::integer
        from public.workout_posts wp
        where wp.owner_id = up.owner_id
          and wp.payload->>'deletedAt' is null
          and wp.payload->>'visibility' = 'PUBLIC'
      )
    ) as public_post_count
  from public.user_profiles up
  where up.payload->>'deletedAt' is null
    and up.payload->>'accountVisibility' = 'PUBLIC'
    and up.owner_id <> v_uid
    and not gymtrack_private.is_blocked_between(v_uid, up.owner_id)
    and (
      v_query = ''
      or lower(coalesce(up.payload->>'displayName', '')) like '%' || v_query || '%'
      or lower(coalesce(up.payload->>'username', '')) like '%' || v_query || '%'
      or lower(coalesce(up.payload->>'bio', '')) like '%' || v_query || '%'
    )
  order by up.updated_at desc, up.owner_id
  limit v_limit;
end;
$$;

revoke all on function public.discover_public_profiles(text, integer) from public, anon;
grant execute on function public.discover_public_profiles(text, integer) to authenticated;

-- 2. Inspect a target profile strictly enforcing PUBLIC vs PRIVATE_LOCKED access.
create or replace function public.get_public_profile_detail(
  p_target_user_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_visibility text;
  v_is_owner boolean;
  v_is_follower boolean;
  v_follower_count integer;
  v_following_count integer;
  v_public_post_count integer;
  v_posts jsonb;
  v_display_name text;
  v_username text;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if p_target_user_id is null then
    return jsonb_build_object('access', 'NOT_FOUND', 'user_id', v_uid);
  end if;

  if p_target_user_id <> v_uid and gymtrack_private.is_blocked_between(v_uid, p_target_user_id) then
    return jsonb_build_object('access', 'BLOCKED', 'user_id', p_target_user_id);
  end if;

  select up.*
  into v_profile
  from public.user_profiles up
  where up.owner_id = p_target_user_id
    and up.payload->>'deletedAt' is null
  order by up.updated_at desc
  limit 1;

  if not found then
    return jsonb_build_object('access', 'NOT_FOUND', 'user_id', p_target_user_id);
  end if;

  v_is_owner := (p_target_user_id = v_uid);
  v_visibility := coalesce(v_profile.payload->>'accountVisibility', 'PRIVATE');
  v_username := nullif(btrim(v_profile.payload->>'username'), '');
  v_display_name := coalesce(nullif(btrim(v_profile.payload->>'displayName'), ''), case when v_username is not null then '@' || v_username else 'Membre' end);

  -- Strict private gate: non-public accounts cannot be viewed by other users.
  if not v_is_owner and v_visibility <> 'PUBLIC' then
    return jsonb_build_object(
      'access', 'PRIVATE_LOCKED',
      'user_id', p_target_user_id,
      'display_name', v_display_name,
      'username', v_username
    );
  end if;

  v_is_follower := case
    when v_is_owner then true
    else gymtrack_private.is_following_active(v_uid, p_target_user_id)
  end;

  select count(distinct f.follower_id)::integer
  into v_follower_count
  from public.follows f
  where f.followee_id = p_target_user_id
    and f.payload->>'deletedAt' is null
    and f.payload->>'status' = 'ACTIVE';

  select count(distinct f.followee_id)::integer
  into v_following_count
  from public.follows f
  where f.follower_id = p_target_user_id
    and f.payload->>'deletedAt' is null
    and f.payload->>'status' = 'ACTIVE';

  select (
    (
      select count(*)::integer
      from public.posts p
      where p.owner_id = p_target_user_id
        and p.payload->>'deletedAt' is null
        and p.payload->>'visibility' = 'PUBLIC'
    ) + (
      select count(*)::integer
      from public.workout_posts wp
      where wp.owner_id = p_target_user_id
        and wp.payload->>'deletedAt' is null
        and wp.payload->>'visibility' = 'PUBLIC'
    )
  )
  into v_public_post_count;

  with combined as (
    select
      'POST'::text as kind,
      p.id,
      p.owner_id as author_id,
      v_display_name as author_display_name,
      v_username as author_username,
      v_visibility as author_visibility,
      p.payload->>'visibility' as visibility,
      p.payload->>'createdAt' as created_at,
      p.payload->>'updatedAt' as updated_at,
      p.payload as payload,
      (
        select count(*)::integer from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'POST'
          and (l.payload->>'targetId')::uuid = p.id
          and not gymtrack_private.is_blocked_between(v_uid, l.owner_id)
      ) as like_count,
      exists (
        select 1 from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'POST'
          and (l.payload->>'targetId')::uuid = p.id
          and (l.payload->>'userId')::uuid = v_uid
      ) as liked_by_viewer,
      (
        select l.payload->>'reaction' from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'POST'
          and (l.payload->>'targetId')::uuid = p.id
          and (l.payload->>'userId')::uuid = v_uid
        limit 1
      ) as viewer_reaction,
      (
        select count(*)::integer from public.comments c
        where c.payload->>'deletedAt' is null
          and c.payload->>'targetType' = 'POST'
          and (c.payload->>'targetId')::uuid = p.id
          and not gymtrack_private.is_blocked_between(v_uid, c.owner_id)
      ) as comment_count
    from public.posts p
    where p.owner_id = p_target_user_id
      and p.payload->>'deletedAt' is null
      and (
        v_is_owner
        or p.payload->>'visibility' = 'PUBLIC'
        or (v_is_follower and p.payload->>'visibility' = 'FRIENDS')
      )

    union all

    select
      'WORKOUT_POST'::text as kind,
      wp.id,
      wp.owner_id as author_id,
      v_display_name as author_display_name,
      v_username as author_username,
      v_visibility as author_visibility,
      wp.payload->>'visibility' as visibility,
      wp.payload->>'createdAt' as created_at,
      wp.payload->>'updatedAt' as updated_at,
      wp.payload as payload,
      (
        select count(*)::integer from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'WORKOUT_POST'
          and (l.payload->>'targetId')::uuid = wp.id
          and not gymtrack_private.is_blocked_between(v_uid, l.owner_id)
      ) as like_count,
      exists (
        select 1 from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'WORKOUT_POST'
          and (l.payload->>'targetId')::uuid = wp.id
          and (l.payload->>'userId')::uuid = v_uid
      ) as liked_by_viewer,
      (
        select l.payload->>'reaction' from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'WORKOUT_POST'
          and (l.payload->>'targetId')::uuid = wp.id
          and (l.payload->>'userId')::uuid = v_uid
        limit 1
      ) as viewer_reaction,
      (
        select count(*)::integer from public.comments c
        where c.payload->>'deletedAt' is null
          and c.payload->>'targetType' = 'WORKOUT_POST'
          and (c.payload->>'targetId')::uuid = wp.id
          and not gymtrack_private.is_blocked_between(v_uid, c.owner_id)
      ) as comment_count
    from public.workout_posts wp
    where wp.owner_id = p_target_user_id
      and wp.payload->>'deletedAt' is null
      and (
        v_is_owner
        or wp.payload->>'visibility' = 'PUBLIC'
        or (v_is_follower and wp.payload->>'visibility' = 'FRIENDS')
      )
  )
  select coalesce(jsonb_agg(to_jsonb(combined) order by combined.created_at desc, combined.id asc), '[]'::jsonb)
  into v_posts
  from (select * from combined order by created_at desc, id asc limit 25) combined;

  return jsonb_build_object(
    'access', case when v_is_owner then 'OWNER' else 'PUBLIC' end,
    'user_id', p_target_user_id,
    'display_name', v_display_name,
    'username', v_username,
    'profile', jsonb_build_object(
      'user_id', p_target_user_id,
      'display_name', v_display_name,
      'username', v_username,
      'avatar_url', nullif(btrim(v_profile.payload->>'avatarUrl'), ''),
      'bio', nullif(btrim(v_profile.payload->>'bio'), ''),
      'account_visibility', v_visibility,
      'training_interest', nullif(btrim(v_profile.payload->>'trainingInterest'), ''),
      'fitness_goal', nullif(btrim(v_profile.payload->>'fitnessGoal'), ''),
      'weekly_sessions', case
        when jsonb_typeof(v_profile.payload->'weeklySessions') = 'number'
          then (v_profile.payload->>'weeklySessions')::integer
        else null
      end,
      'follower_count', v_follower_count,
      'following_count', v_following_count,
      'public_post_count', v_public_post_count
    ),
    'posts', v_posts
  );
end;
$$;

revoke all on function public.get_public_profile_detail(uuid) from public, anon;
grant execute on function public.get_public_profile_detail(uuid) to authenticated;

-- 3. Remote social feed (FOLLOWING / COMMUNITY / MINE) respecting blocks & account visibility.
create or replace function public.list_remote_social_feed(
  p_scope text default 'FOLLOWING',
  p_limit integer default 30
)
returns table (
  kind text,
  id uuid,
  author_id uuid,
  author_display_name text,
  author_username text,
  author_visibility text,
  visibility text,
  created_at text,
  updated_at text,
  payload jsonb,
  like_count integer,
  liked_by_viewer boolean,
  viewer_reaction text,
  comment_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_scope text := upper(coalesce(p_scope, 'FOLLOWING'));
  v_limit integer := greatest(1, least(50, coalesce(p_limit, 30)));
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if v_scope not in ('FOLLOWING', 'COMMUNITY', 'MINE') then
    v_scope := 'FOLLOWING';
  end if;

  return query
  with authors as (
    select distinct on (up.owner_id)
      up.owner_id,
      coalesce(nullif(btrim(up.payload->>'displayName'), ''), '@' || nullif(btrim(up.payload->>'username'), ''), 'Membre') as display_name,
      nullif(btrim(up.payload->>'username'), '') as username,
      coalesce(up.payload->>'accountVisibility', 'PRIVATE') as account_visibility
    from public.user_profiles up
    where up.payload->>'deletedAt' is null
    order by up.owner_id, up.updated_at desc
  ),
  combined as (
    select
      'POST'::text as kind,
      p.id,
      p.owner_id as author_id,
      a.display_name as author_display_name,
      a.username as author_username,
      coalesce(a.account_visibility, 'PRIVATE') as author_visibility,
      p.payload->>'visibility' as visibility,
      p.payload->>'createdAt' as created_at,
      p.payload->>'updatedAt' as updated_at,
      p.payload as payload,
      (
        select count(*)::integer from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'POST'
          and (l.payload->>'targetId')::uuid = p.id
          and not gymtrack_private.is_blocked_between(v_uid, l.owner_id)
      ) as like_count,
      exists (
        select 1 from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'POST'
          and (l.payload->>'targetId')::uuid = p.id
          and (l.payload->>'userId')::uuid = v_uid
      ) as liked_by_viewer,
      (
        select l.payload->>'reaction' from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'POST'
          and (l.payload->>'targetId')::uuid = p.id
          and (l.payload->>'userId')::uuid = v_uid
        limit 1
      ) as viewer_reaction,
      (
        select count(*)::integer from public.comments c
        where c.payload->>'deletedAt' is null
          and c.payload->>'targetType' = 'POST'
          and (c.payload->>'targetId')::uuid = p.id
          and not gymtrack_private.is_blocked_between(v_uid, c.owner_id)
      ) as comment_count
    from public.posts p
    left join authors a on a.owner_id = p.owner_id
    where p.payload->>'deletedAt' is null
      and not gymtrack_private.is_blocked_between(v_uid, p.owner_id)
      and (
        (v_scope = 'MINE' and p.owner_id = v_uid)
        or (
          v_scope = 'COMMUNITY'
          and p.payload->>'visibility' = 'PUBLIC'
          and (p.owner_id = v_uid or coalesce(a.account_visibility, 'PRIVATE') = 'PUBLIC')
        )
        or (
          v_scope = 'FOLLOWING'
          and (
            p.owner_id = v_uid
            or (
              gymtrack_private.is_following_active(v_uid, p.owner_id)
              and p.payload->>'visibility' in ('FRIENDS', 'PUBLIC')
            )
          )
        )
      )

    union all

    select
      'WORKOUT_POST'::text as kind,
      wp.id,
      wp.owner_id as author_id,
      a.display_name as author_display_name,
      a.username as author_username,
      coalesce(a.account_visibility, 'PRIVATE') as author_visibility,
      wp.payload->>'visibility' as visibility,
      wp.payload->>'createdAt' as created_at,
      wp.payload->>'updatedAt' as updated_at,
      wp.payload as payload,
      (
        select count(*)::integer from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'WORKOUT_POST'
          and (l.payload->>'targetId')::uuid = wp.id
          and not gymtrack_private.is_blocked_between(v_uid, l.owner_id)
      ) as like_count,
      exists (
        select 1 from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'WORKOUT_POST'
          and (l.payload->>'targetId')::uuid = wp.id
          and (l.payload->>'userId')::uuid = v_uid
      ) as liked_by_viewer,
      (
        select l.payload->>'reaction' from public.likes l
        where l.payload->>'deletedAt' is null
          and l.payload->>'targetType' = 'WORKOUT_POST'
          and (l.payload->>'targetId')::uuid = wp.id
          and (l.payload->>'userId')::uuid = v_uid
        limit 1
      ) as viewer_reaction,
      (
        select count(*)::integer from public.comments c
        where c.payload->>'deletedAt' is null
          and c.payload->>'targetType' = 'WORKOUT_POST'
          and (c.payload->>'targetId')::uuid = wp.id
          and not gymtrack_private.is_blocked_between(v_uid, c.owner_id)
      ) as comment_count
    from public.workout_posts wp
    left join authors a on a.owner_id = wp.owner_id
    where wp.payload->>'deletedAt' is null
      and not gymtrack_private.is_blocked_between(v_uid, wp.owner_id)
      and (
        (v_scope = 'MINE' and wp.owner_id = v_uid)
        or (
          v_scope = 'COMMUNITY'
          and wp.payload->>'visibility' = 'PUBLIC'
          and (wp.owner_id = v_uid or coalesce(a.account_visibility, 'PRIVATE') = 'PUBLIC')
        )
        or (
          v_scope = 'FOLLOWING'
          and (
            wp.owner_id = v_uid
            or (
              gymtrack_private.is_following_active(v_uid, wp.owner_id)
              and wp.payload->>'visibility' in ('FRIENDS', 'PUBLIC')
            )
          )
        )
      )
  )
  select *
  from combined
  order by combined.created_at desc, combined.id asc
  limit v_limit;
end;
$$;

revoke all on function public.list_remote_social_feed(text, integer) from public, anon;
grant execute on function public.list_remote_social_feed(text, integer) to authenticated;
