-- Comment reply sending. Safe to run again.
alter table public.engagement_records
  add column if not exists reply_id text,
  add column if not exists sent_at timestamptz,
  add column if not exists updated_at timestamptz;
notify pgrst, 'reload schema';