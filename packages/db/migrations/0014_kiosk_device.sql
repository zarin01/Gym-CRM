CREATE TABLE "kiosk_device" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_by_user_id" text,
	"last_seen_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kiosk_device_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "kiosk_device" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "kiosk_device" ADD CONSTRAINT "kiosk_device_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "kiosk_device_tenant_id_index" ON "kiosk_device" USING btree ("tenant_id");--> statement-breakpoint
CREATE POLICY "kiosk_device_tenant" ON "kiosk_device" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "kiosk_device_select" ON "kiosk_device" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "kiosk_device_insert" ON "kiosk_device" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "kiosk_device_update" ON "kiosk_device" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk']))) WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "kiosk_device_delete" ON "kiosk_device" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));