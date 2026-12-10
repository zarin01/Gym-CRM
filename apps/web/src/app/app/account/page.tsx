import { memberAccount } from "@gym/db";
import { asMember } from "@/lib/member";
import { AccountView } from "./view";

export default async function AccountPage() {
  const account = await asMember((tx) => memberAccount(tx));
  return <AccountView account={account} now={Date.now()} />;
}
