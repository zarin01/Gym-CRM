-- Booking, check-in and schedule stats for the member app.
--
-- Members can only see their own bookings (RLS), so they can't count how full
-- a class is, and two people booking the last spot at once must not both get
-- it. These functions do that work with a row lock, check the caller may act
-- for the person (themselves, their kids, or staff), and always write the
-- current gym's tenant_id. They raise short codes the app maps to messages.

SELECT app_audit_attach('benchmark');
--> statement-breakpoint
SELECT app_audit_attach('benchmark_result');
--> statement-breakpoint
-- May the caller act for this person at the current gym?
CREATE OR REPLACE FUNCTION app_can_act_for(p_person uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT app_in_tenant() AND (
    p_person = ANY (app_my_person_ids())
    OR app_has_role(array['owner','admin','front_desk','coach']))
$$;
--> statement-breakpoint
-- How full each session is, plus the lead coach's display name.
-- Only counts, never who booked.
CREATE OR REPLACE FUNCTION app_session_stats(p_ids uuid[])
RETURNS TABLE (session_id uuid, taken integer, waitlisted integer, coach_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT app_in_tenant() THEN RETURN; END IF;
  RETURN QUERY
    SELECT s.id,
           (SELECT count(*)::int FROM booking b WHERE b.session_id = s.id AND b.status IN ('booked','attended')),
           (SELECT count(*)::int FROM booking b WHERE b.session_id = s.id AND b.status = 'waitlisted'),
           (SELECT p.first_name || coalesce(' ' || left(p.last_name, 1) || '.', '') FROM person p WHERE p.id = s.coach_person_id)
    FROM class_session s
    WHERE s.tenant_id = app_tenant() AND s.id = ANY (p_ids[1:500]);
END $$;
--> statement-breakpoint
-- Sortable level of a rank: main rank order * 100 + stripe order.
CREATE OR REPLACE FUNCTION app_rank_level(p_rank uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN r.parent_rank_id IS NULL THEN r."order" * 100
              ELSE (SELECT pr."order" FROM rank pr WHERE pr.id = r.parent_rank_id) * 100 + r."order" END
  FROM rank r WHERE r.id = p_rank AND r.tenant_id = app_tenant()
$$;
--> statement-breakpoint
-- Does the person meet the class's minimum rank? True when there is none.
CREATE OR REPLACE FUNCTION app_meets_min_rank(p_class_type uuid, p_person uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT ct.min_rank_id IS NULL OR EXISTS (
    SELECT 1 FROM member_rank mr JOIN rank minr ON minr.id = ct.min_rank_id
     WHERE mr.person_id = p_person AND mr.track_id = minr.track_id AND mr.tenant_id = app_tenant()
       AND app_rank_level(mr.current_rank_id) >= app_rank_level(ct.min_rank_id))
  FROM class_type ct WHERE ct.id = p_class_type AND ct.tenant_id = app_tenant()
$$;
--> statement-breakpoint
-- Who's coming. Members see first name + last initial and rank colour; kids
-- (under 18) are only named to staff and their own family, everyone else just
-- sees that a kid is booked. A gym can switch the roster off for members
-- (settings.features.roster = false).
CREATE OR REPLACE FUNCTION app_session_roster(p_session uuid)
RETURNS TABLE (display_name text, initials text, is_mine boolean, is_minor boolean, status booking_status, rank_name text, rank_color text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_staff boolean := app_has_role(array['owner','admin','front_desk','coach']);
  v_mine uuid[] := app_my_person_ids();
BEGIN
  IF NOT app_in_tenant() THEN RETURN; END IF;
  IF NOT v_staff AND EXISTS (SELECT 1 FROM tenant t WHERE t.id = app_tenant() AND t.settings #>> '{features,roster}' = 'false') THEN RETURN; END IF;
  RETURN QUERY
    SELECT CASE WHEN v_staff OR p.id = ANY (v_mine) THEN p.first_name || ' ' || p.last_name
                WHEN p.dob > current_date - interval '18 years' THEN NULL
                ELSE p.first_name || ' ' || left(p.last_name, 1) || '.' END,
           CASE WHEN NOT v_staff AND NOT (p.id = ANY (v_mine)) AND p.dob > current_date - interval '18 years' THEN NULL
                ELSE upper(left(p.first_name, 1) || left(p.last_name, 1)) END,
           p.id = ANY (v_mine),
           coalesce(p.dob > current_date - interval '18 years', false),
           b.status,
           main.name,
           main.color
    FROM booking b
    JOIN class_session s ON s.id = b.session_id AND s.tenant_id = app_tenant()
    JOIN class_type ct ON ct.id = s.class_type_id
    JOIN person p ON p.id = b.person_id AND p.erased_at IS NULL
    LEFT JOIN LATERAL (
      SELECT coalesce(pr.name, r.name) AS name, coalesce(r.color, pr.color) AS color
        FROM member_rank mr JOIN rank r ON r.id = mr.current_rank_id
        LEFT JOIN rank pr ON pr.id = r.parent_rank_id
        JOIN rank_track tr ON tr.id = mr.track_id
       WHERE mr.person_id = p.id AND (ct.program_id IS NULL OR tr.program_id = ct.program_id OR tr.program_id IS NULL)
       ORDER BY tr.program_id IS NULL LIMIT 1) main ON true
    WHERE b.session_id = p_session AND b.status IN ('booked', 'attended', 'waitlisted')
    ORDER BY b.status = 'waitlisted', p.id = ANY (v_mine) DESC, b.created_at
    LIMIT 200;
END $$;
--> statement-breakpoint
-- Book a spot, or join the waitlist when the class is full. Idempotent:
-- booking again returns the current status. Returns 'booked' or 'waitlisted'.
CREATE OR REPLACE FUNCTION app_book(p_session uuid, p_person uuid) RETURNS booking_status
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_sess record;
  v_existing booking_status;
  v_taken integer;
  v_status booking_status;
BEGIN
  IF NOT app_can_act_for(p_person) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM person WHERE id = p_person AND tenant_id = app_tenant() AND erased_at IS NULL) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  -- Lock the session so concurrent bookings for it queue up here.
  SELECT s.id, s.starts_at, s.duration_min, s.status, s.class_type_id, ct.capacity INTO v_sess
    FROM class_session s JOIN class_type ct ON ct.id = s.class_type_id
   WHERE s.id = p_session AND s.tenant_id = app_tenant()
   FOR UPDATE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_sess.status <> 'scheduled' THEN RAISE EXCEPTION 'session_closed' USING ERRCODE = '22023'; END IF;
  IF v_sess.starts_at + make_interval(mins => v_sess.duration_min) < now() THEN RAISE EXCEPTION 'session_over' USING ERRCODE = '22023'; END IF;

  SELECT status INTO v_existing FROM booking WHERE session_id = p_session AND person_id = p_person;
  IF v_existing IN ('booked', 'waitlisted', 'attended') THEN RETURN v_existing; END IF;
  IF NOT app_has_role(array['owner','admin','front_desk','coach']) AND NOT app_meets_min_rank(v_sess.class_type_id, p_person) THEN
    RAISE EXCEPTION 'rank_required' USING ERRCODE = '22023';
  END IF;

  SELECT count(*) INTO v_taken FROM booking WHERE session_id = p_session AND status IN ('booked', 'attended');
  v_status := CASE WHEN v_sess.capacity IS NULL OR v_taken < v_sess.capacity THEN 'booked' ELSE 'waitlisted' END;

  INSERT INTO booking (id, tenant_id, session_id, person_id, status)
  VALUES (gen_random_uuid(), app_tenant(), p_session, p_person, v_status)
  ON CONFLICT (session_id, person_id) DO UPDATE SET status = excluded.status, updated_at = now();
  RETURN v_status;
END $$;
--> statement-breakpoint
-- Cancel a booking or leave the waitlist. A freed spot goes to the first
-- person on the waitlist. Returns true if something was cancelled.
CREATE OR REPLACE FUNCTION app_cancel_booking(p_session uuid, p_person uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_old booking_status;
  v_next uuid;
BEGIN
  IF NOT app_can_act_for(p_person) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM class_session WHERE id = p_session AND tenant_id = app_tenant() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;

  SELECT status INTO v_old FROM booking WHERE session_id = p_session AND person_id = p_person AND tenant_id = app_tenant();
  IF v_old IS NULL OR v_old NOT IN ('booked', 'waitlisted') THEN RETURN false; END IF;
  UPDATE booking SET status = 'cancelled', updated_at = now() WHERE session_id = p_session AND person_id = p_person;

  IF v_old = 'booked' THEN
    SELECT id INTO v_next FROM booking
     WHERE session_id = p_session AND status = 'waitlisted'
     ORDER BY created_at, id LIMIT 1;
    IF v_next IS NOT NULL THEN UPDATE booking SET status = 'booked', updated_at = now() WHERE id = v_next; END IF;
  END IF;
  RETURN true;
END $$;
--> statement-breakpoint
-- Check in from an hour before start until the class ends. Walk-ins are
-- booked on the spot if there's room. Idempotent.
CREATE OR REPLACE FUNCTION app_check_in(p_session uuid, p_person uuid, p_method check_in_method) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_sess record;
  v_status booking_status;
BEGIN
  IF NOT app_can_act_for(p_person) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  -- Members check themselves in through the app or a QR code; kiosk and coach are staff paths.
  IF p_method NOT IN ('app', 'qr') AND NOT app_has_role(array['owner','admin','front_desk','coach']) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT s.starts_at, s.duration_min, s.status INTO v_sess
    FROM class_session s WHERE s.id = p_session AND s.tenant_id = app_tenant();
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_sess.status = 'cancelled' THEN RAISE EXCEPTION 'session_closed' USING ERRCODE = '22023'; END IF;
  IF now() < v_sess.starts_at - interval '60 minutes' THEN RAISE EXCEPTION 'too_early' USING ERRCODE = '22023'; END IF;
  IF now() > v_sess.starts_at + make_interval(mins => v_sess.duration_min) THEN RAISE EXCEPTION 'session_over' USING ERRCODE = '22023'; END IF;

  SELECT status INTO v_status FROM booking WHERE session_id = p_session AND person_id = p_person;
  IF v_status IS DISTINCT FROM 'booked' AND v_status IS DISTINCT FROM 'attended' THEN
    v_status := app_book(p_session, p_person);
    IF v_status <> 'booked' THEN RAISE EXCEPTION 'session_full' USING ERRCODE = '22023'; END IF;
  END IF;

  UPDATE booking SET status = 'attended', updated_at = now()
   WHERE session_id = p_session AND person_id = p_person AND status <> 'attended';
  INSERT INTO attendance (id, tenant_id, session_id, person_id, method)
  VALUES (gen_random_uuid(), app_tenant(), p_session, p_person, p_method)
  ON CONFLICT (session_id, person_id) DO NOTHING;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_can_act_for(uuid), app_session_stats(uuid[]), app_book(uuid, uuid), app_rank_level(uuid),
  app_meets_min_rank(uuid, uuid), app_session_roster(uuid),
  app_cancel_booking(uuid, uuid), app_check_in(uuid, uuid, check_in_method) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_can_act_for(uuid), app_session_stats(uuid[]), app_book(uuid, uuid), app_rank_level(uuid),
  app_meets_min_rank(uuid, uuid), app_session_roster(uuid),
  app_cancel_booking(uuid, uuid), app_check_in(uuid, uuid, check_in_method) TO gymcrm_app;
