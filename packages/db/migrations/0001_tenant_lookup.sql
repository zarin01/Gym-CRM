-- Two narrow lookups the app needs *before* it knows the tenant, so they can't go
-- through RLS. SECURITY DEFINER runs them as the owner; each returns only ids/roles,
-- and search_path is pinned so they can't be hijacked.

CREATE OR REPLACE FUNCTION app_tenant_id_by_slug(p_slug text)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT id FROM tenant WHERE slug = p_slug $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_user_roles(p_user_id text, p_tenant_id uuid)
RETURNS TABLE (role staff_role, location_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT role, location_id FROM role_assignment WHERE user_id = p_user_id AND tenant_id = p_tenant_id $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_tenant_id_by_slug(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_user_roles(text, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_tenant_id_by_slug(text) TO gymcrm_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_user_roles(text, uuid) TO gymcrm_app;
