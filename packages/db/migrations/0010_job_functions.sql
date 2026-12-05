-- Job queue operations. The app role has no grants on `job` itself.
-- Retry policy lives in the app (src/jobs.ts); these just move state safely.

REVOKE ALL ON job FROM gymcrm_app;
--> statement-breakpoint
-- Enqueue for the current gym (app.tenant_id, may be empty for system jobs).
-- Same idempotency key twice = one job; returns the existing id.
CREATE OR REPLACE FUNCTION app_job_enqueue(p_kind text, p_payload_enc text, p_run_at timestamptz, p_key text, p_max_attempts integer)
RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_id bigint;
BEGIN
  IF p_kind !~ '^[a-z_]+\.[a-z_]+$' THEN RAISE EXCEPTION 'invalid_kind' USING ERRCODE = '22023'; END IF;
  IF octet_length(p_payload_enc) > 262144 THEN RAISE EXCEPTION 'payload_too_large' USING ERRCODE = '22023'; END IF;
  IF p_max_attempts NOT BETWEEN 1 AND 25 THEN RAISE EXCEPTION 'invalid_max_attempts' USING ERRCODE = '22023'; END IF;
  INSERT INTO job (tenant_id, kind, payload_enc, run_at, idempotency_key, max_attempts)
  VALUES (app_tenant(), p_kind, p_payload_enc, coalesce(p_run_at, now()), p_key, p_max_attempts)
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN SELECT id INTO v_id FROM job WHERE idempotency_key = p_key; END IF;
  RETURN v_id;
END $$;
--> statement-breakpoint
-- Claim up to p_limit ready jobs for p_lease_seconds. Jobs whose worker died
-- (lease ran out) are picked up again, or marked dead if out of attempts.
CREATE OR REPLACE FUNCTION app_job_claim(p_limit integer, p_lease_seconds integer)
RETURNS TABLE (id bigint, tenant_id uuid, kind text, payload_enc text, attempts integer, max_attempts integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE job j SET status = 'dead', finished_at = now(), last_error = left(coalesce(j.last_error || ' / ', '') || 'lease expired on last attempt', 2000)
   WHERE j.status = 'running' AND j.locked_until < now() AND j.attempts >= j.max_attempts;
  RETURN QUERY
  UPDATE job j SET status = 'running', attempts = j.attempts + 1, locked_until = now() + make_interval(secs => p_lease_seconds)
   WHERE j.id IN (
     SELECT c.id FROM job c
      WHERE (c.status = 'queued' AND c.run_at <= now()) OR (c.status = 'running' AND c.locked_until < now())
      ORDER BY c.run_at
      LIMIT least(greatest(p_limit, 1), 100)
      FOR UPDATE SKIP LOCKED)
  RETURNING j.id, j.tenant_id, j.kind, j.payload_enc, j.attempts, j.max_attempts;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_job_complete(p_id bigint) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE job SET status = 'done', finished_at = now(), locked_until = NULL WHERE id = p_id AND status = 'running'
$$;
--> statement-breakpoint
-- Record a failure: back to the queue after p_retry_in_seconds, or dead when
-- out of attempts (or p_retry_in_seconds is null: a permanent failure).
CREATE OR REPLACE FUNCTION app_job_fail(p_id bigint, p_error text, p_retry_in_seconds integer)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_status text;
BEGIN
  UPDATE job SET
    status = CASE WHEN p_retry_in_seconds IS NULL OR attempts >= max_attempts THEN 'dead' ELSE 'queued' END,
    run_at = now() + make_interval(secs => coalesce(p_retry_in_seconds, 0)),
    finished_at = CASE WHEN p_retry_in_seconds IS NULL OR attempts >= max_attempts THEN now() END,
    locked_until = NULL,
    last_error = left(p_error, 2000)
  WHERE id = p_id AND status = 'running'
  RETURNING status INTO v_status;
  RETURN v_status;
END $$;
--> statement-breakpoint
-- Housekeeping: finished jobs go after a week (their payloads included), dead
-- ones after 30 days. Also clears expired rate-limit counters.
CREATE OR REPLACE FUNCTION app_job_prune() RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n integer;
BEGIN
  DELETE FROM job WHERE (status = 'done' AND finished_at < now() - interval '7 days')
                     OR (status = 'dead' AND finished_at < now() - interval '30 days');
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM app_rate_limit_prune();
  RETURN n;
END $$;
--> statement-breakpoint
-- Queue health for monitoring: counts by status and the oldest ready job's wait.
CREATE OR REPLACE FUNCTION app_job_stats()
RETURNS TABLE (queued integer, running integer, dead integer, oldest_ready_seconds integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT count(*) FILTER (WHERE status = 'queued')::integer,
         count(*) FILTER (WHERE status = 'running')::integer,
         count(*) FILTER (WHERE status = 'dead')::integer,
         coalesce(extract(epoch FROM now() - min(run_at) FILTER (WHERE status = 'queued' AND run_at <= now())), 0)::integer
    FROM job
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_job_enqueue(text, text, timestamptz, text, integer), app_job_claim(integer, integer),
  app_job_complete(bigint), app_job_fail(bigint, text, integer), app_job_prune(), app_job_stats() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_job_enqueue(text, text, timestamptz, text, integer), app_job_claim(integer, integer),
  app_job_complete(bigint), app_job_fail(bigint, text, integer), app_job_prune(), app_job_stats() TO gymcrm_app;
