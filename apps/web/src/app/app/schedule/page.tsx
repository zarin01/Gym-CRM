import { listMemberSessions, startOfZonedDay } from "@gym/db";
import { asMember } from "@/lib/member";
import { ScheduleView } from "./view";

export default async function SchedulePage() {
  const sessions = await asMember(async (tx, ctx) => {
    const from = startOfZonedDay(new Date(), ctx.gym.timezone);
    const to = startOfZonedDay(new Date(), ctx.gym.timezone, 7);
    return listMemberSessions(tx, from, to, ctx.profiles.map((p) => p.id));
  });
  return <ScheduleView sessions={sessions} now={Date.now()} />;
}
