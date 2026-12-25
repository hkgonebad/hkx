-- Emergency recovery for the current text chat route only.
-- Owner approval is required before this file is used in production.
-- Existing chat rows are preserved. Contact and reward migrations remain pending.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS public.chat_rate_limits (
  key_hash text NOT NULL,
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (key_hash, window_started_at)
);

ALTER TABLE public.chat_metrics
  ADD COLUMN IF NOT EXISTS request_id uuid,
  ADD COLUMN IF NOT EXISTS outcome text,
  ADD COLUMN IF NOT EXISTS error_code text;

ALTER TABLE public.chat_sessions
  ADD COLUMN IF NOT EXISTS notification_status text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_metrics_request
  ON public.chat_metrics(request_id) WHERE request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_sessions_conversation
  ON public.chat_sessions(session_id, conversation_id);

COMMIT;
