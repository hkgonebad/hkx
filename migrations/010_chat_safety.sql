-- Shared rate limits, contact drafts, truthful email status, and retention.

CREATE TABLE IF NOT EXISTS public.chat_rate_limits (
  key_hash text NOT NULL,
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (key_hash, window_started_at)
);

ALTER TABLE public.skills ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
DROP TRIGGER IF EXISTS update_skills_updated_at ON public.skills;
CREATE TRIGGER update_skills_updated_at
  BEFORE UPDATE ON public.skills
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.contact_submissions
  ADD COLUMN IF NOT EXISTS draft_id uuid,
  ADD COLUMN IF NOT EXISTS notification_status text NOT NULL DEFAULT 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_submissions_draft
  ON public.contact_submissions(draft_id);
ALTER TABLE public.contact_submissions
  DROP CONSTRAINT IF EXISTS contact_submissions_notification_status_check;
ALTER TABLE public.contact_submissions
  ADD CONSTRAINT contact_submissions_notification_status_check
  CHECK (notification_status IN ('pending', 'queued', 'sending', 'retrying', 'accepted', 'failed', 'disabled'));

CREATE TABLE IF NOT EXISTS public.contact_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  message text NOT NULL,
  referrer text,
  conversation_id text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contact_drafts_expires ON public.contact_drafts(expires_at);

ALTER TABLE public.chat_sessions ADD COLUMN IF NOT EXISTS notification_status text;
CREATE INDEX IF NOT EXISTS idx_chat_sessions_conversation
  ON public.chat_sessions(session_id, conversation_id);

CREATE TABLE IF NOT EXISTS public.contact_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL UNIQUE REFERENCES public.contact_submissions(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'retrying', 'accepted', 'failed', 'disabled')),
  attempt_count integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contact_notifications_due
  ON public.contact_notifications(next_attempt_at) WHERE status IN ('queued', 'retrying', 'sending');

ALTER TABLE public.chat_metrics
  ADD COLUMN IF NOT EXISTS request_id uuid,
  ADD COLUMN IF NOT EXISTS outcome text,
  ADD COLUMN IF NOT EXISTS error_code text;
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_metrics_request
  ON public.chat_metrics(request_id) WHERE request_id IS NOT NULL;

ALTER TABLE public.chat_abuse_log DROP CONSTRAINT IF EXISTS chat_abuse_log_reason_check;
ALTER TABLE public.chat_abuse_log ADD CONSTRAINT chat_abuse_log_reason_check CHECK (reason IN (
  'cors_origin', 'body_too_large', 'rate_limited', 'injection_blocked',
  'moderation_flagged', 'moderation_unavailable', 'retrieval_error',
  'generation_error', 'contact_spam', 'contact_draft', 'invalid_input'
));
