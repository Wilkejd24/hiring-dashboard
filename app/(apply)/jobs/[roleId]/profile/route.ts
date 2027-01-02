import { getProfileFile } from "@/data/access/public";

export const dynamic = "force-dynamic";

/**
 * The permanent link to a role's candidate profile: forwards to wherever the file is kept now, so the
 * file can be replaced without this address changing. Unknown, unlisted or no file: a 404.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ roleId: string }> }): Promise<Response> {
  const { roleId } = await params;
  const file = await getProfileFile(roleId);
  if (!file) return new Response("This candidate profile isn't available.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  // 302 and no-store: a changed file must be picked up on the very next visit.
  return new Response(null, { status: 302, headers: { Location: file, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
