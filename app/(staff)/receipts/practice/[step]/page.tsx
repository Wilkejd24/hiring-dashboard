import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { churchDate } from "@/data/core/church-date";
import { loadGettingStarted } from "@/components/getting-started/load";
import { nextStep } from "@/components/getting-started/steps";
import { Practice, type PracticeStep } from "../practice";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Practice" };

/** Story 19.10: reads how far the person is and nothing else. Closed to this person, it is a page that does not exist. */
export default async function PracticePage({ params }: { params: Promise<{ step: string }> }) {
  const { step } = await params;
  const { steps, progress, financeInUse } = await loadGettingStarted();
  const current = steps.find((s) => s.module === "receipts" && s.key === step);
  if (!current) notFound();
  const next = nextStep(steps, progress, current.key);
  return <Practice key={current.key} financeInUse={financeInUse} step={current.key as PracticeStep} today={churchDate(new Date())} next={next && { title: next.title, href: next.href }} />;
}
