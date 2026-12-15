import { redirect } from "next/navigation";

/** E07-REQ-102: an old user address lands on the same user under Settings. */
export default async function OldUser({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/settings/users/${encodeURIComponent(id)}`);
}
