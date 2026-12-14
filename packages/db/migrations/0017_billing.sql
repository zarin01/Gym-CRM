CREATE TYPE "public"."invoice_kind" AS ENUM('membership', 'sale');--> statement-breakpoint
CREATE TYPE "public"."invoice_status" AS ENUM('open', 'paid', 'void');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('card', 'cash');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."refund_status" AS ENUM('pending', 'succeeded', 'failed');--> statement-breakpoint
CREATE TABLE "billing_customer" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"stripe_customer_id" text,
	"payment_method_id" text,
	"card_brand" text,
	"card_last4" text,
	"card_exp_month" integer,
	"card_exp_year" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_customer_tenant_id_person_id_unique" UNIQUE("tenant_id","person_id"),
	CONSTRAINT "billing_customer_stripe_customer_id_unique" UNIQUE("stripe_customer_id")
);
--> statement-breakpoint
ALTER TABLE "billing_customer" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"kind" "invoice_kind" NOT NULL,
	"status" "invoice_status" DEFAULT 'open' NOT NULL,
	"person_id" uuid,
	"billing_customer_id" uuid,
	"currency" text NOT NULL,
	"total_cents" integer NOT NULL,
	"paid_cents" integer DEFAULT 0 NOT NULL,
	"refunded_cents" integer DEFAULT 0 NOT NULL,
	"bill_date" date,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"past_due_since" timestamp with time zone,
	"last_failure" text,
	"paid_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_tenant_id_number_unique" UNIQUE("tenant_id","number"),
	CONSTRAINT "invoice_amounts_ok" CHECK ("invoice"."total_cents" >= 0 and "invoice"."paid_cents" >= 0 and "invoice"."refunded_cents" between 0 and "invoice"."paid_cents")
);
--> statement-breakpoint
ALTER TABLE "invoice" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_line" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"person_id" uuid,
	"plan_id" uuid,
	"membership_id" uuid,
	"period_start" date,
	"period_end" date,
	"starts_membership" boolean DEFAULT false NOT NULL,
	"description" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_cents" integer NOT NULL,
	"amount_cents" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_line_amount_ok" CHECK ("invoice_line"."quantity" > 0 and "invoice_line"."unit_cents" >= 0 and "invoice_line"."amount_cents" = "invoice_line"."quantity" * "invoice_line"."unit_cents")
);
--> statement-breakpoint
ALTER TABLE "invoice_line" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payment" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"method" "payment_method" NOT NULL,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"amount_cents" integer NOT NULL,
	"refunded_cents" integer DEFAULT 0 NOT NULL,
	"source" text NOT NULL,
	"stripe_payment_intent_id" text,
	"stripe_charge_id" text,
	"card_brand" text,
	"card_last4" text,
	"failure_code" text,
	"failure_message" text,
	"succeeded_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_stripe_payment_intent_id_unique" UNIQUE("stripe_payment_intent_id"),
	CONSTRAINT "payment_amount_ok" CHECK ("payment"."amount_cents" > 0 and "payment"."refunded_cents" between 0 and "payment"."amount_cents")
);
--> statement-breakpoint
ALTER TABLE "payment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payment_account" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"stripe_account_id" text NOT NULL,
	"charges_enabled" boolean DEFAULT false NOT NULL,
	"payouts_enabled" boolean DEFAULT false NOT NULL,
	"details_submitted" boolean DEFAULT false NOT NULL,
	"disabled_reason" text,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_account_tenant_id_unique" UNIQUE("tenant_id"),
	CONSTRAINT "payment_account_stripe_account_id_unique" UNIQUE("stripe_account_id"),
	CONSTRAINT "payment_account_provider" CHECK ("payment_account"."provider" in ('stripe', 'fake'))
);
--> statement-breakpoint
ALTER TABLE "payment_account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reconciliation_run" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"checked" integer NOT NULL,
	"fixed" integer NOT NULL,
	"issues" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reconciliation_run" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "refund" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" "refund_status" DEFAULT 'pending' NOT NULL,
	"reason" text,
	"stripe_refund_id" text,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refund_stripe_refund_id_unique" UNIQUE("stripe_refund_id"),
	CONSTRAINT "refund_amount_ok" CHECK ("refund"."amount_cents" > 0)
);
--> statement-breakpoint
ALTER TABLE "refund" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stripe_event" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"account" text,
	"tenant_id" uuid,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text
);
--> statement-breakpoint
ALTER TABLE "stripe_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN "price_cents" integer;--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN "billing_customer_id" uuid;--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN "next_bill_date" date;--> statement-breakpoint
ALTER TABLE "membership_plan" ADD COLUMN "family_price_cents" integer;--> statement-breakpoint
ALTER TABLE "membership_plan" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "billing_customer" ADD CONSTRAINT "billing_customer_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_customer" ADD CONSTRAINT "billing_customer_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_billing_customer_id_billing_customer_id_fk" FOREIGN KEY ("billing_customer_id") REFERENCES "public"."billing_customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_invoice_id_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoice"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_plan_id_membership_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."membership_plan"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_membership_id_membership_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."membership"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_invoice_id_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoice"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_account" ADD CONSTRAINT "payment_account_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_run" ADD CONSTRAINT "reconciliation_run_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund" ADD CONSTRAINT "refund_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund" ADD CONSTRAINT "refund_payment_id_payment_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stripe_event" ADD CONSTRAINT "stripe_event_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invoice_tenant_id_status_next_attempt_at_index" ON "invoice" USING btree ("tenant_id","status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "invoice_person_id_index" ON "invoice" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "invoice_line_invoice_id_index" ON "invoice_line" USING btree ("invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_line_membership_period" ON "invoice_line" USING btree ("membership_id","period_start") WHERE membership_id is not null and period_start is not null;--> statement-breakpoint
CREATE INDEX "payment_invoice_id_index" ON "payment" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "payment_tenant_id_status_created_at_index" ON "payment" USING btree ("tenant_id","status","created_at");--> statement-breakpoint
CREATE INDEX "reconciliation_run_tenant_id_created_at_index" ON "reconciliation_run" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "refund_payment_id_index" ON "refund" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "stripe_event_received_at_index" ON "stripe_event" USING btree ("received_at");--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_billing_customer_id_billing_customer_id_fk" FOREIGN KEY ("billing_customer_id") REFERENCES "public"."billing_customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "membership_tenant_id_next_bill_date_index" ON "membership" USING btree ("tenant_id","next_bill_date");--> statement-breakpoint
ALTER TABLE "tenant" DROP COLUMN "stripe_account_id";--> statement-breakpoint
ALTER TABLE "household" DROP COLUMN "stripe_customer_id";--> statement-breakpoint
ALTER TABLE "membership" DROP COLUMN "stripe_subscription_id";--> statement-breakpoint
ALTER TABLE "membership_plan" DROP COLUMN "stripe_price_id";--> statement-breakpoint
ALTER TABLE "membership_plan" ADD CONSTRAINT "membership_plan_price_ok" CHECK ("membership_plan"."price_cents" >= 0 and ("membership_plan"."family_price_cents" is null or "membership_plan"."family_price_cents" between 0 and "membership_plan"."price_cents"));--> statement-breakpoint
CREATE POLICY "billing_customer_tenant" ON "billing_customer" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "billing_customer_select" ON "billing_customer" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "billing_customer_insert" ON "billing_customer" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "billing_customer_update" ON "billing_customer" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk']))) WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "billing_customer_delete" ON "billing_customer" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "invoice_tenant" ON "invoice" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "invoice_select" ON "invoice" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "invoice_insert" ON "invoice" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "invoice_update" ON "invoice" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk']))) WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "invoice_line_tenant" ON "invoice_line" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "invoice_line_select" ON "invoice_line" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk']))) or (invoice_id in (select id from invoice)));--> statement-breakpoint
CREATE POLICY "invoice_line_insert" ON "invoice_line" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "invoice_line_update" ON "invoice_line" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk']))) WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "payment_tenant" ON "payment" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "payment_select" ON "payment" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk']))) or (invoice_id in (select id from invoice)));--> statement-breakpoint
CREATE POLICY "payment_insert" ON "payment" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "payment_update" ON "payment" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk']))) WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "payment_account_tenant" ON "payment_account" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "payment_account_select" ON "payment_account" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "payment_account_insert" ON "payment_account" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner'])));--> statement-breakpoint
CREATE POLICY "payment_account_update" ON "payment_account" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner']))) WITH CHECK ((select app_has_role(array['owner'])));--> statement-breakpoint
CREATE POLICY "payment_account_delete" ON "payment_account" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner'])));--> statement-breakpoint
CREATE POLICY "reconciliation_run_tenant" ON "reconciliation_run" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "reconciliation_run_select" ON "reconciliation_run" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "reconciliation_run_insert" ON "reconciliation_run" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "refund_tenant" ON "refund" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "refund_select" ON "refund" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk']))) or (payment_id in (select id from payment)));--> statement-breakpoint
CREATE POLICY "refund_insert" ON "refund" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "refund_update" ON "refund" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin']))) WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "stripe_event_no_direct_access" ON "stripe_event" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (false) WITH CHECK (false);