import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { AI_CONFIG, EASTER_EGG_CONFIG } from "@/lib/constants";
import sql from "@/lib/db";
import { hashIp, getHashKey, isChatHashSecretReady } from "@/lib/chat-hashing";
import { EGG_IDS, type EggId, type Visit } from "@/lib/easter-eggs";

const serverEggs = new Set<EggId>(["conversationalist", "lets_connect"]);
const taskTime = {
  cool_shades: 500,
  rabbit_hole: 300,
  never_gonna: 200_000,
  pet_trick: 500,
  pet_toss: 0,
  power_user: 0,
};
type Task = keyof typeof taskTime;
const production = process.env.NODE_ENV === "production";
const cookieName = production ? "__Host-ee_reward" : "ee_reward";
const maxAge = 30 * 86400;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const sign = (s: string) => createHmac("sha256", getHashKey()).update(`reward\0${s}`).digest("base64url");

function verify(scope: string, value: string, seconds: number) {
  const [issued, signature] = value.split(".");
  if (value.length !== 54) return false;
  if (!/^\d{10}\.[\w-]{43}$/.test(value)) return false;
  const age = Math.floor(Date.now() / 1000) - Number(issued);
  return (
    age >= 0 &&
    age < seconds &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(sign(`${scope}.${issued}`)))
  );
}

function ticket(scope: string) {
  const issued = Math.floor(Date.now() / 1000);
  return `${issued}.${sign(`${scope}.${issued}`)}`;
}

export function newRewardSession() {
  const nonce = randomBytes(32).toString("base64url");
  const value = `${nonce}.${ticket(nonce)}`;
  return {
    id: hash(value),
    cookie: `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${production ? "; Secure" : ""}`,
  };
}

export function getRewardSession(request: Request): string | null {
  if (production && !isChatHashSecretReady()) return null;
  const value = request.headers
    .get("cookie")
    ?.split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  if (value?.length !== 98 || !/^[\w-]{43}\./.test(value) || !verify(value.slice(0, 43), value.slice(44), maxAge))
    return null;
  return hash(value);
}

export function validVisitorId(value: string) {
  return /^[a-f0-9]{64}$/.test(value);
}

async function validCompletions(db: typeof sql, sessionId: string) {
  const rows = await db`
    SELECT egg_id, evidence_kind, completed_at FROM easter_egg_completions
    WHERE session_id = ${sessionId} AND completed_at > now() - interval '30 days'
  `;
  return rows.filter(
    (row) =>
      EGG_IDS.includes(row.eggId) &&
      row.evidenceKind === (serverEggs.has(row.eggId) ? "server_confirmed" : "challenge_checked")
  );
}

async function saveEgg(db: typeof sql, sessionId: string, eggId: EggId) {
  const evidence = serverEggs.has(eggId) ? "server_confirmed" : "challenge_checked";
  await db`
    INSERT INTO easter_egg_completions(session_id, egg_id, completed_at, attempt_count, evidence_kind)
    VALUES (${sessionId}, ${eggId}, now(), 1, ${evidence})
    ON CONFLICT (session_id, egg_id) DO UPDATE SET completed_at = now(), evidence_kind = EXCLUDED.evidence_kind
    WHERE easter_egg_completions.completed_at <= now() - interval '30 days'
      OR easter_egg_completions.evidence_kind <> EXCLUDED.evidence_kind
  `;
}

export async function recordServerEgg(
  sessionId: string | null | undefined,
  eggId: "conversationalist" | "lets_connect"
) {
  if (!sessionId || !validVisitorId(sessionId)) return false;
  await saveEgg(sql, sessionId, eggId);
  return true;
}

export async function rewardSnapshot(sessionId: string) {
  const [rows, [state]] = await Promise.all([
    validCompletions(sql, sessionId),
    sql`SELECT route_categories, (
      SELECT MAX(created_at) FROM easter_egg_reward_claims
      WHERE session_id=${sessionId} AND created_at > now() - interval '30 days'
    ) AS claimed_at FROM easter_egg_reward_sessions WHERE session_id=${sessionId}`,
  ]);
  return {
    completions: rows.map((r) => ({ eggId: r.eggId, completedAt: new Date(r.completedAt).toISOString() })),
    claimedAt: state?.claimedAt?.toISOString() ?? null,
    routes: state?.routeCategories ?? [],
  };
}

export function pageTicket(route: Visit) {
  return production && !isChatHashSecretReady() ? undefined : ticket(`visit:${route}`);
}

export async function visitRewardRoute(sessionId: string, route: Visit, proof: string) {
  if (!verify(`visit:${route}`, proof, 7200)) throw Error("invalid_route");
  await sql.begin(async (transaction) => {
    const tx = transaction as unknown as typeof sql;
    const [state] = await tx`
      INSERT INTO easter_egg_reward_sessions(session_id, route_categories)
      VALUES (${sessionId}, ARRAY[${route}]::text[])
      ON CONFLICT (session_id) DO UPDATE SET route_categories =
        CASE WHEN ${route} = ANY(easter_egg_reward_sessions.route_categories)
          THEN easter_egg_reward_sessions.route_categories
          ELSE array_append(easter_egg_reward_sessions.route_categories, ${route}) END
      RETURNING route_categories
    `;
    if (EASTER_EGG_CONFIG.requiredRoutes.every((p) => state.routeCategories.includes(p))) {
      await saveEgg(tx, sessionId, "explorer");
    }
  });
}

