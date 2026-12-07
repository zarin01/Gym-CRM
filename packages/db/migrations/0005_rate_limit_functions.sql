-- Shared fixed-window rate limiter. One atomic upsert per hit, so concurrent
-- requests on different server instances can't all slip under the limit.
-- Keys are hashed by the app (no raw emails or IPs stored here).

CREATE OR REPLACE FUNCTION app_rate_limit_hit(p_key text, p_window_seconds integer, p_max integer)
RETURNS TABLE (allowed boolean, retry_after integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_count integer;
  v_expires timestamptz;
BEGIN
  IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'invalid_key' USING ERRCODE = '22023'; END IF;
  IF p_window_seconds NOT BETWEEN 1 AND 604800 OR p_max < 1 THEN RAISE EXCEPTION 'invalid_rule' USING ERRCODE = '22023'; END IF;

  INSERT INTO rate_limit AS r (key, count, window_start, expires_at)
  VALUES (p_key, 1, now(), now() + make_interval(secs => p_window_seconds))
  ON CONFLICT (key) DO UPDATE SET
    count        = CASE WHEN r.expires_at <= now() THEN 1 ELSE r.count + 1 END,
    window_start = CASE WHEN r.expires_at <= now() THEN now() ELSE r.window_start END,
    expires_at   = CASE WHEN r.expires_at <= now() THEN now() + make_interval(secs => p_window_seconds) ELSE r.expires_at END
  RETURNING r.count, r.expires_at INTO v_count, v_expires;

  allowed := v_count <= p_max;
  retry_after := CASE WHEN allowed THEN 0 ELSE greatest(1, ceil(extract(epoch FROM v_expires - now()))::integer) END;
  RETURN NEXT;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_rate_limit_prune() RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH d AS (DELETE FROM rate_limit WHERE expires_at < now() RETURNING 1) SELECT count(*)::integer FROM d
$$;
--> statement-breakpoint
REVOKE ALL ON rate_limit FROM gymcrm_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_rate_limit_hit(text, integer, integer), app_rate_limit_prune() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_rate_limit_hit(text, integer, integer), app_rate_limit_prune() TO gymcrm_app;
