import { redirect } from "next/navigation";

/** E07-REQ-102: the old address lands on its Settings tab. */
export default function OldRecords() {
  redirect("/settings/records");
}
