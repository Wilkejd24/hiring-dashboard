import type { Metadata } from "next";
import { Plus } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { listUsers, type UserSummary } from "@/src/access/users";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../../refused";
import { PeopleList } from "./people-list";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "People · Settings" };

export default async function UsersPage() {
  const actor = actorFromSession(await requireStaffSession());
  let users: UserSummary[];
  try {
    users = await listUsers(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <h1>People</h1>
          <p className="text-sm text-text-muted">Who can sign in, and what each person can use</p>
        </div>
        <Link href="/settings/users/add" className={button()}>
          <Plus size={16} />
          Add people
        </Link>
      </div>
      <PeopleList
        people={users.map(({ id, name, email, active, appRole, onboardingLevel, receiptsLevel, communicationsLevel, financeAccess }) => ({
          id,
          name,
          email,
          active,
          access: { appRole, onboardingLevel, receiptsLevel, communicationsLevel, financeAccess },
        }))}
      />
    </section>
  );
}
