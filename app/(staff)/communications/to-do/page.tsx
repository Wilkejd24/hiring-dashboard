import { redirect } from "next/navigation";

/** Story 22.8: To do became part of Requests; the old address still works. */
export default function OldToDo() {
  redirect("/communications/requests");
}
