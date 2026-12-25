-- Chat Sessions & Analytics Migration
-- Stores server-side chat history + per-request metrics for admin visibility
-- Run: psql $DATABASE_URL < migrations/006_chat_sessions.sql

-- ============================================================
-- CHAT SESSIONS (conversation-level metadata)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.chat_sessions (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id text NOT NULL,           -- browser session ID
  conversation_id text,               -- client-side conversation ID
  title text,                         -- auto-generated title
  ip_address text,
  user_agent text,
  device_type text,
  browser text,
  os text,
  referrer text,                      -- page that launched the chat
  context text,                       -- experience context if any
  message_count int DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_sessions_session ON public.chat_sessions(session_id);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_created ON public.chat_sessions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_ip ON public.chat_sessions(ip_address);

-- ============================================================
-- CHAT MESSAGES (individual messages in a session)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  chat_session_id uuid REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON public.chat_messages(chat_session_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_created ON public.chat_messages(created_at DESC);

-- ============================================================
-- CHAT API METRICS (per-request performance & cost tracking)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.chat_metrics (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  chat_session_id uuid REFERENCES public.chat_sessions(id) ON DELETE SET NULL,
  session_id text,                    -- browser session ID (redundant for fast queries)
  model text NOT NULL,                -- e.g. 'deepseek-chat', 'gpt-4o-mini'
  provider text,                      -- 'deepseek' or 'openai'
  prompt_tokens int,
  completion_tokens int,
  total_tokens int,
  response_time_ms int,               -- wall-clock time from request to last byte
  rag_matches int DEFAULT 0,          -- number of RAG context matches used
  rag_strategy text,                  -- 'scoped', 'type-fallback', 'global', etc.
  was_injection_blocked boolean DEFAULT false,
  was_rate_limited boolean DEFAULT false,
  error text,                         -- null if success
  ip_address text,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_metrics_created ON public.chat_metrics(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_metrics_model ON public.chat_metrics(model);
CREATE INDEX IF NOT EXISTS idx_chat_metrics_session ON public.chat_metrics(session_id);

-- ============================================================
-- AUTO-UPDATE TRIGGERS
-- ============================================================
CREATE TRIGGER update_chat_sessions_updated_at
  BEFORE UPDATE ON public.chat_sessions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
