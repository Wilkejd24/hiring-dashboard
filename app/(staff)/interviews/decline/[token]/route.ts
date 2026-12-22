import { interviewLink } from "@/src/http/interview-link";

export const dynamic = "force-dynamic";

/** GET /interviews/decline/<token>: the staff email's one-click link. See `src/http/interview-link.ts`: with no session it never acts. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  return interviewLink(request, (await params).token, "decline");
}
