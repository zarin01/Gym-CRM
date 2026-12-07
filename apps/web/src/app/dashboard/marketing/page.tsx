import { Badge, Button, PageHeader, Panel, Table } from "@/components/dash/ui";
import { automations } from "@/mock/data";

export default function MarketingPage() {
  return (
    <>
      <PageHeader title="Marketing" subtitle="Start from templates, not a blank builder. Every message is opt-in with unsubscribe." actions={<><Button>New broadcast</Button><Button variant="primary">Add from template</Button></>} />
      <Panel title="Automations">
        <Table head={["Automation", "When", "Channel", "Sent (30d)", "Status"]}>
          {automations.map((a) => (
            <tr key={a.name}><td className="px-5 py-3 font-medium">{a.name}</td><td className="px-5 py-3 text-zinc-600">{a.trigger}</td><td className="px-5 py-3 text-zinc-600">{a.channel}</td><td className="px-5 py-3 tabular-nums">{a.sent}</td><td className="px-5 py-3">{a.on ? <Badge tone="green">On</Badge> : <Badge>Off</Badge>}</td></tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}
