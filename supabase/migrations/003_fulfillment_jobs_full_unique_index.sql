-- The partial unique index (WHERE order_id IS NOT NULL) cannot be inferred by
-- PostgREST upserts (ON CONFLICT (order_id, user_id, job_type) has no predicate),
-- so every webhook job insert failed with 42P10 and no fulfillment job was created.
-- A full unique index keeps identical semantics: NULL order_id rows never conflict.
create unique index if not exists idx_fulfillment_jobs_idempotent_full
  on public.fulfillment_jobs (order_id, user_id, job_type);

drop index if exists public.idx_fulfillment_jobs_idempotent;
