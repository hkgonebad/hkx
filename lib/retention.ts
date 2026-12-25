import sql from "@/lib/db";

export async function cleanupExpiredRecords() {
  return sql.begin(async (transaction) => {
    const tx = transaction as unknown as typeof sql;
    const count = async (query: PromiseLike<Array<{ count: number }>>) => {
      const [row] = await query;
      return Number(row?.count ?? 0);
    };
    const drafts = await count(tx`WITH deleted AS (
      DELETE FROM contact_drafts WHERE expires_at <= now() RETURNING 1
    ) SELECT count(*)::int AS count FROM deleted`);
    const rateLimits = await count(tx`WITH deleted AS (
      DELETE FROM chat_rate_limits WHERE window_started_at < now() - interval '31 days' RETURNING 1
    ) SELECT count(*)::int AS count FROM deleted`);
    const messages = await count(tx`WITH deleted AS (
      DELETE FROM chat_messages WHERE created_at < now() - interval '30 days' RETURNING 1
    ) SELECT count(*)::int AS count FROM deleted`);
    const metrics = await count(tx`WITH deleted AS (
      DELETE FROM chat_metrics WHERE created_at < now() - interval '30 days' RETURNING 1
    ) SELECT count(*)::int AS count FROM deleted`);
    const sessions = await count(tx`WITH deleted AS (
      DELETE FROM chat_sessions WHERE updated_at < now() - interval '30 days' RETURNING 1
    ) SELECT count(*)::int AS count FROM deleted`);
    const abuse = await count(tx`WITH deleted AS (
      DELETE FROM chat_abuse_log WHERE created_at < now() - interval '30 days' RETURNING 1
    ) SELECT count(*)::int AS count FROM deleted`);
    const analytics = await count(tx`WITH deleted AS (
      DELETE FROM analytics_events WHERE created_at < now() - interval '30 days' RETURNING 1
    ) SELECT count(*)::int AS count FROM deleted`);
    await tx`DELETE FROM easter_egg_reward_challenges WHERE expires_at <= now() OR spent_at IS NOT NULL`;
    await tx`DELETE FROM easter_egg_reward_sessions WHERE created_at <= now() - interval '30 days'`;
    const easterEggs = await count(tx`WITH deleted AS (
      DELETE FROM easter_egg_completions WHERE completed_at < now() - interval '30 days' RETURNING 1
    ) SELECT count(*)::int AS count FROM deleted`);
    const rewardClaims = await count(tx`WITH deleted AS (
      DELETE FROM easter_egg_reward_claims WHERE created_at < now() - interval '12 months' RETURNING 1
    ) SELECT count(*)::int AS count FROM deleted`);
    const contacts = await count(tx`WITH deleted AS (
      DELETE FROM contact_submissions WHERE created_at < now() - interval '12 months' RETURNING 1
    ) SELECT count(*)::int AS count FROM deleted`);
    return { drafts, rateLimits, messages, metrics, sessions, abuse, analytics, easterEggs, rewardClaims, contacts };
  });
}
