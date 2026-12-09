import { listMemberSessions, startOfZonedDay } from "@gym/db";
import { asMember } from "@/lib/member";
import { TodayView } from "./today";

export default async function TodayPage() {
  const sessions = await asMember(async (tx, ctx) => {
    const from = startOfZonedDay(new Date(), ctx.gym.timezone);
    const to = startOfZonedDay(new Date(), ctx.gym.timezone, 7);
    return listMemberSessions(tx, from, to, ctx.profiles.map((p) => p.id));
  });
  return <TodayView sessions={sessions} now={Date.now()} />;
}
