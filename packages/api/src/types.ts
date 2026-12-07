// Wire types for the versioned JSON API (/api/v1). Shared by the web app's
// route handlers and every client (PWA, Expo app, integrations).
//
// Rules for v1 (see docs/api.md):
//  - Only add: new endpoints, new optional fields. Never rename, remove or
//    change the meaning of a field. Breaking changes go to /api/v2.
//  - Dates are ISO 8601 strings in UTC. Money is integer cents.
//  - This package has no runtime dependencies so React Native can use it.

export const API_VERSION = "v1";

export type Role = "owner" | "admin" | "front_desk" | "coach" | "member";

/** GET /api/v1/meta. Public. Clients check minAppVersion on launch. */
export type Meta = {
  apiVersion: typeof API_VERSION;
  /** Oldest mobile app version this server still supports ("1.4.0"). Older apps must update. */
  minAppVersion: string;
  serverTime: string;
};

export type MeGym = { id: string; name: string; slug: string; roles: Role[] };

/** GET /api/v1/me. Signed in. */
export type Me = {
  user: { id: string; name: string; email: string; twoFactorEnabled: boolean };
  gyms: MeGym[];
};

export type SessionStatus = "scheduled" | "cancelled" | "completed";
export type BookingStatus = "booked" | "waitlisted" | "cancelled" | "no_show" | "attended";

export type ScheduleSession = {
  id: string;
  startsAt: string;
  durationMin: number;
  status: SessionStatus;
  className: string;
  classTypeId: string;
  locationId: string;
  locationName: string;
  capacity: number | null;
  isSparring: boolean;
  /** The caller's own (or their kids') booking for this session, if any. */
  myBookingStatus: BookingStatus | null;
};

/** GET /api/v1/gyms/:slug/schedule?from=&to=. Signed in, any role at the gym. */
export type Schedule = { gym: { slug: string; timezone: string }; from: string; to: string; sessions: ScheduleSession[] };

export type ApiErrorCode =
  | "bad_request"
  | "unauthorized"
  | "two_factor_required"
  | "not_found"
  | "rate_limited"
  | "upgrade_required"
  | "internal";

/** Every non-2xx response from /api/v1 has this body. */
export type ApiErrorBody = { error: { code: ApiErrorCode; message: string } };

/** GET /api/health and /api/health/ready. */
export type Health = { status: "ok" | "unavailable"; version: string; checks?: Record<string, "ok" | "fail"> };
