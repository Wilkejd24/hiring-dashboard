import { redirect } from "next/navigation";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { assertReceiptsSetup } from "@/src/access/receipts-setup";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../refused";

export const dynamic = "force-dynamic";

/** The old addresses: `?section=` named a part of one page, and each part is now a page of its own (story 19.7). */
const SECTIONS: Record<string, string> = { accounts: "accounts", mileage: "mileage", church: "church", open: "access" };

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
  const to = Object.hasOwn(SECTIONS, section) ? SECTIONS[section]! : "access";
  const year = to === "accounts" && one(params.year) ? `?year=${encodeURIComponent(one(params.year)!)}` : "";
  redirect(`/settings/receipts/${to}${year}`);
}
