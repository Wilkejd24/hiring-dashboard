import { redirect } from "next/navigation";

/** E07-REQ-102: the old address lands on its Settings tab, keeping the filters. */
export default async function OldAccessLog({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) query.append(k, x);
  const qs = query.toString();
  redirect(`/settings/access-log${qs ? `?${qs}` : ""}`);
}
