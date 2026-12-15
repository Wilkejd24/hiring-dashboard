import { redirect } from "next/navigation";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { listNeedsYou } from "@/src/access/needs-you";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "./refused";
import { NeedsYouHome } from "./needs-you/needs-you-home";

export const dynamic = "force-dynamic";

/**
 * Story 7.6 (E07-REQ-76): anyone who can manage candidates lands on Needs you;
 * every other staff user goes to the Roles list.
 */
export default async function StaffHome() {
  const staff = await requireStaffSession();
  if (!can(staff.appRole, "candidate.manage")) redirect("/roles");
  let screen;
  try {
    screen = await listNeedsYou(actorFromSession(staff));
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-3xl">Needs you</h1>
      <NeedsYouHome screen={screen} />
    </section>
  );
}
