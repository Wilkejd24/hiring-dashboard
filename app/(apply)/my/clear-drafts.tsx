"use client";

import { useEffect } from "react";
import { clearAllDrafts } from "./drafts";

/** Rendered on `/my` when there is no working link or the application is closed: removes every questionnaire draft on this device. */
export function ClearDrafts() {
  useEffect(() => clearAllDrafts(), []);
  return null;
}
