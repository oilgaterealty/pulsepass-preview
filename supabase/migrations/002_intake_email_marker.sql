-- Manual-mode intake email idempotency marker (Tommy Egan fulfillment worker).
-- Set once the "we're working on it, fulfilled within 24 hours" email is sent for a job,
-- so operator re-queues and webhook replays never email the customer twice.
alter table public.fulfillment_jobs
  add column if not exists intake_email_sent_at timestamptz;

comment on column public.fulfillment_jobs.intake_email_sent_at is
  'When the manual-mode intake email (fulfilled within 24h) was sent; null = not sent.';
