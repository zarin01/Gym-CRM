import { cardPaymentsReady, memberAccount, memberBilling } from "@gym/db";
import { asMember } from "@/lib/member";
import { paymentProvider } from "@/lib/payments";
import { AccountView } from "./view";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ card?: string }> }) {
  const { card } = await searchParams;
  const provider = paymentProvider();
  const { account, billing, cardsReady } = await asMember(async (tx) => ({
    account: await memberAccount(tx),
    billing: await memberBilling(tx),
    cardsReady: await cardPaymentsReady(tx, provider),
  }));
  return <AccountView account={account} billing={billing} cardsReady={cardsReady} cardResult={card === "saved" || card === "failed" ? card : null} now={Date.now()} />;
}
