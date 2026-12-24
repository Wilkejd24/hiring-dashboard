import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { publicHref } from "@/src/core/addresses";
import { getStaffSession } from "@/src/identity/session";
import { safeNext, SIGN_IN_LINK_REFUSED } from "@/src/identity/sign-in";
import Link from "@/app/ui/link";
import { StaffIcon, staffAppMetadata } from "@/app/ui/staff-icon";
import { SignInForm } from "./sign-in-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { ...staffAppMetadata, title: "Sign in to the staff portal" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; next?: string | string[] }>;
}) {
  const { error, next } = await searchParams;
  // A refused link must say so even to someone still signed in (E01-REQ-04).
  if (!error && (await getStaffSession())) redirect(safeNext(next));

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-12">
      <div className="flex flex-col gap-5 rounded-(--radius-lg) border border-border bg-surface p-8 shadow-card max-[759px]:p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <StaffIcon size={56} />
          <p className="eyebrow">Christ Community Church</p>
          <h1 className="text-2xl">Sign in to the staff portal</h1>
        </div>
        {error ? (
          <p role="alert" className="rounded-(--radius) border border-danger-solid bg-danger-bg px-4 py-3 text-base text-danger-text">
            {SIGN_IN_LINK_REFUSED}
          </p>
        ) : (
          <p className="text-base">Enter your church email address and we will email you a link to sign in.</p>
        )}
        <SignInForm next={safeNext(next)} />
        {/* Applicants who type the bare address land here. */}
        <p className="border-t border-divider pt-4 text-center text-sm text-text-muted">
          Looking for a job?{" "}
          <Link href={publicHref("/jobs")} className="inline-flex items-center font-semibold text-accent underline underline-offset-4 max-[759px]:min-h-11">
            See open positions
          </Link>
        </p>
      </div>
    </main>
  );
}
