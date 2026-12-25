-- Easter Egg Completions
-- Tracks individual egg completions per session for analytics.
-- Primary progress tracking is client-side (localStorage).
-- This table is for analytics, admin dashboards, and reward claims.

CREATE TABLE IF NOT EXISTS public.easter_egg_completions (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id text NOT NULL,
  egg_id text NOT NULL CHECK (egg_id IN (
    'cool_shades', 'rabbit_hole', 'never_gonna',
    'explorer', 'conversationalist', 'power_user', 'lets_connect'
  )),
  completed_at timestamptz DEFAULT now(),
  attempt_count int DEFAULT 1,

  -- Visitor info (collected at completion time)
  ip_address text,
  user_agent text,
  browser text,
  os text,
  device_type text,
  referrer text,
  page_url text,

  UNIQUE(session_id, egg_id)
);

CREATE INDEX IF NOT EXISTS idx_ee_completions_session ON public.easter_egg_completions(session_id);
CREATE INDEX IF NOT EXISTS idx_ee_completions_egg ON public.easter_egg_completions(egg_id);
CREATE INDEX IF NOT EXISTS idx_ee_completions_date ON public.easter_egg_completions(completed_at DESC);

-- Easter Egg Reward Claims
-- When someone completes all 7 and submits the reward form.
CREATE TABLE IF NOT EXISTS public.easter_egg_reward_claims (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id text NOT NULL,

  -- Contact info (from reward form)
  name text NOT NULL,
  email text NOT NULL,
  site_type text,
  message text,

  -- Verification data
  ip_address text,
  completion_timestamps jsonb,
  total_completion_time int, -- seconds from first to last egg

  -- Admin workflow
  status text DEFAULT 'pending' CHECK (status IN (
    'pending', 'verified', 'in_progress', 'completed', 'rejected', 'expired'
  )),
  admin_notes text,

  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ee_claims_status ON public.easter_egg_reward_claims(status);
CREATE INDEX IF NOT EXISTS idx_ee_claims_email ON public.easter_egg_reward_claims(email);
CREATE INDEX IF NOT EXISTS idx_ee_claims_session ON public.easter_egg_reward_claims(session_id);

-- Easter Egg Analytics View (for dashboard)
CREATE OR REPLACE VIEW public.easter_egg_stats AS
SELECT
  egg_id,
  COUNT(*) as total_completions,
  COUNT(DISTINCT session_id) as unique_completers,
  MIN(completed_at) as first_completed,
  MAX(completed_at) as last_completed,
  AVG(attempt_count) as avg_attempts
FROM public.easter_egg_completions
GROUP BY egg_id;

-- Full completers view
CREATE OR REPLACE VIEW public.easter_egg_full_completers AS
SELECT
  session_id,
  COUNT(*) as eggs_completed,
  MIN(completed_at) as first_egg_at,
  MAX(completed_at) as last_egg_at,
  EXTRACT(EPOCH FROM (MAX(completed_at) - MIN(completed_at)))::int as total_seconds,
  array_agg(egg_id ORDER BY completed_at) as completion_order
FROM public.easter_egg_completions
GROUP BY session_id
HAVING COUNT(*) = 7;
