import type { Metadata } from "next";
import { ReviewFrame } from "./review-ui";

/** E03-REQ-31, INV-3: never indexed or followed (also `X-Robots-Tag` from next.config.ts and robots.txt). */
export const metadata: Metadata = {
  title: "Committee review · Christ Community Church",
  robots: { index: false, follow: false },
};

/** AD-31: the link holders' pages. Their own layout: nothing from the staff app. */
export default function ReviewLayout({ children }: { children: React.ReactNode }) {
  return <ReviewFrame>{children}</ReviewFrame>;
}
