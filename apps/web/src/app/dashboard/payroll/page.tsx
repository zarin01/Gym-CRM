import { Badge, Button, PageHeader, Panel, Table, money } from "@/components/dash/ui";
import { payroll } from "@/mock/data";

export default function PayrollPage() {
  const total = payroll.reduce((s, p) => s + p.total, 0);
  return (
    <>
      <PageHeader title="Payroll" subtitle="Pay period Nov 16 – Nov 30 · built from coach sign-ins and member check-ins" actions={<><Button>Email coaches their summary</Button><Button variant="primary">Approve & export CSV</Button></>} />
      <Panel title="Coach pay" action={<Badge tone="amber">Draft</Badge>}>
        <Table head={["Coach", "Classes", "Privates", "Students coached", "Rates", "Total"]}>
          {payroll.map((p) => (
            <tr key={p.coach}><td className="px-5 py-3 font-medium">{p.coach}</td><td className="px-5 py-3 tabular-nums">{p.classes}</td><td className="px-5 py-3 tabular-nums">{p.privates}</td><td className="px-5 py-3 tabular-nums">{p.heads}</td><td className="px-5 py-3 text-zinc-600">{p.rate}</td><td className="px-5 py-3 font-semibold tabular-nums">{money(p.total)}</td></tr>
          ))}
          <tr className="bg-zinc-50"><td className="px-5 py-3 font-semibold" colSpan={5}>Total</td><td className="px-5 py-3 font-bold tabular-nums">{money(total)}</td></tr>
        </Table>
      </Panel>
    </>
  );
}
