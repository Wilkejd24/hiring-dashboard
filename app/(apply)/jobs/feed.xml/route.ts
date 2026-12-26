import { listFeedJobs } from "@/data/access/public";
import { CHURCH } from "@/data/core/church";
import { jobFeedXml } from "@/data/hiring/job-feed";
import { appOrigin } from "../../../../data/platform/origin";

export const dynamic = "force-dynamic";

/** The public job feed: the jobs `/jobs` lists, as XML. Anyone may read it; it sits under `/jobs`, which robots.txt allows. */
export async function GET(): Promise<Response> {
  const xml = jobFeedXml(await listFeedJobs(), CHURCH, await appOrigin());
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=600, s-maxage=600" } });
}
