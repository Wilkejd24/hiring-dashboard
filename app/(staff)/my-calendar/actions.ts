"use server";

import { redirect } from "next/navigation";
import { actorFromSession } from "@/src/access";
import { disconnectOwnCalendar } from "@/src/access/staff-calendar";
import { requireStaffSession } from "@/src/identity/session";

export async function disconnectOwnCalendarAction(): Promise<void> {
  await disconnectOwnCalendar(actorFromSession(await requireStaffSession()));
  redirect("/my-calendar?notice=disconnected");
}
