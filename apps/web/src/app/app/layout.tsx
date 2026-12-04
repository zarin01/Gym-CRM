import type { Metadata } from "next";
import { MemberShell } from "@/components/member/shell";

export const metadata: Metadata = { title: "Member app", manifest: "/manifest.webmanifest", appleWebApp: { capable: true, title: "3 Lions", statusBarStyle: "black-translucent" } };

export default function MemberLayout({ children }: { children: React.ReactNode }) {
  return <MemberShell>{children}</MemberShell>;
}
