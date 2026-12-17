-- Migration 24: Provision the 6 strictly private Supabase Storage buckets and
-- owner-prefix RLS policies on storage.objects matching public.storage_bucket_policies.
-- Guarded by schema presence so local PGlite unit tests (without Supabase's storage
-- extension) execute cleanly while real Supabase Postgres provisions everything automatically.

do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'storage' and table_name = 'buckets'
  ) then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values
      ('avatars', 'avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
      ('workout-media', 'workout-media', false, 104857600, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime']),
      ('progress-photos', 'progress-photos', false, 15728640, array['image/jpeg', 'image/png', 'image/webp']),
      ('meal-scan-temp', 'meal-scan-temp', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
      ('recipe-images', 'recipe-images', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
      ('community-media', 'community-media', false, 15728640, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update
      set public = false,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;

  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'storage' and table_name = 'objects'
  ) then
    if not exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects' and policyname = 'cime_owner_read_private_buckets'
    ) then
      create policy cime_owner_read_private_buckets
        on storage.objects for select to authenticated
        using (
          bucket_id in ('avatars', 'workout-media', 'progress-photos', 'meal-scan-temp', 'recipe-images', 'community-media')
          and (storage.foldername(name))[1] = (select auth.uid())::text
        );
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects' and policyname = 'cime_owner_insert_private_buckets'
    ) then
      create policy cime_owner_insert_private_buckets
        on storage.objects for insert to authenticated
        with check (
          bucket_id in ('avatars', 'workout-media', 'progress-photos', 'meal-scan-temp', 'recipe-images', 'community-media')
          and (storage.foldername(name))[1] = (select auth.uid())::text
        );
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects' and policyname = 'cime_owner_update_private_buckets'
    ) then
      create policy cime_owner_update_private_buckets
        on storage.objects for update to authenticated
        using (
          bucket_id in ('avatars', 'workout-media', 'progress-photos', 'meal-scan-temp', 'recipe-images', 'community-media')
          and (storage.foldername(name))[1] = (select auth.uid())::text
        )
        with check (
          bucket_id in ('avatars', 'workout-media', 'progress-photos', 'meal-scan-temp', 'recipe-images', 'community-media')
          and (storage.foldername(name))[1] = (select auth.uid())::text
        );
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects' and policyname = 'cime_owner_delete_private_buckets'
    ) then
      create policy cime_owner_delete_private_buckets
        on storage.objects for delete to authenticated
        using (
          bucket_id in ('avatars', 'workout-media', 'progress-photos', 'meal-scan-temp', 'recipe-images', 'community-media')
          and (storage.foldername(name))[1] = (select auth.uid())::text
        );
    end if;
  end if;
end
$$;
