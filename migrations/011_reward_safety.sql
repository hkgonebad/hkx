-- Reward reports are not proof. Keep client reports separate from server events.

ALTER TABLE public.easter_egg_completions
  ADD COLUMN IF NOT EXISTS evidence_kind text;
UPDATE public.easter_egg_completions
SET evidence_kind = 'legacy_unverified'
WHERE evidence_kind IS NULL;
UPDATE public.easter_egg_completions SET ip_address = NULL, user_agent = NULL;
ALTER TABLE public.easter_egg_completions
  ALTER COLUMN evidence_kind SET DEFAULT 'client_reported',
  ALTER COLUMN evidence_kind SET NOT NULL;
ALTER TABLE public.easter_egg_completions
  DROP CONSTRAINT IF EXISTS easter_egg_completions_evidence_kind_check;
ALTER TABLE public.easter_egg_completions
  ADD CONSTRAINT easter_egg_completions_evidence_kind_check
  CHECK (evidence_kind IN ('legacy_unverified', 'client_reported', 'server_confirmed'));

ALTER TABLE public.easter_egg_reward_claims
  ADD COLUMN IF NOT EXISTS approval_required boolean NOT NULL DEFAULT true;
UPDATE public.easter_egg_reward_claims SET ip_address = NULL;
CREATE INDEX IF NOT EXISTS idx_ee_claims_recent_session
  ON public.easter_egg_reward_claims(session_id, created_at DESC);

ALTER TABLE public.contact_drafts
  ADD COLUMN IF NOT EXISTS session_id text;

UPDATE public.chat_sessions SET notification_status = 'disabled' WHERE notification_status = 'pending';

CREATE INDEX IF NOT EXISTS idx_ee_completions_evidence_session
  ON public.easter_egg_completions(session_id, evidence_kind, egg_id);
