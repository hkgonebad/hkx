-- Chat Abuse Log
-- Records blocked/flagged requests for admin visibility.
-- All PII is hashed — no raw IPs or user-agents stored.

CREATE TABLE IF NOT EXISTS public.chat_abuse_log (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id text,
  ip_hash text NOT NULL,
  ua_hash text,
  reason text NOT NULL CHECK (reason IN (
    'cors_origin', 'body_too_large', 'rate_limited',
    'injection_blocked', 'moderation_flagged',
    'contact_spam', 'invalid_input'
  )),
  detail text,                       -- e.g. flagged category or pattern name (never raw user input)
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_abuse_log_created ON public.chat_abuse_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_abuse_log_ip ON public.chat_abuse_log(ip_hash);
CREATE INDEX IF NOT EXISTS idx_abuse_log_reason ON public.chat_abuse_log(reason);
