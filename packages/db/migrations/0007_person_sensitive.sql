CREATE TABLE "person_sensitive" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"medical_notes_enc" text,
	"emergency_contacts_enc" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_sensitive_person_id_unique" UNIQUE("person_id")
);
--> statement-breakpoint
ALTER TABLE "person_sensitive" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "erased_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "person_sensitive" ADD CONSTRAINT "person_sensitive_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_sensitive" ADD CONSTRAINT "person_sensitive_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "person_sensitive_tenant_id_index" ON "person_sensitive" USING btree ("tenant_id");--> statement-breakpoint
CREATE POLICY "person_sensitive_tenant" ON "person_sensitive" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "person_sensitive_select" ON "person_sensitive" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "person_sensitive_insert" ON "person_sensitive" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK (((select app_has_role(array['owner','admin','front_desk']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "person_sensitive_update" ON "person_sensitive" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk']))) or (person_id in (select unnest(app_my_person_ids())))) WITH CHECK (((select app_has_role(array['owner','admin','front_desk']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "person_sensitive_delete" ON "person_sensitive" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));