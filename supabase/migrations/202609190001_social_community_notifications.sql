-- Wave 7 / Lot 27: Social Network, Nutrition Privacy, Diary Sharing, Community Groups,
-- Moderation, Leaderboards, Notifications & Abuse Prevention (§137–§150, §172, §225),
-- and 62-table sync RPC allowlists.
-- Note: `notification_preferences` remains strictly SQLite-only and is never synced.
-- `public.rate_limit_buckets` is server-side only (accessed exclusively via `public.check_rate_limit`)
-- and is NEVER in the sync RPC allowlists.

-- 1. follows (§138)
create table public.follows (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  follower_id uuid generated always as ((payload->>'followerId')::uuid) stored not null,
  followee_id uuid generated always as ((payload->>'followeeId')::uuid) stored not null,
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','followerId','followeeId','status']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'followerId','followeeId','status','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(follower_id != followee_id),
  check(jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('ACTIVE','REMOVED')),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.follows enable row level security;
create policy owner_read on public.follows for select to authenticated using (owner_id = auth.uid());
revoke all on public.follows from anon, authenticated;
grant select on public.follows to authenticated;
create index follows_owner_updated on public.follows(owner_id, updated_at, id);
create unique index follows_owner_pair_active on public.follows(owner_id, follower_id, followee_id) where payload->>'deletedAt' is null;
create index follows_pair_active on public.follows(follower_id, followee_id) where payload->>'deletedAt' is null and payload->>'status' = 'ACTIVE';

-- 2. follow_requests (§138)
create table public.follow_requests (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  requester_id uuid generated always as ((payload->>'requesterId')::uuid) stored not null,
  target_id uuid generated always as ((payload->>'targetId')::uuid) stored not null,
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','requesterId','targetId','status']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'requesterId','targetId','status','respondedAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(requester_id != target_id),
  check(jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('PENDING','ACCEPTED','DECLINED','CANCELLED')),
  check(not (payload ? 'respondedAt') or payload->>'respondedAt' is null or (payload->>'respondedAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.follow_requests enable row level security;
create policy owner_read on public.follow_requests for select to authenticated using (owner_id = auth.uid());
revoke all on public.follow_requests from anon, authenticated;
grant select on public.follow_requests to authenticated;
create index follow_requests_owner_updated on public.follow_requests(owner_id, updated_at, id);
create index follow_requests_owner_target_status on public.follow_requests(owner_id, target_id, (payload->>'status')) where payload->>'deletedAt' is null;

-- 3. blocks (§146)
create table public.blocks (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  blocker_id uuid generated always as ((payload->>'blockerId')::uuid) stored not null,
  blocked_id uuid generated always as ((payload->>'blockedId')::uuid) stored not null,
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','blockerId','blockedId']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'blockerId','blockedId','reason','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(blocker_id != blocked_id),
  check(not (payload ? 'reason') or (jsonb_typeof(payload->'reason') = 'string' and length(payload->>'reason') <= 1000)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.blocks enable row level security;
create policy owner_read on public.blocks for select to authenticated using (owner_id = auth.uid());
revoke all on public.blocks from anon, authenticated;
grant select on public.blocks to authenticated;
create index blocks_owner_updated on public.blocks(owner_id, updated_at, id);
create unique index blocks_owner_pair_active on public.blocks(owner_id, blocker_id, blocked_id) where payload->>'deletedAt' is null;
create index blocks_pair_active on public.blocks(blocker_id, blocked_id) where payload->>'deletedAt' is null;

-- Security-definer RLS helper functions for bidirectional block enforcement & friend checks
-- without exposing raw blocks/follows rows across users.
create or replace function public.is_blocked_between(p_user_a uuid, p_user_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.blocks b
    where b.payload->>'deletedAt' is null
      and (
        (b.blocker_id = p_user_a and b.blocked_id = p_user_b)
        or (b.blocker_id = p_user_b and b.blocked_id = p_user_a)
      )
  );
$$;
revoke all on function public.is_blocked_between(uuid, uuid) from public, anon;
grant execute on function public.is_blocked_between(uuid, uuid) to authenticated;

create or replace function public.is_following_active(p_follower uuid, p_followee uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.follows f
    where f.payload->>'deletedAt' is null
      and f.payload->>'status' = 'ACTIVE'
      and f.follower_id = p_follower
      and f.followee_id = p_followee
  );
$$;
revoke all on function public.is_following_active(uuid, uuid) from public, anon;
grant execute on function public.is_following_active(uuid, uuid) to authenticated;

-- 4. posts (§143)
create table public.posts (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','authorId','visibility','body']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'authorId','visibility','body','mediaRefs','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((payload->>'authorId')::uuid is not null),
  check(jsonb_typeof(payload->'visibility') = 'string' and payload->>'visibility' in ('PRIVATE','FRIENDS','PUBLIC')),
  check(jsonb_typeof(payload->'body') = 'string' and length(btrim(payload->>'body')) >= 1 and length(payload->>'body') <= 4000),
  check(not (payload ? 'mediaRefs') or (jsonb_typeof(payload->'mediaRefs') = 'array' and jsonb_array_length(payload->'mediaRefs') <= 10)),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.posts enable row level security;
create policy posts_visibility_read on public.posts for select to authenticated using (
  owner_id = auth.uid()
  or (
    payload->>'deletedAt' is null
    and not public.is_blocked_between(auth.uid(), owner_id)
    and (
      payload->>'visibility' = 'PUBLIC'
      or (payload->>'visibility' = 'FRIENDS' and public.is_following_active(auth.uid(), owner_id))
    )
  )
);
revoke all on public.posts from anon, authenticated;
grant select on public.posts to authenticated;
create index posts_owner_updated on public.posts(owner_id, updated_at, id);
create index posts_owner_created on public.posts(owner_id, (payload->>'createdAt')) where payload->>'deletedAt' is null;

-- 5. workout_posts (§139)
create table public.workout_posts (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  post_id uuid generated always as ((payload->>'postId')::uuid) stored,
  unique(id, owner_id),
  foreign key (post_id, owner_id) references public.posts(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','workoutId','authorId','visibility','title','summary']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'postId','workoutId','authorId','visibility','title',
    'summary','caption','hideWeights','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(not (payload ? 'postId') or payload->>'postId' is null or (payload->>'postId')::uuid is not null),
  check((payload->>'workoutId')::uuid is not null and (payload->>'authorId')::uuid is not null),
  check(jsonb_typeof(payload->'visibility') = 'string' and payload->>'visibility' in ('PRIVATE','FRIENDS','PUBLIC')),
  check(jsonb_typeof(payload->'title') = 'string' and length(btrim(payload->>'title')) between 1 and 200),
  check(jsonb_typeof(payload->'summary') = 'object'),
  check(not (payload ? 'caption') or (jsonb_typeof(payload->'caption') = 'string' and length(payload->>'caption') <= 2000)),
  check(not (payload ? 'hideWeights') or jsonb_typeof(payload->'hideWeights') = 'boolean'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.workout_posts enable row level security;
create policy workout_posts_visibility_read on public.workout_posts for select to authenticated using (
  owner_id = auth.uid()
  or (
    payload->>'deletedAt' is null
    and not public.is_blocked_between(auth.uid(), owner_id)
    and (
      payload->>'visibility' = 'PUBLIC'
      or (payload->>'visibility' = 'FRIENDS' and public.is_following_active(auth.uid(), owner_id))
    )
  )
);
revoke all on public.workout_posts from anon, authenticated;
grant select on public.workout_posts to authenticated;
create index workout_posts_owner_updated on public.workout_posts(owner_id, updated_at, id);
create index workout_posts_owner_workout on public.workout_posts(owner_id, ((payload->>'workoutId')::uuid)) where payload->>'deletedAt' is null;

-- 6. community_groups (§144)
create table public.community_groups (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  slug text generated always as (payload->>'slug') stored not null,
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','name','slug','visibility','requiresPostModeration','createdBy']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'name','slug','description','visibility','requiresPostModeration',
    'createdBy','archived','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'name') = 'string' and length(btrim(payload->>'name')) between 1 and 160),
  check(jsonb_typeof(payload->'slug') = 'string' and length(btrim(payload->>'slug')) between 2 and 80 and payload->>'slug' ~ '^[a-z0-9-]+$'),
  check(not (payload ? 'description') or (jsonb_typeof(payload->'description') = 'string' and length(payload->>'description') <= 2000)),
  check(jsonb_typeof(payload->'visibility') = 'string' and payload->>'visibility' in ('PUBLIC','PRIVATE')),
  check(jsonb_typeof(payload->'requiresPostModeration') = 'boolean'),
  check((payload->>'createdBy')::uuid is not null),
  check(not (payload ? 'archived') or jsonb_typeof(payload->'archived') = 'boolean'),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.community_groups enable row level security;
create policy community_groups_visibility_read on public.community_groups for select to authenticated using (
  owner_id = auth.uid()
  or (
    payload->>'deletedAt' is null
    and payload->>'visibility' = 'PUBLIC'
    and not public.is_blocked_between(auth.uid(), owner_id)
  )
);
revoke all on public.community_groups from anon, authenticated;
grant select on public.community_groups to authenticated;
create index community_groups_owner_updated on public.community_groups(owner_id, updated_at, id);
create unique index community_groups_owner_slug_active on public.community_groups(owner_id, slug) where payload->>'deletedAt' is null;

-- 7. group_members (§144)
create table public.group_members (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  group_id uuid generated always as ((payload->>'groupId')::uuid) stored not null,
  user_id uuid generated always as ((payload->>'userId')::uuid) stored not null,
  unique(id, owner_id),
  foreign key (group_id, owner_id) references public.community_groups(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','groupId','userId','role','status','joinedAt']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'groupId','userId','role','status','joinedAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'role') = 'string' and payload->>'role' in ('OWNER','MODERATOR','MEMBER')),
  check(jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('ACTIVE','PENDING','BANNED','LEFT')),
  check((payload->>'joinedAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.group_members enable row level security;
create policy owner_read on public.group_members for select to authenticated using (owner_id = auth.uid());
revoke all on public.group_members from anon, authenticated;
grant select on public.group_members to authenticated;
create index group_members_owner_updated on public.group_members(owner_id, updated_at, id);
create unique index group_members_group_user_active on public.group_members(group_id, user_id) where payload->>'deletedAt' is null;

-- 8. group_posts (§145)
create table public.group_posts (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  group_id uuid generated always as ((payload->>'groupId')::uuid) stored not null,
  unique(id, owner_id),
  unique(id, group_id, owner_id),
  foreign key (group_id, owner_id) references public.community_groups(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','groupId','authorId','body','moderationStatus']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'groupId','authorId','title','body','moderationStatus',
    'moderatedBy','moderatedAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((payload->>'authorId')::uuid is not null),
  check(not (payload ? 'title') or (jsonb_typeof(payload->'title') = 'string' and length(btrim(payload->>'title')) between 1 and 200)),
  check(jsonb_typeof(payload->'body') = 'string' and length(btrim(payload->>'body')) >= 1 and length(payload->>'body') <= 4000),
  check(jsonb_typeof(payload->'moderationStatus') = 'string' and payload->>'moderationStatus' in ('APPROVED','PENDING_REVIEW','REJECTED','REMOVED')),
  check(not (payload ? 'moderatedBy') or payload->>'moderatedBy' is null or (payload->>'moderatedBy')::uuid is not null),
  check(not (payload ? 'moderatedAt') or payload->>'moderatedAt' is null or (payload->>'moderatedAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.group_posts enable row level security;
create policy group_posts_visibility_read on public.group_posts for select to authenticated using (
  owner_id = auth.uid()
  or (
    payload->>'deletedAt' is null
    and payload->>'moderationStatus' = 'APPROVED'
    and not public.is_blocked_between(auth.uid(), owner_id)
    and exists (
      select 1 from public.community_groups g
      where g.id = group_posts.group_id
        and g.payload->>'deletedAt' is null
        and g.payload->>'visibility' = 'PUBLIC'
    )
  )
);
revoke all on public.group_posts from anon, authenticated;
grant select on public.group_posts to authenticated;
create index group_posts_owner_updated on public.group_posts(owner_id, updated_at, id);
create index group_posts_group_status_created on public.group_posts(group_id, (payload->>'moderationStatus'), (payload->>'createdAt')) where payload->>'deletedAt' is null;

-- 9. group_comments (§145)
create table public.group_comments (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  group_post_id uuid generated always as ((payload->>'groupPostId')::uuid) stored not null,
  group_id uuid generated always as ((payload->>'groupId')::uuid) stored not null,
  unique(id, owner_id),
  foreign key (group_post_id, group_id, owner_id) references public.group_posts(id, group_id, owner_id),
  foreign key (group_id, owner_id) references public.community_groups(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','groupPostId','groupId','authorId','body']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'groupPostId','groupId','authorId','body','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((payload->>'authorId')::uuid is not null),
  check(jsonb_typeof(payload->'body') = 'string' and length(btrim(payload->>'body')) >= 1 and length(payload->>'body') <= 2000),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.group_comments enable row level security;
create policy group_comments_visibility_read on public.group_comments for select to authenticated using (
  owner_id = auth.uid()
  or (
    payload->>'deletedAt' is null
    and not public.is_blocked_between(auth.uid(), owner_id)
    and exists (
      select 1 from public.group_posts gp
      where gp.id = group_comments.group_post_id
        and gp.payload->>'deletedAt' is null
        and gp.payload->>'moderationStatus' = 'APPROVED'
    )
  )
);
revoke all on public.group_comments from anon, authenticated;
grant select on public.group_comments to authenticated;
create index group_comments_owner_updated on public.group_comments(owner_id, updated_at, id);
create index group_comments_post_created on public.group_comments(group_post_id, (payload->>'createdAt')) where payload->>'deletedAt' is null;

-- 10. likes (§139, §143)
create table public.likes (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','targetType','targetId','userId','reaction']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'targetType','targetId','userId','reaction','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'targetType') = 'string' and payload->>'targetType' in ('POST','WORKOUT_POST','GROUP_POST')),
  check((payload->>'targetId')::uuid is not null and (payload->>'userId')::uuid is not null),
  check(jsonb_typeof(payload->'reaction') = 'string' and payload->>'reaction' in ('LIKE','FIRE','CLAP','STRONG')),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.likes enable row level security;
create policy likes_visibility_read on public.likes for select to authenticated using (
  owner_id = auth.uid()
  or (
    payload->>'deletedAt' is null
    and not public.is_blocked_between(auth.uid(), owner_id)
  )
);
revoke all on public.likes from anon, authenticated;
grant select on public.likes to authenticated;
create index likes_owner_updated on public.likes(owner_id, updated_at, id);
create unique index likes_owner_target_user_active on public.likes(owner_id, (payload->>'targetType'), ((payload->>'targetId')::uuid), ((payload->>'userId')::uuid)) where payload->>'deletedAt' is null;
create index likes_target on public.likes((payload->>'targetType'), ((payload->>'targetId')::uuid)) where payload->>'deletedAt' is null;

-- 11. comments (§139, §143)
create table public.comments (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','targetType','targetId','authorId','body']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'targetType','targetId','authorId','body','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'targetType') = 'string' and payload->>'targetType' in ('POST','WORKOUT_POST')),
  check((payload->>'targetId')::uuid is not null and (payload->>'authorId')::uuid is not null),
  check(jsonb_typeof(payload->'body') = 'string' and length(btrim(payload->>'body')) >= 1 and length(payload->>'body') <= 2000),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.comments enable row level security;
create policy comments_visibility_read on public.comments for select to authenticated using (
  owner_id = auth.uid()
  or (
    payload->>'deletedAt' is null
    and not public.is_blocked_between(auth.uid(), owner_id)
  )
);
revoke all on public.comments from anon, authenticated;
grant select on public.comments to authenticated;
create index comments_owner_updated on public.comments(owner_id, updated_at, id);
create index comments_target_created on public.comments((payload->>'targetType'), ((payload->>'targetId')::uuid), (payload->>'createdAt')) where payload->>'deletedAt' is null;

-- 12. reports (§147)
create table public.reports (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','reporterId','targetType','targetId','reason','status']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'reporterId','targetType','targetId','targetOwnerId',
    'reason','details','status','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((payload->>'reporterId')::uuid is not null and (payload->>'targetId')::uuid is not null),
  check(not (payload ? 'targetOwnerId') or payload->>'targetOwnerId' is null or (payload->>'targetOwnerId')::uuid is not null),
  check(jsonb_typeof(payload->'targetType') = 'string' and payload->>'targetType' in ('USER','POST','WORKOUT_POST','COMMENT','GROUP_POST','GROUP_COMMENT')),
  check(jsonb_typeof(payload->'reason') = 'string' and payload->>'reason' in ('SPAM','HARASSMENT','HATE','MISINFORMATION','SELF_HARM','INAPPROPRIATE','OTHER')),
  check(not (payload ? 'details') or (jsonb_typeof(payload->'details') = 'string' and length(payload->>'details') <= 2000)),
  check(jsonb_typeof(payload->'status') = 'string' and payload->>'status' in ('OPEN','REVIEWED','ACTIONED','DISMISSED')),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.reports enable row level security;
create policy owner_read on public.reports for select to authenticated using (owner_id = auth.uid());
revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;
create index reports_owner_updated on public.reports(owner_id, updated_at, id);
create index reports_owner_status_created on public.reports(owner_id, (payload->>'status'), (payload->>'createdAt')) where payload->>'deletedAt' is null;

-- 13. notifications (§150)
create table public.notifications (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','recipientId','type','title','body']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'recipientId','actorId','type','title','body',
    'entityType','entityId','readAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check((payload->>'recipientId')::uuid is not null),
  check(not (payload ? 'actorId') or payload->>'actorId' is null or (payload->>'actorId')::uuid is not null),
  check(jsonb_typeof(payload->'type') = 'string' and payload->>'type' in (
    'FOLLOW_NEW','FOLLOW_REQUEST','FOLLOW_ACCEPTED','POST_LIKE','POST_COMMENT',
    'WORKOUT_PR_CHEER','GROUP_INVITE','GROUP_POST_APPROVED','GROUP_POST_COMMENT',
    'DIARY_SHARED','LEADERBOARD_RANK','STREAK_MILESTONE','MODERATION_UPDATE',
    'SYSTEM_ANNOUNCEMENT'
  )),
  check(jsonb_typeof(payload->'title') = 'string' and length(btrim(payload->>'title')) between 1 and 200),
  check(jsonb_typeof(payload->'body') = 'string' and length(btrim(payload->>'body')) between 1 and 2000),
  check(not (payload ? 'entityType') or (jsonb_typeof(payload->'entityType') = 'string' and length(btrim(payload->>'entityType')) between 1 and 80)),
  check(not (payload ? 'entityId') or (jsonb_typeof(payload->'entityId') = 'string' and length(btrim(payload->>'entityId')) between 1 and 160)),
  check(not (payload ? 'readAt') or payload->>'readAt' is null or (payload->>'readAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.notifications enable row level security;
create policy owner_read on public.notifications for select to authenticated using (owner_id = auth.uid());
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
create index notifications_owner_updated on public.notifications(owner_id, updated_at, id);
create index notifications_owner_recipient_read on public.notifications(owner_id, ((payload->>'recipientId')::uuid), (payload->>'readAt'), (payload->>'createdAt')) where payload->>'deletedAt' is null;

-- 14. diary_share_permissions (§140–§141 — private notes & medication NEVER shared)
create table public.diary_share_permissions (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','scope','shareCalories','shareMacros','shareFoods','shareWater','shareNotes','shareMedication']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'viewerId','scope','shareCalories','shareMacros','shareFoods',
    'shareWater','shareNotes','shareMedication','revokedAt','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(not (payload ? 'viewerId') or payload->>'viewerId' is null or (payload->>'viewerId')::uuid is not null),
  check(jsonb_typeof(payload->'scope') = 'string' and payload->>'scope' in ('PRIVATE','FRIENDS','PUBLIC','ACCESS_LINK')),
  check(jsonb_typeof(payload->'shareCalories') = 'boolean'),
  check(jsonb_typeof(payload->'shareMacros') = 'boolean'),
  check(jsonb_typeof(payload->'shareFoods') = 'boolean'),
  check(jsonb_typeof(payload->'shareWater') = 'boolean'),
  check(jsonb_typeof(payload->'shareNotes') = 'boolean' and (payload->'shareNotes') = 'false'::jsonb),
  check(jsonb_typeof(payload->'shareMedication') = 'boolean' and (payload->'shareMedication') = 'false'::jsonb),
  check(not (payload ? 'revokedAt') or payload->>'revokedAt' is null or (payload->>'revokedAt')::timestamptz is not null),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.diary_share_permissions enable row level security;
create policy owner_read on public.diary_share_permissions for select to authenticated using (owner_id = auth.uid());
revoke all on public.diary_share_permissions from anon, authenticated;
grant select on public.diary_share_permissions to authenticated;
create index diary_share_permissions_owner_updated on public.diary_share_permissions(owner_id, updated_at, id);
create index diary_share_permissions_owner_scope on public.diary_share_permissions(owner_id, (payload->>'scope')) where payload->>'deletedAt' is null;

-- 15. share_links (§141)
create table public.share_links (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check(revision > 0),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  permission_id uuid generated always as ((payload->>'permissionId')::uuid) stored not null,
  unique(id, owner_id),
  foreign key (permission_id, owner_id) references public.diary_share_permissions(id, owner_id),
  check(jsonb_typeof(payload) = 'object'),
  check(payload ?& array['id','ownerId','revision','createdAt','updatedAt','permissionId','tokenHash','accessCount']),
  check(payload - array[
    'id','ownerId','revision','createdAt','updatedAt',
    'permissionId','tokenHash','label','expiresAt','revokedAt',
    'accessCount','deletedAt'
  ] = '{}'::jsonb),
  check(((payload->>'id')::uuid = id and (payload->>'ownerId')::uuid = owner_id and (payload->>'revision')::bigint = revision) is true),
  check((payload->>'createdAt')::timestamptz is not null and (payload->>'updatedAt')::timestamptz is not null),
  check(jsonb_typeof(payload->'tokenHash') = 'string' and length(btrim(payload->>'tokenHash')) between 16 and 128),
  check(not (payload ? 'label') or (jsonb_typeof(payload->'label') = 'string' and length(btrim(payload->>'label')) between 1 and 120)),
  check(not (payload ? 'expiresAt') or payload->>'expiresAt' is null or (payload->>'expiresAt')::timestamptz is not null),
  check(not (payload ? 'revokedAt') or payload->>'revokedAt' is null or (payload->>'revokedAt')::timestamptz is not null),
  check((jsonb_typeof(payload->'accessCount') = 'number' and (payload->>'accessCount')::numeric >= 0 and mod((payload->>'accessCount')::numeric, 1) = 0) is true),
  check(not (payload ? 'deletedAt') or payload->>'deletedAt' is null or (payload->>'deletedAt')::timestamptz is not null)
);
alter table public.share_links enable row level security;
create policy owner_read on public.share_links for select to authenticated using (owner_id = auth.uid());
revoke all on public.share_links from anon, authenticated;
grant select on public.share_links to authenticated;
create index share_links_owner_updated on public.share_links(owner_id, updated_at, id);
create unique index share_links_owner_token_active on public.share_links(owner_id, (payload->>'tokenHash')) where payload->>'deletedAt' is null;
create index share_links_permission on public.share_links(permission_id) where payload->>'deletedAt' is null;

-- Server-side abuse prevention rate-limit bucket & atomic RPC (§225)
-- Never exposed directly to clients and NEVER included in sync RPC allowlists.
create table public.rate_limit_buckets (
  owner_id uuid not null references auth.users(id) on delete cascade,
  action_key text not null check(length(btrim(action_key)) between 1 and 120),
  window_start timestamptz not null,
  hit_count int not null check(hit_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (owner_id, action_key, window_start)
);
alter table public.rate_limit_buckets enable row level security;
revoke all on public.rate_limit_buckets from public, anon, authenticated;

create or replace function public.check_rate_limit(
  p_action text,
  p_max_hits int,
  p_window_seconds int
) returns table(
  allowed boolean,
  current_count int,
  remaining int,
  reset_at timestamptz
) language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_window_start timestamptz;
  v_reset_at timestamptz;
  v_current int;
  v_next int;
begin
  if v_owner is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_action is null or length(btrim(p_action)) < 1 or length(p_action) > 120 then
    raise exception 'INVALID_RATE_LIMIT_ACTION';
  end if;
  if p_max_hits is null or p_max_hits < 1 or p_max_hits > 10000 then
    raise exception 'INVALID_RATE_LIMIT_MAX_HITS';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'INVALID_RATE_LIMIT_WINDOW';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );
  v_reset_at := v_window_start + make_interval(secs => p_window_seconds);

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text || ':' || p_action, 0));

  select b.hit_count into v_current
  from public.rate_limit_buckets b
  where b.owner_id = v_owner
    and b.action_key = p_action
    and b.window_start = v_window_start
  for update;

  if coalesce(v_current, 0) >= p_max_hits then
    return query select false, v_current, 0, v_reset_at;
    return;
  end if;

  v_next := coalesce(v_current, 0) + 1;
  insert into public.rate_limit_buckets(owner_id, action_key, window_start, hit_count, updated_at)
  values (v_owner, p_action, v_window_start, v_next, v_now)
  on conflict (owner_id, action_key, window_start)
  do update set hit_count = excluded.hit_count, updated_at = excluded.updated_at;

  return query select true, v_next, p_max_hits - v_next, v_reset_at;
end $$;
revoke all on function public.check_rate_limit(text, int, int) from public, anon;
grant execute on function public.check_rate_limit(text, int, int) to authenticated;

-- Update sync RPC allowlists to all 62 syncable tables
create or replace function public.apply_local_operation(
  p_operation_id uuid, p_entity_type text, p_entity_id uuid, p_base_revision bigint, p_payload jsonb
) returns text language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  receipt public.sync_receipts;
  current_revision bigint;
  current_owner uuid;
  current_updated_at timestamptz;
  next_updated_at timestamptz;
begin
  if owner is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_entity_type is null or not p_entity_type = any(array[
    'user_profiles',
    'exercises','workouts','workout_exercises','workout_sets','food_diary_entries',
    'routines','routine_exercises','routine_sets','superset_groups','routine_folders',
    'programs','program_routines','workout_media','exercise_media',
    'user_foods','meal_slots','food_notes','food_reports',
    'saved_meals','saved_meal_items','recipes','recipe_ingredients',
    'nutrition_goals','daily_nutrition_overrides',
    'water_logs','activity_entries','step_entries','weight_entries',
    'measurement_types','measurement_entries','daily_completions',
    'fasting_plans','fasting_logs',
    'progress_photos','meal_plans','meal_plan_days','meal_plan_meals',
    'grocery_lists','grocery_items','pantry_items',
    'ai_conversations','ai_messages','ai_permissions','ai_generated_drafts',
    'optional_medication_logs','optional_side_effect_logs',
    'follows','follow_requests','blocks','posts','workout_posts',
    'community_groups','group_members','group_posts','group_comments',
    'likes','comments','reports','notifications',
    'diary_share_permissions','share_links'
  ]) then
    raise exception 'INVALID_ENTITY';
  end if;
  if p_payload is null or p_base_revision is null or p_base_revision < 0 or octet_length(p_payload::text) > 100000
    or (p_payload->>'ownerId')::uuid is distinct from owner
    or (p_payload->>'id')::uuid is distinct from p_entity_id
    or (p_payload->>'revision')::bigint is distinct from p_base_revision + 1 then
    raise exception 'INVALID_PAYLOAD' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
  select * into receipt from public.sync_receipts where operation_id = p_operation_id;
  if found then
    if receipt.owner_id = owner and receipt.entity_type = p_entity_type and receipt.entity_id = p_entity_id and receipt.base_revision = p_base_revision and receipt.payload = p_payload then
      return 'DUPLICATE';
    end if;
    raise exception 'OPERATION_ID_REUSED' using errcode = '42501';
  end if;
  execute format('select revision, owner_id, updated_at from public.%I where id = $1 for update', p_entity_type)
    into current_revision, current_owner, current_updated_at using p_entity_id;
  if current_owner is not null and current_owner != owner then
    raise exception 'OWNER_MISMATCH' using errcode = '42501';
  end if;
  if coalesce(current_revision, 0) != p_base_revision then return 'CONFLICT'; end if;
  next_updated_at := greatest(
    clock_timestamp(),
    coalesce(current_updated_at + interval '1 microsecond', clock_timestamp())
  );
  execute format('insert into public.%I(id, owner_id, revision, payload, updated_at) values ($1, $2, $3, $4, $5)
    on conflict(id) do update set revision = excluded.revision, payload = excluded.payload, updated_at = excluded.updated_at', p_entity_type)
    using p_entity_id, owner, p_base_revision + 1, p_payload, next_updated_at;
  insert into public.sync_receipts(operation_id, owner_id, entity_type, entity_id, base_revision, payload)
    values(p_operation_id, owner, p_entity_type, p_entity_id, p_base_revision, p_payload);
  return 'APPLIED';
exception when unique_violation then return 'CONFLICT';
end $$;
revoke all on function public.apply_local_operation(uuid, text, uuid, bigint, jsonb) from public, anon;
grant execute on function public.apply_local_operation(uuid, text, uuid, bigint, jsonb) to authenticated;

create or replace function public.pull_owner_changes(
  p_entity_type text,
  p_since_updated_at timestamptz default null,
  p_since_id uuid default null,
  p_limit int default 100
) returns table(
  id uuid,
  owner_id uuid,
  revision bigint,
  payload jsonb,
  updated_at timestamptz
) language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  v_limit int := greatest(1, least(coalesce(p_limit, 100), 500));
begin
  if owner is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_entity_type is null or not p_entity_type = any(array[
    'user_profiles',
    'exercises','workouts','workout_exercises','workout_sets','food_diary_entries',
    'routines','routine_exercises','routine_sets','superset_groups','routine_folders',
    'programs','program_routines','workout_media','exercise_media',
    'user_foods','meal_slots','food_notes','food_reports',
    'saved_meals','saved_meal_items','recipes','recipe_ingredients',
    'nutrition_goals','daily_nutrition_overrides',
    'water_logs','activity_entries','step_entries','weight_entries',
    'measurement_types','measurement_entries','daily_completions',
    'fasting_plans','fasting_logs',
    'progress_photos','meal_plans','meal_plan_days','meal_plan_meals',
    'grocery_lists','grocery_items','pantry_items',
    'ai_conversations','ai_messages','ai_permissions','ai_generated_drafts',
    'optional_medication_logs','optional_side_effect_logs',
    'follows','follow_requests','blocks','posts','workout_posts',
    'community_groups','group_members','group_posts','group_comments',
    'likes','comments','reports','notifications',
    'diary_share_permissions','share_links'
  ]) then
    raise exception 'INVALID_ENTITY';
  end if;

  if p_since_updated_at is null then
    return query execute format(
      'select id, owner_id, revision, payload, updated_at from public.%I where owner_id = $1 order by updated_at asc, id asc limit $2',
      p_entity_type
    ) using owner, v_limit;
  elsif p_since_id is null then
    return query execute format(
      'select id, owner_id, revision, payload, updated_at from public.%I where owner_id = $1 and updated_at > $2 order by updated_at asc, id asc limit $3',
      p_entity_type
    ) using owner, p_since_updated_at, v_limit;
  else
    return query execute format(
      'select id, owner_id, revision, payload, updated_at from public.%I where owner_id = $1 and (updated_at, id) > ($2, $3) order by updated_at asc, id asc limit $4',
      p_entity_type
    ) using owner, p_since_updated_at, p_since_id, v_limit;
  end if;
end $$;
revoke all on function public.pull_owner_changes(text, timestamptz, uuid, int) from public, anon;
grant execute on function public.pull_owner_changes(text, timestamptz, uuid, int) to authenticated;

create or replace function public.get_remote_entity(
  p_entity_type text,
  p_entity_id uuid
) returns table(
  id uuid,
  owner_id uuid,
  revision bigint,
  payload jsonb,
  updated_at timestamptz
) language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
begin
  if owner is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_entity_type is null or not p_entity_type = any(array[
    'user_profiles',
    'exercises','workouts','workout_exercises','workout_sets','food_diary_entries',
    'routines','routine_exercises','routine_sets','superset_groups','routine_folders',
    'programs','program_routines','workout_media','exercise_media',
    'user_foods','meal_slots','food_notes','food_reports',
    'saved_meals','saved_meal_items','recipes','recipe_ingredients',
    'nutrition_goals','daily_nutrition_overrides',
    'water_logs','activity_entries','step_entries','weight_entries',
    'measurement_types','measurement_entries','daily_completions',
    'fasting_plans','fasting_logs',
    'progress_photos','meal_plans','meal_plan_days','meal_plan_meals',
    'grocery_lists','grocery_items','pantry_items',
    'ai_conversations','ai_messages','ai_permissions','ai_generated_drafts',
    'optional_medication_logs','optional_side_effect_logs',
    'follows','follow_requests','blocks','posts','workout_posts',
    'community_groups','group_members','group_posts','group_comments',
    'likes','comments','reports','notifications',
    'diary_share_permissions','share_links'
  ]) then
    raise exception 'INVALID_ENTITY';
  end if;
  if p_entity_id is null then
    return;
  end if;

  return query execute format(
    'select id, owner_id, revision, payload, updated_at from public.%I where owner_id = $1 and id = $2 limit 1',
    p_entity_type
  ) using owner, p_entity_id;
end $$;
revoke all on function public.get_remote_entity(text, uuid) from public, anon;
grant execute on function public.get_remote_entity(text, uuid) to authenticated;
