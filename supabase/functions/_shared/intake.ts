import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

/**
 * Instant intake trigger: tells the fulfillment worker (Tommy Egan, Cloud Run) about a freshly
 * queued job so it is handled right away instead of waiting for the next poll / heartbeat.
 * - Automated mode (warehouse live): the worker fulfills immediately.
 * - Manual mode (no warehouse yet): the worker emails the customer "we're on it, within 24 hours".
 * Applies to free trials AND paid orders. Never throws: the worker's polling is the fallback.
 */
export async function findQueuedJobId(
  admin: SupabaseClient,
  params: { orderId: string; userId: string; jobType: string },
): Promise<string | null> {
  const { data } = await admin
    .from('fulfillment_jobs')
    .select('id')
    .eq('order_id', params.orderId)
    .eq('user_id', params.userId)
    .eq('job_type', params.jobType)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

export async function triggerFulfillmentIntake(jobIds: string[]): Promise<void> {
  const workerUrl = (Deno.env.get('PULSEPASS_FULFILLMENT_WORKER_URL') ?? Deno.env.get('FULFILLMENT_WORKER_URL'))?.trim().replace(/\/+$/, '');
  const token = (Deno.env.get('PULSEPASS_FULFILLMENT_INTAKE_TOKEN') ?? Deno.env.get('FULFILLMENT_INTAKE_TOKEN'))?.trim();
  const ids = jobIds.filter(Boolean);
  if (!workerUrl || !token || ids.length === 0) {
    console.warn('[intake] worker trigger skipped (not configured or no jobs); polling will pick it up');
    return;
  }
  try {
    const res = await fetch(`${workerUrl}/api/intake`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobIds: ids }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) {
      console.warn(`[intake] worker responded ${res.status}; polling will retry`);
      return;
    }
    const body = await res.json().catch(() => ({}));
    console.log(`[intake] worker mode=${body?.mode ?? 'unknown'} processed=${body?.processed ?? 0}`);
  } catch (err) {
    console.warn(`[intake] worker trigger failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Run in the background so Stripe gets its 200 fast; falls back to awaiting if unsupported. */
export function runInBackground(task: Promise<void>): Promise<void> | void {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (runtime?.waitUntil) {
    runtime.waitUntil(task);
    return;
  }
  return task;
}
