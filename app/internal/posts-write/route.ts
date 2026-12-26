import { writeDueRolePosts } from "@/data/access/role-posts";
import { bearerToken, verifyJobToken } from "@/data/core/job-token";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * POST /internal/posts-write: the Worker's tick calls this on every 15th minute inside the database hours, through the
 * app's own fetch with a 60-second `posts_write` job token. A missing, expired, forged or other job's token gets 404
 * and nothing runs. It writes the posts of at most two listed roles whose text is missing or out of date. The answer
 * holds only counts.
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await verifyJobToken(bearerToken(request.headers.get("authorization")), "posts_write", new Date()))) return notFound();
  try {
    return Response.json(await writeDueRolePosts(new Date()), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("posts_write.failed", errorFields(error));
    return Response.json({ error: "failed" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

/** Any other method looks like no route at all. */
export async function GET(): Promise<Response> {
  return notFound();
}
