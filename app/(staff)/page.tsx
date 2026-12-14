import { appRoleLabel, requireStaffSession } from "@/src/identity/session";

export default async function StaffHomePage() {
  const staff = await requireStaffSession();

  return (
    <section className="flex flex-col gap-4">
      <p className="eyebrow">Staff home</p>
      <h1 className="text-3xl">Welcome, {staff.name}</h1>
      <h2 className="text-2xl">
        You are signed in as <span data-testid="app-role">{appRoleLabel(staff.appRole)}</span>.
      </h2>
      <p className="text-base">Positions and applicants arrive in later releases.</p>
    </section>
  );
}
