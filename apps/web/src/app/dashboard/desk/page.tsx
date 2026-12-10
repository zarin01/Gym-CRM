import { redirect } from "next/navigation";

/** The front desk is its own kiosk page now. */
export default function OldDesk() {
  redirect("/desk");
}
