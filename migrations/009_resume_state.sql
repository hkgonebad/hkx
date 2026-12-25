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
