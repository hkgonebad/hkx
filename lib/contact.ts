import { z } from "zod";
import sql from "@/lib/db";
import { hashIp } from "@/lib/chat-hashing";
import { notifyContactSubmission } from "@/lib/email";
import { createRateLimiter } from "@/lib/rate-limit";
import { recordServerEgg, validVisitorId } from "@/lib/reward-service";

const contactInput = z.object({
  name: z.string().trim().min(2).max(200),
  email: z.string().trim().min(3).max(320).email(),
  message: z.string().trim().min(10).max(5000),
}).strict();

const draftLimiter = createRateLimiter({
  scope: "contact-draft",
  windowMs: 60 * 60_000,
  maxRequests: 5,
});
const confirmLimiter = createRateLimiter({ scope: "contact-confirm", windowMs: 60 * 60_000, maxRequests: 10 });

export type ContactDraft = {
  kind: "contact-draft";
  draftId: string;
  name: string;
  email: string;
  message: string;
  expiresAt: string;
};

export async function createContactDraft(input: unknown, details: {
  ip: string;
  referrer?: string | null;
  conversationId?: string | null;
  sessionId?: string | null;
}): Promise<ContactDraft> {
  const contact = contactInput.parse(input);
  const limit = await draftLimiter.checkPersistent(hashIp(details.ip));
  if (!limit.allowed) throw Object.assign(new Error("rate_limited"), { retryAfterMs: limit.retryAfterMs });

  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 60_000);
  const referrer = details.referrer?.slice(0, 100) || null;
  const conversationId = details.conversationId?.slice(0, 100) || null;
  if (details.sessionId && !validVisitorId(details.sessionId)) throw new Error("invalid_visitor_id");
  const sessionId = details.sessionId || null;
  await sql`
    INSERT INTO contact_drafts (id, name, email, message, referrer, conversation_id, session_id, expires_at)
    VALUES (${id}, ${contact.name}, ${contact.email}, ${contact.message}, ${referrer}, ${conversationId}, ${sessionId}, ${expiresAt})
  `;
  return { kind: "contact-draft", draftId: id, ...contact, expiresAt: expiresAt.toISOString() };
}

export async function confirmContactDraft(draftId: string, ip: string, rewardSession?: string | null) {
  const limit = await confirmLimiter.checkPersistent(hashIp(ip));
  if (!limit.allowed) throw Object.assign(new Error("rate_limited"), { retryAfterMs: limit.retryAfterMs });
  const committed = await sql.begin(async (transaction) => {
    const tx = transaction as unknown as typeof sql;
    let [existing] = await tx`
      SELECT cs.id, cs.notification_status AS "notificationStatus", cd.session_id AS "sessionId"
      FROM contact_submissions cs LEFT JOIN contact_drafts cd ON cd.id = cs.draft_id
      WHERE cs.draft_id = ${draftId}
    `;
    if (existing) return { id: existing.id, duplicate: true, draft: null, sessionId: existing.sessionId as string | null, status: existing.notificationStatus as string };
    const [draft] = await tx`
      SELECT id, name, email, message, referrer, conversation_id AS "conversationId", session_id AS "sessionId", expires_at AS "expiresAt"
      FROM contact_drafts WHERE id = ${draftId} FOR UPDATE
    `;
    if (!draft) throw new Error("draft_not_found");
    [existing] = await tx`
      SELECT cs.id, cs.notification_status AS "notificationStatus", cd.session_id AS "sessionId"
      FROM contact_submissions cs LEFT JOIN contact_drafts cd ON cd.id = cs.draft_id
      WHERE cs.draft_id = ${draftId}
    `;
    if (existing) return { id: existing.id, duplicate: true, draft: null, sessionId: existing.sessionId as string | null, status: existing.notificationStatus as string };
    if (new Date(draft.expiresAt).getTime() <= Date.now()) throw new Error("draft_expired");

    const [submission] = await tx`
      INSERT INTO contact_submissions (name, email, message, referrer, conversation_id, draft_id, notification_status)
      VALUES (${draft.name}, ${draft.email}, ${draft.message}, ${draft.referrer}, ${draft.conversationId}, ${draft.id}, 'queued')
      RETURNING id
    `;
    await tx`
      INSERT INTO contact_notifications (submission_id, status)
      VALUES (${submission.id}, 'queued')
    `;
    return { id: submission.id, duplicate: false, draft, sessionId: draft.sessionId as string | null, status: "queued" };
  });

  if (!committed.duplicate && committed.sessionId && committed.sessionId === rewardSession) {
    try {
      await recordServerEgg(committed.sessionId, "lets_connect");
    } catch {
      console.error("reward_contact_event_failed");
    }
  }
  try {
    await drainContactNotifications(1);
  } catch {
    // The saved contact stays queued for the maintenance retry.
  }
  let status = committed.status;
  try {
    const [row] = await sql`SELECT notification_status FROM contact_submissions WHERE id = ${committed.id}`;
    status = row?.notificationStatus || status;
  } catch {
    // A successful contact save remains successful when status lookup is down.
  }
  return { saved: true, id: committed.id, duplicate: committed.duplicate, notificationStatus: status };
}

export async function drainContactNotifications(limit = 10): Promise<number> {
  const boundedLimit = Math.max(1, Math.min(25, Math.floor(limit)));
  const jobs = await sql`
    WITH due AS (
      SELECT id FROM contact_notifications
      WHERE (status IN ('queued', 'retrying') AND next_attempt_at <= now())
        OR (status = 'sending' AND lease_until < now())
      ORDER BY next_attempt_at
      FOR UPDATE SKIP LOCKED
      LIMIT ${boundedLimit}
    )
    UPDATE contact_notifications n
    SET status = 'sending', attempt_count = n.attempt_count + 1,
        lease_until = now() + interval '2 minutes', updated_at = now()
    FROM due WHERE n.id = due.id
    RETURNING n.id, n.submission_id, n.attempt_count
  `;

  for (const job of jobs) {
    const [contact] = await sql`
      SELECT id, name, email, message, referrer, conversation_id
      FROM contact_submissions WHERE id = ${job.submissionId}
    `;
    if (!contact) continue;
    const sent = await notifyContactSubmission({
      name: contact.name,
      email: contact.email,
      message: contact.message,
      referrer: contact.referrer,
      conversationId: contact.conversationId,
      submissionId: contact.id,
    });
    const retry = sent.status === "failed" && job.attemptCount < 5;
    const status = sent.status === "accepted"
      ? "accepted"
      : sent.status === "disabled"
        ? "disabled"
        : retry
          ? "retrying"
          : "failed";
    const nextAttemptAt = retry
      ? new Date(Date.now() + Math.min(60 * 60_000, 15_000 * 2 ** (job.attemptCount - 1)))
      : new Date();
    await sql.begin(async (transaction) => {
      const tx = transaction as unknown as typeof sql;
      await tx`
        UPDATE contact_notifications
        SET status = ${status}, next_attempt_at = ${nextAttemptAt}, lease_until = NULL,
            last_error_code = ${sent.errorCode ?? null}, updated_at = now()
        WHERE id = ${job.id}
      `;
      await tx`
        UPDATE contact_submissions SET notification_status = ${status}
        WHERE id = ${contact.id}
      `;
    });
  }
  return jobs.length;
}
