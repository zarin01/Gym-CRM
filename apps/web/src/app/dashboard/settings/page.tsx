import { PageHeader, Panel } from "@/components/dash/ui";

const sections = [
  ["Gym & locations", "Name, address, timezone, extra locations"],
  ["Programs & classes", "Adult, Kids, Fight Team; class types and capacity"],
  ["Rank tracks", "Armband ladders, stripes and promotion rules"],
  ["Waivers", "Versioned waivers; parents sign for kids"],
  ["Staff & permissions", "Roles plus toggles (e.g. let front desk see revenue)"],
  ["Branding", "Logo and colours for the member app and website embeds"],
  ["Payments", "Your Stripe account, payouts, tax"],
  ["Your subscription", "Flat monthly price, no contract, cancel anytime"],
];

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-4 md:grid-cols-2">
        {sections.map(([t, d]) => (
          <Panel key={t}><button className="block w-full p-5 text-left hover:bg-zinc-50"><p className="font-semibold">{t}</p><p className="mt-1 text-sm text-zinc-500">{d}</p></button></Panel>
        ))}
      </div>
    </>
  );
}
