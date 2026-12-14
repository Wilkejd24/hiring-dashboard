import Link from "next/link";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { requireStaffSession } from "@/src/identity/session";
import { appRoleLabel } from "@/src/identity/permissions";
import { listUsers, type UserSummary } from "@/src/identity/users";
import { Refused } from "../refused";
import { AddUserForm } from "./add-user-form";
import { StatusBadge } from "./fields";

export const dynamic = "force-dynamic";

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
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <p className="eyebrow">Admin</p>
        <h1 className="text-3xl">Users</h1>
        <p className="text-base">Staff who can sign in, and what their app role lets them do.</p>
      </div>

      <div className="overflow-x-auto rounded-md border border-alabaster bg-white">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Users</caption>
          <thead className="bg-alabaster/50">
            <tr>
              {["Name", "Email", "App role", "Status"].map((h) => (
                <th key={h} scope="col" className="px-4 py-2 font-mono text-xs font-normal uppercase tracking-widest">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-alabaster" data-testid="user-row">
                <td className="px-4 py-2">
                  <Link href={`/users/${u.id}`} className="font-semibold underline underline-offset-4">
                    {u.name}
                  </Link>
                </td>
                <td className="px-4 py-2">{u.email}</td>
                <td className="px-4 py-2">{appRoleLabel(u.appRole)}</td>
                <td className="px-4 py-2">
                  <StatusBadge active={u.active} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-4">
        <h2 className="text-2xl">Add a user</h2>
        <AddUserForm />
      </div>
    </section>
  );
}
