"use client";

import type { MemberGym, MemberProfile } from "@gym/db";
import { createContext, useContext, useMemo, useState } from "react";

export type GymLink = { slug: string; name: string };

type State = {
  gym: MemberGym;
  gyms: GymLink[];
  profiles: MemberProfile[];
  profileId: string;
  setProfileId: (id: string) => void;
  dark: boolean;
  toggleDark: () => void;
};

const Ctx = createContext<State | null>(null);

/**
 * Client state for the member app: which family member you're viewing as and
 * the theme. Data comes from the server (layout and pages); actions revalidate it.
 */
export function MemberStateProvider({ gym, gyms, profiles, children }: { gym: MemberGym; gyms: GymLink[]; profiles: MemberProfile[]; children: React.ReactNode }) {
  const [picked, setProfileId] = useState(profiles[0]?.id ?? "");
  const [dark, setDark] = useState(false);
  // If the picked profile disappears (gym switched), fall back to the first.
  const profileId = profiles.some((p) => p.id === picked) ? picked : (profiles[0]?.id ?? "");

  const value = useMemo<State>(
    () => ({ gym, gyms, profiles, profileId, setProfileId, dark, toggleDark: () => setDark((d) => !d) }),
    [gym, gyms, profiles, profileId, dark],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMember() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useMember outside MemberStateProvider");
  return v;
}

export function useProfile(): MemberProfile {
  const { profiles, profileId } = useMember();
  return profiles.find((p) => p.id === profileId) ?? profiles[0]!;
}

/** The signed-in member's own profile (the parent, for a family). */
export function useSelf(): MemberProfile {
  const { profiles } = useMember();
  return profiles.find((p) => p.isSelf) ?? profiles[0]!;
}
