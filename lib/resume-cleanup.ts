import sql from "@/lib/db";
import { deleteR2Object } from "@/lib/r2";

const KEY_PATTERN = /^resume\/[^/]+\.pdf$/i;

/** Add an inactive resume file to the durable cleanup list inside its state transaction. */
export async function enqueueResumeCleanup(tx: typeof sql, key: string | null | undefined) {
  if (!key || !KEY_PATTERN.test(key)) return;
  await tx`
    INSERT INTO resume_cleanup (object_key)
    VALUES (${key})
    ON CONFLICT (object_key) DO NOTHING
  `;
}

/** Remove due inactive files; failures remain queued with a capped retry delay. */
export async function drainResumeCleanup(limit = 10): Promise<{ removed: number; pending: number }> {
  const batchSize = Math.max(1, Math.min(50, Math.trunc(limit) || 10));
  const jobs = await sql`
    SELECT object_key AS "objectKey" FROM resume_cleanup
    WHERE retry_after <= now()
    ORDER BY created_at
    LIMIT ${batchSize}
  `;
  let removed = 0;

  for (const job of jobs) {
    try {
      const didRemove = await sql.begin(async (transaction) => {
        const tx = transaction as unknown as typeof sql;
        const [active] = await tx`SELECT active_key AS "activeKey" FROM resume_state WHERE singleton = true FOR UPDATE`;
        const [locked] = await tx`SELECT object_key AS "objectKey" FROM resume_cleanup WHERE object_key = ${job.objectKey} FOR UPDATE`;
        if (!locked) return false;
        if (active?.activeKey === locked.objectKey) {
          await tx`DELETE FROM resume_cleanup WHERE object_key = ${locked.objectKey}`;
          return false;
        }
        await deleteR2Object(locked.objectKey);
        await tx`DELETE FROM resume_cleanup WHERE object_key = ${locked.objectKey}`;
        return true;
      });
      if (didRemove) removed++;
    } catch {
      // Keep storage errors private; the fixed code and backoff are enough to retry safely.
      await sql`
        UPDATE resume_cleanup
        SET attempts = LEAST(attempts + 1, 1000000),
            retry_after = now() + LEAST(interval '1 day', interval '1 minute' * power(2, LEAST(attempts, 10))),
            last_error_code = 'storage_delete_failed'
        WHERE object_key = ${job.objectKey}
      `;
    }
  }

  const [{ pending }] = await sql`SELECT count(*)::int AS pending FROM resume_cleanup`;
  return { removed, pending };
}