export async function beginRewardTask(sessionId: string, eggId: EggId) {
  if (!Object.hasOwn(taskTime, eggId)) throw Error("invalid_task");
  const token = randomBytes(24).toString("base64url");
  let letters = "";
  if (eggId === "pet_trick") {
    const alphabet = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
    while (letters.length < 3) letters += alphabet.splice(randomInt(alphabet.length), 1)[0];
  }
  await sql`
    WITH active AS (
      INSERT INTO easter_egg_reward_sessions(session_id) VALUES (${sessionId}) ON CONFLICT DO NOTHING
    )
    INSERT INTO easter_egg_reward_challenges(session_id, token_hash, egg_id, answer_hash, started_at, expires_at)
    VALUES (${sessionId}, ${hash(token)}, ${eggId}, ${letters ? hash(letters) : null}, now(),
      now() + CASE WHEN ${eggId} = 'never_gonna' THEN interval '45 minutes' ELSE interval '5 minutes' END)
  `;
  return letters ? { token, letters } : { token };
}

export async function finishRewardTask(sessionId: string, eggId: EggId, token: string, answer?: string) {
  if (!Object.hasOwn(taskTime, eggId)) throw Error("invalid_task");
  await sql.begin(async (transaction) => {
    const tx = transaction as unknown as typeof sql;
    const [challenge] = await tx`
      SELECT id, answer_hash, extract(epoch FROM (now() - started_at)) * 1000 AS elapsed
      FROM easter_egg_reward_challenges
      WHERE session_id=${sessionId} AND egg_id=${eggId} AND token_hash=${hash(token)}
        AND expires_at > now() AND spent_at IS NULL FOR UPDATE
    `;
    if (!challenge) throw Error("stale_token");
    if (Number(challenge.elapsed) < taskTime[eggId as Task]) throw Error("too_fast");
    if (eggId === "pet_trick" && (!answer || hash(answer) !== challenge.answerHash))
      throw Error("wrong_answer");
    if (eggId === "power_user" && !AI_CONFIG.commands.some((c) => c.command === answer))
      throw Error("wrong_answer");
    if (answer !== undefined && eggId !== "pet_trick" && eggId !== "power_user") throw Error("wrong_answer");
    await tx`UPDATE easter_egg_reward_challenges SET spent_at = now() WHERE id = ${challenge.id}`;
    await saveEgg(tx, sessionId, eggId);
  });
}

export async function createRewardClaim(input: {
  sessionId: string;
  name: string;
  email: string;
  siteType: string | null;
  message: string | null;
  ip: string;
}) {
  return sql.begin(async (transaction) => {
    const tx = transaction as unknown as typeof sql;
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${input.sessionId}, 0))`;

    const [existing] = await tx`
      SELECT id, status FROM easter_egg_reward_claims
      WHERE session_id = ${input.sessionId} AND created_at > now() - interval '30 days'
      ORDER BY created_at DESC LIMIT 1
    `;
    if (existing) return { id: existing.id, status: existing.status, duplicate: true };

    const completions = await validCompletions(tx, input.sessionId);
    if (completions.length !== EGG_IDS.length) throw new Error("not_eligible");

    const windowMs = 30 * 24 * 60 * 60_000;
    const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
    const keyHash = createHash("sha256")
      .update(`reward-claim\0${hashIp(input.ip)}`)
      .digest("hex");
    const allowed = await tx`
      INSERT INTO chat_rate_limits (key_hash, window_started_at, request_count)
      VALUES (${keyHash}, ${windowStart}, 1)
      ON CONFLICT (key_hash, window_started_at)
      DO UPDATE SET request_count = chat_rate_limits.request_count + 1
      WHERE chat_rate_limits.request_count < 1
      RETURNING request_count
    `;
    if (!allowed.length) throw new Error("rate_limited");

    const times = completions.map((row) => new Date(row.completedAt).getTime());
    const stamps = completions.map((row) => ({
      eggId: row.eggId,
      completedAt: new Date(row.completedAt).toISOString(),
    }));
    const totalSeconds = Math.max(0, Math.round((Math.max(...times) - Math.min(...times)) / 1000));
    const [claim] = await tx`
      INSERT INTO easter_egg_reward_claims (
        session_id, name, email, site_type, message, ip_address,
        completion_timestamps, total_completion_time, status, approval_required
      ) VALUES (
        ${input.sessionId}, ${input.name}, ${input.email}, ${input.siteType}, ${input.message}, NULL,
        ${tx.json(stamps)}, ${totalSeconds}, 'pending', true
      )
      RETURNING id, status
    `;
    return { id: claim.id, status: claim.status, duplicate: false };
  });
}
