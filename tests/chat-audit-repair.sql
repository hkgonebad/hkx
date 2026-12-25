-- Owner approval is required before applying this repair in production.
-- Keeps existing chat, resume, and reward records; legacy reward evidence stays unverified.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS public.resume_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  active_key text,
  active_version uuid,
  initialized boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((active_key IS NULL) = (active_version IS NULL))
);

INSERT INTO public.resume_state (singleton) VALUES (true)
ON CONFLICT (singleton) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.resume_cleanup (
  object_key text PRIMARY KEY CHECK (object_key ~ '^resume/[^/]+\.pdf$'),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  retry_after timestamptz NOT NULL DEFAULT now(),
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.skills
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
DROP TRIGGER IF EXISTS update_skills_updated_at ON public.skills;
CREATE TRIGGER update_skills_updated_at
  BEFORE UPDATE ON public.skills
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.chat_abuse_log
  DROP CONSTRAINT IF EXISTS chat_abuse_log_reason_check;
ALTER TABLE public.chat_abuse_log
  ADD CONSTRAINT chat_abuse_log_reason_check CHECK (reason IN (
    'cors_origin', 'body_too_large', 'rate_limited', 'injection_blocked',
    'moderation_flagged', 'moderation_unavailable', 'retrieval_error',
    'generation_error', 'contact_spam', 'contact_draft', 'invalid_input'
  ));

-- Old rows remain legacy_unverified; client reports never become server proof.
ALTER TABLE public.easter_egg_completions
  ADD COLUMN IF NOT EXISTS evidence_kind text NOT NULL DEFAULT 'legacy_unverified';
ALTER TABLE public.easter_egg_completions
  ALTER COLUMN evidence_kind SET DEFAULT 'client_reported',
  ALTER COLUMN evidence_kind SET NOT NULL;
ALTER TABLE public.easter_egg_completions
  DROP CONSTRAINT IF EXISTS easter_egg_completions_evidence_kind_check;
ALTER TABLE public.easter_egg_completions
  ADD CONSTRAINT easter_egg_completions_evidence_kind_check
  CHECK (evidence_kind IN ('legacy_unverified', 'client_reported', 'server_confirmed'));
CREATE INDEX IF NOT EXISTS idx_ee_completions_evidence_session
  ON public.easter_egg_completions(session_id, evidence_kind, egg_id);

ALTER TABLE public.easter_egg_reward_claims
  ADD COLUMN IF NOT EXISTS approval_required boolean NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS idx_ee_claims_recent_session
  ON public.easter_egg_reward_claims(session_id, created_at DESC);

COMMIT;
