-- Per-post follower conversion. Safe to run again.
alter table public.instagram_media
  add column if not exists follow_count bigint,
  add column if not exists profile_visit_count bigint;
notify pgrst, 'reload schema';