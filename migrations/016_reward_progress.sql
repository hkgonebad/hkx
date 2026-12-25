-- Keep old completion rows for audit. New progress is tied to a hashed cookie ID.
ALTER TABLE public.easter_egg_completions DROP CONSTRAINT IF EXISTS easter_egg_completions_egg_id_check;
ALTER TABLE public.easter_egg_completions ADD CONSTRAINT easter_egg_completions_egg_id_check
  CHECK (egg_id IN ('cool_shades','rabbit_hole','never_gonna','explorer','conversationalist','power_user','lets_connect','pet_trick','pet_toss'));
ALTER TABLE public.easter_egg_completions DROP CONSTRAINT IF EXISTS easter_egg_completions_evidence_kind_check;
ALTER TABLE public.easter_egg_completions ADD CONSTRAINT easter_egg_completions_evidence_kind_check
  CHECK (evidence_kind IN ('legacy_unverified','client_reported','server_confirmed','challenge_checked'));
CREATE TABLE IF NOT EXISTS public.easter_egg_reward_sessions (
  session_id text PRIMARY KEY,
  route_categories text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.easter_egg_reward_challenges (
  id bigserial PRIMARY KEY,
  session_id text NOT NULL REFERENCES public.easter_egg_reward_sessions(session_id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  egg_id text NOT NULL CHECK (egg_id IN ('cool_shades','rabbit_hole','never_gonna','pet_trick','pet_toss','power_user')),
  answer_hash text,
  started_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  spent_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_ee_challenges_session ON public.easter_egg_reward_challenges(session_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_ee_challenges_expiry ON public.easter_egg_reward_challenges(expires_at);
CREATE INDEX IF NOT EXISTS idx_ee_sessions_expiry ON public.easter_egg_reward_sessions(created_at);
CREATE OR REPLACE VIEW public.easter_egg_full_completers AS
SELECT session_id, COUNT(DISTINCT egg_id) AS eggs_completed, MIN(completed_at) AS first_egg_at,
 MAX(completed_at) AS last_egg_at,
 EXTRACT(EPOCH FROM (MAX(completed_at)-MIN(completed_at)))::int AS total_seconds,
 array_agg(egg_id ORDER BY completed_at) AS completion_order
FROM public.easter_egg_completions
WHERE completed_at > now()-interval '30 days'
  AND ((egg_id IN ('conversationalist','lets_connect') AND evidence_kind='server_confirmed')
    OR (egg_id NOT IN ('conversationalist','lets_connect') AND evidence_kind='challenge_checked'))
GROUP BY session_id HAVING COUNT(DISTINCT egg_id)=9;
