-- Access helpers used by every row-level security policy, plus the few
-- operations that must run before a tenant context exists.
--
-- Request context is two transaction-local settings, set by withContext():
--   app.tenant_id  the gym being accessed
--   app.user_id    the signed-in login (Better Auth user id)
-- Roles are never trusted from the app: they are read from role_assignment.
--
-- SECURITY DEFINER functions run as the owner (bypassing RLS) so policies can
-- look up roles without recursion. Each pins search_path and is granted only
-- to gymcrm_app.

CREATE OR REPLACE FUNCTION app_tenant() RETURNS uuid
LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_user() RETURNS text
LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_roles() RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF app_tenant() IS NULL OR app_user() IS NULL THEN RETURN '{}'; END IF;
  RETURN coalesce((SELECT array_agg(role::text) FROM role_assignment
                   WHERE tenant_id = app_tenant() AND user_id = app_user()), '{}');
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_in_tenant() RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT cardinality(app_roles()) > 0 $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_has_role(p_roles text[]) RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT app_roles() && p_roles $$;
--> statement-breakpoint
-- Households where the caller is an adult (self or spouse).
CREATE OR REPLACE FUNCTION app_my_household_ids() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT app_in_tenant() THEN RETURN '{}'; END IF;
  RETURN coalesce((
    SELECT array_agg(DISTINCT hm.household_id)
    FROM household_member hm JOIN person p ON p.id = hm.person_id
    WHERE hm.tenant_id = app_tenant() AND p.user_id = app_user() AND hm.relation IN ('self', 'spouse')
  ), '{}');
END $$;
--> statement-breakpoint
-- The caller's own person rows plus the children in their households.
-- This is what makes "parent" work without a separate role.
CREATE OR REPLACE FUNCTION app_my_person_ids() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT app_in_tenant() THEN RETURN '{}'; END IF;
  RETURN coalesce((
    SELECT array_agg(DISTINCT x) FROM (
      SELECT id AS x FROM person WHERE tenant_id = app_tenant() AND user_id = app_user()
      UNION
      SELECT person_id FROM household_member
      WHERE tenant_id = app_tenant() AND relation = 'child' AND household_id = ANY (app_my_household_ids())
    ) s
  ), '{}');
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_tenant_id_by_slug(p_slug text) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  RETURN (SELECT id FROM tenant WHERE slug = p_slug);
END $$;
--> statement-breakpoint
-- Gyms the signed-in user belongs to, with their roles at each.
CREATE OR REPLACE FUNCTION app_my_tenants()
RETURNS TABLE (id uuid, name text, slug text, roles text[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF app_user() IS NULL THEN RETURN; END IF;
  RETURN QUERY
    SELECT t.id, t.name, t.slug, array_agg(ra.role::text ORDER BY ra.role)
    FROM role_assignment ra JOIN tenant t ON t.id = ra.tenant_id
    WHERE ra.user_id = app_user()
    GROUP BY t.id, t.name, t.slug
    ORDER BY t.name;
END $$;
--> statement-breakpoint
-- Creates a gym and makes the caller its owner.
CREATE OR REPLACE FUNCTION app_create_tenant(p_name text, p_slug text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  IF app_user() IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF length(trim(p_name)) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE = '22023'; END IF;
  IF p_slug !~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$' THEN RAISE EXCEPTION 'invalid_slug' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM tenant WHERE slug = p_slug) THEN RAISE EXCEPTION 'slug_taken' USING ERRCODE = '23505'; END IF;
  INSERT INTO tenant (id, name, slug) VALUES (gen_random_uuid(), trim(p_name), p_slug) RETURNING id INTO v_id;
  INSERT INTO role_assignment (id, tenant_id, user_id, role) VALUES (gen_random_uuid(), v_id, app_user(), 'owner');
  RETURN v_id;
END $$;
--> statement-breakpoint
-- Accepts an invite for the signed-in user. The token itself is the secret;
-- the signed-in email must also match the invited email.
CREATE OR REPLACE FUNCTION app_accept_invite(p_token_hash text)
RETURNS TABLE (tenant_id uuid, slug text, role text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  inv record;
  u record;
  v_person uuid;
BEGIN
  IF app_user() IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  SELECT * INTO u FROM "user" WHERE id = app_user();
  SELECT * INTO inv FROM invite WHERE token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND OR inv.revoked_at IS NOT NULL OR inv.accepted_at IS NOT NULL OR inv.expires_at < now() THEN
    RAISE EXCEPTION 'invite_invalid' USING ERRCODE = '42501';
  END IF;
  IF lower(inv.email) <> lower(u.email) THEN
    RAISE EXCEPTION 'invite_email_mismatch' USING ERRCODE = '42501';
  END IF;

  INSERT INTO role_assignment (id, tenant_id, user_id, role)
  VALUES (gen_random_uuid(), inv.tenant_id, u.id, inv.role)
  ON CONFLICT DO NOTHING;

  -- Link the login to a person record at this gym.
  IF inv.person_id IS NOT NULL THEN
    UPDATE person SET user_id = u.id, updated_at = now()
    WHERE id = inv.person_id AND tenant_id = inv.tenant_id AND user_id IS NULL;
  ELSIF NOT EXISTS (SELECT 1 FROM person p WHERE p.tenant_id = inv.tenant_id AND p.user_id = u.id) THEN
    INSERT INTO person (id, tenant_id, user_id, first_name, last_name, email, lifecycle_stage)
    VALUES (gen_random_uuid(), inv.tenant_id, u.id,
            split_part(u.name, ' ', 1), coalesce(nullif(substr(u.name, length(split_part(u.name, ' ', 1)) + 2), ''), ''),
            u.email, CASE WHEN inv.role = 'member' THEN 'member'::lifecycle_stage ELSE 'lead'::lifecycle_stage END)
    RETURNING id INTO v_person;
  END IF;

  UPDATE invite SET accepted_at = now(), accepted_by_user_id = u.id, updated_at = now() WHERE id = inv.id;
  RETURN QUERY SELECT t.id, t.slug, inv.role::text FROM tenant t WHERE t.id = inv.tenant_id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_roles(), app_my_household_ids(), app_my_person_ids(), app_tenant_id_by_slug(text),
  app_my_tenants(), app_create_tenant(text, text), app_accept_invite(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_roles(), app_my_household_ids(), app_my_person_ids(), app_tenant_id_by_slug(text),
  app_my_tenants(), app_create_tenant(text, text), app_accept_invite(text) TO gymcrm_app;
