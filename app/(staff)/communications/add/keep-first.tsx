"use client";

import { useState } from "react";

/**
 * Keeps what was first drawn. Saving from a request reads this page again, by when the request is answered: without
 * this the form would give way to “Already answered” for a moment before the new item's page opens.
 */
export function KeepFirst({ children, otherwise }: { children: React.ReactNode; otherwise: React.ReactNode }) {
  const [first] = useState(children);
  return first ?? otherwise;
}
