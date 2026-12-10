import { CheckoutProvider } from "@/components/dash/checkout";

export const metadata = { title: "Front desk" };

/** Kiosk shell: no dashboard nav, nothing but the desk. */
export default function DeskLayout({ children }: { children: React.ReactNode }) {
  return (
    <CheckoutProvider>
      <div className="min-h-screen bg-white text-zinc-900">{children}</div>
    </CheckoutProvider>
  );
}
