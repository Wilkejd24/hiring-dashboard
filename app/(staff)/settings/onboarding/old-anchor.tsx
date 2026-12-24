"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Good to know was a part of the Checklists page (`#good-to-know`); a saved link to it still lands there. */
export function OldGoodToKnowAnchor() {
  const router = useRouter();
  useEffect(() => {
    if (window.location.hash === "#good-to-know") router.replace("/settings/onboarding/good-to-know");
  }, [router]);
  return null;
}
