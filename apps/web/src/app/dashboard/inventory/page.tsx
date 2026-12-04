import { Badge, Button, PageHeader, Panel, Table, money } from "@/components/dash/ui";
import { inventory } from "@/mock/data";

export default function InventoryPage() {
  return (
    <>
      <PageHeader title="Inventory" subtitle="Sell at the desk with the card on file. Low stock gets flagged." actions={<><Button>Receive stock</Button><Button variant="primary">Sell item</Button></>} />
      <Panel>
        <Table head={["Product", "SKU", "On hand", "Reorder at", "Price", ""]}>
          {inventory.map((i) => (
            <tr key={i.sku}><td className="px-5 py-3 font-medium">{i.name}</td><td className="px-5 py-3 font-mono text-xs text-zinc-500">{i.sku}</td><td className="px-5 py-3 tabular-nums">{i.onHand}</td><td className="px-5 py-3 tabular-nums text-zinc-600">{i.reorder}</td><td className="px-5 py-3 tabular-nums">{money(i.price)}</td><td className="px-5 py-3">{i.onHand <= i.reorder && <Badge tone="red">Low stock</Badge>}</td></tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}
