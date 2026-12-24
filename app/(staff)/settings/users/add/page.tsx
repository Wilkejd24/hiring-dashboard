import type { Metadata } from "next";
import { ChevronLeft } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { actorFromSession, assertAccess, isAccessRefused } from "@/src/access";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../../refused";
import { AddPeople } from "./add-people";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Add people · Settings" };

/** Story 19.22: several people at once, each with their own access. */
export default async function AddPeoplePage() {
  try {
    await assertAccess(actorFromSession(await requireStaffSession()), { permission: "user.manage", action: "user.created", record: { type: "user" } });
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-5">
      <Link href="/settings/users" className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-accent no-underline hover:underline">
        <ChevronLeft size={16} />
        People
      </Link>
      <AddPeople />
    </section>
  );
}
