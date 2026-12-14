-- Self check-in kiosk (front iPad). The device has no login: every call
-- passes the SHA-256 of its cookie token, and each function resolves the gym
-- from it. Members only ever see first name, last initial and photo here.
SELECT app_audit_attach('kiosk_device');
--> statement-breakpoint
-- Resolve a kiosk token to its gym and scope this transaction to it, so
-- helpers that read app_tenant() work and the audit log names the device.
CREATE OR REPLACE FUNCTION app_kiosk_enter(p_hash text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_dev record;
BEGIN
  SELECT d.id, d.tenant_id INTO v_dev FROM kiosk_device d WHERE d.token_hash = p_hash AND d.revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'kiosk_unknown' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('app.tenant_id', v_dev.tenant_id::text, true);
  PERFORM set_config('app.user_id', 'kiosk:' || v_dev.id::text, true);
  RETURN v_dev.tenant_id;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_kiosk_info(p_hash text)
RETURNS TABLE (device_id uuid, device_name text, gym_name text, timezone text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_tenant uuid;
BEGIN
  -- Unknown or revoked token: no row (the page then shows "not set up").
  IF NOT EXISTS (SELECT 1 FROM kiosk_device d WHERE d.token_hash = p_hash AND d.revoked_at IS NULL) THEN RETURN; END IF;
  v_tenant := app_kiosk_enter(p_hash);
  -- At most one write a minute per device.
  UPDATE kiosk_device SET last_seen_at = now()
   WHERE token_hash = p_hash AND (last_seen_at IS NULL OR last_seen_at < now() - interval '1 minute');
  RETURN QUERY
    SELECT d.id, d.name, t.name, t.timezone
    FROM kiosk_device d JOIN tenant t ON t.id = d.tenant_id
    WHERE d.token_hash = p_hash AND t.id = v_tenant;
END $$;
--> statement-breakpoint
-- Classes from those running now through the rest of the next 12 hours.
-- open = inside the check-in window (an hour before start until it ends).
CREATE OR REPLACE FUNCTION app_kiosk_sessions(p_hash text)
RETURNS TABLE (session_id uuid, starts_at timestamptz, duration_min integer, name text, coach_id uuid, coach_name text, coach_photo text, booked integer, checked_in integer, open boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_tenant uuid := app_kiosk_enter(p_hash);
BEGIN
  RETURN QUERY
    SELECT s.id, s.starts_at, s.duration_min, ct.name,
           c.id, CASE WHEN c.id IS NULL THEN NULL ELSE c.first_name || ' ' || left(c.last_name, 1) || '.' END, c.photo_url,
           (SELECT count(*)::int FROM booking b WHERE b.session_id = s.id AND b.status IN ('booked', 'attended')),
           (SELECT count(*)::int FROM attendance a WHERE a.session_id = s.id),
           now() >= s.starts_at - interval '60 minutes'
    FROM class_session s
    JOIN class_type ct ON ct.id = s.class_type_id
    LEFT JOIN person c ON c.id = s.coach_person_id AND c.erased_at IS NULL
    WHERE s.tenant_id = v_tenant AND s.status <> 'cancelled'
      AND s.starts_at + make_interval(mins => s.duration_min) > now()
      AND s.starts_at < now() + interval '12 hours'
    ORDER BY s.starts_at, ct.name
    LIMIT 12;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_kiosk_roster(p_hash text, p_session uuid)
RETURNS TABLE (person_id uuid, display_name text, photo_url text, checked_in boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_tenant uuid := app_kiosk_enter(p_hash);
BEGIN
  RETURN QUERY
    SELECT p.id, p.first_name || ' ' || left(p.last_name, 1) || '.', p.photo_url, b.status = 'attended'
    FROM booking b
    JOIN class_session s ON s.id = b.session_id AND s.tenant_id = v_tenant
    JOIN person p ON p.id = b.person_id AND p.erased_at IS NULL
    WHERE b.session_id = p_session AND b.status IN ('booked', 'attended')
    ORDER BY p.first_name, p.last_name
    LIMIT 200;
END $$;
--> statement-breakpoint
-- Members and trials whose first or last name starts with the text typed.
CREATE OR REPLACE FUNCTION app_kiosk_search(p_hash text, p_query text)
RETURNS TABLE (person_id uuid, display_name text, photo_url text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_tenant uuid := app_kiosk_enter(p_hash);
  v_q text := lower(trim(coalesce(p_query, '')));
BEGIN
  IF length(v_q) < 2 THEN RETURN; END IF;
  v_q := replace(replace(replace(left(v_q, 40), '\', '\\'), '%', '\%'), '_', '\_');
  RETURN QUERY
    SELECT p.id, p.first_name || ' ' || left(p.last_name, 1) || '.', p.photo_url
    FROM person p
    WHERE p.tenant_id = v_tenant AND p.erased_at IS NULL AND p.lifecycle_stage IN ('member', 'trial')
      AND (lower(p.first_name) LIKE v_q || '%' OR lower(p.last_name) LIKE v_q || '%' OR lower(p.first_name || ' ' || p.last_name) LIKE v_q || '%')
    ORDER BY p.first_name, p.last_name
    LIMIT 12;
END $$;
--> statement-breakpoint
-- Check in from the kiosk. Books first when there's room and the rank allows.
-- Returns 'checked_in' or 'already'.
CREATE OR REPLACE FUNCTION app_kiosk_check_in(p_hash text, p_session uuid, p_person uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_tenant uuid := app_kiosk_enter(p_hash);
  v_sess record;
  v_status booking_status;
  v_taken integer;
BEGIN
  SELECT s.starts_at, s.duration_min, s.status, s.class_type_id, ct.capacity INTO v_sess
    FROM class_session s JOIN class_type ct ON ct.id = s.class_type_id
   WHERE s.id = p_session AND s.tenant_id = v_tenant
   FOR UPDATE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_sess.status = 'cancelled' THEN RAISE EXCEPTION 'session_closed' USING ERRCODE = '22023'; END IF;
  IF now() < v_sess.starts_at - interval '60 minutes' THEN RAISE EXCEPTION 'too_early' USING ERRCODE = '22023'; END IF;
  IF now() > v_sess.starts_at + make_interval(mins => v_sess.duration_min) THEN RAISE EXCEPTION 'session_over' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM person p WHERE p.id = p_person AND p.tenant_id = v_tenant AND p.erased_at IS NULL AND p.lifecycle_stage IN ('member', 'trial')) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT b.status INTO v_status FROM booking b WHERE b.session_id = p_session AND b.person_id = p_person;
  IF v_status = 'attended' THEN RETURN 'already'; END IF;
  IF v_status IS DISTINCT FROM 'booked' THEN
    IF NOT app_meets_min_rank(v_sess.class_type_id, p_person) THEN RAISE EXCEPTION 'rank_required' USING ERRCODE = '22023'; END IF;
    SELECT count(*) INTO v_taken FROM booking b WHERE b.session_id = p_session AND b.status IN ('booked', 'attended');
    IF v_sess.capacity IS NOT NULL AND v_taken >= v_sess.capacity THEN RAISE EXCEPTION 'session_full' USING ERRCODE = '22023'; END IF;
  END IF;

  INSERT INTO booking (id, tenant_id, session_id, person_id, status)
  VALUES (gen_random_uuid(), v_tenant, p_session, p_person, 'attended')
  ON CONFLICT (session_id, person_id) DO UPDATE SET status = 'attended', updated_at = now();
  INSERT INTO attendance (id, tenant_id, session_id, person_id, method)
  VALUES (gen_random_uuid(), v_tenant, p_session, p_person, 'kiosk')
  ON CONFLICT (session_id, person_id) DO NOTHING;
  RETURN 'checked_in';
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_kiosk_enter(text), app_kiosk_info(text), app_kiosk_sessions(text), app_kiosk_roster(text, uuid),
  app_kiosk_search(text, text), app_kiosk_check_in(text, uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_kiosk_info(text), app_kiosk_sessions(text), app_kiosk_roster(text, uuid),
  app_kiosk_search(text, text), app_kiosk_check_in(text, uuid, uuid) TO gymcrm_app;
