CREATE TYPE "public"."business_type" AS ENUM('martial_arts', 'fitness', 'golf', 'other');--> statement-breakpoint
CREATE TYPE "public"."benchmark_unit" AS ENUM('kg', 'lb', 'reps', 'seconds', 'meters', 'calories', 'rounds', 'points');--> statement-breakpoint
ALTER TYPE "public"."discipline_family" ADD VALUE 'strength';--> statement-breakpoint
ALTER TYPE "public"."discipline_family" ADD VALUE 'conditioning';--> statement-breakpoint
ALTER TYPE "public"."discipline_family" ADD VALUE 'mind_body';--> statement-breakpoint
ALTER TYPE "public"."discipline_family" ADD VALUE 'golf';--> statement-breakpoint
ALTER TYPE "public"."discipline_family" ADD VALUE 'other';--> statement-breakpoint
CREATE TABLE "benchmark" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"discipline_id" uuid,
	"name" text NOT NULL,
	"unit" "benchmark_unit" NOT NULL,
	"higher_is_better" boolean DEFAULT true NOT NULL,
	"category" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "benchmark" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "benchmark_result" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"benchmark_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"value" numeric(10, 2) NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "benchmark_result" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "business_type" "business_type" DEFAULT 'martial_arts' NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "settings" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "class_session" ADD COLUMN "coach_person_id" uuid;--> statement-breakpoint
ALTER TABLE "class_type" ADD COLUMN "min_rank_id" uuid;--> statement-breakpoint
ALTER TABLE "benchmark" ADD CONSTRAINT "benchmark_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "benchmark" ADD CONSTRAINT "benchmark_discipline_id_discipline_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."discipline"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "benchmark_result" ADD CONSTRAINT "benchmark_result_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "benchmark_result" ADD CONSTRAINT "benchmark_result_benchmark_id_benchmark_id_fk" FOREIGN KEY ("benchmark_id") REFERENCES "public"."benchmark"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "benchmark_result" ADD CONSTRAINT "benchmark_result_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "benchmark_tenant_id_index" ON "benchmark" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "benchmark_result_tenant_id_person_id_benchmark_id_index" ON "benchmark_result" USING btree ("tenant_id","person_id","benchmark_id");--> statement-breakpoint
ALTER TABLE "class_session" ADD CONSTRAINT "class_session_coach_person_id_person_id_fk" FOREIGN KEY ("coach_person_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_type" ADD CONSTRAINT "class_type_min_rank_id_rank_id_fk" FOREIGN KEY ("min_rank_id") REFERENCES "public"."rank"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "benchmark_tenant" ON "benchmark" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "benchmark_select" ON "benchmark" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_in_tenant()));--> statement-breakpoint
CREATE POLICY "benchmark_insert" ON "benchmark" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','coach'])));--> statement-breakpoint
CREATE POLICY "benchmark_update" ON "benchmark" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','coach']))) WITH CHECK ((select app_has_role(array['owner','admin','coach'])));--> statement-breakpoint
CREATE POLICY "benchmark_delete" ON "benchmark" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','coach'])));--> statement-breakpoint
CREATE POLICY "benchmark_result_tenant" ON "benchmark_result" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "benchmark_result_select" ON "benchmark_result" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "benchmark_result_insert" ON "benchmark_result" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "benchmark_result_update" ON "benchmark_result" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids())))) WITH CHECK (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "benchmark_result_delete" ON "benchmark_result" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING (((select app_has_role(array['owner','admin']))) or (person_id in (select unnest(app_my_person_ids()))));