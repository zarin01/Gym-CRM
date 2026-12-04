import { Badge, Button, PageHeader, Panel, Stat, Table, money } from "@/components/dash/ui";
import { kpis } from "@/mock/data";

const plans = [
  { name: "Unlimited Adult", type: "Monthly", price: 179, members: 96 },
  { name: "Kids Program", type: "Monthly", price: 149, members: 41 },
  { name: "Family Unlimited", type: "Monthly", price: 389, members: 9 },
  { name: "10-Class Punch Card", type: "Punch card", price: 200, members: 11 },
  { name: "Drop-in", type: "Single", price: 25, members: 0 },
];

export default function BillingPage() {
  return (
    <>
      <PageHeader title="Billing" subtitle="Payments run through your own Stripe account. You own your customer and card data." actions={<Button variant="primary">New plan</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Collected this month" value={money(kpis.mrr)} sub="matches Stripe ✓" href="/dashboard/reports" />
        <Stat label="Failed payments" value={String(kpis.failedPayments)} sub={money(kpis.failedAmount)} href="/dashboard/people?view=failed_payment" tone="warn" />
        <Stat label="On hold" value={String(kpis.onHold)} sub="billing paused" href="/dashboard/people?view=on_hold" />
        <Stat label="Cancelling" value={String(kpis.pendingCancel)} sub="end of term" href="/dashboard/people?view=pending_cancel" />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Failed payments">
          <Table head={["Member", "Amount", "Reason", ""]}>
            {[["Marcus Lee", 179, "Insufficient funds"], ["Ortiz household", 149, "Card expired"]].map(([n, a, r]) => (
              <tr key={n as string}><td className="px-5 py-3 font-medium">{n}</td><td className="px-5 py-3 tabular-nums">{money(a as number)}</td><td className="px-5 py-3"><Badge tone="red">{r}</Badge></td><td className="px-5 py-3 text-right"><Button>Retry</Button></td></tr>
            ))}
          </Table>
        </Panel>
        <Panel title="Plans">
          <Table head={["Plan", "Type", "Price", "Members"]}>
            {plans.map((p) => (
              <tr key={p.name}><td className="px-5 py-3 font-medium">{p.name}</td><td className="px-5 py-3 text-zinc-600">{p.type}</td><td className="px-5 py-3 tabular-nums">{money(p.price)}</td><td className="px-5 py-3 tabular-nums">{p.members}</td></tr>
            ))}
          </Table>
        </Panel>
      </div>
    </>
  );
}
