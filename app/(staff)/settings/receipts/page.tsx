import { redirect } from "next/navigation";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { assertReceiptsSetup } from "@/data/access/receipts-setup";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";

export const dynamic = "force-dynamic";

/** The old addresses: `?section=` named a part of one page, and each part is now a page of its own (story 19.7). */
const SECTIONS: Record<string, string> = { accounts: "accounts", mileage: "mileage", church: "church" };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function ReceiptSettingsPage({ searchParams }: { searchParams: Promise<{ section?: string | string[]; year?: string | string[] }> }) {
  const params = await searchParams;
  try {
    await assertReceiptsSetup(actorFromSession(await requireStaffSession()));
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const section = one(params.section) ?? "";
  const to = Object.hasOwn(SECTIONS, section) ? SECTIONS[section]! : "accounts";
  const year = to === "accounts" && one(params.year) ? `?year=${encodeURIComponent(one(params.year)!)}` : "";
  redirect(`/settings/receipts/${to}${year}`);
}
