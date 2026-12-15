import type { Metadata } from "next";
import { ReviewFrame } from "../(review)/review-ui";
import { LinkOpener } from "./link-opener";

export const metadata: Metadata = {
  title: "Committee review · Christ Community Church",
  robots: { index: false, follow: false },
};

/**
 * `/r#<token>` (AD-26, T4, T12): a static page. The token is in the URL
 * fragment, which the browser never sends; the opener reads it, clears it
 * from the address bar and history, and POSTs it to `/r/open`.
 */
export default function OpenSharedLinkPage() {
  return (
    <ReviewFrame>
      <LinkOpener />
    </ReviewFrame>
  );
}
