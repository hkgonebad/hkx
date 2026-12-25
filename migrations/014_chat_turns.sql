-- Stable IDs let a retry reuse the same user and assistant rows.
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS turn_id text;
ALTER TABLE public.chat_sessions ADD COLUMN IF NOT EXISTS active_request uuid;
ALTER TABLE public.chat_sessions ADD COLUMN IF NOT EXISTS request_started_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_messages_turn_role
  ON public.chat_messages(chat_session_id, turn_id, role)
  WHERE turn_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_chat_messages_history
  ON public.chat_messages(chat_session_id, created_at DESC, id DESC);
