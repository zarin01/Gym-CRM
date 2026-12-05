import { API_VERSION, type Meta } from "@gym/api";
import { json } from "@/lib/api/v1";

export const dynamic = "force-dynamic";

/** Public. Mobile apps call this on launch and block with "Update required" below minAppVersion. */
export function GET() {
  return json<Meta>({ apiVersion: API_VERSION, minAppVersion: process.env.MIN_APP_VERSION || "0.0.0", serverTime: new Date().toISOString() });
}
