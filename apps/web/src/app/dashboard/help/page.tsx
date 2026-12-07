import { Badge, PageHeader, Panel } from "@/components/dash/ui";

export default function HelpPage() {
  return (
    <>
      <PageHeader title="Help" subtitle="Real people, inside the app. No ticket maze." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Chat with support" className="lg:col-span-2">
          <div className="space-y-3 p-5 text-sm">
            <div className="max-w-md rounded-2xl rounded-tl-sm bg-zinc-100 px-4 py-2.5">Hi! I&apos;m Alex from support. What can I help with today?</div>
            <p className="text-xs text-zinc-500">Typical reply: under 10 minutes, 7am–9pm</p>
            <input placeholder="Type a message…" className="w-full rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500" />
          </div>
        </Panel>
        <Panel title="System status">
          <ul className="space-y-2.5 p-5 text-sm">
            {["Member app", "Payments", "Check-in", "Text messages"].map((s) => <li key={s} className="flex justify-between">{s}<Badge tone="green">Operational</Badge></li>)}
          </ul>
        </Panel>
      </div>
    </>
  );
}
