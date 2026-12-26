import type { Metadata } from "next";
import Link from "@/components/controls/link";
import { BriefcaseBusiness } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { NOT_TAKING_APPLICATIONS } from "@/data/access/public";

// E12-REQ-13: a 404 that search engines drop, with the friendly page applicants already saw.
export const metadata: Metadata = { title: "Job · Christ Community Church", robots: { index: false, follow: false } };

export default function JobNotFound() {
  return (
    <section className="flex flex-col gap-5" data-testid="not-taking-applications" aria-labelledby="closed-title">
      <h1 id="closed-title" className="brand-headline">
        Join our team
      </h1>
      <div className="flex flex-col items-center gap-1 rounded-(--radius-lg) border border-border bg-surface px-5 py-10 text-center shadow-card">
        <BriefcaseBusiness size={24} className="mb-1 text-text-muted" />
        <p className="text-base font-semibold">{NOT_TAKING_APPLICATIONS}</p>
        <p className="text-sm text-text-muted">New roles are posted on our careers page first.</p>
        <Link href="/jobs" className={`${button({ variant: "secondary" })} mt-4 min-h-11`}>
          See open positions
        </Link>
      </div>
    </section>
  );
}
