import { ExpiredContent } from "../expired-content";

export const dynamic = "force-dynamic";

export const metadata = { title: "Your application · Christ Community Church", robots: { index: false, follow: false } };

/** E04-REQ-18: where a refused personal link lands (no cookie is set). */
export default function ExpiredPage() {
  return <ExpiredContent reason="refused" />;
}
