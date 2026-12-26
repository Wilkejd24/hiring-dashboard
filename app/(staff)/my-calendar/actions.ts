"use server";

import { redirect } from "next/navigation";
import { actorFromSession } from "@/data/access";
import { disconnectOwnCalendar } from "@/data/access/staff-calendar";
import { requireStaffSession } from "@/data/identity/session";

export async function disconnectOwnCalendarAction(): Promise<void> {
  await disconnectOwnCalendar(actorFromSession(await requireStaffSession()));
  redirect("/my-calendar?notice=disconnected");
}
