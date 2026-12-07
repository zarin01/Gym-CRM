CREATE TYPE "public"."discipline_family" AS ENUM('striking', 'grappling', 'mma', 'movement');--> statement-breakpoint
CREATE TYPE "public"."gym_role" AS ENUM('owner', 'admin', 'front_desk', 'coach', 'member');--> statement-breakpoint
CREATE TYPE "public"."household_relation" AS ENUM('self', 'spouse', 'child', 'other');--> statement-breakpoint
CREATE TYPE "public"."lifecycle_stage" AS ENUM('lead', 'trial', 'member', 'former');--> statement-breakpoint
CREATE TYPE "public"."age_group" AS ENUM('kids', 'teens', 'adults', 'all');--> statement-breakpoint
CREATE TYPE "public"."membership_status" AS ENUM('active', 'on_hold', 'pending_cancel', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."plan_interval" AS ENUM('week', 'month', 'year');--> statement-breakpoint
CREATE TYPE "public"."plan_type" AS ENUM('recurring', 'punch_card', 'drop_in', 'private');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('booked', 'waitlisted', 'cancelled', 'no_show', 'attended');--> statement-breakpoint
CREATE TYPE "public"."check_in_method" AS ENUM('kiosk', 'qr', 'coach', 'app');--> statement-breakpoint
CREATE TYPE "public"."session_status" AS ENUM('scheduled', 'cancelled', 'completed');--> statement-breakpoint
CREATE TYPE "public"."rank_audience" AS ENUM('kids', 'adult', 'all');--> statement-breakpoint
CREATE TYPE "public"."requirement_type" AS ENUM('min_days_in_rank', 'min_classes', 'min_age', 'skill', 'exam_score', 'custom');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discipline" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"family" "discipline_family" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "discipline" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invite" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" "gym_role" NOT NULL,
	"person_id" uuid,
	"token_hash" text NOT NULL,
	"invited_by_user_id" text,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by_user_id" text,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invite_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "invite" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "location" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"timezone" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "location" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "role_assignment" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"location_id" uuid,
	"role" "gym_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_assignment_tenant_id_user_id_role_unique" UNIQUE NULLS NOT DISTINCT("tenant_id","user_id","role")
);
--> statement-breakpoint
ALTER TABLE "role_assignment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tenant" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"timezone" text DEFAULT 'America/Los_Angeles' NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"stripe_account_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenant_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "tenant" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "household" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"billing_owner_person_id" uuid,
	"stripe_customer_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "household" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "household_member" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"household_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"relation" "household_relation" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "household_member" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "person" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" text,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"email" text,
	"phone" text,
	"dob" date,
	"lifecycle_stage" "lifecycle_stage" DEFAULT 'lead' NOT NULL,
	"home_location_id" uuid,
	"custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_tenant_id_user_id_unique" UNIQUE("tenant_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "person" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "person_stage_event" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"from_stage" "lifecycle_stage",
	"to_stage" "lifecycle_stage" NOT NULL,
	"source" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "person_stage_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "membership" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"household_id" uuid,
	"status" "membership_status" DEFAULT 'active' NOT NULL,
	"start_date" date NOT NULL,
	"cancel_effective_at" date,
	"stripe_subscription_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "membership" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "membership_plan" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" "plan_type" NOT NULL,
	"price_cents" integer NOT NULL,
	"interval" "plan_interval",
	"credits" integer,
	"public_description" text,
	"stripe_price_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "membership_plan" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "program" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"discipline_id" uuid NOT NULL,
	"location_id" uuid,
	"name" text NOT NULL,
	"age_group" "age_group" DEFAULT 'adults' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "program" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"checked_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"method" "check_in_method" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_session_id_person_id_unique" UNIQUE("session_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "attendance" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "booking" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"status" "booking_status" DEFAULT 'booked' NOT NULL,
	"is_trial" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_session_id_person_id_unique" UNIQUE("session_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "booking" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "class_session" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"class_type_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"duration_min" integer DEFAULT 60 NOT NULL,
	"status" "session_status" DEFAULT 'scheduled' NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "class_session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "class_type" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"discipline_id" uuid NOT NULL,
	"program_id" uuid,
	"name" text NOT NULL,
	"capacity" integer,
	"is_sparring" boolean DEFAULT false NOT NULL,
	"trial_allowed" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "class_type" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "member_rank" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"current_rank_id" uuid NOT NULL,
	"since_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "member_rank" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "promotion_event" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"from_rank_id" uuid,
	"to_rank_id" uuid NOT NULL,
	"promoted_on" date NOT NULL,
	"promoted_by_person_id" uuid,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "promotion_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rank" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"parent_rank_id" uuid,
	"order" integer NOT NULL,
	"name" text NOT NULL,
	"color" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rank" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rank_requirement" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"rank_id" uuid NOT NULL,
	"type" "requirement_type" NOT NULL,
	"value" integer,
	"is_hard" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rank_requirement" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rank_track" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"discipline_id" uuid NOT NULL,
	"program_id" uuid,
	"name" text NOT NULL,
	"audience" "rank_audience" DEFAULT 'all' NOT NULL,
	"preset_source" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rank_track" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discipline" ADD CONSTRAINT "discipline_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_invited_by_user_id_user_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_accepted_by_user_id_user_id_fk" FOREIGN KEY ("accepted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location" ADD CONSTRAINT "location_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_location_id_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."location"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household" ADD CONSTRAINT "household_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household" ADD CONSTRAINT "household_billing_owner_person_id_person_id_fk" FOREIGN KEY ("billing_owner_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_member" ADD CONSTRAINT "household_member_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_member" ADD CONSTRAINT "household_member_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_member" ADD CONSTRAINT "household_member_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_home_location_id_location_id_fk" FOREIGN KEY ("home_location_id") REFERENCES "public"."location"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_stage_event" ADD CONSTRAINT "person_stage_event_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_stage_event" ADD CONSTRAINT "person_stage_event_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_plan_id_membership_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."membership_plan"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_plan" ADD CONSTRAINT "membership_plan_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program" ADD CONSTRAINT "program_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program" ADD CONSTRAINT "program_discipline_id_discipline_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."discipline"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program" ADD CONSTRAINT "program_location_id_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."location"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_session_id_class_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."class_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_session_id_class_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."class_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_session" ADD CONSTRAINT "class_session_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_session" ADD CONSTRAINT "class_session_class_type_id_class_type_id_fk" FOREIGN KEY ("class_type_id") REFERENCES "public"."class_type"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_session" ADD CONSTRAINT "class_session_location_id_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."location"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_type" ADD CONSTRAINT "class_type_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_type" ADD CONSTRAINT "class_type_discipline_id_discipline_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."discipline"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_type" ADD CONSTRAINT "class_type_program_id_program_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."program"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_rank" ADD CONSTRAINT "member_rank_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_rank" ADD CONSTRAINT "member_rank_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_rank" ADD CONSTRAINT "member_rank_track_id_rank_track_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."rank_track"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_rank" ADD CONSTRAINT "member_rank_current_rank_id_rank_id_fk" FOREIGN KEY ("current_rank_id") REFERENCES "public"."rank"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_event" ADD CONSTRAINT "promotion_event_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_event" ADD CONSTRAINT "promotion_event_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_event" ADD CONSTRAINT "promotion_event_from_rank_id_rank_id_fk" FOREIGN KEY ("from_rank_id") REFERENCES "public"."rank"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_event" ADD CONSTRAINT "promotion_event_to_rank_id_rank_id_fk" FOREIGN KEY ("to_rank_id") REFERENCES "public"."rank"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_event" ADD CONSTRAINT "promotion_event_promoted_by_person_id_person_id_fk" FOREIGN KEY ("promoted_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank" ADD CONSTRAINT "rank_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank" ADD CONSTRAINT "rank_track_id_rank_track_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."rank_track"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank" ADD CONSTRAINT "rank_parent_rank_id_rank_id_fk" FOREIGN KEY ("parent_rank_id") REFERENCES "public"."rank"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_requirement" ADD CONSTRAINT "rank_requirement_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_requirement" ADD CONSTRAINT "rank_requirement_rank_id_rank_id_fk" FOREIGN KEY ("rank_id") REFERENCES "public"."rank"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_track" ADD CONSTRAINT "rank_track_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_track" ADD CONSTRAINT "rank_track_discipline_id_discipline_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."discipline"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_track" ADD CONSTRAINT "rank_track_program_id_program_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."program"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discipline_tenant_id_index" ON "discipline" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "invite_tenant_id_index" ON "invite" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "location_tenant_id_index" ON "location" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "role_assignment_user_id_index" ON "role_assignment" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "household_tenant_id_index" ON "household" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "household_member_household_id_index" ON "household_member" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "person_tenant_id_lifecycle_stage_index" ON "person" USING btree ("tenant_id","lifecycle_stage");--> statement-breakpoint
CREATE INDEX "person_tenant_id_email_index" ON "person" USING btree ("tenant_id","email");--> statement-breakpoint
CREATE INDEX "person_stage_event_tenant_id_at_index" ON "person_stage_event" USING btree ("tenant_id","at");--> statement-breakpoint
CREATE INDEX "membership_tenant_id_status_index" ON "membership" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "membership_person_id_index" ON "membership" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "membership_plan_tenant_id_index" ON "membership_plan" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "program_tenant_id_index" ON "program" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "attendance_tenant_id_person_id_index" ON "attendance" USING btree ("tenant_id","person_id");--> statement-breakpoint
CREATE INDEX "booking_tenant_id_status_index" ON "booking" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "class_session_tenant_id_starts_at_index" ON "class_session" USING btree ("tenant_id","starts_at");--> statement-breakpoint
CREATE INDEX "class_type_tenant_id_index" ON "class_type" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "member_rank_person_id_index" ON "member_rank" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "promotion_event_person_id_index" ON "promotion_event" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "rank_track_id_order_index" ON "rank" USING btree ("track_id","order");--> statement-breakpoint
CREATE INDEX "rank_requirement_rank_id_index" ON "rank_requirement" USING btree ("rank_id");--> statement-breakpoint
CREATE INDEX "rank_track_tenant_id_index" ON "rank_track" USING btree ("tenant_id");--> statement-breakpoint
CREATE POLICY "discipline_tenant" ON "discipline" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "discipline_select" ON "discipline" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_in_tenant()));--> statement-breakpoint
CREATE POLICY "discipline_insert" ON "discipline" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "discipline_update" ON "discipline" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin']))) WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "discipline_delete" ON "discipline" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "invite_tenant" ON "invite" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "invite_select" ON "invite" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "invite_insert" ON "invite" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((role = 'member' and (select app_has_role(array['owner','admin','front_desk']))) or ((select app_has_role(array['owner','admin'])) and (role <> 'owner' or (select app_has_role(array['owner'])))));--> statement-breakpoint
CREATE POLICY "invite_update" ON "invite" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((role = 'member' and (select app_has_role(array['owner','admin','front_desk']))) or ((select app_has_role(array['owner','admin'])) and (role <> 'owner' or (select app_has_role(array['owner']))))) WITH CHECK ((role = 'member' and (select app_has_role(array['owner','admin','front_desk']))) or ((select app_has_role(array['owner','admin'])) and (role <> 'owner' or (select app_has_role(array['owner'])))));--> statement-breakpoint
CREATE POLICY "invite_delete" ON "invite" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "location_tenant" ON "location" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "location_select" ON "location" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_in_tenant()));--> statement-breakpoint
CREATE POLICY "location_insert" ON "location" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "location_update" ON "location" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin']))) WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "location_delete" ON "location" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "role_assignment_tenant" ON "role_assignment" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "role_assignment_select" ON "role_assignment" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])) or user_id = (select app_user()));--> statement-breakpoint
CREATE POLICY "role_assignment_insert" ON "role_assignment" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin'])) and (role <> 'owner' or (select app_has_role(array['owner']))));--> statement-breakpoint
CREATE POLICY "role_assignment_update" ON "role_assignment" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])) and (role <> 'owner' or (select app_has_role(array['owner'])))) WITH CHECK ((select app_has_role(array['owner','admin'])) and (role <> 'owner' or (select app_has_role(array['owner']))));--> statement-breakpoint
CREATE POLICY "role_assignment_delete" ON "role_assignment" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])) and (role <> 'owner' or (select app_has_role(array['owner']))));--> statement-breakpoint
CREATE POLICY "tenant_select" ON "tenant" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (id = (select app_tenant()) and (select app_in_tenant()));--> statement-breakpoint
CREATE POLICY "tenant_update" ON "tenant" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING (id = (select app_tenant()) and (select app_has_role(array['owner']))) WITH CHECK (id = (select app_tenant()) and (select app_has_role(array['owner'])));--> statement-breakpoint
CREATE POLICY "household_tenant" ON "household" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "household_select" ON "household" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk','coach']))) or (id in (select unnest(app_my_household_ids()))));--> statement-breakpoint
CREATE POLICY "household_insert" ON "household" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "household_update" ON "household" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk']))) WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "household_delete" ON "household" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "household_member_tenant" ON "household_member" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "household_member_select" ON "household_member" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk','coach']))) or (household_id in (select unnest(app_my_household_ids()))));--> statement-breakpoint
CREATE POLICY "household_member_insert" ON "household_member" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "household_member_update" ON "household_member" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk']))) WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "household_member_delete" ON "household_member" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "person_tenant" ON "person" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "person_select" ON "person" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk','coach']))) or (id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "person_insert" ON "person" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "person_update" ON "person" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk']))) WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "person_delete" ON "person" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "person_stage_event_tenant" ON "person_stage_event" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "person_stage_event_select" ON "person_stage_event" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "person_stage_event_insert" ON "person_stage_event" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "membership_tenant" ON "membership" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "membership_select" ON "membership" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "membership_insert" ON "membership" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "membership_update" ON "membership" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk']))) WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "membership_delete" ON "membership" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "membership_plan_tenant" ON "membership_plan" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "membership_plan_select" ON "membership_plan" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_in_tenant()));--> statement-breakpoint
CREATE POLICY "membership_plan_insert" ON "membership_plan" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "membership_plan_update" ON "membership_plan" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin']))) WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "membership_plan_delete" ON "membership_plan" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "program_tenant" ON "program" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "program_select" ON "program" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_in_tenant()));--> statement-breakpoint
CREATE POLICY "program_insert" ON "program" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "program_update" ON "program" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin']))) WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "program_delete" ON "program" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "attendance_tenant" ON "attendance" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "attendance_select" ON "attendance" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "attendance_insert" ON "attendance" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "attendance_update" ON "attendance" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk']))) WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "attendance_delete" ON "attendance" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "booking_tenant" ON "booking" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "booking_select" ON "booking" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "booking_insert" ON "booking" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "booking_update" ON "booking" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids())))) WITH CHECK (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "booking_delete" ON "booking" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "class_session_tenant" ON "class_session" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "class_session_select" ON "class_session" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_in_tenant()));--> statement-breakpoint
CREATE POLICY "class_session_insert" ON "class_session" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "class_session_update" ON "class_session" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk']))) WITH CHECK ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "class_session_delete" ON "class_session" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','front_desk'])));--> statement-breakpoint
CREATE POLICY "class_type_tenant" ON "class_type" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "class_type_select" ON "class_type" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_in_tenant()));--> statement-breakpoint
CREATE POLICY "class_type_insert" ON "class_type" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "class_type_update" ON "class_type" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin']))) WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "class_type_delete" ON "class_type" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "member_rank_tenant" ON "member_rank" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "member_rank_select" ON "member_rank" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "member_rank_insert" ON "member_rank" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','coach'])));--> statement-breakpoint
CREATE POLICY "member_rank_update" ON "member_rank" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin','coach']))) WITH CHECK ((select app_has_role(array['owner','admin','coach'])));--> statement-breakpoint
CREATE POLICY "member_rank_delete" ON "member_rank" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "promotion_event_tenant" ON "promotion_event" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "promotion_event_select" ON "promotion_event" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING (((select app_has_role(array['owner','admin','front_desk','coach']))) or (person_id in (select unnest(app_my_person_ids()))));--> statement-breakpoint
CREATE POLICY "promotion_event_insert" ON "promotion_event" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin','coach'])));--> statement-breakpoint
CREATE POLICY "promotion_event_delete" ON "promotion_event" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "rank_tenant" ON "rank" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "rank_select" ON "rank" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_in_tenant()));--> statement-breakpoint
CREATE POLICY "rank_insert" ON "rank" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "rank_update" ON "rank" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin']))) WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "rank_delete" ON "rank" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "rank_requirement_tenant" ON "rank_requirement" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "rank_requirement_select" ON "rank_requirement" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_in_tenant()));--> statement-breakpoint
CREATE POLICY "rank_requirement_insert" ON "rank_requirement" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "rank_requirement_update" ON "rank_requirement" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin']))) WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "rank_requirement_delete" ON "rank_requirement" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "rank_track_tenant" ON "rank_track" AS RESTRICTIVE FOR ALL TO "gymcrm_app" USING (tenant_id = (select app_tenant())) WITH CHECK (tenant_id = (select app_tenant()));--> statement-breakpoint
CREATE POLICY "rank_track_select" ON "rank_track" AS PERMISSIVE FOR SELECT TO "gymcrm_app" USING ((select app_in_tenant()));--> statement-breakpoint
CREATE POLICY "rank_track_insert" ON "rank_track" AS PERMISSIVE FOR INSERT TO "gymcrm_app" WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "rank_track_update" ON "rank_track" AS PERMISSIVE FOR UPDATE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin']))) WITH CHECK ((select app_has_role(array['owner','admin'])));--> statement-breakpoint
CREATE POLICY "rank_track_delete" ON "rank_track" AS PERMISSIVE FOR DELETE TO "gymcrm_app" USING ((select app_has_role(array['owner','admin'])));