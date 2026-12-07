-- Fails the deploy if the runtime role could skip row-level security.
DO $$
DECLARE r record;
BEGIN
  SELECT rolsuper, rolbypassrls INTO r FROM pg_roles WHERE rolname = 'gymcrm_app';
  IF NOT FOUND THEN RAISE EXCEPTION 'gymcrm_app role is missing'; END IF;
  IF r.rolsuper OR r.rolbypassrls THEN RAISE EXCEPTION 'gymcrm_app must not be superuser or BYPASSRLS'; END IF;
  IF EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles g ON g.oid = m.roleid JOIN pg_roles u ON u.oid = m.member
             WHERE u.rolname = 'gymcrm_app' AND (g.rolbypassrls OR g.rolsuper)) THEN
    RAISE EXCEPTION 'gymcrm_app inherits BYPASSRLS or superuser from a group role';
  END IF;
END $$;
