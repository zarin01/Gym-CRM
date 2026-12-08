"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { household } from "@/mock/data";

type State = {
  profileId: string;
  setProfileId: (id: string) => void;
  dark: boolean;
  toggleDark: () => void;
  isBooked: (classId: string, profileId?: string) => boolean;
  toggleBooking: (classId: string, profileIds?: string[]) => void;
  isCheckedIn: (classId: string) => boolean;
  checkIn: (classId: string) => void;
};

const Ctx = createContext<State | null>(null);

const key = (p: string, c: string) => `${p}:${c}`;

/** Mockup-only client state. Real data comes from server actions through asTenantUser(). */
export function MemberStateProvider({ children }: { children: React.ReactNode }) {
  const [profileId, setProfileId] = useState(household.parentId);
  const [dark, setDark] = useState(false);
  const [bookings, setBookings] = useState(() => new Set([key("maya", "c3"), key("leo", "c2"), key("ava", "c2")]));
  const [checked, setChecked] = useState(() => new Set<string>());

  const value = useMemo<State>(
    () => ({
      profileId,
      setProfileId,
      dark,
      toggleDark: () => setDark((d) => !d),
      isBooked: (c, p = profileId) => bookings.has(key(p, c)),
      toggleBooking: (c, ps = [profileId]) =>
        setBookings((prev) => {
          const next = new Set(prev);
          const allBooked = ps.every((p) => prev.has(key(p, c)));
          for (const p of ps) (allBooked ? next.delete(key(p, c)) : next.add(key(p, c)));
          return next;
        }),
      isCheckedIn: (c) => checked.has(key(profileId, c)),
      checkIn: (c) => setChecked((prev) => new Set(prev).add(key(profileId, c))),
    }),
    [profileId, dark, bookings, checked],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMember() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useMember outside MemberStateProvider");
  return v;
}

export function useProfile() {
  const { profileId } = useMember();
  return household.profiles.find((p) => p.id === profileId) ?? household.profiles[0]!;
}
