-- Replace legacy raw visitor identifiers with the same purpose-specific HMAC
-- format used by the app. The runner sets app.hash_secret transaction-locally.
DO $$
DECLARE
  secret text := nullif(current_setting('app.hash_secret', true), '');
  needs_hash boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.analytics_events
    WHERE (ip_address IS NOT NULL AND ip_address <> '')
       OR (user_agent IS NOT NULL AND user_agent <> '')
    UNION ALL
    SELECT 1 FROM public.chat_sessions
    WHERE (ip_address IS NOT NULL AND ip_address <> '')
       OR (user_agent IS NOT NULL AND user_agent <> '')
    UNION ALL
    SELECT 1 FROM public.chat_metrics
    WHERE ip_address IS NOT NULL AND ip_address <> ''
    UNION ALL
    SELECT 1 FROM public.easter_egg_completions
    WHERE (ip_address IS NOT NULL AND ip_address <> '')
       OR (user_agent IS NOT NULL AND user_agent <> '')
    UNION ALL
    SELECT 1 FROM public.easter_egg_reward_claims
    WHERE ip_address IS NOT NULL AND ip_address <> ''
  ) INTO needs_hash;

  IF needs_hash AND octet_length(coalesce(secret, '')) < 32 THEN
    RAISE EXCEPTION 'CHAT_HASH_SECRET must be at least 32 bytes to hash legacy visitor identifiers';
  END IF;
END $$;

UPDATE public.analytics_events
SET ip_address = encode(hmac(convert_to('ip', 'UTF8') || decode('00', 'hex') || convert_to(ip_address, 'UTF8'), convert_to(current_setting('app.hash_secret'), 'UTF8'), 'sha256'), 'hex')
WHERE ip_address IS NOT NULL AND ip_address <> '';
UPDATE public.analytics_events
SET user_agent = encode(hmac(convert_to('ua', 'UTF8') || decode('00', 'hex') || convert_to(user_agent, 'UTF8'), convert_to(current_setting('app.hash_secret'), 'UTF8'), 'sha256'), 'hex')
WHERE user_agent IS NOT NULL AND user_agent <> '';

UPDATE public.chat_sessions
SET ip_address = encode(hmac(convert_to('ip', 'UTF8') || decode('00', 'hex') || convert_to(ip_address, 'UTF8'), convert_to(current_setting('app.hash_secret'), 'UTF8'), 'sha256'), 'hex')
WHERE ip_address IS NOT NULL AND ip_address <> '';
UPDATE public.chat_sessions
SET user_agent = encode(hmac(convert_to('ua', 'UTF8') || decode('00', 'hex') || convert_to(user_agent, 'UTF8'), convert_to(current_setting('app.hash_secret'), 'UTF8'), 'sha256'), 'hex')
WHERE user_agent IS NOT NULL AND user_agent <> '';

UPDATE public.chat_metrics
SET ip_address = encode(hmac(convert_to('ip', 'UTF8') || decode('00', 'hex') || convert_to(ip_address, 'UTF8'), convert_to(current_setting('app.hash_secret'), 'UTF8'), 'sha256'), 'hex')
WHERE ip_address IS NOT NULL AND ip_address <> '';

UPDATE public.easter_egg_completions
SET ip_address = encode(hmac(convert_to('ip', 'UTF8') || decode('00', 'hex') || convert_to(ip_address, 'UTF8'), convert_to(current_setting('app.hash_secret'), 'UTF8'), 'sha256'), 'hex')
WHERE ip_address IS NOT NULL AND ip_address <> '';
UPDATE public.easter_egg_completions
SET user_agent = encode(hmac(convert_to('ua', 'UTF8') || decode('00', 'hex') || convert_to(user_agent, 'UTF8'), convert_to(current_setting('app.hash_secret'), 'UTF8'), 'sha256'), 'hex')
WHERE user_agent IS NOT NULL AND user_agent <> '';

UPDATE public.easter_egg_reward_claims
SET ip_address = encode(hmac(convert_to('ip', 'UTF8') || decode('00', 'hex') || convert_to(ip_address, 'UTF8'), convert_to(current_setting('app.hash_secret'), 'UTF8'), 'sha256'), 'hex')
WHERE ip_address IS NOT NULL AND ip_address <> '';
