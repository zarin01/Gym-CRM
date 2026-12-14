-- Billing plumbing (see docs/billing.md).
SELECT app_audit_attach('billing_customer');
--> statement-breakpoint
SELECT app_audit_attach('payment_account');
--> statement-breakpoint
SELECT app_audit_attach('invoice');
--> statement-breakpoint
SELECT app_audit_attach('invoice_line');
--> statement-breakpoint
SELECT app_audit_attach('payment');
--> statement-breakpoint
SELECT app_audit_attach('refund');
--> statement-breakpoint
SELECT app_audit_attach('reconciliation_run');
--> statement-breakpoint
-- The billing system principal. Autopay, retries, webhooks and reconciliation
-- run with no signed-in user; the server sets app.user_id = 'system:billing'
-- for one gym at a time (withSystemContext) after verifying a Stripe signature
-- or the cron secret. It acts with owner rights at that gym only: the tenant
-- policies still confine it to the one gym, and the audit log names it.
-- Logins can never carry this id (constraint below, and withContext refuses it).
CREATE OR REPLACE FUNCTION app_roles() RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF app_tenant() IS NULL OR app_user() IS NULL THEN RETURN '{}'; END IF;
  IF app_user() = 'system:billing' THEN RETURN '{owner}'; END IF;
  RETURN coalesce((SELECT array_agg(role::text) FROM role_assignment
                   WHERE tenant_id = app_tenant() AND user_id = app_user()), '{}');
END $$;
--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_id_not_reserved" CHECK (id !~ '^(system|kiosk):');
--> statement-breakpoint
-- Record a Stripe event before handling it. Returns 'process' (new, or an
-- earlier try failed) or 'done' (already applied: acknowledge and skip), plus
-- the gym that owns the connected account, if any.
CREATE OR REPLACE FUNCTION app_stripe_event_begin(p_id text, p_type text, p_account text)
RETURNS TABLE (state text, tenant_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_tenant uuid;
  v_ev record;
BEGIN
  IF p_id IS NULL OR p_id !~ '^evt_' THEN RAISE EXCEPTION 'bad_event_id' USING ERRCODE = '22023'; END IF;
  SELECT pa.tenant_id INTO v_tenant FROM payment_account pa WHERE pa.stripe_account_id = p_account;
  INSERT INTO stripe_event (id, type, account, tenant_id) VALUES (p_id, p_type, p_account, v_tenant)
  ON CONFLICT (id) DO NOTHING;
  SELECT * INTO v_ev FROM stripe_event e WHERE e.id = p_id FOR UPDATE;
  IF v_ev.processed_at IS NOT NULL THEN
    RETURN QUERY SELECT 'done'::text, v_ev.tenant_id;
    RETURN;
  END IF;
  UPDATE stripe_event e SET attempts = e.attempts + 1, tenant_id = coalesce(e.tenant_id, v_tenant) WHERE e.id = p_id;
  RETURN QUERY SELECT 'process'::text, coalesce(v_ev.tenant_id, v_tenant);
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_stripe_event_finish(p_id text, p_error text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE stripe_event SET
    processed_at = CASE WHEN p_error IS NULL THEN now() ELSE processed_at END,
    last_error = left(p_error, 1000)
  WHERE id = p_id;
END $$;
--> statement-breakpoint
-- Gyms with a connected payment account (cron fans out billing per gym).
-- Returns ids only, no gym data.
CREATE OR REPLACE FUNCTION app_billing_tenants(p_provider text)
RETURNS TABLE (tenant_id uuid, stripe_account_id text, timezone text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT pa.tenant_id, pa.stripe_account_id, t.timezone
  FROM payment_account pa JOIN tenant t ON t.id = pa.tenant_id
  WHERE pa.provider = p_provider AND pa.charges_enabled
  ORDER BY pa.tenant_id
$$;
--> statement-breakpoint
-- Can this gym take card payments? Anyone at the gym may ask (members see
-- "Update card" only when it's true); the account row itself is staff-only.
CREATE OR REPLACE FUNCTION app_card_payments_ready(p_provider text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT app_in_tenant() AND EXISTS (
    SELECT 1 FROM payment_account WHERE tenant_id = app_tenant() AND provider = p_provider AND charges_enabled)
$$;
--> statement-breakpoint
-- Stripe redelivers for up to 3 days; keep 30 for debugging, then drop.
CREATE OR REPLACE FUNCTION app_stripe_event_prune() RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n integer;
BEGIN
  DELETE FROM stripe_event WHERE processed_at < now() - interval '30 days';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_stripe_event_begin(text, text, text), app_stripe_event_finish(text, text), app_billing_tenants(text), app_stripe_event_prune(), app_card_payments_ready(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_stripe_event_begin(text, text, text), app_stripe_event_finish(text, text), app_billing_tenants(text), app_stripe_event_prune(), app_card_payments_ready(text) TO gymcrm_app;
