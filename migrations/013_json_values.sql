-- Convert JSON strings written by old postgres.js callers when they contain
-- the expected JSON shape. Keep malformed or unexpected values untouched.

CREATE FUNCTION public.portfolio_m013_try_parse_jsonb(value text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  RETURN value::jsonb;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

WITH parsed AS (
  SELECT id, public.portfolio_m013_try_parse_jsonb(metadata #>> '{}') AS value
  FROM public.knowledge_base
  WHERE jsonb_typeof(metadata) = 'string'
)
UPDATE public.knowledge_base AS item
SET metadata = parsed.value
FROM parsed
WHERE item.id = parsed.id AND jsonb_typeof(parsed.value) = 'object';

WITH parsed AS (
  SELECT id, public.portfolio_m013_try_parse_jsonb(event_data #>> '{}') AS value
  FROM public.analytics_events
  WHERE jsonb_typeof(event_data) = 'string'
)
UPDATE public.analytics_events AS item
SET event_data = parsed.value
FROM parsed
WHERE item.id = parsed.id AND jsonb_typeof(parsed.value) = 'object';

WITH parsed AS (
  SELECT id, public.portfolio_m013_try_parse_jsonb(completion_timestamps #>> '{}') AS value
  FROM public.easter_egg_reward_claims
  WHERE jsonb_typeof(completion_timestamps) = 'string'
)
UPDATE public.easter_egg_reward_claims AS item
SET completion_timestamps = parsed.value
FROM parsed
WHERE item.id = parsed.id AND jsonb_typeof(parsed.value) = 'array';

DROP FUNCTION public.portfolio_m013_try_parse_jsonb(text);
