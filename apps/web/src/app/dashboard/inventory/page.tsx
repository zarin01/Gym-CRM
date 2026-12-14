"use client";

import { useCheckout } from "@/components/dash/checkout";
import { Badge, Button, PageHeader, Panel, Table, money } from "@/components/dash/ui";
import { Icon } from "@/components/icon";
import { inventory } from "@/mock/data";

export default function InventoryPage() {
  const { open, stock, sales } = useCheckout();
  return (
    <>
      <PageHeader
        title="Inventory"
        subtitle="Sell at the desk with the card on file, a card reader or cash. Low stock gets flagged."
        actions={
          <>
            <Button>Receive stock</Button>
            <button onClick={() => open({ tab: "shop" })} className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700">
              <Icon name="bag" className="h-4 w-4" /> Sell items
            </button>
          </>
        }
      />
      <Panel>
        <Table head={["Product", "SKU", "On hand", "Reorder at", "Price", "", ""]}>
          {inventory.map((i) => {
            const left = stock[i.sku] ?? i.onHand;
            return (
              <tr key={i.sku}>
                <td className="px-5 py-3 font-medium">{i.name}</td>
                <td className="px-5 py-3 font-mono text-xs text-zinc-500">{i.sku}</td>
                <td className="px-5 py-3 tabular-nums">{left}</td>
                <td className="px-5 py-3 tabular-nums text-zinc-600">{i.reorder}</td>
                <td className="px-5 py-3 tabular-nums">{money(i.price)}</td>
                <td className="px-5 py-3">{left <= 0 ? <Badge tone="red">Out of stock</Badge> : left <= i.reorder && <Badge tone="red">Low stock</Badge>}</td>
                <td className="px-5 py-3 text-right">
                  <button disabled={left <= 0} onClick={() => open({ tab: "shop", add: i.sku })} className="rounded-lg border border-zinc-300 px-3 py-1 text-xs font-semibold hover:bg-zinc-50 disabled:opacity-40">Sell</button>
                </td>
              </tr>
            );
          })}
        </Table>
      </Panel>
      {sales.length > 0 && (
        <Panel title="Sales this session" className="mt-6">
          <Table head={["Receipt", "Customer", "Items", "Paid by", "Total"]}>
            {sales.map((s) => (
              <tr key={s.id}>
                <td className="px-5 py-3 font-mono text-xs">{s.id}</td>
                <td className="px-5 py-3">{s.customer}</td>
                <td className="px-5 py-3 text-zinc-600">{s.lines.map((l) => `${l.qty > 1 ? `${l.qty}× ` : ""}${l.name}`).join(", ")}</td>
                <td className="px-5 py-3 text-zinc-600">{s.total === 0 ? "No charge" : s.method === "card_on_file" ? "Card on file" : s.method === "reader" ? "Card reader" : "Cash"}</td>
                <td className="px-5 py-3 tabular-nums">{s.total.toLocaleString("en-US", { style: "currency", currency: "USD" })}</td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}
    </>
  );
}
